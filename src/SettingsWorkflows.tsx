import { SetupSaveStatus, useSetupAutosave } from "./useSetupAutosave";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { AlertTriangle, Check, Save, SlidersHorizontal } from "lucide-react";
import { capabilityRegistry, getSetupReadiness, moduleRegistry, updateSetupReadiness, type SettingValue, type SetupReadinessStatus } from "./settingsRegistry";
import {
  environmentOptions, futureOptions, loadSettingsWorkflow, preferenceOptions, protectionOptions,
  purposeOptions, saveSettingsWorkflow, speciesOptions, validateSettingsWorkflow, type SettingsWorkflowDraft,
  type WorkflowIssue,
} from "./settingsWorkflow";
import { controlClass } from "./controlSystem";
import { loadAssets } from "./assetStorage";
import { productionDataPlatform } from "./dataPlatformRuntime";
import { calendarWeekStartDays } from "./calendarWeek";
import { speciesCatalog } from "./livestockCatalog";
import "./settingsWorkflows.css";

export type SettingsWorkflowScope = "garden" | "livestock" | "property";
export type ModuleSettingsSection = string;
type ModuleSection = { id: string; label: string; title: string; description: string };
type ReadinessAction = { status: "needs-attention" | "complete"; label: string; detail: string; action: string; section: string; href?: string };

const labels: Record<string, string> = { "module.shell": "Application shell", "module.setup": "Homestead setup", "module.tasks": "Tasks", "module.calendar": "Calendar", "module.livestock": "Livestock", "module.garden": "Garden", "module.property": "Property & assets", "module.weather": "Weather", "module.business": "Farm business", "module.homeschool": "Homeschool" };
const descriptions: Record<string, string> = { "module.livestock": "Species, production, health, breeding, grazing, and withdrawal records.", "module.garden": "Growing areas, environments, protection, and seed-starting workflows.", "module.property": "Land map, property assets, infrastructure, and maintenance records.", "module.business": "Sales, expenses, production, and farm-business records.", "module.homeschool": "Learning plans, session work, resources, and local records for your household.", "module.weather": "Forecast, history, and weather-aware planning." };
const capLabels = Object.fromEntries(capabilityRegistry.map((item) => [item.id, item.name]));
const livestockCaps = ["capability.poultry-records", "capability.livestock-health", "capability.livestock-breeding", "capability.livestock-grazing", "capability.livestock-withdrawal"];
const gardenCaps = ["capability.garden-heating", "capability.garden-seed-starting"];
const sharedCaps = ["capability.workforce-management", "capability.calendar-events"];
const propertyCaps = ["capability.property-assets", "capability.land-map", "capability.basemap-offline"];
const scopeValidationPaths: Record<SettingsWorkflowScope, readonly string[]> = {
  livestock: ["capabilities.enabled-species", "capabilities.poultry-records"],
  garden: ["capabilities.garden-heating", "capabilities.growing-protection"],
  property: [],
};
const sectionId = (scope: SettingsWorkflowScope, section = "configuration") => `module-settings:${scope}:${section}`;
const scopeLabel = (scope: SettingsWorkflowScope) => scope === "garden" ? "Garden" : scope === "livestock" ? "Livestock" : "Property & Equipment";
const moduleSections: Record<SettingsWorkflowScope, readonly ModuleSection[]> = {
  livestock: [
    { id: "getting-started", label: "Getting started", title: "Start with species", description: "Choose the animals you keep. Health, breeding, and production preferences can wait." },
    { id: "species", label: "Species & breeds", title: "Species & breeds", description: "These choices control the record types available in Livestock." },
    { id: "tracking", label: "Tracking & groups", title: "Tracking & groups", description: "Set the production purposes used by your household." },
    { id: "care", label: "Care & production", title: "Care, health & production", description: "Optional care, health, breeding, grazing, and poultry preferences stay separate from first-use setup." },
  ],
  garden: [
    { id: "getting-started", label: "Getting started", title: "Start with a growing method", description: "Choose the growing spaces you use first. Climate and planning detail can be added later." },
    { id: "areas", label: "Growing areas", title: "Growing areas", description: "Select the environments available for garden planning." },
    { id: "methods", label: "Methods & environments", title: "Methods & environments", description: "Add protection and intervention capabilities only when they apply." },
    { id: "climate", label: "Climate & planning", title: "Climate & planning", description: "Optional planning preferences improve recommendations without blocking garden records." },
  ],
  property: [
    { id: "getting-started", label: "Getting started", title: "Start with property records", description: "Add assets in the authoritative Property workspace first. Locations and map context can be configured later." },
    { id: "locations", label: "Locations & land", title: "Locations & land", description: "Map capabilities are optional and do not invent boundaries or parcel data." },
    { id: "assets", label: "Assets & categories", title: "Assets & categories", description: "Open the existing asset workspace to add or review authoritative asset records." },
    { id: "receipts", label: "Receipts & expenses", title: "Receipts & expenses", description: "Receipt submission and expense review continue in the existing Property workflow." },
  ],
};

function ChoiceList({ options, selected, onToggle }: { options: readonly (readonly [string, string])[]; selected: string[]; onToggle: (id: string) => void }) {
  return <div className="settings-choice-grid">{options.map(([id, label]) => <label className={selected.includes(id) ? "settings-choice selected" : "settings-choice"} key={id}><input type="checkbox" checked={selected.includes(id)} onChange={() => onToggle(id)} /><span><b>{label}</b></span>{selected.includes(id) && <Check aria-hidden="true" />}</label>)}</div>;
}

function derivedReadiness(scope: SettingsWorkflowScope, draft: SettingsWorkflowDraft, hasPropertyAssets: boolean): ReadinessAction {
  if (scope === "livestock" && !(Array.isArray(draft.capabilities["capability.enabled-species"]?.value) && draft.capabilities["capability.enabled-species"].value.length)) return { status: "needs-attention" as const, label: "Not started", detail: "Choose at least one species before creating livestock records.", action: "Choose species", section: "species" };
  if (scope === "livestock" && draft.capabilities["capability.poultry-records"]?.enabled === true && !(Array.isArray(draft.capabilities["capability.enabled-species"]?.value) && draft.capabilities["capability.enabled-species"].value.some((id) => speciesCatalog.some((species) => species.id === id && species.poultry)))) return { status: "needs-attention" as const, label: "Review enabled preferences", detail: "Poultry identity fields are enabled, but no poultry species is selected. Other livestock records remain available.", action: "Review preferences", section: "care" };
  if (scope === "garden" && !(Array.isArray(draft.capabilities["capability.growing-environments"]?.value) && draft.capabilities["capability.growing-environments"].value.length)) return { status: "needs-attention" as const, label: "Not started", detail: "Choose a growing method before planning recommendations.", action: "Choose growing method", section: "areas" };
  if (scope === "property" && !hasPropertyAssets) return { status: "complete" as const, label: "Ready to record your first asset", detail: "Add equipment, buildings, tools, or infrastructure in the authoritative Property workspace. Locations and map context can be configured later.", action: "Add first asset", section: "assets", href: "#property" };
  if (scope === "property" && draft.capabilities["capability.land-map"]?.enabled !== true) return { status: "complete" as const, label: "Ready for manual planning or recording", detail: "Map context is optional. Add locations when they will help your property workflow.", action: "Configure locations", section: "locations" };
  return { status: "complete" as const, label: "Ready for basic use", detail: "Optional setup remains available whenever you need it.", action: "Review configuration", section: "getting-started" };
}

function persistedReadiness(status: SetupReadinessStatus, fallback: ReturnType<typeof derivedReadiness>) {
  if (status === "not-needed") return { ...fallback, label: "Not needed", detail: "This section is resolved and will not be treated as a readiness deficit.", action: "Restore setup" };
  if (status === "deferred") return { ...fallback, label: "Setup deferred", detail: "This setup remains available without blocking other module workflows.", action: "Restore setup" };
  if (status === "complete") return fallback;
  return fallback;
}

function issuesForScope(issues: WorkflowIssue[], scope?: SettingsWorkflowScope) {
  if (!scope) return issues;
  const moduleId = `module.${scope === "property" ? "property" : scope}`;
  const capabilityPaths = new Set(capabilityRegistry.filter((item) => item.moduleId === moduleId).map((item) => `capabilities.${item.id}`));
  return issues.filter((item) => capabilityPaths.has(item.path) || scopeValidationPaths[scope].includes(item.path));
}

function stickyHeaderBottom() {
  if (typeof document === "undefined") return 0;
  let bottom = 0;
  for (const element of document.querySelectorAll<HTMLElement>(".demo-banner, .suite-rail, .app-shell-header, .topbar")) {
    const style = getComputedStyle(element);
    if (style.display === "none" || style.visibility === "hidden") continue;
    const rect = element.getBoundingClientRect();
    if (rect.height <= 0 || rect.bottom <= 0) continue;
    if (rect.top > bottom + 24) continue;
    bottom = Math.max(bottom, rect.bottom);
  }
  return bottom;
}

function revealModuleSettingsEditor(heading: HTMLElement | null) {
  if (!heading) return;
  const panel = heading.closest<HTMLElement>(".module-settings-configuration") ?? heading;
  heading.focus({ preventScroll: true });
  const offset = Math.max(0, stickyHeaderBottom() + 16);
  const top = Math.max(0, panel.getBoundingClientRect().top + window.scrollY - offset);
  window.scrollTo({ top, left: 0, behavior: "auto" });
}

export function SettingsWorkflows({ scope, section, onSectionChange, autoSave = false }: { autoSave?: boolean; scope?: SettingsWorkflowScope; section?: ModuleSettingsSection; onSectionChange?: (section: string) => void }) {
  const [draft, setDraft] = useState<SettingsWorkflowDraft>(() => loadSettingsWorkflow());
  const [issues, setIssues] = useState<WorkflowIssue[]>([]);
  const [saved, setSaved] = useState(false);
  const autosave = useSetupAutosave(draft, async value => {
    await productionDataPlatform.runAtomic(() => {
      const current = loadSettingsWorkflow();
      if (JSON.stringify(current) !== JSON.stringify(value)) saveSettingsWorkflow(value);
    });
  }, autoSave && !scope);
  const [openScopedSetup, setOpenScopedSetup] = useState(() => Boolean(scope && section));
  const [localSection, setLocalSection] = useState("getting-started");
  const pendingTabFocusRef = useRef<string | null>(null);
  const skipEditorFocusRef = useRef<string | null>(null);
  const pendingEditorFocusRef = useRef(Boolean(scope && section));
  const editorHeadingRef = useRef<HTMLHeadingElement>(null);
  const [editorFocusNonce, setEditorFocusNonce] = useState(0);
  const previousSectionRef = useRef(section);
  const [readiness, setReadiness] = useState<Record<string, ReturnType<typeof getSetupReadiness>>>(() => scope ? Object.fromEntries(moduleSections[scope].map((item) => [item.id, getSetupReadiness(sectionId(scope, item.id)) ?? getSetupReadiness(sectionId(scope))])) : {});
  const sections = scope ? moduleSections[scope] : [];
  const activeSection = sections.some((item) => item.id === section) ? section! : sections.some((item) => item.id === localSection) ? localSection : "getting-started";
  useEffect(() => {
    if (scope && section) {
      setOpenScopedSetup(true);
      if (skipEditorFocusRef.current !== section && previousSectionRef.current !== section) {
        pendingEditorFocusRef.current = true;
        setEditorFocusNonce((value) => value + 1);
      }
    }
    skipEditorFocusRef.current = null;
    if (previousSectionRef.current !== section && !section) {
      setLocalSection("getting-started");
      setOpenScopedSetup(false);
    }
    previousSectionRef.current = section;
  }, [scope, section]);
  useEffect(() => {
    if (!scope || !openScopedSetup || pendingTabFocusRef.current !== activeSection) return;
    document.getElementById(`${scope}-tab-${activeSection}`)?.focus();
    pendingTabFocusRef.current = null;
  }, [activeSection, openScopedSetup, scope]);
  useLayoutEffect(() => {
    if (!scope || !openScopedSetup || !pendingEditorFocusRef.current) return;
    pendingEditorFocusRef.current = false;
    revealModuleSettingsEditor(editorHeadingRef.current);
  }, [activeSection, editorFocusNonce, openScopedSetup, scope, section]);
  useEffect(() => {
    const refresh = () => { if (autoSave) return; setDraft(loadSettingsWorkflow()); setReadiness(scope ? Object.fromEntries(moduleSections[scope].map((item) => [item.id, getSetupReadiness(sectionId(scope, item.id)) ?? getSetupReadiness(sectionId(scope))])) : {}); };
    window.addEventListener("hearthland-settings-change", refresh);
    return () => window.removeEventListener("hearthland-settings-change", refresh);
  }, [scope, autoSave]);
  const setModule = (id: string, enabled: boolean) => { setDraft((current) => ({ ...current, modules: { ...current.modules, [id]: enabled }, capabilities: id === "module.homeschool" ? { ...current.capabilities, "capability.homeschool-planning": { ...current.capabilities["capability.homeschool-planning"], enabled, value: enabled } } : current.capabilities })); setSaved(false); };
  const setCapability = (id: string, patch: { enabled?: boolean; value?: SettingValue }) => { setDraft((current) => ({ ...current, capabilities: { ...current.capabilities, [id]: { ...current.capabilities[id], ...patch } } })); setSaved(false); };
  const selected = (id: string) => Array.isArray(draft.capabilities[id]?.value) ? draft.capabilities[id].value as string[] : [];
  const toggle = (id: string, option: string) => { const current = selected(id); setCapability(id, { value: current.includes(option) ? current.filter((item) => item !== option) : [...current, option] }); };
  const save = async () => {
    try { const result = saveSettingsWorkflow(draft); await productionDataPlatform.flush(); setIssues(result.issues); setSaved(true); return true; }
    catch (error) { setIssues(error instanceof Error && "issues" in error ? (error as { issues: WorkflowIssue[] }).issues : [{ path: "settings", code: "invalid-value", message: "Settings could not be saved. Your entered values are still here; retry when ready.", severity: "error" }]); setSaved(false); return false; }
  };
  const setReadinessStatus = (status: SetupReadinessStatus, targetSection = activeSection) => {
    if (!scope) return;
    try { const next = updateSetupReadiness(sectionId(scope, targetSection), status); setReadiness((current) => ({ ...current, [targetSection]: next })); setIssues([]); }
    catch (error) { setIssues([{ path: "readiness", code: "invalid-value", message: error instanceof Error ? error.message : "Readiness could not be saved. Retry when ready.", severity: "error" }]); }
  };
  const openSection = (next: string, focusEditor = false) => {
    if (focusEditor) {
      skipEditorFocusRef.current = null;
      pendingEditorFocusRef.current = true;
      setEditorFocusNonce((value) => value + 1);
    }
    setOpenScopedSetup(true); setLocalSection(next); onSectionChange?.(next);
  };
  const previewIssues = issuesForScope(validateSettingsWorkflow(draft), scope);
  const ToggleGrid = ({ ids, description }: { ids: string[]; description: string }) => <div className="settings-toggle-grid">{ids.map((id) => <label className="settings-toggle" key={id}><input type="checkbox" checked={draft.capabilities[id]?.enabled === true && draft.capabilities[id]?.value === true} onChange={(event) => setCapability(id, { enabled: event.target.checked, value: event.target.checked })} /><span><b>{capLabels[id]}</b><small>{description}</small></span></label>)}</div>;
  let scopedPanel = <></>;
  if (scope === "livestock") {
    if (activeSection === "getting-started" || activeSection === "species") scopedPanel = <><h3>Enabled species</h3><ChoiceList options={speciesOptions} selected={selected("capability.enabled-species")} onToggle={(id) => toggle("capability.enabled-species", id)} />{activeSection === "getting-started" && <p className="settings-later-note">After species are selected, use Tracking and groups and Care and production only when those workflows apply.</p>}</>;
    else if (activeSection === "tracking") scopedPanel = <><h3>Production purposes</h3><ChoiceList options={purposeOptions} selected={selected("capability.production-purposes")} onToggle={(id) => toggle("capability.production-purposes", id)} /></>;
    else scopedPanel = <ToggleGrid ids={livestockCaps} description="Existing records remain available if this capability is later disabled." />;
  } else if (scope === "garden") {
    if (activeSection === "getting-started" || activeSection === "areas") scopedPanel = <><h3>Growing environments</h3><ChoiceList options={environmentOptions} selected={selected("capability.growing-environments")} onToggle={(id) => toggle("capability.growing-environments", id)} />{activeSection === "getting-started" && <p className="settings-later-note">Climate, frost, succession, and cover-crop planning can be configured later without blocking garden records.</p>}</>;
    else if (activeSection === "methods") scopedPanel = <><h3>Protection capabilities</h3><ChoiceList options={protectionOptions} selected={selected("capability.growing-protection")} onToggle={(id) => toggle("capability.growing-protection", id)} /></>;
    else scopedPanel = <ToggleGrid ids={gardenCaps} description="Use this optional capability in future garden planning." />;
  } else if (scope === "property") {
    if (activeSection === "getting-started" || activeSection === "locations") scopedPanel = <><ToggleGrid ids={["capability.land-map", "capability.basemap-offline"]} description="Turning this off keeps historical records safe and makes the workflow inactive." /><label>Basemap provider<select value={String(draft.capabilities["capability.basemap-provider"]?.value ?? "openstreetmap")} onChange={(event) => setCapability("capability.basemap-provider", { value: event.target.value })}><option value="openstreetmap">OpenStreetMap</option><option value="custom">Custom provider</option></select><small>This changes only future map presentation.</small></label></>;
    else if (activeSection === "assets") scopedPanel = <section className="settings-linked-workflow"><h3>Authoritative assets</h3><p>Asset categories, maintenance, and lifecycle records stay in the existing Property workspace.</p><a className={controlClass("secondary")} href="#property">Open Property and Equipment</a></section>;
    else scopedPanel = <section className="settings-linked-workflow"><h3>Receipt and expense review</h3><p>Submit receipts and review expenses in the existing Property workflow. This link does not create a second record store.</p><a className={controlClass("secondary")} href="#property">Review receipts and expenses</a></section>;
  }
  const global = <><section className="setup-card settings-workflow-card"><div className="setup-card-title"><SlidersHorizontal /><div><h2>Modules</h2><p>Choose what this homestead uses. Detailed configuration is available inside each enabled module.</p></div></div><div className="settings-module-grid">{moduleRegistry.filter((module) => module.id !== "module.business").map((module) => <label className={draft.modules[module.id] ? "settings-module selected" : "settings-module"} key={module.id}><input type="checkbox" checked={draft.modules[module.id] === true} disabled={module.required} onChange={(event) => setModule(module.id, event.target.checked)} /><span><b>{labels[module.id] ?? module.name}</b><small>{descriptions[module.id] ?? (module.required ? "Required for the application." : "Optional homestead module.")}</small></span>{module.required && <em>Required</em>}</label>)}</div></section><section className="setup-card settings-workflow-card"><div className="setup-card-title"><SlidersHorizontal /><div><h2>Farm operations</h2><p>These cross-cutting preferences guide task visibility, workforce planning, and seasonal recommendations.</p></div></div><div className="settings-date-grid"><label>Average last spring frost<input type="date" value={String(draft.capabilities["capability.last-spring-frost"]?.value ?? "")} onChange={(event) => setCapability("capability.last-spring-frost", { value: event.target.value })} /><small>Override the zone-based estimate when you have local observations.</small></label><label>Average first fall frost<input type="date" value={String(draft.capabilities["capability.first-fall-frost"]?.value ?? "")} onChange={(event) => setCapability("capability.first-fall-frost", { value: event.target.value })} /><small>Used to make planting windows more precise.</small></label><label>First day of Calendar week<select aria-label="First day of Calendar week" value={String(draft.capabilities["capability.calendar-week-start"]?.value ?? "monday")} onChange={(event) => setCapability("capability.calendar-week-start", { value: event.target.value })}>{calendarWeekStartDays.map((day) => <option value={day} key={day}>{day[0].toUpperCase() + day.slice(1)}</option>)}</select><small>Reorders shared Calendar weeks and week labels only. Existing Task/Event dates and recurrence weekdays do not change.</small></label></div><ChoiceList options={preferenceOptions} selected={selected("capability.operational-preferences")} onToggle={(id) => toggle("capability.operational-preferences", id)} /><ToggleGrid ids={sharedCaps} description="Keep records even when this workflow is inactive." /><h3>Future module interests</h3><ChoiceList options={futureOptions} selected={selected("capability.future-module-previews")} onToggle={(id) => toggle("capability.future-module-previews", id)} /></section></>;
  const fallback = scope ? derivedReadiness(scope, draft, scope === "property" && loadAssets().some((asset) => !asset.archivedAt)) : null;
  const sectionState = (item: ModuleSection) => { const base: ReadinessAction = item.id === "getting-started" && fallback ? fallback : { status: "needs-attention" as const, label: "Recommended setup remains", detail: item.description, action: "Open section", section: item.id }; return persistedReadiness(readiness[item.id]?.status ?? base.status, base); };
  const state = scope && fallback ? sectionState(sections.find((item) => item.id === activeSection) ?? sections[0]) : null;
  const completion = async () => { if (await save()) { setReadinessStatus("complete"); setOpenScopedSetup(false); } };
  const tabs = scope ? <div className="module-settings-tabs" role="tablist" aria-label={`${scopeLabel(scope)} settings sections`}>{sections.map((item, index) => <button key={item.id} id={`${scope}-tab-${item.id}`} role="tab" type="button" aria-selected={activeSection === item.id} aria-controls={`${scope}-panel-${item.id}`} tabIndex={activeSection === item.id ? 0 : -1} className={activeSection === item.id ? "active" : ""} onClick={() => { skipEditorFocusRef.current = item.id; openSection(item.id); }} onKeyDown={(event) => { const targetIndex = event.key === "Home" ? 0 : event.key === "End" ? sections.length - 1 : event.key === "ArrowRight" ? (index + 1) % sections.length : event.key === "ArrowLeft" ? (index + sections.length - 1) % sections.length : null; if (targetIndex === null) return; event.preventDefault(); const next = sections[targetIndex]; skipEditorFocusRef.current = next.id; openSection(next.id); window.setTimeout(() => document.getElementById(`${scope}-tab-${next.id}`)?.focus()); }}>{item.label}</button>)}</div> : null;
  const readinessGroups = scope ? [
    { title: "Start here", items: sections.filter((item) => item.id === "getting-started") },
    { title: "Improve guidance and recommendations", items: sections.filter((item) => item.id !== "getting-started" && !["care", "climate", "assets", "receipts"].includes(item.id)) },
    { title: "Advanced and optional", items: sections.filter((item) => ["care", "climate", "assets", "receipts"].includes(item.id)) },
  ] : [];
  const activeSetupIsDeferred = scope && (readiness[activeSection]?.status === "not-needed" || readiness[activeSection]?.status === "deferred");
  const saveBar = !autoSave ? <div className="setup-save"><span>{saved && "Settings saved to the shared authority. Historical records were not changed."}</span><button className={controlClass("secondary")} type="button" onClick={() => void save()}><Save /> Save settings</button>{scope && <button className={controlClass("primary")} type="button" onClick={() => void completion()}><Check /> Complete configuration</button>}</div> : null;
  const configurationPanel = scope && openScopedSetup ? <><section className="module-settings-configuration"><div className="module-settings-configuration-head"><div><span className="eyebrow">Configuration</span><h2 ref={editorHeadingRef} id={`${scope}-settings-editor-heading`} tabIndex={-1}>{sections.find((item) => item.id === activeSection)?.title}</h2><p>{sections.find((item) => item.id === activeSection)?.description}</p></div></div>{tabs}{saveBar}<section id={`${scope}-panel-${activeSection}`} role="tabpanel" aria-labelledby={`${scope}-tab-${activeSection}`} className="setup-card settings-workflow-card">{scopedPanel}</section></section></> : null;
  const readinessOverview = scope ? <section className="settings-readiness" aria-label={`${scopeLabel(scope)} readiness`}><div><h2>Readiness overview</h2><p>One focused section at a time. Optional setup never blocks unrelated work.</p></div>{readinessGroups.map((group) => <section className="settings-readiness-group" aria-label={group.title} key={group.title}><h3>{group.title}</h3>{group.items.map((item) => { const itemState = sectionState(item), resolved = readiness[item.id]?.status === "not-needed" || readiness[item.id]?.status === "deferred"; return <article className="settings-readiness-row" key={item.id}><button type="button" className={controlClass("link", "touch") + " settings-readiness-open"} onClick={() => openSection(item.id, true)}><span className="settings-readiness-copy"><b>{item.id === "getting-started" ? "Configuration — " : ""}{item.title}</b><small>{itemState.detail}</small></span><strong>{itemState.label}</strong><span className="settings-readiness-cue">Configure ›</span></button><div className="settings-readiness-actions">{resolved ? <button className={controlClass("secondary")} type="button" onClick={() => { setReadinessStatus("needs-attention", item.id); openSection(item.id, true); }}>Restore</button> : <><button className={controlClass("secondary")} type="button" onClick={() => setReadinessStatus("not-needed", item.id)}>Mark not needed</button><button className={controlClass("secondary")} type="button" onClick={() => setReadinessStatus("deferred", item.id)}>Do later</button></>}</div></article>; })}</section>)}</section> : null;
  const visibleContent = scope ? <>{state && <section className="module-settings-header" aria-labelledby="module-readiness-heading"><div><span className="eyebrow">{scopeLabel(scope)} module</span><h2 id="module-readiness-heading">{state.label}</h2><p>{state.detail}</p></div>{!openScopedSetup && (state.href && !activeSetupIsDeferred ? <a className={controlClass("primary", "touch")} href={state.href}>{state.action}</a> : <button type="button" className={controlClass("primary", "touch")} onClick={() => { if (activeSetupIsDeferred) setReadinessStatus("needs-attention"); openSection(state.section, true); }}>{state.action}</button>)}</section>}{configurationPanel}{readinessOverview}</> : global;
  return <div className="settings-workflows" data-settings-scope={scope ?? "global"} onBlur={()=>{if(autoSave)void autosave.flush()}}>{autoSave && <SetupSaveStatus autosave={autosave}/>}{visibleContent}{(issues.length || previewIssues.length) > 0 && <section className="settings-validation" role="status"><AlertTriangle /><div><b>Review configuration</b>{(issues.length ? issues : previewIssues).map((item, index) => <p className={item.severity} key={item.path + index}>{item.message}</p>)}</div></section>}{!scope && saveBar}</div>;
}

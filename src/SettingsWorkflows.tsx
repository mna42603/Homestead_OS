import { useEffect, useState } from "react";
import { AlertTriangle, Check, Save, SlidersHorizontal } from "lucide-react";
import { capabilityRegistry, getSetupReadiness, moduleRegistry, updateSetupReadiness, type SettingValue, type SetupReadinessStatus } from "./settingsRegistry";
import {
  environmentOptions, futureOptions, loadSettingsWorkflow, preferenceOptions, protectionOptions,
  purposeOptions, saveSettingsWorkflow, speciesOptions, validateSettingsWorkflow, type SettingsWorkflowDraft,
  type WorkflowIssue,
} from "./settingsWorkflow";
import { controlClass } from "./controlSystem";
import "./settingsWorkflows.css";

export type SettingsWorkflowScope = "garden" | "livestock" | "property";
const labels: Record<string, string> = { "module.shell": "Application shell", "module.setup": "Homestead setup", "module.tasks": "Tasks", "module.calendar": "Calendar", "module.livestock": "Livestock", "module.garden": "Garden", "module.property": "Property & assets", "module.weather": "Weather", "module.business": "Farm business", "module.homeschool": "Homeschool" };
const descriptions: Record<string, string> = { "module.livestock": "Species, production, health, breeding, grazing, and withdrawal records.", "module.garden": "Growing areas, environments, protection, and seed-starting workflows.", "module.property": "Land map, property assets, infrastructure, and maintenance records.", "module.business": "Sales, expenses, production, and farm-business records.", "module.homeschool": "Learning plans and activities are planned for a future release.", "module.weather": "Forecast, history, and weather-aware planning." };
const capLabels = Object.fromEntries(capabilityRegistry.map((item) => [item.id, item.name]));
const livestockCaps = ["capability.poultry-records", "capability.livestock-health", "capability.livestock-breeding", "capability.livestock-grazing", "capability.livestock-withdrawal"];
const gardenCaps = ["capability.garden-heating", "capability.garden-seed-starting"];
const sharedCaps = ["capability.workforce-management", "capability.calendar-events"];
const propertyCaps = ["capability.property-assets", "capability.land-map", "capability.basemap-offline"];
const sectionId = (scope: SettingsWorkflowScope) => `module-settings:${scope}:configuration`;
const scopeLabel = (scope: SettingsWorkflowScope) => scope === "garden" ? "Garden" : scope === "livestock" ? "Livestock" : "Property";

function ChoiceList({ options, selected, onToggle }: { options: readonly (readonly [string, string])[]; selected: string[]; onToggle: (id: string) => void }) {
  return <div className="settings-choice-grid">{options.map(([id, label]) => <label className={selected.includes(id) ? "settings-choice selected" : "settings-choice"} key={id}><input type="checkbox" checked={selected.includes(id)} onChange={() => onToggle(id)} /><span><b>{label}</b></span>{selected.includes(id) && <Check aria-hidden="true" />}</label>)}</div>;
}

function derivedReadiness(scope: SettingsWorkflowScope, draft: SettingsWorkflowDraft) {
  if (scope === "livestock" && !(Array.isArray(draft.capabilities["capability.enabled-species"]?.value) && draft.capabilities["capability.enabled-species"].value.length)) return { status: "needs-attention" as const, label: "Needs one item", detail: "Choose at least one species before using livestock records." };
  if (scope === "garden" && !(Array.isArray(draft.capabilities["capability.growing-environments"]?.value) && draft.capabilities["capability.growing-environments"].value.length)) return { status: "needs-attention" as const, label: "Needs one item", detail: "Choose a growing environment before planning recommendations." };
  if (scope === "property" && draft.capabilities["capability.land-map"]?.enabled !== true) return { status: "needs-attention" as const, label: "Needs attention", detail: "Enable Land map when you are ready to use map context." };
  return { status: "complete" as const, label: "Ready for basic use", detail: "Recommended setup remains available whenever you need it." };
}

function persistedReadiness(status: SetupReadinessStatus, fallback: ReturnType<typeof derivedReadiness>) {
  if (status === "not-needed") return { label: "Not needed", detail: "This section is resolved and will not be treated as a readiness deficit." };
  if (status === "deferred") return { label: "Setup deferred", detail: "This section remains available without blocking other module workflows." };
  if (status === "complete") return { label: "Ready for basic use", detail: "Configuration is complete; you can review it any time." };
  return fallback;
}

export function SettingsWorkflows({ scope }: { scope?: SettingsWorkflowScope }) {
  const [draft, setDraft] = useState<SettingsWorkflowDraft>(() => loadSettingsWorkflow());
  const [issues, setIssues] = useState<WorkflowIssue[]>([]);
  const [saved, setSaved] = useState(false);
  const [openScopedSetup, setOpenScopedSetup] = useState(false);
  const [readiness, setReadiness] = useState(() => scope ? getSetupReadiness(sectionId(scope)) : null);
  useEffect(() => {
    const refresh = () => { setDraft(loadSettingsWorkflow()); setReadiness(scope ? getSetupReadiness(sectionId(scope)) : null); };
    window.addEventListener("hearthland-settings-change", refresh);
    return () => window.removeEventListener("hearthland-settings-change", refresh);
  }, [scope]);
  const setModule = (id: string, enabled: boolean) => { setDraft((current) => ({ ...current, modules: { ...current.modules, [id]: enabled } })); setSaved(false); };
  const setCapability = (id: string, patch: { enabled?: boolean; value?: SettingValue }) => { setDraft((current) => ({ ...current, capabilities: { ...current.capabilities, [id]: { ...current.capabilities[id], ...patch } } })); setSaved(false); };
  const selected = (id: string) => Array.isArray(draft.capabilities[id]?.value) ? draft.capabilities[id].value as string[] : [];
  const toggle = (id: string, option: string) => { const current = selected(id); setCapability(id, { value: current.includes(option) ? current.filter((item) => item !== option) : [...current, option] }); };
  const save = () => {
    try { const result = saveSettingsWorkflow(draft); setIssues(result.issues); setSaved(true); return true; }
    catch (error) { setIssues(error instanceof Error && "issues" in error ? (error as { issues: WorkflowIssue[] }).issues : [{ path: "settings", code: "invalid-value", message: "Settings could not be saved. Your entered values are still here; retry when ready.", severity: "error" }]); setSaved(false); return false; }
  };
  const setReadinessStatus = (status: SetupReadinessStatus) => {
    if (!scope) return;
    try { setReadiness(updateSetupReadiness(sectionId(scope), status)); setIssues([]); }
    catch (error) { setIssues([{ path: "readiness", code: "invalid-value", message: error instanceof Error ? error.message : "Readiness could not be saved. Retry when ready.", severity: "error" }]); }
  };
  const previewIssues = validateSettingsWorkflow(draft);
  const ToggleGrid = ({ ids, description }: { ids: string[]; description: string }) => <div className="settings-toggle-grid">{ids.map((id) => <label className="settings-toggle" key={id}><input type="checkbox" checked={draft.capabilities[id]?.enabled === true && draft.capabilities[id]?.value === true} onChange={(event) => setCapability(id, { enabled: event.target.checked, value: event.target.checked })} /><span><b>{capLabels[id]}</b><small>{description}</small></span></label>)}</div>;
  const livestock = <section className="setup-card settings-workflow-card"><div className="setup-card-title"><SlidersHorizontal /><div><h2>Livestock configuration</h2><p>Enable the species, purposes, and optional identity fields that should appear in livestock records.</p></div></div><h3>Enabled species</h3><ChoiceList options={speciesOptions} selected={selected("capability.enabled-species")} onToggle={(id) => toggle("capability.enabled-species", id)} /><h3>Production purposes</h3><ChoiceList options={purposeOptions} selected={selected("capability.production-purposes")} onToggle={(id) => toggle("capability.production-purposes", id)} /><ToggleGrid ids={livestockCaps} description="Existing records remain available if this capability is later disabled." /></section>;
  const garden = <section className="setup-card settings-workflow-card"><div className="setup-card-title"><SlidersHorizontal /><div><h2>Garden configuration</h2><p>Tell planning which growing spaces and interventions are available.</p></div></div><h3>Growing environments</h3><ChoiceList options={environmentOptions} selected={selected("capability.growing-environments")} onToggle={(id) => toggle("capability.growing-environments", id)} /><h3>Protection capabilities</h3><ChoiceList options={protectionOptions} selected={selected("capability.growing-protection")} onToggle={(id) => toggle("capability.growing-protection", id)} /><ToggleGrid ids={gardenCaps} description="Use this capability in future garden planning." /></section>;
  const property = <section className="setup-card settings-workflow-card"><div className="setup-card-title"><SlidersHorizontal /><div><h2>Property configuration</h2><p>Choose property and mapping capabilities without changing assets or historical land records.</p></div></div><ToggleGrid ids={propertyCaps} description="Turning this off keeps historical records safe and makes the workflow inactive." /><label>Basemap provider<select value={String(draft.capabilities["capability.basemap-provider"]?.value ?? "openstreetmap")} onChange={(event) => setCapability("capability.basemap-provider", { value: event.target.value })}><option value="openstreetmap">OpenStreetMap</option><option value="custom">Custom provider</option></select><small>This changes only future map presentation.</small></label></section>;
  const global = <><section className="setup-card settings-workflow-card"><div className="setup-card-title"><SlidersHorizontal /><div><h2>Modules</h2><p>Choose what this homestead uses. Detailed configuration is available inside each enabled module.</p></div></div><div className="settings-module-grid">{moduleRegistry.filter((module) => !["module.business", "module.homeschool"].includes(module.id)).map((module) => <label className={draft.modules[module.id] ? "settings-module selected" : "settings-module"} key={module.id}><input type="checkbox" checked={draft.modules[module.id] === true} disabled={module.required} onChange={(event) => setModule(module.id, event.target.checked)} /><span><b>{labels[module.id] ?? module.name}</b><small>{descriptions[module.id] ?? (module.required ? "Required for the application." : "Optional homestead module.")}</small></span>{module.required && <em>Required</em>}</label>)}</div></section><section className="setup-card settings-workflow-card"><div className="setup-card-title"><SlidersHorizontal /><div><h2>Farm operations</h2><p>These cross-cutting preferences guide task visibility, workforce planning, and seasonal recommendations.</p></div></div><div className="settings-date-grid"><label>Average last spring frost<input type="date" value={String(draft.capabilities["capability.last-spring-frost"]?.value ?? "")} onChange={(event) => setCapability("capability.last-spring-frost", { value: event.target.value })} /><small>Override the zone-based estimate when you have local observations.</small></label><label>Average first fall frost<input type="date" value={String(draft.capabilities["capability.first-fall-frost"]?.value ?? "")} onChange={(event) => setCapability("capability.first-fall-frost", { value: event.target.value })} /><small>Used to make planting windows more precise.</small></label></div><ChoiceList options={preferenceOptions} selected={selected("capability.operational-preferences")} onToggle={(id) => toggle("capability.operational-preferences", id)} /><ToggleGrid ids={sharedCaps} description="Keep records even when this workflow is inactive." /><h3>Future module interests</h3><ChoiceList options={futureOptions} selected={selected("capability.future-module-previews")} onToggle={(id) => toggle("capability.future-module-previews", id)} /></section></>;
  const scopedForm = scope === "livestock" ? livestock : scope === "garden" ? garden : scope === "property" ? property : global;
  const fallback = scope ? derivedReadiness(scope, draft) : null;
  const state = scope && fallback ? persistedReadiness(readiness?.status ?? fallback.status, fallback) : null;
  const completion = () => { if (save()) { setReadinessStatus("complete"); setOpenScopedSetup(false); } };
  const visibleContent = scope ? <>{state && <section className="settings-readiness" aria-labelledby="module-readiness-heading"><div><span className="eyebrow">{scopeLabel(scope)} module</span><h2 id="module-readiness-heading">Readiness overview</h2><p>Review one setup section at a time. Optional setup never blocks unrelated work.</p></div><article className="settings-readiness-row"><button type="button" className={controlClass("link", "touch") + " settings-readiness-open"} onClick={() => setOpenScopedSetup(true)}><span><b>Configuration</b><small>{state.detail}</small></span><strong>{state.label}</strong></button><div className="settings-readiness-actions">{readiness?.status === "not-needed" || readiness?.status === "deferred" ? <button className={controlClass("secondary")} type="button" onClick={() => { setReadinessStatus("needs-attention"); setOpenScopedSetup(true); }}>Restore</button> : <><button className={controlClass("secondary")} type="button" onClick={() => setReadinessStatus("not-needed")}>Mark not needed</button><button className={controlClass("secondary")} type="button" onClick={() => setReadinessStatus("deferred")}>Do later</button></>}</div></article></section>}{openScopedSetup && scopedForm}</> : global;
  return <div className="settings-workflows" data-settings-scope={scope ?? "global"}>{visibleContent}{(issues.length || previewIssues.length) > 0 && <section className="settings-validation" role="status"><AlertTriangle /><div><b>Review configuration</b>{(issues.length ? issues : previewIssues).map((item, index) => <p className={item.severity} key={item.path + index}>{item.message}</p>)}</div></section>}{(!scope || openScopedSetup) && <div className="setup-save"><span>{saved && "Settings saved to the shared authority. Historical records were not changed."}</span><button className={controlClass("secondary")} type="button" onClick={save}><Save /> Save settings</button>{scope && <button className={controlClass("primary")} type="button" onClick={completion}><Check /> Complete configuration</button>}</div>}</div>;
}
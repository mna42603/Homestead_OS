import { useEffect, useRef, useState } from "react";
import {
  Bell,
  CircleHelp,
  CalendarDays,
  Check,
  ChevronRight,
  CirclePlus,
  Egg,
  Leaf,
  Home,
  Menu,
  PawPrint,
  Search,
  Settings,
  Tractor,
  WifiOff,
  X,
} from "lucide-react";
import { loadChores } from "./choreStorage";
import { taskWorkLabel } from "./taskAssetLocation";
import { createTask } from "./taskRepository";
import { completeTaskOccurrence, reopenTaskOccurrence } from "./taskOperations";
import { ensureTaskSchedule } from "./taskScheduleSync";
import { listEvents, type CalendarEvent } from "./eventRepository";
import type { Task as Chore } from "./taskDomain";
import { LivestockPage } from "./LivestockPage";
import { SalesAdBuilder } from "./SalesAdBuilder";
import { AnimalProfile } from "./AnimalProfile";
import { TodoPage } from "./TodoPage";
import { CalendarPage } from "./CalendarPage";
import { MaintenanceOverview } from "./MaintenanceOverview";
import { WeatherCard } from "./WeatherCard";
import { WeatherHistoryPage } from "./WeatherHistoryPage";
import { PropertyPage } from "./PropertyPage";
import { AssetWorkspace } from "./AssetWorkspace";
import { GardenPage } from "./GardenPage";
import { SetupPage, type SetupTab } from "./SetupPage";
import { SettingsWorkflows, type SettingsWorkflowScope } from "./SettingsWorkflows";
import { hasHomesteadProfile, loadHomesteadProfile, type HomesteadProfile } from "./homesteadProfile";
import { loadOnboardingProgress, migrateLegacyOnboardingConfiguration } from "./onboardingFlow";
import { StartupExperience } from "./StartupExperience";
import { appRuntime } from "./demo/appMode";
import { demoRouteFor, normalizeDemoRoute } from "./demo/demoRegistry";
import { DemoUnavailable } from "./demo/DemoExperience";
import { faviconFromLogo, setDocumentFavicon } from "./documentBranding";
import { loadSessionAccount, type UserAccount } from "./userAccounts";
import { canCreateForCapability, canonicalNavigationRoute, navigationEligibility, navigationEligibilityForRoute } from "./navigationEligibility";
import { productionDataPlatform, type PlatformRuntimeState } from "./dataPlatformRuntime";
import { globalSearchModuleLabel, globalSearchRecordLabel, searchGlobalRecords, type GlobalSearchFilter } from "./globalSearch";
import { deriveNotifications, setNotificationState, unreadNotificationCount } from "./notificationCenter";
import { searchHelp } from "./helpRegistry";
import "./navigationSurfaces.css";

export type { Task as Chore } from "./taskDomain";


const initialChores: Chore[] = [];

const modules = [
  { icon: PawPrint, name: "Livestock", route: "livestock", stat: "View local records", color: "sage" },
  { icon: Leaf, name: "Garden", route: "garden", stat: "View local plans", color: "terracotta" },
  { icon: Tractor, name: "Property", route: "property", stat: "View local assets", color: "blue" },
];

const siteFonts:Record<HomesteadProfile["brandFont"],{body:string;heading:string}>={hearthland:{body:"DM Sans, sans-serif",heading:"Newsreader, Georgia, serif"},modern:{body:"system-ui, sans-serif",heading:"system-ui, sans-serif"},classic:{body:"Georgia, serif",heading:"Georgia, serif"},friendly:{body:"Trebuchet MS, sans-serif",heading:"Trebuchet MS, sans-serif"},clean:{body:"Arial, Helvetica, sans-serif",heading:"Arial, Helvetica, sans-serif"}};

function setupTabForRoute(route: string): SetupTab {
  if (route === "landmap" || route === "setup/land") return "land";
  if (route === "weather-settings" || route === "setup/weather") return "weather";
  if (route === "setup/users") return "users";
  if (route === "setup/backup") return "backup";
  if (route === "setup/network") return "network";
  return "profile";
}

function isSetupRoute(route: string) {
  return route === "setup" || route.startsWith("setup/") || route === "landmap" || route === "weather-settings";
}
type ModuleSettingsRoute = { scope: SettingsWorkflowScope; section?: string };
function moduleSettingsRoute(route: string): ModuleSettingsRoute | null {
  const match = /^(garden|livestock|property)\/settings(?:\/([a-z-]+))?$/.exec(route);
  return match ? { scope: match[1] as SettingsWorkflowScope, section: match[2] } : null;
}
function ModuleSettingsPage({ scope, section }: ModuleSettingsRoute) {
  const label = scope === "garden" ? "Garden" : scope === "livestock" ? "Livestock" : "Property & Equipment";
  return <section><div className="page-title"><div><span className="eyebrow">{label} module</span><h1>{label} settings</h1><p>These settings use the shared homestead authority and keep detailed configuration focused one section at a time.</p></div></div><SettingsWorkflows scope={scope} section={section} onSectionChange={(next) => { window.location.hash = `${scope}/settings/${next}`; }} /></section>;
}
export function countRemaining<T extends {done:boolean}>(chores: T[]): number {
  return chores.filter((chore) => !chore.done).length;
}

export function shouldShowStartup(hash: string): boolean {
  return hash.replace(/^#/, "").trim() === "";
}

export function App() {
  useEffect(() => { migrateLegacyOnboardingConfiguration(); }, []);
  const [firstStart] = useState(() => !hasHomesteadProfile());
  const [showStartup, setShowStartup] = useState(() => shouldShowStartup(window.location.hash));
  const [chores, setChores] = useState(() => loadChores(initialChores));
  const [calendarEvents, setCalendarEvents] = useState<CalendarEvent[]>(() => listEvents());
  const [homestead, setHomestead] = useState(loadHomesteadProfile);
  const [menuOpen, setMenuOpen] = useState(false);
  const menuButtonRef = useRef<HTMLButtonElement>(null);
  const [composerOpen, setComposerOpen] = useState(false);
  const [newChore, setNewChore] = useState("");
  const [today, setToday] = useState("");
  const [overviewError, setOverviewError] = useState("");
  const [searchQuery, setSearchQuery] = useState("");
  const [searchFilter, setSearchFilter] = useState<GlobalSearchFilter>("all");
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchRevision, setSearchRevision] = useState(0);
  const [notificationsOpen, setNotificationsOpen] = useState(false);
  const [helpOpen, setHelpOpen] = useState(false);
  const [helpQuery, setHelpQuery] = useState("");
  const [notificationRevision, setNotificationRevision] = useState(0);
  const searchInputRef = useRef<HTMLInputElement>(null);
  const [account, setAccount] = useState<UserAccount | null>(() => loadSessionAccount());
  const [platformState, setPlatformState] = useState<PlatformRuntimeState>(() => productionDataPlatform.state);
  const [onboardingProgress, setOnboardingProgress] = useState(loadOnboardingProgress);
  const [eligibleModules, setEligibleModules] = useState(() => navigationEligibility(loadSessionAccount()));
  const [route, setRoute] = useState(
    () => canonicalNavigationRoute(normalizeDemoRoute(window.location.hash.slice(1) || (hasHomesteadProfile() ? "overview" : "setup"))),
  );
  useEffect(
    () =>
      setToday(
        new Intl.DateTimeFormat("en-US", {
          weekday: "long",
          month: "long",
          day: "numeric",
        }).format(new Date()),
      ),
    [],
  );
  useEffect(() => {
    if (firstStart) return;
    const timer = window.setTimeout(() => setShowStartup(false), 1600);
    return () => window.clearTimeout(timer);
  }, [firstStart]);
  useEffect(() => { const refreshTasks=()=>setChores(loadChores(initialChores)); window.addEventListener("hearthland-task-change",refreshTasks); window.addEventListener("hearthland-assets-change",refreshTasks); window.addEventListener("hearthland-land-change",refreshTasks); return()=>{window.removeEventListener("hearthland-task-change",refreshTasks);window.removeEventListener("hearthland-assets-change",refreshTasks);window.removeEventListener("hearthland-land-change",refreshTasks)}; }, []);
  useEffect(() => { const refreshEvents=()=>setCalendarEvents(listEvents()); window.addEventListener("hearthland-calendar-change",refreshEvents); return()=>window.removeEventListener("hearthland-calendar-change",refreshEvents); }, []);
  useEffect(() => {
    const updateBrand = () => setHomestead(loadHomesteadProfile());
    const previewTheme = (event:Event) => setHomestead((current)=>({...current,...(event as CustomEvent<Partial<HomesteadProfile>>).detail}));
    window.addEventListener("hearthland-profile-change", updateBrand);
    window.addEventListener("hearthland-theme-preview", previewTheme);
    return () => { window.removeEventListener("hearthland-profile-change", updateBrand); window.removeEventListener("hearthland-theme-preview", previewTheme); };
  }, []);
  useEffect(() => {
    const refresh = () => setPlatformState(productionDataPlatform.state);
    window.addEventListener("hearthland-data-platform-ready", refresh);
    window.addEventListener("hearthland-data-platform-error", refresh);
    return () => {
      window.removeEventListener("hearthland-data-platform-ready", refresh);
      window.removeEventListener("hearthland-data-platform-error", refresh);
    };
  }, []);
  useEffect(() => {
    const refresh = () => { const next = loadSessionAccount(); setAccount(next); setEligibleModules(navigationEligibility(next)); };
    window.addEventListener("hearthland-auth-change", refresh);
    window.addEventListener("hearthland-settings-change", refresh);
    window.addEventListener("hearthland-policy-change", refresh);
    window.addEventListener("hearthland-context-change", refresh);
    return () => { window.removeEventListener("hearthland-auth-change", refresh); window.removeEventListener("hearthland-settings-change", refresh); window.removeEventListener("hearthland-policy-change", refresh); window.removeEventListener("hearthland-context-change", refresh); };
  }, []);
  useEffect(() => {
    const refresh = () => setOnboardingProgress(loadOnboardingProgress());
    window.addEventListener("hearthland-onboarding-change", refresh);
    return () => window.removeEventListener("hearthland-onboarding-change", refresh);
  }, []);
  useEffect(() => {
    const focusSearch = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") { event.preventDefault(); searchInputRef.current?.focus(); setSearchOpen(true); }
      if (event.key === "Escape" && document.activeElement === searchInputRef.current) { setSearchOpen(false); searchInputRef.current?.blur(); }
    };
    document.addEventListener("keydown", focusSearch);
    return () => document.removeEventListener("keydown", focusSearch);
  }, []);
  useEffect(() => {
    const refresh = () => setSearchRevision((revision) => revision + 1);
    const events = ["hearthland-task-change", "hearthland-calendar-change", "hearthland-identity-change", "hearthland-livestock-change", "hearthland-garden-change", "hearthland-garden-records-change", "hearthland-assets-change", "hearthland-land-change", "hearthland-maintenance-change"];
    events.forEach((event) => window.addEventListener(event, refresh));
    return () => events.forEach((event) => window.removeEventListener(event, refresh));
  }, []);
  useEffect(() => {
    if (!menuOpen) return;
    const closeOnEscape = (event: KeyboardEvent) => { if (event.key === "Escape") closeMenu(); };
    document.addEventListener("keydown", closeOnEscape);
    return () => document.removeEventListener("keydown", closeOnEscape);
  }, [menuOpen]);
  useEffect(() => {
    let active = true;
    document.title = homestead.name.trim() ? `${homestead.name.trim()} · Homestead OS` : "Homestead OS";
    void faviconFromLogo(homestead.logoDataUrl).then((favicon) => { if (active) setDocumentFavicon(favicon); });
    return () => { active = false; };
  }, [homestead.logoDataUrl, homestead.name]);
  useEffect(() => {
    const updateRoute = () => {
      const raw = window.location.hash.slice(1) || (hasHomesteadProfile() ? "overview" : "setup");
      const next = canonicalNavigationRoute(normalizeDemoRoute(raw));
      if (next !== raw) window.history.replaceState(null, "", "#" + next);
      setRoute(next);
    };
    updateRoute();
    window.addEventListener("hashchange", updateRoute);
    return () => window.removeEventListener("hashchange", updateRoute);
  }, []);
  const onboardingComplete = onboardingProgress.completed.every(Boolean);
  const visibleNavigation = onboardingComplete ? eligibleModules : eligibleModules.filter((item) => item.moduleId === "module.setup");
  useEffect(() => { if (!onboardingComplete && !isSetupRoute(route)) window.location.hash = "setup/profile"; }, [onboardingComplete, route]);
  const activeChores=chores.filter(chore=>!chore.archived);
  const remaining = countRemaining(activeChores);
  const selectedFonts=siteFonts[homestead.brandFont]??siteFonts.hearthland;
  const siteTheme = {"--site-font":selectedFonts.body,"--site-heading-font":selectedFonts.heading,...(homestead.applyBrandTheme?{"--green":homestead.brandPrimary,"--sage":homestead.brandSecondary,"--cream":homestead.brandBackground,"--site-bg":homestead.brandBackground,"--site-surface":homestead.brandSurface,"--site-text":homestead.brandText,"--site-accent":homestead.brandAccent}:{})} as React.CSSProperties;
  const routeMetadata = demoRouteFor(route);
  const scopedSettings = moduleSettingsRoute(route);
  const routeEligibility = navigationEligibilityForRoute(route, account);
  const blockedModule = routeEligibility && !routeEligibility.allowed ? routeEligibility : null;
  const homesteadName = homestead.name.trim() || "your homestead";
  const avatar = homesteadName.split(/\s+/).map((part) => part[0]).join("").slice(0, 2).toUpperCase() || "H";
  const recentSearchIds = (() => { try { const value = JSON.parse(sessionStorage.getItem("hearthland.search.recent.v1") ?? "[]"); return Array.isArray(value) ? value.filter((item): item is string => typeof item === "string") : []; } catch { return []; } })();
  const rawSearchState = searchGlobalRecords(searchQuery, account, searchFilter, recentSearchIds);
  const searchState = platformState === "blocked" ? { results: [], freshness: "unavailable" as const, reason: "unavailable" as const } : rawSearchState;
  const notifications = deriveNotifications(account, platformState);
  const unreadNotifications = unreadNotificationCount(notifications);
  const helpResults = searchHelp(helpQuery);
  void notificationRevision;
  void searchRevision;

  function addChore(event: React.FormEvent) {
    event.preventDefault();
    const title = newChore.trim();
    if (!title) return;
    const task=createTask({ id: crypto.randomUUID(), occurrenceId:crypto.randomUUID(), title, detail: "General / New task", dueDate:new Date().toISOString().slice(0,10), time: "Today", done: false, tone: "sage", source:"manual" });
    ensureTaskSchedule(task);
    setChores(loadChores(initialChores));
    setNewChore("");
    setComposerOpen(false);
  }

  function closeMenu() {
    setMenuOpen(false);
    window.requestAnimationFrame(() => menuButtonRef.current?.focus());
  }

  return (
    <>
      {showStartup && <StartupExperience firstStart={firstStart} homestead={homestead} onContinue={() => { window.location.hash = "setup/profile"; setShowStartup(false); }} />}
    <div className={appRuntime.isDemo ? "shell demo-shell" : "shell"} style={siteTheme} data-feedback-id="app.shell">
      <aside className={menuOpen ? "sidebar open" : "sidebar"}>
        <div className="brand">
          {homestead.logoDataUrl ? <img className="brand-logo" src={homestead.logoDataUrl} alt={(homestead.name || "Homestead") + " logo"} /> : <span className="brand-mark">{(homestead.name.trim() || "H").slice(0, 1).toUpperCase()}</span>}
          <span>
            <strong>{homestead.name.trim() || "Your"}</strong>
            <small>Homestead OS</small>
          </span>
        </div>
        <button
          className="close-menu"
          aria-label="Close navigation"
          onClick={closeMenu}
        >
          <X />
        </button>
        <nav aria-label="Main navigation" data-feedback-id="app.navigation" data-feedback-type="section" data-feedback-label="Main navigation">
          <p className="nav-label">Homestead</p>
          {visibleNavigation.filter((item) => item.allowed && item.section === "homestead").map((item) => {
            const Icon = item.moduleId === "module.shell" ? Home : item.moduleId === "module.setup" ? Settings : item.moduleId === "module.tasks" ? Check : CalendarDays;
            const active = item.moduleId === "module.setup" ? isSetupRoute(route) : route === item.route;
            return <a className={active ? "active" : ""} href={"#" + item.route} key={item.moduleId} onClick={() => setMenuOpen(false)}><Icon />{item.label}{item.moduleId === "module.tasks" && <b>{remaining}</b>}</a>;
          })}
          <p className="nav-label">Modules</p>
          {visibleNavigation.filter((item) => item.allowed && item.section === "modules").map((item) => {
            const Icon = item.moduleId === "module.livestock" ? PawPrint : item.moduleId === "module.garden" ? Leaf : item.moduleId === "module.property" ? Tractor : item.moduleId === "module.weather" ? WifiOff : Home;
            return <a className={route === item.route || route.startsWith(item.route + "/") || (item.route === "livestock" && ["animal-profile", "sales-ad"].includes(route)) ? "active" : ""} href={"#" + item.route} key={item.moduleId} onClick={() => setMenuOpen(false)}><Icon />{item.label}</a>;
          })}
        </nav>
        <div className="local-card">
          <WifiOff />
          <div>
            <strong>{appRuntime.isDemo ? "Demo data stays in this browser" : platformState === "authoritative" ? "SQLite data platform active" : platformState === "blocked" ? "Data migration needs attention" : "Local setup compatibility"}</strong>
            <small>{appRuntime.isDemo ? "Not backed up or synchronized" : platformState === "authoritative" ? "Transactional local API" : platformState === "blocked" ? productionDataPlatform.error ?? "Review data diagnostics" : "Sign in to complete migration"}</small>
          </div>
        </div>
        {visibleNavigation.some((item) => item.moduleId === "module.setup" && item.allowed) && <a className={isSetupRoute(route) ? "settings active" : "settings"} href="#setup/profile" onClick={() => setMenuOpen(false)}><Settings />Settings</a>}
      </aside>
      {menuOpen && (
        <button
          className="scrim"
          aria-label="Close menu"
          onClick={closeMenu}
        />
      )}
      <nav className="mobile-navigation" aria-label="Mobile navigation">
        {visibleNavigation.filter((item) => item.allowed).map((item) => {
          const Icon = item.moduleId === "module.shell" ? Home : item.moduleId === "module.setup" ? Settings : item.moduleId === "module.tasks" ? Check : item.moduleId === "module.calendar" ? CalendarDays : item.moduleId === "module.livestock" ? PawPrint : item.moduleId === "module.garden" ? Leaf : item.moduleId === "module.property" ? Tractor : WifiOff;
          const active = item.moduleId === "module.setup" ? isSetupRoute(route) : route === item.route || (item.moduleId === "module.livestock" && ["animal-profile", "sales-ad"].includes(route));
          return <a className={active ? "active" : ""} href={"#" + item.route} key={item.moduleId}><Icon /><span>{item.label}</span></a>;
        })}
      </nav>

      <main>
        <header>
          <button
            ref={menuButtonRef}
            className="menu-button"
            aria-label="Open navigation"
            onClick={() => setMenuOpen(true)}
          >
            <Menu />
          </button>
          {appRuntime.isDemo ? <div className="topbar-status" data-feedback-id="demo.local-session">Browser-local preview · LOCAL</div> : !onboardingComplete ? <div className="topbar-status">Finish setup to unlock your homestead.</div> : <>
            <div className="search"><Search aria-hidden="true" /><input ref={searchInputRef} aria-label="Search" aria-expanded={searchOpen} aria-controls="global-search-results" placeholder="Search your homestead" value={searchQuery} onFocus={() => setSearchOpen(true)} onChange={(event) => { setSearchQuery(event.target.value); setSearchOpen(true); }} />{searchOpen && <section className="search-results" id="global-search-results" aria-label="Search results" role="region"><div className="search-filters" aria-label="Filter search results"><button className={searchFilter === "all" ? "active" : ""} onClick={() => setSearchFilter("all")}>All</button>{[...new Set(searchState.results.map((item) => item.moduleId))].map((moduleId) => <button className={searchFilter === moduleId ? "active" : ""} key={moduleId} onClick={() => setSearchFilter(moduleId)}>{globalSearchModuleLabel(moduleId)}</button>)}</div>{searchState.results.length ? <div className="search-result-list">{searchState.results.map((item) => <a href={"#" + item.route} key={item.recordType + ":" + item.id} onClick={() => { item.open?.(); const next = [item.id, ...recentSearchIds.filter((id) => id !== item.id)].slice(0, 8); sessionStorage.setItem("hearthland.search.recent.v1", JSON.stringify(next)); setSearchQuery(""); setSearchOpen(false); }}><span><b>{item.label}</b><small>{globalSearchModuleLabel(item.moduleId)} · {globalSearchRecordLabel(item.recordType)}{item.summary ? ` · ${item.summary}` : ""}</small></span></a>)}</div> : <p className="search-empty" role="status">{searchState.reason === "unauthorized" ? "No included records are available to this participant." : searchState.reason === "unavailable" ? "Search is unavailable until the local data migration is repaired; records were not changed." : searchQuery.trim() ? "No authorized included records match this search." : "Search tasks, records, places, and people. Recent items appear here after you open them."}</p>}<small className="search-freshness">Search reads current authorized local records; no separate index is retained.</small></section>}</div>
          </>}
<div className="help-center"><button className="notification-button" aria-label="Help and FAQ" aria-expanded={helpOpen} onClick={() => setHelpOpen((open) => !open)}><CircleHelp /></button>{helpOpen && <section className="notification-panel" aria-label="Help and FAQ"><header><b>Help and FAQ</b></header><input aria-label="Search help" placeholder="Search help" value={helpQuery} onChange={(event) => setHelpQuery(event.target.value)} />{helpResults.map((item) => <article key={item.id}><a href={"#" + item.target} onClick={() => setHelpOpen(false)}><b>{item.summary}</b><small>{item.detail}</small></a></article>)}<footer>Available offline. Guidance describes current supported behavior only.</footer></section>}</div><div className="notification-center"><button className="notification-button" aria-label="Notifications" aria-expanded={notificationsOpen} onClick={() => setNotificationsOpen((open) => !open)}><Bell />{unreadNotifications > 0 && <b>{unreadNotifications}</b>}</button>{notificationsOpen && <section className="notification-panel" aria-label="Notifications and service health"><header><b>Notifications</b><button onClick={() => notifications.filter((item) => !item.read).forEach((item) => setNotificationState(item.id, { read: true }))}>Mark all read</button></header>{notifications.length ? notifications.map((item) => <article key={item.id} className={item.severity}><a href={"#" + item.route} onClick={() => { setNotificationState(item.id, { read: true }); setNotificationsOpen(false); }}><b>{item.title}</b><small>{item.detail}</small></a><button aria-label={`Snooze ${item.title}`} onClick={() => setNotificationState(item.id, { dismissedUntil: new Date(Date.now() + 86400000).toISOString() })}>Snooze</button></article>) : <p role="status">No authorized operational notifications.</p>}<footer>Service health reflects this installation only. Sync, licensing, signing, and updates appear only when their services exist.</footer></section>}</div>          <a className="avatar" href="#setup/users" aria-label={`Open profile and access settings for ${account?.display_name ?? homesteadName}`}>{avatar}</a>
        </header>
        <div className="content" id="overview" data-page-id={routeMetadata?.pageId ?? "page.not-found"} data-feedback-id={routeMetadata ? `${routeMetadata.pageId}.root` : "page.not-found.root"} data-feedback-type="page" data-feedback-label={routeMetadata?.pageTitle ?? "Page not found"}>
          {!routeMetadata && !scopedSettings ? (
            <section className="empty-state" role="status"><span className="eyebrow">Page unavailable</span><h1>That page is not available</h1><p>It may have moved, be unavailable for this installation, or require an enabled module.</p><a className="primary" href="#overview">Return to overview</a></section>
          ) : blockedModule ? (
            <section className="empty-state" role="status"><span className="eyebrow">Module unavailable</span><h1>{blockedModule.label} is not currently available</h1><p>{blockedModule.reason === "unauthorized" ? "Your current participant permissions do not include this module." : "This module is disabled in Homestead Settings. Historical records remain preserved and will return when it is reenabled."}</p><a className="primary" href="#setup/profile">Open Homestead Settings</a></section>
          ) : !onboardingComplete || isSetupRoute(route) ? (
            <SetupPage tab={setupTabForRoute(route)} />
          ) : scopedSettings ? (
            <ModuleSettingsPage {...scopedSettings} />
          ) : route === "tasks" ? (
            <TodoPage />
          ) : route === "calendar" ? (
            <CalendarPage />
          ) : route === "livestock" ? (
            <LivestockPage />
          ) : route === "animal-profile" ? (
            <AnimalProfile />
          ) : route === "sales-ad" ? (
            <SalesAdBuilder />
          ) : route === "property" ? (
            <><AssetWorkspace /><PropertyPage /></>
          ) : route === "garden" ? (
            <GardenPage />          ) : route === "weather-history" ? (
            <WeatherHistoryPage />
          ) : (
            <>
              <section className="welcome">
                <div>
                  <p>{today || "Today"}</p>
                  <h1>Welcome to {homesteadName}.</h1>
                  <span>Here’s what’s happening around the homestead.</span>
                </div>
                {canCreateForCapability("capability.task-lifecycle", account) && <button
                  className="primary"
                  data-feedback-id="page.overview.primary-action"
                  onClick={() => setComposerOpen(true)}
                >
                  <CirclePlus />
                  Add a task
                </button>}
              </section>
              {appRuntime.isDemo ? <DemoUnavailable title="Live weather is unavailable in preview">No external weather provider is contacted. The dedicated demo build blocks all network connections.</DemoUnavailable> : <WeatherCard />}

              {overviewError&&<p className="form-error operational-error">{overviewError}</p>}
              <section className="section-head">
                <div>
                  <h2>Today’s chores</h2>
                  <p>{remaining} left to finish</p>
                </div>
                <a href="#tasks">
                  View all <ChevronRight />
                </a>
              </section>
              <div className="chores">
                {activeChores.map((chore) => (
                  <article
                    className={chore.done ? "chore done" : "chore"}
                    key={chore.id}
                    data-feedback-id="overview.tasks"
                    data-entity-type="task"
                    data-demo-record-id={String(chore.id)}
                  >
                    <button
                      aria-label={`${chore.done ? "Reopen" : "Complete"} ${chore.title}`}
                      onClick={() => { const operation=chore.done?reopenTaskOccurrence(chore.id,{surface:"overview"}):completeTaskOccurrence(chore.id,{surface:"overview"}); if(!operation.ok)setOverviewError(operation.message);else setOverviewError(""); setChores(loadChores(initialChores)); }}
                    >
                      {chore.done && <Check />}
                    </button>
                    <span className={`task-dot ${chore.tone}`} />
                    <div>
                      <h3>{chore.title}</h3>
                      <p>{chore.detail}{taskWorkLabel(chore).locationName ? ` · ${taskWorkLabel(chore).locationName}` : ""}</p>
                    </div>
                    <time>{chore.time}</time>
                  </article>
                ))}
              </div>

              <MaintenanceOverview />
              <section className="section-head module-head"><div><h2>Upcoming events</h2><p>Standalone calendar events</p></div><a href="#calendar">Open calendar <ChevronRight /></a></section>
              <div className="chores">{calendarEvents.filter(event=>event.startDate>=new Date().toISOString().slice(0,10)).sort((a,b)=>a.startDate.localeCompare(b.startDate)).slice(0,4).map(event=><article className="chore" key={event.id}><span className="task-dot blue"/><div><h3>{event.title}</h3><p>{event.startDate}{event.allDay?" / All day":` / ${event.startTime}`}</p></div><time>{event.categoryId}</time></article>)}</div>
              <section className="section-head module-head">
                <div>
                  <h2>Around the homestead</h2>
                  <p>A quick look at your active modules</p>
                </div>
              </section>
              <div className="module-grid">
                {modules.filter(({ route: moduleRoute }) => eligibleModules.some((item) => item.allowed && item.route === moduleRoute)).map(({ icon: Icon, name, route: moduleRoute, stat, color }) => (
                  <a
                    href={`#${moduleRoute}`}
                    className="module-card"
                    key={name}
                    data-feedback-id="overview.modules"
                  >
                    <span className={`module-icon ${color}`}>
                      <Icon />
                    </span>
                    <div>
                      <h3>{name}</h3>
                      <p>{stat}</p>
                    </div>
                    <ChevronRight />
                  </a>
                ))}
              </div>
              <p className="privacy-note">
                <WifiOff />
                Everything shown here is stored on this computer.
              </p>
            </>
          )}
        </div>
      </main>

      {composerOpen && (
        <div
          className="modal-backdrop"
          onMouseDown={() => setComposerOpen(false)}
        >
          <form
            className="modal"
            onSubmit={addChore}
            onMouseDown={(e) => e.stopPropagation()}
          >
            <button
              type="button"
              className="modal-close"
              aria-label="Close"
              onClick={() => setComposerOpen(false)}
            >
              <X />
            </button>
            <span className="eyebrow">New task</span>
            <h2>What needs doing?</h2>
            <p>Add a quick chore. You can fill in more details later.</p>
            <label>
              Task name
              <input
                autoFocus
                value={newChore}
                onChange={(e) => setNewChore(e.target.value)}
                placeholder="e.g. Check pasture fence"
                maxLength={120}
              />
            </label>
            <div className="modal-actions">
              <button type="button" onClick={() => setComposerOpen(false)}>
                Cancel
              </button>
              <button className="primary" type="submit">
                Add task
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
    </>
  );
}




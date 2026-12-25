import { DeviceCheckPage } from "./DeviceCheckPage";
import "./processControls.css";
import "./processRefinement.css";
import { QuickTaskAssignment } from "./QuickTaskAssignment";
import "./homePresentation.css";
import { OverviewEventCard } from "./OverviewEventCard";
import { PendingSaveRecovery } from "./PendingSaveRecovery";
import { pageDataOwners } from "./pageDataOwners";
import type { GlobalSearchResult } from "./globalSearch";
import { DeferredPage } from "./DeferredPage";
import { lazy, useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { addDateOnly, dateOnlyFromLocalDate } from "./canonicalValues";
import { useWorkPage, WorkPageControls } from "./useWorkPage";
import {
  Bell,
  BookOpen,
  CalendarDays,
  Check,
  ChevronRight,
  CirclePlus,
  Egg,
  Leaf,
  Home,
  Menu,
  Package,
  PawPrint,
  Search,
  Settings,
  Sparkles,
  Tractor,
  WifiOff,
  X,
} from "lucide-react";
import { loadChores } from "./choreStorage";
import { taskWorkLabel } from "./taskAssetLocation";
import { completeTaskOccurrence, completeTaskWork, createManualTaskWork, reopenTaskOccurrence, taskCreationPermission, taskNeedsCompletionDetails, usesServerTaskCompletion } from "./taskOperations";
import { runOverviewChoreAction } from "./overviewChoreAction";
import { openTask } from "./taskNavigation";
import { OperationalState } from "./OperationalState";
import { saveStandaloneEvent, listEvents, migrateEvent, type CalendarEvent } from "./eventRepository";
import { migrateTask, type Task as Chore } from "./taskDomain";
const LivestockPage = lazy(() => import("./LivestockPage").then(module => ({ default: module.LivestockPage })));
const SalesAdBuilder = lazy(() => import("./SalesAdBuilder").then(module => ({ default: module.SalesAdBuilder })));
const AnimalProfile = lazy(() => import("./AnimalProfile").then(module => ({ default: module.AnimalProfile })));
import { TodoPage } from "./TodoPage";
import { CalendarPage } from "./CalendarPage";
import { MaintenanceOverview } from "./MaintenanceOverview";
import { WeatherCard } from "./WeatherCard";
const WeatherHistoryPage = lazy(() => import("./WeatherHistoryPage").then(module => ({ default: module.WeatherHistoryPage })));
const HomeschoolPage = lazy(() => import("./HomeschoolPage").then(module => ({ default: module.HomeschoolPage })));
const PropertyPage = lazy(() => import("./PropertyPage").then(module => ({ default: module.PropertyPage })));
const GardenPage = lazy(() => import("./GardenPage").then(module => ({ default: module.GardenPage })));
const InventoryPage = lazy(() => import("./InventoryPage").then(module => ({ default: module.InventoryPage })));
import type { SetupTab } from "./SetupPage";
const SetupPage = lazy(() => import("./SetupPage").then(module => ({ default: module.SetupPage })));
import { SettingsWorkflows, type SettingsWorkflowScope } from "./SettingsWorkflows";
import { hasHomesteadProfile, loadHomesteadProfile, type HomesteadProfile } from "./homesteadProfile";
import { hasHavenPalette } from "./havenCreek";
import "./havenCreek.css";
import { SuiteRail } from "./suite/SuiteRail";
import { SuiteCard } from "./suite/SuiteCard";
import { loadSuiteConfig, type SuiteConfig } from "./suite/suiteConfig";
import { StartupExperience } from "./StartupExperience";
import { appRuntime } from "./demo/appMode";
import { demoRouteFor, normalizeDemoRoute } from "./demo/demoRegistry";
import { DemoUnavailable } from "./demo/DemoExperience";
import { DemoStoryPanel } from "./demo/DemoStoryPanel";
import { faviconFromLogo, setDocumentFavicon } from "./documentBranding";
import { canAccess, loadSessionAccount, type UserAccount } from "./userAccounts";
import { canCreateForCapability, canonicalNavigationRoute, navigationEligibility, navigationEligibilityForRoute, type NavigationEligibility } from "./navigationEligibility";
import { productionDataPlatform, type PlatformRuntimeState } from "./dataPlatformRuntime";
import { deriveNotifications, setNotificationState, unreadNotificationCount } from "./notificationCenter";
import "./navigationSurfaces.css";
import { useModalSurface } from "./components/AccessibleDialog";
import { Walkthrough } from "./WalkthroughDialog";
import { latestWalkthroughRelease, nextWalkthroughRelease, type WalkthroughRelease } from "./walkthrough";

export type { Task as Chore } from "./taskDomain";

export function isPropertyWorkspaceRoute(route: string) {
  return route === "property" || route === "property/land" || route === "property/assets" || route === "property/expenses";
}

const initialChores: Chore[] = [];

const modules = [
  { icon: PawPrint, name: "Livestock", route: "livestock", stat: "View local records", color: "sage" },
  { icon: Leaf, name: "Garden", route: "garden", stat: "View local plans", color: "terracotta" },
  { icon: Tractor, name: "Property", route: "property", stat: "View local assets", color: "blue" },
  { icon: Package, name: "Inventory", route: "inventory", stat: "Track shared supplies", color: "sage" },
];

const siteFonts:Record<HomesteadProfile["brandFont"],{body:string;heading:string}>={hearthland:{body:"DM Sans, sans-serif",heading:"Newsreader, Georgia, serif"},modern:{body:"system-ui, sans-serif",heading:"system-ui, sans-serif"},classic:{body:"Georgia, serif",heading:"Georgia, serif"},friendly:{body:"Trebuchet MS, sans-serif",heading:"Trebuchet MS, sans-serif"},clean:{body:"Arial, Helvetica, sans-serif",heading:"Arial, Helvetica, sans-serif"}};

function setupTabForRoute(route: string): SetupTab {
  if (route === "landmap" || route === "setup/land") return "land";
  if (route === "weather-settings" || route === "setup/weather") return "weather";
  if (route === "setup/external") return "external";
  if (route === "setup/users") return "users";
  if (route === "setup/backup") return "backup";
  if (route === "setup/network") return "network";
  if (route === "setup/updates") return "updates";
  return "profile";
}

function isSetupRoute(route: string) {
  return route === "setup" || route.startsWith("setup/") || route === "landmap" || route === "weather-settings";
}
type ModuleSettingsRoute = { scope: SettingsWorkflowScope; section?: string };

export function isPrimaryNavigationRouteActive(item: Pick<NavigationEligibility, "moduleId" | "route">, route: string) {
  if (item.moduleId === "module.setup") return isSetupRoute(route);
  if (item.moduleId === "module.livestock" && ["animal-profile", "sales-ad"].includes(route)) return true;
  return route === item.route || route.startsWith(item.route + "/");
}
export function moduleSettingsRoute(route: string): ModuleSettingsRoute | null {
  const match = /^(garden|livestock|property)\/settings(?:\/([a-z-]+))?$/.exec(route);
  return match ? { scope: match[1] as SettingsWorkflowScope, section: match[2] } : null;
}

function ModuleSettingsPage({ scope, section }: ModuleSettingsRoute) {
  const label = scope === "garden" ? "Garden" : scope === "livestock" ? "Livestock" : "Property & Equipment";
  return <section className="module-settings-page"><div className="page-title"><div><span className="eyebrow">{label} module</span><h1>{label} settings</h1><p>Choose how this module works for your homestead. Configure one section at a time.</p></div></div><SettingsWorkflows scope={scope} section={section} onSectionChange={(next) => { window.location.hash = `${scope}/settings/${next}`; }} /></section>;
}
export function countRemaining<T extends {done:boolean}>(chores: T[]): number {
  return chores.filter((chore) => !chore.done).length;
}

export function shouldShowStartup(hash: string): boolean {
  return hash.replace(/^#/, "").trim() === "";
}

export function notificationPanelOpenForRouteChange(open: boolean, routeChanged: boolean): boolean {
  return routeChanged ? false : open;
}

export function shouldCloseTransientDialogForKey(key: string): boolean {
  return key === "Escape";
}

export function searchQueryAfterKey(query: string, key: string, keyAlreadyHandled = false): string {
  return key === "Escape" && !keyAlreadyHandled ? "" : query;
}

export function shouldFocusRouteContent(previousRoute: string | null, nextRoute: string): boolean {
  if (previousRoute === null) return true;
  const previousScope = previousRoute.split("/").slice(0, 2).join("/");
  const nextScope = nextRoute.split("/").slice(0, 2).join("/");
  return previousScope !== nextScope;
}

export function deferredPageKey(route: string): string {
  const scoped = moduleSettingsRoute(route);
  return scoped ? `${scoped.scope}/settings` : route;
}

export function shouldScrollRouteToTop(previousRoute: string | null, nextRoute: string): boolean {
  if (!shouldFocusRouteContent(previousRoute, nextRoute)) return false;
  return !moduleSettingsRoute(nextRoute)?.section;
}

export function matchingNavigationDestinations(items: NavigationEligibility[], query: string): NavigationEligibility[] {
  const normalizedQuery = query.trim().toLocaleLowerCase();
  return normalizedQuery ? items.filter((item) => item.allowed && item.label.toLocaleLowerCase().includes(normalizedQuery)) : [];
}

export function App() {
  const [firstStart] = useState(() => !hasHomesteadProfile());
  const [showStartup, setShowStartup] = useState(() => shouldShowStartup(window.location.hash));
  const [walkthroughRelease, setWalkthroughRelease] = useState<WalkthroughRelease | null>(null);
  const overviewTasks = useWorkPage<Chore>({ owner: "tasks", workView: "current", limit: 100 }, () => loadChores(initialChores), record => migrateTask(record.payload as Chore));
  const overviewEvents = useWorkPage<CalendarEvent>({ owner: "calendar", workView: "calendar", fromDate: dateOnlyFromLocalDate(), throughDate: addDateOnly(dateOnlyFromLocalDate(), 30), limit: 100 }, () => listEvents(), record => migrateEvent(record.payload as CalendarEvent));
  const chores = overviewTasks.items, calendarEvents = overviewEvents.items;
  const [currentWorkForNotices, setCurrentWorkForNotices] = useState<Chore[] | undefined>();
  const [homestead, setHomestead] = useState(loadHomesteadProfile);
  const haven = hasHavenPalette(homestead);
  const [suiteConfig, setSuiteConfig] = useState<SuiteConfig | null>(null);
  const [menuOpen, setMenuOpen] = useState(false);
  const menuButtonRef = useRef<HTMLButtonElement>(null);
  const mobileNavigationRef = useRef<HTMLElement>(null);
  useLayoutEffect(() => {
    const navigation = mobileNavigationRef.current;
    if (!navigation) return;
    const measure = () => {
      const rootFont = Number.parseFloat(getComputedStyle(document.documentElement).fontSize) || 16;
      navigation.toggleAttribute("data-large-text", rootFont >= 24);
      document.documentElement.style.setProperty("--mobile-navigation-height", `${navigation.getBoundingClientRect().height}px`);
    };
    measure();
    const observer = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(measure);
    observer?.observe(navigation);
    window.addEventListener("resize", measure);
    return () => { observer?.disconnect(); window.removeEventListener("resize", measure); document.documentElement.style.removeProperty("--mobile-navigation-height"); };
  }, []);
  const composerTriggerRef = useRef<HTMLButtonElement>(null);
  const composerDialogRef = useRef<HTMLFormElement>(null);
  const contentRef = useRef<HTMLDivElement>(null);
  const previousRouteRef = useRef<string | null>(null);
  const [composerMode, setComposerMode] = useState<"chooser" | "task" | "event" | null>(null);
  const [newChore, setNewChore] = useState("");
  const [newChoreDate, setNewChoreDate] = useState("");
  const [quickAssignees, setQuickAssignees] = useState<string[]>([]);
  const [quickDetailsOpen, setQuickDetailsOpen] = useState(false);
  const [composerError, setComposerError] = useState("");
  const quickTaskId = useRef<string | null>(null);
  const quickEventId = useRef<string | null>(null), quickEventSaving = useRef(false);
  const [composerSaving, setComposerSaving] = useState(false);
  const quickTaskSubmitted = useRef(false);
  const [newEventTitle, setNewEventTitle] = useState("");
  const [newEventDate, setNewEventDate] = useState(() => dateOnlyFromLocalDate());
  const [newEventTime, setNewEventTime] = useState("");
  const [newEventAllDay, setNewEventAllDay] = useState(true);
  const [today, setToday] = useState("");
  const [overviewError, setOverviewError] = useState("");
  const overviewSaving = useRef(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [recordSearch, setRecordSearch] = useState<{ query: string; accountId: string; items: GlobalSearchResult[] }>({ query: "", accountId: "", items: [] });
  const [searchStoreRevision, setSearchStoreRevision] = useState(0);
  const [notificationsOpen, setNotificationsOpen] = useState(false);
  const [notificationRevision, setNotificationRevision] = useState(0);
  const [account, setAccount] = useState<UserAccount | null>(() => loadSessionAccount());
  const [platformState, setPlatformState] = useState<PlatformRuntimeState>(() => productionDataPlatform.state);
  const [pendingSaves, setPendingSaves] = useState(() => productionDataPlatform.hasPendingWrites);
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
  useEffect(() => {
    if (showStartup || !hasHomesteadProfile()) return;
    setWalkthroughRelease(nextWalkthroughRelease());
  }, [showStartup, homestead]);
  useEffect(() => {
    const refreshHomestead = () => setHomestead(loadHomesteadProfile());
    window.addEventListener("hearthland-homestead-change", refreshHomestead);
    return () => window.removeEventListener("hearthland-homestead-change", refreshHomestead);
  }, []);
  useEffect(() => { void loadSuiteConfig().then(setSuiteConfig); }, []);
  useEffect(() => {
    const updateBrand = () => setHomestead(loadHomesteadProfile());
    const previewTheme = (event:Event) => setHomestead((current)=>({...current,...(event as CustomEvent<Partial<HomesteadProfile>>).detail}));
    window.addEventListener("hearthland-profile-change", updateBrand);
    window.addEventListener("hearthland-theme-preview", previewTheme);
    return () => { window.removeEventListener("hearthland-profile-change", updateBrand); window.removeEventListener("hearthland-theme-preview", previewTheme); };
  }, []);
  useEffect(() => {
    const refresh = () => setNotificationRevision((revision) => revision + 1);
    window.addEventListener("hearthland-notifications-change", refresh);
    return () => window.removeEventListener("hearthland-notifications-change", refresh);
  }, []);
  useEffect(() => {
    const refresh = () => { setPlatformState(productionDataPlatform.state); setPendingSaves(productionDataPlatform.hasPendingWrites); };
    window.addEventListener("hearthland-data-platform-saving", refresh);
    window.addEventListener("hearthland-data-platform-ready", refresh);
    window.addEventListener("hearthland-data-platform-error", refresh);
    return () => {
      window.removeEventListener("hearthland-data-platform-saving", refresh);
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
    if (!menuOpen) return;
    const closeOnEscape = (event: KeyboardEvent) => { if (event.key === "Escape") { event.preventDefault(); closeMenu(); } };
    document.addEventListener("keydown", closeOnEscape);
    return () => document.removeEventListener("keydown", closeOnEscape);
  }, [menuOpen]);
  useModalSurface(Boolean(composerMode), closeComposer, composerDialogRef, composerTriggerRef);
  useEffect(() => {
    if (!notificationsOpen) return;
    const closeOnEscape = (event: KeyboardEvent) => {
      if (shouldCloseTransientDialogForKey(event.key)) {
        event.preventDefault();
        setNotificationsOpen(false);
      }
    };
    document.addEventListener("keydown", closeOnEscape);
    return () => document.removeEventListener("keydown", closeOnEscape);
  }, [notificationsOpen]);
  useEffect(() => {
    if (!searchQuery.trim()) return;
    const closeOnEscape = (event: KeyboardEvent) => {
      const nextQuery = searchQueryAfterKey(searchQuery, event.key, event.defaultPrevented);
      if (nextQuery !== searchQuery) {
        event.preventDefault();
        setSearchQuery(nextQuery);
      }
    };
    document.addEventListener("keydown", closeOnEscape);
    return () => document.removeEventListener("keydown", closeOnEscape);
  }, [searchQuery]);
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
      setMenuOpen(false);
      setSearchQuery("");
      setComposerMode(null);
      setNotificationsOpen((open) => notificationPanelOpenForRouteChange(open, true));
      setRoute(next);
    };
    updateRoute();
    window.addEventListener("hashchange", updateRoute);
    return () => window.removeEventListener("hashchange", updateRoute);
  }, []);
  useEffect(() => {
    if (shouldScrollRouteToTop(previousRouteRef.current, route)) {
      window.scrollTo({ top: 0, left: 0, behavior: "auto" });
      contentRef.current?.focus({ preventScroll: true });
    }
    previousRouteRef.current = route;
  }, [route]);
  const activeChores=chores.filter(chore=>!chore.archived);
  const remaining = countRemaining(activeChores);
  const selectedFonts=siteFonts[homestead.brandFont]??siteFonts.hearthland;
  const siteTheme = {"--site-font":selectedFonts.body,"--site-heading-font":selectedFonts.heading,...(homestead.applyBrandTheme?{"--green":homestead.brandPrimary,"--sage":homestead.brandSecondary,"--cream":homestead.brandBackground,"--site-bg":homestead.brandBackground,"--site-surface":homestead.brandSurface,"--site-text":homestead.brandText,"--site-accent":homestead.brandAccent}:{})} as React.CSSProperties;
  const routeMetadata = route === "device-check" ? { pageId: "page.device-check", pageTitle: "Device setup" } : demoRouteFor(route);
  const scopedSettings = moduleSettingsRoute(route);
  const routeEligibility = navigationEligibilityForRoute(route, account);
  const blockedModule = routeEligibility && !routeEligibility.allowed ? routeEligibility : null;
  const homesteadName = homestead.name.trim() || "your homestead";
  const avatar = homesteadName.split(/\s+/).map((part) => part[0]).join("").slice(0, 2).toUpperCase() || "H";
  useEffect(() => {
    if (!overviewTasks.paged || platformState !== "authoritative") {
      setCurrentWorkForNotices(undefined);
      return;
    }
    let active = true;
    void (async () => {
      const items: Chore[] = [];
      let afterId: string | undefined;
      do {
        const page = await productionDataPlatform.queryWork({ owner: "tasks", workView: "current", limit: 100, ...(afterId ? { afterId } : {}) });
        items.push(...page.items.map((record) => migrateTask(record.payload as Chore)));
        afterId = page.nextCursor ?? undefined;
      } while (afterId);
      if (active) setCurrentWorkForNotices(items);
    })().catch(() => {
      if (active) setCurrentWorkForNotices(chores);
    });
    return () => {
      active = false;
    };
  }, [overviewTasks.paged, platformState, chores]);
  const notifications = deriveNotifications(account, platformState, overviewTasks.paged ? (currentWorkForNotices ?? chores) : undefined);
  const unreadNotifications = unreadNotificationCount(notifications);
  useEffect(() => {
    const refresh = () => setSearchStoreRevision((revision) => revision + 1);
    const events = ["hearthland-data-owner-change", "hearthland-task-change", "hearthland-calendar-change", "hearthland-schedule-change", "hearthland-garden-records-change", "hearthland-assets-change", "hearthland-land-change", "hearthland-maintenance-change", "hearthland-identity-change"];
    events.forEach((event) => window.addEventListener(event, refresh));
    return () => events.forEach((event) => window.removeEventListener(event, refresh));
  }, []);
  useEffect(() => {
    let current = true;
    if (searchQuery.trim() && account && platformState === "authoritative") {
      void import("./globalSearch").then(async ({ searchGlobalRecordsWhenReady, searchQueryIssue }) => {
        if (searchQueryIssue(searchQuery)) {
          if (current) setRecordSearch({ query: searchQuery, accountId: account.id, items: [] });
          return;
        }
        const items = (await searchGlobalRecordsWhenReady(searchQuery, account)).results;
        if (current) setRecordSearch({ query: searchQuery, accountId: account.id, items });
      }).catch(() => { if (current) setRecordSearch({ query: searchQuery, accountId: account.id, items: [] }); });
    }
    return () => { current = false; };
  }, [searchQuery, account, platformState, searchStoreRevision]);
  const matchingRecords = recordSearch.query === searchQuery && recordSearch.accountId === account?.id ? recordSearch.items : [];
  const matchingSearchDestinations = matchingNavigationDestinations(eligibleModules, searchQuery);
  const recordsSearchEnabled = Boolean(account && platformState === "authoritative");
  const recordsSearchSettled = !recordsSearchEnabled || (recordSearch.query === searchQuery && recordSearch.accountId === account?.id);
  const taskCreation = taskCreationPermission();
  void notificationRevision;

  async function addChore(event: React.FormEvent) {
    event.preventDefault();
    const title = newChore.trim();
    if (!title) return;
    if (quickTaskSubmitted.current) return;
    quickTaskId.current ??= crypto.randomUUID();
    try {
      quickTaskSubmitted.current = true;
      setComposerSaving(true);
      await createManualTaskWork({ id: quickTaskId.current!, occurrenceId: quickTaskId.current!, title, description: "", assigneeIds: quickAssignees, dueDate:newChoreDate || dateOnlyFromLocalDate(), done: false, tone: "sage" }, { surface: "overview" });
      overviewTasks.refresh();
      setNewChore("");
      setNewChoreDate("");
      setQuickAssignees([]);
      setQuickDetailsOpen(false);
      setComposerError("");
      closeComposer();
    } catch (error) {
      quickTaskSubmitted.current = false;
      setComposerError(error instanceof Error ? error.message : "Task could not be saved. Your entry is still here.");
    } finally { setComposerSaving(false); }
  }

  async function addQuickEvent(event: React.FormEvent) {
    event.preventDefault();
    const title = newEventTitle.trim();
    if (!title || !newEventDate || quickEventSaving.current) return;
    quickEventId.current ??= crypto.randomUUID();
    quickEventSaving.current = true; setComposerSaving(true);
    try {
    await saveStandaloneEvent({ title, description: "", categoryId: "general", startDate: newEventDate, startTime: newEventAllDay ? "" : newEventTime, endDate: "", endTime: "", allDay: newEventAllDay, participantIds: [], visibility: "household", recurrence: "none", reminderMinutes: null, source: "manual", sourceRecordId: null, sourceRoutineId: null, generated: false, linkedTaskIds: [], location: "" }, quickEventId.current!, null, 0);
    overviewEvents.refresh();
    setNewEventTitle("");
    setNewEventDate(dateOnlyFromLocalDate());
    setNewEventTime("");
    setNewEventAllDay(true);
    closeComposer();
    } catch (error) { setComposerError(error instanceof Error ? error.message : "The event could not be saved."); } finally { quickEventSaving.current = false; setComposerSaving(false); }
  }

  async function toggleOverviewChore(chore: Chore) {
    if (overviewSaving.current) return;
    overviewSaving.current = true;
    try {
      const outcome = await runOverviewChoreAction({
        done: chore.done,
        needsDetails: taskNeedsCompletionDetails(chore),
        serverCompletion: usesServerTaskCompletion(chore),
        openWork: () => openTask(chore.id),
        completeOnServer: () => completeTaskWork(chore.id, { surface: "overview" }),
        ensureReady: () => productionDataPlatform.ensureWorkOwners(),
        runAtomic: change => productionDataPlatform.runAtomic(change),
        completeLocal: () => completeTaskOccurrence(chore.id, { surface: "overview" }),
        reopenLocal: () => reopenTaskOccurrence(chore.id, { surface: "overview" }),
      });
      setOverviewError(outcome.error);
      if (outcome.changed) overviewTasks.refresh();
    } finally { overviewSaving.current = false; }
  }

  function closeMenu() {
    setMenuOpen(false);
    window.requestAnimationFrame(() => menuButtonRef.current?.focus());
  }

  function closeComposer() {
    setComposerMode(null);
  }

  return (
    <>
      {showStartup && <StartupExperience firstStart={firstStart} homestead={homestead} onContinue={() => { window.location.hash = "setup/profile"; setShowStartup(false); }} />}
    {suiteConfig && <SuiteRail config={suiteConfig} />}
    <div className={appRuntime.isDemo ? "shell demo-shell" : "shell"} data-haven={haven || undefined} data-suite={suiteConfig ? "homestead" : undefined} style={siteTheme} data-feedback-id="app.shell">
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
          {eligibleModules.filter((item) => item.allowed && item.section === "homestead").map((item) => {
            const Icon = item.moduleId === "module.shell" ? Home : item.moduleId === "module.setup" ? Settings : item.moduleId === "module.tasks" ? Check : CalendarDays;
            const active = isPrimaryNavigationRouteActive(item, route);
            return <a className={active ? "active" : ""} aria-current={active ? "page" : undefined} href={"#" + item.route} key={item.moduleId} onClick={() => setMenuOpen(false)}><Icon />{item.label}{item.moduleId === "module.tasks" && <b>{remaining}</b>}</a>;
          })}
          <p className="nav-label">Modules</p>
          {eligibleModules.filter((item) => item.allowed && item.section === "modules").map((item) => {
            const Icon = item.moduleId === "module.livestock" ? PawPrint : item.moduleId === "module.garden" ? Leaf : item.moduleId === "module.property" ? Tractor : item.moduleId === "module.inventory" ? Package : item.moduleId === "module.homeschool" ? BookOpen : item.moduleId === "module.weather" ? WifiOff : Home;
            const active = isPrimaryNavigationRouteActive(item, route);
            return <a className={active ? "active" : ""} aria-current={active ? "page" : undefined} href={"#" + item.route} key={item.moduleId} onClick={() => setMenuOpen(false)}><Icon />{item.label}</a>;
          })}
        </nav>
        <div className="local-card">
          <WifiOff />
          <div>
            <strong>{appRuntime.isDemo ? "Demo data stays in this browser" : platformState === "authoritative" ? "SQLite data platform active" : platformState === "blocked" ? "Data migration needs attention" : "Local setup compatibility"}</strong>
            <small>{appRuntime.isDemo ? "Not backed up or synchronized" : platformState === "authoritative" ? "Transactional local API" : platformState === "blocked" ? productionDataPlatform.error ?? "Review data diagnostics" : "Sign in to complete migration"}</small>
          </div>
        </div>
      </aside>
      {menuOpen && (
        <button
          className="scrim"
          aria-label="Close menu"
          onClick={closeMenu}
        />
      )}
      <nav ref={mobileNavigationRef} className="mobile-navigation" aria-label="Mobile navigation">
        {eligibleModules.filter((item) => item.allowed && ["module.shell", "module.tasks", "module.calendar"].includes(item.moduleId)).map((item) => {
          const Icon = item.moduleId === "module.shell" ? Home : item.moduleId === "module.setup" ? Settings : item.moduleId === "module.tasks" ? Check : item.moduleId === "module.calendar" ? CalendarDays : item.moduleId === "module.livestock" ? PawPrint : item.moduleId === "module.garden" ? Leaf : item.moduleId === "module.property" ? Tractor : item.moduleId === "module.inventory" ? Package : item.moduleId === "module.homeschool" ? BookOpen : WifiOff;
          const active = isPrimaryNavigationRouteActive(item, route);
          return <a className={active ? "active" : ""} aria-current={active ? "page" : undefined} href={"#" + item.route} key={item.moduleId}><Icon /><span>{item.label}</span></a>;
        })}
        <button type="button" aria-label="More farm tools" aria-expanded={menuOpen} onClick={() => setMenuOpen(true)}><Menu /><span>More</span></button>
      </nav>

      <main className="app-main">
        <header className="app-shell-header">
          <button
            ref={menuButtonRef}
            className="menu-button"
            aria-label="Open navigation"
            onClick={() => setMenuOpen(true)}
          >
            <Menu />
          </button>
          {appRuntime.isDemo ? <div className="topbar-status" data-feedback-id="demo.local-session">Demo data · this browser only</div> : <>
            <label className="search"><Search /><input aria-label="Search" aria-controls="global-search-results" aria-expanded={Boolean(searchQuery.trim())} placeholder="Search your homestead" value={searchQuery} onChange={(event) => setSearchQuery(event.target.value)} />{searchQuery.trim() && <div id="global-search-results" className="search-results" role="region" aria-label="Search results">{matchingSearchDestinations.map((item) => <a href={"#" + item.route} key={item.moduleId} onClick={() => setSearchQuery("")}>{item.label}</a>)}{matchingRecords.map(item => <a href={"#" + item.route} key={`${item.recordType}:${item.id}`} onClick={() => { item.open?.(); setSearchQuery(""); }}><span><b>{item.label}</b><small>{item.recordType.replaceAll("-", " ")} · {item.summary}</small></span></a>)}{searchQuery.trim().length > 80 && <p className="search-empty" role="status">Search is limited to 80 characters.</p>}{recordsSearchSettled && searchQuery.trim().length <= 80 && !matchingSearchDestinations.length && !matchingRecords.length && <p className="search-empty" role="status">No available records or pages match “{searchQuery.trim()}”.</p>}</div>}</label>
            <div className="notification-center"><button className="notification-button" aria-label="Notifications" aria-controls="notification-panel" aria-expanded={notificationsOpen} onClick={() => setNotificationsOpen((open) => !open)}><Bell />{unreadNotifications > 0 && <b>{unreadNotifications}{overviewTasks.hasMore?"+":""}</b>}</button>{notificationsOpen && <section id="notification-panel" className="notification-panel" role="region" aria-label="Notifications and service health"><header><b>Notifications</b><button onClick={() => notifications.filter((item) => !item.read).forEach((item) => setNotificationState(item.id, { read: true }))}>Mark all read</button></header>{notifications.length ? notifications.map((item) => <article key={item.id} className={item.severity}><a href={"#" + item.route} onClick={() => { setNotificationState(item.id, { read: true }); setNotificationsOpen(false); }}><b>{item.title}</b><small>{item.detail}</small></a><button aria-label={`Snooze ${item.title}`} onClick={() => setNotificationState(item.id, { dismissedUntil: new Date(Date.now() + 86400000).toISOString() })}>Snooze</button></article>) : <p role="status">No authorized operational notifications.</p>}<footer>{overviewTasks.hasMore&&<>More work may need attention. <a href="#tasks">Open Tasks</a>. </>}Service health reflects this installation only. Sync, licensing, signing, and updates appear only when their services exist.</footer></section>}</div>
          </>}
          <button type="button" className="whats-new-button" aria-label="Open What’s New" onClick={() => setWalkthroughRelease(latestWalkthroughRelease())}><Sparkles /> <span>What’s New</span></button>
          <a className="avatar" href="#setup/users" aria-label="My account">{avatar}</a>
        </header>
        <div ref={contentRef} className="content" id="overview" tabIndex={-1} data-page-id={routeMetadata?.pageId ?? "page.not-found"} data-feedback-id={routeMetadata ? `${routeMetadata.pageId}.root` : "page.not-found.root"} data-feedback-type="page" data-feedback-label={routeMetadata?.pageTitle ?? "Page not found"}>
          {!appRuntime.isDemo && productionDataPlatform.compatibilityFallback && <p className="form-error operational-error" role="status">Browser-only compatibility mode: changes stay in this browser and are not saved to the farm database.</p>}
          {!appRuntime.isDemo && pendingSaves && platformState !== "blocked" && <p role="status">Saving changes to this computer… Keep this window open until saving finishes.</p>}
          {!appRuntime.isDemo && platformState === "blocked" && <section className="planning-panel" role="alert"><h2>Saving is paused</h2><p>{productionDataPlatform.error}</p><p>Keep this window open. Pending changes remain here until the local service confirms them.</p><button onClick={() => void productionDataPlatform.retryWrites().catch(() => {})}>Retry pending saves</button><a href="#setup/users">Sign in again</a></section>}
          <DeferredPage key={deferredPageKey(route)} owners={pageDataOwners(route)}>
          {blockedModule ? (
            <section className="empty-state" role="status"><span className="eyebrow">Module unavailable</span><h1>{blockedModule.label} is not currently available</h1><p>{blockedModule.reason === "unauthorized" ? "Your current participant permissions do not include this module." : "This module is disabled in Homestead Settings. Historical records remain preserved and will return when it is reenabled."}</p><a className="primary" href="#setup/profile">Open Homestead Settings</a></section>
          ) : isSetupRoute(route) ? (
            <SetupPage tab={setupTabForRoute(route)} onReplayWalkthrough={() => setWalkthroughRelease(latestWalkthroughRelease())} />
          ) : scopedSettings ? (
            <ModuleSettingsPage {...scopedSettings} />
          ) : route === "device-check" ? (
            <DeviceCheckPage />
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
          ) : isPropertyWorkspaceRoute(route) ? (
            <PropertyPage />
          ) : route === "garden" ? (
            <GardenPage />          ) : route === "inventory" ? (
            <InventoryPage />          ) : route === "homeschool" ? (
            <HomeschoolPage />
          ) : route === "weather-history" ? (
            <WeatherHistoryPage />
          ) : (
            <>
              <section className="welcome">
                <div>
                  <p>{today || "Today"}</p>
                  <h1>Welcome to {homesteadName}.</h1>
                  <span>Here’s what’s happening around the homestead.</span>
                  {account && canAccess(account, "setup") && <a href="#setup/network">Add a device</a>}
                  <a className="home-presentation-link" href="/presentation/index.html" target="_blank" rel="noopener noreferrer">See how Homestead OS simplifies the work <span aria-hidden="true">↗</span><span className="sr-only"> (presentation, opens in a new tab)</span></a>
                </div>
                {canCreateForCapability("capability.task-lifecycle", account) && <button
                  className="primary"
                  aria-label="Create task or event"
                  data-feedback-id="page.overview.primary-action" data-walkthrough-anchor="overview-create"
                  ref={composerTriggerRef}
                  onClick={() => { quickTaskId.current = null; quickEventId.current = null; quickTaskSubmitted.current = false; setComposerError(""); setComposerMode("chooser"); }}
                >
                  <CirclePlus />
                  Create
                </button>}
              </section>
              {appRuntime.isDemo ? <DemoStoryPanel remaining={remaining} /> : <WeatherCard />}
              <SuiteCard config={suiteConfig} />

              {overviewError&&<p className="form-error operational-error">{overviewError}</p>}
              {!taskCreation.ok && taskCreation.code === "actor-unavailable" && <OperationalState kind="restricted" title="Sign in to manage your work" detail={taskCreation.message} action={{label:"Open sign in",href:"#setup/users"}} />}
              <section className="section-head">
                <div>
                  <h2>Today’s chores</h2>
                  <p>{overviewTasks.hasMore?`${remaining}+ unfinished tasks loaded`: `${remaining} left to finish`}</p>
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
                      aria-label={`${chore.done ? "Reopen" : taskNeedsCompletionDetails(chore) ? "Open work for" : "Complete"} ${chore.title}`}
                      onClick={() => void toggleOverviewChore(chore)}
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

              <WorkPageControls page={overviewTasks} label="tasks"/><MaintenanceOverview />
              <section className="section-head module-head"><div><h2>Upcoming events</h2><p>Standalone calendar events</p></div><a href="#calendar">Open calendar <ChevronRight /></a></section>
              <WorkPageControls page={overviewEvents} label="events"/><div className="overview-events">{calendarEvents.filter(event=>event.startDate>=dateOnlyFromLocalDate()).sort((a,b)=>a.startDate.localeCompare(b.startDate)).slice(0,4).map(event=><OverviewEventCard event={event} key={event.id}/>)}</div>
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
          </DeferredPage>
        </div>
      </main>

      <Walkthrough release={walkthroughRelease} onFinish={() => setWalkthroughRelease(null)} />

      {composerMode && createPortal(
        <div className="modal-backdrop" onMouseDown={closeComposer}>
          <form ref={composerDialogRef} className="modal quick-create-dialog" tabIndex={-1} role="dialog" aria-modal="true" aria-labelledby={composerMode === "chooser" ? "quick-create-choice-title" : composerMode === "task" ? "quick-task-composer-title" : "quick-event-composer-title"} onSubmit={composerMode === "task" ? addChore : composerMode === "event" ? addQuickEvent : (event) => event.preventDefault()} onMouseDown={(event) => event.stopPropagation()}>
            <button type="button" className="modal-close" aria-label="Close quick create" onClick={closeComposer}><X /></button>
            {composerMode === "chooser" ? <>
              <span className="eyebrow">Quick create</span><h2 id="quick-create-choice-title">What do you want to create?</h2><p>Choose work to do or something happening on the calendar.</p>
              <div className="quick-create-choices"><button type="button" className="control control-primary control-standard" onClick={() => setComposerMode("task")}><Check />Task<span>Work that needs to be completed</span></button><button type="button" className="control control-secondary control-standard" onClick={() => setComposerMode("event")}><CalendarDays />Calendar event<span>Something scheduled to happen</span></button></div>
              <div className="modal-actions"><button data-process-action type="button" onClick={closeComposer}>Cancel</button></div>
            </> : composerMode === "task" ? <>
              <span className="eyebrow">New task</span><h2 id="quick-task-composer-title">What needs doing?</h2><p>Title is required. If you do not choose a date, this task is due Today.</p>
              {!taskCreation.ok && <OperationalState kind="restricted" title="Task creation unavailable" detail={taskCreation.message} action={taskCreation.code === "actor-unavailable" ? {label:"Open sign in",href:"#setup/users"} : undefined} />}
              <label>Task name<input autoFocus required value={newChore} onChange={(event) => setNewChore(event.target.value)} placeholder="e.g. Check pasture fence" maxLength={120} /></label>
              <details open={quickDetailsOpen} onToggle={event=>setQuickDetailsOpen(event.currentTarget.open)}><summary>Date and assignment (optional)</summary><label>Due date<input type="date" value={newChoreDate} onChange={event=>setNewChoreDate(event.target.value)}/></label>{quickDetailsOpen&&<QuickTaskAssignment value={quickAssignees} onChange={setQuickAssignees}/>}</details>
              {taskCreation.ok && <p>Recorded by {taskCreation.actor.displayName}. Choose an assignee above, or leave this task unassigned.</p>}
              {composerError && <p role="alert" className="form-error">{composerError}</p>}
              <div className="modal-actions"><button data-process-action type="button" onClick={() => setComposerMode("chooser")}>Back</button><button data-process-action className="primary" type="submit" disabled={!taskCreation.ok || composerSaving}>{composerSaving ? "Saving…" : "Create task"}</button></div>
            </> : <>
              <span className="eyebrow">New calendar event</span><h2 id="quick-event-composer-title">What is scheduled?</h2><label>Event title<input autoFocus required value={newEventTitle} onChange={(event) => setNewEventTitle(event.target.value)} placeholder="e.g. Farrier visit" maxLength={120} /></label><label>Date<input required type="date" value={newEventDate} onChange={(event) => setNewEventDate(event.target.value)} /></label><label><input type="checkbox" checked={newEventAllDay} onChange={(event) => setNewEventAllDay(event.target.checked)} /> All day</label>{!newEventAllDay && <label>Time<input type="time" value={newEventTime} onChange={(event) => setNewEventTime(event.target.value)} /></label>}
              <div className="modal-actions"><button data-process-action type="button" onClick={() => setComposerMode("chooser")}>Back</button><button data-process-action className="primary" type="submit" disabled={composerSaving}>{composerSaving ? "Saving…" : "Create event"}</button></div>
            </>}
          <PendingSaveRecovery/></form>
        </div>
      , document.body)}
    </div>
    </>
  );
}

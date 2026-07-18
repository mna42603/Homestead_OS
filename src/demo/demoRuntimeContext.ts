import { appRuntime } from "./appMode";
import { demoCapabilityRegistry, demoRouteFor, normalizeDemoRoute } from "./demoRegistry";
import type { DemoStorageRuntime } from "./demoStorage";

export type DemoRuntimeSelection = {
  target?: HTMLElement | null;
  activeTab?: string | null;
  subview?: string | null;
  modal?: string | null;
  workflowStep?: string | null;
};

function browserDetails(userAgent: string) {
  const candidates: Array<[string, RegExp]> = [
    ["Edge", /Edg\/([\d.]+)/],
    ["Chrome", /Chrome\/([\d.]+)/],
    ["Firefox", /Firefox\/([\d.]+)/],
    ["Safari", /Version\/([\d.]+).*Safari/],
  ];
  for (const [name, expression] of candidates) {
    const match = userAgent.match(expression);
    if (match) return { name, version: match[1] };
  }
  return { name: "Unknown", version: "Unknown" };
}

function operatingSystem(userAgent: string) {
  const windows = userAgent.match(/Windows NT ([\d.]+)/);
  if (windows) return { family: "Windows", version: windows[1] };
  const android = userAgent.match(/Android ([\d.]+)/);
  if (android) return { family: "Android", version: android[1] };
  const ios = userAgent.match(/(?:iPhone OS|CPU OS) ([\d_]+)/);
  if (ios) return { family: "iOS", version: ios[1].replaceAll("_", ".") };
  const mac = userAgent.match(/Mac OS X ([\d_]+)/);
  if (mac) return { family: "macOS", version: mac[1].replaceAll("_", ".") };
  if (/Linux/.test(userAgent)) return { family: "Linux", version: "Unknown" };
  return { family: "Unknown", version: "Unknown" };
}

function safeTarget(value: string | undefined | null) {
  return value && /^[a-z0-9][a-z0-9._-]{0,119}$/i.test(value) ? value : null;
}

function preference(windowRef: Window, query: string) {
  try {
    return windowRef.matchMedia(query).matches;
  } catch {
    return false;
  }
}

export async function getDemoRuntimeContext(
  storage: DemoStorageRuntime,
  selection: DemoRuntimeSelection = {},
  windowRef: Window = window,
) {
  const route = normalizeDemoRoute(windowRef.location.hash.slice(1) || "overview");
  const registered = demoRouteFor(route);
  const target = selection.target;
  const userAgent = windowRef.navigator.userAgent;
  const browser = browserDetails(userAgent);
  const os = operatingSystem(userAgent);
  let estimate: { usage?: number; quota?: number } = {};
  try {
    estimate = await windowRef.navigator.storage?.estimate?.() ?? {};
  } catch {
    estimate = {};
  }

  let storageAvailable = true;
  try {
    void windowRef.localStorage.length;
  } catch {
    storageAvailable = false;
  }

  return {
    applicationVersion: appRuntime.applicationVersion,
    buildVersion: demoCapabilityRegistry.buildVersion,
    buildId: demoCapabilityRegistry.buildId,
    demoSchemaVersion: demoCapabilityRegistry.schemaVersion,
    demoSeedVersion: demoCapabilityRegistry.seedVersion,
    disclosureVersion: demoCapabilityRegistry.disclosureVersion,
    route: `#${route}`,
    pageId: registered?.pageId ?? "page.not-found",
    moduleId: registered?.moduleId ?? "module.shell",
    capabilityId: registered?.capabilityId ?? "capability.not-found",
    selectedFeedbackTargetId: safeTarget(target?.dataset.feedbackId),
    selectedEntityType: safeTarget(target?.dataset.entityType),
    selectedDemoRecordId: safeTarget(target?.dataset.demoRecordId),
    activeTab: safeTarget(selection.activeTab ?? target?.dataset.demoTab),
    subview: safeTarget(selection.subview ?? target?.dataset.demoSubview),
    modal: safeTarget(selection.modal ?? target?.dataset.demoModal),
    workflowStep: safeTarget(selection.workflowStep ?? target?.dataset.demoWorkflowStep),
    enabledDemoCapabilityFlags: demoCapabilityRegistry.routes
      .filter((item) => item.state !== "hidden")
      .map((item) => item.capabilityId),
    browser,
    operatingSystem: os,
    device: {
      class: windowRef.innerWidth <= 600 ? "mobile" : windowRef.innerWidth <= 1024 ? "tablet" : "desktop",
      touch: windowRef.navigator.maxTouchPoints > 0 || "ontouchstart" in windowRef,
      viewportWidth: windowRef.innerWidth,
      viewportHeight: windowRef.innerHeight,
      devicePixelRatio: windowRef.devicePixelRatio,
    },
    locale: windowRef.navigator.language,
    timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
    preferences: {
      colorScheme: preference(windowRef, "(prefers-color-scheme: dark)") ? "dark" : "light",
      reducedMotion: preference(windowRef, "(prefers-reduced-motion: reduce)"),
      increasedContrast: preference(windowRef, "(prefers-contrast: more)"),
    },
    online: windowRef.navigator.onLine,
    accessSession: demoCapabilityRegistry.accessSession,
    displayMode: preference(windowRef, "(display-mode: standalone)") ? "installed-pwa" : "browser",
    storage: {
      available: storageAvailable && storage.state.state === "ready",
      state: storage.state.state,
      approximateUsageBytes: estimate.usage ?? null,
      approximateQuotaBytes: estimate.quota ?? null,
    },
    lastSuccessfulDemoExportAt: storage.lastExportAt(),
    timestamp: new Date().toISOString(),
  };
}

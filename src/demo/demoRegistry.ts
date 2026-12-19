import { appRuntime } from "./appMode";

export const DEMO_BUILD_VERSION = "demo-readiness-285.0";
export const DEMO_SCHEMA_VERSION = 3;
export const DEMO_SEED_VERSION = "2026.07.28.2";
export const DEMO_DISCLOSURE_VERSION = "2026.07.19.3";
export const DEMO_REGISTRY_VERSION = 2;

export type DemoCapabilityState =
  | "interactive"
  | "local-only"
  | "simulated"
  | "explanatory"
  | "hidden";

export type DemoRoute = {
  pageTitle: string;
  route: string;
  pageId: string;
  moduleId: string;
  capabilityId: string;
  state: DemoCapabilityState;
  actions: string[];
  unavailableIntegrations: string[];
  feedbackTargets: string[];
  exportRecordTypes: string[];
  conversionStatus: "not-yet-supported" | "not-applicable";
};

const commonTargets = (pageId: string) => [
  `${pageId}.root`,
  `${pageId}.title`,
  `${pageId}.primary-action`,
  `${pageId}.empty-state`,
  `${pageId}.error-state`,
];

export const demoRoutes: DemoRoute[] = [
  {
    route: "overview",
    pageId: "page.overview",
    moduleId: "module.shell",
    capabilityId: "capability.overview",
    state: "local-only",
    pageTitle: "Overview",
    actions: ["navigate", "complete-task", "reopen-task", "create-task"],
    unavailableIntegrations: ["live-weather"],
    feedbackTargets: [...commonTargets("page.overview"), "overview.tasks", "overview.events", "overview.modules", "overview.demo-story"],
    exportRecordTypes: ["task", "calendar-event"],
    conversionStatus: "not-yet-supported",
  },
  {
    route: "tasks",
    pageId: "page.tasks",
    moduleId: "module.tasks",
    capabilityId: "capability.task-lifecycle",
    state: "local-only",
    pageTitle: "Tasks",
    actions: ["create", "edit", "complete", "reopen", "filter", "archive", "restore"],
    unavailableIntegrations: [],
    feedbackTargets: [...commonTargets("page.tasks"), "tasks.filters", "tasks.record-row", "tasks.form", "tasks.history"],
    exportRecordTypes: ["task"],
    conversionStatus: "not-yet-supported",
  },
  {
    route: "calendar",
    pageId: "page.calendar",
    moduleId: "module.calendar",
    capabilityId: "capability.calendar-events",
    state: "local-only",
    pageTitle: "Calendar",
    actions: ["create", "edit", "archive", "restore", "filter", "navigate-week"],
    unavailableIntegrations: [],
    feedbackTargets: [...commonTargets("page.calendar"), "calendar.filters", "calendar.week", "calendar.event-card", "calendar.form"],
    exportRecordTypes: ["calendar-event"],
    conversionStatus: "not-yet-supported",
  },
  {
    route: "livestock",
    pageId: "page.livestock",
    moduleId: "module.livestock",
    capabilityId: "capability.livestock-records",
    state: "local-only",
    pageTitle: "Livestock",
    actions: ["create", "filter", "search", "open-record"],
    unavailableIntegrations: ["equipment-control"],
    feedbackTargets: [...commonTargets("page.livestock"), "livestock.stats", "livestock.filters", "livestock.record-row", "livestock.form"],
    exportRecordTypes: ["livestock-record", "animal-history"],
    conversionStatus: "not-yet-supported",
  },
  {
    route: "animal-profile",
    pageId: "page.animal-profile",
    moduleId: "module.livestock",
    capabilityId: "capability.animal-history",
    state: "local-only",
    pageTitle: "Individual animal records",
    actions: ["select-record", "add-history", "update-weight"],
    unavailableIntegrations: [],
    feedbackTargets: [...commonTargets("page.animal-profile"), "animal-profile.picker", "animal-profile.facts", "animal-profile.history", "animal-profile.form"],
    exportRecordTypes: ["livestock-record", "animal-history"],
    conversionStatus: "not-yet-supported",
  },
  {
    route: "sales-ad",
    pageId: "page.sales-ad",
    moduleId: "module.livestock",
    capabilityId: "capability.sales-draft",
    state: "local-only",
    pageTitle: "Create a sales ad",
    actions: ["select-animal", "edit-draft", "download-copy"],
    unavailableIntegrations: ["sales-publication", "customer-communication"],
    feedbackTargets: [...commonTargets("page.sales-ad"), "sales-ad.animal", "sales-ad.details", "sales-ad.preview", "sales-ad.download"],
    exportRecordTypes: ["sales-draft"],
    conversionStatus: "not-yet-supported",
  },
  {
    route: "garden",
    pageId: "page.garden",
    moduleId: "module.garden",
    capabilityId: "capability.growing-areas",
    state: "local-only",
    pageTitle: "Garden",
    actions: ["create-area", "edit-area", "archive-area", "restore-area", "delete-unused-area", "reassign-future-records", "view-recommendations", "plan-crop", "record-observation", "review-mitigation"],
    unavailableIntegrations: ["live-zone-lookup", "weather-provider"],
    feedbackTargets: [...commonTargets("page.garden"), "garden.area-list", "garden.area-card", "garden.area-detail", "garden.recommendations", "garden.timing", "garden.catalog", "garden.form", "garden.form-error", "garden.change-preview", "garden.area-edit", "garden.area-remove", "garden.area-restore", "garden.area-delete", "garden.dependency-dialog", "garden.success-state", "garden.plan-workspace"],
    exportRecordTypes: ["growing-area", "climate-profile", "garden-plan", "garden-placement", "garden-specimen", "garden-observation", "garden-mitigation"],
    conversionStatus: "not-yet-supported",
  },
  {
    route: "property",
    pageId: "page.property",
    moduleId: "module.property",
    capabilityId: "capability.property-assets",
    state: "local-only",
    pageTitle: "Property",
    actions: ["create-asset", "review-local-document", "record-expense", "download-accounting-package"],
    unavailableIntegrations: ["cloud-ocr", "banking", "backup"],
    feedbackTargets: [...commonTargets("page.property"), "property.stats", "property.asset-list", "property.asset-row", "property.receipt-review", "property.export", "property.form"],
    exportRecordTypes: ["asset", "expense", "receipt"],
    conversionStatus: "not-yet-supported",
  },
  {
    route: "inventory",
    pageId: "page.inventory",
    moduleId: "module.inventory",
    capabilityId: "capability.inventory-ledger",
    state: "explanatory",
    pageTitle: "Inventory",
    actions: ["view-explanation"],
    unavailableIntegrations: ["local-api", "household-inventory-records"],
    feedbackTargets: [...commonTargets("page.inventory"), "inventory.demo-unavailable"],
    exportRecordTypes: [],
    conversionStatus: "not-applicable",
  },  {
    route: "weather-history",
    pageId: "page.weather-history",
    moduleId: "module.weather",
    capabilityId: "capability.weather-history",
    state: "simulated",
    pageTitle: "Weather history",
    actions: ["view-synthetic-history"],
    unavailableIntegrations: ["weather-provider"],
    feedbackTargets: [...commonTargets("page.weather-history"), "weather-history.synthetic-state"],
    exportRecordTypes: ["weather-history"],
    conversionStatus: "not-yet-supported",
  },
  {
    route: "setup/profile",
    pageId: "page.setup.profile",
    moduleId: "module.setup",
    capabilityId: "capability.homestead-profile",
    state: "local-only",
    pageTitle: "Homestead profile",
    actions: ["edit-profile", "edit-preferences", "save"],
    unavailableIntegrations: ["live-zone-lookup"],
    feedbackTargets: [...commonTargets("page.setup.profile"), "setup.tabs", "setup.profile-form", "setup.preferences", "setup.save"],
    exportRecordTypes: ["homestead-profile"],
    conversionStatus: "not-yet-supported",
  },
  {
    route: "setup/land",
    pageId: "page.setup.land",
    moduleId: "module.setup",
    capabilityId: "capability.land-map",
    state: "explanatory",
    pageTitle: "Land management",
    actions: ["view-explanation"],
    unavailableIntegrations: ["geocoding", "aerial-imagery", "map-tiles", "device-location"],
    feedbackTargets: [...commonTargets("page.setup.land"), "demo.unavailable.land-map"],
    exportRecordTypes: [],
    conversionStatus: "not-applicable",
  },
  {
    route: "setup/weather",
    pageId: "page.setup.weather",
    moduleId: "module.setup",
    capabilityId: "capability.weather-settings",
    state: "explanatory",
    pageTitle: "Weather settings",
    actions: ["view-explanation"],
    unavailableIntegrations: ["weather-provider", "home-assistant", "api-keys"],
    feedbackTargets: [...commonTargets("page.setup.weather"), "demo.unavailable.weather"],
    exportRecordTypes: [],
    conversionStatus: "not-applicable",
  },
  {
    route: "setup/users",
    pageId: "page.setup.users",
    moduleId: "module.setup",
    capabilityId: "capability.accounts",
    state: "explanatory",
    pageTitle: "Users and access",
    actions: ["view-explanation"],
    unavailableIntegrations: ["local-api", "authentication", "account-administration"],
    feedbackTargets: [...commonTargets("page.setup.users"), "demo.unavailable.accounts"],
    exportRecordTypes: [],
    conversionStatus: "not-applicable",
  },
  {
    route: "setup/network",
    pageId: "page.setup.network",
    moduleId: "module.setup",
    capabilityId: "capability.network",
    state: "explanatory",
    pageTitle: "Network and data",
    actions: ["view-explanation"],
    unavailableIntegrations: ["remote-access", "sync", "backup"],
    feedbackTargets: [...commonTargets("page.setup.network"), "demo.unavailable.network"],
    exportRecordTypes: [],
    conversionStatus: "not-applicable",
  },
  {
    route: "homeschool",
    pageId: "page.homeschool",
    moduleId: "module.homeschool",
    capabilityId: "capability.homeschool-planning",
    state: "explanatory",
    pageTitle: "Homeschool",
    actions: ["view-local-privacy-explanation"],
    unavailableIntegrations: ["authentication", "cloud-sync"],
    feedbackTargets: [...commonTargets("page.homeschool"), "homeschool.privacy"],
    exportRecordTypes: [],
    conversionStatus: "not-applicable",
  },
  {
    route: "setup/updates",
    pageId: "page.setup.updates",
    moduleId: "module.setup",
    capabilityId: "capability.updates",
    state: "simulated",
    pageTitle: "Updates and support",
    actions: ["view-synthetic-update-status"],
    unavailableIntegrations: ["production-release-channel", "licensing", "commerce"],
    feedbackTargets: [...commonTargets("page.setup.updates"), "update-center.root"],
    exportRecordTypes: [],
    conversionStatus: "not-applicable",
  },
];

export const demoCapabilityRegistry = Object.freeze({
  registryVersion: DEMO_REGISTRY_VERSION,
  buildVersion: DEMO_BUILD_VERSION,
  buildId: appRuntime.buildId,
  schemaVersion: DEMO_SCHEMA_VERSION,
  seedVersion: DEMO_SEED_VERSION,
  disclosureVersion: DEMO_DISCLOSURE_VERSION,
  routes: demoRoutes,
  shellTargets: [
    "app.shell",
    "app.navigation",
    "app.navigation.route",
    "demo.banner",
    "demo.disclosure",
    "demo.export",
    "demo.reset",
    "demo.incompatible",
    "demo.unavailable",
    "demo.local-session",
    "demo.disclosure-banner",
    "demo.disclosure-dialog",
    "demo.reset-dialog",
    "demo.unavailable-integration",
    "demo.feedback.open",
    "demo.feedback.selection",
  ],
  blockedCapabilities: [
    "production-api",
    "authentication",
    "sync",
    "backup",
    "external-providers",
    "licensing",
    "updates",
    "communications",
    "payments",
    "equipment-control",
  ],
  allowedHostedCapabilities: ["same-origin-access-session", "explicit-feedback-intake"],
  accessSession: {
    state: appRuntime.isHostedDemo ? "gateway-supplied" as const : "not-configured" as const,
    testerAlias: appRuntime.isHostedDemo ? null : "LOCAL",
    suppliedBy: "#110",
  },
});

const routeAliases: Record<string, string> = {
  "": "overview",
  setup: "setup/profile",
  landmap: "setup/land",
  "weather-settings": "setup/weather",
  poultry: "livestock",
};

export function normalizeDemoRoute(route: string) {
  return routeAliases[route] ?? route;
}

export function demoRouteFor(route: string) {
  const normalized = normalizeDemoRoute(route);
  return demoRoutes.find((entry) => entry.route === normalized) ?? null;
}

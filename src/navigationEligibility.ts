import { getCapabilityState, getModuleState, moduleRegistry } from "./settingsRegistry";
import { canAccess, type UserAccount } from "./userAccounts";

export type NavigationClient = "desktop" | "responsive" | "mobile" | "native";
export type NavigationReason = "enabled" | "disabled" | "unauthorized" | "unsupported";
export type NavigationEligibility = {
  moduleId: string;
  route: string;
  label: string;
  capabilityId?: string;
  section: "homestead" | "modules";
  allowed: boolean;
  reason: NavigationReason;
};

type RouteDefinition = Omit<NavigationEligibility, "allowed" | "reason"> & {
  aliases?: readonly string[];
  routableAliases?: readonly string[];
  supportedClients?: readonly NavigationClient[];
};

const everyClient: readonly NavigationClient[] = ["desktop", "responsive", "mobile", "native"];
const moduleSettingsSections: Record<string, readonly string[]> = {
  garden: ["getting-started", "areas", "methods", "climate"],
  livestock: ["getting-started", "species", "tracking", "care"],
  property: ["getting-started", "locations", "assets", "receipts"],
};

function canonicalModuleSettingsRoute(route: string) {
  const match = /^(garden|livestock|property)\/settings(?:\/([a-z-]+))?$/.exec(route);
  if (!match) return route;
  const [, scope, section] = match;
  return section && !moduleSettingsSections[scope].includes(section) ? `${scope}/settings` : route;
}
const routes: Record<string, RouteDefinition> = {
  "module.shell": { moduleId: "module.shell", route: "overview", label: "Overview", capabilityId: "capability.overview", section: "homestead", supportedClients: everyClient },
  "module.setup": { moduleId: "module.setup", route: "setup/profile", label: "Homestead setup", capabilityId: "capability.homestead-profile", section: "homestead", aliases: ["setup", "setup/profile", "setup/land", "setup/weather", "setup/external", "setup/users", "setup/backup", "setup/network", "setup/updates", "landmap", "weather-settings"], supportedClients: everyClient },
  "module.tasks": { moduleId: "module.tasks", route: "tasks", label: "Tasks", capabilityId: "capability.task-lifecycle", section: "homestead", supportedClients: everyClient },
  "module.calendar": { moduleId: "module.calendar", route: "calendar", label: "Calendar", capabilityId: "capability.calendar-events", section: "homestead", supportedClients: everyClient },
  "module.livestock": { moduleId: "module.livestock", route: "livestock", label: "Livestock", capabilityId: "capability.livestock-records", section: "modules", aliases: ["poultry", "poultry-dashboard", "flocks"], routableAliases: ["animal-profile", "sales-ad"], supportedClients: everyClient },
  "module.garden": { moduleId: "module.garden", route: "garden", label: "Garden", capabilityId: "capability.growing-areas", section: "modules", supportedClients: everyClient },
  "module.property": { moduleId: "module.property", route: "property", label: "Property", capabilityId: "capability.property-assets", section: "modules", aliases: ["property/land", "property/assets", "property/expenses"], supportedClients: everyClient },
  "module.weather": { moduleId: "module.weather", route: "weather-history", label: "Weather", capabilityId: "capability.weather-history", section: "modules", supportedClients: everyClient },
  "module.inventory": { moduleId: "module.inventory", route: "inventory", label: "Inventory", capabilityId: "capability.inventory-ledger", section: "modules", supportedClients: everyClient },
  // Farm business remains unavailable until its real route ships. Homeschool now has an opt-in local route.
  "module.business": { moduleId: "module.business", route: "business", label: "Farm business", capabilityId: "capability.business-records", section: "modules", supportedClients: [] },
  "module.homeschool": { moduleId: "module.homeschool", route: "homeschool", label: "Homeschool", capabilityId: "capability.homeschool-planning", section: "modules", supportedClients: everyClient },
};

export function navigationEligibility(account: UserAccount | null, storage: Pick<Storage, "getItem" | "setItem"> = localStorage, client: NavigationClient = "desktop"): NavigationEligibility[] {
  return moduleRegistry.map((module) => {
    const entry = routes[module.id];
    const enabled = getModuleState(module.id, storage).enabled;
    const capabilityEnabled = !entry.capabilityId || getCapabilityState(entry.capabilityId, storage).enabled;
    const authorized = !account || canAccess(account, module.id.replace("module.", ""));
    const supported = (entry.supportedClients ?? everyClient).includes(client);
    const reason: NavigationReason = !supported ? "unsupported" : !enabled || !capabilityEnabled ? "disabled" : !authorized ? "unauthorized" : "enabled";
    return { moduleId: module.id, route: entry.route, label: entry.label, capabilityId: entry.capabilityId, section: entry.section, allowed: reason === "enabled", reason };
  });
}

export function navigationEligibilityForRoute(route: string, account: UserAccount | null, storage: Pick<Storage, "getItem" | "setItem"> = localStorage, client: NavigationClient = "desktop") {
  // Every account must be able to reach its own password and sign-out controls.
  // UserAccountsPage separately restricts account and membership management.
  if (route === "setup/users") return { ...routes["module.setup"], route, label: "My account", allowed: true, reason: "enabled" as const };
  const moduleRoute = route.replace(/\/settings(?:\/[^/]+)?$/, "").replace(/^property\/(land|assets|expenses)$/, "property");
  const definition = route === "setup" || route.startsWith("setup/") ? routes["module.setup"] : Object.values(routes).find((item) => item.route === moduleRoute || item.aliases?.includes(route) || item.routableAliases?.includes(route));
  return definition ? navigationEligibility(account, storage, client).find((item) => item.moduleId === definition.moduleId) ?? null : null;
}

export function canonicalNavigationRoute(route: string) {
  // Setup sub-tabs are real routes, not aliases for the profile tab; unknown hashes return to the readiness overview.
  if (route.startsWith("setup/")) return routes["module.setup"].aliases?.includes(route) ? route : "setup/profile";
  if (/^(garden|livestock|property)\/settings(?:\/[^/]+)?$/.test(route)) return canonicalModuleSettingsRoute(route);
  if (route === "property/land") return "property";
  const moduleRoute = route.replace(/\/settings(?:\/[^/]+)?$/, "");
  const definition = Object.values(routes).find((item) => item.route === moduleRoute || item.aliases?.includes(route));
  if (definition?.aliases?.includes(route) && !route.startsWith("property/")) return definition.route;
  return route;
}

export function canCreateForCapability(capabilityId: string, account: UserAccount | null, storage: Pick<Storage, "getItem" | "setItem"> = localStorage) {
  const capability = getCapabilityState(capabilityId, storage);
  const module = moduleRegistry.find((item) => item.id === capability.moduleId);
  return Boolean(capability.enabled && module && getModuleState(module.id, storage).enabled && (!account || canAccess(account, module.id.replace("module.", ""))));
}

export function assertCapabilityAvailable(capabilityId: string, account: UserAccount | null = null, storage: Pick<Storage, "getItem" | "setItem"> = localStorage) {
  if (!canCreateForCapability(capabilityId, account, storage)) throw new Error("This workflow is disabled or unavailable for the current participant.");
}

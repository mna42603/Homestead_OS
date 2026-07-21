import { getCapabilityState, getModuleState, moduleRegistry } from "./settingsRegistry";
import { canAccess, type UserAccount } from "./userAccounts";

export type NavigationEligibility = { moduleId: string; route: string; label: string; capabilityId?: string; allowed: boolean; reason: "enabled" | "disabled" | "unauthorized" };
const routes: Record<string, { route: string; label: string; capabilityId?: string }> = {
  "module.livestock": { route: "livestock", label: "Livestock" },
  "module.garden": { route: "garden", label: "Garden" },
  "module.property": { route: "property", label: "Property" },
  "module.weather": { route: "weather-settings", label: "Weather", capabilityId: "capability.weather-history" },
  "module.business": { route: "property", label: "Farm business", capabilityId: "capability.business-records" },
  "module.homeschool": { route: "overview", label: "Homeschool", capabilityId: "capability.homeschool-planning" },
};
export function navigationEligibility(account: UserAccount | null, storage: Pick<Storage, "getItem" | "setItem"> = localStorage): NavigationEligibility[] {
  return moduleRegistry.filter((module) => routes[module.id]).map((module) => {
    const entry = routes[module.id], enabled = getModuleState(module.id, storage).enabled, capabilityEnabled = !entry.capabilityId || getCapabilityState(entry.capabilityId, storage).enabled;
    const authorized = !account || canAccess(account, module.id.replace("module.", ""));
    return { moduleId: module.id, ...entry, allowed: enabled && capabilityEnabled && authorized, reason: !enabled || !capabilityEnabled ? "disabled" : !authorized ? "unauthorized" : "enabled" };
  });
}
export function canCreateForCapability(capabilityId: string, account: UserAccount | null, storage: Pick<Storage, "getItem" | "setItem"> = localStorage) {
  const capability = getCapabilityState(capabilityId, storage);
  const module = moduleRegistry.find((item) => item.id === capability.moduleId);
  return Boolean(capability.enabled && module && getModuleState(module.id, storage).enabled && (!account || canAccess(account, module.id.replace("module.", ""))));
}
export function assertCapabilityAvailable(capabilityId: string, account: UserAccount | null = null, storage: Pick<Storage, "getItem" | "setItem"> = localStorage) {
  if (!canCreateForCapability(capabilityId, account, storage)) throw new Error("This workflow is disabled or unavailable for the current participant.");
}

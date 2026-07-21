export type ApplicationRouteContract = {
  route: string;
  moduleId: string;
  capabilityId: string;
  commands: readonly string[];
  queries: readonly string[];
  clients: readonly ("desktop" | "mobile" | "shared-display" | "browser-demo")[];
};

export const taskCalendarRouteContracts: readonly ApplicationRouteContract[] = [
  { route: "tasks", moduleId: "module.tasks", capabilityId: "capability.task-lifecycle", commands: ["tasks.complete"], queries: ["tasks.list"], clients: ["desktop", "mobile", "shared-display", "browser-demo"] },
  { route: "calendar", moduleId: "module.calendar", capabilityId: "capability.calendar-events", commands: ["tasks.complete"], queries: ["tasks.list"], clients: ["desktop", "mobile", "shared-display", "browser-demo"] },
];

export function validateRouteCapabilityBindings(
  contracts: readonly ApplicationRouteContract[],
  routes: readonly { route: string; moduleId: string; capabilityId: string }[],
  capabilities: readonly { id: string; moduleId: string }[],
) {
  for (const contract of contracts) {
    const route = routes.find(candidate => candidate.route === contract.route);
    if (!route || route.moduleId !== contract.moduleId || route.capabilityId !== contract.capabilityId) throw new Error(`Route ${contract.route} is not bound to its declared module and capability.`);
    const capability = capabilities.find(candidate => candidate.id === contract.capabilityId);
    if (!capability || capability.moduleId !== contract.moduleId) throw new Error(`Capability ${contract.capabilityId} is not registered for ${contract.moduleId}.`);
  }
  return true;
}

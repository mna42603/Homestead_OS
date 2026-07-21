import {
  capabilityRegistry,
  listCapabilityStates,
  listModuleStates,
  updateSettingsConfiguration,
  type SettingsDocument,
  type SettingsValidationIssue,
} from "./settingsRegistry";
import { assertCanManageSettings } from "./settingsAuthorization";
import { loadSessionAccount, type UserAccount } from "./userAccounts";

export type WorkflowIssue = SettingsValidationIssue & { severity: "warning" | "error" };
export type SettingsWorkflowDraft = {
  modules: Record<string, boolean>;
  capabilities: Record<string, { enabled: boolean; value: SettingsDocument["capabilities"][string]["value"] }>;
};

export const speciesOptions = [
  ["cattle", "Cattle"], ["goats", "Goats"], ["sheep", "Sheep"], ["pigs", "Pigs"],
  ["horses", "Horses"], ["rabbits", "Rabbits"], ["bees", "Bees"], ["chickens", "Chickens"],
  ["ducks", "Ducks"], ["turkeys", "Turkeys"], ["geese", "Geese"], ["quail", "Quail"],
] as const;
export const purposeOptions = [
  ["milk", "Milk"], ["meat", "Meat"], ["eggs", "Eggs"], ["fiber", "Fiber"],
  ["breeding", "Breeding"], ["draft", "Draft work"], ["pollination", "Pollination"], ["companionship", "Companionship"],
] as const;
export const environmentOptions = [
  ["outdoor-beds", "Outdoor beds"], ["raised-beds", "Raised beds"], ["containers", "Containers"],
  ["greenhouse", "Greenhouse"], ["high-tunnel", "High tunnel"], ["low-tunnel", "Low tunnel"],
  ["cold-frame", "Cold frame"], ["indoor", "Indoor growing"],
] as const;
export const protectionOptions = [
  ["row-cover", "Row cover"], ["frost-cloth", "Frost cloth"], ["shade-cloth", "Shade cloth"],
  ["irrigation", "Irrigation"], ["supplemental-heat", "Supplemental heat"], ["grow-lights", "Grow lights"],
] as const;
export const preferenceOptions = [
  ["household-visible-work", "Show work to household members"],
  ["workforce-assignment", "Assign work to a workforce"],
  ["completion-verification", "Require completion verification"],
  ["seasonal-planning", "Use seasonal planning prompts"],
] as const;
export const futureOptions = [
  ["farm-store", "Farm store"], ["food-preservation", "Food preservation"],
  ["equipment-maintenance", "Equipment maintenance"], ["forestry", "Forestry"],
] as const;

const value = (draft: SettingsWorkflowDraft, id: string) => draft.capabilities[id]?.value;
const enabled = (draft: SettingsWorkflowDraft, id: string) => draft.capabilities[id]?.enabled === true && value(draft, id) !== false;
const list = (draft: SettingsWorkflowDraft, id: string) => Array.isArray(value(draft, id)) ? value(draft, id) as string[] : [];
const issue = (path: string, message: string, severity: WorkflowIssue["severity"]): WorkflowIssue => ({ path, code: "invalid-value", message, severity });

export function loadSettingsWorkflow(storage: Pick<Storage, "getItem" | "setItem"> = localStorage): SettingsWorkflowDraft {
  return {
    modules: Object.fromEntries(listModuleStates(storage).map((item) => [item.id, item.enabled])),
    capabilities: Object.fromEntries(listCapabilityStates(storage).map((item) => [item.id, { enabled: item.enabled, value: item.value }])),
  };
}

export function validateSettingsWorkflow(draft: SettingsWorkflowDraft): WorkflowIssue[] {
  const issues: WorkflowIssue[] = [];
  const protectedEnvironments = ["greenhouse", "high-tunnel", "low-tunnel", "cold-frame", "indoor"];
  const environments = list(draft, "capability.growing-environments");
  const species = list(draft, "capability.enabled-species");
  const preferences = list(draft, "capability.operational-preferences");
  const lastFrost = String(value(draft, "capability.last-spring-frost") ?? "");
  const firstFrost = String(value(draft, "capability.first-fall-frost") ?? "");
  for (const definition of capabilityRegistry) {
    if (enabled(draft, definition.id) && draft.modules[definition.moduleId] === false) {
      issues.push(issue("capabilities." + definition.id, definition.name + " is saved but inactive while its module is disabled. Existing records are preserved.", "warning"));
    }
  }
  if (draft.modules["module.livestock"] && enabled(draft, "capability.livestock-records") && species.length === 0) {
    issues.push(issue("capabilities.enabled-species", "Choose at least one enabled species before using livestock records.", "warning"));
  }
  if (enabled(draft, "capability.poultry-records") && !species.some((item) => ["chickens", "ducks", "turkeys", "geese", "quail"].includes(item))) {
    issues.push(issue("capabilities.poultry-records", "Poultry records are enabled, but no poultry species is selected.", "warning"));
  }
  if (enabled(draft, "capability.garden-heating") && !environments.some((item) => protectedEnvironments.includes(item))) {
    issues.push(issue("capabilities.garden-heating", "Protected-space heating requires a greenhouse, tunnel, cold frame, or indoor environment.", "error"));
  }
  if (list(draft, "capability.growing-protection").includes("supplemental-heat") && !enabled(draft, "capability.garden-heating")) {
    issues.push(issue("capabilities.growing-protection", "Supplemental heat is selected as protection; enable protected-space heating if it is an active capability.", "warning"));
  }
  if (enabled(draft, "capability.workforce-management") && !preferences.includes("workforce-assignment")) {
    issues.push(issue("capabilities.operational-preferences", "Workforce assignment is enabled; add the workforce preference so assigned work appears in planning.", "warning"));
  }
  if (lastFrost && !/^\d{4}-\d{2}-\d{2}$/.test(lastFrost)) issues.push(issue("capabilities.last-spring-frost", "Enter the spring frost date as a valid calendar date.", "error"));
  if (firstFrost && !/^\d{4}-\d{2}-\d{2}$/.test(firstFrost)) issues.push(issue("capabilities.first-fall-frost", "Enter the fall frost date as a valid calendar date.", "error"));
  if (lastFrost && firstFrost && /^\d{4}-\d{2}-\d{2}$/.test(lastFrost) && /^\d{4}-\d{2}-\d{2}$/.test(firstFrost) && firstFrost <= lastFrost) {
    issues.push(issue("capabilities.first-fall-frost", "The first fall frost must occur after the last spring frost.", "error"));
  }
  return issues;
}

export function saveSettingsWorkflow(draft: SettingsWorkflowDraft, storage: Pick<Storage, "getItem" | "setItem"> = localStorage, account: UserAccount | null = loadSessionAccount()) {
  assertCanManageSettings(account);
  const issues = validateSettingsWorkflow(draft);
  const errors = issues.filter((item) => item.severity === "error");
  if (errors.length) throw new SettingsWorkflowValidationError(errors);
  updateSettingsConfiguration({ modules: draft.modules, capabilities: draft.capabilities }, storage, account);
  return { issues, draft };
}

export class SettingsWorkflowValidationError extends Error {
  readonly issues: WorkflowIssue[];
  constructor(issues: WorkflowIssue[]) {
    super(issues.map((item) => item.message).join(" "));
    this.name = "SettingsWorkflowValidationError";
    this.issues = issues;
  }
}

export const ONBOARDING_VERSION = 1;
export const ONBOARDING_STEPS = ["Farm, logo, and users", "Location and acreage", "Module selection"] as const;
export type OnboardingStep = 0 | 1 | 2;
export type OnboardingProgress = { version: number; completed: boolean[]; currentStep: OnboardingStep };
export const ONBOARDING_PROGRESS_KEY = "homestead.onboarding.progress.v1";
export function loadOnboardingProgress(storage: Pick<Storage, "getItem"> = localStorage): OnboardingProgress {
  try { const value = JSON.parse(storage.getItem(ONBOARDING_PROGRESS_KEY) || "null") as Partial<OnboardingProgress> | null; if (value?.version === ONBOARDING_VERSION && Array.isArray(value.completed)) return { version: ONBOARDING_VERSION, completed: [0,1,2].map(i => Boolean(value.completed?.[i])), currentStep: Math.min(2, Math.max(0, Number(value.currentStep) || 0)) as OnboardingStep }; } catch {}
  return { version: ONBOARDING_VERSION, completed: [false, false, false], currentStep: 0 };
}
export function saveOnboardingProgress(progress: OnboardingProgress, storage: Pick<Storage, "setItem"> = localStorage) { storage.setItem(ONBOARDING_PROGRESS_KEY, JSON.stringify(progress)); return progress; }
export function firstIncompleteStep(completed: boolean[]): OnboardingStep { const index = completed.findIndex(value => !value); return (index < 0 ? 2 : index) as OnboardingStep; }

import { createLocalParticipant, type IdentityParticipantType } from "./identityModel";
export type QuickAddCategory = "household" | "dependent" | "worker";
const QUICK_ADD_KEY = "homestead.onboarding.quick-add.v1";
const quickType: Record<QuickAddCategory, IdentityParticipantType> = { household: "adult", dependent: "dependent", worker: "volunteer" };
export function createQuickAddParticipants(items: Array<{ displayName: string; category: QuickAddCategory }>, storage: Pick<Storage, "getItem" | "setItem"> = localStorage) {
  const prior = JSON.parse(storage.getItem(QUICK_ADD_KEY) || "{}") as Record<string, string>;
  const created = { ...prior };
  for (const item of items) { const name = item.displayName.trim(); if (!name) continue; const key = `${item.category}:${name.toLowerCase()}`; if (!created[key]) created[key] = createLocalParticipant({ displayName: name, type: quickType[item.category] }, storage).id; }
  storage.setItem(QUICK_ADD_KEY, JSON.stringify(created));
  return created;
}

export type AcreageChoice = "known" | "unknown" | "not-applicable";
export type LocationSetup = { postalCode: string; address: string; acreageChoice: AcreageChoice; acreage: number | null };
const LOCATION_KEY = "homestead.onboarding.location.v1";
export function loadLocationSetup(storage: Pick<Storage, "getItem"> = localStorage): LocationSetup { try { const value = JSON.parse(storage.getItem(LOCATION_KEY) || "null"); if (value && typeof value === "object") return { postalCode: typeof value.postalCode === "string" ? value.postalCode : "", address: typeof value.address === "string" ? value.address : "", acreageChoice: ["known","unknown","not-applicable"].includes(value.acreageChoice) ? value.acreageChoice : "unknown", acreage: typeof value.acreage === "number" ? value.acreage : null }; } catch {} return { postalCode: "", address: "", acreageChoice: "unknown", acreage: null }; }
export function saveLocationSetup(value: LocationSetup, storage: Pick<Storage, "setItem"> = localStorage) { storage.setItem(LOCATION_KEY, JSON.stringify(value)); return value; }

import { updateModuleState } from "./settingsRegistry";
export type OnboardingModule = "garden" | "livestock" | "property" | "household";
const moduleIds: Record<OnboardingModule, string> = { garden: "module.garden", livestock: "module.livestock", property: "module.property", household: "module.household" };
export function applyOnboardingModules(selected: OnboardingModule[], storage: Pick<Storage, "getItem" | "setItem"> = localStorage) { const wanted = new Set(selected); return (Object.keys(moduleIds) as OnboardingModule[]).map(key => ({ key, state: updateModuleState(moduleIds[key], wanted.has(key), storage, null) })); }

import { loadHomesteadProfile } from "./homesteadProfile";
const LEGACY_MIGRATION_KEY = "homestead.onboarding.migration.v1";
export function migrateLegacyOnboardingConfiguration(storage: Pick<Storage, "getItem" | "setItem"> = localStorage) {
  if (storage.getItem(LEGACY_MIGRATION_KEY) === "complete") return { migrated: false, conflicts: [] as string[] };
  const profile = loadHomesteadProfile();
  const allowed = profile.interests.filter((id): id is OnboardingModule => ["garden", "livestock", "property", "household"].includes(id));
  if (allowed.length) applyOnboardingModules(allowed, storage);
  saveLocationSetup({ postalCode: profile.postalCode, address: profile.address, acreageChoice: profile.propertyAcres === null ? "unknown" : "known", acreage: profile.propertyAcres }, storage);
  storage.setItem(LEGACY_MIGRATION_KEY, "complete");
  return { migrated: Boolean(allowed.length || profile.postalCode || profile.address || profile.propertyAcres !== null), conflicts: [] as string[] };
}

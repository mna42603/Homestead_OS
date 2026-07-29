export const ONBOARDING_VERSION = 1;
export const ONBOARDING_STEPS = ["Farm, logo, and users", "Location and acreage", "Module selection"] as const;
export type OnboardingStep = 0 | 1 | 2;
export type OnboardingProgress = {
  version: number;
  completed: boolean[];
  currentStep: OnboardingStep;
  ownerParticipantId?: string;
  quickAddParticipantIds?: Record<string, string>;
};
export const ONBOARDING_PROGRESS_KEY = "homestead.onboarding.progress.v1";
export function loadOnboardingProgress(storage: Pick<Storage, "getItem"> = localStorage): OnboardingProgress {
  try {
    const value = JSON.parse(storage.getItem(ONBOARDING_PROGRESS_KEY) || "null") as Partial<OnboardingProgress> | null;
    if (value?.version === ONBOARDING_VERSION && Array.isArray(value.completed)) {
      const completed = [0, 1, 2].map((index) => Boolean(value.completed?.[index]));
      return {
        version: ONBOARDING_VERSION,
        completed,
        currentStep: firstIncompleteStep(completed),
        ownerParticipantId: typeof value.ownerParticipantId === "string" ? value.ownerParticipantId : undefined,
        quickAddParticipantIds: value.quickAddParticipantIds && typeof value.quickAddParticipantIds === "object" ? value.quickAddParticipantIds as Record<string, string> : undefined,
      };
    }
  } catch { /* Start safely when an interrupted browser write is unreadable. */ }
  return { version: ONBOARDING_VERSION, completed: [false, false, false], currentStep: 0 };
}
export function saveOnboardingProgress(progress: OnboardingProgress, storage: Pick<Storage, "setItem"> = localStorage) { storage.setItem(ONBOARDING_PROGRESS_KEY, JSON.stringify(progress)); if (typeof window !== "undefined") window.dispatchEvent(new Event("hearthland-onboarding-change")); return progress; }
export function firstIncompleteStep(completed: boolean[]): OnboardingStep { const index = completed.findIndex((value) => !value); return (index < 0 ? 2 : index) as OnboardingStep; }

import { createLocalParticipant, listIdentityParticipants, type IdentityParticipantType } from "./identityModel";
import { createMembership, membershipForParticipant } from "./membershipModel";
export type QuickAddCategory = "household" | "dependent" | "worker";
const quickType: Record<QuickAddCategory, IdentityParticipantType> = { household: "adult", dependent: "dependent", worker: "volunteer" };
const participantKey = (category: "owner" | QuickAddCategory, displayName: string) => `${category}:${displayName.trim().normalize("NFKC").toLocaleLowerCase()}`;
function existingParticipant(displayName: string, type: IdentityParticipantType, knownId: string | undefined, storage: Pick<Storage, "getItem" | "setItem">) {
  const participants = listIdentityParticipants(storage);
  return (knownId ? participants.find((participant) => participant.id === knownId) : undefined)
    ?? participants.find((participant) => participant.type === type && participant.displayName.normalize("NFKC").toLocaleLowerCase() === displayName.trim().normalize("NFKC").toLocaleLowerCase());
}
function ensureParticipant(displayName: string, type: IdentityParticipantType, knownId: string | undefined, storage: Pick<Storage, "getItem" | "setItem">) {
  return existingParticipant(displayName, type, knownId, storage) ?? createLocalParticipant({ displayName, type }, storage);
}
export function ensureOnboardingIdentity(input: { ownerName: string; quickAdds: Array<{ displayName: string; category: QuickAddCategory }>; progress: OnboardingProgress }, storage: Pick<Storage, "getItem" | "setItem"> = localStorage) {
  const ownerName = input.ownerName.trim();
  if (!ownerName) throw new Error("The first owner’s display name is required.");
  const owner = ensureParticipant(ownerName, "owner", input.progress.ownerParticipantId, storage);
  if (!membershipForParticipant(owner.id, storage)) createMembership({ participantId: owner.id, roles: ["owner"], actorId: owner.id }, storage);
  const quickAddParticipantIds = { ...input.progress.quickAddParticipantIds };
  for (const item of input.quickAdds) {
    const displayName = item.displayName.trim();
    if (!displayName) continue;
    const key = participantKey(item.category, displayName);
    const participant = ensureParticipant(displayName, quickType[item.category], quickAddParticipantIds[key], storage);
    if (!membershipForParticipant(participant.id, storage)) createMembership({ participantId: participant.id, actorId: owner.id }, storage);
    quickAddParticipantIds[key] = participant.id;
  }
  return { owner, progress: { ...input.progress, ownerParticipantId: owner.id, quickAddParticipantIds } };
}

export type AcreageChoice = "known" | "unknown" | "not-applicable";
export type LocationSetup = { street: string; city: string; state: string; postalCode: string; acreageChoice: AcreageChoice; acreage: number | null };
export const LOCATION_KEY = "homestead.onboarding.location.v1";
const addressParts = (address: string, postalCode = "") => {
  const parts = address.split(",").map((part) => part.trim()).filter(Boolean);
  const tail = parts.at(-1) ?? "";
  const stateMatch = tail.match(/\b([A-Z]{2})\b(?:\s+(\d{5}(?:-\d{4})?))?$/i);
  return { street: parts.length >= 3 ? parts[0] : "", city: parts.length >= 3 ? parts[1] : "", state: stateMatch?.[1]?.toUpperCase() ?? "", postalCode: postalCode || stateMatch?.[2] || "" };
};
export function fullLocationAddress(value: LocationSetup) {
  return value.street.trim() && value.city.trim() && value.state.trim() && value.postalCode.trim() ? `${value.street.trim()}, ${value.city.trim()}, ${value.state.trim()} ${value.postalCode.trim()}` : "";
}
export function loadLocationSetup(storage: Pick<Storage, "getItem"> = localStorage): LocationSetup {
  try {
    const authoritative = typeof localStorage !== "undefined" && storage === localStorage ? productionDataPlatform.readDocument<Record<string, unknown>>("settings", LOCATION_KEY) : null;
    const value = (authoritative ?? JSON.parse(storage.getItem(LOCATION_KEY) || "null")) as Record<string, unknown> | null;
    if (value && typeof value === "object") {
      const legacy = addressParts(typeof value.address === "string" ? value.address : "", typeof value.postalCode === "string" ? value.postalCode : "");
      return {
        street: typeof value.street === "string" ? value.street : legacy.street,
        city: typeof value.city === "string" ? value.city : legacy.city,
        state: typeof value.state === "string" ? value.state : legacy.state,
        postalCode: typeof value.postalCode === "string" ? value.postalCode : legacy.postalCode,
        acreageChoice: ["known", "unknown", "not-applicable"].includes(value.acreageChoice as string) ? value.acreageChoice as AcreageChoice : "unknown",
        acreage: typeof value.acreage === "number" ? value.acreage : null,
      };
    }
  } catch { /* An interrupted local write must not block setup. */ }
  return { street: "", city: "", state: "", postalCode: "", acreageChoice: "unknown", acreage: null };
}
export function saveLocationSetup(value: LocationSetup, storage: Pick<Storage, "setItem"> = localStorage) {
  if (typeof localStorage !== "undefined" && storage === localStorage && productionDataPlatform.writeDocument("settings", LOCATION_KEY, "onboarding-location", value)) return value;
  storage.setItem(LOCATION_KEY, JSON.stringify(value));
  return value;
}

import { updateModuleState } from "./settingsRegistry";
export type OnboardingModule = "garden" | "livestock" | "property" | "weather";
const moduleIds: Record<OnboardingModule, string> = { garden: "module.garden", livestock: "module.livestock", property: "module.property", weather: "module.weather" };
export function applyOnboardingModules(selected: OnboardingModule[], storage: Pick<Storage, "getItem" | "setItem"> = localStorage) { const wanted = new Set(selected); return (Object.keys(moduleIds) as OnboardingModule[]).map((key) => ({ key, state: updateModuleState(moduleIds[key], wanted.has(key), storage, null) })); }

import { loadHomesteadProfile } from "./homesteadProfile";
import { productionDataPlatform } from "./dataPlatformRuntime";
const LEGACY_MIGRATION_KEY = "homestead.onboarding.migration.v1";
export function migrateLegacyOnboardingConfiguration(storage: Pick<Storage, "getItem" | "setItem"> = localStorage) {
  if (storage.getItem(LEGACY_MIGRATION_KEY) === "complete") return { migrated: false, conflicts: [] as string[] };
  const profile = loadHomesteadProfile();
  const allowed = profile.interests.filter((id): id is OnboardingModule => ["garden", "livestock", "property", "weather"].includes(id));
  if (allowed.length) applyOnboardingModules(allowed, storage);
  const address = addressParts(profile.address, profile.postalCode); saveLocationSetup({ ...address, acreageChoice: profile.propertyAcres === null ? "unknown" : "known", acreage: profile.propertyAcres }, storage);
  storage.setItem(LEGACY_MIGRATION_KEY, "complete");
  return { migrated: Boolean(allowed.length || profile.postalCode || profile.address || profile.propertyAcres !== null), conflicts: [] as string[] };
}
import { activeFarmContextId, assertContextAccess } from "./contextModel";
import { synchronizeModuleInterests } from "./settingsRegistry";
import { getCapabilityState } from "./settingsRegistry";
import { assertCanManageSettings } from "./settingsAuthorization";
import { loadSessionAccount, type UserAccount } from "./userAccounts";
import { productionDataPlatform } from "./dataPlatformRuntime";

export type PracticeArea = "animals" | "garden" | "property";

export type HomesteadProfile = {
  version: 2;
  farmContextId: string;
  name: string;
  address: string;
  postalCode: string;
  propertyAcres: number | null;
  latitude: number | null;
  longitude: number | null;
  hardinessZone: string;
  hardinessZoneSource: "automatic" | "manual" | "";
  hardinessZoneDataYear: 2023;
  interests: string[];
  practices: Record<PracticeArea, string[]>;
  updatedAt: string;
  brandFont: "hearthland" | "modern" | "classic" | "friendly" | "clean";
  applyBrandTheme: boolean;
  brandPrimary: string;
  brandSecondary: string;
  brandBackground: string;
  brandSurface: string;
  brandText: string;
  brandAccent: string;
  logoDataUrl: string;
};

export const practiceOptions: Record<PracticeArea, Array<{ id: string; label: string; detail: string }>> = {
  animals: [
    { id: "rotational-grazing", label: "Rotational grazing", detail: "Plan moves, rest periods, and paddock use." },
    { id: "regenerative", label: "Regenerative", detail: "Prioritize soil cover, recovery, and ecosystem health." },
    { id: "organic-aligned", label: "Organic-aligned", detail: "Track inputs and treatments against your chosen standards." },
    { id: "conventional", label: "Conventional", detail: "Use practical production methods without a specific framework." },
    { id: "withdrawal-tracking", label: "Medication withdrawal tracking", detail: "Record treatment and milk/meat/egg withdrawal windows." },
    { id: "breeding-records", label: "Breeding records", detail: "Track pairings, due dates, births, and lineage." },
  ],
  garden: [
    { id: "organic-aligned", label: "Organic-aligned", detail: "Favor organic inputs and record exceptions." },
    { id: "no-till", label: "No-till or low-till", detail: "Minimize soil disturbance in recommendations." },
    { id: "regenerative", label: "Regenerative", detail: "Emphasize soil building, diversity, and living roots." },
    { id: "permaculture", label: "Permaculture", detail: "Plan perennial systems and connected functions." },
    { id: "raised-beds", label: "Raised beds", detail: "Organize planting and irrigation by bed." },
    { id: "greenhouse", label: "Greenhouse or high tunnel", detail: "Separate protected-culture schedules and conditions." },
  ],
  property: [
    { id: "grazing", label: "Managed grazing", detail: "Map paddocks, fences, water, and animal movement." },
    { id: "hay", label: "Hay production", detail: "Use weather windows for cutting, drying, and baling." },
    { id: "conservation", label: "Conservation", detail: "Track buffers, habitat, erosion, and sensitive areas." },
    { id: "water-management", label: "Water management", detail: "Map creeks, ponds, drainage, tanks, and hydrants." },
    { id: "woodland", label: "Woodland management", detail: "Track trails, hazards, harvests, and habitat." },
    { id: "production", label: "Production and infrastructure", detail: "Track buildings, utilities, equipment, and maintenance." },
  ],
};

const storageKey = "hearthland.homestead.profile.v1";

export function emptyHomesteadProfile(): HomesteadProfile {
  return {
    version: 2,
    farmContextId: activeFarmContextId(),
    name: "",
    address: "",
    postalCode: "",
    propertyAcres: null,
    latitude: null,
    longitude: null,
    hardinessZone: "",
    hardinessZoneSource: "",
    hardinessZoneDataYear: 2023,
    interests: [],
    practices: { animals: [], garden: [], property: [] },
    updatedAt: "",
    brandFont: "hearthland",
    applyBrandTheme: false,
    brandPrimary: "#2f5d50",
    brandSecondary: "#6c8c67",
    brandBackground: "#f4f1e8",
    brandSurface: "#ffffff",
    brandText: "#24342d",
    brandAccent: "#c58d52",
    logoDataUrl: "",
  };
}

export function loadHomesteadProfile(): HomesteadProfile {
  try {
    const saved = productionDataPlatform.readDocument<HomesteadProfile>("settings", storageKey)
      ?? JSON.parse(localStorage.getItem(storageKey) ?? "null") as Partial<HomesteadProfile> | null;
    if (!saved) {
      const empty = emptyHomesteadProfile(), interests = getCapabilityState("capability.module-selection").value;
      return { ...empty, interests: Array.isArray(interests) ? interests : [] };
    }
    const empty = emptyHomesteadProfile();
    const farmContextId = saved.farmContextId && saved.farmContextId !== "local" ? saved.farmContextId : empty.farmContextId;
    assertContextAccess(farmContextId);
    const interests = getCapabilityState("capability.module-selection").value;
    return { ...empty, ...saved, version: 2, farmContextId, interests: Array.isArray(interests) ? interests : [], practices: { ...empty.practices, ...saved.practices } };
  } catch {
    return emptyHomesteadProfile();
  }
}

export function saveHomesteadProfile(profile: HomesteadProfile, account: UserAccount | null = loadSessionAccount()): HomesteadProfile {
  assertCanManageSettings(account);
  assertContextAccess(profile.farmContextId);
  const next = { ...profile, version: 2 as const, updatedAt: new Date().toISOString() };
  synchronizeModuleInterests(next.interests, localStorage, account);
  if (!productionDataPlatform.writeDocument("settings", storageKey, "homestead-profile", next)) localStorage.setItem(storageKey, JSON.stringify(next));
  try {
    const weatherKey = "hearthland.weather.config.v1";
    const weather = productionDataPlatform.readDocument<Record<string, unknown>>("settings", weatherKey) ?? JSON.parse(localStorage.getItem(weatherKey) ?? "null") as Record<string, unknown> | null;
    if (weather) {
      const updated = { ...weather, locationMode: next.address.trim() ? "address" : "postal", address: next.address, postalCode: next.postalCode, latitude: next.latitude, longitude: next.longitude };
      if (!productionDataPlatform.writeDocument("settings", weatherKey, "weather-config", updated)) localStorage.setItem(weatherKey, JSON.stringify(updated));
    }
  } catch { /* Weather settings remain independently recoverable. */ }
  window.dispatchEvent(new Event("hearthland-profile-change"));
  return next;
}

export function hasHomesteadProfile(): boolean {
  const profile = loadHomesteadProfile();
  return Boolean(profile.name.trim() || profile.postalCode.trim() || profile.address.trim());
}


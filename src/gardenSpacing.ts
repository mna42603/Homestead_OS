import type { CatalogPlant, PlantSpacingProfile, SpacingDistance } from "./agricultureConfig";
import { calculateGrowingArea } from "./agricultureMeasurements";
import type { GrowingArea } from "./growingAreaStorage";
import { agricultureRegistry } from "./agricultureConfig";

export type SpacingAuthority = "plant-default" | "regional-pack" | "growing-method" | "variety-rootstock" | "placement-override";
export type SpacingOverride = Partial<Omit<PlantSpacingProfile, "basis">> & { basis?: PlantSpacingProfile["basis"] };
export type ResolvedPlantSpacing = {
  profile: PlantSpacingProfile;
  authority: SpacingAuthority;
  appliedAuthorities: SpacingAuthority[];
  display: string;
  warnings: string[];
  catalogVersion: string;
};
export type CapacityGuidance = { estimatedPlants: number | null; basis: string; warnings: string[] };

const distance = (value: SpacingDistance) => `${value.recommended} ${value.unit}`;
const distanceFeet = (value: SpacingDistance) => value.recommended * (value.unit === "in" ? 1 / 12 : 1);

export function parsePlantSpacingOverride(value: string): SpacingOverride | null {
  const match = value.trim().match(/^(\d+(?:\.\d+)?)\s*(in|inch|inches|ft|foot|feet)\b/i);
  if (!match) return null;
  const unit = match[2].toLowerCase().startsWith("in") ? "in" as const : "ft" as const;
  const amount = Number(match[1]);
  return { plant: { minimum: amount, recommended: amount, unit }, basis: { confidence: "high", summary: "Explicit user-entered placement spacing.", sourceIds: [] } };
}

export function resolvePlantSpacing(input: {
  plant: CatalogPlant;
  regionalPack?: SpacingOverride | null;
  growingMethod?: SpacingOverride | null;
  varietyOrRootstock?: SpacingOverride | null;
  placementOverride?: SpacingOverride | null;
}): ResolvedPlantSpacing {
  const levels = [
    { key: "plant-default" as const, value: input.plant.spacing },
    { key: "regional-pack" as const, value: input.regionalPack },
    { key: "growing-method" as const, value: input.growingMethod },
    { key: "variety-rootstock" as const, value: input.varietyOrRootstock },
    { key: "placement-override" as const, value: input.placementOverride },
  ];
  let profile: PlantSpacingProfile = { ...input.plant.spacing };
  const appliedAuthorities: SpacingAuthority[] = ["plant-default"];
  for (const level of levels.slice(1)) {
    if (!level.value || !Object.keys(level.value).length) continue;
    profile = { ...profile, ...level.value, basis: level.value.basis ?? profile.basis };
    appliedAuthorities.push(level.key);
  }
  const authority = appliedAuthorities.at(-1)!;
  const warnings: string[] = [];
  if (profile.basis.confidence === "low") warnings.push(`Spacing is a broad starting value for ${input.plant.name}; confirm the variety, nursery label, or local guidance before committing the layout.`);
  if (profile.specimenSpacingClass === "rootstock-dependent-tree" && !input.varietyOrRootstock && !input.placementOverride) warnings.push("Mature tree spacing depends on rootstock and training system. Add those details or enter an explicit placement override.");
  const display = profile.orchard
    ? `${distance(profile.orchard.withinRow)} between plants × ${distance(profile.orchard.betweenRows)} between rows`
    : `${distance(profile.plant)} between plants${profile.row ? ` × ${distance(profile.row)} between rows` : ""}`;
  return { profile, authority, appliedAuthorities, display, warnings, catalogVersion: agricultureRegistry.datasetVersion };
}

export function estimatePlantCapacity(area: GrowingArea, spacing: ResolvedPlantSpacing, quantity?: number): CapacityGuidance {
  const areaType = agricultureRegistry.typeById.get(area.typeId);
  if (!areaType) return { estimatedPlants: null, basis: "Growing-area type is unavailable.", warnings: ["Capacity cannot be estimated until the growing-area type is available."] };
  const calculation = calculateGrowingArea(areaType, area.dimensions, area.quantity);
  const warnings = [...spacing.warnings];
  let estimatedPlants: number | null = null;
  let basis = spacing.display;
  if (calculation.siteCount) {
    estimatedPlants = Math.floor(calculation.siteCount);
    basis = `${calculation.siteCount} configured growing sites`;
  } else if (calculation.containerGallons && spacing.profile.container) {
    estimatedPlants = Math.floor(calculation.containerGallons / spacing.profile.container.minimumVolume);
    basis = `${spacing.profile.container.minimumVolume} ${spacing.profile.container.volumeUnit} minimum per plant`;
  } else if (calculation.areaSqFt) {
    const crossRow = spacing.profile.orchard?.withinRow ?? spacing.profile.intensive ?? spacing.profile.plant;
    const betweenRow = spacing.profile.orchard?.betweenRows ?? spacing.profile.intensive ?? spacing.profile.row;
    if (betweenRow) estimatedPlants = Math.floor(calculation.areaSqFt / (distanceFeet(crossRow) * distanceFeet(betweenRow)));
    else warnings.push("A row or grid spacing value is missing, so area capacity is not estimated.");
  } else warnings.push("Area dimensions are missing, so capacity is not estimated.");
  if (estimatedPlants !== null && typeof quantity === "number" && quantity > estimatedPlants) warnings.push(`${quantity} plants exceed the approximate ${estimatedPlants}-plant capacity at the selected spacing. Review edges, paths, canopy, and access before accepting.`);
  return { estimatedPlants, basis, warnings };
}

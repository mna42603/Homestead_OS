import YAML from "yaml";
import { z } from "zod";
import speciesSource from "../config/livestock/species.yaml?raw";
import breedsSource from "../config/livestock/breeds.yaml?raw";
import purposesSource from "../config/livestock/purposes.yaml?raw";

const stableId = z.string().regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/);
const speciesSchema = z.object({
  version: z.literal(1),
  species: z.array(z.object({ id: stableId, label: z.string().min(1), poultry: z.boolean() })),
});
const breedsSchema = z.object({
  version: z.literal(1),
  breeds: z.array(z.object({ id: stableId, speciesId: stableId, label: z.string().min(1) })),
});
const purposesSchema = z.object({
  version: z.literal(1),
  purposes: z.array(z.object({ id: stableId, label: z.string().min(1) })),
});

const speciesDocument = speciesSchema.parse(YAML.parse(speciesSource));
const breedsDocument = breedsSchema.parse(YAML.parse(breedsSource));
const purposesDocument = purposesSchema.parse(YAML.parse(purposesSource));

export type LivestockSpecies = z.infer<typeof speciesSchema>["species"][number];
export type LivestockBreed = z.infer<typeof breedsSchema>["breeds"][number];
export type LivestockPurpose = z.infer<typeof purposesSchema>["purposes"][number];

export const speciesCatalog: readonly LivestockSpecies[] = Object.freeze(speciesDocument.species);
export const breedCatalog: readonly LivestockBreed[] = Object.freeze(breedsDocument.breeds);
export const purposeCatalog: readonly LivestockPurpose[] = Object.freeze(purposesDocument.purposes);
export const speciesIds = Object.freeze(speciesCatalog.map((item) => item.id));
export const purposeIds = Object.freeze(purposeCatalog.map((item) => item.id));

const assertCatalog = () => {
  const unique = (values: readonly string[]) => new Set(values).size === values.length;
  if (!unique(speciesIds) || !unique(breedCatalog.map((item) => item.id)) || !unique(purposeIds)) {
    throw new Error("Livestock catalog IDs must be unique.");
  }
  if (breedCatalog.some((breed) => !speciesIds.includes(breed.speciesId))) {
    throw new Error("Every livestock breed must reference a known species.");
  }
};
assertCatalog();

export const speciesDefinition = (id: string | null | undefined) =>
  speciesCatalog.find((item) => item.id === id);
export const breedDefinition = (id: string | null | undefined) =>
  breedCatalog.find((item) => item.id === id);
export const breedsForSpecies = (speciesId: string) =>
  breedCatalog.filter((item) => item.speciesId === speciesId);

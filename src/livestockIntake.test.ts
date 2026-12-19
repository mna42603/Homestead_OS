// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import { createIndividualAnimal, type AnimalIdentity, type IndividualAnimalIntake } from "./livestockDomain";
import { speciesCatalog, breedCatalog } from "./livestockCatalog";

const intake = (overrides: Partial<IndividualAnimalIntake> = {}): IndividualAnimalIntake => ({
  id: "animal:juniper", name: "Juniper", speciesId: "sheep", breedId: "sheep-katahdin", breedDetail: { kind: "catalog", description: null }, sex: "Female",
  birth: { precision: "estimated", exactDate: "2024-03-15", rangeStart: null, rangeEnd: null },
  origin: { kind: "purchased-farm", acquisitionDate: "2026-08-04", sourceSnapshot: "Willow Creek Farm", birthReference: null, recordedAt: "2026-08-04T12:00:00.000Z" },
  identifiers: [{ id: "id:ear", type: "farm-ear-tag", value: "E-104", color: "Blue", issuingContext: "Hearthland", state: "active", effectiveFrom: "2026-08-04", effectiveTo: null }],
  purposeIds: ["fiber"], location: "North pasture", notes: "Calm around children.", ...overrides,
});

describe("individual animal intake", () => {
  it.each(speciesCatalog)("accepts a minimal truthful entry for species $id", species => {
    const result = createIndividualAnimal(intake({ speciesId: species.id, breedId: null, breedDetail: { kind: "unknown", description: null }, identifiers: [], birth: { precision: "unknown", exactDate: null, rangeStart: null, rangeEnd: null }, origin: { kind: "unknown", acquisitionDate: null, sourceSnapshot: "", birthReference: null, recordedAt: "2026-09-14T12:00:00Z" } }), []);
    expect(result).toMatchObject({ ok: true, value: { speciesId: species.id, breedId: null, age: "Birth date unknown", identifiers: [] } });
  });
  it.each(breedCatalog)("keeps catalog breed $id attached to its species", breed => {
    expect(createIndividualAnimal(intake({ speciesId: breed.speciesId, breedId: breed.id }), [])).toMatchObject({ ok: true, value: { speciesId: breed.speciesId, breedId: breed.id } });
  });
  it.each(["born-on-farm", "purchased-farm", "auction", "rescue-transfer", "other", "unknown"] as const)("preserves origin option %s", kind => {
    expect(createIndividualAnimal(intake({ origin: { ...intake().origin, kind, birthReference: kind === "born-on-farm" ? "synthetic-birth" : null } }), [])).toMatchObject({ ok: true, value: { origin: { kind } } });
  });
  it.each(["farm-ear-tag", "official-tag", "rfid", "tattoo", "registration-number", "other"] as const)("preserves identifier option %s", type => {
    expect(createIndividualAnimal(intake({ identifiers: [{ ...intake().identifiers[0], type }] }), [])).toMatchObject({ ok: true, value: { identifiers: [expect.objectContaining({ type })] } });
  });
  it("creates a catalog-aware individual with truthful structured birth, origin, and identifier data", () => {
    const result = createIndividualAnimal(intake(), []);
    expect(result).toMatchObject({ ok: true, value: { id: "animal:juniper", tag: "E-104", breedId: "sheep-katahdin", age: "Estimated 2024-03-15", origin: { kind: "purchased-farm", sourceSnapshot: "Willow Creek Farm" }, identifiers: [expect.objectContaining({ type: "farm-ear-tag", color: "Blue", state: "active" })] } });
  });

  it("keeps mixed, unknown, and local other breed descriptions outside the shared catalog", () => {
    const other = createIndividualAnimal(intake({ id: "animal:other", breedId: null, breedDetail: { kind: "other", description: "Local Katahdin/Dorper cross" }, identifiers: [] }), []);
    expect(other).toMatchObject({ ok: true, value: { breedId: null, breedDetail: { kind: "other", description: "Local Katahdin/Dorper cross" }, tag: "" } });
    expect(createIndividualAnimal(intake({ breedId: null, breedDetail: { kind: "other", description: null } }), [])).toMatchObject({ ok: false, error: expect.stringContaining("Describe") });
  });

  it("requires truthful farm-born and acquired provenance without inventing dates", () => {
    expect(createIndividualAnimal(intake({ origin: { ...intake().origin, kind: "born-on-farm", acquisitionDate: null, birthReference: null } }), [])).toMatchObject({ ok: false, error: expect.stringContaining("birth or hatch") });
    expect(createIndividualAnimal(intake({ origin: { ...intake().origin, acquisitionDate: null } }), [])).toMatchObject({ ok: false, error: expect.stringContaining("acquisition") });
    expect(createIndividualAnimal(intake({ origin: { kind: "born-on-farm", acquisitionDate: null, sourceSnapshot: "Hearthland birth record", birthReference: "birth:2026-spring", recordedAt: "2026-08-04T12:00:00.000Z" } }), [])).toMatchObject({ ok: true });
  });

  it("rejects duplicate active identifiers only within their issuing context and retains replaced history", () => {
    const prior = createIndividualAnimal(intake(), []); if (!prior.ok) throw new Error(prior.error);
    expect(createIndividualAnimal(intake({ id: "animal:duplicate" }), [prior.value])).toMatchObject({ ok: false, error: expect.stringContaining("already exists") });
    expect(createIndividualAnimal(intake({ id: "animal:other-farm", identifiers: [{ ...intake().identifiers[0], id: "id:other", issuingContext: "Another farm" }] }), [prior.value])).toMatchObject({ ok: true });
    const replaced: AnimalIdentity = { ...prior.value, identifiers: [{ ...prior.value.identifiers![0], state: "replaced", effectiveTo: "2026-08-05" }] };
    expect(createIndividualAnimal(intake({ id: "animal:replacement" }), [replaced])).toMatchObject({ ok: true });
  });
});

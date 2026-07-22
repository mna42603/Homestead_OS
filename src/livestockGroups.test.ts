import { beforeEach, describe, expect, it } from "vitest";
import {
  adjustLivestockCount,
  createLivestockGroup,
  currentGroupCount,
  loadCountAdjustments,
  loadLivestockGroups,
  moveLivestockCount,
  promoteGroupMember,
  reconcileLivestock,
  type LivestockGroup,
} from "./livestockGroups";
import { loadAnimalRecords } from "./livestockDomain";

class MemoryStorage implements Pick<Storage, "getItem" | "setItem"> {
  private values = new Map<string, string>();
  getItem(key: string) { return this.values.get(key) ?? null; }
  setItem(key: string, value: string) { this.values.set(key, value); }
}
let storage: MemoryStorage;

const groupInput = (
  name: string,
  count: number,
  overrides: Partial<Omit<LivestockGroup, "schemaVersion" | "id" | "trackingMode" | "createdAt" | "updatedAt">> = {},
) => ({
  name,
  groupType: "herd" as const,
  composition: [{ speciesId: "goats", breedId: null, count }],
  sexDistribution: { female: count, male: 0, unknown: 0 },
  ageRange: { minimum: 1, maximum: 4, unit: "years" as const },
  hatchRange: null,
  purposeIds: ["milk"],
  status: "active" as const,
  source: "On-farm opening inventory",
  location: "North pasture",
  careRoutines: [],
  ...overrides,
});

describe("livestock groups and count integrity", () => {
  beforeEach(() => { storage = new MemoryStorage(); });

  it("creates stable group IDs and immutable opening adjustments", () => {
    const first = createLivestockGroup(groupInput("Doe herd", 12), {
      operationId: "open-does",
      groupId: "group-does",
      occurredAt: "2026-07-20T12:00:00.000Z",
    }, storage);
    const replayed = createLivestockGroup(groupInput("Ignored replay name", 99), {
      operationId: "open-does",
      groupId: "other-id",
    }, storage);

    expect(first.ok && first.value.id).toBe("group-does");
    expect(replayed.ok && replayed.replayed).toBe(true);
    expect(loadLivestockGroups(storage)).toHaveLength(1);
    const history = loadCountAdjustments(storage);
    expect(history).toHaveLength(1);
    expect(history[0]).toMatchObject({ operationId: "open-does", delta: 12, kind: "acquisition" });
  });

  it("applies births and mortality once and rejects negative counts", () => {
    createLivestockGroup(groupInput("Kid crop", 5), { operationId: "open-kids", groupId: "kids" }, storage);
    const birth = {
      operationId: "birth-1",
      groupId: "kids",
      kind: "birth" as const,
      quantity: 2,
      speciesId: "goats",
    };
    expect(adjustLivestockCount(birth, storage)).toMatchObject({ ok: true, replayed: false });
    expect(adjustLivestockCount(birth, storage)).toMatchObject({ ok: true, replayed: true });
    expect(adjustLivestockCount({
      operationId: "mortality-too-large",
      groupId: "kids",
      kind: "mortality",
      quantity: 8,
      speciesId: "goats",
    }, storage)).toMatchObject({ ok: false });
    expect(currentGroupCount("kids", loadCountAdjustments(storage))).toBe(7);
  });

  it("transfers, splits, and merges with balanced replay-safe ledger entries", () => {
    createLivestockGroup(groupInput("Source", 10), { operationId: "open-source", groupId: "source" }, storage);
    createLivestockGroup(groupInput("Destination", 2), { operationId: "open-target", groupId: "target" }, storage);

    const transfer = {
      operationId: "transfer-1",
      fromGroupId: "source",
      toGroupId: "target",
      quantity: 3,
      speciesId: "goats",
      kind: "transfer" as const,
    };
    expect(moveLivestockCount(transfer, storage)).toMatchObject({ ok: true, replayed: false });
    expect(moveLivestockCount(transfer, storage)).toMatchObject({ ok: true, replayed: true });
    expect(moveLivestockCount({ ...transfer, operationId: "split-1", quantity: 2, kind: "split" }, storage)).toMatchObject({ ok: true });
    expect(moveLivestockCount({ ...transfer, operationId: "merge-1", quantity: 5, kind: "merge" }, storage)).toMatchObject({ ok: true });

    const adjustments = loadCountAdjustments(storage);
    expect(currentGroupCount("source", adjustments)).toBe(0);
    expect(currentGroupCount("target", adjustments)).toBe(12);
    expect(loadLivestockGroups(storage).find((group) => group.id === "source")?.status).toBe("merged");
    expect(adjustments.filter((item) => ["transfer-1", "split-1", "merge-1"].includes(item.operationId))).toHaveLength(6);
  });

  it("merges every species component in one balanced operation", () => {
    createLivestockGroup(groupInput("Mixed source", 5, {
      composition: [
        { speciesId: "goats", breedId: null, count: 3 },
        { speciesId: "sheep", breedId: null, count: 2 },
      ],
      sexDistribution: { female: 5, male: 0, unknown: 0 },
    }), { operationId: "open-mixed", groupId: "mixed" }, storage);
    createLivestockGroup(groupInput("Mixed destination", 1), { operationId: "open-mixed-target", groupId: "mixed-target" }, storage);

    const result = moveLivestockCount({
      operationId: "merge-mixed",
      fromGroupId: "mixed",
      toGroupId: "mixed-target",
      quantity: 5,
      speciesId: "goats",
      kind: "merge",
    }, storage);
    const entries = loadCountAdjustments(storage).filter((item) => item.operationId === "merge-mixed");

    expect(result).toMatchObject({ ok: true, replayed: false });
    expect(entries).toHaveLength(4);
    expect(currentGroupCount("mixed", loadCountAdjustments(storage))).toBe(0);
    expect(currentGroupCount("mixed-target", loadCountAdjustments(storage))).toBe(6);
    expect(new Set(entries.map((item) => item.speciesId))).toEqual(new Set(["goats", "sheep"]));
  });

  it("promotes one group member to an individual without changing the reconciled total", () => {
    createLivestockGroup(groupInput("Yearlings", 4), { operationId: "open-yearlings", groupId: "yearlings" }, storage);
    const before = reconcileLivestock(loadLivestockGroups(storage), loadCountAdjustments(storage), loadAnimalRecords(storage));
    const promoted = promoteGroupMember({
      operationId: "promote-juniper",
      groupId: "yearlings",
      speciesId: "goats",
      animal: {
        id: "animal-juniper",
        name: "Juniper",
        purposeIds: ["milk"],
        tag: "GT-14",
        age: "1 year",
        sex: "Female",
        location: "North pasture",
        weight: "62 lb",
        status: "Healthy",
        careRoutines: [],
      },
    }, storage);
    const replayed = promoteGroupMember({
      operationId: "promote-juniper",
      groupId: "yearlings",
      speciesId: "goats",
      animal: {
        name: "Different replay",
        purposeIds: [],
        tag: "",
        age: "",
        sex: "",
        location: "",
        weight: "",
        status: "Healthy",
      },
    }, storage);
    const animals = loadAnimalRecords(storage);
    const after = reconcileLivestock(loadLivestockGroups(storage), loadCountAdjustments(storage), animals);

    expect(promoted).toMatchObject({ ok: true, replayed: false });
    expect(replayed).toMatchObject({ ok: true, replayed: true });
    expect(animals).toHaveLength(1);
    expect(after).toMatchObject({ groupTotal: 3, individualTotal: 1, total: before.total, invalidGroups: [] });
    expect(loadCountAdjustments(storage).at(-1)).toMatchObject({
      kind: "promotion",
      delta: -1,
      relatedAnimalId: "animal-juniper",
    });
  });
});

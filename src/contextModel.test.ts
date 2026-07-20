// @vitest-environment jsdom

import { beforeEach, describe, expect, it } from "vitest";
import { CONTEXT_REGISTRY_STORAGE_KEY, ContextIsolationError, ContextRegistryError, archiveFarmContext, assertContextAccess, createContextExportEnvelope, createContextRegistry, loadContextRegistry, migrateBrowserContextOwnership, migrateOwnedRecord, recordsForContext, selectActiveFarmContext, validateContextRestore } from "./contextModel";
import { loadAssets, saveAssets } from "./assetStorage";

const registry = () => createContextRegistry({ now: "2026-07-20T12:00:00.000Z", idFactory: kind => `${kind}:00000000-0000-4000-8000-000000000001`, farmName: "Honey Creek" });
beforeEach(() => localStorage.clear());

describe("explicit V1 context authority", () => {
  it("creates stable separate installation, household, farm, and property identities", () => {
    const value = loadContextRegistry(localStorage, registry);
    expect(loadContextRegistry(localStorage, () => { throw new Error("must not recreate"); })).toEqual(value);
    expect(value.installation.id).not.toBe(value.households[0].id);
    expect(value.households[0].id).not.toBe(value.farms[0].id);
    expect(value.properties[0].farmContextId).toBe(value.activeFarmContextId);
    expect(value.activeFarmContextId).not.toBe("local");
  });

  it("does not overwrite corrupt context authority", () => {
    localStorage.setItem(CONTEXT_REGISTRY_STORAGE_KEY, "{bad");
    expect(() => loadContextRegistry()).toThrow(ContextRegistryError);
    expect(localStorage.getItem(CONTEXT_REGISTRY_STORAGE_KEY)).toBe("{bad");
  });

  it("denies cross-context reads and V1 context switching", () => {
    const value = registry();
    const other = "farm:00000000-0000-4000-8000-000000000002";
    expect(recordsForContext([{ id: "a", farmContextId: value.activeFarmContextId }, { id: "b", farmContextId: other }], value.activeFarmContextId)).toEqual([{ id: "a", farmContextId: value.activeFarmContextId }]);
    expect(() => assertContextAccess(other, value.activeFarmContextId)).toThrow(ContextIsolationError);
    expect(() => selectActiveFarmContext({ ...value, farms: [...value.farms, { ...value.farms[0], id: other }] }, other)).toThrow(/one active farm/i);
  });

  it("migrates allowlisted implicit records once without duplicates or partial writes", () => {
    const value = registry();
    localStorage.setItem("homestead.chores.v1", JSON.stringify([{ id: "task-1", title: "Feed", done: false }, { id: "task-2", title: "Water", done: false, farmContextId: "farm:foreign" }]));
    localStorage.setItem("hearthland.garden.records.v1", JSON.stringify({ schemaVersion: 2, placements: [{ id: "place-1", homesteadId: "local" }], plans: [], specimens: [] }));
    const first = migrateBrowserContextOwnership(localStorage, value);
    const after = localStorage.getItem("homestead.chores.v1");
    const second = migrateBrowserContextOwnership(localStorage, value);
    expect(first.updatedKeys).toContain("homestead.chores.v1");
    expect(second.recordWrites).toBe(first.recordWrites);
    expect(localStorage.getItem("homestead.chores.v1")).toBe(after);
    expect(JSON.parse(after!)).toEqual([{ id: "task-1", title: "Feed", done: false, farmContextId: value.activeFarmContextId }, { id: "task-2", title: "Water", done: false, farmContextId: "farm:foreign" }]);
    expect(JSON.parse(localStorage.getItem("hearthland.garden.records.v1")!).placements[0]).toMatchObject({ farmContextId: value.activeFarmContextId, homesteadId: value.activeFarmContextId });
  });

  it("plans every migration before writing any record", () => {
    const value = registry();
    const original = JSON.stringify([{ id: "task-1", title: "Feed", done: false }]);
    localStorage.setItem("homestead.chores.v1", original);
    localStorage.setItem("hearthland.calendar.events.v1", "not-json");
    expect(() => migrateBrowserContextOwnership(localStorage, value)).toThrow(/stopped/);
    expect(localStorage.getItem("homestead.chores.v1")).toBe(original);
  });

  it("preserves already explicit foreign ownership", () => {
    expect(migrateOwnedRecord({ id: "x", homesteadId: "farm:foreign" }, "farm:active")).toEqual({ id: "x", homesteadId: "farm:foreign", farmContextId: "farm:foreign" });
  });

  it("partitions export/restore and blocks destructive active archive", () => {
    const value = registry(), farmContextId = value.activeFarmContextId;
    const envelope = createContextExportEnvelope(value, "backup", { tasks: [{ id: "task-1", farmContextId }] });
    expect(validateContextRestore(envelope, value)).toBe(envelope);
    expect(() => createContextExportEnvelope(value, "report", { tasks: [{ id: "foreign", farmContextId: "farm:foreign" }] })).toThrow(ContextIsolationError);
    expect(() => validateContextRestore({ ...envelope, farmContextId: "farm:foreign" }, value)).toThrow(/transfer workflow/i);
    expect(() => archiveFarmContext(value, farmContextId)).toThrow(/Export or transfer/i);
  });

  it("normalizes legacy Property writes and preserves foreign farm records", () => {
    const value = loadContextRegistry(localStorage, registry);
    const foreign = { id: "asset-foreign", farmContextId: "farm:foreign", homesteadId: "farm:foreign", name: "Foreign tractor" };
    localStorage.setItem("hearthland.assets.v1", JSON.stringify([foreign]));
    saveAssets([{ id: "asset-active", homesteadId: "local", name: "Active tractor" } as never]);
    expect(loadAssets()).toMatchObject([{ id: "asset-active", farmContextId: value.activeFarmContextId, homesteadId: value.activeFarmContextId }]);
    expect(JSON.parse(localStorage.getItem("hearthland.assets.v1")!)).toMatchObject([foreign, { id: "asset-active", farmContextId: value.activeFarmContextId }]);
  });
});

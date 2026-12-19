import { expect } from "vitest";
import { DataPlatformClient } from "./dataPlatform";
import { InventoryRepository } from "./inventoryRepository";
import { inventoryEntryWrites } from "./inventoryEntry";
import { inventoryItemWrite, inventoryUnitsFor, type InventoryQuantityKind, type InventoryTransactionKind } from "./inventoryContracts";

export async function exerciseInstalledInventory() {
  const client = new DataPlatformClient(), repository = new InventoryRepository(client), { farmContextId } = await client.context();
  const locationId = "inventory:location:acceptance-store";
  await repository.createLocation(farmContextId, { id: locationId, name: "Synthetic store" });
  for (const type of ["count", "mass", "volume", "length"] as InventoryQuantityKind[]) {
    const itemId = `inventory:item:acceptance-${type}`;
    await repository.createItem(farmContextId, { id: itemId, name: `Synthetic ${type}`, quantityKind: type });
    for (const unit of inventoryUnitsFor(type)) {
      const snapshot = await repository.snapshot(farmContextId);
      await repository.recordTogether(farmContextId, inventoryEntryWrites(snapshot, { itemId, kind: "purchase", value: 100, unit }));
    }
  }
  const itemId = "inventory:item:acceptance-count";
  for (const kind of ["opening-balance", "purchase", "production", "transfer-out", "transfer-in", "consumption", "waste", "count-adjustment", "disposal"] as InventoryTransactionKind[]) {
    const snapshot = await repository.snapshot(farmContextId);
    await repository.recordTogether(farmContextId, inventoryEntryWrites(snapshot, { itemId, kind, value: 1, unit: "count", reason: "Synthetic reviewed count", fromLocationId: kind === "transfer-in" ? locationId : "", toLocationId: kind === "transfer-out" ? locationId : "" }));
  }
  const snapshot = await repository.snapshot(farmContextId);
  expect(repository.itemBalance(snapshot, itemId)).toBe(0);
  expect(snapshot.items).toHaveLength(4);
  const item = snapshot.items.find(value => value.id === itemId)!;
  const write = inventoryItemWrite({ id: itemId, name: item.name, quantityKind: "count", expectedVersion: item.recordVersion });
  await expect(client.transact(crypto.randomUUID(), farmContextId, [{ ...write, status: "deleted" }])).rejects.toThrow("Archive inventory records");
  const archived = await client.transact(crypto.randomUUID(), farmContextId, [{ ...write, status: "archived" }]);
  expect((await repository.snapshot(farmContextId)).items).toHaveLength(3);
  await client.transact(crypto.randomUUID(), farmContextId, [{ ...write, status: "active", expectedVersion: archived.records[0].recordVersion }]);
  const tx = (await client.list({ farmContextId, owner: "inventory", limit: 500 })).items.find(record => record.recordType === "inventory-transaction")!;
  await expect(client.transact(crypto.randomUUID(), farmContextId, [{ id: tx.id, owner: "inventory", recordType: tx.recordType, schemaVersion: tx.schemaVersion, expectedVersion: tx.recordVersion, status: "deleted", payload: tx.payload }])).rejects.toThrow("append-only");
  expect((await repository.snapshot(farmContextId)).transactions).toHaveLength(snapshot.transactions.length);
}

export async function verifyInstalledInventory() {
  const client = new DataPlatformClient(), repository = new InventoryRepository(client), { farmContextId } = await client.context();
  const snapshot = await repository.snapshot(farmContextId);
  expect(snapshot.items).toHaveLength(4);
  expect(snapshot.transactions).toHaveLength(24);
  expect(repository.itemBalance(snapshot, "inventory:item:acceptance-count")).toBe(0);
}

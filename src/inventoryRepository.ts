import { DataPlatformClient, type DataRecord, type DataTransactionResult, type DataWrite } from "./dataPlatform";
import { inventoryReservationWrite, type InventoryReservation, derivedInventoryBalance, inventoryItemWrite, inventoryLotWrite, inventoryLocationWrite, inventoryTransactionWrite, type InventoryQuantity, type InventoryQuantityKind, type InventoryTransactionPayload } from "./inventoryContracts";

export type InventoryItem = { id: string; name: string; quantityKind: InventoryQuantityKind; canonicalUnit: string; recordVersion: number; archived: boolean };
export type InventoryLot = { id: string; itemId: string; label: string; recordVersion: number; archived: boolean };
export type InventoryLocation = { id: string; name: string; propertyLocationId: string | null; recordVersion: number; archived: boolean };
export type InventoryLedgerEntry = InventoryTransactionPayload & { recordVersion: number };
export type InventorySnapshot = { items: InventoryItem[]; lots: InventoryLot[]; locations: InventoryLocation[]; transactions: InventoryLedgerEntry[]; reservations?: (InventoryReservation & { recordVersion: number })[] };

type Client = Pick<DataPlatformClient, "list" | "transact">;
const asObject = (value: unknown) => value && typeof value === "object" ? value as Record<string, unknown> : {};
const text = (value: unknown) => typeof value === "string" ? value : "";

export class InventoryRepository {
  constructor(private readonly client: Client = new DataPlatformClient()) {}

  async snapshot(farmContextId: string): Promise<InventorySnapshot> {
    const records = await this.records(farmContextId);
    return {
      items: records.filter(record => record.recordType === "inventory-item").map(record => { const payload = asObject(record.payload); return { id: record.id, name: text(payload.name), quantityKind: text(payload.quantityKind) as InventoryQuantityKind, canonicalUnit: text(payload.canonicalUnit), recordVersion: record.recordVersion, archived: record.status !== "active" }; }),
      lots: records.filter(record => record.recordType === "inventory-lot").map(record => { const payload = asObject(record.payload); return { id: record.id, itemId: text(payload.itemId), label: text(payload.label), recordVersion: record.recordVersion, archived: record.status !== "active" }; }),
      locations: records.filter(record => record.recordType === "inventory-location").map(record => { const payload = asObject(record.payload); return { id: record.id, name: text(payload.name), propertyLocationId: typeof payload.propertyLocationId === "string" ? payload.propertyLocationId : null, recordVersion: record.recordVersion, archived: record.status !== "active" }; }),
      reservations: records.filter(record => record.recordType === "inventory-reservation").map(record => ({ ...record.payload as InventoryReservation, id: record.id, recordVersion: record.recordVersion })),
      transactions: records.filter(record => record.recordType === "inventory-transaction").map(record => ({ ...record.payload as InventoryTransactionPayload, recordVersion: record.recordVersion })),
    };
  }
  async createItem(farmContextId: string, input: { id: string; name: string; quantityKind: InventoryQuantityKind }) { return this.write(farmContextId, [inventoryItemWrite(input)]); }
  async createLot(farmContextId: string, input: { id: string; itemId: string; label: string }) { return this.write(farmContextId, [inventoryLotWrite(input)]); }
  async createLocation(farmContextId: string, input: { id: string; name: string; propertyLocationId?: string | null }) { return this.write(farmContextId, [inventoryLocationWrite(input)]); }
  async record(farmContextId: string, input: InventoryTransactionPayload) { return this.write(farmContextId, [inventoryTransactionWrite(input)]); }
  async recordTogether(farmContextId: string, inputs: InventoryTransactionPayload[]) { return this.write(farmContextId, inputs.map(inventoryTransactionWrite)); }
  async reserve(farmContextId: string, input: InventoryReservation) { return this.write(farmContextId, [inventoryReservationWrite(input)]); }
  async release(farmContextId: string, input: InventoryReservation & { recordVersion: number }) { return this.write(farmContextId, [inventoryReservationWrite({ ...input, status: "released", resolvedAt: new Date().toISOString() }, input.recordVersion)]); }
  reservedQuantity(snapshot: InventorySnapshot, itemId: string) { return (snapshot.reservations ?? []).filter(reservation => reservation.itemId === itemId && reservation.status === "active").reduce((sum, reservation) => sum + reservation.quantity.normalized, 0); }
  itemBalance(snapshot: InventorySnapshot, itemId: string) { return derivedInventoryBalance(snapshot.transactions, itemId); }
  lotBalance(snapshot: InventorySnapshot, lotId: string) { return snapshot.transactions.filter(transaction => transaction.lotId === lotId).reduce((total, transaction) => total + (transaction.direction === "increase" ? transaction.quantity.normalized : -transaction.quantity.normalized), 0); }
  private async records(farmContextId: string) {
    const records: DataRecord[] = []; let afterId: string | undefined;
    do { const page = await this.client.list({ farmContextId, owner: "inventory", status: "active", afterId, limit: 500 }); records.push(...page.items); afterId = page.nextCursor ?? undefined; } while (afterId);
    return records;
  }
  private write(farmContextId: string, writes: DataWrite[]): Promise<DataTransactionResult> { return this.client.transact(crypto.randomUUID(), farmContextId, writes); }
}

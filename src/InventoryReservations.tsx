import { useState } from "react";
import { DataPlatformClient } from "./dataPlatform";
import { inventoryQuantity, inventoryRecordId, inventoryUnitsFor } from "./inventoryContracts";
import { InventoryRepository, type InventorySnapshot } from "./inventoryRepository";
import { listTasks } from "./taskRepository";

const repository = new InventoryRepository();
export function InventoryReservations({ snapshot, onSaved }: { snapshot: InventorySnapshot; onSaved: () => Promise<void> }) {
  const [itemId, setItemId] = useState(snapshot.items[0]?.id ?? ""), [busy, setBusy] = useState(false), [error, setError] = useState("");
  const item = snapshot.items.find(item => item.id === itemId) ?? snapshot.items[0];
  const tasks = listTasks({}).filter(task => !task.archived && !task.done && ["open", "needs_rework"].includes(task.status));
  async function reserve(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault(); if (busy || !item) return;
    const form = new FormData(event.currentTarget); setBusy(true); setError("");
    try {
      const context = await new DataPlatformClient().context();
      await repository.reserve(context.farmContextId, { id: inventoryRecordId("inventory-reservation", crypto.randomUUID()), itemId: item.id, taskId: String(form.get("taskId")), quantity: inventoryQuantity(Number(form.get("quantity")), String(form.get("unit")), item.quantityKind), locationId: String(form.get("locationId")) || null, lotId: String(form.get("lotId")) || null, status: "active", createdAt: new Date().toISOString() });
      await onSaved();
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Could not reserve supplies."); }
    finally { setBusy(false); }
  }
  async function release(id: string) {
    const reservation = snapshot.reservations?.find(item => item.id === id); if (!reservation || busy) return;
    setBusy(true); setError("");
    try { const context = await new DataPlatformClient().context(); await repository.release(context.farmContextId, reservation); await onSaved(); }
    catch (cause) { setError(cause instanceof Error ? cause.message : "Could not release supplies."); }
    finally { setBusy(false); }
  }
  return <details className="inventory-reservations"><summary>Supplies reserved for work</summary><p>Completion records the reserved amount as used. Cancelling or archiving the task releases it. Release or change a reservation before completing if the amount is different.</p>
    <form className="inventory-form" onSubmit={reserve}><label>Supply<select required value={item?.id ?? ""} onChange={event => setItemId(event.target.value)}>{snapshot.items.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label>
      <label>Task<select required name="taskId"><option value="">Choose unfinished work</option>{tasks.map(task => <option key={task.id} value={task.id}>{task.title} · {task.dueDate}</option>)}</select></label>
      <label>Quantity<input required name="quantity" type="number" min="0.000001" step="any" /></label><label>Unit<select name="unit" key={item?.id}>{inventoryUnitsFor(item?.quantityKind ?? "count").map(unit => <option key={unit}>{unit}</option>)}</select></label>
      <label>Location<select name="locationId"><option value="">Unassigned stock</option>{snapshot.locations.map(location => <option key={location.id} value={location.id}>{location.name}</option>)}</select></label>
      <label>Lot<select name="lotId" key={`lot:${item?.id}`}><option value="">No lot</option>{snapshot.lots.filter(lot => lot.itemId === item?.id).map(lot => <option key={lot.id} value={lot.id}>{lot.label}</option>)}</select></label>
      <button disabled={busy || !tasks.length || !item} type="submit">Reserve supplies</button></form>
    {error && <p role="alert">{error}</p>}<ul>{snapshot.reservations?.map(reservation => <li key={reservation.id}>{snapshot.items.find(item => item.id === reservation.itemId)?.name} · {reservation.quantity.value} {reservation.quantity.unit} · {listTasks({}).find(task => task.id === reservation.taskId)?.title ?? "Previous task"} · {reservation.status}{reservation.status === "active" && <button disabled={busy} onClick={() => void release(reservation.id)}>Release reservation</button>}</li>)}</ul>
  </details>;
}

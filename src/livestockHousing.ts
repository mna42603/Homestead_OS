import { assetRegistry } from "./assetConfig";
import { listAssets, loadAssets, updateAsset, type FarmAsset } from "./assetStorage";
import { getLocation, listLocations, type LandFeature } from "./landModel";
import { loadAnimalRecords, saveAnimalRecords, type AnimalIdentity } from "./livestockDomain";
import { loadLivestockGroups, saveLivestockGroups, type LivestockGroup } from "./livestockGroups";
import { LIVESTOCK_MOVEMENTS_KEY, livestockStorage } from "./livestockStorage";
import { synchronizeLivestockRecord } from "./moduleScheduleAdapters";
import type { Participant } from "./participants";

type Store = Pick<Storage, "getItem" | "setItem">;
export type LivestockSubjectType = "animal" | "group";
export type LivestockHousingSubject = AnimalIdentity | LivestockGroup;
export type LivestockPlaceSnapshot = { id: string; name: string; type: string } | null;
export type LivestockAssetSnapshot = { id: string; name: string; assetTypeId: string; currentLocationId: string | null };
export type LivestockMovement = {
  schemaVersion: 1;
  id: string;
  operationId: string;
  subjectType: LivestockSubjectType;
  subjectId: string;
  kind: "housing-change" | "pasture-rotation" | "run-rotation";
  fromLocation: LivestockPlaceSnapshot;
  toLocation: LivestockPlaceSnapshot;
  fromAssets: LivestockAssetSnapshot[];
  toAssets: LivestockAssetSnapshot[];
  occurredAt: string;
  recordedAt: string;
  recordedById: string | null;
  note: string;
};
type Result<T> = { ok: true; value: T; replayed: boolean } | { ok: false; code: string; message: string };

const read = <T>(storage: Pick<Storage, "getItem">, key: string): T[] => {
  try { const value = JSON.parse(storage.getItem(key) ?? "[]"); return Array.isArray(value) ? value as T[] : []; }
  catch { return []; }
};
const placeSnapshot = (location: LandFeature | null): LivestockPlaceSnapshot => location ? { id: location.id, name: location.name, type: location.type } : null;
const assetSnapshot = (asset: FarmAsset): LivestockAssetSnapshot => ({ id: asset.id, name: asset.name, assetTypeId: asset.assetTypeId, currentLocationId: asset.currentLocationId });
const manager = (actor: Participant | null) => !actor || actor.type === "owner" || actor.type === "adult";
const currentLocationId = (subject: LivestockHousingSubject) => subject.currentLocationId ?? null;
const housingAssetIds = (subject: LivestockHousingSubject) => [...new Set(subject.housingAssetIds ?? [])];

export function loadLivestockMovements(subjectId?: string, storage: Pick<Storage, "getItem"> = livestockStorage) {
  return read<LivestockMovement>(storage, LIVESTOCK_MOVEMENTS_KEY).filter((item) => !subjectId || item.subjectId === subjectId);
}

export function livestockHousingSubject(subjectType: LivestockSubjectType, subjectId: string, storage: Pick<Storage, "getItem"> = livestockStorage) {
  return subjectType === "animal"
    ? loadAnimalRecords(storage).find((item) => item.id === subjectId) ?? null
    : loadLivestockGroups(storage).find((item) => item.id === subjectId) ?? null;
}

export function visibleLivestockHousing(subject: LivestockHousingSubject, viewer: Participant | null, storage?: Store) {
  const sharedStore = storage ?? globalThis.localStorage;
  const locationId = currentLocationId(subject), assetIds = housingAssetIds(subject);
  const location = locationId ? listLocations({ includeArchived: true, viewer }, sharedStore).find((item) => item.id === locationId) ?? null : null;
  const assets = listAssets({ includeArchived: true, viewer }, sharedStore).filter((item) => assetIds.includes(item.id));
  return { location, assets };
}

export function moveLivestockHousing(input: {
  operationId: string;
  subjectType: LivestockSubjectType;
  subjectId: string;
  toLocationId: string;
  housingAssetIds: string[];
  kind: LivestockMovement["kind"];
  occurredAt: string;
  note: string;
  actor: Participant | null;
}, storage?: Store): Result<LivestockMovement> {
  const livestockStore = storage ?? livestockStorage, sharedStore = storage ?? globalThis.localStorage;
  const movements = loadLivestockMovements(undefined, livestockStore), replay = movements.find((item) => item.operationId === input.operationId);
  if (replay) return { ok: true, value: replay, replayed: true };
  if (!manager(input.actor)) return { ok: false, code: "unauthorized", message: "Only a household manager can change livestock housing." };
  const subject = livestockHousingSubject(input.subjectType, input.subjectId, livestockStore);
  if (!subject) return { ok: false, code: "subject-not-found", message: "Animal or group not found." };
  const destination = getLocation(input.toLocationId, sharedStore);
  if (!destination || destination.archivedAt || !destination.active) return { ok: false, code: "location-not-found", message: "Choose an active Farm Map location." };
  const requestedAssetIds = [...new Set(input.housingAssetIds.filter(Boolean))];
  const allAssets = loadAssets(sharedStore), selectedAssets = requestedAssetIds.map((id) => allAssets.find((item) => item.id === id)).filter((item): item is FarmAsset => Boolean(item));
  if (selectedAssets.length !== requestedAssetIds.length || selectedAssets.some((item) => item.archivedAt || item.lifecycleStatus === "retired")) return { ok: false, code: "asset-not-found", message: "Choose available shared housing assets." };
  const previousLocation = currentLocationId(subject) ? getLocation(currentLocationId(subject)!, sharedStore) : null;
  const previousAssets = housingAssetIds(subject).map((id) => allAssets.find((item) => item.id === id)).filter((item): item is FarmAsset => Boolean(item));
  const occurredAt = input.occurredAt || new Date().toISOString();
  const movement: LivestockMovement = {
    schemaVersion: 1, id: `livestock-movement:${input.operationId}`, operationId: input.operationId,
    subjectType: input.subjectType, subjectId: subject.id, kind: input.kind,
    fromLocation: placeSnapshot(previousLocation), toLocation: placeSnapshot(destination),
    fromAssets: previousAssets.map(assetSnapshot), toAssets: selectedAssets.map(assetSnapshot),
    occurredAt, recordedAt: new Date().toISOString(), recordedById: input.actor?.id ?? null, note: input.note.trim(),
  };
  const updated = { ...subject, currentLocationId: destination.id, housingAssetIds: requestedAssetIds, location: destination.name };
  if (input.subjectType === "animal") saveAnimalRecords(loadAnimalRecords(livestockStore).map((item) => item.id === subject.id ? updated as AnimalIdentity : item), livestockStore);
  else saveLivestockGroups(loadLivestockGroups(livestockStore).map((item) => item.id === subject.id ? updated as LivestockGroup : item), livestockStore);
  for (const asset of selectedAssets) if (assetRegistry.typeById.get(asset.assetTypeId)?.mobile && asset.currentLocationId !== destination.id) updateAsset(asset.id, { currentLocationId: destination.id }, `Livestock ${input.kind}: ${subject.id}`, sharedStore);
  livestockStore.setItem(LIVESTOCK_MOVEMENTS_KEY, JSON.stringify([...movements, movement]));
  synchronizeLivestockRecord(updated);
  return { ok: true, value: movement, replayed: false };
}

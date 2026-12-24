import { appRuntime } from "./demo/appMode";
import { DataPlatformClient, DATA_PLATFORM_SCHEMA_VERSION, type DataRecord } from "./dataPlatform";
import { productionDataPlatform } from "./dataPlatformRuntime";
import {
  providerMetadata,
  type ConsentActor,
  type ExternalProviderId,
  type ProviderConsentRecord,
} from "./application/externalAdapters";

export const CONSENT_STORAGE_KEY = "hearthland.external-consent.v1";
export const providerConsentId = (providerId: ExternalProviderId, farm: string) => `external-consent:${providerId}:${farm}`;

export type ProviderConsentState = {
  farmContextId: string;
  records: Partial<Record<ExternalProviderId, DataRecord>>;
  approved: Partial<Record<ExternalProviderId, boolean>>;
};

type ConsentClient = {
  context(): Promise<{ farmContextId: string }>;
  list(input: { farmContextId: string; owner?: "settings"; recordType?: string; status?: string; afterId?: string; limit?: number }): Promise<{ items: DataRecord[]; nextCursor: string | null }>;
  transact(operationId: string, farmContextId: string, writes: Array<{ id: string; owner: "settings"; recordType: string; schemaVersion: number; expectedVersion: number | null; status?: "active"; payload: unknown }>): Promise<{ records: DataRecord[] }>;
};

const defaultClient = (): ConsentClient => new DataPlatformClient();

let cache: ProviderConsentState | null = null;

export function resetProviderConsentCache() {
  cache = null;
}

export function cachedProviderConsentState() {
  return cache;
}

export function hasAuthoritativeProviderConsent(id: ExternalProviderId) {
  if (!cache) return false;
  return cache.approved[id] === true;
}

function payloadApproved(record: DataRecord | undefined, providerId: ExternalProviderId) {
  const payload = record?.payload as { approved?: boolean; disclosureVersion?: string; providerId?: string } | undefined;
  return record?.status === "active"
    && payload?.approved === true
    && payload.providerId === providerId
    && payload.disclosureVersion === providerMetadata(providerId).disclosureVersion;
}

function browserConsentRecords(storage: Pick<Storage, "getItem">): Record<string, ProviderConsentRecord> {
  try {
    const value = JSON.parse(storage.getItem(CONSENT_STORAGE_KEY) ?? "{}");
    if (!value || typeof value !== "object" || Array.isArray(value)) return {};
    return Object.fromEntries(Object.entries(value).filter((entry): entry is [string, ProviderConsentRecord] => {
      const providerId = entry[0] as ExternalProviderId;
      const record = entry[1] as ProviderConsentRecord;
      return typeof record === "object" && record !== null && record.disclosureVersion === providerMetadata(providerId)?.disclosureVersion;
    }));
  } catch {
    return {};
  }
}

async function listConsentRecords(client: ConsentClient, farmContextId: string) {
  const items: DataRecord[] = [];
  let afterId: string | undefined;
  do {
    const page = await client.list({ farmContextId, owner: "settings", recordType: "external-provider-consent", status: "active", afterId, limit: 500 });
    items.push(...page.items);
    afterId = page.nextCursor ?? undefined;
  } while (afterId);
  return items;
}

function stateFromRecords(farmContextId: string, items: DataRecord[]): ProviderConsentState {
  const records: ProviderConsentState["records"] = {};
  const approved: ProviderConsentState["approved"] = {};
  for (const item of items) {
    const providerId = (item.payload as { providerId?: ExternalProviderId } | undefined)?.providerId;
    if (!providerId || item.id !== providerConsentId(providerId, farmContextId)) continue;
    records[providerId] = item;
    approved[providerId] = payloadApproved(item, providerId);
  }
  return { farmContextId, records, approved };
}

function mirrorCacheToBrowser(storage: Pick<Storage, "getItem" | "setItem">, actor: ConsentActor) {
  if (!cache) return;
  const next: Record<string, ProviderConsentRecord> = {};
  for (const [providerId, approved] of Object.entries(cache.approved) as Array<[ExternalProviderId, boolean]>) {
    if (!approved) continue;
    const record = cache.records[providerId];
    const payload = record?.payload as { disclosureVersion?: string } | undefined;
    next[providerId] = {
      disclosureVersion: payload?.disclosureVersion ?? providerMetadata(providerId).disclosureVersion,
      actorId: actor.actorId,
      farmContextId: cache.farmContextId,
      consentedAt: record?.updatedAt ?? new Date().toISOString(),
    };
  }
  storage.setItem(CONSENT_STORAGE_KEY, JSON.stringify(next));
}

export function syncBrowserConsentsFromCache(
  storage: Pick<Storage, "getItem" | "setItem"> = localStorage,
  actor: ConsentActor = { actorId: "local-owner", farmContextId: cache?.farmContextId ?? "local" },
) {
  mirrorCacheToBrowser(storage, actor);
}

export async function loadProviderConsents(client: ConsentClient = defaultClient()): Promise<ProviderConsentState> {
  const { farmContextId } = await client.context();
  const state = stateFromRecords(farmContextId, await listConsentRecords(client, farmContextId));
  cache = state;
  return state;
}

export async function saveProviderConsent(
  providerId: ExternalProviderId,
  approved: boolean,
  current: ProviderConsentState | null = cache,
  client: ConsentClient = defaultClient(),
): Promise<ProviderConsentState> {
  const farmContextId = current?.farmContextId ?? (await client.context()).farmContextId;
  const prior = current?.records[providerId] ?? null;
  const result = await client.transact(crypto.randomUUID(), farmContextId, [{
    id: providerConsentId(providerId, farmContextId),
    owner: "settings",
    recordType: "external-provider-consent",
    schemaVersion: DATA_PLATFORM_SCHEMA_VERSION,
    expectedVersion: prior?.recordVersion ?? 0,
    status: "active",
    payload: { providerId, disclosureVersion: providerMetadata(providerId).disclosureVersion, approved },
  }]);
  const records = { ...(current?.records ?? {}), [providerId]: result.records[0] };
  const approvedMap = { ...(current?.approved ?? {}), [providerId]: approved };
  cache = { farmContextId, records, approved: approvedMap };
  return cache;
}

export async function migrateBrowserConsentsIfNeeded(
  storage: Pick<Storage, "getItem" | "setItem"> = localStorage,
  client: ConsentClient = defaultClient(),
  actor: ConsentActor = { actorId: "local-owner", farmContextId: "local" },
) {
  if (appRuntime.isDemo || productionDataPlatform.state !== "authoritative") return cache;
  const loaded = await loadProviderConsents(client);
  const browser = browserConsentRecords(storage);
  for (const providerId of Object.keys(browser) as ExternalProviderId[]) {
    if (!providerMetadata(providerId)) continue;
    if (loaded.records[providerId]) continue;
    await saveProviderConsent(providerId, true, cache, client);
  }
  const synced = await loadProviderConsents(client);
  mirrorCacheToBrowser(storage, { ...actor, farmContextId: synced.farmContextId });
  return synced;
}

export function usesAuthoritativeProviderConsents() {
  return !appRuntime.isDemo && productionDataPlatform.state === "authoritative" && cache !== null;
}

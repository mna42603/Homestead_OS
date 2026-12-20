import { DataPlatformClient, type DataRecord } from "./dataPlatform";

export const censusDisclosureVersion = "map-climate.v1";
export const censusConsentId = (farm: string) => `external-consent:census_geocoder:${farm}`;
export type CensusConsent = { farmContextId: string; record: DataRecord | null; approved: boolean };

export async function loadCensusConsent(client = new DataPlatformClient()): Promise<CensusConsent> {
  const { farmContextId } = await client.context();
  const consentId = censusConsentId(farmContextId);
  let record: DataRecord | null = null;
  let afterId: string | undefined;
  do {
    const page = await client.list({ farmContextId, owner: "settings", recordType: "external-provider-consent", status: "active", afterId, limit: 500 });
    record = page.items.find((item) => item.id === consentId) ?? null;
    afterId = page.nextCursor ?? undefined;
  } while (!record && afterId);
  const payload = record?.payload as { approved?: boolean; disclosureVersion?: string } | undefined;
  return { farmContextId, record, approved: record?.status === "active" && payload?.approved === true && payload.disclosureVersion === censusDisclosureVersion };
}

export async function saveCensusConsent(current: CensusConsent, approved: boolean, client = new DataPlatformClient()): Promise<CensusConsent> {
  const result = await client.transact(crypto.randomUUID(), current.farmContextId, [{
    id: censusConsentId(current.farmContextId), owner: "settings", recordType: "external-provider-consent", schemaVersion: 5,
    expectedVersion: current.record?.recordVersion ?? 0, status: "active",
    payload: { providerId: "census_geocoder", disclosureVersion: censusDisclosureVersion, approved },
  }]);
  return { ...current, record: result.records[0], approved };
}

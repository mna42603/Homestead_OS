import { DataPlatformClient, type DataRecord } from "./dataPlatform";
import { loadProviderConsents, providerConsentId, saveProviderConsent, type ProviderConsentState } from "./providerConsent";

export const censusDisclosureVersion = "map-climate.v1";
export const censusConsentId = (farm: string) => providerConsentId("census_geocoder", farm);
export type CensusConsent = { farmContextId: string; record: DataRecord | null; approved: boolean };

function asCensus(state: ProviderConsentState): CensusConsent {
  return { farmContextId: state.farmContextId, record: state.records.census_geocoder ?? null, approved: state.approved.census_geocoder === true };
}

export async function loadCensusConsent(client = new DataPlatformClient()): Promise<CensusConsent> {
  return asCensus(await loadProviderConsents(client as never));
}

export async function saveCensusConsent(current: CensusConsent, approved: boolean, client = new DataPlatformClient()): Promise<CensusConsent> {
  const state: ProviderConsentState = {
    farmContextId: current.farmContextId,
    records: current.record ? { census_geocoder: current.record } : {},
    approved: { census_geocoder: current.approved },
  };
  return asCensus(await saveProviderConsent("census_geocoder", approved, state, client as never));
}

// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { censusConsentId, loadCensusConsent, saveCensusConsent } from "./censusConsent";
import { LocalApiError } from "./localApi";
import { invokeExternalAdapter, recordProviderConsent } from "./application/externalAdapters";

afterEach(() => { vi.restoreAllMocks(); localStorage.clear(); sessionStorage.clear(); });

describe("Census consent and transport", () => {
  it("treats missing saved consent as unapproved and preserves optimistic versions", async () => {
    const client = { context: vi.fn().mockResolvedValue({ farmContextId: "farm:test" }), list: vi.fn().mockResolvedValue({ items: [], nextCursor: null, limit: 500 }), get: vi.fn(), transact: vi.fn().mockResolvedValue({ records: [{ recordVersion: 2 }] }) };
    const missing = await loadCensusConsent(client as never);
    expect(missing.approved).toBe(false);
    expect(client.list).toHaveBeenCalledWith({ farmContextId: "farm:test", owner: "settings", recordType: "external-provider-consent", status: "active", afterId: undefined, limit: 500 });
    expect(client.get).not.toHaveBeenCalled();
    await saveCensusConsent({ ...missing, record: { recordVersion: 1 } as never }, false, client as never);
    expect(client.transact).toHaveBeenCalledWith(expect.any(String), "farm:test", [expect.objectContaining({ id: censusConsentId("farm:test"), expectedVersion: 1, payload: { providerId: "census_geocoder", disclosureVersion: "map-climate.v1", approved: false } })]);
  });
  it("reads an approved consent record from the settings list without a missing-record lookup", async () => {
    const record = { id: censusConsentId("farm:test"), status: "active", recordVersion: 3, payload: { providerId: "census_geocoder", disclosureVersion: "map-climate.v1", approved: true } };
    const client = { context: vi.fn().mockResolvedValue({ farmContextId: "farm:test" }), list: vi.fn().mockResolvedValue({ items: [record], nextCursor: null, limit: 500 }), get: vi.fn() };
    await expect(loadCensusConsent(client as never)).resolves.toMatchObject({ approved: true, record });
    expect(client.get).not.toHaveBeenCalled();
  });
  it("does not mistake a service failure for permission to overwrite consent", async () => {
    const client = { context: vi.fn().mockResolvedValue({ farmContextId:"farm:test" }), list: vi.fn().mockRejectedValue(new LocalApiError("offline",503)) };
    await expect(loadCensusConsent(client as never)).rejects.toThrow("offline");
  });
  it("sends the address only in an authenticated local POST after client consent", async () => {
    const fetcher = vi.spyOn(globalThis,"fetch").mockResolvedValueOnce(new Response(JSON.stringify({farmContextId:"farm:test"})))
      .mockResolvedValueOnce(new Response(JSON.stringify({result:{addressMatches:[]}})));
    const url = "https://geocoding.geo.census.gov/geocoder/locations/onelineaddress?address=123%20Example%20Road%2C%20Test%20Town";
    await expect(invokeExternalAdapter({providerId:"census_geocoder",url})).rejects.toThrow("consent");
    expect(fetcher).not.toHaveBeenCalled();
    recordProviderConsent("census_geocoder");
    sessionStorage.setItem("hearthland.auth.token.v1","synthetic-test-token");
    await invokeExternalAdapter({providerId:"census_geocoder",url});
    expect(fetcher.mock.calls.map(call=>String(call[0]))).toEqual(["/api/data/context","/api/location/census"]);
    expect(fetcher.mock.calls[1][1]).toMatchObject({method:"POST",headers:{Authorization:"Bearer synthetic-test-token"}});
    expect(JSON.parse(String(fetcher.mock.calls[1][1]?.body))).toEqual({address:"123 Example Road, Test Town",farmContextId:"farm:test"});
  });
  it("cannot call the local proxy from a demo runtime", async () => {
    recordProviderConsent("census_geocoder");
    const fetcher=vi.spyOn(globalThis,"fetch");
    await expect(invokeExternalAdapter({providerId:"census_geocoder",url:"https://geocoding.geo.census.gov/geocoder/locations/onelineaddress?address=Example",runtime:"browser-demo"})).rejects.toThrow("runtime");
    expect(fetcher).not.toHaveBeenCalled();
  });
});

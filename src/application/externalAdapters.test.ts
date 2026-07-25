import { describe, expect, it, vi } from "vitest";
import { externalProviderState, hasProviderConsent, invokeExternalAdapter, providerMetadata, recordProviderConsent } from "./externalAdapters";
const memory=()=>{const values=new Map<string,string>();return{getItem:(key:string)=>values.get(key)??null,setItem:(key:string,value:string)=>values.set(key,value)}};
describe("external adapter registry",()=>{
 it("requires consent",async()=>{const store=memory();expect(hasProviderConsent("open_meteo",store)).toBe(false);recordProviderConsent("open_meteo",store);expect(hasProviderConsent("open_meteo",store)).toBe(true)});
 it("rejects unknown destinations",async()=>{const store=memory();recordProviderConsent("nws",store);const fetcher=vi.spyOn(globalThis,"fetch");await expect(invokeExternalAdapter({providerId:"nws",url:"https://example.invalid/weather",storage:store})).rejects.toThrow(/rejected/);expect(fetcher).not.toHaveBeenCalled();fetcher.mockRestore()});
 it("declares offline behavior",()=>expect(providerMetadata("open_meteo")).toMatchObject({offlineBehavior:"cached-read-only",credentialRequired:false}));
 it("exposes safe consent state without credentials",()=>{const store=memory();expect(externalProviderState("visual_crossing",store)).toMatchObject({status:"disabled",credentialRequired:true,consented:false});recordProviderConsent("visual_crossing",store);expect(externalProviderState("visual_crossing",store).status).toBe("ready")});
 it("declares hardiness, Census, and imagery destinations",()=>{expect(providerMetadata("usda_hardiness").allowedOrigins).toContain("https://services1.arcgis.com");expect(providerMetadata("census_geocoder").dataClasses).toContain("full address");expect(providerMetadata("usgs_imagery").offlineBehavior).toBe("cached-read-only")});
});
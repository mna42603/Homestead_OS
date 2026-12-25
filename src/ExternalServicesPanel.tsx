import { useEffect, useState } from "react";
import { Check, ShieldCheck, WifiOff } from "lucide-react";
import { activeFarmContextId } from "./contextModel";
import { loadSessionAccount } from "./userAccounts";
import { canManageSettings } from "./settingsAuthorization";
import { appRuntime } from "./demo/appMode";
import { productionDataPlatform } from "./dataPlatformRuntime";
import "./externalServices.css";
import { loadCensusConsent, saveCensusConsent, type CensusConsent } from "./censusConsent";
import { saveProviderConsent, syncBrowserConsentsFromCache } from "./providerConsent";
import { externalPrivacySummary, listExternalProviderSummaries, providerConsentHistory, providerDisclosure, providerMetadata, recordProviderConsent, revokeProviderConsent, type ExternalProviderId } from "./application/externalAdapters";

const pendingCapabilities = [
  ["Connected remote access profile", "Pending host/network configuration; no external service is contacted or consented here."],
  ["Update checks", "Unavailable until a signed release channel is configured; no check is performed."],
  ["Included backup destinations", "Local and mounted folders are available; a remote provider is not configured or selected here."],
] as const;

const providerNames: Record<ExternalProviderId, string> = {
  open_meteo: "Open-Meteo", open_meteo_noaa: "Open-Meteo · NOAA", open_meteo_ecmwf: "Open-Meteo · ECMWF",
  nws: "National Weather Service", visual_crossing: "Visual Crossing", home_assistant: "Home Assistant",
  mqtt: "MQTT", personal_station: "Personal weather station", usda_hardiness: "USDA hardiness zones",
  census_geocoder: "U.S. Census geocoder", usgs_imagery: "USGS imagery",
};

function actor() {
  try { return { actorId: loadSessionAccount()?.id ?? "local-owner", farmContextId: activeFarmContextId() }; }
  catch { return { actorId: "local-owner", farmContextId: "local" }; }
}

function persistToServer() {
  return !appRuntime.isDemo && Boolean(loadSessionAccount()) && productionDataPlatform.state === "authoritative";
}

export function ExternalServicesPanel({ providerIds, compact = false, onConsentChange }: { providerIds?: readonly ExternalProviderId[]; compact?: boolean; onConsentChange?: () => void } = {}) {
  const [revision, setRevision] = useState(0);
  const [acknowledged, setAcknowledged] = useState<Record<string, boolean>>({});
  const account = loadSessionAccount(), permitted = canManageSettings(account);
  const [census, setCensus] = useState<CensusConsent | null>(null);
  const [consentError, setConsentError] = useState("");
  const [savingConsent, setSavingConsent] = useState(false);
  useEffect(() => {
    if (!account || (providerIds && !providerIds.includes("census_geocoder") && !persistToServer())) return;
    let active = true;
    loadCensusConsent().then(value => { if (active) setCensus(value); }).catch(() => { if (active) setConsentError("Census approval could not be read from the local service. Sign in and reopen this tab to retry."); });
    return () => { active = false; };
  }, [account?.id, providerIds?.includes("census_geocoder"), revision]);
  useEffect(() => { const refresh = () => setRevision(value => value + 1); window.addEventListener("hearthland-provider-consent-change", refresh); return () => window.removeEventListener("hearthland-provider-consent-change", refresh); }, []);
  async function changeConsent(id: ExternalProviderId, approved: boolean) {
    setConsentError("");
    if (persistToServer()) {
      setSavingConsent(true);
      try {
        await saveProviderConsent(id, approved);
        syncBrowserConsentsFromCache(localStorage, actor());
        if (id === "census_geocoder") setCensus(await loadCensusConsent());
      } catch {
        setConsentError("Provider approval was not changed. Reopen this tab to refresh its saved state, then try again.");
        setSavingConsent(false);
        return;
      }
      setSavingConsent(false);
    } else if (id === "census_geocoder") {
      if (!census) { setConsentError("Sign in under Users & access, then reopen External services to review Census approval."); return; }
      setSavingConsent(true);
      try { setCensus(await saveCensusConsent(census, approved)); }
      catch { setConsentError("Census approval was not changed. Reopen this tab to refresh its saved state, then try again."); return; }
      finally { setSavingConsent(false); }
    }
    if (approved) recordProviderConsent(id, localStorage, actor());
    else revokeProviderConsent(id, localStorage, actor());
    if (persistToServer()) syncBrowserConsentsFromCache(localStorage, actor());
    setAcknowledged(current => ({ ...current, [id]: false }));
    window.dispatchEvent(new Event("hearthland-provider-consent-change"));
    onConsentChange?.();
  }
  const summaries = listExternalProviderSummaries().filter(summary => !providerIds || providerIds.includes(summary.id));
  const history = providerConsentHistory().slice(-12).reverse();
  const downloadPrivacySummary = () => { const blob=new Blob([JSON.stringify(externalPrivacySummary(),null,2)],{type:"application/json"}), url=URL.createObjectURL(blob), link=document.createElement("a"); link.href=url; link.download="homestead-os-external-services-privacy.json"; link.click(); URL.revokeObjectURL(url); };
  void revision;
  return <div className="weather-settings-page external-services-page">
    {!compact && <section className="page-title"><div><span className="eyebrow">Settings</span><h1>External services & consent</h1><p>Optional online features are off until you approve each provider. Approval is specific to the provider and disclosure version, and it is saved with this homestead.</p></div></section>}
    {consentError && <p className="settings-errors" role="alert">{consentError}</p>}
    {!permitted && <p className="settings-errors" role="alert">Your account can view external-service status but cannot approve or revoke providers.</p>}<section className="settings-card"><div className="settings-card-head"><span><ShieldCheck /></span><div><h2>Optional providers</h2><p>Review the data, destination behavior, account terms, and offline result before enabling a provider.</p></div></div><div className="settings-body">
      <div className="external-provider-list">{summaries.map(summary => {
        const id = summary.id as ExternalProviderId, metadata = providerMetadata(id), disclosure = providerDisclosure(id);
        const consented = summary.consented && (id !== "census_geocoder" || census?.approved === true || (!account && !persistToServer()));
        const canChange = permitted && !savingConsent && (id !== "census_geocoder" || Boolean(census) || persistToServer() || !account) && (!account || account.role === "owner" || account.role === "parent" || !persistToServer());
        return <article className="external-provider" key={id}><div><b>{providerNames[id]} · {disclosure.capability}</b><small>Request: {disclosure.requestType}. Data: {metadata.dataClasses.join(", ")}. Location: {disclosure.locationPrecision}.</small><small>{disclosure.networkMetadata} {disclosure.accountOrCost} Offline: {metadata.offlineBehavior.replace("-", " ")}.</small><small>{disclosure.localStorage} {disclosure.retentionReference}</small><small>{id === "census_geocoder" && !account && <><a href="#setup/users">Sign in under Users &amp; access</a> to approve and use the local address lookup. </>}Disclosure {metadata.disclosureVersion} · {consented ? "approved" : "disabled"} · {summary.health.status}{summary.health.stale ? " (stale)" : ""}.</small></div>{consented ? <button type="button" disabled={!canChange} onClick={() => void changeConsent(id, false)}>Revoke</button> : <div className="consent-action"><label><input type="checkbox" aria-label={`Approve disclosure for ${providerNames[id]}`} disabled={!canChange} checked={acknowledged[id] ?? false} onChange={event => setAcknowledged(current => ({ ...current, [id]: event.target.checked }))} /> I approve this disclosure</label><button type="button" disabled={!canChange || !acknowledged[id]} onClick={() => void changeConsent(id, true)}><Check /> Approve</button></div>}</article>;
      })}</div>
    </div></section>
    {!compact && <><section className="settings-card"><div className="settings-card-head"><span><WifiOff /></span><div><h2>Not configured or pending</h2><p>These V1 capabilities are shown truthfully and cannot be enabled or collect consent from this page.</p></div></div><div className="settings-body"><div className="external-provider-list">{pendingCapabilities.map(([name, detail]) => <article className="external-provider" key={name}><div><b>{name}</b><small>{detail}</small></div><span>Unavailable</span></article>)}</div></div></section>
    <section className="settings-card"><div className="settings-card-head"><span><ShieldCheck /></span><div><h2>Consent history</h2><p>History records the actor, farm context, time, disclosure version, and grant or revocation. It never includes credentials.</p></div></div><div className="settings-body"><button type="button" onClick={downloadPrivacySummary}>Download privacy summary</button><div className="external-provider-list">{history.length ? history.map(item => <article className="external-provider" key={`${item.providerId}:${item.changedAt}:${item.action}`}><div><b>{providerNames[item.providerId] ?? item.providerId} · {item.action}</b><small>{item.changedAt} · actor {item.actorId} · context {item.farmContextId} · disclosure {item.disclosureVersion}</small></div></article>) : <p>No optional provider has been approved.</p>}</div></div></section>
  </> }
  </div>;
}

import { useState } from "react";
import { Check, ShieldCheck, WifiOff } from "lucide-react";
import { activeFarmContextId } from "./contextModel";
import { loadSessionAccount } from "./userAccounts";
import { canManageSettings } from "./settingsAuthorization";
import { externalPrivacySummary, listExternalProviderSummaries, providerConsentHistory, providerDisclosure, providerMetadata, recordProviderConsent, revokeProviderConsent, type ExternalProviderId } from "./application/externalAdapters";

const pendingCapabilities = [
  ["Connected remote access profile", "Pending host/network configuration; no external service is contacted or consented here."],
  ["Update checks", "Unavailable until a signed release channel is configured; no check is performed."],
  ["Included backup destinations", "Local and mounted folders are available; a remote provider is not configured or selected here."],
] as const;

function actor() {
  try { return { actorId: loadSessionAccount()?.id ?? "local-owner", farmContextId: activeFarmContextId() }; }
  catch { return { actorId: "local-owner", farmContextId: "local" }; }
}

export function ExternalServicesPanel() {
  const [revision, setRevision] = useState(0);
  const [acknowledged, setAcknowledged] = useState<Record<string, boolean>>({});
  const account = loadSessionAccount(), permitted = canManageSettings(account);
  const summaries = listExternalProviderSummaries();
  const history = providerConsentHistory().slice(-12).reverse();
  const refresh = () => setRevision(value => value + 1);
  const downloadPrivacySummary = () => { const blob=new Blob([JSON.stringify(externalPrivacySummary(),null,2)],{type:"application/json"}), url=URL.createObjectURL(blob), link=document.createElement("a"); link.href=url; link.download="homestead-os-external-services-privacy.json"; link.click(); URL.revokeObjectURL(url); };
  void revision;
  return <div className="weather-settings-page external-services-page">
    <section className="page-title"><div><span className="eyebrow">Settings</span><h1>External services & consent</h1><p>Optional online features are off until you approve each provider. Approval is specific to the provider and disclosure version.</p></div></section>
    {!permitted && <p className="settings-errors" role="alert">Your account can view external-service status but cannot approve or revoke providers.</p>}<section className="settings-card"><div className="settings-card-head"><span><ShieldCheck /></span><div><h2>Optional providers</h2><p>Review the data, destination behavior, account terms, and offline result before enabling a provider.</p></div></div><div className="settings-body">
      <div className="external-provider-list">{summaries.map(summary => {
        const id = summary.id as ExternalProviderId, metadata = providerMetadata(id), disclosure = providerDisclosure(id);
        return <article className="external-provider" key={id}><div><b>{metadata.id.replaceAll("_", " ")} · {disclosure.capability}</b><small>Request: {disclosure.requestType}. Data: {metadata.dataClasses.join(", ")}. Location: {disclosure.locationPrecision}.</small><small>{disclosure.networkMetadata} {disclosure.accountOrCost} Offline: {metadata.offlineBehavior.replace("-", " ")}.</small><small>{disclosure.localStorage} {disclosure.retentionReference}</small><small>Disclosure {metadata.disclosureVersion} · {summary.consented ? "approved" : "disabled"} · {summary.health.status}{summary.health.stale ? " (stale)" : ""}.</small></div>{summary.consented ? <button type="button" disabled={!permitted} onClick={() => { revokeProviderConsent(id, localStorage, actor()); refresh(); }}>Revoke</button> : <div className="consent-action"><label><input type="checkbox" checked={acknowledged[id] ?? false} onChange={event => setAcknowledged(current => ({ ...current, [id]: event.target.checked }))} /> I approve this disclosure</label><button type="button" disabled={!permitted || !acknowledged[id]} onClick={() => { recordProviderConsent(id, localStorage, actor()); refresh(); }}><Check /> Approve</button></div>}</article>;
      })}</div>
    </div></section>
    <section className="settings-card"><div className="settings-card-head"><span><WifiOff /></span><div><h2>Not configured or pending</h2><p>These V1 capabilities are shown truthfully and cannot be enabled or collect consent from this page.</p></div></div><div className="settings-body"><div className="external-provider-list">{pendingCapabilities.map(([name, detail]) => <article className="external-provider" key={name}><div><b>{name}</b><small>{detail}</small></div><span>Unavailable</span></article>)}</div></div></section>
    <section className="settings-card"><div className="settings-card-head"><span><ShieldCheck /></span><div><h2>Consent history</h2><p>History records the actor, farm context, time, disclosure version, and grant or revocation. It never includes credentials.</p></div></div><div className="settings-body"><button type="button" onClick={downloadPrivacySummary}>Download privacy summary</button><div className="external-provider-list">{history.length ? history.map(item => <article className="external-provider" key={`${item.providerId}:${item.changedAt}:${item.action}`}><div><b>{item.providerId.replaceAll("_", " ")} · {item.action}</b><small>{item.changedAt} · actor {item.actorId} · context {item.farmContextId} · disclosure {item.disclosureVersion}</small></div></article>) : <p>No optional provider has been approved.</p>}</div></div></section>
  </div>;
}

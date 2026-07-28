import { useEffect, useState } from "react";
import { ShieldCheck, Smartphone, WifiOff } from "lucide-react";
import { connectedAccessGuidance, connectedAccessState, detectConnectedBrowser } from "./connectedAccess";

export function ConnectedAccessPanel() {
  const [online, setOnline] = useState(() => navigator.onLine);
  useEffect(() => { const refresh = () => setOnline(navigator.onLine); window.addEventListener("online", refresh); window.addEventListener("offline", refresh); return () => { window.removeEventListener("online", refresh); window.removeEventListener("offline", refresh); }; }, []);
  const browser = detectConnectedBrowser(navigator.userAgent);
  const state = connectedAccessState(online, browser);
  const Icon = state === "connected" ? ShieldCheck : state === "unavailable" ? WifiOff : Smartphone;
  return <section className={`network-option ${state === "connected" ? "recommended" : "warning"}`} data-feedback-id="connected-access.status"><Icon /><div><b>{state === "connected" ? "Connected browser access" : state === "unavailable" ? "Connection unavailable" : "Unsupported browser"}</b><span>V1 supports iOS/iPadOS Safari 17.4+ and Android Chrome 120+ at 320 px, 390 px, and tablet widths.</span><p>{connectedAccessGuidance[state]}</p><p>Private LAN/mesh or owner-configured HTTPS proxy access only. Homestead OS keeps its API loopback-only; public port forwarding and unauthenticated access are unsupported.</p></div></section>;
}
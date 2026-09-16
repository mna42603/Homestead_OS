
import { Database, DatabaseBackup, MapPinned, Network, Settings, UsersRound, CloudSun } from "lucide-react";
import { BackupSettings } from "./BackupSettings";
import { LandMapPage } from "./LandMapPage";
import { OnboardingPage } from "./OnboardingPage";
import { UserAccountsPage } from "./UserAccountsPage";
import { WeatherSettings } from "./WeatherSettings";
import { ExternalServicesPanel } from "./ExternalServicesPanel";
import { UpdateCenter } from "./UpdateCenter";
import { ConnectedAccessPanel } from "./ConnectedAccessPanel";
import "./setupPage.css";
import "./setupLayout.css";
import { canAccess, loadSessionAccount } from "./userAccounts";
import { appRuntime } from "./demo/appMode";
import { DemoUnavailable } from "./demo/DemoExperience";

export type SetupTab = "profile" | "land" | "weather" | "external" | "users" | "backup" | "network" | "updates";

const tabs: Array<{ id: SetupTab; label: string; icon: typeof Settings }> = [
  { id: "profile", label: "Homestead profile", icon: Settings },
  { id: "land", label: "Land management", icon: MapPinned },
  { id: "weather", label: "Weather", icon: CloudSun },
  { id: "external", label: "External services", icon: Network },
  { id: "users", label: "Users & access", icon: UsersRound },
  { id: "backup", label: "Backups", icon: DatabaseBackup },
  { id: "network", label: "Network & data", icon: Network },
  { id: "updates", label: "Updates & support", icon: Database },
];

function NetworkSetup() {
  return <div className="network-setup"><section className="page-title"><div><span className="eyebrow">Network & data</span><h1>Connect without giving up control</h1><p>This computer remains the Homestead OS host. Other devices connect as authenticated clients.</p></div></section><div className="network-option recommended"><Network/><div><b>Private mesh VPN</b><span>Recommended for phones away from home</span><p>Use Tailscale, ZeroTier, NetBird, or another peer-to-peer VPN. Tailscale Serve can provide a private HTTPS address while the API remains bound to this computer.</p></div></div><div className="network-option"><Database/><div><b>Single local database</b><span>Source of truth for every device</span><p>Accounts, sessions, permissions, tasks, and calendar records are stored on this host—not copied independently to each phone.</p></div></div><div className="network-option warning"><Settings/><div><b>Do not use public port forwarding</b><span>Keep Homestead OS private</span><p>Do not expose the development ports directly to the public internet. Use an authenticated private network or a properly secured HTTPS reverse proxy.</p></div></div><section className="tailscale-guide"><h2>Tailscale example</h2><ol><li>Install Tailscale on this computer and each approved phone or tablet.</li><li>Sign the devices into the same tailnet and restrict access with tailnet policy.</li><li>With the web app running locally, publish it using Tailscale Serve.</li><li>Open the private <code>.ts.net</code> address on the mobile device and sign in with its Homestead OS account.</li></ol><p>Remote access still depends on this computer, Homestead OS, and Tailscale being online.</p></section><ConnectedAccessPanel /></div>;
}

export function SetupPage({ tab, onReplayWalkthrough }: { tab: SetupTab; onReplayWalkthrough?: () => void }) {
  const account = loadSessionAccount();
  const visibleTabs = !account || canAccess(account, "setup") ? tabs : tabs.filter(item => item.id === "users");
  const explanations: Record<Exclude<SetupTab, "profile">, [string, string]> = {
    land: ["Land mapping is unavailable in preview", "The demo does not contact map, imagery, geocoding, or property-data providers."],
    weather: ["Live weather is unavailable in preview", "The demo does not contact weather, geocoding, or hardiness-zone providers."],
    external: ["External services are unavailable in preview", "The demo cannot grant provider consent or contact external services."],
    users: ["Accounts are supplied by tester access", "Phase 1 uses a LOCAL tester marker. Authentication and tester access are owned by #110."],
    backup: ["Backups are unavailable in preview", "The demo never reads production data or writes to local, removable, NAS, or cloud-sync folders."],
    network: ["Network connections are unavailable in preview", "The demo never connects to production APIs, sync, backups, remote access, or external services."],
    updates: ["Updates are unavailable in preview", "The demo does not check production releases, licenses, commerce, or update channels."],
  };
  const content = appRuntime.isDemo && tab !== "profile" && tab !== "updates"
    ? <DemoUnavailable title={explanations[tab][0]}>{explanations[tab][1]}</DemoUnavailable>
    : tab==="land"?<LandMapPage/>:tab==="weather"?<WeatherSettings/>:tab==="external"?<ExternalServicesPanel/>:tab==="users"?<UserAccountsPage/>:tab==="backup"?<BackupSettings/>:tab==="network"?<NetworkSetup/>:tab==="updates"?<UpdateCenter onReplayWalkthrough={onReplayWalkthrough}/>:<OnboardingPage/>;
  return <div className="setup-workspace" data-feedback-id="page.setup.root"><nav className="setup-tabs" aria-label="Homestead setup sections" data-feedback-id="setup.tabs">{visibleTabs.map((item)=>{const Icon=item.icon;return <a className={tab===item.id?"active":""} aria-label={item.label} aria-current={tab===item.id ? "page" : undefined} href={"#setup/"+item.id} key={item.id}><Icon/><span>{item.label}</span></a>})}</nav><div className="setup-tab-content">{content}</div></div>;
}

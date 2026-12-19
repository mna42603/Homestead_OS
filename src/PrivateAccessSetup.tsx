import { CustomerConnectionGuide } from "./CustomerConnectionGuide";
import { GatewayPlanPanel } from "./GatewayPlanPanel";
import { useEffect, useState } from 'react';
import { localApiRequest } from './localApi';
import { productionDataPlatform } from './dataPlatformRuntime';
import { SetupSaveStatus, useSetupAutosave } from './useSetupAutosave';
import { changeConnection, loadDeviceSetup, saveDeviceSetup, type ConnectionMode } from './deviceOnboarding';
import { DeviceOnboardingPanel } from './DeviceOnboardingPanel';
import { localHostPort, tailscaleServeCommand } from './privateAccess';
import './privateAccess.css';

type Access = ConnectionMode;
const Link = ({ href, children }: { href: string; children: React.ReactNode }) => <a href={href} target="_blank" rel="noopener noreferrer">{children}</a>;

export function PrivateAccessSetup() {
  const [setup, setSetup] = useState(loadDeviceSetup);
  const access = setup.mode;
  const setAccess = (mode: Access) => setSetup(current => changeConnection(current, { mode }));
  const autosave = useSetupAutosave(setup, async value => { await productionDataPlatform.runAtomic(() => saveDeviceSetup(value)); });
  const [discovery, setDiscovery] = useState('Checking the installed host…');
  const [checking, setChecking] = useState(false);
  async function recheck() {
    setChecking(true);
    try {
      const result = await localApiRequest<{ provider: string; state: string }>('/api/setup/network');
      const states: Record<string, string> = { connected: 'Tailscale is connected on the host.', stopped: 'Tailscale is installed but stopped.', 'signed-out': 'Tailscale needs sign-in on the host.', 'approval-needed': 'Tailscale needs device approval.', starting: 'Tailscale is starting. Recheck shortly.', 'not-found': 'Tailscale was not found in its standard Windows installation.', unsupported: 'Automatic detection is not available on this host platform.', 'permission-denied': 'The host could not read Tailscale status.', 'timed-out': 'The Tailscale status check timed out.' };
      setDiscovery(states[result.state] || 'VPN status could not be determined. Choose your connection below.');
    } catch { setDiscovery('Automatic detection is unavailable from this service. Choose your connection below, or update the installed host.'); }
    finally { setChecking(false); }
  }
  useEffect(() => { void recheck(); }, []);
  const [port, setPort] = useState(() => localHostPort(window.location.href));
  const command = tailscaleServeCommand(port);
  return <div className="network-setup private-access">
    <section className="page-title"><div><span className="eyebrow">Network & data</span><h1>Connect without giving up control</h1><p>Use your homestead on this computer, around the property, and away from home.</p></div></section>
    <SetupSaveStatus autosave={autosave}/><section className="tailscale-guide"><h2>1. Choose your connection</h2><p role="status">{discovery}</p><button type="button" data-process-action="secondary" disabled={checking} onClick={() => void recheck()}>Recheck host VPN</button><p>Detection currently checks Tailscale on Windows. Other VPNs may be installed. A connected host does not yet confirm that your phone can reach the app.</p>
      <label htmlFor="private-access-choice">Do you already use a private VPN?</label>
      <select id="private-access-choice" value={access} onChange={event => setAccess(event.target.value as Access)}>
        <option value="">Choose an answer</option><option value="tailscale">Yes, Tailscale</option><option value="other">Yes, another private VPN</option><option value="none">No, or I am not sure</option><option value="no-vpn">No VPN — home Wi-Fi and internet</option><option value="local">I only need this computer</option>
      </select>
      <p>Your connection choice and device checks save automatically. Network configuration changes remain separate from these saved preferences.</p>
    </section>
    {access === 'local' && <section className="tailscale-guide"><h2>You can keep working here</h2><p>No VPN is needed on the host computer. Return here when you want to connect another device.</p></section>}
    {access === 'none' && <section className="tailscale-guide"><h2>Recommended: a private device network</h2><p>Tailscale is a straightforward option for connecting your own computers, phones, and tablets at home and away. Review its current plans and account requirements before choosing it.</p><p><Link href="https://tailscale.com/pricing">Review Tailscale plans</Link> · <Link href="https://tailscale.com/docs/install">Read the installation guide</Link></p><button type="button" data-process-action="primary" onClick={() => setAccess('tailscale')}>Guide me through Tailscale</button><p>Already have a managed private network? Choose “another private VPN” above. A VPN that only changes your internet exit location may not connect your devices to each other.</p></section>}
    {access === 'no-vpn' && <><section className="tailscale-guide"><h2>Connect without a VPN</h2><p>Use a customer-owned connection-service account for access at home and away. Start with the guided option below; no domain is needed for the ngrok evaluation path.</p>{setup.customerService !== 'ngrok' && <details><summary>Host connection details</summary><label htmlFor="gateway-host-port">Homestead OS local web port on the host</label><input id="gateway-host-port" inputMode="numeric" value={port} onChange={event => setPort(event.target.value)}/></details>}</section><CustomerConnectionGuide value={setup} onChange={setSetup} port={port} onPortChange={setPort}/></>}
    {access === 'other' && <section className="tailscale-guide"><h2>2. Connect through your existing VPN</h2><ol><li>Ask your network administrator to allow only approved household devices to reach the Homestead OS host.</li><li>Configure a private HTTPS reverse proxy to the host’s loopback web address. Keep the Homestead OS service bound to loopback.</li><li>Open the private HTTPS address on each device and sign in with a Homestead OS account.</li></ol><p>Do not forward the app port on your router. A commercial browsing VPN alone does not provide this setup.</p></section>}
    {access === 'tailscale' && <section className="tailscale-guide"><h2>2. Set up Tailscale access</h2><ol>
      <li><Link href="https://tailscale.com/download">Install or open Tailscale</Link> on the Windows host and each approved device. Connect them to the same tailnet and use its access policy to restrict who can reach the host.</li>
      <li>On the host, keep Homestead OS running. Open an administrator PowerShell window and check existing forwarding first: <code>tailscale serve status</code>. If HTTPS port 443 already serves another app, stop here and have its administrator arrange a separate endpoint.</li>
      <li><label htmlFor="private-host-port">Homestead OS local web port on the host</label><input id="private-host-port" inputMode="numeric" value={port} onChange={event => setPort(event.target.value)} aria-describedby="private-port-help"/><p id="private-port-help">Use the port in the host’s local app address. This is filled in only when you are viewing a loopback address.</p>
        {command ? <><p>After reviewing the existing configuration, run on the Windows host:</p><code className="private-access-command">{command}</code></> : <p role="alert">Enter a port from 1 to 65535 to show the command.</p>}
      </li>
      <li>Follow Tailscale’s prompt if HTTPS needs enabling. Review the machine name first: HTTPS certificate names appear in public certificate transparency logs. Serve keeps the app private to your tailnet; do not enable Funnel.</li>
      <li>Copy the HTTPS address reported by Serve. Open that address on your other devices with Tailscale connected, then sign in to Homestead OS. A VPN connection does not replace your app account.</li>
    </ol><p><Link href="https://tailscale.com/docs/reference/tailscale-cli/serve">Official Serve instructions</Link> · <Link href="https://tailscale.com/docs/how-to/set-up-https-certificates">HTTPS setup and certificate privacy</Link></p>
    <details><summary>Troubleshooting and turning access off</summary><p>If the page will not open, check that the host is awake, the app works at its local address, both devices are connected to Tailscale, and tailnet policy permits access. Run <code>tailscale serve status</code> on the host to confirm the address and target port.</p><p>To disable only the HTTPS forwarding created by the command above, run <code>tailscale serve --https=443 off</code>. Do not run this against a shared endpoint without checking its owner.</p></details></section>}
    {access === 'no-vpn' && setup.customerService === 'existing' && <section className="tailscale-guide"><GatewayPlanPanel key={setup.address + port} address={setup.address} port={port}/></section>}
    {(access === 'tailscale' || access === 'other' || access === 'no-vpn') && <DeviceOnboardingPanel value={setup} onChange={setSetup}/> }
    {(access === 'tailscale' || access === 'other') && <section className="tailscale-guide"><h2>3. Test at home and away</h2><p>These are manual acceptance checks. Being online does not prove the VPN or Homestead OS connection works.</p><ol><li>On home Wi-Fi, open the private HTTPS address and sign in on each device.</li><li>Create a clearly named test task, reload, and confirm it appears on the host. Complete the task and confirm the change on another device.</li><li>On a phone, turn Wi-Fi off and repeat over cellular with the VPN connected. For laptops and tablets, repeat through a phone hotspot.</li><li>Disconnect the VPN while away from home and confirm private access is unavailable. Reconnect and reload before continuing.</li></ol><p>Check Windows with Edge, Android phones and tablets with Chrome, and MacBook and iPhone with Safari. Record the browser version and result for each device.</p><p>The host must stay awake and connected. Records remain on the host; disconnected clients cannot queue offline edits.</p></section>}
  </div>;
}

import "./privateAccess.css";
import { useState } from 'react';
import { localApiRequest } from './localApi';
import { canAccess, loadSessionAccount } from './userAccounts';

export function DeviceCheckPage() {
  const account = loadSessionAccount();
  const [status, setStatus] = useState('Ready to check this connection.');
  const [checking, setChecking] = useState(false);
  async function check() {
    setChecking(true);
    try { await localApiRequest('/api/auth/me'); setStatus('Signed-in connection confirmed just now. Continue with the checks below.'); }
    catch { setStatus('Connection check failed. Reconnect and sign in again, then retry.'); }
    finally { setChecking(false); }
  }
  return <div className="network-setup private-access"><section className="page-title"><div><h1>Welcome to this device</h1><p>Signed in as {account?.display_name || 'your household account'}. Your permissions stay the same on every device.</p></div></section>
    <section className="tailscale-guide"><h2>Check your connection</h2><p>The host must stay awake and connected. Start on home Wi-Fi, then repeat over cellular or a phone hotspot.</p><button type="button" data-process-action="primary" disabled={checking} onClick={() => void check()}>{checking ? 'Checking…' : 'Check signed-in connection'}</button><p role="status">{status}</p></section>
    <section className="tailscale-guide"><h2>Try your everyday work</h2><ol><li>Confirm the available pages match your assigned role.</li><li>{account && canAccess(account, 'tasks') ? <><a href="#tasks">Open Tasks</a>, then create and complete a clearly named test task if your role permits it. Otherwise open an existing task.</> : <>Open an authorized page from Home and check that its records load.</>}</li><li>Reload and confirm the expected result. Ask the person setting up this device to confirm it on the host.</li><li>Return here after switching off Wi-Fi and run the connection check again. Keep your VPN connected if your household uses one.</li></ol><p>Your household administrator records the Wi-Fi and cellular results under Add a device. This page does not mark those manual checks as passed.</p></section>
    <section className="tailscale-guide"><h2>Keep it within reach</h2><p>On iPhone or iPad, use Safari’s Share menu, then Add to Home Screen. On Android, open Chrome’s menu and choose Add to Home screen if available. You still need a live connection; this does not enable offline work.</p><a href="#overview">Go to Home</a></section>
  </div>;
}

import { useState } from 'react';
import { gatewayConfig } from './gatewayPlan';

export function GatewayPlanPanel({ address, port }: { address: string; port: string }) {
  const [reviewed, setReviewed] = useState(false);
  const config = gatewayConfig(address, port);
  function download() {
    const link = document.createElement('a');
    const url = URL.createObjectURL(new Blob([config], { type: 'text/plain' }));
    link.href = url; link.download = 'Homestead.Caddyfile'; link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
  return <details><summary>Prepare a self-managed HTTPS gateway</summary><p>This generates a Caddy configuration for an operator to review. It does not install Caddy, register a domain, open a firewall, or publish your farm. Use a domain you control with a browser-trusted certificate.</p><p>Enter your HTTPS domain in the device address field and the host’s local port above. A plain domain on standard HTTPS port 443 is required for this template.</p>{config ? <><pre className="private-access-command">{config}</pre><label className="device-checkbox"><input type="checkbox" checked={reviewed} onChange={event => setReviewed(event.target.checked)}/>I understand that running this configuration creates a gateway, and that DNS, routing, firewall access, and certificate issuance must be reviewed first.</label><button type="button" data-process-action="secondary" disabled={!reviewed} onClick={download}>Download gateway configuration</button><p>Operator: install Caddy from its official distribution, validate with <code>caddy validate --config Homestead.Caddyfile --adapter caddyfile</code>, then follow its service installation guide. Preserve any existing configuration and rollback copy. Home-network DNS or router loopback support may be needed; an ISP using carrier-grade NAT may require a separately configured tunnel or gateway.</p><p>Only the gateway’s HTTPS endpoint is intended for remote clients. Do not publish until sign-in, access restrictions and remote exposure have been reviewed. To undo, remove this site from the gateway configuration and revert only the associated DNS/firewall changes.</p></> : <p>Enter a valid domain and local port to prepare a configuration.</p>}</details>;
}

import { deviceAddress } from './deviceOnboarding';

// A configuration preview, never a command executor or automatic listener change.
export function gatewayConfig(address: string, port: string): string {
  const origin = deviceAddress(address);
  if (!origin || !/^\d{1,5}$/.test(port) || Number(port) < 1 || Number(port) > 65535) return '';
  const url = new URL(origin);
  if (url.port || !/^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/.test(url.hostname) || /\.(localhost|local|test|invalid|example)$/.test(url.hostname)) return '';
  return `# REVIEW BEFORE RUNNING: this gateway listens on HTTPS 443 and HTTP 80.\n# DNS, certificate issuance, routing and firewall configuration are required.\n# Keep the Homestead OS API on loopback; do not forward its port publicly.\n# Merge with any existing gateway configuration; do not overwrite it.\n${url.hostname} {\n    reverse_proxy 127.0.0.1:${Number(port)}\n}\n`;
}

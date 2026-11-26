export function localHostPort(address: string): string {
  try {
    const url = new URL(address);
    if (!['http:', 'https:'].includes(url.protocol) || !['localhost', '127.0.0.1', '[::1]'].includes(url.hostname) || url.username || url.password) return '';
    return url.port || (url.protocol === 'https:' ? '443' : '80');
  } catch { return ''; }
}

export function tailscaleServeCommand(port: string): string {
  if (!/^\d{1,5}$/.test(port) || Number(port) < 1 || Number(port) > 65535) return '';
  return `tailscale serve --bg --https=443 http://127.0.0.1:${Number(port)}`;
}

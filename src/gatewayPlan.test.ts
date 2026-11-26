import { expect, it } from 'vitest';
import { gatewayConfig } from './gatewayPlan';
it('generates a loopback upstream and contains no credentials', () => {
  expect(gatewayConfig('https://farm.homestead.net', '57353')).toContain('farm.homestead.net {\n    reverse_proxy 127.0.0.1:57353');
});
it('rejects configuration injection, local names and unsupported addresses', () => {
  for (const address of ['https://host.local', 'https://farm.example', 'https://192.168.1.1', 'https://farm.net:8443', 'https://farm.net/\nexec', 'https://user:secret@farm.net']) expect(gatewayConfig(address, '57353')).toBe('');
  for (const port of ['0', '65536', '443\n}', '$(whoami)', '']) expect(gatewayConfig('https://farm.homestead.net', port)).toBe('');
});

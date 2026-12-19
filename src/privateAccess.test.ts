import { expect, it } from 'vitest';
import { localHostPort, tailscaleServeCommand } from './privateAccess';
it('only infers a host port from a loopback web address', () => {
  expect(localHostPort('http://127.0.0.1:57353/#setup/network')).toBe('57353');
  expect(localHostPort('http://localhost:1234')).toBe('1234');
  expect(localHostPort('https://[::1]')).toBe('443');
  for (const value of ['https://farm.example:443', 'http://127.0.0.1.evil.test:1234', 'file:///test', 'http://user:secret@localhost:1234']) expect(localHostPort(value)).toBe('');
});
it('generates only a fixed loopback command with a valid numeric port', () => {
  expect(tailscaleServeCommand('57353')).toBe('tailscale serve --bg --https=443 http://127.0.0.1:57353');
  for (const value of ['0', '65536', '-1', '443; whoami', '$(whoami)', '443\n', 'http://localhost', '']) expect(tailscaleServeCommand(value)).toBe('');
});

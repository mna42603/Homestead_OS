// @vitest-environment jsdom
import { beforeEach, expect, it } from 'vitest';
import { initializeContextAuthority } from './contextModel';
import { initializeSettingsAuthority } from './settingsRegistry';
import { changeConnection, deviceAddress, deviceQrAddress, emptyDeviceSetup, loadDeviceSetup, saveDeviceSetup } from './deviceOnboarding';

beforeEach(() => { localStorage.clear(); sessionStorage.clear(); initializeContextAuthority(localStorage); initializeSettingsAuthority(localStorage); });
it('rejects credential-bearing and local-only QR destinations', () => {
  for (const value of ['http://farm.example', 'https://127.0.0.1:57353', 'https://localhost', 'https://[::1]', 'https://0.0.0.0', 'https://user:pass@farm.example', 'https://farm.example/?token=secret', 'https://farm.example/#token', 'https://farm.example/api', 'https://farm.example\\evil']) expect(deviceAddress(value)).toBe('');
  expect(deviceAddress('https://farm.example/')).toBe('https://farm.example');
  expect(deviceAddress('https://192.168.1.10:8443')).toBe('https://192.168.1.10:8443');
});
it('does not generate a QR before address review or for host-only mode', () => {
  const setup = { ...emptyDeviceSetup(), mode: 'no-vpn' as const, address: 'https://farm.example' };
  expect(deviceQrAddress(setup)).toBe('');
  expect(deviceQrAddress({ ...setup, reviewedAddress: setup.address })).toBe('https://farm.example/#device-check');
  expect(deviceQrAddress({ ...setup, mode: 'local', reviewedAddress: setup.address })).toBe('');
});
it('invalidates old connection results when the address or mode changes', () => {
  const setup = { ...emptyDeviceSetup(), reviewedAddress: 'https://farm.example', devices: [{ id: 'one', name: 'Phone', browser: 'Safari', accountId: 'owner', checks: { wifi: '2026-09-20T12:00:00Z' } }] };
  const next = changeConnection(setup, { mode: 'no-vpn' });
  expect(next.reviewedAddress).toBe(''); expect(next.devices[0].checks).toEqual({}); expect(next.devices[0].name).toBe('Phone'); expect(setup.devices[0].checks.wifi).toBeTruthy();
});
it('resumes per-device evidence from the existing owned settings document', () => {
  const setup = { ...emptyDeviceSetup(), mode: 'no-vpn' as const, address: 'https://farm.example', devices: [{ id: 'one', name: 'Phone', browser: 'Safari', accountId: 'owner', checks: { wifi: '2026-09-20T12:00:00Z' } }] };
  saveDeviceSetup(setup); expect(loadDeviceSetup()).toEqual(setup);
  expect(localStorage.getItem('hearthland.device-onboarding.v1')).toBeNull();
});

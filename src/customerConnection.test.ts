// @vitest-environment jsdom
import { beforeEach, expect, it } from 'vitest';
import { chooseCustomerService, ngrokStartCommand } from './customerConnection';
import { deviceQrAddress, emptyDeviceSetup, loadDeviceSetup, saveDeviceSetup } from './deviceOnboarding';
import { initializeContextAuthority } from './contextModel';
import { initializeSettingsAuthority } from './settingsRegistry';
beforeEach(() => { localStorage.clear(); sessionStorage.clear(); initializeContextAuthority(localStorage); initializeSettingsAuthority(localStorage); });
it('generates only a fixed loopback command with bounded numeric input', () => {
  expect(ngrokStartCommand('57353')).toBe('ngrok http http://127.0.0.1:57353 --inspect=false');
  for (const input of ['', '0', '65536', '443;whoami', '$(whoami)', '443\n', 'https://example.com']) expect(ngrokStartCommand(input)).toBe('');
});
it('requires fresh review and clears endpoint evidence after a service change', () => {
  const value = { ...emptyDeviceSetup(), serviceReview: true, address: 'https://old.example', reviewedAddress: 'https://old.example', devices: [{ id:'one',name:'Phone',accountId:'owner',browser:'Safari',checks:{wifi:'2026-09-20'} }] };
  const next = chooseCustomerService(value, 'ngrok');
  expect(next).toMatchObject({ customerService:'ngrok', serviceReview:false, address:'', reviewedAddress:'' }); expect(next.devices[0].checks).toEqual({});
  saveDeviceSetup({ ...next, serviceReview:true }); expect(loadDeviceSetup()).toMatchObject({ customerService:'ngrok', serviceReview:true });
});

it('does not issue an ngrok QR when service review is missing', () => {
  const value = { ...emptyDeviceSetup(), mode: 'no-vpn' as const, customerService: 'ngrok' as const, address: 'https://farm.ngrok-free.app', reviewedAddress: 'https://farm.ngrok-free.app' };
  expect(deviceQrAddress(value)).toBe('');
  expect(deviceQrAddress({ ...value, serviceReview: true })).toBe('https://farm.ngrok-free.app/#device-check');
});

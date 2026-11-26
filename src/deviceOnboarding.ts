import { getCapabilityState, updateCapabilityState } from './settingsRegistry';

export type ConnectionMode = '' | 'tailscale' | 'other' | 'none' | 'local' | 'no-vpn';
export type DeviceCheck = 'signin' | 'permissions' | 'wifi' | 'workflow' | 'cellular';
export type DeviceEntry = { id: string; name: string; accountId: string; browser: string; checks: Partial<Record<DeviceCheck, string>> };
export type DeviceSetup = { customerService?: 'ngrok' | 'existing'; serviceReview?: boolean; mode: ConnectionMode; address: string; reviewedAddress: string; devices: DeviceEntry[] };
export const emptyDeviceSetup = (): DeviceSetup => ({ mode: '', address: '', reviewedAddress: '', devices: [] });
export const deviceSetupCapability = 'capability.device-onboarding';

export function deviceAddress(value: string): string {
  if (value.length > 250 || /[\s\\]/.test(value)) return '';
  try {
    const url = new URL(value);
    const host = url.hostname.toLowerCase();
    if (url.protocol !== 'https:' || url.username || url.password || url.search || url.hash || url.pathname !== '/' || host === 'localhost' || host.endsWith('.localhost') || host === '[::1]' || host.startsWith('127.') || host === '0.0.0.0' || host === '[::]' || !host.includes('.')) return '';
    return url.origin;
  } catch { return ''; }
}
export function loadDeviceSetup(): DeviceSetup {
  const raw = getCapabilityState(deviceSetupCapability).value;
  if (!raw) return emptyDeviceSetup();
  const value = JSON.parse(String(raw)) as DeviceSetup;
  if (!value || (value.customerService !== undefined && !['ngrok', 'existing'].includes(value.customerService)) || (value.serviceReview !== undefined && typeof value.serviceReview !== 'boolean') || !['', 'tailscale', 'other', 'none', 'local', 'no-vpn'].includes(value.mode) || typeof value.address !== 'string' || typeof value.reviewedAddress !== 'string' || !Array.isArray(value.devices) || value.devices.length > 50 || value.devices.some(d => !d || typeof d.id !== 'string' || typeof d.name !== 'string' || typeof d.accountId !== 'string' || typeof d.browser !== 'string' || !d.checks || typeof d.checks !== 'object')) throw new Error('Saved device setup could not be read. It has not been replaced.');
  return value;
}
export function saveDeviceSetup(value: DeviceSetup) {
  updateCapabilityState(deviceSetupCapability, { value: JSON.stringify(value) });
}
export function changeConnection(value: DeviceSetup, patch: Partial<Pick<DeviceSetup, 'mode' | 'address'>>): DeviceSetup {
  return { ...value, ...patch, reviewedAddress: '', devices: value.devices.map(device => ({ ...device, checks: {} })) };
}
export function deviceQrAddress(value: DeviceSetup): string {
  const address = deviceAddress(value.address);
  return !(value.customerService === 'ngrok' && !value.serviceReview) && value.mode !== '' && value.mode !== 'none' && value.mode !== 'local' && address && value.reviewedAddress === address ? `${address}/#device-check` : '';
}

import type { DeviceSetup } from './deviceOnboarding';
export type CustomerService = 'ngrok' | 'existing';
export function chooseCustomerService(value: DeviceSetup, service: CustomerService): DeviceSetup {
  return { ...value, customerService: service, serviceReview: false, address: '', reviewedAddress: '', devices: value.devices.map(item => ({ ...item, checks: {} })) };
}
export function ngrokStartCommand(port: string): string {
  if (!/^\d{1,5}$/.test(port) || Number(port) < 1 || Number(port) > 65535) return '';
  return `ngrok http http://127.0.0.1:${Number(port)} --inspect=false`;
}

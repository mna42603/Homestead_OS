import { vi } from "vitest";
import type { Participant } from "./participants";
import type { UserAccount } from "./userAccounts";
import type { SettingsConfigurationPatch } from "./settingsRegistry";

export const TEST_INSTANT = "2026-01-15T12:00:00.000Z";

export function createTestStorage(initial: Record<string, string> = {}): Storage {
  const values = new Map(Object.entries(initial));
  return {
    get length() { return values.size; },
    clear: () => values.clear(),
    getItem: (key) => values.get(key) ?? null,
    key: (index) => [...values.keys()][index] ?? null,
    removeItem: (key) => values.delete(key),
    setItem: (key, value) => { values.set(key, String(value)); },
  };
}

export function createDeterministicIdFactory(prefix = "test") {
  let sequence = 0;
  return () => `${prefix}:${++sequence}`;
}

export function useFixedClock(instant = TEST_INSTANT) {
  vi.useFakeTimers();
  vi.setSystemTime(new Date(instant));
  return () => vi.useRealTimers();
}

export function createAbortingFetch() {
  return vi.fn((_path: string, init?: RequestInit) => new Promise<Response>((_resolve, reject) => {
    init?.signal?.addEventListener("abort", () => reject(new DOMException("Aborted", "AbortError")));
  }));
}
export function useDeterministicUuid() {
  let sequence = 0;
  const spy = vi.spyOn(globalThis.crypto, "randomUUID").mockImplementation(() => `00000000-0000-4000-8000-${String(++sequence).padStart(12, "0")}`);
  return () => spy.mockRestore();
}
export function accountFixture(overrides: Partial<UserAccount> = {}): UserAccount {
  return { id: "account:test-owner", username: "owner", display_name: "Test Owner", role: "owner", birth_date: null, sex: null, color: "#345678", permissions: { "*": "manage" }, active: true, created_at: TEST_INSTANT, updated_at: TEST_INSTANT, ...overrides };
}

export function settingsPatchFixture(overrides: SettingsConfigurationPatch = {}): SettingsConfigurationPatch {
  return {
    modules: { "module.garden": true, "module.livestock": true, "module.property": true, ...overrides.modules },
    capabilities: { ...overrides.capabilities },
  };
}

export function participantFixture(overrides: Partial<Participant> = {}): Participant {
  return { id: "participant:test-owner", accountId: "account:test-owner", displayName: "Test Owner", color: "#345678", type: "owner", active: true, updatedAt: TEST_INSTANT, inactiveLabel: "Test Owner", status: "active", ...overrides };
}

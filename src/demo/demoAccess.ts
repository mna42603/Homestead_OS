import { appRuntime } from "./appMode";

export const DEMO_ACCESS_ENDPOINT = "/__demo/access/session";
export const PRIVATE_PREVIEW_NOTICE_VERSION = "2026.07.19.1";

export type DemoAccessState = "authenticated" | "unauthenticated" | "expired" | "revoked" | "disabled" | "unavailable";
export type DemoAccessSession = {
  state: DemoAccessState;
  testerAccessId: string | null;
  alias: string | null;
  sessionExpiresAt: string | null;
  accessRoundId: string | null;
  checkedAt: string;
};

const idPattern = /^[a-z0-9][a-z0-9._-]{0,63}$/i;
function safeId(value: unknown) {
  return typeof value === "string" && idPattern.test(value) ? value : null;
}
function safeDate(value: unknown) {
  if (typeof value !== "string" || Number.isNaN(Date.parse(value))) return null;
  return value;
}

export function parseDemoAccessSession(value: unknown): DemoAccessSession {
  if (!value || typeof value !== "object") throw new Error("Invalid access-session response.");
  const record = value as Record<string, unknown>;
  const states: DemoAccessState[] = ["authenticated", "unauthenticated", "expired", "revoked", "disabled", "unavailable"];
  if (!states.includes(record.state as DemoAccessState)) throw new Error("Invalid access-session state.");
  return {
    state: record.state as DemoAccessState,
    testerAccessId: safeId(record.testerAccessId),
    alias: safeId(record.alias),
    sessionExpiresAt: safeDate(record.sessionExpiresAt),
    accessRoundId: safeId(record.accessRoundId),
    checkedAt: safeDate(record.checkedAt) ?? new Date().toISOString(),
  };
}

export async function fetchDemoAccessSession(fetcher: typeof fetch = fetch): Promise<DemoAccessSession> {
  if (!appRuntime.isHostedDemo) {
    return { state: "authenticated", testerAccessId: "LOCAL", alias: "Local tester", sessionExpiresAt: null, accessRoundId: "local", checkedAt: new Date().toISOString() };
  }
  try {
    const response = await fetcher(DEMO_ACCESS_ENDPOINT, {
      method: "GET",
      credentials: "same-origin",
      cache: "no-store",
      headers: { Accept: "application/json" },
    });
    if (!response.ok) {
      const state: DemoAccessState = response.status === 401 ? "unauthenticated" : response.status === 403 ? "revoked" : "unavailable";
      return { state, testerAccessId: null, alias: null, sessionExpiresAt: null, accessRoundId: null, checkedAt: new Date().toISOString() };
    }
    return parseDemoAccessSession(await response.json());
  } catch {
    return { state: "unavailable", testerAccessId: null, alias: null, sessionExpiresAt: null, accessRoundId: null, checkedAt: new Date().toISOString() };
  }
}


import { productionDataPlatform } from "./dataPlatformRuntime";
import { LocalApiError, localApiRequest } from "./localApi";
export { LocalApiError, localApiRequest } from "./localApi";

export type AccountRole = "owner" | "parent" | "child" | "employee" | "volunteer";
export type PermissionLevel = "none" | "view" | "participate" | "manage";

export type UserAccount = {
  id: string;
  username: string;
  display_name: string;
  role: AccountRole;
  birth_date: string | null;
  sex: string | null;
  color: string;
  permissions: Record<string, PermissionLevel>;
  active: boolean;
  created_at: string;
  updated_at: string;
};

export type CreateAccount = {
  username: string;
  display_name: string;
  password: string;
  role: AccountRole;
  birth_date?: string;
  sex?: string;
  color?: string;
  permissions?: Record<string, PermissionLevel>;
};

type SessionResponse = { token: string; user: UserAccount };
const tokenKey = "hearthland.auth.token.v1";
const accountKey = "hearthland.auth.account.v1";

function saveSession(session: SessionResponse) {
  sessionStorage.setItem(tokenKey, session.token);
  sessionStorage.setItem(accountKey, JSON.stringify(session.user));
  window.dispatchEvent(new Event("hearthland-auth-change"));
  return session.user;
}

export function loadSessionAccount(): UserAccount | null {
  try {
    const value = sessionStorage.getItem(accountKey);
    return value ? (JSON.parse(value) as UserAccount) : null;
  } catch {
    return null;
  }
}

export function clearSession() {
  sessionStorage.removeItem(tokenKey);
  sessionStorage.removeItem(accountKey);
  window.dispatchEvent(new Event("hearthland-auth-change"));
}

export async function bootstrapStatus() {
  return localApiRequest<{ needs_owner: boolean }>("/api/auth/bootstrap-status");
}

export const confirmAccountPassword = (password: string) => localApiRequest<{ elevated_until: string }>("/api/auth/elevate", { method: "POST", body: JSON.stringify({ password }) });

export async function bootstrapOwner(account: CreateAccount, bootstrapToken: string) {
  return saveSession(await localApiRequest<SessionResponse>("/api/auth/bootstrap", { method: "POST", body: JSON.stringify({ ...account, bootstrap_token: bootstrapToken }) }));
}

export async function login(username: string, password: string) {
  return saveSession(await localApiRequest<SessionResponse>("/api/auth/login", { method: "POST", body: JSON.stringify({ username, password }) }));
}

export async function logout() {
  if (productionDataPlatform.hasPendingWrites) await productionDataPlatform.flush();
  try {
    await localApiRequest<void>("/api/auth/logout", { method: "POST" });
  } finally {
    clearSession();
  }
}

export async function currentAccount() {
  const account = await localApiRequest<UserAccount>("/api/auth/me");
  sessionStorage.setItem(accountKey, JSON.stringify(account));
  return account;
}

export async function listAccounts() {
  return localApiRequest<UserAccount[]>("/api/users");
}

export async function createAccount(account: CreateAccount) {
  return localApiRequest<UserAccount>("/api/users", { method: "POST", body: JSON.stringify(account) });
}

export async function deactivateAccount(id: string) {
  return localApiRequest<void>("/api/users/" + encodeURIComponent(id), { method: "DELETE" });
}

import { policyPermissionFor } from "./authorizationPolicy";
export function permissionFor(account: UserAccount | null, module: string): PermissionLevel {
  return policyPermissionFor(account, module) as PermissionLevel;
}

export function canAccess(account: UserAccount | null, module: string) {
  return permissionFor(account, module) !== "none";
}

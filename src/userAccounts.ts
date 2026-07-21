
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

export async function localApiRequest<T>(path: string, init: RequestInit = {}): Promise<T> {
  const token = sessionStorage.getItem(tokenKey);
  const response = await fetch(path, {
    ...init,
    headers: {
      "Content-Type": "application/json",
      ...(token ? { Authorization: "Bearer " + token } : {}),
      ...init.headers,
    },
  });
  if (!response.ok) {
    let message = "The local account service could not complete that request.";
    try {
      const body = (await response.json()) as { error?: string };
      if (body.error) message = body.error;
    } catch {
      // Keep the safe fallback message.
    }
    if (response.status === 401) clearSession();
    throw new Error(message);
  }
  if (response.status === 204) return undefined as T;
  return (await response.json()) as T;
}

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

export async function bootstrapOwner(account: CreateAccount) {
  return saveSession(await localApiRequest<SessionResponse>("/api/auth/bootstrap", { method: "POST", body: JSON.stringify(account) }));
}

export async function login(username: string, password: string) {
  return saveSession(await localApiRequest<SessionResponse>("/api/auth/login", { method: "POST", body: JSON.stringify({ username, password }) }));
}

export async function logout() {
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

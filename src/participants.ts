import { listAccounts, loadSessionAccount, type UserAccount } from "./userAccounts";
import { initializeIdentityAuthority, listIdentityParticipants, upsertAccountSnapshot } from "./identityModel";
export type ParticipantType = "owner" | "adult" | "dependent" | "employee" | "volunteer" | "contractor";
export type Participant = { id: string; accountId: string | null; displayName: string; color: string; type: ParticipantType; active: boolean; updatedAt: string; inactiveLabel: string; status?: "active" | "inactive" | "suspended" };
const key = "hearthland.participants.cache.v1";
const typeFor = (account: UserAccount): ParticipantType => account.role === "owner" ? "owner" : account.role === "parent" ? "adult" : account.role === "child" ? "dependent" : account.role;
const map = (account: UserAccount): Participant => ({ id: account.id, accountId: account.id, displayName: account.display_name, color: account.color, type: typeFor(account), active: account.active, updatedAt: account.updated_at, inactiveLabel: account.display_name || "Inactive participant", status: account.active ? "active" : "inactive" });
export function cachedParticipants() {
  try {
    initializeIdentityAuthority(localStorage);
    return listIdentityParticipants(localStorage).map((item) => ({ ...item, accountId: item.accountId, active: item.status === "active" })) as Participant[];
  } catch {
    try { return JSON.parse(localStorage.getItem(key) || "[]") as Participant[]; } catch { return []; }
  }
}
export async function visibleParticipants() {
  try {
    const accounts = await listAccounts();
    for (const account of accounts) upsertAccountSnapshot(account);
    return { members: cachedParticipants(), available: true };
  } catch {
    const current = loadSessionAccount();
    if (current) upsertAccountSnapshot(current);
    return { members: cachedParticipants(), available: false };
  }
}
export function eligibleAssignee(members: Participant[], id: string) { const member = members.find((item) => item.id === id); return !member ? { ok: false, reason: "unresolved" } : { ok: member.active, reason: member.active ? undefined : "inactive" }; }

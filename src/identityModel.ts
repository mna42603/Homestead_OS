import { activeFarmContextId, assertContextAccess } from "./contextModel";
import { loadSessionAccount, type UserAccount } from "./userAccounts";
import { productionDataPlatform } from "./dataPlatformRuntime";
import { rememberBootstrapDefault } from "./bootstrapDefaults";

export const IDENTITY_STORAGE_KEY = "hearthland.identity.v1";
export const LEGACY_PARTICIPANTS_KEY = "hearthland.participants.cache.v1";
export const LEGACY_SESSION_ACCOUNT_KEY = "hearthland.auth.account.v1";
export type IdentityStatus = "active" | "inactive" | "suspended";
export type IdentityParticipantType = "owner" | "adult" | "dependent" | "employee" | "volunteer" | "contractor";
export type IdentityAccount = { id: string; status: IdentityStatus; createdAt: string; updatedAt: string; [key: string]: unknown };
export type IdentityParticipant = { id: string; accountId: string | null; farmContextId: string; displayName: string; color: string; type: IdentityParticipantType; status: IdentityStatus; updatedAt: string; inactiveLabel: string; [key: string]: unknown };
export type IdentityProfile = { id: string; participantId: string; farmContextId: string; birthDate: string | null; sex: string | null; [key: string]: unknown };
export type IdentityDocument = { schemaVersion: 1; farmContextId: string; accounts: Record<string, IdentityAccount>; participants: Record<string, IdentityParticipant>; profiles: Record<string, IdentityProfile>; migratedLegacyKeys: string[]; updatedAt: string; [key: string]: unknown };
export type IdentityIssue = { path: string; code: "invalid-document" | "foreign-context" | "invalid-legacy-source" | "unknown-id" | "invalid-value"; message: string };
export class IdentityValidationError extends Error { readonly issues: IdentityIssue[]; constructor(issues: IdentityIssue[]) { super(issues.map((issue) => issue.message).join(" ")); this.name = "IdentityValidationError"; this.issues = issues; } }

const now = () => new Date().toISOString();
const id = (prefix: string) => prefix + ":" + crypto.randomUUID();
const record = (value: unknown): value is Record<string, unknown> => Boolean(value) && typeof value === "object" && !Array.isArray(value);
const status = (active: boolean): IdentityStatus => active ? "active" : "inactive";
const type = (role: string): IdentityParticipantType => role === "owner" ? "owner" : role === "parent" ? "adult" : role === "child" ? "dependent" : role === "volunteer" ? "volunteer" : role === "contractor" ? "contractor" : "employee";
const failure = (path: string, code: IdentityIssue["code"], message: string) => new IdentityValidationError([{ path, code, message }]);

function defaults(farmContextId: string): IdentityDocument {
  return { schemaVersion: 1, farmContextId, accounts: {}, participants: {}, profiles: {}, migratedLegacyKeys: [], updatedAt: now() };
}
function normalize(value: unknown, farmContextId: string): IdentityDocument {
  if (!record(value) || value.schemaVersion !== 1) throw failure("identity", "invalid-document", "The saved identity document is invalid and was not replaced.");
  if (value.farmContextId !== farmContextId) throw failure("farmContextId", "foreign-context", "The saved identity document belongs to another farm context.");
  if (!record(value.accounts) || !record(value.participants) || !record(value.profiles) || !Array.isArray(value.migratedLegacyKeys)) throw failure("identity", "invalid-document", "The saved identity collections are invalid and were not replaced.");
  const participants: Record<string, IdentityParticipant> = {};
  for (const [participantId, item] of Object.entries(value.participants)) {
    if (!record(item) || typeof item.id !== "string" || item.id !== participantId || typeof item.displayName !== "string" || typeof item.farmContextId !== "string" || item.farmContextId !== farmContextId || !["active", "inactive", "suspended"].includes(String(item.status))) throw failure("participants." + participantId, "invalid-document", "A saved participant is invalid and was not replaced.");
    participants[participantId] = item as IdentityParticipant;
  }
  const accounts: Record<string, IdentityAccount> = {};
  for (const [accountId, item] of Object.entries(value.accounts)) {
    if (!record(item) || item.id !== accountId || !["active", "inactive", "suspended"].includes(String(item.status))) throw failure("accounts." + accountId, "invalid-document", "A saved account reference is invalid and was not replaced.");
    accounts[accountId] = item as IdentityAccount;
  }
  const profiles: Record<string, IdentityProfile> = {};
  for (const [profileId, item] of Object.entries(value.profiles)) {
    if (!record(item) || item.id !== profileId || typeof item.participantId !== "string" || item.farmContextId !== farmContextId) throw failure("profiles." + profileId, "invalid-document", "A saved identity profile is invalid and was not replaced.");
    profiles[profileId] = item as IdentityProfile;
  }
  return { ...value, accounts, participants, profiles, migratedLegacyKeys: [...new Set(value.migratedLegacyKeys.filter((key): key is string => typeof key === "string"))] } as IdentityDocument;
}
function write(storage: Pick<Storage, "getItem" | "setItem">, document: IdentityDocument) {
  document.updatedAt = now();
  if (typeof localStorage !== "undefined" && storage === localStorage && productionDataPlatform.writeDocument("identity", IDENTITY_STORAGE_KEY, "identity-document", document)) {
    if (typeof window !== "undefined") window.dispatchEvent(new Event("hearthland-identity-change"));
    return document;
  }
  storage.setItem(IDENTITY_STORAGE_KEY, JSON.stringify(document));
  if (typeof window !== "undefined") window.dispatchEvent(new Event("hearthland-identity-change"));
  return document;
}
function legacyParticipants(storage: Pick<Storage, "getItem" | "setItem">) {
  const raw = storage.getItem(LEGACY_PARTICIPANTS_KEY);
  if (raw === null) return [];
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) throw new Error("not-array");
    return parsed as Array<Record<string, unknown>>;
  } catch { throw failure(LEGACY_PARTICIPANTS_KEY, "invalid-legacy-source", "The participant cache is unreadable; identity migration was not written."); }
}
function accountSnapshot(account: UserAccount): IdentityAccount {
  return { id: account.id, status: status(account.active), createdAt: account.created_at, updatedAt: account.updated_at, username: account.username, role: account.role, permissions: account.permissions, displayName: account.display_name };
}
function applyParticipant(document: IdentityDocument, source: Record<string, unknown>, farmContextId: string) {
  const participantId = typeof source.id === "string" && source.id.trim() ? source.id : id("participant");
  const accountId = typeof source.accountId === "string" && source.accountId.trim() ? source.accountId : null;
  const displayName = typeof source.displayName === "string" ? source.displayName.trim() : "";
  if (!displayName) throw failure(LEGACY_PARTICIPANTS_KEY + "." + participantId, "invalid-legacy-source", "A participant is missing a display name; identity migration was not written.");
  const participant: IdentityParticipant = {
    ...source, id: participantId, accountId, farmContextId, displayName, color: typeof source.color === "string" ? source.color : "#6c8c67",
    type: typeof source.type === "string" ? source.type as IdentityParticipantType : "adult",
    status: typeof source.status === "string" && ["active", "inactive", "suspended"].includes(source.status) ? source.status as IdentityStatus : source.active === false ? "inactive" : "active",
    updatedAt: typeof source.updatedAt === "string" ? source.updatedAt : now(), inactiveLabel: typeof source.inactiveLabel === "string" ? source.inactiveLabel : displayName,
  };
  document.participants[participantId] = participant;
  if (accountId && !document.accounts[accountId]) document.accounts[accountId] = { id: accountId, status: participant.status, createdAt: participant.updatedAt, updatedAt: participant.updatedAt };
}

export function initializeIdentityAuthority(storage: Pick<Storage, "getItem" | "setItem"> = localStorage): IdentityDocument {
  const farmContextId = activeFarmContextId(storage);
  const authoritative = typeof localStorage !== "undefined" && storage === localStorage
    ? productionDataPlatform.readDocument<IdentityDocument>("identity", IDENTITY_STORAGE_KEY)
    : null;
  const raw = authoritative ? JSON.stringify(authoritative) : storage.getItem(IDENTITY_STORAGE_KEY);
  const document = raw === null ? defaults(farmContextId) : normalize(JSON.parse(raw) as unknown, farmContextId);
  if (typeof localStorage !== "undefined" && storage === localStorage && productionDataPlatform.state === "starting") return document;
  const pending = [LEGACY_PARTICIPANTS_KEY, LEGACY_SESSION_ACCOUNT_KEY].filter((key) => !document.migratedLegacyKeys.includes(key));
  if (raw !== null && pending.length === 0) return document;
  const next: IdentityDocument = { ...document, accounts: { ...document.accounts }, participants: { ...document.participants }, profiles: { ...document.profiles }, migratedLegacyKeys: [...document.migratedLegacyKeys] };
  if (pending.includes(LEGACY_PARTICIPANTS_KEY)) for (const item of legacyParticipants(storage)) applyParticipant(next, item, farmContextId);
  if (pending.includes(LEGACY_SESSION_ACCOUNT_KEY)) {
    const account = loadSessionAccount();
    if (account) {
      next.accounts[account.id] = { ...next.accounts[account.id], ...accountSnapshot(account) };
      const existing = Object.values(next.participants).find((participant) => participant.accountId === account.id);
      if (existing) next.participants[existing.id] = { ...existing, status: status(account.active), displayName: account.display_name, color: account.color, updatedAt: account.updated_at };
      else applyParticipant(next, { id: account.id, accountId: account.id, displayName: account.display_name, color: account.color, type: type(account.role), active: account.active, updatedAt: account.updated_at, inactiveLabel: account.display_name }, farmContextId);
    }
  }
  next.migratedLegacyKeys = [...new Set([...next.migratedLegacyKeys, ...pending])];
  const saved = write(storage, next);
  if (raw === null && !Object.keys(next.accounts).length && !Object.keys(next.participants).length && !Object.keys(next.profiles).length) rememberBootstrapDefault(storage, IDENTITY_STORAGE_KEY);
  return saved;
}
export const loadIdentity = (storage: Pick<Storage, "getItem" | "setItem"> = localStorage) => initializeIdentityAuthority(storage);
export function listIdentityAccounts(storage: Pick<Storage, "getItem" | "setItem"> = localStorage) { return Object.values(loadIdentity(storage).accounts).sort((a, b) => a.id.localeCompare(b.id)); }
export function listIdentityParticipants(storage: Pick<Storage, "getItem" | "setItem"> = localStorage) { return Object.values(loadIdentity(storage).participants).sort((a, b) => a.displayName.localeCompare(b.displayName)); }
export function getIdentityParticipant(participantId: string, storage: Pick<Storage, "getItem" | "setItem"> = localStorage) {
  const participant = loadIdentity(storage).participants[participantId];
  if (!participant) throw failure("participantId", "unknown-id", "The participant was not found.");
  return participant;
}
export function upsertAccountSnapshot(account: UserAccount, storage: Pick<Storage, "getItem" | "setItem"> = localStorage) {
  const document = loadIdentity(storage);
  document.accounts[account.id] = { ...document.accounts[account.id], ...accountSnapshot(account) };
  const existing = Object.values(document.participants).find((participant) => participant.accountId === account.id);
  if (existing) document.participants[existing.id] = { ...existing, displayName: account.display_name, color: account.color, status: status(account.active), updatedAt: account.updated_at };
  else applyParticipant(document, { id: account.id, accountId: account.id, displayName: account.display_name, color: account.color, type: type(account.role), active: account.active, updatedAt: account.updated_at, inactiveLabel: account.display_name }, document.farmContextId);
  return write(storage, document);
}
export function createLocalParticipant(input: { displayName: string; type?: IdentityParticipantType; color?: string }, storage: Pick<Storage, "getItem" | "setItem"> = localStorage) {
  const document = loadIdentity(storage), displayName = input.displayName.trim();
  if (displayName.length < 2) throw failure("displayName", "invalid-value", "A local participant needs a display name.");
  const participant: IdentityParticipant = { id: id("participant"), accountId: null, farmContextId: document.farmContextId, displayName, color: input.color ?? "#6c8c67", type: input.type ?? "adult", status: "active", updatedAt: now(), inactiveLabel: displayName };
  document.participants[participant.id] = participant;
  return write(storage, document).participants[participant.id];
}
export function linkParticipantAccount(participantId: string, account: UserAccount, storage: Pick<Storage, "getItem" | "setItem"> = localStorage) {
  const document = loadIdentity(storage);
  const participant = document.participants[participantId];
  if (!participant) throw failure("participantId", "unknown-id", "The participant was not found.");
  const existing = Object.values(document.participants).find((item) => item.accountId === account.id && item.id !== participantId);
  if (existing) throw failure("accountId", "invalid-value", "That account is already linked to another participant.");
  document.accounts[account.id] = { ...document.accounts[account.id], ...accountSnapshot(account) };
  document.participants[participantId] = { ...participant, accountId: account.id, displayName: account.display_name, color: account.color, type: type(account.role), status: status(account.active), updatedAt: account.updated_at };
  return write(storage, document).participants[participantId];
}
export function setParticipantStatus(participantId: string, nextStatus: IdentityStatus, storage: Pick<Storage, "getItem" | "setItem"> = localStorage) {
  if (!["active", "inactive", "suspended"].includes(nextStatus)) throw failure("status", "invalid-value", "The participant status is invalid.");
  const document = loadIdentity(storage), participant = document.participants[participantId];
  if (!participant) throw failure("participantId", "unknown-id", "The participant was not found.");
  document.participants[participantId] = { ...participant, status: nextStatus, updatedAt: now() };
  if (participant.accountId && document.accounts[participant.accountId]) document.accounts[participant.accountId] = { ...document.accounts[participant.accountId], status: nextStatus, updatedAt: now() };
  return write(storage, document).participants[participantId];
}
export function saveIdentityProfile(participantId: string, profile: Pick<IdentityProfile, "birthDate" | "sex"> & Record<string, unknown>, storage: Pick<Storage, "getItem" | "setItem"> = localStorage) {
  const document = loadIdentity(storage);
  if (!document.participants[participantId]) throw failure("participantId", "unknown-id", "The participant was not found.");
  const profileId = document.participants[participantId].id;
  document.profiles[profileId] = { ...document.profiles[profileId], ...profile, id: profileId, participantId, farmContextId: document.farmContextId };
  return write(storage, document).profiles[profileId];
}

export function updateIdentityAuthority(update: (document: IdentityDocument) => IdentityDocument, storage: Pick<Storage, 'getItem' | 'setItem'> = localStorage) {
  const current = loadIdentity(storage);
  const next = update(structuredClone(current));
  return write(storage, normalize(next, current.farmContextId));
}

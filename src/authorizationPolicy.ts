import { activeFarmContextId } from "./contextModel";
import { productionDataPlatform } from "./dataPlatformRuntime";
import { rememberBootstrapDefault } from "./bootstrapDefaults";

export type PolicyRole = "owner" | "admin" | "adult" | "dependent" | "employee" | "volunteer" | "contractor" | "authorized-helper";
export type PolicyLevel = "none" | "view" | "participate" | "manage";
export type PolicyAction = "view" | "participate" | "create" | "update" | "delete" | "manage";
export type PolicyScope = { farmContextId?: string; moduleId?: string; recordType?: string; recordId?: string; field?: string };
export type PolicyGrant = { id: string; subjectId: string; role?: PolicyRole; effect: "allow" | "deny"; level: PolicyLevel; actions: PolicyAction[]; scope: PolicyScope; createdAt: string; updatedAt: string; [key: string]: unknown };
export type PolicyAudit = { id: string; actorId: string; action: "grant" | "revoke" | "migrate"; grantId?: string; changedAt: string; reason: string };
export type PolicyDocument = { schemaVersion: 1; farmContextId: string; grants: Record<string, PolicyGrant>; audit: PolicyAudit[]; migratedLegacyAccountIds: string[]; updatedAt: string };
export class PolicyValidationError extends Error { readonly code: string; constructor(code: string, message: string) { super(message); this.name = "PolicyValidationError"; this.code = code; } }
const key = "hearthland.authorization.v1";
const stamp = () => new Date().toISOString();
const id = () => "grant:" + crypto.randomUUID();
const auditId = () => "audit:" + crypto.randomUUID();
const levels: PolicyLevel[] = ["none", "view", "participate", "manage"];
const rank = (level: PolicyLevel) => levels.indexOf(level);
const normalizeModuleId = (moduleId?: string) => moduleId?.replace(/^module[.]/, '');
const actionsForLevel: Record<PolicyLevel, PolicyAction[]> = { none: [], view: ["view"], participate: ["view", "participate", "create", "update"], manage: ["view", "participate", "create", "update", "delete", "manage"] };
const roleFor = (role: string): PolicyRole => role === "owner" ? "owner" : role === "parent" ? "adult" : role === "child" ? "dependent" : role === "employee" ? "employee" : role === "volunteer" ? "volunteer" : "contractor";
const isRecord = (value: unknown): value is Record<string, unknown> => Boolean(value) && typeof value === "object" && !Array.isArray(value);
const defaultDocument = (farmContextId: string): PolicyDocument => ({ schemaVersion: 1, farmContextId, grants: {}, audit: [], migratedLegacyAccountIds: [], updatedAt: stamp() });
const write = (storage: Pick<Storage, "getItem" | "setItem">, document: PolicyDocument) => { document.updatedAt = stamp(); if (!(typeof localStorage !== "undefined" && storage === localStorage && productionDataPlatform.writeDocument("identity", key, "authorization-policy", document))) storage.setItem(key, JSON.stringify(document)); if (typeof window !== "undefined") window.dispatchEvent(new Event("hearthland-policy-change")); return document; };
const account = (storage: Pick<Storage, "getItem" | "setItem">, subjectId: string) => { try { const value = JSON.parse(sessionStorage.getItem("hearthland.auth.account.v1") ?? "null") as Record<string, unknown> | null; return value && value.id === subjectId ? value : null; } catch { return null; } };
const manager = (value: Record<string, unknown> | null) => value?.role === "owner" || value?.role === "parent";
function validate(value: unknown, farmContextId: string): PolicyDocument {
  if (!isRecord(value) || value.schemaVersion !== 1 || value.farmContextId !== farmContextId || !isRecord(value.grants) || !Array.isArray(value.audit)) throw new PolicyValidationError("invalid-document", "The saved authorization policy is invalid and was not replaced.");
  return value as PolicyDocument;
}
function migrateAccount(document: PolicyDocument, accountValue: Record<string, unknown>, farmContextId: string) {
  const subjectId = String(accountValue.id), permissions = isRecord(accountValue.permissions) ? accountValue.permissions : {};
  for (const [moduleId, value] of Object.entries(permissions)) {
    if (!levels.includes(String(value) as PolicyLevel) || value === "none") continue;
    const grant: PolicyGrant = { id: id(), subjectId, role: roleFor(String(accountValue.role)), effect: "allow", level: value as PolicyLevel, actions: actionsForLevel[value as PolicyLevel], scope: moduleId === "*" ? { farmContextId } : { farmContextId, moduleId }, createdAt: stamp(), updatedAt: stamp(), migratedFrom: "userAccounts.permissions" };
    document.grants[grant.id] = grant;
  }
  document.migratedLegacyAccountIds.push(subjectId);
  document.audit.push({ id: auditId(), actorId: subjectId, action: "migrate", changedAt: stamp(), reason: "Migrated account module permissions into the shared policy authority." });
}
export function initializePolicyAuthority(storage: Pick<Storage, "getItem" | "setItem"> = localStorage) {
  const farmContextId = activeFarmContextId(storage), authoritative = typeof localStorage !== "undefined" && storage === localStorage ? productionDataPlatform.readDocument<PolicyDocument>("identity", key) : null, raw = authoritative ? JSON.stringify(authoritative) : storage.getItem(key);
  let document = raw === null ? defaultDocument(farmContextId) : validate(JSON.parse(raw) as unknown, farmContextId);
    if (typeof localStorage !== "undefined" && storage === localStorage && productionDataPlatform.state === "starting") return document;
    let changed = raw === null;
  let mayPersist = true;
  try {
    const current = JSON.parse(sessionStorage.getItem("hearthland.auth.account.v1") ?? "null") as Record<string, unknown> | null;
    // A restricted installed session can read its service-issued permissions,
    // but cannot persist a migration into the shared identity authority.
    mayPersist = !(storage === localStorage && ["authoritative", "blocked"].includes(productionDataPlatform.state) && current && !manager(current));
    if (current && typeof current.id === "string" && !document.migratedLegacyAccountIds.includes(current.id)) { migrateAccount(document, current, farmContextId); changed = true; }
  } catch { /* A missing session is safe and remains deny-by-default. */ }
    const saved = changed && mayPersist ? write(storage, document) : document;
    if (raw === null && !Object.keys(document.grants).length && !document.audit.length && !document.migratedLegacyAccountIds.length) rememberBootstrapDefault(storage, key);
    return saved;
}
export function listPolicyGrants(storage: Pick<Storage, "getItem" | "setItem"> = localStorage) { return Object.values(initializePolicyAuthority(storage).grants); }
function matches(grant: PolicyGrant, request: PolicyScope & { subjectId: string; action: PolicyAction }) {
  if (grant.subjectId !== request.subjectId || grant.effect !== "allow" || !grant.actions.includes(request.action)) return false;
  if (grant.scope.moduleId && normalizeModuleId(grant.scope.moduleId) !== normalizeModuleId(request.moduleId)) return false;
  for (const field of ["farmContextId", "recordType", "recordId", "field"] as const) if (grant.scope[field] && grant.scope[field] !== request[field]) return false;
  return true;
}
export function checkPolicy(request: PolicyScope & { subjectId: string; action: PolicyAction; minimumLevel?: PolicyLevel }, storage: Pick<Storage, "getItem" | "setItem"> = localStorage) {
  const normalized = { ...request, moduleId: normalizeModuleId(request.moduleId), farmContextId: request.farmContextId ?? activeFarmContextId(storage) };
  const grants = listPolicyGrants(storage).filter((grant) => matches(grant, normalized)).sort((a, b) => rank(b.level) - rank(a.level));
  const grant = grants[0], allowed = Boolean(grant && (!request.minimumLevel || rank(grant.level) >= rank(request.minimumLevel)));
  return { allowed, reason: allowed ? "allowed" : "denied-by-default", grant: grant ?? null };
}
export function grantPolicy(input: { actorId: string; subjectId: string; level: PolicyLevel; actions?: PolicyAction[]; scope: PolicyScope; role?: PolicyRole; reason: string }, storage: Pick<Storage, "getItem" | "setItem"> = localStorage) {
  if (!manager(account(storage, input.actorId))) throw new PolicyValidationError("forbidden", "Only an owner or adult manager can change authorization policy.");
  if (!levels.includes(input.level) || input.level === "none") throw new PolicyValidationError("invalid-level", "A policy grant needs a valid non-none level.");
  const farmContextId = activeFarmContextId(storage);
  if (input.scope.farmContextId && input.scope.farmContextId !== farmContextId) throw new PolicyValidationError('foreign-context', 'Authorization grants cannot cross the active farm boundary.');
  input.scope = { ...input.scope, farmContextId, moduleId: normalizeModuleId(input.scope.moduleId) };
  const document = initializePolicyAuthority(storage), createdAt = stamp(), grant: PolicyGrant = { id: id(), subjectId: input.subjectId, role: input.role, effect: "allow", level: input.level, actions: input.actions?.length ? [...new Set(input.actions)] : actionsForLevel[input.level], scope: input.scope, createdAt, updatedAt: createdAt };
  document.grants[grant.id] = grant; document.audit.push({ id: auditId(), actorId: input.actorId, action: "grant", grantId: grant.id, changedAt: createdAt, reason: input.reason }); write(storage, document); return grant;
}
export function revokePolicy(grantId: string, actorId: string, reason: string, storage: Pick<Storage, "getItem" | "setItem"> = localStorage) {
  if (!manager(account(storage, actorId))) throw new PolicyValidationError("forbidden", "Only an owner or adult manager can change authorization policy.");
  const document = initializePolicyAuthority(storage), grant = document.grants[grantId];
  if (!grant) throw new PolicyValidationError("not-found", "The policy grant was not found.");
  delete document.grants[grantId]; document.audit.push({ id: auditId(), actorId, action: "revoke", grantId, changedAt: stamp(), reason }); write(storage, document); return grant;
}
export function policyPermissionFor(accountValue: { id: string; role: string; permissions?: Record<string, string> } | null, moduleId: string, storage: Pick<Storage, "getItem" | "setItem"> = localStorage): PolicyLevel {
  if (!accountValue) return "none";
  const result = checkPolicy({ subjectId: accountValue.id, action: "view", moduleId, farmContextId: activeFarmContextId(storage) }, storage);
  if (result.allowed) return result.grant?.level ?? "none";
  const legacy = accountValue.permissions?.["*"] ?? accountValue.permissions?.[moduleId];
  return levels.includes(legacy as PolicyLevel) ? legacy as PolicyLevel : "none";
}

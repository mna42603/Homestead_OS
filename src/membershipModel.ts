import { activeFarmContextId, loadContextRegistry, saveContextRegistry, type ContextMembership, type ContextRegistry, type MembershipRole } from "./contextModel";
import { getIdentityParticipant, listIdentityParticipants, type IdentityStatus } from "./identityModel";

export type MembershipLifecycle = "pending" | "active" | "inactive" | "suspended" | "archived";
export class MembershipValidationError extends Error { readonly code: string; constructor(code: string, message: string) { super(message); this.name = "MembershipValidationError"; this.code = code; } }
const stamp = () => new Date().toISOString();
const id = () => "membership:" + crypto.randomUUID();
const active = (status: string) => status !== "archived";
const manager = (participant: ReturnType<typeof getIdentityParticipant>) => participant.status === "active" && (participant.type === "owner" || participant.type === "adult");
function registry(storage: Pick<Storage, "getItem" | "setItem">) { return loadContextRegistry(storage); }
function requireManager(actorId: string, storage: Pick<Storage, "getItem" | "setItem">) {
  try { if (manager(getIdentityParticipant(actorId, storage))) return; } catch { /* normalize below */ }
  throw new MembershipValidationError("forbidden", "Only an active owner or adult participant can manage memberships.");
}
function find(registryValue: ContextRegistry, membershipId: string) {
  const membership = registryValue.memberships.find((item) => item.id === membershipId);
  if (!membership) throw new MembershipValidationError("not-found", "The membership was not found.");
  return membership;
}
export function listMemberships(storage: Pick<Storage, "getItem" | "setItem"> = localStorage, farmContextId = activeFarmContextId(storage)) {
  return registry(storage).memberships.filter((item) => item.farmContextId === farmContextId);
}
export function listMembershipParticipants(storage: Pick<Storage, "getItem" | "setItem"> = localStorage) {
  const participants = new Map(listIdentityParticipants(storage).map((item) => [item.id, item]));
  return listMemberships(storage).map((membership) => ({ membership, participant: participants.get(membership.participantId) ?? null }));
}
export function createMembership(input: { participantId: string; roles?: MembershipRole[]; status?: MembershipLifecycle; actorId: string }, storage: Pick<Storage, "getItem" | "setItem"> = localStorage) {
  requireManager(input.actorId, storage);
  const current = registry(storage), farmContextId = current.activeFarmContextId;
  const participant = getIdentityParticipant(input.participantId, storage);
  if (participant.status !== "active") throw new MembershipValidationError("inactive-participant", "An inactive or suspended participant cannot receive a new membership.");
  if (current.memberships.some((item) => item.participantId === input.participantId && item.farmContextId === farmContextId && active(item.status))) throw new MembershipValidationError("duplicate", "That participant already has a membership in this farm.");
  const roles = input.roles?.length ? [...new Set(input.roles)] : ["member" as MembershipRole];
  const createdAt = stamp();
  const membership: ContextMembership = { id: id(), participantId: input.participantId, farmContextId, roles, status: input.status ?? "active", createdAt, updatedAt: createdAt, archivedAt: null };
  saveContextRegistry({ ...current, memberships: [...current.memberships, membership], updatedAt: createdAt }, storage);
  return membership;
}
export function updateMembership(membershipId: string, patch: { status?: MembershipLifecycle; roles?: MembershipRole[] }, actorId: string, storage: Pick<Storage, "getItem" | "setItem"> = localStorage) {
  requireManager(actorId, storage);
  const current = registry(storage), membership = find(current, membershipId);
  if (patch.status === "archived" && membership.status === "active" && membership.participantId === actorId) throw new MembershipValidationError("self-archive", "You cannot archive your own active farm membership.");
  const updatedAt = stamp();
  const nextStatus = patch.status ?? membership.status;
  const next = { ...membership, ...patch, roles: patch.roles?.length ? [...new Set(patch.roles)] : membership.roles, status: nextStatus, updatedAt, archivedAt: nextStatus === "archived" ? updatedAt : null };
  saveContextRegistry({ ...current, memberships: current.memberships.map((item) => item.id === membershipId ? next : item), updatedAt }, storage);
  return next;
}
export function membershipForParticipant(participantId: string, storage: Pick<Storage, "getItem" | "setItem"> = localStorage) {
  return listMemberships(storage).find((item) => item.participantId === participantId && item.status !== "archived") ?? null;
}

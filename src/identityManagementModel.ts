import { grantPolicy, initializePolicyAuthority, revokePolicy, type PolicyLevel } from './authorizationPolicy';
import { createLocalParticipant, getIdentityParticipant, loadIdentity, saveIdentityProfile, setParticipantStatus, updateIdentityAuthority, upsertAccountSnapshot, type IdentityParticipantType } from './identityModel';
import { createMembership, listMembershipParticipants, membershipForParticipant, updateMembership, type MembershipLifecycle } from './membershipModel';
import { listRelationships, loadRelationshipState, privacySafeParticipantProfile } from './relationshipModel';
import type { MembershipRole } from './contextModel';
import type { UserAccount } from './userAccounts';

export type ManagementAction = 'account-cache-refresh' | 'participant-create' | 'participant-update' | 'participant-status' | 'membership-create' | 'membership-update' | 'permission-update';
export type ManagementAudit = { id: string; actorId: string; subjectId: string; action: ManagementAction; at: string; reason: string };
export type ManagementState = { schemaVersion: 1; audit: ManagementAudit[] };
export type ManagedParticipant = ReturnType<typeof privacySafeParticipantProfile> & {
  membership: ReturnType<typeof membershipForParticipant>;
  relationships: ReturnType<typeof listRelationships>;
  accountStatus: 'local-only' | 'linked-cached';
  assignable: boolean;
};

export class IdentityManagementError extends Error {
  constructor(readonly code: 'forbidden' | 'not-found' | 'account-required' | 'service-unavailable' | 'invalid-value', message: string) { super(message); this.name = 'IdentityManagementError'; }
}

const stamp = () => new Date().toISOString();
const id = () => `identity-management-audit:${crypto.randomUUID()}`;
function state(storage: Pick<Storage, 'getItem' | 'setItem'>): ManagementState {
  const raw = loadIdentity(storage).managementState;
  if (raw === undefined) return { schemaVersion: 1, audit: [] };
  if (!raw || typeof raw !== 'object' || Array.isArray(raw) || (raw as ManagementState).schemaVersion !== 1 || !Array.isArray((raw as ManagementState).audit)) throw new IdentityManagementError('invalid-value', 'The saved identity management history is invalid and was not replaced.');
  return structuredClone(raw as ManagementState);
}
function actorParticipant(actorId: string, storage: Pick<Storage, 'getItem' | 'setItem'>) {
  const document = loadIdentity(storage);
  const actor = document.participants[actorId] ?? Object.values(document.participants).find(item => item.accountId === actorId);
  if (!actor || actor.status !== 'active' || (actor.type !== 'owner' && actor.type !== 'adult')) throw new IdentityManagementError('forbidden', 'An active owner or adult manager is required.');
  return actor;
}
function audit(actorId: string, subjectId: string, action: ManagementAction, reason: string, storage: Pick<Storage, 'getItem' | 'setItem'>) {
  const current = state(storage);
  current.audit.push({ id: id(), actorId, subjectId, action, at: stamp(), reason: reason.trim() });
  updateIdentityAuthority(document => ({ ...document, managementState: current }), storage);
}

export function synchronizeAccountCache(accounts: UserAccount[], actorId: string, storage: Pick<Storage, 'getItem' | 'setItem'> = localStorage) {
  for (const account of accounts) upsertAccountSnapshot(account, storage);
  const actor = actorParticipant(actorId, storage);
  // The account service has already established ownership. Supply its missing
  // local farm membership once, while preserving every prior lifecycle choice.
  const signedInOwner = accounts.find(account => account.id === actorId && account.active && account.role === 'owner');
  if (signedInOwner && !listMembershipParticipants(storage).some(row => row.membership.participantId === actor.id)) {
    createMembership({ participantId: actor.id, roles: ['owner'], actorId: actor.id }, storage);
    audit(actor.id, actor.id, 'membership-create', 'Linked the authenticated installation owner to the local farm.', storage);
  }
  audit(actorId, actorId, 'account-cache-refresh', `Refreshed ${accounts.length} account snapshot${accounts.length === 1 ? '' : 's'} from the account service.`, storage);
}

export function managedParticipantRoster(viewerId: string, storage: Pick<Storage, 'getItem' | 'setItem'> = localStorage): ManagedParticipant[] {
  const viewer = actorParticipant(viewerId, storage);
  const memberships = new Map(listMembershipParticipants(storage).map(row => [row.membership.participantId, row.membership]));
  const relationships = listRelationships(storage);
  return Object.values(loadIdentity(storage).participants).sort((a, b) => a.displayName.localeCompare(b.displayName)).map(participant => {
    const membership = memberships.get(participant.id) ?? null;
    return {
      ...privacySafeParticipantProfile(participant.id, viewer.id, storage),
      membership,
      relationships: relationships.filter(item => item.supervisorId === participant.id || item.subjectId === participant.id),
      accountStatus: participant.accountId ? 'linked-cached' as const : 'local-only' as const,
      assignable: participant.status === 'active' && membership?.status === 'active',
    };
  });
}

export function createManagedParticipant(input: { actorId: string; displayName: string; type: IdentityParticipantType; reason: string }, storage: Pick<Storage, 'getItem' | 'setItem'> = localStorage) {
  const actor = actorParticipant(input.actorId, storage);
  const participant = createLocalParticipant({ displayName: input.displayName, type: input.type }, storage);
  audit(actor.id, participant.id, 'participant-create', input.reason, storage);
  return participant;
}

export function createManagedMembership(input: { actorId: string; participantId: string; roles: MembershipRole[]; status: 'active' | 'pending'; reason: string }, storage: Pick<Storage, 'getItem' | 'setItem'> = localStorage) {
  const actor = actorParticipant(input.actorId, storage);
  const membership = createMembership({ participantId: input.participantId, roles: input.roles, status: input.status, actorId: actor.id }, storage);
  audit(actor.id, input.participantId, 'membership-create', input.reason, storage);
  return membership;
}

export function updateManagedParticipant(input: { actorId: string; participantId: string; displayName: string; type: IdentityParticipantType; birthDate: string | null; sex: string | null; emergencyContact?: string; reason: string }, storage: Pick<Storage, 'getItem' | 'setItem'> = localStorage) {
  const actor = actorParticipant(input.actorId, storage), participant = getIdentityParticipant(input.participantId, storage), displayName = input.displayName.trim();
  if (displayName.length < 2) throw new IdentityManagementError('invalid-value', 'A participant needs a display name.');
  if (participant.accountId && (displayName !== participant.displayName || input.type !== participant.type)) throw new IdentityManagementError('service-unavailable', 'Linked account names and participant types must be changed through the account service.');
  updateIdentityAuthority(document => ({ ...document, participants: { ...document.participants, [participant.id]: { ...participant, displayName, type: input.type, inactiveLabel: displayName, updatedAt: stamp() } } }), storage);
  saveIdentityProfile(participant.id, { birthDate: input.birthDate, sex: input.sex, emergencyContact: input.emergencyContact?.trim() ?? '' }, storage);
  audit(actor.id, participant.id, 'participant-update', input.reason, storage);
  return getIdentityParticipant(participant.id, storage);
}

export function changeManagedParticipantStatus(participantId: string, nextStatus: 'active' | 'inactive' | 'suspended', actorId: string, reason: string, storage: Pick<Storage, 'getItem' | 'setItem'> = localStorage) {
  const actor = actorParticipant(actorId, storage), participant = getIdentityParticipant(participantId, storage);
  if (actor.id === participant.id && nextStatus !== 'active') throw new IdentityManagementError('forbidden', 'You cannot suspend or deactivate your own active participant.');
  const updated = setParticipantStatus(participantId, nextStatus, storage);
  audit(actor.id, participantId, 'participant-status', reason, storage);
  return updated;
}

export function changeManagedMembership(membershipId: string, subjectId: string, patch: { status?: MembershipLifecycle; roles?: MembershipRole[] }, actorId: string, reason: string, storage: Pick<Storage, 'getItem' | 'setItem'> = localStorage) {
  const actor = actorParticipant(actorId, storage);
  const updated = updateMembership(membershipId, patch, actor.id, storage);
  audit(actor.id, subjectId, 'membership-update', reason, storage);
  return updated;
}

export function replaceModulePermission(subjectId: string, moduleId: string, level: PolicyLevel, actorId: string, reason: string, storage: Pick<Storage, 'getItem' | 'setItem'> = localStorage) {
  const actor = actorParticipant(actorId, storage), subject = getIdentityParticipant(subjectId, storage);
  if (!subject.accountId) throw new IdentityManagementError('account-required', 'Scoped sign-in permission requires a linked account.');
  const existing = initializePolicyAuthority(storage);
  const normalizedModuleId = moduleId.replace(/^module[.]/, '');
  for (const grant of Object.values(existing.grants).filter(item => item.subjectId === subject.accountId && item.scope.moduleId?.replace(/^module[.]/, '') === normalizedModuleId)) revokePolicy(grant.id, actorId, reason, storage);
  if (level !== 'none') grantPolicy({ actorId, subjectId: subject.accountId, level, scope: { moduleId }, reason }, storage);
  audit(actor.id, subject.id, 'permission-update', reason, storage);
  return level;
}

export function identityManagementAudit(viewerId: string, storage: Pick<Storage, 'getItem' | 'setItem'> = localStorage) {
  actorParticipant(viewerId, storage);
  const management = state(storage).audit.map(item => ({ id: item.id, at: item.at, actorId: item.actorId, action: item.action, detail: item.reason }));
  const policy = initializePolicyAuthority(storage).audit.map(item => ({ id: item.id, at: item.changedAt, actorId: item.actorId, action: `policy-${item.action}`, detail: item.reason }));
  const relationships = loadRelationshipState(storage).relationshipAudit.map(item => ({ id: item.id, at: item.at, actorId: item.actorId, action: `relationship-${item.action}`, detail: item.reason }));
  return [...management, ...policy, ...relationships].sort((a, b) => b.at.localeCompare(a.at));
}

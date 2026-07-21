import { checkPolicy } from './authorizationPolicy';
import { getIdentityParticipant, loadIdentity, updateIdentityAuthority, type IdentityDocument, type IdentityParticipant, type IdentityParticipantType, type IdentityProfile } from './identityModel';
import { membershipForParticipant } from './membershipModel';
import type { TaskVisibility } from './taskDomain';

export const RELATIONSHIP_MODEL_VERSION = 1 as const;
export type RelationshipKind = 'guardian-dependent' | 'manager-employee' | 'manager-volunteer' | 'manager-contractor' | 'manager-temporary-helper';
export type RelationshipStatus = 'active' | 'inactive' | 'ended';
export type AssignmentRisk = 'routine' | 'elevated' | 'restricted';
export type RelationshipRestrictions = { blockedModuleIds: string[]; blockedCategoryIds: string[]; maximumRisk: AssignmentRisk; requiresDirectSupervision: boolean };
export type RelationshipPrivacy = { emergencyContactVisibility: 'subject-only' | 'guardians' | 'managers' | 'none'; profileVisibility: 'subject-only' | 'guardians' | 'managers' | 'none' };
export type RelationshipSnapshot = { id: string; relationshipId: string; action: 'created' | 'updated' | 'ended'; actorId: string; at: string; reason: string; supervisor: { id: string; displayName: string; type: IdentityParticipantType }; subject: { id: string; displayName: string; type: IdentityParticipantType }; status: RelationshipStatus; restrictions: RelationshipRestrictions; privacy: RelationshipPrivacy };
export type IdentityRelationship = { id: string; farmContextId: string; kind: RelationshipKind; supervisorId: string; subjectId: string; status: RelationshipStatus; restrictions: RelationshipRestrictions; privacy: RelationshipPrivacy; createdAt: string; updatedAt: string; endedAt: string | null; history: RelationshipSnapshot[] };
export type AssignmentSafetyPolicy = { schemaVersion: 1; dependentRequiresGuardianApproval: boolean; minimumAgeByRisk: Record<AssignmentRisk, number>; workforceVisibilities: Array<'assigned' | 'workforce'>; temporaryHelpersAllowed: boolean; updatedAt: string };
export type RelationshipAudit = { id: string; relationshipId: string | null; actorId: string; action: 'create' | 'update' | 'end' | 'policy-update'; at: string; reason: string };
export type RelationshipState = { schemaVersion: 1; relationships: Record<string, IdentityRelationship>; assignmentSafetyPolicy: AssignmentSafetyPolicy; relationshipAudit: RelationshipAudit[] };
export type RelationshipConflictCode = 'not-found' | 'forbidden' | 'inactive-participant' | 'self-relationship' | 'incompatible-types' | 'duplicate-relationship' | 'ambiguous-relationship' | 'relationship-cycle' | 'temporary-helper-disabled' | 'invalid-policy' | 'invalid-document';

export class RelationshipValidationError extends Error {
  constructor(readonly code: RelationshipConflictCode, message: string, readonly details: Record<string, string | number | boolean | null> = {}) { super(message); this.name = 'RelationshipValidationError'; }
}

const relationshipKinds: RelationshipKind[] = ['guardian-dependent', 'manager-employee', 'manager-volunteer', 'manager-contractor', 'manager-temporary-helper'];
const statuses: RelationshipStatus[] = ['active', 'inactive', 'ended'];
const riskRank: Record<AssignmentRisk, number> = { routine: 0, elevated: 1, restricted: 2 };
const stamp = () => new Date().toISOString();
const id = (kind: string) => `${kind}:${crypto.randomUUID()}`;
const isRecord = (value: unknown): value is Record<string, unknown> => Boolean(value) && typeof value === 'object' && !Array.isArray(value);
const defaultRestrictions = (): RelationshipRestrictions => ({ blockedModuleIds: [], blockedCategoryIds: [], maximumRisk: 'restricted', requiresDirectSupervision: false });
const defaultPrivacy = (kind: RelationshipKind): RelationshipPrivacy => ({ emergencyContactVisibility: kind === 'guardian-dependent' ? 'guardians' : 'none', profileVisibility: kind === 'guardian-dependent' ? 'guardians' : 'none' });
const defaultPolicy = (): AssignmentSafetyPolicy => ({ schemaVersion: 1, dependentRequiresGuardianApproval: true, minimumAgeByRisk: { routine: 0, elevated: 13, restricted: 18 }, workforceVisibilities: ['assigned', 'workforce'], temporaryHelpersAllowed: true, updatedAt: stamp() });

function relationshipState(document: IdentityDocument): RelationshipState {
  const raw = document.relationshipState;
  if (raw === undefined) return { schemaVersion: RELATIONSHIP_MODEL_VERSION, relationships: {}, assignmentSafetyPolicy: defaultPolicy(), relationshipAudit: [] };
  if (!isRecord(raw) || raw.schemaVersion !== 1 || !isRecord(raw.relationships) || !isRecord(raw.assignmentSafetyPolicy) || !Array.isArray(raw.relationshipAudit)) throw new RelationshipValidationError('invalid-document', 'The saved relationship state is invalid and was not replaced.');
  const relationships: Record<string, IdentityRelationship> = {};
  for (const [relationshipId, value] of Object.entries(raw.relationships)) {
    if (!isRecord(value) || value.id !== relationshipId || value.farmContextId !== document.farmContextId || !relationshipKinds.includes(value.kind as RelationshipKind) || typeof value.supervisorId !== 'string' || typeof value.subjectId !== 'string' || !statuses.includes(value.status as RelationshipStatus) || !Array.isArray(value.history)) throw new RelationshipValidationError('invalid-document', 'A saved relationship is invalid and was not replaced.', { relationshipId });
    relationships[relationshipId] = value as IdentityRelationship;
  }
  return { schemaVersion: 1, relationships, assignmentSafetyPolicy: raw.assignmentSafetyPolicy as AssignmentSafetyPolicy, relationshipAudit: raw.relationshipAudit as RelationshipAudit[] };
}

function saveState(state: RelationshipState, storage: Pick<Storage, 'getItem' | 'setItem'>) {
  updateIdentityAuthority(document => ({ ...document, relationshipState: state }), storage);
  return state;
}

function manager(participant: IdentityParticipant) { return participant.status === 'active' && (participant.type === 'owner' || participant.type === 'adult'); }
function requireManager(actorId: string, storage: Pick<Storage, 'getItem' | 'setItem'>) {
  let actor: IdentityParticipant;
  try { actor = getIdentityParticipant(actorId, storage); } catch { throw new RelationshipValidationError('forbidden', 'Only an active owner or adult manager can manage relationships.'); }
  if (!manager(actor)) throw new RelationshipValidationError('forbidden', 'Only an active owner or adult manager can manage relationships.');
  return actor;
}

function compatible(kind: RelationshipKind, supervisor: IdentityParticipant, subject: IdentityParticipant) {
  if (!manager(supervisor)) return false;
  if (kind === 'guardian-dependent') return subject.type === 'dependent';
  if (kind === 'manager-employee') return subject.type === 'employee';
  if (kind === 'manager-volunteer') return subject.type === 'volunteer';
  if (kind === 'manager-contractor') return subject.type === 'contractor';
  return subject.type === 'volunteer' || subject.type === 'contractor';
}

function snapshot(relationship: IdentityRelationship, supervisor: IdentityParticipant, subject: IdentityParticipant, action: RelationshipSnapshot['action'], actorId: string, reason: string, at: string): RelationshipSnapshot {
  return { id: id('relationship-history'), relationshipId: relationship.id, action, actorId, at, reason, supervisor: { id: supervisor.id, displayName: supervisor.displayName, type: supervisor.type }, subject: { id: subject.id, displayName: subject.displayName, type: subject.type }, status: relationship.status, restrictions: structuredClone(relationship.restrictions), privacy: structuredClone(relationship.privacy) };
}

export function loadRelationshipState(storage: Pick<Storage, 'getItem' | 'setItem'> = localStorage) { return relationshipState(loadIdentity(storage)); }
export function listRelationships(storage: Pick<Storage, 'getItem' | 'setItem'> = localStorage) { return Object.values(loadRelationshipState(storage).relationships).sort((a, b) => a.createdAt.localeCompare(b.createdAt) || a.id.localeCompare(b.id)); }
export function relationshipsForParticipant(participantId: string, storage: Pick<Storage, 'getItem' | 'setItem'> = localStorage) { return listRelationships(storage).filter(item => item.supervisorId === participantId || item.subjectId === participantId); }

export function createRelationship(input: { actorId: string; kind: RelationshipKind; supervisorId: string; subjectId: string; restrictions?: Partial<RelationshipRestrictions>; privacy?: Partial<RelationshipPrivacy>; reason: string }, storage: Pick<Storage, 'getItem' | 'setItem'> = localStorage) {
  requireManager(input.actorId, storage);
  if (input.supervisorId === input.subjectId) throw new RelationshipValidationError('self-relationship', 'A participant cannot supervise themselves.');
  const supervisor = getIdentityParticipant(input.supervisorId, storage), subject = getIdentityParticipant(input.subjectId, storage);
  if (supervisor.status !== 'active' || subject.status !== 'active') throw new RelationshipValidationError('inactive-participant', 'Relationships require active participants.');
  if (!compatible(input.kind, supervisor, subject)) throw new RelationshipValidationError('incompatible-types', 'The participant types are incompatible with this relationship kind.', { kind: input.kind, supervisorType: supervisor.type, subjectType: subject.type });
  const state = loadRelationshipState(storage);
  if (input.kind === 'manager-temporary-helper' && !state.assignmentSafetyPolicy.temporaryHelpersAllowed) throw new RelationshipValidationError('temporary-helper-disabled', 'Temporary-helper relationships are disabled by the farm safety policy.');
  const active = Object.values(state.relationships).filter(item => item.status === 'active');
  if (active.some(item => item.kind === input.kind && item.supervisorId === supervisor.id && item.subjectId === subject.id)) throw new RelationshipValidationError('duplicate-relationship', 'That active relationship already exists.');
  if (input.kind !== 'guardian-dependent' && active.some(item => item.kind === input.kind && item.subjectId === subject.id && item.supervisorId !== supervisor.id)) throw new RelationshipValidationError('ambiguous-relationship', 'That participant already has a different active manager for this relationship kind.');
  if (active.some(item => item.supervisorId === subject.id && item.subjectId === supervisor.id)) throw new RelationshipValidationError('relationship-cycle', 'The relationship would create a supervision cycle.');
  const at = stamp();
  const relationship: IdentityRelationship = { id: id('relationship'), farmContextId: loadIdentity(storage).farmContextId, kind: input.kind, supervisorId: supervisor.id, subjectId: subject.id, status: 'active', restrictions: { ...defaultRestrictions(), ...input.restrictions, blockedModuleIds: [...new Set(input.restrictions?.blockedModuleIds ?? [])], blockedCategoryIds: [...new Set(input.restrictions?.blockedCategoryIds ?? [])] }, privacy: { ...defaultPrivacy(input.kind), ...input.privacy }, createdAt: at, updatedAt: at, endedAt: null, history: [] };
  relationship.history.push(snapshot(relationship, supervisor, subject, 'created', input.actorId, input.reason.trim(), at));
  state.relationships[relationship.id] = relationship;
  state.relationshipAudit.push({ id: id('relationship-audit'), relationshipId: relationship.id, actorId: input.actorId, action: 'create', at, reason: input.reason.trim() });
  saveState(state, storage);
  return structuredClone(relationship);
}

export function updateRelationship(relationshipId: string, patch: { status?: Exclude<RelationshipStatus, 'ended'>; restrictions?: Partial<RelationshipRestrictions>; privacy?: Partial<RelationshipPrivacy>; reason: string }, actorId: string, storage: Pick<Storage, 'getItem' | 'setItem'> = localStorage) {
  requireManager(actorId, storage);
  const state = loadRelationshipState(storage), relationship = state.relationships[relationshipId];
  if (!relationship) throw new RelationshipValidationError('not-found', 'The relationship was not found.');
  const supervisor = getIdentityParticipant(relationship.supervisorId, storage), subject = getIdentityParticipant(relationship.subjectId, storage), at = stamp();
  const next: IdentityRelationship = { ...relationship, status: patch.status ?? relationship.status, restrictions: { ...relationship.restrictions, ...patch.restrictions, blockedModuleIds: [...new Set(patch.restrictions?.blockedModuleIds ?? relationship.restrictions.blockedModuleIds)], blockedCategoryIds: [...new Set(patch.restrictions?.blockedCategoryIds ?? relationship.restrictions.blockedCategoryIds)] }, privacy: { ...relationship.privacy, ...patch.privacy }, updatedAt: at };
  next.history = [...relationship.history, snapshot(next, supervisor, subject, 'updated', actorId, patch.reason.trim(), at)];
  state.relationships[relationshipId] = next;
  state.relationshipAudit.push({ id: id('relationship-audit'), relationshipId, actorId, action: 'update', at, reason: patch.reason.trim() });
  saveState(state, storage);
  return structuredClone(next);
}

export function endRelationship(relationshipId: string, actorId: string, reason: string, storage: Pick<Storage, 'getItem' | 'setItem'> = localStorage) {
  requireManager(actorId, storage);
  const state = loadRelationshipState(storage), relationship = state.relationships[relationshipId];
  if (!relationship) throw new RelationshipValidationError('not-found', 'The relationship was not found.');
  if (relationship.status === 'ended') return structuredClone(relationship);
  const supervisor = getIdentityParticipant(relationship.supervisorId, storage), subject = getIdentityParticipant(relationship.subjectId, storage), at = stamp();
  const next: IdentityRelationship = { ...relationship, status: 'ended', endedAt: at, updatedAt: at };
  next.history = [...relationship.history, snapshot(next, supervisor, subject, 'ended', actorId, reason.trim(), at)];
  state.relationships[relationshipId] = next;
  state.relationshipAudit.push({ id: id('relationship-audit'), relationshipId, actorId, action: 'end', at, reason: reason.trim() });
  saveState(state, storage);
  return structuredClone(next);
}

export function updateAssignmentSafetyPolicy(patch: Partial<Omit<AssignmentSafetyPolicy, 'schemaVersion' | 'updatedAt' | 'minimumAgeByRisk'>> & { minimumAgeByRisk?: Partial<Record<AssignmentRisk, number>> }, actorId: string, reason: string, storage: Pick<Storage, 'getItem' | 'setItem'> = localStorage) {
  requireManager(actorId, storage);
  const state = loadRelationshipState(storage), at = stamp();
  const next = { ...state.assignmentSafetyPolicy, ...patch, minimumAgeByRisk: { ...state.assignmentSafetyPolicy.minimumAgeByRisk, ...patch.minimumAgeByRisk }, workforceVisibilities: patch.workforceVisibilities ? [...new Set(patch.workforceVisibilities)] : state.assignmentSafetyPolicy.workforceVisibilities, updatedAt: at };
  if (Object.values(next.minimumAgeByRisk).some(age => !Number.isInteger(age) || age < 0 || age > 120) || !next.workforceVisibilities.length) throw new RelationshipValidationError('invalid-policy', 'The assignment safety policy is invalid.');
  state.assignmentSafetyPolicy = next;
  state.relationshipAudit.push({ id: id('relationship-audit'), relationshipId: null, actorId, action: 'policy-update', at, reason: reason.trim() });
  saveState(state, storage);
  return structuredClone(next);
}

function ageOn(birthDate: string | null, asOf: string) {
  if (!birthDate) return null;
  const birth = new Date(`${birthDate}T00:00:00Z`), date = new Date(`${asOf}T00:00:00Z`);
  if (Number.isNaN(birth.valueOf()) || Number.isNaN(date.valueOf())) return null;
  let age = date.getUTCFullYear() - birth.getUTCFullYear();
  if (date.getUTCMonth() < birth.getUTCMonth() || (date.getUTCMonth() === birth.getUTCMonth() && date.getUTCDate() < birth.getUTCDate())) age -= 1;
  return age;
}

export type AssignmentEligibilityRequest = { assigneeId: string; assignerId: string; moduleId: string; categoryId: string; visibility: TaskVisibility; risk: AssignmentRisk; guardianApproved?: boolean; directSupervision?: boolean; requirePermission?: boolean; asOfDate: string };
export type AssignmentEligibility = { ok: true; supervisorIds: string[]; requiresGuardianApproval: boolean; safetySnapshot: { policyUpdatedAt: string; risk: AssignmentRisk; minimumAge: number; age: number | null } } | { ok: false; code: 'unresolved' | 'inactive' | 'membership-inactive' | 'relationship-required' | 'guardian-approval-required' | 'age-restricted' | 'visibility-restricted' | 'module-restricted' | 'category-restricted' | 'risk-restricted' | 'supervision-required' | 'permission-denied'; message: string };

export function assignmentEligibility(request: AssignmentEligibilityRequest, storage: Pick<Storage, 'getItem' | 'setItem'> = localStorage): AssignmentEligibility {
  let assignee: IdentityParticipant;
  try { assignee = getIdentityParticipant(request.assigneeId, storage); } catch { return { ok: false, code: 'unresolved', message: 'The assignee could not be resolved.' }; }
  if (assignee.status !== 'active') return { ok: false, code: 'inactive', message: 'Inactive or suspended participants cannot receive new assignments.' };
  const membership = membershipForParticipant(assignee.id, storage);
  if (!membership || membership.status !== 'active') return { ok: false, code: 'membership-inactive', message: 'The participant needs an active farm membership.' };
  const state = loadRelationshipState(storage), active = Object.values(state.relationships).filter(item => item.status === 'active' && item.subjectId === assignee.id);
  let relevant: IdentityRelationship[] = [];
  if (assignee.type === 'dependent') relevant = active.filter(item => item.kind === 'guardian-dependent');
  else if (assignee.type === 'employee') relevant = active.filter(item => item.kind === 'manager-employee');
  else if (assignee.type === 'volunteer') relevant = active.filter(item => item.kind === 'manager-volunteer' || item.kind === 'manager-temporary-helper');
  else if (assignee.type === 'contractor') relevant = active.filter(item => item.kind === 'manager-contractor' || item.kind === 'manager-temporary-helper');
  if (!relevant.length && !['owner', 'adult'].includes(assignee.type)) return { ok: false, code: 'relationship-required', message: 'An active guardian or manager relationship is required.' };
  if (assignee.type === 'dependent' && state.assignmentSafetyPolicy.dependentRequiresGuardianApproval && !relevant.some(item => item.supervisorId === request.assignerId) && !request.guardianApproved) return { ok: false, code: 'guardian-approval-required', message: 'A configured guardian must approve this assignment.' };
  if (['employee', 'volunteer', 'contractor'].includes(assignee.type) && !state.assignmentSafetyPolicy.workforceVisibilities.includes(request.visibility as 'assigned' | 'workforce')) return { ok: false, code: 'visibility-restricted', message: 'Workforce assignments must use assigned or workforce visibility.' };
  if (relevant.some(item => item.restrictions.blockedModuleIds.includes(request.moduleId))) return { ok: false, code: 'module-restricted', message: 'An explicit relationship restriction blocks this module.' };
  if (relevant.some(item => item.restrictions.blockedCategoryIds.includes(request.categoryId))) return { ok: false, code: 'category-restricted', message: 'An explicit relationship restriction blocks this task category.' };
  if (relevant.some(item => riskRank[request.risk] > riskRank[item.restrictions.maximumRisk])) return { ok: false, code: 'risk-restricted', message: 'The assignment exceeds the configured relationship risk limit.' };
  if (relevant.some(item => item.restrictions.requiresDirectSupervision) && !request.directSupervision) return { ok: false, code: 'supervision-required', message: 'This assignment requires direct supervision.' };
  const profile = loadIdentity(storage).profiles[assignee.id] as IdentityProfile | undefined;
  const age = ageOn(profile?.birthDate ?? null, request.asOfDate), minimumAge = state.assignmentSafetyPolicy.minimumAgeByRisk[request.risk];
  if (assignee.type === 'dependent' && (age === null || age < minimumAge)) return { ok: false, code: 'age-restricted', message: 'The dependent does not meet the configured age rule for this risk level.' };
  if (request.requirePermission && assignee.accountId && !checkPolicy({ subjectId: assignee.accountId, action: 'participate', moduleId: request.moduleId }, storage).allowed) return { ok: false, code: 'permission-denied', message: 'The linked account lacks scoped participation permission.' };
  return { ok: true, supervisorIds: relevant.map(item => item.supervisorId), requiresGuardianApproval: assignee.type === 'dependent' && state.assignmentSafetyPolicy.dependentRequiresGuardianApproval, safetySnapshot: { policyUpdatedAt: state.assignmentSafetyPolicy.updatedAt, risk: request.risk, minimumAge, age } };
}

function permits(visibility: RelationshipPrivacy['profileVisibility'] | RelationshipPrivacy['emergencyContactVisibility'], relationship: IdentityRelationship, viewerId: string) {
  if (viewerId === relationship.subjectId) return true;
  if (visibility === 'guardians') return relationship.kind === 'guardian-dependent' && viewerId === relationship.supervisorId;
  if (visibility === 'managers') return relationship.kind !== 'guardian-dependent' && viewerId === relationship.supervisorId;
  return false;
}

export function privacySafeParticipantProfile(subjectId: string, viewerId: string, storage: Pick<Storage, 'getItem' | 'setItem'> = localStorage) {
  const document = loadIdentity(storage), subject = getIdentityParticipant(subjectId, storage), profile = document.profiles[subjectId] ?? null;
  const relationships = listRelationships(storage).filter(item => item.status === 'active' && item.subjectId === subjectId);
  const profileAllowed = viewerId === subjectId || relationships.some(item => permits(item.privacy.profileVisibility, item, viewerId));
  const emergencyAllowed = viewerId === subjectId || relationships.some(item => permits(item.privacy.emergencyContactVisibility, item, viewerId));
  const safe = { id: subject.id, displayName: subject.displayName, type: subject.type, status: subject.status, accountLinked: Boolean(subject.accountId) };
  if (!profile) return safe;
  return { ...safe, ...(profileAllowed ? { birthDate: profile.birthDate, sex: profile.sex } : {}), ...(emergencyAllowed && typeof profile.emergencyContact === 'string' ? { emergencyContact: profile.emergencyContact } : {}) };
}

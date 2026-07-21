// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { checkPolicy, grantPolicy, initializePolicyAuthority } from './authorizationPolicy';
import { activeFarmContextId, initializeContextAuthority } from './contextModel';
import {
  IDENTITY_STORAGE_KEY, LEGACY_PARTICIPANTS_KEY, createLocalParticipant, getIdentityParticipant, initializeIdentityAuthority,
  linkParticipantAccount, listIdentityParticipants, saveIdentityProfile, setParticipantStatus, upsertAccountSnapshot,
} from './identityModel';
import { changeManagedMembership, identityManagementAudit, replaceModulePermission, updateManagedParticipant } from './identityManagementModel';
import { createMembership, listMemberships, updateMembership } from './membershipModel';
import { cachedParticipants, visibleParticipants } from './participants';
import { assignmentEligibility, createRelationship, listRelationships, privacySafeParticipantProfile } from './relationshipModel';
import { canManageSettings } from './settingsAuthorization';
import { completeTaskOccurrence } from './taskOperations';
import { createTask, getTask } from './taskRepository';

const owner = { id: 'account-owner', username: 'owner', display_name: 'Owner', role: 'owner', birth_date: null, sex: null, color: '#345678', permissions: { '*': 'manage' }, active: true, created_at: '2026-01-01T00:00:00.000Z', updated_at: '2026-01-01T00:00:00.000Z' } as const;
const employeeAccount = { id: 'account-employee', username: 'employee', display_name: 'Employee', role: 'employee', birth_date: null, sex: null, color: '#567890', permissions: {}, active: true, created_at: '2026-01-02T00:00:00.000Z', updated_at: '2026-01-02T00:00:00.000Z' } as const;

beforeEach(() => {
  localStorage.clear(); sessionStorage.clear(); vi.restoreAllMocks();
  initializeContextAuthority(localStorage);
  sessionStorage.setItem('hearthland.auth.account.v1', JSON.stringify(owner));
  initializeIdentityAuthority(localStorage);
  upsertAccountSnapshot(owner, localStorage);
});

describe('Identity epic hard acceptance gate', () => {
  it('migrates stable participants without changing assignment or completion history and reloads idempotently', () => {
    localStorage.removeItem(IDENTITY_STORAGE_KEY);
    localStorage.setItem(LEGACY_PARTICIPANTS_KEY, JSON.stringify([{ id: 'participant-legacy', accountId: null, displayName: 'Legacy Helper', color: '#456789', type: 'volunteer', active: false, updatedAt: '2025-01-01T00:00:00.000Z', inactiveLabel: 'Legacy Helper' }]));
    const task = { id: 'task-history', occurrenceId: 'occurrence-history', farmContextId: activeFarmContextId(localStorage), title: 'Finished work', done: true, assigneeIds: ['participant-legacy'], completionHistory: [{ id: 'completion-1', completedById: 'participant-legacy', completedAt: '2025-02-01T00:00:00.000Z' }] };
    localStorage.setItem('homestead.chores.v1', JSON.stringify([task]));
    const first = initializeIdentityAuthority(localStorage), bytes = localStorage.getItem(IDENTITY_STORAGE_KEY), taskBytes = localStorage.getItem('homestead.chores.v1');
    expect(initializeIdentityAuthority(localStorage)).toEqual(first);
    expect(localStorage.getItem(IDENTITY_STORAGE_KEY)).toBe(bytes);
    expect(localStorage.getItem('homestead.chores.v1')).toBe(taskBytes);
    expect(first.participants['participant-legacy']).toMatchObject({ id: 'participant-legacy', status: 'inactive' });
  });

  it('links a local participant to an account without replacement or duplicate participants', () => {
    const local = createLocalParticipant({ displayName: 'Awaiting sign-in', type: 'employee' }, localStorage);
    const membership = createMembership({ participantId: local.id, roles: ['worker'], actorId: owner.id }, localStorage);
    const linked = linkParticipantAccount(local.id, employeeAccount, localStorage);
    upsertAccountSnapshot({ ...employeeAccount, display_name: 'Employee Updated', updated_at: '2026-02-01T00:00:00.000Z' }, localStorage);
    expect(linked.id).toBe(local.id);
    expect(getIdentityParticipant(local.id, localStorage)).toMatchObject({ id: local.id, accountId: employeeAccount.id, displayName: 'Employee Updated' });
    expect(listIdentityParticipants(localStorage).filter(item => item.accountId === employeeAccount.id)).toHaveLength(1);
    expect(listIdentityParticipants(localStorage).some(item => item.id === employeeAccount.id)).toBe(false);
    expect(listMemberships(localStorage).find(item => item.id === membership.id)?.participantId).toBe(local.id);
  });

  it('preserves task history and scoped permissions through deactivate and reactivate', () => {
    const worker = createLocalParticipant({ displayName: 'Worker', type: 'employee' }, localStorage);
    linkParticipantAccount(worker.id, employeeAccount, localStorage);
    const membership = createMembership({ participantId: worker.id, roles: ['worker'], actorId: owner.id }, localStorage);
    createRelationship({ actorId: owner.id, kind: 'manager-employee', supervisorId: owner.id, subjectId: worker.id, reason: 'Work manager' }, localStorage);
    replaceModulePermission(worker.id, 'module.tasks', 'participate', owner.id, 'Assigned work access', localStorage);
    const task = createTask({ id: 'task-preserved', occurrenceId: 'occurrence-preserved', title: 'Preserved task', done: false, dueDate: '2026-08-01', assigneeIds: [worker.id], visibility: 'assigned', source: 'manual' });
    const completed = completeTaskOccurrence(task.id, { actorId: employeeAccount.id, participants: cachedParticipants(), surface: 'tasks' });
    expect(completed.ok && completed.task.completionHistory[0].completedById).toBe(worker.id);
    setParticipantStatus(worker.id, 'inactive', localStorage); updateMembership(membership.id, { status: 'inactive' }, owner.id, localStorage);
    expect(assignmentEligibility({ assigneeId: worker.id, assignerId: owner.id, moduleId: 'tasks', categoryId: 'general', visibility: 'assigned', risk: 'routine', asOfDate: '2026-08-02' }, localStorage)).toMatchObject({ ok: false, code: 'inactive' });
    setParticipantStatus(worker.id, 'active', localStorage); updateMembership(membership.id, { status: 'active' }, owner.id, localStorage);
    expect(getTask(task.id)?.completionHistory[0].completedById).toBe(worker.id);
    expect(checkPolicy({ subjectId: employeeAccount.id, action: 'participate', moduleId: 'tasks' }, localStorage).allowed).toBe(true);
  });

  it('requires configured guardian authorization and privacy for dependents', () => {
    const dependent = createLocalParticipant({ displayName: 'Dependent', type: 'dependent' }, localStorage);
    saveIdentityProfile(dependent.id, { birthDate: '2010-01-01', sex: null }, localStorage);
    createMembership({ participantId: dependent.id, roles: ['member'], actorId: owner.id }, localStorage);
    createRelationship({ actorId: owner.id, kind: 'guardian-dependent', supervisorId: owner.id, subjectId: dependent.id, reason: 'Household guardian' }, localStorage);
    const request = { assigneeId: dependent.id, assignerId: 'not-guardian', moduleId: 'garden', categoryId: 'watering', visibility: 'assigned' as const, risk: 'routine' as const, asOfDate: '2026-08-01' };
    expect(assignmentEligibility(request, localStorage)).toMatchObject({ ok: false, code: 'guardian-approval-required' });
    expect(assignmentEligibility({ ...request, guardianApproved: true }, localStorage)).toMatchObject({ ok: true });
    expect(privacySafeParticipantProfile(dependent.id, 'unrelated', localStorage)).not.toHaveProperty('birthDate');
  });

  it('lets workforce complete assigned work but denies household visibility and sensitive module data', () => {
    const worker = createLocalParticipant({ displayName: 'Employee', type: 'employee' }, localStorage);
    linkParticipantAccount(worker.id, employeeAccount, localStorage);
    createMembership({ participantId: worker.id, roles: ['worker'], actorId: owner.id }, localStorage);
    createRelationship({ actorId: owner.id, kind: 'manager-employee', supervisorId: owner.id, subjectId: worker.id, reason: 'Work manager' }, localStorage);
    replaceModulePermission(worker.id, 'module.tasks', 'participate', owner.id, 'Assigned tasks', localStorage);
    const assigned = createTask({ id: 'assigned-work', occurrenceId: 'assigned-occurrence', title: 'Assigned work', done: false, dueDate: '2026-08-01', assigneeIds: [worker.id], visibility: 'assigned', source: 'manual' });
    const household = createTask({ id: 'household-work', occurrenceId: 'household-occurrence', title: 'Household work', done: false, dueDate: '2026-08-01', assigneeIds: [owner.id], visibility: 'household', source: 'manual' });
    const participants = cachedParticipants();
    expect(completeTaskOccurrence(assigned.id, { actorId: employeeAccount.id, participants, surface: 'tasks' }).ok).toBe(true);
    expect(completeTaskOccurrence(household.id, { actorId: employeeAccount.id, participants, surface: 'tasks' })).toMatchObject({ ok: false, code: 'not-visible' });
    for (const [moduleId, recordType] of [['livestock', 'health'], ['property', 'financial'], ['homeschool', 'learner']]) expect(checkPolicy({ subjectId: employeeAccount.id, action: 'view', moduleId, recordType }, localStorage).allowed).toBe(false);
  });

  it('uses no session fallback actor during an account-service outage', async () => {
    const task = createTask({ id: 'outage-task', occurrenceId: 'outage-occurrence', title: 'Outage work', done: false, dueDate: '2026-08-01', assigneeIds: ['missing-participant'], visibility: 'assigned', source: 'manual' });
    const cachedWorker = createLocalParticipant({ displayName: 'Cached Worker', type: 'employee' }, localStorage);
    linkParticipantAccount(cachedWorker.id, employeeAccount, localStorage);
    setParticipantStatus(cachedWorker.id, 'suspended', localStorage);
    sessionStorage.setItem('hearthland.auth.account.v1', JSON.stringify(employeeAccount));
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('offline')));
    expect(completeTaskOccurrence(task.id, { actorId: employeeAccount.id, participants: [], surface: 'tasks' })).toMatchObject({ ok: false, code: 'actor-unavailable' });
    const visible = await visibleParticipants();
    expect(visible.available).toBe(false);
    expect(visible.members.find(item => item.id === cachedWorker.id)).toMatchObject({ active: false, status: 'suspended' });
    expect(visible.members.some(item => item.id === 'fallback-user')).toBe(false);
  });

  it('normalizes Settings grants and rejects cross-farm authorization', () => {
    initializePolicyAuthority(localStorage);
    grantPolicy({ actorId: owner.id, subjectId: employeeAccount.id, level: 'manage', scope: { moduleId: 'module.setup' }, reason: 'Settings manager' }, localStorage);
    const legacyPolicy = JSON.parse(localStorage.getItem('hearthland.authorization.v1')!);
    Object.values(legacyPolicy.grants as Record<string, { scope: { moduleId?: string } }>).forEach(grant => { if (grant.scope.moduleId === 'setup') grant.scope.moduleId = 'module.setup'; });
    localStorage.setItem('hearthland.authorization.v1', JSON.stringify(legacyPolicy));
    expect(canManageSettings({ ...employeeAccount, permissions: {} })).toBe(true);
    expect(() => grantPolicy({ actorId: owner.id, subjectId: employeeAccount.id, level: 'view', scope: { farmContextId: 'farm:foreign', moduleId: 'module.property' }, reason: 'Invalid cross-farm grant' }, localStorage)).toThrow(/active farm/);
    expect(checkPolicy({ subjectId: employeeAccount.id, action: 'view', moduleId: 'property', farmContextId: 'farm:foreign' }, localStorage).allowed).toBe(false);
  });

  it('audits sensitive changes and repeated reloads create no duplicate identity records', () => {
    const helper = createLocalParticipant({ displayName: 'Helper', type: 'volunteer' }, localStorage);
    const membership = createMembership({ participantId: helper.id, roles: ['worker', 'worker'], actorId: owner.id }, localStorage);
    createRelationship({ actorId: owner.id, kind: 'manager-volunteer', supervisorId: owner.id, subjectId: helper.id, reason: 'Volunteer manager' }, localStorage);
    updateManagedParticipant({ actorId: owner.id, participantId: helper.id, displayName: 'Garden Helper', type: 'volunteer', birthDate: null, sex: null, reason: 'Profile correction' }, localStorage);
    changeManagedMembership(membership.id, helper.id, { roles: ['worker', 'worker'] }, owner.id, 'Role confirmation', localStorage);
    const firstIdentity = localStorage.getItem(IDENTITY_STORAGE_KEY), firstMemberships = JSON.stringify(listMemberships(localStorage)), firstRelationships = JSON.stringify(listRelationships(localStorage));
    initializeIdentityAuthority(localStorage); initializeIdentityAuthority(localStorage);
    expect(localStorage.getItem(IDENTITY_STORAGE_KEY)).toBe(firstIdentity);
    expect(JSON.stringify(listMemberships(localStorage))).toBe(firstMemberships);
    expect(JSON.stringify(listRelationships(localStorage))).toBe(firstRelationships);
    expect(listMemberships(localStorage).find(item => item.id === membership.id)?.roles).toEqual(['worker']);
    expect(identityManagementAudit(owner.id, localStorage).some(item => item.action === 'participant-update')).toBe(true);
  });
});

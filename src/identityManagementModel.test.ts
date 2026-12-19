// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from 'vitest';
import { initializeContextAuthority } from './contextModel';
import { grantPolicy, checkPolicy } from './authorizationPolicy';
import { createLocalParticipant, initializeIdentityAuthority, upsertAccountSnapshot } from './identityModel';
import { createMembership } from './membershipModel';
import { createRelationship } from './relationshipModel';
import { changeManagedMembership, changeManagedParticipantStatus, identityManagementAudit, managedParticipantRoster, replaceModulePermission, synchronizeAccountCache, updateManagedParticipant } from './identityManagementModel';

const owner = { id: 'owner-account', username: 'owner', display_name: 'Owner', role: 'owner', birth_date: null, sex: null, color: '#345678', permissions: { '*': 'manage' }, active: true, created_at: '2026-01-01T00:00:00.000Z', updated_at: '2026-01-01T00:00:00.000Z' } as const;

describe('privacy-safe identity management', () => {
  beforeEach(() => { localStorage.clear(); sessionStorage.clear(); initializeContextAuthority(localStorage); sessionStorage.setItem('hearthland.auth.account.v1', JSON.stringify(owner)); initializeIdentityAuthority(localStorage); upsertAccountSnapshot(owner, localStorage); });

  it('links an owner who signs in after local identity initialization', () => {
    localStorage.clear();
    sessionStorage.clear();
    initializeContextAuthority(localStorage);
    initializeIdentityAuthority(localStorage);
    sessionStorage.setItem('hearthland.auth.account.v1', JSON.stringify(owner));

    synchronizeAccountCache([owner], owner.id, localStorage);

    expect(managedParticipantRoster(owner.id, localStorage)).toContainEqual(expect.objectContaining({
      id: owner.id,
      accountStatus: 'linked-cached',
      assignable: true,
      membership: expect.objectContaining({ roles: ['owner'], status: 'active' }),
      displayName: 'Owner',
    }));
  });
  it('does not duplicate or reactivate an existing owner membership during refresh', () => {
    synchronizeAccountCache([owner], owner.id, localStorage);
    const membership = managedParticipantRoster(owner.id, localStorage).find(row => row.id === owner.id)!.membership!;
    changeManagedMembership(membership.id, owner.id, { status: 'inactive' }, owner.id, 'Explicit membership decision', localStorage);
    synchronizeAccountCache([owner], owner.id, localStorage);
    expect(managedParticipantRoster(owner.id, localStorage).find(row => row.id === owner.id)).toMatchObject({ assignable: false, membership: { id: membership.id, status: 'inactive' } });
  });
  it('shows cached safe roster data without inventing fallback users', () => {
    const child = createLocalParticipant({ displayName: 'Child', type: 'dependent' }, localStorage);
    createMembership({ participantId: child.id, roles: ['member'], actorId: owner.id }, localStorage);
    const rows = managedParticipantRoster(owner.id, localStorage);
    expect(rows.map(row => row.displayName)).toEqual(['Child', 'Owner']);
    expect(rows.find(row => row.id === child.id)).toMatchObject({ accountStatus: 'local-only', assignable: true });
    expect(rows.find(row => row.id === child.id)).not.toHaveProperty('birthDate');
  });

  it('edits local profiles but blocks linked account identity edits', () => {
    const helper = createLocalParticipant({ displayName: 'Helper', type: 'volunteer' }, localStorage);
    updateManagedParticipant({ actorId: owner.id, participantId: helper.id, displayName: 'Garden Helper', type: 'volunteer', birthDate: null, sex: null, reason: 'Correct local profile' }, localStorage);
    expect(managedParticipantRoster(owner.id, localStorage).find(row => row.id === helper.id)?.displayName).toBe('Garden Helper');
    expect(() => updateManagedParticipant({ actorId: owner.id, participantId: owner.id, displayName: 'Renamed Owner', type: 'owner', birthDate: null, sex: null, reason: 'Rename' }, localStorage)).toThrow(/account service/);
  });

  it('preserves historical membership while changing assignability', () => {
    const worker = createLocalParticipant({ displayName: 'Worker', type: 'employee' }, localStorage);
    const membership = createMembership({ participantId: worker.id, roles: ['worker'], actorId: owner.id }, localStorage);
    changeManagedMembership(membership.id, worker.id, { status: 'suspended' }, owner.id, 'Leave of absence', localStorage);
    expect(managedParticipantRoster(owner.id, localStorage).find(row => row.id === worker.id)).toMatchObject({ assignable: false, membership: { status: 'suspended' } });
    changeManagedMembership(membership.id, worker.id, { status: 'active' }, owner.id, 'Returned', localStorage);
    changeManagedParticipantStatus(worker.id, 'inactive', owner.id, 'No longer participating', localStorage);
    expect(managedParticipantRoster(owner.id, localStorage).find(row => row.id === worker.id)?.assignable).toBe(false);
  });

  it('manages linked scoped permissions with deny-by-default behavior', () => {
    const workerAccount = { ...owner, id: 'worker-account', username: 'worker', display_name: 'Worker', role: 'employee' as const, permissions: {}, updated_at: '2026-01-02T00:00:00.000Z' };
    upsertAccountSnapshot(workerAccount, localStorage);
    replaceModulePermission(workerAccount.id, 'module.tasks', 'participate', owner.id, 'Allow task work', localStorage);
    expect(checkPolicy({ subjectId: workerAccount.id, action: 'participate', moduleId: 'module.tasks' }, localStorage).allowed).toBe(true);
    replaceModulePermission(workerAccount.id, 'module.tasks', 'none', owner.id, 'Remove task work', localStorage);
    expect(checkPolicy({ subjectId: workerAccount.id, action: 'view', moduleId: 'module.tasks' }, localStorage).allowed).toBe(false);
  });

  it('combines sensitive audit records without exposing them to unauthorized viewers', () => {
    const child = createLocalParticipant({ displayName: 'Child', type: 'dependent' }, localStorage);
    createRelationship({ actorId: owner.id, kind: 'guardian-dependent', supervisorId: owner.id, subjectId: child.id, reason: 'Household guardian' }, localStorage);
    grantPolicy({ actorId: owner.id, subjectId: owner.id, level: 'manage', scope: { moduleId: 'module.setup' }, reason: 'Setup management' }, localStorage);
    expect(identityManagementAudit(owner.id, localStorage).some(item => item.action === 'relationship-create')).toBe(true);
    expect(() => identityManagementAudit(child.id, localStorage)).toThrow(/owner or adult/);
  });
});

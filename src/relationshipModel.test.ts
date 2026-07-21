// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest';
import { createLocalParticipant, getIdentityParticipant, initializeIdentityAuthority, saveIdentityProfile } from './identityModel';
import { createMembership } from './membershipModel';
import { assignmentEligibility, createRelationship, endRelationship, listRelationships, loadRelationshipState, privacySafeParticipantProfile, RelationshipValidationError, updateAssignmentSafetyPolicy, updateRelationship } from './relationshipModel';

afterEach(() => { localStorage.clear(); sessionStorage.clear(); });

function setup() {
  initializeIdentityAuthority(localStorage);
  const owner = createLocalParticipant({ displayName: 'Farm owner', type: 'owner' }, localStorage);
  createMembership({ participantId: owner.id, actorId: owner.id, roles: ['owner'], status: 'active' }, localStorage);
  const add = (displayName: string, type: 'adult' | 'dependent' | 'employee' | 'volunteer' | 'contractor') => {
    const participant = createLocalParticipant({ displayName, type }, localStorage);
    createMembership({ participantId: participant.id, actorId: owner.id, roles: type === 'dependent' ? ['member'] : ['worker'], status: 'active' }, localStorage);
    return participant;
  };
  return { owner, guardian: add('Guardian', 'adult'), dependent: add('Young helper', 'dependent'), employee: add('Employee', 'employee'), volunteer: add('Volunteer', 'volunteer'), contractor: add('Contractor', 'contractor'), otherManager: add('Other manager', 'adult') };
}

describe('Identity relationship authority', () => {
  it('creates stable guardian and workforce links without changing participant types or permission roles', () => {
    const { owner, guardian, dependent, employee } = setup();
    const guardianLink = createRelationship({ actorId: owner.id, kind: 'guardian-dependent', supervisorId: guardian.id, subjectId: dependent.id, reason: 'Guardian confirmed' }, localStorage);
    const managerLink = createRelationship({ actorId: owner.id, kind: 'manager-employee', supervisorId: owner.id, subjectId: employee.id, reason: 'Work assignment manager' }, localStorage);
    expect(guardianLink.id).toMatch(/^relationship:/);
    expect(managerLink.id).not.toBe(guardianLink.id);
    expect(getIdentityParticipant(dependent.id, localStorage).type).toBe('dependent');
    expect(getIdentityParticipant(employee.id, localStorage).type).toBe('employee');
    expect(loadRelationshipState(localStorage).relationships[guardianLink.id].id).toBe(guardianLink.id);
    expect(listRelationships(localStorage)).toHaveLength(2);
  });

  it('returns structured conflicts for duplicate, ambiguous, cyclic, and incompatible relationships', () => {
    const { owner, guardian, dependent, employee, otherManager } = setup();
    createRelationship({ actorId: owner.id, kind: 'manager-employee', supervisorId: owner.id, subjectId: employee.id, reason: 'Primary manager' }, localStorage);
    const duplicate = () => createRelationship({ actorId: owner.id, kind: 'manager-employee', supervisorId: owner.id, subjectId: employee.id, reason: 'Duplicate' }, localStorage);
    const ambiguous = () => createRelationship({ actorId: owner.id, kind: 'manager-employee', supervisorId: otherManager.id, subjectId: employee.id, reason: 'Second manager' }, localStorage);
    const incompatible = () => createRelationship({ actorId: owner.id, kind: 'guardian-dependent', supervisorId: guardian.id, subjectId: employee.id, reason: 'Wrong type' }, localStorage);
    expect(duplicate).toThrow(RelationshipValidationError);
    try { duplicate(); } catch (error) { expect(error).toMatchObject({ code: 'duplicate-relationship' }); }
    try { ambiguous(); } catch (error) { expect(error).toMatchObject({ code: 'ambiguous-relationship' }); }
    try { incompatible(); } catch (error) { expect(error).toMatchObject({ code: 'incompatible-types' }); }
    const guardianLink = createRelationship({ actorId: owner.id, kind: 'guardian-dependent', supervisorId: guardian.id, subjectId: dependent.id, reason: 'Guardian' }, localStorage);
    expect(() => createRelationship({ actorId: owner.id, kind: 'manager-temporary-helper', supervisorId: dependent.id, subjectId: guardian.id, reason: 'Cycle' }, localStorage)).toThrow(/incompatible|cycle/);
    expect(guardianLink.status).toBe('active');
  });

  it('preserves immutable relationship snapshots through restrictions and ending', () => {
    const { owner, employee } = setup();
    const relationship = createRelationship({ actorId: owner.id, kind: 'manager-employee', supervisorId: owner.id, subjectId: employee.id, reason: 'Started work' }, localStorage);
    updateRelationship(relationship.id, { restrictions: { blockedModuleIds: ['financial'], maximumRisk: 'elevated' }, reason: 'Safety review' }, owner.id, localStorage);
    const ended = endRelationship(relationship.id, owner.id, 'Contract completed', localStorage);
    expect(ended.status).toBe('ended');
    expect(ended.history.map(item => [item.action, item.reason])).toEqual([['created', 'Started work'], ['updated', 'Safety review'], ['ended', 'Contract completed']]);
    expect(ended.history[0].restrictions.blockedModuleIds).toEqual([]);
    expect(ended.history[1].restrictions.blockedModuleIds).toEqual(['financial']);
    expect(loadRelationshipState(localStorage).relationshipAudit).toHaveLength(3);
  });
});

describe('shared assignment eligibility', () => {
  it('requires configured guardian approval and age rules for dependents', () => {
    const { owner, guardian, dependent } = setup();
    createRelationship({ actorId: owner.id, kind: 'guardian-dependent', supervisorId: guardian.id, subjectId: dependent.id, reason: 'Guardian' }, localStorage);
    saveIdentityProfile(dependent.id, { birthDate: '2014-07-21', sex: null }, localStorage);
    const request = { assigneeId: dependent.id, assignerId: owner.id, moduleId: 'garden', categoryId: 'watering', visibility: 'assigned' as const, risk: 'elevated' as const, asOfDate: '2026-07-20' };
    expect(assignmentEligibility(request, localStorage)).toMatchObject({ ok: false, code: 'guardian-approval-required' });
    expect(assignmentEligibility({ ...request, guardianApproved: true }, localStorage)).toMatchObject({ ok: false, code: 'age-restricted' });
    updateAssignmentSafetyPolicy({ minimumAgeByRisk: { elevated: 11 } }, owner.id, 'Farm-specific youth safety review', localStorage);
    expect(assignmentEligibility({ ...request, guardianApproved: true }, localStorage)).toMatchObject({ ok: true, supervisorIds: [guardian.id], safetySnapshot: { age: 11, minimumAge: 11 } });
    expect(assignmentEligibility({ ...request, assignerId: guardian.id }, localStorage).ok).toBe(true);
  });

  it('requires manager relationships, scoped visibility, safety, and explicit restrictions for workforce', () => {
    const { owner, employee } = setup();
    expect(assignmentEligibility({ assigneeId: employee.id, assignerId: owner.id, moduleId: 'property', categoryId: 'maintenance', visibility: 'assigned', risk: 'routine', asOfDate: '2026-07-20' }, localStorage)).toMatchObject({ ok: false, code: 'relationship-required' });
    const relationship = createRelationship({ actorId: owner.id, kind: 'manager-employee', supervisorId: owner.id, subjectId: employee.id, restrictions: { blockedCategoryIds: ['chemicals'], maximumRisk: 'elevated', requiresDirectSupervision: true }, reason: 'Property manager' }, localStorage);
    const base = { assigneeId: employee.id, assignerId: owner.id, moduleId: 'property', categoryId: 'maintenance', visibility: 'assigned' as const, risk: 'routine' as const, asOfDate: '2026-07-20' };
    expect(assignmentEligibility({ ...base, visibility: 'household' }, localStorage)).toMatchObject({ ok: false, code: 'visibility-restricted' });
    expect(assignmentEligibility({ ...base, categoryId: 'chemicals' }, localStorage)).toMatchObject({ ok: false, code: 'category-restricted' });
    expect(assignmentEligibility(base, localStorage)).toMatchObject({ ok: false, code: 'supervision-required' });
    expect(assignmentEligibility({ ...base, directSupervision: true }, localStorage)).toMatchObject({ ok: true, supervisorIds: [owner.id] });
    updateRelationship(relationship.id, { restrictions: { maximumRisk: 'routine', requiresDirectSupervision: false }, reason: 'Updated limits' }, owner.id, localStorage);
    expect(assignmentEligibility({ ...base, risk: 'elevated' }, localStorage)).toMatchObject({ ok: false, code: 'risk-restricted' });
  });

  it('supports configured temporary-helper relationships without adding an HR participant type', () => {
    const { owner, volunteer } = setup();
    const helper = createRelationship({ actorId: owner.id, kind: 'manager-temporary-helper', supervisorId: owner.id, subjectId: volunteer.id, reason: 'Harvest day' }, localStorage);
    expect(helper.kind).toBe('manager-temporary-helper');
    expect(getIdentityParticipant(volunteer.id, localStorage).type).toBe('volunteer');
    endRelationship(helper.id, owner.id, 'Shift ended', localStorage);
    updateAssignmentSafetyPolicy({ temporaryHelpersAllowed: false }, owner.id, 'Temporary program paused', localStorage);
    expect(() => createRelationship({ actorId: owner.id, kind: 'manager-temporary-helper', supervisorId: owner.id, subjectId: volunteer.id, reason: 'Not allowed' }, localStorage)).toThrow(/disabled/);
  });
});

describe('relationship privacy boundaries', () => {
  it('reveals sensitive profile and emergency fields only through configured active relationships', () => {
    const { owner, guardian, dependent, otherManager } = setup();
    saveIdentityProfile(dependent.id, { birthDate: '2014-07-21', sex: 'prefer-not', emergencyContact: 'Private guardian number' }, localStorage);
    const relationship = createRelationship({ actorId: owner.id, kind: 'guardian-dependent', supervisorId: guardian.id, subjectId: dependent.id, reason: 'Guardian', privacy: { profileVisibility: 'guardians', emergencyContactVisibility: 'guardians' } }, localStorage);
    expect(privacySafeParticipantProfile(dependent.id, guardian.id, localStorage)).toMatchObject({ birthDate: '2014-07-21', emergencyContact: 'Private guardian number' });
    expect(privacySafeParticipantProfile(dependent.id, otherManager.id, localStorage)).toEqual(expect.objectContaining({ id: dependent.id, accountLinked: false }));
    expect(privacySafeParticipantProfile(dependent.id, otherManager.id, localStorage)).not.toHaveProperty('birthDate');
    expect(privacySafeParticipantProfile(dependent.id, otherManager.id, localStorage)).not.toHaveProperty('emergencyContact');
    endRelationship(relationship.id, owner.id, 'Guardianship ended', localStorage);
    expect(privacySafeParticipantProfile(dependent.id, guardian.id, localStorage)).not.toHaveProperty('emergencyContact');
  });
});

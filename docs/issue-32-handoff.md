# Issue #32 handoff: Identity relationships and assignment eligibility

## Delivered authority

Guardian/dependent and manager/workforce relationships are stored as the `relationshipState` extension inside the existing `hearthland.identity.v1` document. No participant, membership, authorization, Task, Calendar, or module-specific identity authority was added.

`src/relationshipModel.ts` provides:

- stable guardian, employee, volunteer, contractor, and temporary-helper relationship IDs;
- active/inactive/ended lifecycle with immutable participant/type/restriction/privacy snapshots;
- structured duplicate, ambiguous, cyclic, incompatible, inactive, and policy conflicts;
- farm-configurable age/risk, guardian-approval, workforce-visibility, and temporary-helper safety rules;
- one shared assignment eligibility decision for Tasks and future modules;
- privacy-filtered profile/emergency-contact reads based on active relationship rules;
- relationship and safety-policy audit facts.

Participant type remains descriptive Identity state. Permission roles/grants remain in the shared authorization authority. Membership remains the farm participation boundary.

## Validation contract

The focused suite proves:

- relationships persist without replacing participant IDs/types;
- invalid and ambiguous relationships return stable conflict codes;
- history snapshots preserve the values in effect at each change;
- dependents require configured guardian approval and farm-specific age rules;
- workforce requires the matching manager link, allowed visibility, and safety/restriction compliance;
- temporary-helper status does not create an HR/payroll participant type;
- sensitive profile/contact data disappears when the permitting relationship ends.

## Structured handoff to #33

Issue #33 should consume these services in the mobile user-management UI:

1. list and edit relationships through `listRelationships`, `createRelationship`, `updateRelationship`, and `endRelationship`;
2. show assignment/history state separately and preserve unavailable/inactive participants;
3. render profile fields only from `privacySafeParticipantProfile`;
4. expose safe relationship/audit facts without raw hidden profile values;
5. block new account links, relationship mutations, and sensitive actions during account-service outage while preserving cached display/history;
6. keep role/permission editing in `authorizationPolicy.ts` and participant lifecycle in `identityModel.ts`.

Payroll, benefits, messaging, timekeeping, and general HR records remain out of scope.

# Issue #34 Identity acceptance gate

- Gate status: passed on the cumulative Identity branch through #33
- Parent epic: #28
- Owner-authorized next story: #19
- Metadata note: #34 names #17, but the later explicit owner chain supersedes that transition.

## Acceptance scenarios

- Stable participant migration preserves existing Task assignee IDs and completion history byte-for-byte.
- Linking a local participant to an account preserves the participant ID, membership, and history and creates no account-ID participant duplicate.
- Participant and membership deactivate/reactivate cycles block new assignment while preserving completion history and scoped grants.
- Dependents require the configured guardian approval and age rules; unrelated viewers receive no sensitive profile fields.
- Workforce accounts can act on assigned work, cannot see household tasks, and receive no implicit Livestock health, Property financial, or Homeschool learner access.
- Account-service outages use cached Identity display without creating a fallback actor or overwriting a local suspension from a stale session.
- Settings management accepts canonical and previously stored module-prefixed grants.
- Foreign-farm grants and reads are denied.
- Sensitive profile, role, permission, and relationship changes remain auditable.
- Repeated initialization creates no duplicate participants, memberships, roles, or relationships.
- The mobile user-management surface has labeled form controls and named buttons; outage mutation controls are disabled.

## Defects fixed by the gate

- Local-to-account linking used account refresh logic that created a second participant before linking the original.
- Task operations synthesized a participant from a session and could attribute work to a fallback account ID.
- Task actor resolution did not map a linked account ID back to the canonical participant ID.
- Workforce participants could see household-visible tasks.
- Permission grants disagreed on setup versus module.setup naming and allowed callers to request a foreign farm scope.
- Outage roster refresh wrote stale session state back into Identity and could undo a local suspension.

## Exact validation

- npm run typecheck: passed.
- Identity hard-gate matrix: 9 files, 43 tests passed.
- Available Task/Calendar, Settings, Garden, and Livestock/Property adapter contracts: 11 files, 46 tests passed.
- No dedicated Livestock, Property, or Homeschool permission test files exist; their deny-by-default scopes are asserted in the Identity hard-gate matrix.
- Full npm test: 58 files, 248 tests passed.
- npm run build: passed.
- Existing non-blocking warnings: Vite large chunk warning and Vite Git metadata lookup warning caused by the worktree ownership mismatch.

## Handoff to #19

- Preserve the cumulative branch and issue-scoped commits.
- Re-fetch #19 before execution and treat the explicit owner chain as the transition authority.
- Do not transition to #17 or any issue outside the owner-authorized chain.

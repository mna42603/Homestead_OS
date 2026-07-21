# Issue #33 handoff to the Identity hard gate

- Story: #33 privacy-safe user management and outage workflows
- Cumulative base: #32 commit 06d75f2
- Next authorized story: #34

## Delivered boundaries

- identityManagementModel.ts composes the existing Identity, farm membership, authorization-policy, and relationship authorities. Its audit state is an extension of hearthland.identity.v1; it does not create another user store.
- A signed-in active owner/adult participant is the adult gate available in the current product. No independent PIN authority exists, so none is simulated.
- Account-service refreshes update cached account snapshots. During an outage, a cached signed-in manager can see the privacy-filtered roster and historical/assignable state, while account links and sensitive mutations are disabled.
- Local profiles, farm lifecycle/roles, scoped account permissions, and guardian/manager relationships remain distinct operations with audit entries.
- Linked account names/types stay account-service-owned. The current backend has create and deactivate endpoints but no edit/reactivate endpoint.

## #34 gate focus

- Exercise owner, adult manager, dependent, workforce, suspended/inactive, linked, and local-only personas.
- Verify birth date, sex, emergency contact, and audit data never render for unauthorized accounts.
- Verify a service outage preserves cached display and existing task references but cannot create accounts, links, permissions, memberships, relationships, or profile changes.
- Verify mobile layout and keyboard/button naming on setup/users.

## Checks for #33

- npm run typecheck
- focused Identity model and UI tests
- full npm test
- npm run build

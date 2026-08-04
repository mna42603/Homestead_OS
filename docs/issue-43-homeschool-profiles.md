# Issue #43: Local Homeschool profiles

Homeschool Phase 1 stores one household education profile and participant-linked learner profiles in the local `hearthland.homeschool.profiles.v1` document. The document is owned by the existing `homeschool` local data-platform authority and is versioned at schema 1.

- Learner profiles retain a stable profile ID and reference the existing identity participant ID; no participant identity is copied or invented.
- An active owner or adult can create and manage household and learner profiles. A learner can view only their own learner profile. An authorized helper requires a scoped existing policy grant for the particular Homeschool profile action.
- Profile changes append a private audit event that records the action and actor, without copying sensitive field values into the audit entry.
- Existing documents are normalized on load without writing a second migration result; the initial local document is created once and subsequent initialization is idempotent.
- The Homeschool module remains opt-in. The browser-local and hosted demos record it as explanatory and do not seed learner data, bypass local authentication, or imply cloud synchronization.

The default screen asks for only family goals and the linked participant when creating a learner. Grade, subjects, interests, accommodations, independence, and schedule constraints remain optional detail.
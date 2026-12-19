# Issue #46 — Homeschool school-year planning

Homeschool owns school years, terms, courses, units, and schedule-review metadata in its local, context-scoped planning document. Reusable resource metadata and learner-specific resource plans remain in their existing Homeschool authorities.

A schedule must be reviewed before it writes records. Acceptance materializes actionable sessions through the existing Task repository (and its linked schedule synchronization) and informational unit dates through the existing Calendar event repository. Each output has a deterministic Homeschool source, source record/routine IDs, occurrence ID, and deduplication key.

Accepting or replaying a reviewed schedule is idempotent. A family can reschedule an output; that marks its timing as a user override. Future replays retain that timing and preserve the existing Task occurrence, completion history, and Calendar record instead of replacing them.

The visible Homeschool screen supports the seven schedule rhythms, school years, terms, family/multi-age grouping, independent or parent-led courses, unit targets/sessions, review-before-create, and safe rescheduling.
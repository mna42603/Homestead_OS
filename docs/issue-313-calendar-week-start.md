# Issue 313: farm-level Calendar week-start preference

The Calendar has one persisted, farm-level `First day of Calendar week` preference in global Settings. It supports Saturday through Friday and defaults to Monday, preserving existing Calendar behavior for current farms.

## Behavior

- Calendar week labels and the seven visible day columns use one shared resolver.
- Changing the preference is visibly saved to the shared settings authority and waits for that authoritative write before confirming success.
- A production browser journey proves the setting is stored in one canonical settings record, survives a full reload, and changes only the displayed week ordering. Existing Task/Event dates and recurrence weekdays are unchanged.
- Calendar re-reads the preference after the data platform becomes ready, covering a settings save and an initial authority hydration.
- The browser migration ignores `homestead.walkthrough.v1`: it is local UI walkthrough progress, not farm data. This prevents an authenticated reload from pausing the migration for a non-authoritative key.

## Demo impact

Demo updated: the browser-local demo uses the same Settings control and shared Calendar resolver. The authoritative persistence journey is intentionally production-only because the demo keeps its data local and resettable.

## Validation

- Focused unit/component/migration tests: 4 files, 25 tests passed.
- Production persistence browser journey: passed, including reload and canonical-record uniqueness.
- Full automated suite: 166 files, 522 tests passed; network-boundary check passed.
- Typecheck and production build: passed.
- Production, demo, and hosted-demo browser matrix: recorded after the final commit validation.
- `git diff --check`: passed.
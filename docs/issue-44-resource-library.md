# Issue #44: Local Homeschool resource library

The Homeschool resource library stores stable `Resource` and `ResourceEdition` records in the existing local `homeschool` data owner at `hearthland.homeschool.resources.v1`.

- A family can immediately add an unknown resource with a title, kind, and inbox state. The supported states are considering, owned, using, paused, completed, rejected, and archived.
- Resource identity is separate from edition metadata so reusable details do not have to be copied into learner records or a universal catalog.
- Manual records, pasted descriptions, local-file references, and basic imports are supported as local intake paths. A local-file reference stores only the file name/reference—not the original file—and does not upload content.
- Pasted/basic-import text creates an idempotent review proposal. It does not become authoritative metadata or create a resource until a household manager accepts and can correct it.
- No OCR, barcode, catalog lookup, or network inference is offered because no approved local provider is configured for this scope. The screen makes no unsupported claim about those capabilities.
- Demo impact is explanatory only: the demo does not seed learner or curriculum records and does not bypass local participant authorization.
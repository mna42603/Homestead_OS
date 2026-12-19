# Issue 320 — individual Livestock intake

The **Add one animal** workflow keeps the default path to a working label and an enabled species. Optional identity, provenance, and care detail is in a disclosure so intake does not require inventing missing facts.

- Breed may be selected from the species-specific catalog, marked mixed or unknown, or saved as a local Other/not listed description. Local descriptions never modify the shared breed catalog.
- Birth data stores exact, estimated, date-range, or unknown precision.
- Origin preserves a snapshot for farm-born, purchased, auction, rescue/transfer, other, or unknown intake. Farm-born records require a birth/hatch reference; acquired records require an acquisition date.
- Identifiers support type, value, color, issuing context, active/replaced/lost lifecycle, and optional effective dates. Active duplicates are rejected only within the same type and issuing context.
- The stable animal ID remains independent from the display tag, name, and other identifiers. Existing historical records remain readable without migration.
- **Save and add another** persists the current individual and resets the same form for rapid sequential intake.

Demo impact: **Demo updated.** The production, local demo, and hosted-demo bundles use the same page and shared local data contract; the hosted demo remains synthetic/browser-local.
# Issue 321 — staged bulk Livestock acquisition

**Add group** now records an acquisition as one group-managed, ledger-backed record. The default workflow preserves a truthful count and source without forcing an individual record for every animal.

- The group records acquisition date, origin, immutable source snapshot, status, location, purpose, sex distribution, age range, and a catalog/mixed/unknown/local-other breed state.
- An optional tag range has prefix, numeric start/end, padding, color, and issuing context. It is previewed and checked against active identifiers in the same scope before save.
- A range remains evidence only: no individual animals are created automatically. Users promote an individual deliberately later, which uses the shared identity contract and one immutable `promotion` count adjustment.
- Group cards expose whether staged identification is group-managed or provisional and list the next identification follow-ups.
- Existing transfer, split, merge, sale/removal, mortality, and correction operations remain the sole count-history authority.

Demo impact: **Demo updated.** Production, local demo, and hosted demo share the group intake UI and data contract; hosted demo retains synthetic browser-local data.
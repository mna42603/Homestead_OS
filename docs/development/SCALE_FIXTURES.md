# Realistic ten-year farm fixtures

SCALE-01 (`#331`) builds isolated synthetic farms for capacity work. The generator never opens a database or network. Seeding writes only through the existing data-platform, inventory, and document authorities.

## Profiles

| Profile | Aliases | Domain observations | Animals | Garden sections | Years |
| --- | --- | ---: | ---: | ---: | ---: |
| `smoke` | — | 1,000 | 50 | 10 | 10 |
| `100k` | `large` | 100,000 | 5,000 | 1,000 | 10 |
| `1m` | `stress` | 1,000,000 | 5,000 | 1,000 | 10 |

Each profile uses a fixed seed so totals and generated payloads are reproducible. The mix includes seasonal crop plans, harvests, animal care history and routines, breeding, health, maintenance, inventory, expenses, documents, and linked Tasks, Schedules, and Calendar Events. Derived work records are counted in addition to the business-observation target.

`100k` and `1m` use the planning scale from [PERFORMANCE_SCALE_REVIEW_2026-09-18.md](PERFORMANCE_SCALE_REVIEW_2026-09-18.md): 5,000 animal identities and 1,000 garden sections across ten years. `smoke` keeps the same domain mix at a size that stays fast in CI.

## Separate counts

`inspectFixture()` reports these independently:

- domain observations
- database rows after Garden document partitioning
- immutable revisions, one per initial stored row
- embedded document sizes for Garden records, growing areas, and maintenance
- attachment bytes and document counts

Attachment volume for 1 GB / 10 GB storage tests remains SCALE-03. These fixtures attach small synthetic inspection notes only.

## Isolation and safety

Seeding refuses:

- any directory that is not `artifacts/scale-<32 hex>`
- production or QA path markers
- a configured data directory or database outside the isolated fixture root
- an already seeded fixture, copied query fixture, or non-synthetic `fixture.json`
- a farm that already has an owner or existing records

Disk preflight requires free space above `max(2 GiB, 12 × (payload bytes + attachment bytes))` so the database, revisions, operations, and recovery copies fit.

## Commands

Inspect scaling math or a generated profile:

```powershell
node .\scripts\scale-farm-fixture.mjs --inspect smoke
node .\scripts\scale-farm-fixture.mjs --inspect 100k --stored
node .\scripts\scale-farm-fixture.mjs --inspect 1m
```

`--inspect 1m` reports planned totals without materializing one million observations. Pass `--generate` only for an isolated operator measurement.

Create and seed a fresh isolated farm after building the API and UI:

```powershell
powershell -ExecutionPolicy Bypass -File .\scripts\test-scale-farm.ps1 -Profile smoke
```

Use `-Profile 100k` or `-Profile 1m` for the larger farms. The script creates a new `artifacts/scale-<id>` directory, starts a loopback API against that directory, and seeds only that installation.

## Automated checks

```powershell
node --test scripts/scale-farm-fixture.check.mjs
```

The checks cover deterministic smoke generation, separate count reporting, Task/Schedule/Event link integrity, disk preflight, refusal of non-isolated or existing production/QA targets, and `100k`/`1m` scaling math. CI generates the smoke corpus and the stored `100k` fragments; it does not persist a million-observation farm.

## Limitations

These fixtures are synthetic capacity inputs. They do not replace module UAT, concurrency, backup/restore, attachment-volume, or physical-device acceptance. Do not seed a household production farm or an existing QA installation.

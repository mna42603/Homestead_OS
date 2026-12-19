# Architecture decision index

| ADR | Status | Owner | Replaces | Review trigger |
| --- | --- | --- | --- | --- |
| ADR-0001 runtime topology | accepted | Architecture | none | listener, authority, packaging, sync, update changes |
| ADR-0002 application contracts | accepted | Application | none | port, command/query, policy, adapter changes |
| ADR-0003 transactions/concurrency | accepted | Data platform | none | transactions, jobs, migration, conflict changes |
| ADR-0004 external adapters | accepted | External services | none | provider, consent, runtime or credential changes |

New architecture decisions use `docs/architecture/ADR-XXXX-title.md`, declare status, owner, dependencies, replaced decisions, compatibility impact, and test evidence. Exceptions require a rationale, accountable owner, expiry date, and follow-up GitHub issue; expired exceptions block the architecture gate.
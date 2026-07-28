# Canonical values, units, and time semantics v1

Status: implementation closeout for #256

## Authoritative contract

- Measurements retain their entered `value`, `unit`, explicit `dimension`, and a normalized value in the configured base unit. Display conversion is derived and uses deterministic rounding; a formatted value is never authoritative.
- Money remains integer minor units plus an ISO currency code in the admitted Property/export records. The initial UI is English/U.S.-oriented; no display string is used as a value contract.
- A calendar plan date is `YYYY-MM-DD` local date-only. Garden frost, planting, all-day, and recurrence calculations use date-only arithmetic and never round-trip through a UTC timestamp.
- Timed Task, Schedule, and Calendar records retain an IANA time-zone identifier. Existing records migrate idempotently to the running installation's valid IANA zone, preserving their stored wall-date/time rather than shifting them.
- Historical audit and completion timestamps remain RFC 3339 instants. They are not repurposed as planned dates.
- Postal code and full address are location inputs. The UI does not use a U.S. label as internal identity; U.S.-specific hardiness/map providers remain explicitly disclosed provider capabilities.

## V1 evidence matrix

| Concern | V1 implementation/evidence |
| --- | --- |
| Garden measurements | `agricultureMeasurements` stores explicit dimensions and normalized canonical values; conversion/rounding tests cover metric/customary and Celsius/Fahrenheit. |
| Garden climate/season | `gardenTiming` uses UTC serial arithmetic only for local date-only values and has DST, hemisphere, frost, override, and unknown-assumption coverage. |
| Tasks/Calendar/maintenance recurrence | `scheduling.nextOccurrence` uses local date-only arithmetic and validates DST-boundary and month-end recurrence. Task, Schedule, and Calendar migrations add a persisted IANA zone without rewriting existing dates. |
| Weather and setup | Weather persists selected display units and provider timestamps; Setup and Weather accept postal code or full address and label U.S.-specific provider behavior honestly. |
| Backup/export/audit | Backup manifests, exports, audit facts, and history preserve ISO/RFC 3339 timestamps; financial source values use integer minor units and currency code. |

Full translation, country-specific address forms, and broad multi-currency business UX remain post-V1 per #158.

# Livestock, Garden, and Property progressive disclosure

Issue #387 simplifies the three farm modules around one calm pattern: a short header, two everyday actions, filter pills, one list, and a collapsed disclosure that keeps every existing panel reachable.

## What changed

- Livestock is titled **Animals**. Log care and Add animal are the everyday actions. Individuals and groups share one list. Groups, housing, health, breeding, production, routines, and settings stay under **More for animals**.
- Garden is titled **Garden**. Plant something and Log note are the everyday actions. Active plantings and the next garden tasks stay on the main view. Tapping a planting opens its plan review. Beds, frost dates, planner tools, pests, the plant library, and the catalog stay under **Beds, seasons & planning**.
- Property is titled **Property**. Log expense and Add item are the everyday actions. Places, gear, and expenses share one list. `#property`, `#property/assets`, and `#property/expenses` still preselect the matching pill. Accountant package, receipts, archived items, and land settings stay under **Year-end & reports**.

## Guardrails

- No schema migrations. Existing records, optional fields, and permission checks remain in place.
- Hidden optional fields keep the same defaults as the previous forms.
- Expense Save confirms the record directly. The extra confirmation checkbox is gone.
- Add item opens on the first click from `#property`.

## Related fixes

- #379: Property Add item no longer changes the route before opening the sheet, so the first click opens it.
- #380: Livestock routine and breeding validation messages use the visible field labels.
- #386: Livestock health Save can use Symptoms for a symptoms/observation record, and the form explains when Save is blocked.

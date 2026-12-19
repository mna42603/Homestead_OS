-- PERF-03: measured on a disposable 100k-observation fixture copy.
-- Current Tasks: skip completed history while preserving every unfinished overdue row.
CREATE INDEX data_records_current_tasks_page_idx
ON data_records(farm_context_id, owner, status, id)
WHERE owner = 'tasks' AND status = 'active'
  AND COALESCE(json_extract(payload_json, '$.archived'), 0) = 0
  AND COALESCE(json_extract(payload_json, '$.status'),
      CASE WHEN json_extract(payload_json, '$.done') = 1 THEN 'completed' ELSE 'open' END)
      NOT IN ('completed', 'cancelled', 'archived');

-- Calendar: evaluate date/series predicates from the index before reading payloads.
-- Keep ID ordering for stable cursors, including recurring anchors and overlapping events.
CREATE INDEX data_records_calendar_window_page_idx
ON data_records(farm_context_id, owner, status, id,
  json_extract(payload_json, '$.startDate'),
  COALESCE(json_extract(payload_json, '$.recurrence'), 'none'),
  MAX(COALESCE(json_extract(payload_json, '$.startDate'), ''),
      COALESCE(json_extract(payload_json, '$.endDate'), '')))
WHERE owner = 'calendar' AND status = 'active'
  AND COALESCE(json_extract(payload_json, '$.archived'), 0) = 0;

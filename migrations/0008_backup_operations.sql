PRAGMA foreign_keys = ON;

CREATE TABLE backup_policies (
    id TEXT PRIMARY KEY NOT NULL,
    farm_context_id TEXT NOT NULL REFERENCES farm_contexts(id) ON DELETE RESTRICT,
    destination_id TEXT NOT NULL REFERENCES backup_destinations(id) ON DELETE RESTRICT,
    label TEXT NOT NULL,
    cadence TEXT NOT NULL CHECK (cadence IN ('manual', 'daily', 'weekly', 'on-exit')),
    local_time TEXT NOT NULL DEFAULT '02:00',
    weekday INTEGER CHECK (weekday IS NULL OR weekday BETWEEN 1 AND 7),
    timezone_offset_minutes INTEGER NOT NULL DEFAULT 0 CHECK (timezone_offset_minutes BETWEEN -840 AND 840),
    keep_last INTEGER NOT NULL DEFAULT 5 CHECK (keep_last BETWEEN 1 AND 100),
    tiered_retention INTEGER NOT NULL DEFAULT 1 CHECK (tiered_retention IN (0, 1)),
    enabled INTEGER NOT NULL DEFAULT 1 CHECK (enabled IN (0, 1)),
    last_evaluated_at TEXT,
    last_due_at TEXT,
    last_completed_at TEXT,
    created_by_user_id TEXT REFERENCES users(id) ON DELETE SET NULL,
    created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
    updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);
CREATE INDEX backup_policies_farm_idx ON backup_policies (farm_context_id, enabled, cadence);

CREATE TABLE backup_maintenance_operations (
    id TEXT PRIMARY KEY NOT NULL,
    farm_context_id TEXT NOT NULL REFERENCES farm_contexts(id) ON DELETE RESTRICT,
    kind TEXT NOT NULL CHECK (kind IN ('retention', 'repair', 'cleanup')),
    status TEXT NOT NULL CHECK (status IN ('previewed', 'complete', 'failed')),
    plan_json TEXT NOT NULL CHECK (json_valid(plan_json)),
    result_json TEXT CHECK (result_json IS NULL OR json_valid(result_json)),
    requested_by_user_id TEXT REFERENCES users(id) ON DELETE SET NULL,
    created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
    completed_at TEXT
);
CREATE INDEX backup_maintenance_history_idx ON backup_maintenance_operations (farm_context_id, created_at DESC);

ALTER TABLE backup_runs ADD COLUMN retention_state TEXT NOT NULL DEFAULT 'retained'
    CHECK (retention_state IN ('retained', 'pruned', 'missing'));
ALTER TABLE backup_runs ADD COLUMN pruned_at TEXT;

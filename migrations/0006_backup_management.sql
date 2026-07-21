PRAGMA foreign_keys = ON;

CREATE TABLE backup_destinations (
    id TEXT PRIMARY KEY NOT NULL,
    farm_context_id TEXT NOT NULL REFERENCES farm_contexts(id) ON DELETE RESTRICT,
    label TEXT NOT NULL,
    kind TEXT NOT NULL CHECK (kind IN ('folder', 'removable-drive', 'mounted-nas', 'cloud-sync-folder')),
    path TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'unknown' CHECK (status IN ('unknown', 'available', 'unavailable', 'low-space')),
    available_bytes INTEGER,
    last_checked_at TEXT,
    last_error TEXT,
    created_by_user_id TEXT REFERENCES users(id) ON DELETE SET NULL,
    created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
    updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
    UNIQUE (farm_context_id, path)
);
CREATE INDEX backup_destinations_farm_idx ON backup_destinations (farm_context_id, status, label);

CREATE TABLE backup_runs (
    id TEXT PRIMARY KEY NOT NULL,
    farm_context_id TEXT NOT NULL REFERENCES farm_contexts(id) ON DELETE RESTRICT,
    destination_id TEXT NOT NULL REFERENCES backup_destinations(id) ON DELETE RESTRICT,
    kind TEXT NOT NULL DEFAULT 'full' CHECK (kind IN ('full', 'incremental')),
    parent_backup_id TEXT,
    status TEXT NOT NULL CHECK (status IN ('planned', 'snapshotting', 'encrypting', 'finalizing', 'verifying', 'complete', 'cancelled', 'failed', 'interrupted')),
    progress_percent INTEGER NOT NULL DEFAULT 0 CHECK (progress_percent BETWEEN 0 AND 100),
    cancellation_requested INTEGER NOT NULL DEFAULT 0 CHECK (cancellation_requested IN (0, 1)),
    archive_path TEXT,
    manifest_json TEXT CHECK (manifest_json IS NULL OR json_valid(manifest_json)),
    error_code TEXT,
    error_message TEXT,
    created_by_user_id TEXT REFERENCES users(id) ON DELETE SET NULL,
    created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
    started_at TEXT,
    completed_at TEXT
);
CREATE INDEX backup_runs_farm_history_idx ON backup_runs (farm_context_id, created_at DESC, id);
CREATE INDEX backup_runs_active_idx ON backup_runs (farm_context_id, status, cancellation_requested);

PRAGMA foreign_keys = ON;

CREATE TABLE restore_runs (
    id TEXT PRIMARY KEY NOT NULL,
    requested_by_user_id TEXT REFERENCES users(id) ON DELETE SET NULL,
    source_archive_path TEXT NOT NULL,
    source_backup_id TEXT NOT NULL,
    source_installation_id TEXT NOT NULL,
    source_farm_context_id TEXT NOT NULL,
    mode TEXT NOT NULL CHECK (mode IN ('full', 'selected', 'new-installation')),
    selected_owners_json TEXT NOT NULL DEFAULT '[]' CHECK (json_valid(selected_owners_json)),
    status TEXT NOT NULL CHECK (status IN ('previewed', 'applying', 'complete', 'failed', 'rolled-back')),
    migration_from INTEGER NOT NULL,
    migration_to INTEGER NOT NULL,
    conflicts_json TEXT NOT NULL DEFAULT '[]' CHECK (json_valid(conflicts_json)),
    safety_backup_path TEXT,
    report_json TEXT CHECK (report_json IS NULL OR json_valid(report_json)),
    error_message TEXT,
    created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
    completed_at TEXT
);
CREATE INDEX restore_runs_history_idx ON restore_runs (created_at DESC, id);

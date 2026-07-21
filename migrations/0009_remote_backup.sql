PRAGMA foreign_keys = ON;

CREATE TABLE remote_backup_destinations (
    id TEXT PRIMARY KEY NOT NULL,
    farm_context_id TEXT NOT NULL REFERENCES farm_contexts(id) ON DELETE RESTRICT,
    label TEXT NOT NULL,
    adapter TEXT NOT NULL CHECK (adapter = 's3-compatible'),
    endpoint TEXT NOT NULL,
    region TEXT NOT NULL,
    bucket TEXT NOT NULL,
    prefix TEXT NOT NULL DEFAULT '',
    credential_reference TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'unknown' CHECK (status IN ('unknown', 'available', 'unavailable')),
    last_checked_at TEXT,
    last_error_code TEXT,
    created_by_user_id TEXT REFERENCES users(id) ON DELETE SET NULL,
    created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
    updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
    UNIQUE (farm_context_id, endpoint, bucket, prefix)
);

CREATE TABLE remote_backup_uploads (
    id TEXT PRIMARY KEY NOT NULL,
    farm_context_id TEXT NOT NULL REFERENCES farm_contexts(id) ON DELETE RESTRICT,
    destination_id TEXT NOT NULL REFERENCES remote_backup_destinations(id) ON DELETE RESTRICT,
    backup_run_id TEXT REFERENCES backup_runs(id) ON DELETE RESTRICT,
    archive_path TEXT NOT NULL,
    object_key TEXT NOT NULL,
    upload_id TEXT,
    status TEXT NOT NULL CHECK (status IN ('planned', 'uploading', 'verifying', 'complete', 'interrupted', 'failed')),
    local_sha256 TEXT NOT NULL,
    uploaded_parts_json TEXT NOT NULL DEFAULT '[]' CHECK (json_valid(uploaded_parts_json)),
    remote_etag TEXT,
    error_code TEXT,
    created_by_user_id TEXT REFERENCES users(id) ON DELETE SET NULL,
    created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
    updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
    completed_at TEXT,
    UNIQUE (destination_id, object_key, local_sha256)
);
CREATE INDEX remote_upload_resume_idx ON remote_backup_uploads (farm_context_id, destination_id, status, updated_at);

CREATE TABLE remote_backup_retention_operations (
    id TEXT PRIMARY KEY NOT NULL,
    farm_context_id TEXT NOT NULL REFERENCES farm_contexts(id) ON DELETE RESTRICT,
    destination_id TEXT NOT NULL REFERENCES remote_backup_destinations(id) ON DELETE RESTRICT,
    status TEXT NOT NULL CHECK (status IN ('previewed', 'complete', 'failed')),
    plan_json TEXT NOT NULL CHECK (json_valid(plan_json)),
    requested_by_user_id TEXT REFERENCES users(id) ON DELETE SET NULL,
    created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
    completed_at TEXT
);

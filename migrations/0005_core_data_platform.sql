PRAGMA foreign_keys = ON;

CREATE TABLE data_records (
    id TEXT PRIMARY KEY NOT NULL,
    farm_context_id TEXT NOT NULL REFERENCES farm_contexts(id) ON DELETE RESTRICT,
    owner TEXT NOT NULL,
    record_type TEXT NOT NULL,
    schema_version INTEGER NOT NULL CHECK (schema_version >= 1),
    record_version INTEGER NOT NULL DEFAULT 1 CHECK (record_version >= 1),
    status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'inactive', 'archived', 'deleted')),
    payload_json TEXT NOT NULL CHECK (json_valid(payload_json) AND json_type(payload_json) = 'object'),
    source_owner TEXT,
    source_record_id TEXT,
    source_routine_id TEXT,
    created_by_user_id TEXT REFERENCES users(id) ON DELETE SET NULL,
    updated_by_user_id TEXT REFERENCES users(id) ON DELETE SET NULL,
    created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
    updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
    deleted_at TEXT,
    UNIQUE (farm_context_id, owner, source_owner, source_record_id, source_routine_id)
);
CREATE INDEX data_records_owner_type_idx ON data_records (farm_context_id, owner, record_type, status, updated_at DESC, id);
CREATE INDEX data_records_source_idx ON data_records (farm_context_id, source_owner, source_record_id, source_routine_id);
CREATE INDEX data_records_updated_idx ON data_records (farm_context_id, updated_at, id);

CREATE TABLE data_record_history (
    history_id INTEGER PRIMARY KEY AUTOINCREMENT,
    record_id TEXT NOT NULL,
    farm_context_id TEXT NOT NULL,
    owner TEXT NOT NULL,
    record_type TEXT NOT NULL,
    record_version INTEGER NOT NULL,
    payload_json TEXT NOT NULL CHECK (json_valid(payload_json)),
    status TEXT NOT NULL,
    changed_by_user_id TEXT REFERENCES users(id) ON DELETE SET NULL,
    changed_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
    change_kind TEXT NOT NULL CHECK (change_kind IN ('create', 'update', 'delete', 'migration', 'repair'))
);
CREATE INDEX data_record_history_record_idx ON data_record_history (record_id, record_version);
CREATE INDEX data_record_history_farm_idx ON data_record_history (farm_context_id, changed_at, history_id);

CREATE TABLE data_operations (
    operation_id TEXT PRIMARY KEY NOT NULL,
    farm_context_id TEXT NOT NULL REFERENCES farm_contexts(id) ON DELETE RESTRICT,
    actor_user_id TEXT REFERENCES users(id) ON DELETE SET NULL,
    fingerprint TEXT NOT NULL,
    result_json TEXT NOT NULL CHECK (json_valid(result_json)),
    created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

CREATE TABLE change_journal (
    position INTEGER PRIMARY KEY AUTOINCREMENT,
    farm_context_id TEXT NOT NULL,
    operation_id TEXT NOT NULL,
    owner TEXT NOT NULL,
    record_type TEXT NOT NULL,
    record_id TEXT NOT NULL,
    record_version INTEGER NOT NULL,
    action TEXT NOT NULL CHECK (action IN ('create', 'update', 'delete', 'migration', 'repair')),
    changed_by_user_id TEXT REFERENCES users(id) ON DELETE SET NULL,
    changed_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
    UNIQUE (operation_id, record_id)
);
CREATE INDEX change_journal_farm_position_idx ON change_journal (farm_context_id, position);
CREATE INDEX change_journal_owner_position_idx ON change_journal (farm_context_id, owner, position);

CREATE TABLE journal_checkpoints (
    consumer_id TEXT NOT NULL,
    farm_context_id TEXT NOT NULL,
    position INTEGER NOT NULL DEFAULT 0 CHECK (position >= 0),
    updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
    PRIMARY KEY (consumer_id, farm_context_id)
);

CREATE TABLE browser_migration_runs (
    id TEXT PRIMARY KEY NOT NULL,
    farm_context_id TEXT NOT NULL REFERENCES farm_contexts(id) ON DELETE RESTRICT,
    source_kind TEXT NOT NULL DEFAULT 'browser-local-storage',
    source_version TEXT NOT NULL,
    state TEXT NOT NULL CHECK (state IN ('planned', 'running', 'completed', 'failed', 'blocked')),
    started_by_user_id TEXT REFERENCES users(id) ON DELETE SET NULL,
    started_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
    completed_at TEXT,
    error_code TEXT,
    error_message TEXT
);

CREATE TABLE browser_migration_items (
    run_id TEXT NOT NULL REFERENCES browser_migration_runs(id) ON DELETE CASCADE,
    farm_context_id TEXT NOT NULL REFERENCES farm_contexts(id) ON DELETE RESTRICT,
    storage_key TEXT NOT NULL,
    content_hash TEXT NOT NULL,
    authoritative_owner TEXT NOT NULL,
    record_count INTEGER NOT NULL DEFAULT 0 CHECK (record_count >= 0),
    imported_count INTEGER NOT NULL DEFAULT 0 CHECK (imported_count >= 0),
    state TEXT NOT NULL CHECK (state IN ('planned', 'imported', 'skipped', 'failed', 'unsupported')),
    error_message TEXT,
    PRIMARY KEY (run_id, storage_key),
    UNIQUE (farm_context_id, storage_key, content_hash)
);

CREATE TABLE attachment_metadata (
    id TEXT PRIMARY KEY NOT NULL,
    farm_context_id TEXT NOT NULL REFERENCES farm_contexts(id) ON DELETE RESTRICT,
    owner TEXT NOT NULL,
    record_id TEXT NOT NULL,
    file_name TEXT NOT NULL,
    media_type TEXT NOT NULL,
    byte_length INTEGER NOT NULL CHECK (byte_length >= 0),
    content_hash TEXT NOT NULL,
    relative_path TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'missing', 'quarantined', 'archived')),
    created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
    UNIQUE (farm_context_id, content_hash, relative_path)
);
CREATE INDEX attachment_record_idx ON attachment_metadata (farm_context_id, owner, record_id, status);

CREATE TABLE data_diagnostics (
    id TEXT PRIMARY KEY NOT NULL,
    farm_context_id TEXT,
    severity TEXT NOT NULL CHECK (severity IN ('info', 'warning', 'error', 'critical')),
    code TEXT NOT NULL,
    entity_type TEXT,
    entity_id TEXT,
    detail_json TEXT NOT NULL DEFAULT '{}' CHECK (json_valid(detail_json)),
    detected_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
    resolved_at TEXT,
    resolution TEXT
);
CREATE INDEX data_diagnostics_open_idx ON data_diagnostics (farm_context_id, resolved_at, severity, detected_at);

-- Accounts created after the context migration inherit the active farm atomically.
-- This keeps authorization attached to the same SQLite authority as identity.
CREATE TRIGGER users_default_context_membership AFTER INSERT ON users BEGIN
  INSERT OR IGNORE INTO context_memberships (id, user_id, farm_context_id, roles_json, status)
  SELECT
    'membership:' || NEW.id || ':' || farm_context_id,
    NEW.id,
    farm_context_id,
    CASE WHEN NEW.role = 'owner' THEN '["owner"]' WHEN NEW.role = 'parent' THEN '["manager"]' ELSE '["member"]' END,
    'active'
  FROM active_contexts
  LIMIT 1;
END;

CREATE TRIGGER data_records_history_insert AFTER INSERT ON data_records BEGIN
  INSERT INTO data_record_history (record_id, farm_context_id, owner, record_type, record_version, payload_json, status, changed_by_user_id, change_kind)
  VALUES (NEW.id, NEW.farm_context_id, NEW.owner, NEW.record_type, NEW.record_version, NEW.payload_json, NEW.status, NEW.updated_by_user_id, 'create');
END;

CREATE TRIGGER data_records_history_update AFTER UPDATE ON data_records BEGIN
  INSERT INTO data_record_history (record_id, farm_context_id, owner, record_type, record_version, payload_json, status, changed_by_user_id, change_kind)
  VALUES (NEW.id, NEW.farm_context_id, NEW.owner, NEW.record_type, NEW.record_version, NEW.payload_json, NEW.status, NEW.updated_by_user_id, CASE WHEN NEW.status = 'deleted' THEN 'delete' ELSE 'update' END);
END;

PRAGMA foreign_keys = ON;

CREATE TABLE document_blobs (
    content_hash TEXT PRIMARY KEY NOT NULL CHECK (length(content_hash) = 64),
    relative_path TEXT NOT NULL UNIQUE,
    media_type TEXT NOT NULL,
    byte_length INTEGER NOT NULL CHECK (byte_length >= 0),
    status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'missing', 'quarantined')),
    created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

CREATE TABLE documents (
    id TEXT PRIMARY KEY NOT NULL,
    farm_context_id TEXT NOT NULL REFERENCES farm_contexts(id) ON DELETE RESTRICT,
    privacy_class TEXT NOT NULL CHECK (privacy_class IN ('household', 'restricted')),
    category TEXT NOT NULL,
    safe_caption TEXT NOT NULL DEFAULT '',
    source_date TEXT,
    current_version INTEGER NOT NULL DEFAULT 1 CHECK (current_version >= 1),
    status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'archived', 'missing')),
    created_by_user_id TEXT REFERENCES users(id) ON DELETE SET NULL,
    created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
    archived_at TEXT
);
CREATE INDEX documents_farm_status_idx ON documents (farm_context_id, status, created_at DESC, id);

CREATE TABLE document_versions (
    document_id TEXT NOT NULL REFERENCES documents(id) ON DELETE RESTRICT,
    version INTEGER NOT NULL CHECK (version >= 1),
    content_hash TEXT NOT NULL REFERENCES document_blobs(content_hash) ON DELETE RESTRICT,
    file_name TEXT NOT NULL,
    media_type TEXT NOT NULL,
    byte_length INTEGER NOT NULL CHECK (byte_length >= 0),
    created_by_user_id TEXT REFERENCES users(id) ON DELETE SET NULL,
    created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
    PRIMARY KEY (document_id, version)
);

CREATE TABLE document_links (
    id TEXT PRIMARY KEY NOT NULL,
    document_id TEXT NOT NULL REFERENCES documents(id) ON DELETE RESTRICT,
    farm_context_id TEXT NOT NULL REFERENCES farm_contexts(id) ON DELETE RESTRICT,
    owner TEXT NOT NULL,
    record_id TEXT NOT NULL,
    link_snapshot_json TEXT NOT NULL DEFAULT '{}' CHECK (json_valid(link_snapshot_json)),
    status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'archived')),
    created_by_user_id TEXT REFERENCES users(id) ON DELETE SET NULL,
    created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
    archived_at TEXT,
    UNIQUE (document_id, owner, record_id, status)
);
CREATE INDEX document_links_record_idx ON document_links (farm_context_id, owner, record_id, status);

PRAGMA foreign_keys = ON;

CREATE TABLE security_events (
    id TEXT PRIMARY KEY NOT NULL,
    event_type TEXT NOT NULL,
    severity TEXT NOT NULL CHECK (severity IN ('info', 'warning', 'high', 'critical')),
    actor_user_id TEXT REFERENCES users(id) ON DELETE SET NULL,
    session_id TEXT,
    source TEXT NOT NULL DEFAULT 'local-api',
    correlation_id TEXT,
    outcome TEXT NOT NULL CHECK (outcome IN ('success', 'denied', 'failed')),
    safe_metadata_json TEXT NOT NULL DEFAULT '{}' CHECK (json_valid(safe_metadata_json)),
    occurred_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);
CREATE INDEX security_events_review_idx ON security_events (occurred_at DESC, severity, event_type);
CREATE INDEX security_events_actor_idx ON security_events (actor_user_id, occurred_at DESC);

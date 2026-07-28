PRAGMA foreign_keys = ON;

ALTER TABLE user_sessions ADD COLUMN session_id TEXT;
ALTER TABLE user_sessions ADD COLUMN last_seen_at TEXT;
ALTER TABLE user_sessions ADD COLUMN elevated_until TEXT;

UPDATE user_sessions
SET session_id = lower(hex(randomblob(16))),
    last_seen_at = created_at
WHERE session_id IS NULL;

CREATE UNIQUE INDEX user_sessions_session_id_idx ON user_sessions (session_id);
CREATE INDEX user_sessions_last_seen_idx ON user_sessions (user_id, last_seen_at);

CREATE TABLE auth_login_attempts (
    username_hash TEXT PRIMARY KEY NOT NULL,
    failed_attempts INTEGER NOT NULL DEFAULT 0 CHECK (failed_attempts >= 0),
    locked_until TEXT,
    updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

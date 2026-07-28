PRAGMA foreign_keys = ON;

CREATE TABLE weather_credential_references (
    provider TEXT PRIMARY KEY NOT NULL,
    credential_reference TEXT NOT NULL,
    updated_by_user_id TEXT NOT NULL REFERENCES users(id),
    updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

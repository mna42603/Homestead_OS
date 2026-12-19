CREATE TABLE owner_recovery_keys (
    user_id TEXT PRIMARY KEY NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    key_hash TEXT UNIQUE NOT NULL,
    created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);
CREATE TRIGGER invalidate_owner_recovery_key
AFTER UPDATE OF password_hash, active, role ON users
BEGIN
    DELETE FROM owner_recovery_keys WHERE user_id = NEW.id;
END;

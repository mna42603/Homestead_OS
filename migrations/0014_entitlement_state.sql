CREATE TABLE entitlement_state (
    singleton INTEGER PRIMARY KEY CHECK (singleton = 1),
    entitlement_reference TEXT NOT NULL,
    entitlement_id TEXT NOT NULL,
    license_id TEXT NOT NULL,
    installation_id TEXT NOT NULL,
    farm_id TEXT NOT NULL,
    major_version INTEGER NOT NULL,
    coverage_ends_at TEXT NOT NULL,
    status TEXT NOT NULL CHECK (status IN ('current','expired','invalid-recovery')),
    last_verified_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
    updated_by_user_id TEXT REFERENCES users(id) ON DELETE SET NULL
);
CREATE TABLE entitlement_audit (
    id TEXT PRIMARY KEY NOT NULL,
    action TEXT NOT NULL CHECK (action IN ('imported','rejected','transfer-requested','recovery-requested')),
    entitlement_id TEXT,
    actor_user_id TEXT REFERENCES users(id) ON DELETE SET NULL,
    safe_outcome TEXT NOT NULL,
    occurred_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE INDEX entitlement_audit_occurred_idx ON entitlement_audit(occurred_at DESC);
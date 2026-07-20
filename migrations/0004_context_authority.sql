PRAGMA foreign_keys = ON;

CREATE TABLE installations (
    id TEXT PRIMARY KEY NOT NULL CHECK (length(id) >= 8 AND id NOT IN ('local', 'demo')),
    label TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'archived')),
    created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
    archived_at TEXT
);

CREATE TABLE households (
    id TEXT PRIMARY KEY NOT NULL CHECK (length(id) >= 8 AND id NOT IN ('local', 'demo')),
    installation_id TEXT NOT NULL REFERENCES installations(id) ON DELETE RESTRICT,
    name TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'archived')),
    created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
    archived_at TEXT
);

CREATE TABLE farm_contexts (
    id TEXT PRIMARY KEY NOT NULL CHECK (length(id) >= 8 AND id NOT IN ('local', 'demo')),
    household_id TEXT NOT NULL REFERENCES households(id) ON DELETE RESTRICT,
    name TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'archived')),
    created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
    archived_at TEXT
);

CREATE TABLE properties (
    id TEXT PRIMARY KEY NOT NULL CHECK (length(id) >= 8 AND id NOT IN ('local', 'demo')),
    farm_context_id TEXT NOT NULL REFERENCES farm_contexts(id) ON DELETE RESTRICT,
    name TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'archived')),
    created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
    archived_at TEXT
);

CREATE TABLE context_memberships (
    id TEXT PRIMARY KEY NOT NULL CHECK (length(id) >= 8 AND id NOT IN ('local', 'demo')),
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
    farm_context_id TEXT NOT NULL REFERENCES farm_contexts(id) ON DELETE RESTRICT,
    roles_json TEXT NOT NULL DEFAULT '[]' CHECK (json_valid(roles_json)),
    status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'archived')),
    created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
    archived_at TEXT,
    UNIQUE (user_id, farm_context_id)
);

CREATE TABLE active_contexts (
    installation_id TEXT PRIMARY KEY NOT NULL REFERENCES installations(id) ON DELETE CASCADE,
    farm_context_id TEXT NOT NULL REFERENCES farm_contexts(id) ON DELETE RESTRICT,
    selected_by_user_id TEXT REFERENCES users(id) ON DELETE SET NULL,
    selected_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

INSERT INTO installations (id, label)
VALUES ('installation:' || lower(hex(randomblob(16))), 'Primary installation');
INSERT INTO households (id, installation_id, name)
SELECT 'household:' || lower(hex(randomblob(16))), id, 'Household' FROM installations LIMIT 1;
INSERT INTO farm_contexts (id, household_id, name)
SELECT 'farm:' || lower(hex(randomblob(16))), id, 'Homestead' FROM households LIMIT 1;
INSERT INTO properties (id, farm_context_id, name)
SELECT 'property:' || lower(hex(randomblob(16))), id, 'Primary property' FROM farm_contexts LIMIT 1;
INSERT INTO active_contexts (installation_id, farm_context_id)
SELECT installations.id, farm_contexts.id FROM installations CROSS JOIN farm_contexts LIMIT 1;
INSERT INTO context_memberships (id, user_id, farm_context_id, roles_json)
SELECT 'membership:' || lower(hex(randomblob(16))), users.id, farm_contexts.id,
       CASE users.role WHEN 'owner' THEN '["owner"]' WHEN 'parent' THEN '["manager"]' ELSE '["member"]' END
FROM users CROSS JOIN farm_contexts;

CREATE INDEX households_installation_idx ON households (installation_id, status);
CREATE INDEX farm_contexts_household_idx ON farm_contexts (household_id, status);
CREATE INDEX properties_farm_idx ON properties (farm_context_id, status);
CREATE INDEX context_memberships_user_idx ON context_memberships (user_id, status);
CREATE INDEX context_memberships_farm_idx ON context_memberships (farm_context_id, status);

CREATE TABLE module_settings_scoped (
    module_id TEXT NOT NULL,
    farm_context_id TEXT NOT NULL REFERENCES farm_contexts(id) ON DELETE RESTRICT,
    enabled INTEGER NOT NULL DEFAULT 0,
    settings_json TEXT NOT NULL DEFAULT '{}',
    updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
    PRIMARY KEY (module_id, farm_context_id)
);
INSERT INTO module_settings_scoped (module_id, farm_context_id, enabled, settings_json, updated_at)
SELECT module_settings.module_id, farm_contexts.id, module_settings.enabled, module_settings.settings_json, module_settings.updated_at
FROM module_settings CROSS JOIN farm_contexts;
DROP TABLE module_settings;
ALTER TABLE module_settings_scoped RENAME TO module_settings;
CREATE INDEX module_settings_farm_idx ON module_settings (farm_context_id, enabled);

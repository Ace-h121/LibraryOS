package db

import "database/sql"

const schemaV1 = `
CREATE TABLE IF NOT EXISTS profile (
    id           INTEGER PRIMARY KEY CHECK (id = 1),
    display_name TEXT NOT NULL DEFAULT 'Reader',
    bio          TEXT NOT NULL DEFAULT '',
    avatar_path  TEXT NOT NULL DEFAULT '',
    created_at   DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at   DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);

INSERT OR IGNORE INTO profile (id, display_name, bio)
VALUES (1, 'Reader', 'Building an offline personal library.');

CREATE TABLE IF NOT EXISTS watched_folders (
    id           INTEGER PRIMARY KEY AUTOINCREMENT,
    path         TEXT NOT NULL UNIQUE,
    label        TEXT NOT NULL DEFAULT '',
    enabled      INTEGER NOT NULL DEFAULT 1,
    last_scanned DATETIME
);

CREATE TABLE IF NOT EXISTS items (
    id              TEXT PRIMARY KEY,
    title           TEXT NOT NULL,
    sort_title      TEXT NOT NULL,
    author          TEXT NOT NULL DEFAULT '',
    description     TEXT NOT NULL DEFAULT '',
    language        TEXT NOT NULL DEFAULT '',
    publisher       TEXT NOT NULL DEFAULT '',
    published_date  TEXT NOT NULL DEFAULT '',
    format          TEXT NOT NULL,
    mime_type       TEXT NOT NULL DEFAULT '',
    file_path       TEXT NOT NULL UNIQUE,
    storage_mode    TEXT NOT NULL DEFAULT 'reference',
    file_size       INTEGER NOT NULL DEFAULT 0,
    file_hash       TEXT NOT NULL DEFAULT '',
    cover_path      TEXT NOT NULL DEFAULT '',
    page_count      INTEGER NOT NULL DEFAULT 0,
    tags_json       TEXT NOT NULL DEFAULT '[]',
    metadata_json   TEXT NOT NULL DEFAULT '{}',
    missing         INTEGER NOT NULL DEFAULT 0,
    status          TEXT NOT NULL DEFAULT 'unstarted',
    progress_pct    REAL NOT NULL DEFAULT 0,
    progress_loc    TEXT NOT NULL DEFAULT '',
    rating          REAL,
    review_text     TEXT NOT NULL DEFAULT '',
    review_updated  DATETIME,
    last_opened_at  DATETIME,
    added_at        DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at      DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS collections (
    id          TEXT PRIMARY KEY,
    name        TEXT NOT NULL UNIQUE,
    description TEXT NOT NULL DEFAULT '',
    sort_order  INTEGER NOT NULL DEFAULT 0,
    created_at  DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS collection_items (
    collection_id TEXT NOT NULL REFERENCES collections(id) ON DELETE CASCADE,
    item_id       TEXT NOT NULL REFERENCES items(id) ON DELETE CASCADE,
    sort_order    INTEGER NOT NULL DEFAULT 0,
    PRIMARY KEY (collection_id, item_id)
);

CREATE TABLE IF NOT EXISTS settings (
    key   TEXT PRIMARY KEY,
    value TEXT NOT NULL
);

INSERT OR IGNORE INTO settings (key, value) VALUES
    ('default_import_mode', 'reference'),
    ('reader_theme', 'dark'),
    ('reader_font_size', '18'),
    ('reader_line_height', '1.65'),
    ('reader_font_family', 'serif');

CREATE INDEX IF NOT EXISTS idx_items_format ON items(format);
CREATE INDEX IF NOT EXISTS idx_items_status ON items(status);
CREATE INDEX IF NOT EXISTS idx_items_last_opened ON items(last_opened_at DESC);
CREATE INDEX IF NOT EXISTS idx_items_added ON items(added_at DESC);
CREATE INDEX IF NOT EXISTS idx_items_rating ON items(rating DESC);
CREATE INDEX IF NOT EXISTS idx_items_hash ON items(file_hash);
`

func migrate(conn *sql.DB) error {
	_, err := conn.Exec(schemaV1)
	return err
}

// SQLite schema. Every record has a UUID id, updated_at and deleted_at
// (tombstone) from day one so the Phase 4 encrypted sync needs no migration.
// Migrations run in order; PRAGMA user_version records how far we got.

export const MIGRATIONS: string[] = [
  `
  CREATE TABLE IF NOT EXISTS captures (
    id TEXT PRIMARY KEY NOT NULL,
    raw_text TEXT NOT NULL,
    source TEXT NOT NULL DEFAULT 'text',
    created_at TEXT NOT NULL,
    sorted INTEGER NOT NULL DEFAULT 0,
    last_error TEXT,
    updated_at TEXT NOT NULL,
    deleted_at TEXT
  );
  CREATE INDEX IF NOT EXISTS idx_captures_sorted ON captures(sorted, deleted_at);

  CREATE TABLE IF NOT EXISTS diary_entries (
    id TEXT PRIMARY KEY NOT NULL,
    capture_id TEXT,
    body TEXT NOT NULL,
    mood INTEGER,
    emotional INTEGER NOT NULL DEFAULT 0,
    place_name TEXT,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    deleted_at TEXT
  );
  CREATE INDEX IF NOT EXISTS idx_diary_created ON diary_entries(created_at);

  CREATE TABLE IF NOT EXISTS tasks (
    id TEXT PRIMARY KEY NOT NULL,
    capture_id TEXT,
    title TEXT NOT NULL,
    body TEXT,
    due_date TEXT,
    remind_at TEXT,
    done INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL,
    completed_at TEXT,
    updated_at TEXT NOT NULL,
    deleted_at TEXT
  );
  CREATE INDEX IF NOT EXISTS idx_tasks_done_due ON tasks(done, due_date);

  CREATE TABLE IF NOT EXISTS ideas (
    id TEXT PRIMARY KEY NOT NULL,
    capture_id TEXT,
    title TEXT NOT NULL,
    body TEXT,
    tags TEXT NOT NULL DEFAULT '[]',
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    deleted_at TEXT
  );

  CREATE TABLE IF NOT EXISTS events (
    id TEXT PRIMARY KEY NOT NULL,
    capture_id TEXT,
    title TEXT NOT NULL,
    body TEXT,
    start_at TEXT NOT NULL,
    end_at TEXT,
    remind_at TEXT,
    device_calendar_event_id TEXT,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    deleted_at TEXT
  );
  CREATE INDEX IF NOT EXISTS idx_events_start ON events(start_at);

  CREATE TABLE IF NOT EXISTS checklists (
    id TEXT PRIMARY KEY NOT NULL,
    name TEXT NOT NULL,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    deleted_at TEXT
  );

  CREATE TABLE IF NOT EXISTS checklist_items (
    id TEXT PRIMARY KEY NOT NULL,
    checklist_id TEXT NOT NULL,
    capture_id TEXT,
    text TEXT NOT NULL,
    done INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    deleted_at TEXT
  );
  CREATE INDEX IF NOT EXISTS idx_checklist_items_list ON checklist_items(checklist_id);

  CREATE TABLE IF NOT EXISTS weekly_summaries (
    id TEXT PRIMARY KEY NOT NULL,
    week_start TEXT NOT NULL,
    week_end TEXT NOT NULL,
    body TEXT NOT NULL,
    mood_average REAL,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    deleted_at TEXT
  );

  -- Items the sorter was not sure about (confidence < 0.6). They wait in
  -- Unsorted until the user confirms, edits or discards them.
  CREATE TABLE IF NOT EXISTS pending_items (
    id TEXT PRIMARY KEY NOT NULL,
    capture_id TEXT NOT NULL,
    payload TEXT NOT NULL,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    deleted_at TEXT
  );

  -- Non-secret preferences only. The API key lives in the secure keychain.
  CREATE TABLE IF NOT EXISTS settings (
    key TEXT PRIMARY KEY NOT NULL,
    value TEXT NOT NULL
  );
  `,
  // Phase 2: health signal collection.
  `
  CREATE TABLE IF NOT EXISTS health_signals (
    id TEXT PRIMARY KEY NOT NULL,
    capture_id TEXT,
    metric TEXT NOT NULL,
    value_number REAL,
    value_text TEXT,
    unit TEXT,
    details TEXT NOT NULL DEFAULT '{}',
    occurred_at TEXT NOT NULL,
    source TEXT NOT NULL,
    confidence REAL NOT NULL DEFAULT 1,
    confirmed INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    deleted_at TEXT
  );
  CREATE INDEX IF NOT EXISTS idx_health_signals_time ON health_signals(occurred_at);
  CREATE INDEX IF NOT EXISTS idx_health_signals_metric ON health_signals(metric, occurred_at);

  -- Goals, modules, preferences, check-in times and per-prompt skip counts.
  -- One row per setting (JSON value) so each can sync on its own later.
  CREATE TABLE IF NOT EXISTS health_settings (
    key TEXT PRIMARY KEY NOT NULL,
    value TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    deleted_at TEXT
  );
  `,
];

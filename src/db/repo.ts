// All reads and writes go through here. Deletes are soft (deleted_at), never
// hard, so sync can later propagate them as tombstones.
import { addDays, toLocalDate } from '../lib/dates';
import type { SortedItem } from '../lib/sortSchema';
import { uuid } from '../lib/uuid';
import { getDb, nowIso } from './db';

export type TableName =
  | 'captures'
  | 'diary_entries'
  | 'tasks'
  | 'ideas'
  | 'events'
  | 'checklists'
  | 'checklist_items'
  | 'pending_items'
  | 'health_signals';

const TABLES: TableName[] = [
  'captures', 'diary_entries', 'tasks', 'ideas', 'events', 'checklists', 'checklist_items', 'pending_items',
  'health_signals',
];
function assertTable(t: string): asserts t is TableName {
  if (!TABLES.includes(t as TableName)) throw new Error(`Unknown table ${t}`);
}

// ---------- types ----------

export type Capture = {
  id: string;
  raw_text: string;
  source: 'text' | 'voice';
  created_at: string;
  sorted: boolean;
  last_error: string | null;
};

export type DiaryEntry = {
  id: string;
  capture_id: string | null;
  body: string;
  mood: number | null;
  emotional: boolean;
  place_name: string | null;
  created_at: string;
  updated_at: string;
};

export type Task = {
  id: string;
  capture_id: string | null;
  title: string;
  body: string | null;
  due_date: string | null;
  remind_at: string | null;
  done: boolean;
  created_at: string;
  completed_at: string | null;
  updated_at: string;
};

export type Idea = {
  id: string;
  capture_id: string | null;
  title: string;
  body: string | null;
  tags: string[];
  created_at: string;
  updated_at: string;
};

export type CalEvent = {
  id: string;
  capture_id: string | null;
  title: string;
  body: string | null;
  start_at: string;
  end_at: string | null;
  remind_at: string | null;
  device_calendar_event_id: string | null;
  created_at: string;
  updated_at: string;
};

export type Checklist = { id: string; name: string; created_at: string; updated_at: string };
export type ChecklistItem = {
  id: string;
  checklist_id: string;
  capture_id: string | null;
  text: string;
  done: boolean;
  created_at: string;
  updated_at: string;
};

export type PendingItem = { id: string; capture_id: string; item: SortedItem; created_at: string };

// SQLite stores booleans as 0/1 and arrays as JSON text.
type Row = Record<string, unknown>;
const bool = (v: unknown) => v === 1 || v === true;
const tags = (v: unknown): string[] => {
  try {
    const t = JSON.parse(String(v ?? '[]'));
    return Array.isArray(t) ? t.map(String) : [];
  } catch {
    return [];
  }
};
const toCapture = (r: Row): Capture => ({ ...(r as Capture), sorted: bool(r.sorted) });
const toDiary = (r: Row): DiaryEntry => ({ ...(r as DiaryEntry), emotional: bool(r.emotional) });
const toTask = (r: Row): Task => ({ ...(r as Task), done: bool(r.done) });
const toIdea = (r: Row): Idea => ({ ...(r as Idea), tags: tags(r.tags) });
const toItem = (r: Row): ChecklistItem => ({ ...(r as ChecklistItem), done: bool(r.done) });

const like = (q: string) => `%${q.replace(/[%_\\]/g, (c) => `\\${c}`)}%`;

// ---------- generic ----------

export async function softDelete(table: TableName, id: string) {
  assertTable(table);
  const db = await getDb();
  const now = nowIso();
  await db.runAsync(`UPDATE ${table} SET deleted_at = ?, updated_at = ? WHERE id = ?`, now, now, id);
}

export async function restore(table: TableName, id: string) {
  assertTable(table);
  const db = await getDb();
  await db.runAsync(`UPDATE ${table} SET deleted_at = NULL, updated_at = ? WHERE id = ?`, nowIso(), id);
}

// ---------- captures ----------

export async function createCapture(raw_text: string, source: 'text' | 'voice'): Promise<Capture> {
  const db = await getDb();
  const now = nowIso();
  const c: Capture = { id: uuid(), raw_text, source, created_at: now, sorted: false, last_error: null };
  await db.runAsync(
    'INSERT INTO captures (id, raw_text, source, created_at, sorted, updated_at) VALUES (?, ?, ?, ?, 0, ?)',
    c.id, raw_text, source, now, now,
  );
  return c;
}

export async function getCapture(id: string): Promise<Capture | null> {
  const db = await getDb();
  const r = await db.getFirstAsync<Row>('SELECT * FROM captures WHERE id = ?', id);
  return r ? toCapture(r) : null;
}

export async function listUnsortedCaptures(): Promise<Capture[]> {
  const db = await getDb();
  const rows = await db.getAllAsync<Row>(
    'SELECT * FROM captures WHERE sorted = 0 AND deleted_at IS NULL ORDER BY created_at ASC',
  );
  return rows.map(toCapture);
}

export async function setCaptureSorted(id: string, sorted: boolean) {
  const db = await getDb();
  await db.runAsync(
    'UPDATE captures SET sorted = ?, last_error = NULL, updated_at = ? WHERE id = ?',
    sorted ? 1 : 0, nowIso(), id,
  );
}

export async function setCaptureError(id: string, message: string | null) {
  const db = await getDb();
  await db.runAsync('UPDATE captures SET last_error = ?, updated_at = ? WHERE id = ?', message, nowIso(), id);
}

// ---------- diary ----------

export async function listDiary(search = ''): Promise<DiaryEntry[]> {
  const db = await getDb();
  const rows = search.trim()
    ? await db.getAllAsync<Row>(
        "SELECT * FROM diary_entries WHERE deleted_at IS NULL AND (body LIKE ? ESCAPE '\\' OR place_name LIKE ? ESCAPE '\\') ORDER BY created_at DESC",
        like(search.trim()), like(search.trim()),
      )
    : await db.getAllAsync<Row>('SELECT * FROM diary_entries WHERE deleted_at IS NULL ORDER BY created_at DESC');
  return rows.map(toDiary);
}

export async function getDiary(id: string): Promise<DiaryEntry | null> {
  const db = await getDb();
  const r = await db.getFirstAsync<Row>('SELECT * FROM diary_entries WHERE id = ?', id);
  return r ? toDiary(r) : null;
}

/** The most recent mood recorded on a given local day (or null). */
export async function moodForDay(localDate: string): Promise<{ mood: number | null; emotional: boolean } | null> {
  const entries = (await listDiary()).filter((e) => toLocalDate(new Date(e.created_at)) === localDate);
  if (!entries.length) return null;
  const withMood = entries.filter((e) => e.mood != null);
  const avg = withMood.length
    ? Math.round(withMood.reduce((s, e) => s + (e.mood ?? 0), 0) / withMood.length)
    : null;
  return { mood: avg, emotional: entries.some((e) => e.emotional) };
}

export async function createDiary(d: {
  body: string;
  mood?: number | null;
  emotional?: boolean;
  place_name?: string | null;
  capture_id?: string | null;
  created_at?: string;
}): Promise<string> {
  const db = await getDb();
  const id = uuid();
  const now = nowIso();
  await db.runAsync(
    'INSERT INTO diary_entries (id, capture_id, body, mood, emotional, place_name, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
    id, d.capture_id ?? null, d.body, d.mood ?? null, d.emotional ? 1 : 0, d.place_name ?? null, d.created_at ?? now, now,
  );
  return id;
}

export async function updateDiary(id: string, p: Partial<Pick<DiaryEntry, 'body' | 'mood' | 'emotional' | 'place_name'>>) {
  const cur = await getDiary(id);
  if (!cur) return;
  const n = { ...cur, ...p };
  const db = await getDb();
  await db.runAsync(
    'UPDATE diary_entries SET body = ?, mood = ?, emotional = ?, place_name = ?, updated_at = ? WHERE id = ?',
    n.body, n.mood, n.emotional ? 1 : 0, n.place_name, nowIso(), id,
  );
}

// ---------- tasks ----------

export async function listTasks(): Promise<Task[]> {
  const db = await getDb();
  const rows = await db.getAllAsync<Row>(
    `SELECT * FROM tasks WHERE deleted_at IS NULL
     ORDER BY done ASC, CASE WHEN due_date IS NULL THEN 1 ELSE 0 END, due_date ASC, created_at DESC`,
  );
  return rows.map(toTask);
}

export async function getTask(id: string): Promise<Task | null> {
  const db = await getDb();
  const r = await db.getFirstAsync<Row>('SELECT * FROM tasks WHERE id = ?', id);
  return r ? toTask(r) : null;
}

export async function createTask(t: {
  title: string;
  body?: string | null;
  due_date?: string | null;
  remind_at?: string | null;
  capture_id?: string | null;
}): Promise<string> {
  const db = await getDb();
  const id = uuid();
  const now = nowIso();
  await db.runAsync(
    'INSERT INTO tasks (id, capture_id, title, body, due_date, remind_at, done, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, 0, ?, ?)',
    id, t.capture_id ?? null, t.title, t.body ?? null, t.due_date ?? null, t.remind_at ?? null, now, now,
  );
  return id;
}

export async function updateTask(id: string, p: Partial<Pick<Task, 'title' | 'body' | 'due_date' | 'remind_at'>>) {
  const cur = await getTask(id);
  if (!cur) return;
  const n = { ...cur, ...p };
  const db = await getDb();
  await db.runAsync(
    'UPDATE tasks SET title = ?, body = ?, due_date = ?, remind_at = ?, updated_at = ? WHERE id = ?',
    n.title, n.body, n.due_date, n.remind_at, nowIso(), id,
  );
}

export async function setTaskDone(id: string, done: boolean) {
  const db = await getDb();
  const now = nowIso();
  await db.runAsync(
    'UPDATE tasks SET done = ?, completed_at = ?, updated_at = ? WHERE id = ?',
    done ? 1 : 0, done ? now : null, now, id,
  );
}

/** Moves a task due today (or overdue) to tomorrow. A reminder keeps its time of day and moves too. */
export async function snoozeTaskToTomorrow(id: string) {
  const task = await getTask(id);
  if (!task) return;
  const tomorrow = addDays(new Date(), 1);
  let remind_at = task.remind_at;
  if (remind_at) {
    const r = new Date(remind_at);
    const moved = new Date(tomorrow.getFullYear(), tomorrow.getMonth(), tomorrow.getDate(), r.getHours(), r.getMinutes());
    remind_at = moved.toISOString();
  }
  await updateTask(id, { due_date: toLocalDate(tomorrow), remind_at });
}

// ---------- ideas ----------

export async function listIdeas(search = ''): Promise<Idea[]> {
  const db = await getDb();
  const q = search.trim();
  const rows = q
    ? await db.getAllAsync<Row>(
        "SELECT * FROM ideas WHERE deleted_at IS NULL AND (title LIKE ? ESCAPE '\\' OR body LIKE ? ESCAPE '\\' OR tags LIKE ? ESCAPE '\\') ORDER BY created_at DESC",
        like(q), like(q), like(q.toLowerCase()),
      )
    : await db.getAllAsync<Row>('SELECT * FROM ideas WHERE deleted_at IS NULL ORDER BY created_at DESC');
  return rows.map(toIdea);
}

export async function getIdea(id: string): Promise<Idea | null> {
  const db = await getDb();
  const r = await db.getFirstAsync<Row>('SELECT * FROM ideas WHERE id = ?', id);
  return r ? toIdea(r) : null;
}

export async function createIdea(i: { title: string; body?: string | null; tags?: string[]; capture_id?: string | null }) {
  const db = await getDb();
  const id = uuid();
  const now = nowIso();
  await db.runAsync(
    'INSERT INTO ideas (id, capture_id, title, body, tags, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)',
    id, i.capture_id ?? null, i.title, i.body ?? null, JSON.stringify(i.tags ?? []), now, now,
  );
  return id;
}

export async function updateIdea(id: string, p: Partial<Pick<Idea, 'title' | 'body' | 'tags'>>) {
  const cur = await getIdea(id);
  if (!cur) return;
  const n = { ...cur, ...p };
  const db = await getDb();
  await db.runAsync(
    'UPDATE ideas SET title = ?, body = ?, tags = ?, updated_at = ? WHERE id = ?',
    n.title, n.body, JSON.stringify(n.tags), nowIso(), id,
  );
}

/** Turns an idea into a task (the idea is moved, not copied). Returns the new task id. */
export async function promoteIdeaToTask(id: string): Promise<string | null> {
  const idea = await getIdea(id);
  if (!idea) return null;
  const taskId = await createTask({ title: idea.title, body: idea.body, capture_id: idea.capture_id });
  await softDelete('ideas', id);
  return taskId;
}

// ---------- events ----------

export async function listEventsBetween(startIso: string, endIso: string): Promise<CalEvent[]> {
  const db = await getDb();
  return db.getAllAsync<CalEvent>(
    'SELECT * FROM events WHERE deleted_at IS NULL AND start_at >= ? AND start_at < ? ORDER BY start_at ASC',
    startIso, endIso,
  );
}

export async function getEvent(id: string): Promise<CalEvent | null> {
  const db = await getDb();
  return db.getFirstAsync<CalEvent>('SELECT * FROM events WHERE id = ?', id);
}

export async function createEvent(e: {
  title: string;
  body?: string | null;
  start_at: string;
  end_at?: string | null;
  remind_at?: string | null;
  capture_id?: string | null;
}) {
  const db = await getDb();
  const id = uuid();
  const now = nowIso();
  await db.runAsync(
    'INSERT INTO events (id, capture_id, title, body, start_at, end_at, remind_at, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)',
    id, e.capture_id ?? null, e.title, e.body ?? null, e.start_at, e.end_at ?? null, e.remind_at ?? null, now, now,
  );
  return id;
}

export async function updateEvent(id: string, p: Partial<Pick<CalEvent, 'title' | 'body' | 'start_at' | 'end_at' | 'remind_at'>>) {
  const cur = await getEvent(id);
  if (!cur) return;
  const n = { ...cur, ...p };
  const db = await getDb();
  await db.runAsync(
    'UPDATE events SET title = ?, body = ?, start_at = ?, end_at = ?, remind_at = ?, updated_at = ? WHERE id = ?',
    n.title, n.body, n.start_at, n.end_at, n.remind_at, nowIso(), id,
  );
}

// ---------- checklists ----------

export async function findOrCreateChecklist(name: string): Promise<{ id: string; created: boolean }> {
  const db = await getDb();
  const existing = await db.getFirstAsync<{ id: string }>(
    'SELECT id FROM checklists WHERE deleted_at IS NULL AND lower(name) = lower(?)',
    name.trim(),
  );
  if (existing) return { id: existing.id, created: false };
  const id = uuid();
  const now = nowIso();
  await db.runAsync(
    'INSERT INTO checklists (id, name, created_at, updated_at) VALUES (?, ?, ?, ?)',
    id, name.trim(), now, now,
  );
  return { id, created: true };
}

export async function addChecklistItem(checklist_id: string, text: string, capture_id: string | null = null) {
  const db = await getDb();
  const id = uuid();
  const now = nowIso();
  await db.runAsync(
    'INSERT INTO checklist_items (id, checklist_id, capture_id, text, done, created_at, updated_at) VALUES (?, ?, ?, ?, 0, ?, ?)',
    id, checklist_id, capture_id, text, now, now,
  );
  return id;
}

export async function getChecklistItem(id: string): Promise<ChecklistItem | null> {
  const db = await getDb();
  const r = await db.getFirstAsync<Row>('SELECT * FROM checklist_items WHERE id = ?', id);
  return r ? toItem(r) : null;
}

export async function updateChecklistItem(id: string, text: string) {
  const db = await getDb();
  await db.runAsync('UPDATE checklist_items SET text = ?, updated_at = ? WHERE id = ?', text, nowIso(), id);
}

export async function getChecklist(id: string): Promise<Checklist | null> {
  const db = await getDb();
  return db.getFirstAsync<Checklist>('SELECT * FROM checklists WHERE id = ?', id);
}

export async function countLiveChecklistItems(checklist_id: string): Promise<number> {
  const db = await getDb();
  const r = await db.getFirstAsync<{ n: number }>(
    'SELECT COUNT(*) AS n FROM checklist_items WHERE checklist_id = ? AND deleted_at IS NULL',
    checklist_id,
  );
  return r?.n ?? 0;
}

export type ChecklistWithItems = { list: Checklist; items: ChecklistItem[] };

/** All lists with their items. Groceries first, then oldest list first. Unticked items before ticked. */
export async function listChecklistsWithItems(): Promise<ChecklistWithItems[]> {
  const db = await getDb();
  const lists = await db.getAllAsync<Checklist>(
    "SELECT * FROM checklists WHERE deleted_at IS NULL ORDER BY CASE WHEN lower(name) = 'groceries' THEN 0 ELSE 1 END, created_at ASC",
  );
  const rows = await db.getAllAsync<Row>(
    'SELECT * FROM checklist_items WHERE deleted_at IS NULL ORDER BY done ASC, created_at ASC',
  );
  const items = rows.map(toItem);
  return lists.map((list) => ({ list, items: items.filter((i) => i.checklist_id === list.id) }));
}

export async function setChecklistItemDone(id: string, done: boolean) {
  const db = await getDb();
  await db.runAsync('UPDATE checklist_items SET done = ?, updated_at = ? WHERE id = ?', done ? 1 : 0, nowIso(), id);
}

/** Removes ticked items from a list (soft delete, like every other delete). */
export async function clearCompletedItems(checklist_id: string) {
  const db = await getDb();
  const now = nowIso();
  await db.runAsync(
    'UPDATE checklist_items SET deleted_at = ?, updated_at = ? WHERE checklist_id = ? AND done = 1 AND deleted_at IS NULL',
    now, now, checklist_id,
  );
}

export async function renameChecklist(id: string, name: string) {
  const db = await getDb();
  await db.runAsync('UPDATE checklists SET name = ?, updated_at = ? WHERE id = ?', name.trim(), nowIso(), id);
}

/** Deletes a list and everything on it (soft delete). */
export async function deleteChecklist(id: string) {
  const db = await getDb();
  const now = nowIso();
  await db.withTransactionAsync(async () => {
    await db.runAsync(
      'UPDATE checklist_items SET deleted_at = ?, updated_at = ? WHERE checklist_id = ? AND deleted_at IS NULL',
      now, now, id,
    );
    await db.runAsync('UPDATE checklists SET deleted_at = ?, updated_at = ? WHERE id = ?', now, now, id);
  });
}

// ---------- pending (low-confidence) items ----------

export async function createPending(capture_id: string, item: SortedItem) {
  const db = await getDb();
  const id = uuid();
  const now = nowIso();
  await db.runAsync(
    'INSERT INTO pending_items (id, capture_id, payload, created_at, updated_at) VALUES (?, ?, ?, ?, ?)',
    id, capture_id, JSON.stringify(item), now, now,
  );
  return id;
}

export async function listPending(): Promise<PendingItem[]> {
  const db = await getDb();
  const rows = await db.getAllAsync<{ id: string; capture_id: string; payload: string; created_at: string }>(
    'SELECT * FROM pending_items WHERE deleted_at IS NULL ORDER BY created_at ASC',
  );
  const out: PendingItem[] = [];
  for (const r of rows) {
    try {
      out.push({ id: r.id, capture_id: r.capture_id, created_at: r.created_at, item: JSON.parse(r.payload) as SortedItem });
    } catch {
      // A corrupt payload is skipped rather than crashing the screen.
    }
  }
  return out;
}

// ---------- counts for the Today screen ----------

export async function countUnsorted(): Promise<number> {
  const db = await getDb();
  const a = await db.getFirstAsync<{ n: number }>(
    'SELECT COUNT(*) AS n FROM captures WHERE sorted = 0 AND deleted_at IS NULL',
  );
  const b = await db.getFirstAsync<{ n: number }>('SELECT COUNT(*) AS n FROM pending_items WHERE deleted_at IS NULL');
  return (a?.n ?? 0) + (b?.n ?? 0);
}

// ---------- settings (non-secret) ----------

export async function getAllSettings(): Promise<Record<string, string>> {
  const db = await getDb();
  const rows = await db.getAllAsync<{ key: string; value: string }>('SELECT key, value FROM settings');
  return Object.fromEntries(rows.map((r) => [r.key, r.value]));
}

export async function setSetting(key: string, value: string) {
  const db = await getDb();
  await db.runAsync(
    'INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value',
    key, value,
  );
}

/** Permanently erases everything on this phone (the user asked for it explicitly). */
export async function eraseAllData() {
  const db = await getDb();
  await db.withTransactionAsync(async () => {
    for (const t of [...TABLES, 'weekly_summaries', 'settings', 'health_settings']) {
      await db.runAsync(`DELETE FROM ${t}`);
    }
  });
}

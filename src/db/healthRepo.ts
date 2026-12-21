// Health signals and health settings on this phone. A day view is always
// derived from the signals; no daily summary row is stored that could drift.
import { addDays, fromLocalDate } from '../lib/dates';
import { uuid } from '../lib/uuid';
import { signalDay, type HealthSignal, type SignalDraft, type SignalSource } from '../health/metrics';
import { DEFAULT_PREFS, prefsFromRows, type HealthPrefs } from '../health/prefs';
import { getDb, nowIso } from './db';

type Row = Record<string, unknown>;

function toSignal(r: Row): HealthSignal {
  let details = {};
  try {
    details = JSON.parse(String(r.details ?? '{}')) ?? {};
  } catch {
    details = {};
  }
  return {
    id: String(r.id),
    capture_id: (r.capture_id as string | null) ?? null,
    metric: r.metric as HealthSignal['metric'],
    value_number: r.value_number == null ? null : Number(r.value_number),
    value_text: (r.value_text as string | null) ?? null,
    unit: (r.unit as string | null) ?? null,
    details,
    occurred_at: String(r.occurred_at),
    source: r.source as SignalSource,
    confidence: Number(r.confidence ?? 1),
    confirmed: r.confirmed === 1 || r.confirmed === true,
    created_at: String(r.created_at),
    updated_at: String(r.updated_at),
  };
}

export async function insertSignals(
  drafts: SignalDraft[],
  opts: { capture_id?: string | null; source: SignalSource; confirmed?: boolean },
): Promise<HealthSignal[]> {
  if (!drafts.length) return [];
  const db = await getDb();
  const now = nowIso();
  const out: HealthSignal[] = [];
  for (const d of drafts) {
    const id = uuid();
    // Things the user tapped or typed themselves are facts; sorted ones may be guesses.
    const confirmed = opts.confirmed ?? opts.source !== 'capture';
    await db.runAsync(
      `INSERT INTO health_signals (id, capture_id, metric, value_number, value_text, unit, details, occurred_at, source, confidence, confirmed, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      id, opts.capture_id ?? null, d.metric, d.value_number, d.value_text, d.unit, JSON.stringify(d.details ?? {}),
      d.occurred_at, opts.source, opts.source === 'capture' ? d.confidence : 1, confirmed ? 1 : 0, now, now,
    );
    out.push({ ...d, id, capture_id: opts.capture_id ?? null, source: opts.source, confirmed, details: d.details ?? {}, created_at: now, updated_at: now });
  }
  return out;
}

export async function getSignal(id: string): Promise<HealthSignal | null> {
  const db = await getDb();
  const r = await db.getFirstAsync<Row>('SELECT * FROM health_signals WHERE id = ?', id);
  return r ? toSignal(r) : null;
}

export async function updateSignal(
  id: string,
  p: Partial<Pick<HealthSignal, 'value_number' | 'value_text' | 'occurred_at' | 'details'>>,
) {
  const cur = await getSignal(id);
  if (!cur) return;
  const n = { ...cur, ...p };
  const db = await getDb();
  // Editing a signal is the user confirming it.
  await db.runAsync(
    'UPDATE health_signals SET value_number = ?, value_text = ?, occurred_at = ?, details = ?, confirmed = 1, updated_at = ? WHERE id = ?',
    n.value_number, n.value_text, n.occurred_at, JSON.stringify(n.details ?? {}), nowIso(), id,
  );
}

export async function confirmSignal(id: string, value_number?: number) {
  const db = await getDb();
  if (value_number === undefined) {
    await db.runAsync('UPDATE health_signals SET confirmed = 1, updated_at = ? WHERE id = ?', nowIso(), id);
  } else {
    await db.runAsync('UPDATE health_signals SET confirmed = 1, value_number = ?, updated_at = ? WHERE id = ?', value_number, nowIso(), id);
  }
}

/** Signals belonging to local days [startDate, endDate] inclusive (YYYY-MM-DD). */
export async function signalsForDays(startDate: string, endDate: string): Promise<HealthSignal[]> {
  const db = await getDb();
  // Widen by half a day each side: last night's bedtime belongs to the next day.
  const from = addDays(fromLocalDate(startDate), -1).toISOString();
  const to = addDays(fromLocalDate(endDate), 1).toISOString();
  const rows = await db.getAllAsync<Row>(
    'SELECT * FROM health_signals WHERE deleted_at IS NULL AND occurred_at >= ? AND occurred_at < ? ORDER BY occurred_at ASC',
    from, to,
  );
  return rows.map(toSignal).filter((s) => {
    const d = signalDay(s);
    return d >= startDate && d <= endDate;
  });
}

export const signalsForDay = (date: string) => signalsForDays(date, date);

export async function countSignalsForDay(date: string): Promise<number> {
  return (await signalsForDay(date)).length;
}

// ---------- settings ----------

export async function loadHealthPrefs(): Promise<HealthPrefs> {
  const db = await getDb();
  const rows = await db.getAllAsync<{ key: string; value: string }>(
    'SELECT key, value FROM health_settings WHERE deleted_at IS NULL',
  );
  return prefsFromRows(Object.fromEntries(rows.map((r) => [r.key, r.value])));
}

export async function saveHealthPrefs(p: Partial<HealthPrefs>) {
  const db = await getDb();
  const now = nowIso();
  await db.withTransactionAsync(async () => {
    for (const [k, v] of Object.entries(p)) {
      if (!(k in DEFAULT_PREFS)) continue;
      await db.runAsync(
        `INSERT INTO health_settings (key, value, updated_at) VALUES (?, ?, ?)
         ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at, deleted_at = NULL`,
        k, JSON.stringify(v), now,
      );
    }
  });
}

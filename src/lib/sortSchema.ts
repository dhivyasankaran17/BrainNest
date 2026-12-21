// The shape every sorter (Claude or on-device rules) must return, plus a
// strict validator so nothing malformed reaches the database.
import { normalizeDate, normalizeDateTime } from './dates.ts';
import { METRICS, SCALE_METRICS, type Metric, type SignalDraft } from '../health/metrics.ts';

export const ITEM_TYPES = ['diary', 'task', 'idea', 'event', 'reminder', 'checklist_items'] as const;
export type ItemType = (typeof ITEM_TYPES)[number];

export type SortedItem = {
  type: ItemType;
  title: string;
  body: string;
  mood: number | null;
  emotional: boolean;
  due_date: string | null; // local YYYY-MM-DD
  start_at: string | null; // UTC ISO
  end_at: string | null; // UTC ISO
  remind_at: string | null; // UTC ISO
  list_name: string | null;
  checklist_items: string[];
  tags: string[];
  confidence: number;
};

/** Items below this confidence wait in Unsorted for the user to confirm. */
export const CONFIDENCE_THRESHOLD = 0.6;

// JSON Schema sent to Claude as a structured-output format.
const nullable = (t: string) => ({ type: [t, 'null'] });
export const SORT_JSON_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: ['items', 'health_signals'],
  properties: {
    health_signals: {
      type: 'array',
      items: {
        type: 'object',
        additionalProperties: false,
        required: ['metric', 'value_number', 'value_text', 'unit', 'occurred_at', 'tags', 'portion', 'intensity', 'confidence'],
        properties: {
          metric: { type: 'string', enum: [...METRICS] },
          value_number: nullable('number'),
          value_text: nullable('string'),
          unit: nullable('string'),
          occurred_at: nullable('string'),
          tags: { type: 'array', items: { type: 'string' } },
          portion: nullable('string'),
          intensity: nullable('integer'),
          confidence: { type: 'number' },
        },
      },
    },
    items: {
      type: 'array',
      items: {
        type: 'object',
        additionalProperties: false,
        required: [
          'type', 'title', 'body', 'mood', 'emotional', 'due_date', 'start_at', 'end_at',
          'remind_at', 'list_name', 'checklist_items', 'tags', 'confidence',
        ],
        properties: {
          type: { type: 'string', enum: [...ITEM_TYPES] },
          title: { type: 'string' },
          body: { type: 'string' },
          mood: nullable('integer'),
          emotional: { type: 'boolean' },
          due_date: nullable('string'),
          start_at: nullable('string'),
          end_at: nullable('string'),
          remind_at: nullable('string'),
          list_name: nullable('string'),
          checklist_items: { type: 'array', items: { type: 'string' } },
          tags: { type: 'array', items: { type: 'string' } },
          confidence: { type: 'number' },
        },
      },
    },
  },
} as const;

const str = (v: unknown, max = 4000): string =>
  typeof v === 'string' ? v.trim().slice(0, max) : '';

const strList = (v: unknown, maxItems = 50): string[] =>
  Array.isArray(v)
    ? v.map((x) => str(x, 200)).filter((x) => x.length > 0).slice(0, maxItems)
    : [];

/** Validates and normalises one raw item. Returns null if it is unusable. */
export function validateItem(raw: unknown): SortedItem | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  const type = r.type as ItemType;
  if (!ITEM_TYPES.includes(type)) return null;

  const title = str(r.title, 200);
  const body = str(r.body);
  const checklist_items = strList(r.checklist_items);
  if (type === 'checklist_items' && checklist_items.length === 0) return null;
  if (type !== 'checklist_items' && !title && !body) return null;

  let mood: number | null = null;
  if (type === 'diary' && typeof r.mood === 'number' && isFinite(r.mood)) {
    mood = Math.min(10, Math.max(1, Math.round(r.mood)));
  }
  let confidence = typeof r.confidence === 'number' && isFinite(r.confidence) ? r.confidence : 0.5;
  confidence = Math.min(1, Math.max(0, confidence));

  const start_at = normalizeDateTime(r.start_at);
  // An event without a start time cannot go on a calendar: lower confidence so
  // the user confirms it.
  if (type === 'event' && !start_at) confidence = Math.min(confidence, 0.5);

  return {
    type,
    title: title || body.split(/\s+/).slice(0, 6).join(' ') || 'Untitled',
    body,
    mood,
    emotional: type === 'diary' ? r.emotional === true : false,
    due_date: normalizeDate(r.due_date),
    start_at,
    end_at: normalizeDateTime(r.end_at),
    remind_at: normalizeDateTime(r.remind_at),
    list_name: str(r.list_name, 80) || (type === 'checklist_items' ? 'List' : null),
    checklist_items,
    tags: strList(r.tags, 10).map((t) => t.toLowerCase().replace(/^#/, '')),
    confidence,
  };
}

// Metrics that are only a moment in time: without a time they mean nothing.
const TIME_ONLY: Metric[] = ['sleep_start', 'sleep_end', 'energy_crash', 'last_meal_at', 'planned_bedtime'];

/** Validates one health signal from a sorter. `now` is the capture time (used when no time was said). */
export function validateSignal(raw: unknown, now: Date): SignalDraft | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  const metric = r.metric as Metric;
  if (!METRICS.includes(metric)) return null;
  const at = normalizeDateTime(r.occurred_at);
  if (!at && TIME_ONLY.includes(metric)) return null;
  let value_number = typeof r.value_number === 'number' && isFinite(r.value_number) ? r.value_number : null;
  const value_text = str(r.value_text, 120) || null;
  if (SCALE_METRICS.includes(metric)) {
    if (value_number == null) return null;
    value_number = Math.min(5, Math.max(1, Math.round(value_number)));
  }
  if (value_number != null && value_number < 0) value_number = null;
  // A signal needs something: a number, a word, or (for moments) a time.
  if (value_number == null && !value_text && !TIME_ONLY.includes(metric) && !['exercise', 'meal', 'nap_minutes', 'sunlight_minutes', 'meditation_minutes'].includes(metric)) {
    return null;
  }
  let confidence = typeof r.confidence === 'number' && isFinite(r.confidence) ? r.confidence : 0.5;
  confidence = Math.min(1, Math.max(0, confidence));
  const portion = r.portion === 'S' || r.portion === 'M' || r.portion === 'L' ? r.portion : undefined;
  const intensity = typeof r.intensity === 'number' && r.intensity >= 1 && r.intensity <= 10 ? Math.round(r.intensity) : undefined;
  const tags = strList(r.tags, 8).map((t) => t.toLowerCase());
  return {
    metric,
    value_number,
    value_text: metric === 'medication_taken' && value_text ? value_text.replace(/\b\d+(?:\.\d+)?\s*(?:mg|mcg|g|ml|iu|units?)\b/gi, '').trim() : value_text,
    unit: str(r.unit, 20) || null,
    occurred_at: at ?? now.toISOString(),
    confidence,
    details: { ...(tags.length ? { tags } : {}), ...(portion ? { portion } : {}), ...(intensity ? { intensity } : {}) },
  };
}

export type SortReply = { items: SortedItem[]; signals: SignalDraft[] };

/** Parses a model reply (possibly wrapped in prose or code fences). */
export function parseSortReply(text: string, now: Date = new Date()): SortReply {
  let jsonText = text.trim();
  const fence = jsonText.match(/```(?:json)?\s*([\s\S]*?)```/);
  if (fence) jsonText = fence[1]!.trim();
  if (!jsonText.startsWith('{')) {
    const start = jsonText.indexOf('{');
    const end = jsonText.lastIndexOf('}');
    if (start === -1 || end <= start) throw new Error('The reply did not contain JSON.');
    jsonText = jsonText.slice(start, end + 1);
  }
  const parsed = JSON.parse(jsonText) as { items?: unknown; health_signals?: unknown };
  if (!parsed || !Array.isArray(parsed.items)) throw new Error('The reply had no "items" list.');
  return {
    items: parsed.items.map(validateItem).filter((x): x is SortedItem => x !== null),
    signals: Array.isArray(parsed.health_signals)
      ? parsed.health_signals.map((x) => validateSignal(x, now)).filter((x): x is SignalDraft => x !== null)
      : [],
  };
}

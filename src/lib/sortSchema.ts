// The shape every sorter (Claude or on-device rules) must return, plus a
// strict validator so nothing malformed reaches the database.
import { normalizeDate, normalizeDateTime } from './dates.ts';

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
  required: ['items'],
  properties: {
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

/** Parses a model reply (possibly wrapped in prose or code fences). */
export function parseSortReply(text: string): SortedItem[] {
  let jsonText = text.trim();
  const fence = jsonText.match(/```(?:json)?\s*([\s\S]*?)```/);
  if (fence) jsonText = fence[1]!.trim();
  if (!jsonText.startsWith('{')) {
    const start = jsonText.indexOf('{');
    const end = jsonText.lastIndexOf('}');
    if (start === -1 || end <= start) throw new Error('The reply did not contain JSON.');
    jsonText = jsonText.slice(start, end + 1);
  }
  const parsed = JSON.parse(jsonText) as { items?: unknown };
  if (!parsed || !Array.isArray(parsed.items)) throw new Error('The reply had no "items" list.');
  return parsed.items.map(validateItem).filter((x): x is SortedItem => x !== null);
}

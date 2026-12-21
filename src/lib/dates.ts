// Small, dependency-free date helpers. "Local date" strings are YYYY-MM-DD in
// the phone's own timezone; timestamps are stored as UTC ISO strings.

const pad = (n: number) => String(n).padStart(2, '0');

export function toLocalDate(d: Date): string {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

/** Parse YYYY-MM-DD as a local-midnight Date. */
export function fromLocalDate(s: string): Date {
  const [y, m, d] = s.split('-').map(Number);
  return new Date(y ?? 1970, (m ?? 1) - 1, d ?? 1);
}

export function addDays(d: Date, n: number): Date {
  const out = new Date(d);
  out.setDate(out.getDate() + n);
  return out;
}

export function todayLocal(now: Date = new Date()): string {
  return toLocalDate(now);
}

/** "2026-12-21T09:30:00-05:00" style string for the given moment, in local time. */
export function toLocalIsoWithOffset(d: Date): string {
  const off = -d.getTimezoneOffset();
  const sign = off >= 0 ? '+' : '-';
  const abs = Math.abs(off);
  return (
    `${toLocalDate(d)}T${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}` +
    `${sign}${pad(Math.floor(abs / 60))}:${pad(abs % 60)}`
  );
}

export function timezoneName(): string {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || 'local';
  } catch {
    return 'local';
  }
}

/** Accepts an ISO datetime (any offset) and returns a UTC ISO string, or null if invalid. */
export function normalizeDateTime(input: unknown): string | null {
  if (typeof input !== 'string' || !input.trim()) return null;
  const s = input.trim();
  // A bare date for a datetime field: treat as 9:00 local that day.
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) {
    const d = fromLocalDate(s);
    d.setHours(9, 0, 0, 0);
    return d.toISOString();
  }
  // A datetime without an offset is local wall time.
  const m = s.match(/^(\d{4})-(\d{2})-(\d{2})[T ](\d{2}):(\d{2})(?::(\d{2}))?$/);
  if (m) {
    const d = new Date(+m[1]!, +m[2]! - 1, +m[3]!, +m[4]!, +m[5]!, m[6] ? +m[6] : 0);
    return isNaN(d.getTime()) ? null : d.toISOString();
  }
  const d = new Date(s);
  return isNaN(d.getTime()) ? null : d.toISOString();
}

/** Accepts YYYY-MM-DD or a datetime and returns a local YYYY-MM-DD, or null. */
export function normalizeDate(input: unknown): string | null {
  if (typeof input !== 'string' || !input.trim()) return null;
  const s = input.trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return s;
  const iso = normalizeDateTime(s);
  return iso ? toLocalDate(new Date(iso)) : null;
}

const WEEKDAYS = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];
const MONTHS = [
  'january', 'february', 'march', 'april', 'may', 'june',
  'july', 'august', 'september', 'october', 'november', 'december',
];

/**
 * Finds a relative or absolute date phrase in free text and resolves it
 * against `now`. Used by the on-device fallback sorter only.
 */
export function findDateInText(text: string, now: Date): { date: string; match: string } | null {
  const t = text.toLowerCase();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());

  let m = t.match(/\b(day after tomorrow)\b/);
  if (m) return { date: toLocalDate(addDays(today, 2)), match: m[0] };
  m = t.match(/\b(tomorrow|tmrw)\b/);
  if (m) return { date: toLocalDate(addDays(today, 1)), match: m[0] };
  m = t.match(/\b(today|tonight|this evening|this morning)\b/);
  if (m) return { date: toLocalDate(today), match: m[0] };

  m = t.match(/\b(next week)\b/);
  if (m) return { date: toLocalDate(addDays(today, 7)), match: m[0] };
  m = t.match(/\b(next month)\b/);
  if (m) return { date: toLocalDate(new Date(today.getFullYear(), today.getMonth() + 1, today.getDate())), match: m[0] };
  m = t.match(/\b(this weekend|at the weekend|on the weekend|over the weekend)\b/);
  if (m) {
    const toSat = (6 - today.getDay() + 7) % 7;
    return { date: toLocalDate(addDays(today, toSat)), match: m[0] };
  }

  m = t.match(/\bin (a|one|two|three|four|five|six|\d+) (day|days|week|weeks)\b/);
  if (m) {
    const words: Record<string, number> = { a: 1, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6 };
    const n = words[m[1]!] ?? Number(m[1]);
    const days = m[2]!.startsWith('week') ? n * 7 : n;
    return { date: toLocalDate(addDays(today, days)), match: m[0] };
  }

  m = t.match(/\b(next|this|on)?\s*(sunday|monday|tuesday|wednesday|thursday|friday|saturday)\b/);
  if (m) {
    const target = WEEKDAYS.indexOf(m[2]!);
    let diff = (target - today.getDay() + 7) % 7;
    // "Friday" said on a Friday means next week's. "Next Tuesday" is taken as
    // the nearest upcoming Tuesday, which is what most people mean.
    if (diff === 0) diff = 7;
    return { date: toLocalDate(addDays(today, diff)), match: m[0].trim() };
  }

  m = t.match(new RegExp(`\\b(${MONTHS.join('|')})\\s+(\\d{1,2})(st|nd|rd|th)?\\b`));
  if (m) {
    const month = MONTHS.indexOf(m[1]!);
    let d = new Date(today.getFullYear(), month, Number(m[2]));
    if (d < today) d = new Date(today.getFullYear() + 1, month, Number(m[2]));
    return { date: toLocalDate(d), match: m[0] };
  }

  m = t.match(/\bon the (\d{1,2})(st|nd|rd|th)?\b/);
  if (m) {
    const day = Number(m[1]);
    let d = new Date(today.getFullYear(), today.getMonth(), day);
    if (d < today) d = new Date(today.getFullYear(), today.getMonth() + 1, day);
    return { date: toLocalDate(d), match: m[0] };
  }
  return null;
}

/** Finds "at 6pm", "at 18:30", "6:15 am" and returns hours/minutes. */
export function findTimeInText(text: string): { h: number; m: number } | null {
  const t = text.toLowerCase();
  let m = t.match(/\b(\d{1,2})(?::(\d{2}))?\s*(am|pm|a\.m\.|p\.m\.)/);
  if (m) {
    let h = Number(m[1]) % 12;
    if (m[3]!.startsWith('p')) h += 12;
    return { h, m: m[2] ? Number(m[2]) : 0 };
  }
  m = t.match(/\bat (\d{1,2}):(\d{2})\b/);
  if (m) return { h: Number(m[1]), m: Number(m[2]) };
  if (/\bnoon\b/.test(t)) return { h: 12, m: 0 };
  return null;
}

// ---- display helpers ----

export function formatDay(localDate: string, now: Date = new Date()): string {
  const today = todayLocal(now);
  if (localDate === today) return 'Today';
  if (localDate === toLocalDate(addDays(now, 1))) return 'Tomorrow';
  if (localDate === toLocalDate(addDays(now, -1))) return 'Yesterday';
  const d = fromLocalDate(localDate);
  const sameYear = d.getFullYear() === now.getFullYear();
  return d.toLocaleDateString(undefined, {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    ...(sameYear ? {} : { year: 'numeric' }),
  });
}

export function formatTime(iso: string): string {
  return new Date(iso).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });
}

export function formatDateTime(iso: string, now: Date = new Date()): string {
  return `${formatDay(toLocalDate(new Date(iso)), now)}, ${formatTime(iso)}`;
}

// Baseline numbers for the Patterns tab: per-day values, averages, ranges,
// best/hardest days and how complete the log is. BASELINE ONLY: no pattern
// claims, no scores. It compares the user to themselves, never to others.
import { addDays, fromLocalDate, toLocalDate } from '../lib/dates.ts';
import { moodToFive, signalDay, type HealthSignal, type TrendKey } from './metrics.ts';

export type DayValues = {
  date: string;
  sleepHours: number | null;
  sleepQuality: number | null;
  mood: number | null; // 1-5 (diary 1-10 halved)
  energy: number | null;
  waterMl: number | null;
  movementMin: number | null;
  /** Anything at all logged that day (signal or diary mood). */
  logged: boolean;
};

export function lastNDays(n: number, today: Date = new Date()): string[] {
  const out: string[] = [];
  for (let i = n - 1; i >= 0; i--) out.push(toLocalDate(addDays(today, -i)));
  return out;
}

const avg = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null);
const r1 = (x: number | null) => (x == null ? null : Math.round(x * 10) / 10);

/** Sleep for a day: bed→wake if both are known, else hours said, else nothing. */
function sleepHoursFor(day: HealthSignal[]): number | null {
  const start = day.filter((s) => s.metric === 'sleep_start').sort((a, b) => a.occurred_at.localeCompare(b.occurred_at))[0];
  const end = day.filter((s) => s.metric === 'sleep_end').sort((a, b) => b.occurred_at.localeCompare(a.occurred_at))[0];
  if (start && end) {
    const h = (new Date(end.occurred_at).getTime() - new Date(start.occurred_at).getTime()) / 3600e3;
    if (h > 0 && h < 16) return r1(h);
  }
  const said = day.filter((s) => s.metric === 'sleep_hours' && s.value_number != null);
  return said.length ? r1(said[said.length - 1]!.value_number) : null;
}

export function dayValues(
  days: string[],
  signals: HealthSignal[],
  diary: { created_at: string; mood: number | null }[],
): DayValues[] {
  const byDay = new Map<string, HealthSignal[]>();
  for (const s of signals) {
    const d = signalDay(s);
    if (!byDay.has(d)) byDay.set(d, []);
    byDay.get(d)!.push(s);
  }
  const moods = new Map<string, number[]>();
  for (const e of diary) {
    if (e.mood == null) continue;
    const d = toLocalDate(new Date(e.created_at));
    if (!moods.has(d)) moods.set(d, []);
    moods.get(d)!.push(e.mood);
  }
  return days.map((date) => {
    const day = byDay.get(date) ?? [];
    const vals = (m: HealthSignal['metric']) => day.filter((s) => s.metric === m && s.value_number != null).map((s) => s.value_number!);
    const water = vals('water_ml');
    const moves = day.filter((s) => s.metric === 'exercise');
    const mood = avg(moods.get(date) ?? []);
    return {
      date,
      sleepHours: sleepHoursFor(day),
      sleepQuality: r1(avg(vals('sleep_quality'))),
      mood: mood == null ? null : moodToFive(mood),
      energy: r1(avg(vals('energy'))),
      waterMl: water.length ? water.reduce((a, b) => a + b, 0) : null,
      movementMin: moves.length ? moves.reduce((a, s) => a + (s.value_number ?? 0), 0) : null,
      logged: day.length > 0 || (moods.get(date)?.length ?? 0) > 0,
    };
  });
}

export type Trend = {
  key: TrendKey;
  label: string;
  unit: string;
  values: { date: string; value: number | null }[];
  average: number | null;
  min: number | null;
  max: number | null;
  high: { date: string; value: number } | null;
  low: { date: string; value: number } | null;
  highLabel: string;
  lowLabel: string;
  daysWithData: number;
  totalDays: number;
  /** Scale maximum for drawing bars. */
  scaleMax: number;
};

const SPEC: Record<TrendKey, { label: string; unit: string; pick: (d: DayValues) => number | null; highLabel: string; lowLabel: string; scaleMax?: number }> = {
  sleep: { label: 'Sleep', unit: 'h', pick: (d) => d.sleepHours, highLabel: 'Longest', lowLabel: 'Shortest', scaleMax: 10 },
  mood: { label: 'Mood', unit: '/5', pick: (d) => d.mood, highLabel: 'Best', lowLabel: 'Hardest', scaleMax: 5 },
  energy: { label: 'Energy', unit: '/5', pick: (d) => d.energy, highLabel: 'Highest', lowLabel: 'Lowest', scaleMax: 5 },
  water: { label: 'Water', unit: 'ml', pick: (d) => d.waterMl, highLabel: 'Most', lowLabel: 'Least' },
  movement: { label: 'Movement', unit: 'min', pick: (d) => d.movementMin, highLabel: 'Most', lowLabel: 'Least' },
};

export function trend(key: TrendKey, days: DayValues[]): Trend {
  const spec = SPEC[key];
  const values = days.map((d) => ({ date: d.date, value: spec.pick(d) }));
  const known = values.filter((v): v is { date: string; value: number } => v.value != null);
  const nums = known.map((v) => v.value);
  const high = known.length ? known.reduce((a, b) => (b.value > a.value ? b : a)) : null;
  const low = known.length ? known.reduce((a, b) => (b.value < a.value ? b : a)) : null;
  const max = nums.length ? Math.max(...nums) : null;
  return {
    key,
    label: spec.label,
    unit: spec.unit,
    values,
    average: key === 'water' || key === 'movement' ? (avg(nums) == null ? null : Math.round(avg(nums)!)) : r1(avg(nums)),
    min: nums.length ? Math.min(...nums) : null,
    max,
    high,
    low: low && high && low.date !== high.date ? low : null,
    highLabel: spec.highLabel,
    lowLabel: spec.lowLabel,
    daysWithData: known.length,
    totalDays: days.length,
    scaleMax: spec.scaleMax ?? Math.max(1, max ?? 1),
  };
}

export const completeness = (days: DayValues[]) => ({ logged: days.filter((d) => d.logged).length, total: days.length });

export const weekdayShort = (date: string) => fromLocalDate(date).toLocaleDateString(undefined, { weekday: 'narrow' });

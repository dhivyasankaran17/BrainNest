// Health metrics, modules and goals. Pure logic (no React Native), so it can be
// unit tested. Wellness tracking only: nothing here diagnoses or advises doses.
import { addDays, toLocalDate } from '../lib/dates.ts';

export const METRICS = [
  'sleep_start', 'sleep_end', 'sleep_hours', 'sleep_quality', 'rested', 'nap_minutes', 'planned_bedtime',
  'energy', 'energy_crash', 'stress', 'focus', 'social', 'day_rating',
  'water_ml', 'caffeine', 'alcohol', 'meal', 'last_meal_at',
  'exercise', 'steps', 'sunlight_minutes', 'meditation_minutes',
  'symptom', 'screen_before_bed_minutes', 'medication_taken', 'weight_kg', 'cycle',
] as const;
export type Metric = (typeof METRICS)[number];

export type SignalSource = 'capture' | 'tap' | 'checkin' | 'manual';

export type SignalDetails = {
  tags?: string[];
  portion?: 'S' | 'M' | 'L';
  intensity?: number; // exercise 1-10
  hunger?: number; // 1-5
  fullness?: number; // 1-5
};

/** A health signal as the sorters produce it (before it gets an id). */
export type SignalDraft = {
  metric: Metric;
  value_number: number | null;
  value_text: string | null;
  unit: string | null;
  occurred_at: string; // UTC ISO
  confidence: number;
  details?: SignalDetails;
};

export type HealthSignal = SignalDraft & {
  id: string;
  capture_id: string | null;
  source: SignalSource;
  confirmed: boolean;
  details: SignalDetails;
  created_at: string;
  updated_at: string;
};

// ---------- modules ----------

export const MODULES = [
  'sleep', 'mood', 'energy', 'hydration', 'caffeine', 'movement', 'food',
  'stress_focus', 'symptoms', 'alcohol', 'screens', 'medication', 'cycle', 'weight',
] as const;
export type Module = (typeof MODULES)[number];

export const CORE_MODULES: Module[] = ['sleep', 'mood', 'energy', 'hydration', 'caffeine', 'movement', 'food'];

export const MODULE_LABEL: Record<Module, string> = {
  sleep: 'Sleep',
  mood: 'Mood',
  energy: 'Energy',
  hydration: 'Water',
  caffeine: 'Caffeine',
  movement: 'Movement',
  food: 'Food timing & type',
  stress_focus: 'Stress & focus',
  symptoms: 'Symptoms',
  alcohol: 'Alcohol',
  screens: 'Screens before bed',
  medication: 'Medication & supplements (names only)',
  cycle: 'Cycle',
  weight: 'Weekly weight (optional, no calorie counting)',
};

export const METRIC_MODULE: Record<Metric, Module> = {
  sleep_start: 'sleep', sleep_end: 'sleep', sleep_hours: 'sleep', sleep_quality: 'sleep', rested: 'sleep',
  nap_minutes: 'sleep', planned_bedtime: 'sleep',
  energy: 'energy', energy_crash: 'energy',
  stress: 'stress_focus', focus: 'stress_focus', social: 'mood', day_rating: 'mood',
  water_ml: 'hydration', caffeine: 'caffeine', alcohol: 'alcohol', meal: 'food', last_meal_at: 'food',
  exercise: 'movement', steps: 'movement', sunlight_minutes: 'movement', meditation_minutes: 'movement',
  symptom: 'symptoms', screen_before_bed_minutes: 'screens', medication_taken: 'medication',
  weight_kg: 'weight', cycle: 'cycle',
};

// ---------- goals ----------

export const GOALS = ['energy', 'sleep', 'mood', 'weight', 'performance', 'just_journaling'] as const;
export type Goal = (typeof GOALS)[number];

export const GOAL_LABEL: Record<Goal, string> = {
  energy: 'Energy',
  sleep: 'Sleep',
  mood: 'Mood',
  weight: 'Weight',
  performance: 'Performance',
  just_journaling: 'Just journaling / not sure yet',
};

/** Modules suggested (pre-checked) for a goal. The user can change them freely. */
export function suggestedModules(primary: Goal | null, secondary: Goal | null): Module[] {
  const goals = [primary, secondary].filter((g): g is Goal => g != null);
  // Skipping the question, or "just journaling": balanced, lighter defaults.
  if (goals.length === 0 || goals.every((g) => g === 'just_journaling')) return MODULES.filter((m) => m === 'mood' || m === 'energy' || m === 'sleep');
  const set = new Set<Module>(CORE_MODULES);
  for (const g of goals) {
    if (g === 'energy' || g === 'mood' || g === 'performance') set.add('stress_focus');
    if (g === 'sleep') ['alcohol', 'screens', 'stress_focus'].forEach((m) => set.add(m as Module));
    if (g === 'weight') set.add('weight');
  }
  return MODULES.filter((m) => set.has(m));
}

/** The order the Patterns tab shows trends in, led by what the user said matters. */
export type TrendKey = 'sleep' | 'mood' | 'energy' | 'water' | 'movement';
export function trendOrder(primary: Goal | null, secondary: Goal | null): TrendKey[] {
  const lead: Record<Goal, TrendKey[]> = {
    energy: ['energy', 'sleep', 'water'],
    sleep: ['sleep', 'energy'],
    mood: ['mood', 'sleep', 'movement'],
    weight: ['movement', 'sleep', 'water'],
    performance: ['sleep', 'movement', 'energy', 'water'],
    just_journaling: ['mood', 'energy', 'sleep'],
  };
  const out: TrendKey[] = [];
  for (const g of [primary, secondary]) if (g) for (const k of lead[g]) if (!out.includes(k)) out.push(k);
  for (const k of ['mood', 'sleep', 'energy', 'water', 'movement'] as TrendKey[]) if (!out.includes(k)) out.push(k);
  return out;
}

// ---------- days and display ----------

/**
 * Which day a signal belongs to. Going to bed late on Monday night is part of
 * Tuesday's sleep, so evening sleep starts count towards the next day.
 */
export function signalDay(s: Pick<SignalDraft, 'metric' | 'occurred_at'>): string {
  const d = new Date(s.occurred_at);
  if ((s.metric === 'sleep_start' || s.metric === 'planned_bedtime') && d.getHours() >= 12) {
    return toLocalDate(addDays(d, 1));
  }
  return toLocalDate(d);
}

const time = (iso: string) => {
  const d = new Date(iso);
  const h = d.getHours();
  const m = String(d.getMinutes()).padStart(2, '0');
  return `${((h + 11) % 12) + 1}:${m} ${h < 12 ? 'AM' : 'PM'}`;
};

const cap = (s: string) => (s ? s[0]!.toUpperCase() + s.slice(1) : s);
const n = (v: number | null) => (v == null ? '' : Number.isInteger(v) ? String(v) : v.toFixed(1));

export const METRIC_ICON: Partial<Record<Metric, string>> = {
  sleep_start: '🌙', sleep_end: '🌅', sleep_hours: '🛏️', sleep_quality: '🛏️', rested: '🛏️', nap_minutes: '😴',
  planned_bedtime: '🌙', energy: '⚡', energy_crash: '🪫', stress: '🌀', focus: '🎯', social: '🤝', day_rating: '📅',
  water_ml: '💧', caffeine: '☕', alcohol: '🍷', meal: '🍽️', last_meal_at: '🍽️', exercise: '🏃', steps: '👣',
  sunlight_minutes: '☀️', meditation_minutes: '🧘', symptom: '🩹', screen_before_bed_minutes: '📱',
  medication_taken: '💊', weight_kg: '⚖️', cycle: '🌸',
};

/** One short human line for a signal, e.g. "Water · 500 ml". */
export function describeSignal(s: SignalDraft): string {
  const v = s.value_number;
  const t = s.value_text;
  const tags = s.details?.tags?.length ? s.details.tags.join(', ') : '';
  if (t === 'none') {
    if (s.metric === 'energy_crash') return 'No energy crash';
    if (s.metric === 'caffeine') return 'No caffeine';
    if (s.metric === 'exercise') return 'No exercise';
  }
  switch (s.metric) {
    case 'sleep_start': return `Went to bed · ${time(s.occurred_at)}`;
    case 'sleep_end': return `Woke up · ${time(s.occurred_at)}`;
    case 'sleep_hours': return `Slept · ${n(v)} h`;
    case 'sleep_quality': return `Sleep quality · ${n(v)}/5`;
    case 'rested': return `Rested · ${n(v)}/5`;
    case 'nap_minutes': return v ? `Nap · ${n(v)} min` : 'Nap';
    case 'planned_bedtime': return `Planned bedtime · ${time(s.occurred_at)}`;
    case 'energy': return `Energy · ${n(v)}/5`;
    case 'energy_crash': return `Energy crash · ${time(s.occurred_at)}`;
    case 'stress': return `Stress · ${n(v)}/5${t ? ` (${t})` : ''}`;
    case 'focus': return `Focus · ${n(v)}/5`;
    case 'social': return `Social connection · ${t ?? ''}`;
    case 'day_rating': return `Day overall · ${n(v)}/5`;
    case 'water_ml': return `Water · ${n(v)} ml`;
    case 'caffeine': return `${cap(t ?? 'caffeine')}${v && v > 1 ? ` ×${n(v)}` : ''} · ${time(s.occurred_at)}`;
    case 'alcohol': return `Alcohol · ${n(v)} drink${v === 1 ? '' : 's'}${t ? ` (${t})` : ''}`;
    case 'meal': return `${cap(t ?? 'meal')}${tags ? `: ${tags}` : ''}${s.details?.portion ? ` · ${s.details.portion}` : ''}`;
    case 'last_meal_at': return `Last meal · ${time(s.occurred_at)}`;
    case 'exercise': return `${cap(t ?? 'exercise')}${v ? ` · ${n(v)} min` : ''}${s.details?.intensity ? ` · intensity ${s.details.intensity}/10` : ''}`;
    case 'steps': return `Steps · ${n(v)}`;
    case 'sunlight_minutes': return v ? `Sunlight · ${n(v)} min` : 'Sunlight';
    case 'meditation_minutes': return v ? `Meditation · ${n(v)} min` : 'Meditation';
    case 'symptom': return `Symptom · ${t ?? ''}`;
    case 'screen_before_bed_minutes': return `Screens before bed · ${n(v)} min`;
    case 'medication_taken': return `Took · ${t ?? 'medication'}`;
    case 'weight_kg': return `Weight · ${n(v)} kg`;
    case 'cycle': return `Cycle · ${t ?? ''}`;
  }
}

export const SCALE_METRICS: Metric[] = ['sleep_quality', 'rested', 'energy', 'stress', 'focus', 'day_rating'];

/** Mood is the diary's 1-10 value; health views show it on the same 1-5 scale as the rest. */
export const moodToFive = (mood: number) => Math.round((mood / 2) * 10) / 10;

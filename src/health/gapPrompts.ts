// Gap prompts: at most THREE short follow-ups after a capture, only for things
// that are missing or uncertain AND matter for the goal this user picked.
// Pure logic so it can be tested and tuned.
import type { Goal, HealthSignal, Metric, Module, SignalDraft } from './metrics.ts';
import { SCALE_METRICS } from './metrics.ts';
import type { HealthPrefs } from './prefs.ts';

export const MAX_PROMPTS = 3;
/** Skipped this many times: never asked again. */
export const STOP_AFTER_SKIPS = 5;

/** What tapping a chip does. Times are hours/minutes on the prompt's day. */
export type PromptAnswer =
  | { type: 'signal'; metric: Metric; value_number?: number | null; value_text?: string | null; unit?: string | null; at?: [number, number]; dayOffset?: number; details?: HealthSignal['details'] }
  | { type: 'mood'; value: number }
  | { type: 'confirm'; signalId: string; value: number }
  | { type: 'reject'; signalId: string };

export type Chip = { label: string; answer: PromptAnswer };

export type GapPrompt = {
  /** Stable key for skip counting, e.g. "water" or "confirm:energy". */
  key: string;
  kind: 'ask' | 'confirm';
  question: string;
  chips: Chip[];
  score: number;
};

type Ctx = {
  now: Date;
  hour: number;
  today: HealthSignal[];
  moodToday: number | null;
  prefs: HealthPrefs;
};

type Candidate = {
  key: string;
  module: Module;
  /** Hours of the day when asking makes sense [from, to). */
  window: [number, number];
  importance: number;
  answered: (c: Ctx) => boolean;
  question: (c: Ctx) => string;
  chips: (c: Ctx) => Chip[];
  /** Extra weight at the most useful time (e.g. water late afternoon). */
  timingBoost?: (c: Ctx) => number;
  /** Only for these goals (e.g. caffeine timing only matters for sleep). */
  onlyForGoals?: Goal[];
};

const has = (c: Ctx, m: Metric, pred: (s: HealthSignal) => boolean = () => true) =>
  c.today.some((s) => s.metric === m && pred(s));

const scale = (metric: Metric, labels: [string, string]): Chip[] =>
  [1, 2, 3, 4, 5].map((v) => ({
    label: v === 1 ? `1 ${labels[0]}` : v === 5 ? `5 ${labels[1]}` : String(v),
    answer: { type: 'signal', metric, value_number: v },
  }));

const CANDIDATES: Candidate[] = [
  {
    key: 'sleep',
    module: 'sleep',
    window: [5, 21],
    importance: 1,
    answered: (c) => has(c, 'sleep_quality') || has(c, 'rested') || has(c, 'sleep_hours') || (has(c, 'sleep_start') && has(c, 'sleep_end')),
    question: () => 'How did you sleep last night?',
    chips: () => scale('sleep_quality', ['awful', 'great']).map((ch) => ({ ...ch, answer: { ...(ch.answer as Extract<PromptAnswer, { type: 'signal' }>), at: [7, 0] } })),
    timingBoost: (c) => (c.hour < 12 ? 1.2 : 0.8),
  },
  {
    key: 'mood',
    module: 'mood',
    window: [9, 23],
    importance: 0.9,
    answered: (c) => c.moodToday != null,
    question: () => 'How are you feeling today?',
    chips: () =>
      [
        ['😢 Low', 2],
        ['🙁', 4],
        ['😐 Okay', 6],
        ['🙂', 8],
        ['😄 Great', 10],
      ].map(([label, value]) => ({ label: String(label), answer: { type: 'mood', value: Number(value) } })),
  },
  {
    key: 'energy',
    module: 'energy',
    window: [9, 22],
    importance: 0.9,
    answered: (c) => has(c, 'energy'),
    question: () => 'How is your energy right now?',
    chips: () => scale('energy', ['drained', 'full']),
  },
  {
    key: 'water',
    module: 'hydration',
    window: [12, 22],
    importance: 0.7,
    answered: (c) => has(c, 'water_ml'),
    question: () => 'How much water so far today?',
    chips: (c) =>
      [0, 1, 2, 3, 4].map((n) => ({
        label: n === 0 ? 'None yet' : n === 4 ? '4+ glasses' : `${n} glass${n > 1 ? 'es' : ''}`,
        answer: { type: 'signal', metric: 'water_ml', value_number: n * c.prefs.glassMl, unit: 'ml' },
      })),
    // No water by mid-afternoon is a useful nudge; at noon it is mild.
    timingBoost: (c) => (c.hour >= 15 ? 1.3 : 0.8),
  },
  {
    key: 'breakfast',
    module: 'food',
    window: [10, 16],
    importance: 0.7,
    answered: (c) => has(c, 'meal', (s) => s.value_text === 'breakfast' || s.value_text === 'brunch'),
    question: () => 'What was breakfast like?',
    chips: () =>
      ['skipped', 'light', 'protein', 'carbs', 'mixed'].map((t) => ({
        label: t === 'protein' ? 'Protein (eggs, yogurt…)' : t === 'carbs' ? 'Carbs (toast, cereal…)' : t[0]!.toUpperCase() + t.slice(1),
        answer: { type: 'signal', metric: 'meal', value_text: 'breakfast', at: [8, 0], details: { tags: [t] } },
      })),
  },
  {
    key: 'caffeine',
    module: 'caffeine',
    window: [16, 23],
    importance: 0.8,
    onlyForGoals: ['sleep'],
    answered: (c) => has(c, 'caffeine'),
    question: () => 'When was your last caffeine today?',
    chips: () => [
      { label: 'None today', answer: { type: 'signal', metric: 'caffeine', value_number: 0, value_text: 'none', at: [12, 0] } },
      { label: 'Before noon', answer: { type: 'signal', metric: 'caffeine', value_number: 1, value_text: 'caffeine', at: [10, 0] } },
      { label: '12–3 pm', answer: { type: 'signal', metric: 'caffeine', value_number: 1, value_text: 'caffeine', at: [13, 30] } },
      { label: 'After 3 pm', answer: { type: 'signal', metric: 'caffeine', value_number: 1, value_text: 'caffeine', at: [16, 30] } },
    ],
  },
  {
    key: 'alcohol',
    module: 'alcohol',
    window: [18, 24],
    importance: 0.6,
    answered: (c) => has(c, 'alcohol'),
    question: () => 'Any alcohol today?',
    chips: () =>
      [0, 1, 2, 3].map((n) => ({
        label: n === 0 ? 'None' : n === 3 ? '3+' : String(n),
        answer: { type: 'signal', metric: 'alcohol', value_number: n, unit: 'drinks' },
      })),
  },
  {
    key: 'last_meal',
    module: 'food',
    window: [20, 24],
    importance: 0.6,
    answered: (c) => has(c, 'last_meal_at') || has(c, 'meal', (s) => s.value_text === 'dinner'),
    question: () => 'When did you finish eating today?',
    chips: () =>
      ([['Before 6 pm', 17, 30], ['6–7 pm', 18, 30], ['7–8 pm', 19, 30], ['8–9 pm', 20, 30], ['After 9 pm', 21, 30]] as const).map(
        ([label, h, m]) => ({ label, answer: { type: 'signal', metric: 'last_meal_at', at: [h, m] } }),
      ),
  },
  {
    key: 'screens',
    module: 'screens',
    window: [6, 12],
    importance: 0.5,
    answered: (c) => has(c, 'screen_before_bed_minutes'),
    question: () => 'Screens in bed last night?',
    chips: () =>
      ([['None', 0], ['Under 15 min', 10], ['15–30 min', 25], ['30–60 min', 45], ['1 hour+', 75]] as const).map(([label, v]) => ({
        label,
        answer: { type: 'signal', metric: 'screen_before_bed_minutes', value_number: v, unit: 'min', at: [22, 30], dayOffset: -1 },
      })),
  },
  {
    key: 'movement',
    module: 'movement',
    window: [14, 23],
    importance: 0.7,
    answered: (c) => has(c, 'exercise') || has(c, 'steps'),
    question: () => 'Did you move today?',
    chips: () => [
      { label: 'Not today', answer: { type: 'signal', metric: 'exercise', value_number: 0, value_text: 'none', unit: 'min' } },
      { label: 'Walk', answer: { type: 'signal', metric: 'exercise', value_text: 'walk' } },
      { label: 'Workout', answer: { type: 'signal', metric: 'exercise', value_text: 'workout' } },
      { label: 'Yoga / stretch', answer: { type: 'signal', metric: 'exercise', value_text: 'yoga' } },
    ],
  },
  {
    key: 'bedtime',
    module: 'sleep',
    window: [20, 24],
    importance: 0.6,
    onlyForGoals: ['sleep'],
    answered: (c) => has(c, 'planned_bedtime'),
    question: () => 'When are you planning to go to bed?',
    chips: () =>
      ([['9:30', 21, 30], ['10:00', 22, 0], ['10:30', 22, 30], ['11:00', 23, 0], ['11:30', 23, 30], ['Later', 23, 59]] as const).map(
        ([label, h, m]) => ({ label, answer: { type: 'signal', metric: 'planned_bedtime', at: [h, m] } }),
      ),
  },
  {
    key: 'stress',
    module: 'stress_focus',
    window: [12, 23],
    importance: 0.7,
    answered: (c) => has(c, 'stress'),
    question: () => 'How stressed have you felt today?',
    chips: () => scale('stress', ['calm', 'very']),
  },
  {
    key: 'social',
    module: 'mood',
    window: [17, 23],
    importance: 0.5,
    onlyForGoals: ['mood'],
    answered: (c) => has(c, 'social'),
    question: () => 'Social connection today?',
    chips: () =>
      ['too little', 'enough', 'too much'].map((t) => ({ label: t[0]!.toUpperCase() + t.slice(1), answer: { type: 'signal', metric: 'social', value_text: t } })),
  },
  {
    key: 'crash',
    module: 'energy',
    window: [15, 23],
    importance: 0.6,
    onlyForGoals: ['energy'],
    answered: (c) => has(c, 'energy_crash'),
    question: () => 'Any energy crash today?',
    chips: () => [
      { label: 'No', answer: { type: 'signal', metric: 'energy_crash', value_text: 'none' } },
      { label: 'Late morning', answer: { type: 'signal', metric: 'energy_crash', at: [11, 0] } },
      { label: 'After lunch', answer: { type: 'signal', metric: 'energy_crash', at: [14, 0] } },
      { label: 'Late afternoon', answer: { type: 'signal', metric: 'energy_crash', at: [16, 30] } },
      { label: 'Evening', answer: { type: 'signal', metric: 'energy_crash', at: [19, 0] } },
    ],
  },
];

/** Each goal's priorities, most important first (from the plan). */
const GOAL_PRIORITIES: Record<Goal, string[]> = {
  energy: ['sleep', 'breakfast', 'caffeine', 'water', 'crash', 'energy'],
  sleep: ['caffeine', 'alcohol', 'last_meal', 'screens', 'movement', 'bedtime', 'sleep'],
  mood: ['sleep', 'stress', 'social', 'movement', 'mood'],
  weight: ['last_meal', 'breakfast', 'movement', 'sleep'],
  performance: ['sleep', 'movement', 'breakfast', 'water'],
  just_journaling: ['mood', 'energy', 'sleep'],
};

function goalWeight(key: string, prefs: HealthPrefs): number {
  const base = key.startsWith('confirm:') ? key.slice(8) : key;
  // Confirms are about the metric: map to its prompt key.
  const k = base === 'sleep_quality' || base === 'rested' ? 'sleep' : base;
  let w = 0;
  const p = prefs.primaryGoal ? GOAL_PRIORITIES[prefs.primaryGoal].indexOf(k) : -1;
  if (p >= 0) w = Math.max(w, 1 - p * 0.08);
  const s = prefs.secondaryGoal ? GOAL_PRIORITIES[prefs.secondaryGoal].indexOf(k) : -1;
  if (s >= 0) w = Math.max(w, 0.7 - s * 0.05);
  if (!prefs.primaryGoal && !prefs.secondaryGoal) {
    // Skipped the goal question: balanced, light defaults.
    const i = GOAL_PRIORITIES.just_journaling.indexOf(k);
    if (i >= 0) w = Math.max(w, 0.8 - i * 0.05);
  }
  return w || 0.3;
}

function skipPenalty(key: string, prefs: HealthPrefs): number {
  const n = prefs.skipCounts[key] ?? 0;
  if (n >= STOP_AFTER_SKIPS) return 0;
  return Math.pow(0.6, n);
}

const LOW_HIGH: Partial<Record<Metric, [string, string, string]>> = {
  energy: ['energy was low', 'energy was high', 'energy'],
  stress: ['things felt calm', 'it was a stressful day', 'stress'],
  sleep_quality: ['you slept badly', 'you slept well', 'sleep'],
  rested: ['you woke up tired', 'you woke up rested', 'how rested you felt'],
  focus: ['focus was hard', 'focus was good', 'focus'],
  day_rating: ['it was a hard day', 'it was a good day', 'the day'],
};

export function gapPrompts(input: {
  now: Date;
  today: HealthSignal[];
  moodToday: number | null;
  prefs: HealthPrefs;
  todayDate: string;
}): GapPrompt[] {
  const { prefs } = input;
  const c: Ctx = { now: input.now, hour: input.now.getHours(), today: input.today, moodToday: input.moodToday, prefs };
  const skippedToday = prefs.skippedToday.date === input.todayDate ? prefs.skippedToday.ids : [];
  const journalingOnly =
    (!prefs.primaryGoal && !prefs.secondaryGoal) ||
    [prefs.primaryGoal, prefs.secondaryGoal].every((g) => g == null || g === 'just_journaling');
  const goals = [prefs.primaryGoal, prefs.secondaryGoal].filter((g): g is Goal => g != null);
  const out: GapPrompt[] = [];

  // 1. Uncertain things the user DID say: confirm, don't re-ask.
  for (const s of input.today) {
    if (s.confirmed || s.confidence >= 0.7 || !SCALE_METRICS.includes(s.metric) || s.value_number == null) continue;
    const key = `confirm:${s.metric}`;
    if (skippedToday.includes(key)) continue;
    const words = LOW_HIGH[s.metric];
    const v = s.value_number;
    const phrase = words ? (v <= 2 ? words[0] : v >= 4 ? words[1] : `${words[2]} was in the middle`) : s.metric;
    const chips: Chip[] = [
      { label: `Yes, ${v}`, answer: { type: 'confirm', signalId: s.id, value: v } },
      ...[1, 2, 3, 4, 5].filter((x) => x !== v).map((x) => ({ label: String(x), answer: { type: 'confirm', signalId: s.id, value: x } as PromptAnswer })),
      { label: 'Not right', answer: { type: 'reject', signalId: s.id } },
    ];
    const score = goalWeight(key, prefs) * 1.1 * skipPenalty(key, prefs) * (1 - s.confidence + 0.5);
    if (score > 0) {
      out.push({ key, kind: 'confirm', question: `Sounds like ${phrase} — call it ${v} out of 5?`, chips, score });
    }
  }

  // 2. Missing things that matter for this user's goal.
  for (const cand of CANDIDATES) {
    if (skippedToday.includes(cand.key)) continue;
    if (!prefs.modules.includes(cand.module) && cand.module !== 'mood') continue;
    if (journalingOnly && !['mood', 'energy', 'sleep'].includes(cand.key)) continue;
    if (cand.onlyForGoals && !cand.onlyForGoals.some((g) => goals.includes(g))) continue;
    const [from, to] = cand.window;
    if (c.hour < from || c.hour >= to) continue;
    if (cand.answered(c)) continue;
    const score = goalWeight(cand.key, prefs) * cand.importance * (cand.timingBoost?.(c) ?? 1) * skipPenalty(cand.key, prefs);
    if (score <= 0.15) continue;
    out.push({ key: cand.key, kind: 'ask', question: cand.question(c), chips: cand.chips(c), score });
  }

  return out.sort((a, b) => b.score - a.score).slice(0, MAX_PROMPTS);
}

/** Turns a chip answer into a signal draft for the given day (local date of `now`). */
export function answerToDraft(a: Extract<PromptAnswer, { type: 'signal' }>, now: Date): SignalDraft {
  let when = new Date(now);
  if (a.at) {
    when = new Date(now.getFullYear(), now.getMonth(), now.getDate() + (a.dayOffset ?? 0), a.at[0], a.at[1]);
  }
  return {
    metric: a.metric,
    value_number: a.value_number ?? null,
    value_text: a.value_text ?? null,
    unit: a.unit ?? null,
    occurred_at: when.toISOString(),
    confidence: 1,
    details: a.details ?? {},
  };
}

/** After a skip: count it, and remember it so it is not asked again today. */
export function recordSkip(prefs: HealthPrefs, key: string, todayDate: string): Pick<HealthPrefs, 'skipCounts' | 'skippedToday'> {
  const ids = prefs.skippedToday.date === todayDate ? prefs.skippedToday.ids : [];
  return {
    skipCounts: { ...prefs.skipCounts, [key]: (prefs.skipCounts[key] ?? 0) + 1 },
    skippedToday: { date: todayDate, ids: [...ids, key] },
  };
}

/** After an answer: the prompt is welcome again, so its skip count resets. */
export function recordAnswer(prefs: HealthPrefs, key: string): Pick<HealthPrefs, 'skipCounts'> {
  const { [key]: _gone, ...rest } = prefs.skipCounts;
  return { skipCounts: rest };
}

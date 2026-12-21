// Health preferences: each user's own goal, modules and routine. Pure.
import { GOALS, MODULES, suggestedModules, type Goal, type Module } from './metrics.ts';

export type HealthPrefs = {
  setupDone: boolean;
  primaryGoal: Goal | null;
  secondaryGoal: Goal | null;
  modules: Module[];
  wakeTime: string; // HH:MM
  sleepTime: string; // HH:MM
  glassMl: number;
  bottleMl: number;
  diet: string | null;
  exerciseLevel: string | null;
  caffeineBaseline: string | null;
  alcoholBaseline: string | null;
  morningOn: boolean;
  morningTime: string;
  eveningOn: boolean;
  eveningTime: string;
  middayOn: boolean;
  middayTime: string;
  /** How many times each gap prompt was skipped (fewer asks, then none). */
  skipCounts: Record<string, number>;
  /** Prompts skipped today: never asked again the same day. */
  skippedToday: { date: string; ids: string[] };
};

export const DEFAULT_PREFS: HealthPrefs = {
  setupDone: false,
  primaryGoal: null,
  secondaryGoal: null,
  modules: suggestedModules(null, null),
  wakeTime: '07:00',
  sleepTime: '23:00',
  glassMl: 250,
  bottleMl: 500,
  diet: null,
  exerciseLevel: null,
  caffeineBaseline: null,
  alcoholBaseline: null,
  morningOn: true,
  morningTime: '08:30',
  eveningOn: true,
  eveningTime: '21:00',
  middayOn: false,
  middayTime: '13:30',
  skipCounts: {},
  skippedToday: { date: '', ids: [] },
};

const isTime = (v: unknown): v is string => typeof v === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(v);
const isGoal = (v: unknown): v is Goal => typeof v === 'string' && (GOALS as readonly string[]).includes(v);

/** Builds prefs from stored rows (key -> JSON), ignoring anything malformed. */
export function prefsFromRows(rows: Record<string, string>): HealthPrefs {
  const get = (k: string): unknown => {
    try {
      return rows[k] === undefined ? undefined : JSON.parse(rows[k]!);
    } catch {
      return undefined;
    }
  };
  const d = DEFAULT_PREFS;
  const num = (k: string, def: number, min: number, max: number) => {
    const v = get(k);
    return typeof v === 'number' && v >= min && v <= max ? v : def;
  };
  const str = (k: string) => {
    const v = get(k);
    return typeof v === 'string' && v ? v : null;
  };
  const bool = (k: string, def: boolean) => {
    const v = get(k);
    return typeof v === 'boolean' ? v : def;
  };
  const modules = get('modules');
  const skipCounts = get('skipCounts');
  const skippedToday = get('skippedToday') as HealthPrefs['skippedToday'] | undefined;
  return {
    setupDone: bool('setupDone', false),
    primaryGoal: isGoal(get('primaryGoal')) ? (get('primaryGoal') as Goal) : null,
    secondaryGoal: isGoal(get('secondaryGoal')) ? (get('secondaryGoal') as Goal) : null,
    modules: Array.isArray(modules) ? MODULES.filter((m) => modules.includes(m)) : d.modules,
    wakeTime: isTime(get('wakeTime')) ? (get('wakeTime') as string) : d.wakeTime,
    sleepTime: isTime(get('sleepTime')) ? (get('sleepTime') as string) : d.sleepTime,
    glassMl: num('glassMl', d.glassMl, 50, 2000),
    bottleMl: num('bottleMl', d.bottleMl, 100, 3000),
    diet: str('diet'),
    exerciseLevel: str('exerciseLevel'),
    caffeineBaseline: str('caffeineBaseline'),
    alcoholBaseline: str('alcoholBaseline'),
    morningOn: bool('morningOn', d.morningOn),
    morningTime: isTime(get('morningTime')) ? (get('morningTime') as string) : d.morningTime,
    eveningOn: bool('eveningOn', d.eveningOn),
    eveningTime: isTime(get('eveningTime')) ? (get('eveningTime') as string) : d.eveningTime,
    middayOn: bool('middayOn', d.middayOn),
    middayTime: isTime(get('middayTime')) ? (get('middayTime') as string) : d.middayTime,
    skipCounts:
      skipCounts && typeof skipCounts === 'object'
        ? Object.fromEntries(Object.entries(skipCounts as Record<string, unknown>).filter(([, v]) => typeof v === 'number')) as Record<string, number>
        : {},
    skippedToday:
      skippedToday && typeof skippedToday.date === 'string' && Array.isArray(skippedToday.ids)
        ? skippedToday
        : { date: '', ids: [] },
  };
}

export const hhmmToParts = (t: string) => {
  const [h, m] = t.split(':').map(Number);
  return { h: h ?? 0, m: m ?? 0 };
};

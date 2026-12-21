// Health actions used by the screens: gap prompts, quick taps, mood.
import * as repo from '../db/repo';
import { confirmSignal, insertSignals, signalsForDay } from '../db/healthRepo';
import { toLocalDate } from '../lib/dates';
import { useApp } from '../store/appStore';
import { rescheduleCheckins } from './checkins';
import { answerToDraft, gapPrompts, recordAnswer, recordSkip, type Chip, type GapPrompt } from './gapPrompts';
import type { SignalDraft } from './metrics';

const today = () => toLocalDate(new Date());

/** Recomputes the (max three) follow-up questions for today and shows them. */
export async function refreshPrompts(): Promise<GapPrompt[]> {
  const { health } = useApp.getState();
  if (!health.setupDone) {
    useApp.getState().setPrompts([]);
    return [];
  }
  const date = today();
  const [signals, mood] = await Promise.all([signalsForDay(date), repo.moodForDay(date)]);
  const prompts = gapPrompts({ now: new Date(), today: signals, moodToday: mood?.mood ?? null, prefs: health, todayDate: date });
  useApp.getState().setPrompts(prompts);
  return prompts;
}

/**
 * Sets today's mood (the diary's single 1-10 value). Fills the latest entry
 * of today that has no mood yet; otherwise adds a short check-in entry.
 */
export async function setTodaysMood(mood: number, note = 'Mood check-in') {
  const date = today();
  const entries = (await repo.listDiary()).filter((e) => toLocalDate(new Date(e.created_at)) === date);
  const open = entries.find((e) => e.mood == null);
  if (open) await repo.updateDiary(open.id, { mood });
  else await repo.createDiary({ body: note, mood });
}

export async function answerPrompt(prompt: GapPrompt, chip: Chip) {
  const a = chip.answer;
  if (a.type === 'signal') await insertSignals([answerToDraft(a, new Date())], { source: 'tap' });
  else if (a.type === 'mood') await setTodaysMood(a.value);
  else if (a.type === 'confirm') await confirmSignal(a.signalId, a.value);
  else if (a.type === 'reject') await repo.softDelete('health_signals', a.signalId);
  const { health, updateHealth, bump, prompts, setPrompts } = useApp.getState();
  if (health.skipCounts[prompt.key]) await updateHealth(recordAnswer(health, prompt.key));
  setPrompts(prompts.filter((p) => p.key !== prompt.key));
  bump();
  if (health.middayOn) void rescheduleCheckins();
}

export async function skipPrompt(prompt: GapPrompt) {
  const { health, updateHealth, prompts, setPrompts } = useApp.getState();
  await updateHealth(recordSkip(health, prompt.key, today()));
  setPrompts(prompts.filter((p) => p.key !== prompt.key));
}

/** Quick tap from Today or a log sheet: these are the user's own facts. */
export async function logSignal(draft: Omit<SignalDraft, 'confidence' | 'occurred_at'> & { occurred_at?: string }) {
  const [sig] = await insertSignals(
    [{ ...draft, occurred_at: draft.occurred_at ?? new Date().toISOString(), confidence: 1 }],
    { source: 'tap' },
  );
  useApp.getState().bump();
  // The midday pulse is only for days with nothing logged: drop it now.
  if (useApp.getState().health.middayOn) void rescheduleCheckins();
  return sig!;
}

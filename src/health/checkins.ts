// Check-in notifications (morning, evening, optional midday). All local: no
// push server. A local notification's text is fixed when it is scheduled and
// iOS decides if background tasks run, so we cancel and re-schedule every
// time the app opens and whenever a diary entry or check-in is saved.
import * as Notifications from 'expo-notifications';
import * as repo from '../db/repo';
import { countSignalsForDay } from '../db/healthRepo';
import { addDays, toLocalDate } from '../lib/dates';
import { useApp } from '../store/appStore';
import { eveningMessage, middayMessage, morningMessage } from './checkinText';
import { hhmmToParts } from './prefs';

Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowBanner: true,
    shouldShowList: true,
    shouldPlaySound: false,
    shouldSetBadge: false,
  }),
});

const KIND = 'brainnest-checkin';
const DAYS_AHEAD = 7;

export async function notificationsAllowed(): Promise<boolean> {
  try {
    const p = await Notifications.getPermissionsAsync();
    return p.granted;
  } catch {
    return false;
  }
}

/** Asks once. If the user says no, check-ins still work from the Today screen. */
export async function askForNotifications(): Promise<boolean> {
  try {
    const cur = await Notifications.getPermissionsAsync();
    if (cur.granted) return true;
    if (!cur.canAskAgain) return false;
    const res = await Notifications.requestPermissionsAsync();
    return res.granted;
  } catch {
    return false;
  }
}

/** The date of the last completed morning / evening check-in (local YYYY-MM-DD). */
export async function checkinDoneDates(): Promise<{ morning: string | null; evening: string | null }> {
  const s = await repo.getAllSettings();
  return { morning: s.checkin_morning_done ?? null, evening: s.checkin_evening_done ?? null };
}

export async function markCheckinDone(kind: 'morning' | 'evening' | 'midday') {
  if (kind !== 'midday') await repo.setSetting(`checkin_${kind}_done`, toLocalDate(new Date()));
  await rescheduleCheckins();
}

async function morningTextFor(date: Date) {
  const yesterday = toLocalDate(addDays(date, -1));
  const todayStr = toLocalDate(new Date());
  // We only know about days up to today; further ahead gets the plain text.
  if (yesterday > todayStr) return morningMessage({ yesterdayMood: null, yesterdayEmotional: false, eventsToday: 0, tasksDueToday: 0 });
  const dayStr = toLocalDate(date);
  const start = new Date(date.getFullYear(), date.getMonth(), date.getDate());
  const [mood, events, tasks] = await Promise.all([
    repo.moodForDay(yesterday),
    repo.listEventsBetween(start.toISOString(), addDays(start, 1).toISOString()),
    repo.listTasks(),
  ]);
  return morningMessage({
    yesterdayMood: mood?.mood ?? null,
    yesterdayEmotional: mood?.emotional ?? false,
    eventsToday: events.length,
    tasksDueToday: tasks.filter((t) => !t.done && t.due_date === dayStr).length,
  });
}

let running: Promise<void> | null = null;

export function rescheduleCheckins(): Promise<void> {
  // Never run two at once (app open and a save can overlap).
  running = (running ?? Promise.resolve()).then(doReschedule).catch(() => undefined);
  return running;
}

async function doReschedule() {
  const { health, settings } = useApp.getState();
  // Cancel only our own check-ins.
  const scheduled = await Notifications.getAllScheduledNotificationsAsync();
  for (const n of scheduled) {
    if ((n.content.data as { kind?: string } | undefined)?.kind === KIND) {
      await Notifications.cancelScheduledNotificationAsync(n.identifier);
    }
  }
  if (!settings.onboarded || !health.setupDone || !(await notificationsAllowed())) return;

  const now = new Date();
  const done = await checkinDoneDates();
  const schedule = async (when: Date, kind: string, text: { title: string; body: string }) => {
    if (when.getTime() <= now.getTime() + 30_000) return;
    await Notifications.scheduleNotificationAsync({
      content: { title: text.title, body: text.body, data: { kind: KIND, url: `/checkin/${kind}` } },
      trigger: { type: Notifications.SchedulableTriggerInputTypes.DATE, date: when },
    });
  };

  for (let i = 0; i < DAYS_AHEAD; i++) {
    const day = addDays(now, i);
    const dayStr = toLocalDate(day);
    if (health.morningOn && done.morning !== dayStr) {
      const { h, m } = hhmmToParts(health.morningTime);
      const when = new Date(day.getFullYear(), day.getMonth(), day.getDate(), h, m);
      await schedule(when, 'morning', await morningTextFor(when));
    }
    if (health.eveningOn && done.evening !== dayStr) {
      const { h, m } = hhmmToParts(health.eveningTime);
      await schedule(new Date(day.getFullYear(), day.getMonth(), day.getDate(), h, m), 'evening', eveningMessage());
    }
  }
  // Midday pulse: optional, and only for a day with nothing logged yet.
  if (health.middayOn && (await countSignalsForDay(toLocalDate(now))) === 0) {
    const { h, m } = hhmmToParts(health.middayTime);
    await schedule(new Date(now.getFullYear(), now.getMonth(), now.getDate(), h, m), 'midday', middayMessage());
  }
}

export { Notifications };

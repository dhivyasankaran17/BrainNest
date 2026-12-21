// Text for the morning / evening check-in notifications. A local notification's
// text is fixed when it is scheduled, so this is rebuilt every time the app
// opens and whenever a diary entry or check-in is saved. Pure.

export type MorningContext = {
  yesterdayMood: number | null; // diary 1-10
  yesterdayEmotional: boolean;
  eventsToday: number;
  tasksDueToday: number;
};

export function morningMessage(c: MorningContext): { title: string; body: string } {
  if ((c.yesterdayMood != null && c.yesterdayMood <= 4) || c.yesterdayEmotional) {
    return {
      title: 'Good morning',
      body: 'Yesterday sounded heavy. How are you feeling this morning?',
    };
  }
  const plan: string[] = [];
  if (c.eventsToday) plan.push(`${c.eventsToday} event${c.eventsToday === 1 ? '' : 's'}`);
  if (c.tasksDueToday) plan.push(`${c.tasksDueToday} task${c.tasksDueToday === 1 ? '' : 's'} due`);
  return {
    title: 'Good morning',
    body: plan.length
      ? `Today: ${plan.join(' and ')}. A one-minute check-in: sleep, energy, mood.`
      : 'A one-minute check-in: how did you sleep, and how is your energy?',
  };
}

export function eveningMessage(): { title: string; body: string } {
  return { title: 'Evening check-in', body: 'How was today? Two minutes: energy, stress, what helped and what hurt.' };
}

export function middayMessage(): { title: string; body: string } {
  return { title: 'Midday pulse', body: 'Twenty seconds: energy, mood, focus, stress.' };
}

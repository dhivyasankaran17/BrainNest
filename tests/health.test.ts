import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { morningMessage } from '../src/health/checkinText.ts';
import { answerToDraft, gapPrompts, MAX_PROMPTS, recordAnswer, recordSkip, STOP_AFTER_SKIPS } from '../src/health/gapPrompts.ts';
import { extractHealth } from '../src/health/healthRules.ts';
import { signalDay, suggestedModules, trendOrder, type HealthSignal, type SignalDraft } from '../src/health/metrics.ts';
import { DEFAULT_PREFS, prefsFromRows, type HealthPrefs } from '../src/health/prefs.ts';
import { dayValues, trend } from '../src/health/stats.ts';
import { ruleSort } from '../src/lib/ruleSorter.ts';
import { parseSortReply, validateSignal } from '../src/lib/sortSchema.ts';

// Monday 21 December 2026, local time.
const at = (h: number, m = 0, d = 21) => new Date(2026, 11, d, h, m);
const SIZES = { glassMl: 250, bottleMl: 500 };
const metrics = (s: SignalDraft[]) => s.map((x) => x.metric).sort();

let n = 0;
const sig = (p: Partial<HealthSignal> & Pick<HealthSignal, 'metric'>): HealthSignal => ({
  id: `s${n++}`,
  capture_id: null,
  value_number: null,
  value_text: null,
  unit: null,
  details: {},
  occurred_at: at(9).toISOString(),
  source: 'tap',
  confidence: 1,
  confirmed: true,
  created_at: '',
  updated_at: '',
  ...p,
});
const prefs = (p: Partial<HealthPrefs> = {}): HealthPrefs => ({ ...DEFAULT_PREFS, setupDone: true, ...p });

describe('the example from the plan', () => {
  const TEXT = 'Slept badly, woke at 6:30, eggs and coffee for breakfast, walked 30 minutes after lunch, feeling tired, call the dentist tomorrow';
  for (const [label, text] of [['with commas', TEXT], ['dictated without punctuation', TEXT.replace(/,/g, '')]] as const) {
    it(`files diary + task and records the health signals (${label})`, () => {
      const now = at(18);
      const items = ruleSort(text, now);
      assert.ok(items.some((i) => i.type === 'task' && i.title === 'Call the dentist' && i.due_date === '2026-12-22'), JSON.stringify(items));
      assert.ok(items.some((i) => i.type === 'diary'));
      const s = extractHealth(text, now, SIZES);
      assert.deepEqual(metrics(s), ['caffeine', 'energy', 'exercise', 'meal', 'sleep_end', 'sleep_quality']);
      const wake = s.find((x) => x.metric === 'sleep_end')!;
      assert.equal(new Date(wake.occurred_at).getHours(), 6);
      assert.equal(new Date(wake.occurred_at).getMinutes(), 30);
      const meal = s.find((x) => x.metric === 'meal')!;
      assert.equal(meal.value_text, 'breakfast');
      assert.deepEqual(meal.details?.tags, ['eggs', 'coffee']);
      assert.equal(new Date(meal.occurred_at).getHours(), 8);
      assert.equal(new Date(s.find((x) => x.metric === 'caffeine')!.occurred_at).getHours(), 8);
      const walk = s.find((x) => x.metric === 'exercise')!;
      assert.equal(walk.value_text, 'walk');
      assert.equal(walk.value_number, 30);
      assert.equal(new Date(walk.occurred_at).getHours(), 13);
      // "feeling tired" is inferred, not a fact.
      const energy = s.find((x) => x.metric === 'energy')!;
      assert.equal(energy.value_number, 2);
      assert.ok(energy.confidence < 0.7);
    });
  }
});

describe('extractHealth', () => {
  it('records only what was said; future plans are not logged', () => {
    const s = extractHealth('I need to go for a run tomorrow and drink more water', at(10), SIZES);
    assert.equal(s.length, 0);
  });
  it('water amounts use the glass and bottle sizes', () => {
    const s = extractHealth('had 3 glasses of water and a bottle of water', at(15), { glassMl: 300, bottleMl: 750 });
    assert.equal(s.find((x) => x.metric === 'water_ml')!.value_number, 1650);
  });
  it('bedtime said in the evening is last night, never the future', () => {
    const s = extractHealth('went to bed at 11 and slept 6 hours', at(18), SIZES);
    const bed = s.find((x) => x.metric === 'sleep_start')!;
    assert.ok(new Date(bed.occurred_at) < at(18));
    assert.equal(new Date(bed.occurred_at).getDate(), 20);
    assert.equal(signalDay(bed), '2026-12-21');
  });
  it('does not count decaf or herbal tea as caffeine, and handles "no headache"', () => {
    const s = extractHealth('decaf coffee and herbal tea, no headache today', at(15), SIZES);
    assert.equal(s.length, 0);
  });
  it('medication: name only, never a dose', () => {
    const v = validateSignal({ metric: 'medication_taken', value_text: 'ibuprofen 400 mg', confidence: 0.9 }, at(9));
    assert.equal(v!.value_text, 'ibuprofen');
  });
});

describe('validateSignal / parseSortReply', () => {
  it('clamps 1-5 scales, drops unknown metrics and timeless moments', () => {
    assert.equal(validateSignal({ metric: 'energy', value_number: 9, confidence: 1 }, at(9))!.value_number, 5);
    assert.equal(validateSignal({ metric: 'mood', value_number: 3 }, at(9)), null); // mood lives on the diary
    assert.equal(validateSignal({ metric: 'sleep_end', occurred_at: null }, at(9)), null);
  });
  it('uses the capture time when no time was said', () => {
    const v = validateSignal({ metric: 'water_ml', value_number: 500, occurred_at: null, confidence: 0.9 }, at(14))!;
    assert.equal(v.occurred_at, at(14).toISOString());
  });
  it('reads items and health_signals together', () => {
    const r = parseSortReply(
      JSON.stringify({
        items: [{ type: 'task', title: 'Call the dentist', body: '', confidence: 0.9 }],
        health_signals: [
          { metric: 'caffeine', value_number: 1, value_text: 'coffee', unit: null, occurred_at: '2026-12-21T08:00:00', tags: [], portion: null, intensity: null, confidence: 0.9 },
          { metric: 'nonsense', value_number: 1 },
        ],
      }),
      at(18),
    );
    assert.equal(r.items.length, 1);
    assert.equal(r.signals.length, 1);
  });
});

describe('gap prompts', () => {
  const base = { moodToday: null as number | null, todayDate: '2026-12-21' };

  it('never more than three', () => {
    const p = gapPrompts({ ...base, now: at(21), today: [], prefs: prefs({ primaryGoal: 'sleep', secondaryGoal: 'energy', modules: suggestedModules('sleep', 'energy') }) });
    assert.ok(p.length <= MAX_PROMPTS);
    assert.equal(p.length, 3);
  });

  it('ranks by the goal the user picked', () => {
    const sleepGoal = gapPrompts({ ...base, now: at(20, 30), today: [], prefs: prefs({ primaryGoal: 'sleep', modules: suggestedModules('sleep', null) }) });
    assert.equal(sleepGoal[0]!.key, 'caffeine');
    const moodGoal = gapPrompts({ ...base, now: at(20, 30), today: [], prefs: prefs({ primaryGoal: 'mood', modules: suggestedModules('mood', null) }) });
    assert.ok(['sleep', 'stress'].includes(moodGoal[0]!.key));
    assert.ok(!moodGoal.some((p) => p.key === 'caffeine')); // caffeine timing only for a sleep goal
  });

  it('timing: no water nudge in the morning, but yes in the late afternoon', () => {
    const pr = prefs({ primaryGoal: 'energy', modules: suggestedModules('energy', null) });
    assert.ok(!gapPrompts({ ...base, now: at(8), today: [], prefs: pr }).some((p) => p.key === 'water'));
    const late = gapPrompts({ ...base, now: at(16), today: [sig({ metric: 'sleep_quality', value_number: 3 })], prefs: pr });
    assert.ok(late.some((p) => p.key === 'water'), JSON.stringify(late.map((p) => p.key)));
  });

  it('confirms an inferred signal instead of re-asking', () => {
    const inferred = sig({ metric: 'energy', value_number: 2, confidence: 0.5, confirmed: false, source: 'capture' });
    const p = gapPrompts({ ...base, now: at(11), today: [inferred], prefs: prefs({ primaryGoal: 'energy', modules: suggestedModules('energy', null) }) });
    const confirm = p.find((x) => x.kind === 'confirm')!;
    assert.match(confirm.question, /energy was low — call it 2 out of 5\?/);
    assert.ok(!p.some((x) => x.key === 'energy'));
  });

  it('a later capture fills the gap', () => {
    const pr = prefs({ primaryGoal: 'energy', modules: suggestedModules('energy', null) });
    const before = gapPrompts({ ...base, now: at(16), today: [], prefs: pr });
    assert.ok(before.some((p) => p.key === 'sleep'));
    const after = gapPrompts({ ...base, now: at(16), today: [sig({ metric: 'sleep_hours', value_number: 7 })], prefs: pr });
    assert.ok(!after.some((p) => p.key === 'sleep'));
  });

  it('skips: never again today, less often, then never', () => {
    let pr = prefs({ primaryGoal: 'energy', modules: suggestedModules('energy', null) });
    pr = { ...pr, ...recordSkip(pr, 'sleep', '2026-12-21') };
    assert.ok(!gapPrompts({ ...base, now: at(10), today: [], prefs: pr }).some((p) => p.key === 'sleep'));
    const nextDay = gapPrompts({ ...base, todayDate: '2026-12-22', now: at(10, 0, 22), today: [], prefs: pr });
    const s1 = nextDay.find((p) => p.key === 'sleep')!;
    assert.ok(s1);
    const fresh = gapPrompts({ ...base, todayDate: '2026-12-22', now: at(10, 0, 22), today: [], prefs: prefs({ primaryGoal: 'energy', modules: suggestedModules('energy', null) }) });
    assert.ok(s1.score < fresh.find((p) => p.key === 'sleep')!.score);
    const many = { ...pr, skipCounts: { sleep: STOP_AFTER_SKIPS }, skippedToday: { date: '', ids: [] } };
    assert.ok(!gapPrompts({ ...base, now: at(10), today: [], prefs: many }).some((p) => p.key === 'sleep'));
    assert.deepEqual(recordAnswer(many, 'sleep').skipCounts, {});
  });

  it('just journaling: only mood, energy, sleep', () => {
    const p = gapPrompts({ ...base, now: at(20), today: [], prefs: prefs({ primaryGoal: 'just_journaling', modules: suggestedModules('just_journaling', null) }) });
    assert.ok(p.every((x) => ['mood', 'energy', 'sleep'].includes(x.key)));
  });

  it('no goal picked: light defaults, still works', () => {
    assert.deepEqual(suggestedModules(null, null), ['sleep', 'mood', 'energy']);
    const p = gapPrompts({ ...base, now: at(12), today: [], prefs: prefs() });
    assert.ok(p.length > 0 && p.every((x) => ['mood', 'energy', 'sleep'].includes(x.key)));
  });

  it('chip answers become signals on the right day and time', () => {
    const d = answerToDraft({ type: 'signal', metric: 'screen_before_bed_minutes', value_number: 45, at: [22, 30], dayOffset: -1 }, at(9));
    assert.equal(new Date(d.occurred_at).getDate(), 20);
    assert.equal(d.confidence, 1);
  });
});

describe('baseline stats', () => {
  it('derives a day from signals and the diary mood (halved), never storing a summary', () => {
    const signals = [
      sig({ metric: 'sleep_start', occurred_at: at(23, 0, 20).toISOString() }),
      sig({ metric: 'sleep_end', occurred_at: at(6, 30).toISOString() }),
      sig({ metric: 'water_ml', value_number: 250 }),
      sig({ metric: 'water_ml', value_number: 500 }),
      sig({ metric: 'exercise', value_number: 30, value_text: 'walk' }),
      sig({ metric: 'exercise', value_number: null, value_text: 'stretch' }),
    ];
    const [d] = dayValues(['2026-12-21'], signals, [{ created_at: at(20).toISOString(), mood: 3 }]);
    assert.equal(d!.sleepHours, 7.5);
    assert.equal(d!.waterMl, 750);
    assert.equal(d!.movementMin, 30);
    assert.equal(d!.mood, 1.5);
  });

  it('averages, ranges, best/hardest and completeness', () => {
    const days = dayValues(
      ['2026-12-19', '2026-12-20', '2026-12-21'],
      [],
      [
        { created_at: at(9, 0, 19).toISOString(), mood: 8 },
        { created_at: at(9, 0, 21).toISOString(), mood: 4 },
      ],
    );
    const t = trend('mood', days);
    assert.equal(t.average, 3);
    assert.equal(t.high!.date, '2026-12-19');
    assert.equal(t.low!.date, '2026-12-21');
    assert.equal(t.daysWithData, 2);
    assert.equal(t.totalDays, 3);
  });

  it('Patterns order follows the goal', () => {
    assert.equal(trendOrder('sleep', null)[0], 'sleep');
    assert.equal(trendOrder('energy', null)[0], 'energy');
    assert.equal(trendOrder(null, null).length, 5);
  });
});

describe('morning check-in text', () => {
  it('gently references a heavy yesterday first', () => {
    assert.match(morningMessage({ yesterdayMood: 3, yesterdayEmotional: false, eventsToday: 2, tasksDueToday: 1 }).body, /^Yesterday sounded heavy/);
    assert.match(morningMessage({ yesterdayMood: 8, yesterdayEmotional: true, eventsToday: 0, tasksDueToday: 0 }).body, /^Yesterday sounded heavy/);
  });
  it('otherwise shows the plan, with no streak or shaming language', () => {
    const m = morningMessage({ yesterdayMood: 7, yesterdayEmotional: false, eventsToday: 2, tasksDueToday: 1 });
    assert.match(m.body, /2 events and 1 task due/);
    assert.doesNotMatch(m.body, /streak|missed|failed/i);
  });
});

describe('health prefs storage', () => {
  it('ignores malformed values and keeps defaults', () => {
    const p = prefsFromRows({ glassMl: '"lots"', morningTime: '"25:99"', modules: '["sleep","bogus"]', primaryGoal: '"energy"' });
    assert.equal(p.glassMl, 250);
    assert.equal(p.morningTime, DEFAULT_PREFS.morningTime);
    assert.deepEqual(p.modules, ['sleep']);
    assert.equal(p.primaryGoal, 'energy');
  });
});

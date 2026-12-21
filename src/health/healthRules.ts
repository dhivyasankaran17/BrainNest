// On-device health extraction for the "simple rules" mode. Only records what
// was actually said; unknowns stay blank. Feelings like "tired" become a
// low-confidence inferred signal that the user is asked to confirm.
import { findTimeInText, toLocalDate } from '../lib/dates.ts';
import type { SignalDraft, SignalDetails, Metric } from './metrics.ts';

export type HealthRuleOptions = { glassMl: number; bottleMl: number };

const NUM_WORDS: Record<string, number> = {
  a: 1, an: 1, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10,
  couple: 2, 'a couple of': 2, 'couple of': 2, few: 3, 'a few': 3, several: 3, half: 0.5,
};
const toNum = (s: string | undefined): number | null => {
  if (!s) return null;
  const t = s.trim().toLowerCase();
  if (/^\d+(\.\d+)?$/.test(t)) return Number(t);
  return NUM_WORDS[t] ?? null;
};
const NUM = String.raw`(\d+(?:\.\d+)?|a couple of|couple of|a few|a|an|one|two|three|four|five|six|seven|eight|nine|ten|few|several)`;

// ---------- time words ----------

function at(base: Date, h: number, m = 0, dayOffset = 0): Date {
  const d = new Date(base.getFullYear(), base.getMonth(), base.getDate() + dayOffset, h, m, 0, 0);
  return d;
}

const PHRASE_TIMES: [RegExp, number, number, number][] = [
  // [pattern, hour, minute, day offset]
  [/\blast night\b/, 21, 0, -1],
  [/\byesterday morning\b/, 8, 0, -1],
  [/\byesterday evening\b/, 19, 0, -1],
  [/\bfor breakfast\b|\bwith breakfast\b|\bat breakfast\b|\bbefore work\b|\bfirst thing\b/, 8, 0, 0],
  [/\bthis morning\b|\bin the morning\b/, 9, 0, 0],
  [/\bbefore lunch\b|\blate morning\b/, 11, 0, 0],
  [/\bfor lunch\b|\bat lunch\b|\blunchtime\b|\bwith lunch\b/, 12, 30, 0],
  [/\bafter lunch\b/, 13, 30, 0],
  [/\bthis afternoon\b|\bin the afternoon\b/, 15, 0, 0],
  [/\bafter work\b/, 17, 30, 0],
  [/\bfor dinner\b|\bat dinner\b|\bwith dinner\b|\bthis evening\b|\bin the evening\b/, 19, 0, 0],
  [/\bafter dinner\b/, 20, 0, 0],
  [/\btonight\b/, 21, 0, 0],
];

/**
 * Works out when something happened from the words near it ("after lunch",
 * "at 3pm", "around 8"). Falls back to the capture time. Never in the future.
 */
function resolveWhen(near: string, now: Date, fallbackHour?: number): Date {
  const t = near.toLowerCase();
  let d: Date | null = null;
  const explicit = findTimeInText(t);
  if (explicit) d = at(now, explicit.h, explicit.m);
  if (!d) {
    const bare = t.match(/\b(?:at|around|about|by)\s+(\d{1,2})(?::(\d{2}))?\b(?!\s*(?:minutes?|mins?|hours?|hrs?|%|glasses|cups|steps))/);
    if (bare) {
      let h = Number(bare[1]);
      if (h >= 1 && h <= 6) h += 12; // "around 3" means the afternoon
      if (h <= 23) d = at(now, h, bare[2] ? Number(bare[2]) : 0);
    }
  }
  if (!d) {
    for (const [re, h, m, off] of PHRASE_TIMES) {
      if (re.test(t)) {
        d = at(now, h, m, off);
        break;
      }
    }
  }
  if (!d && fallbackHour != null) d = at(now, fallbackHour, 0);
  if (!d) d = new Date(now);
  // Something said in a brain dump already happened: never in the future.
  if (d.getTime() > now.getTime() + 60_000) {
    const yesterday = new Date(d);
    yesterday.setDate(yesterday.getDate() - 1);
    d = /\b(?:at|around|about)\b|\d\s*(?:am|pm)/.test(t) && d.getTime() - now.getTime() > 3 * 3600e3 ? yesterday : new Date(now);
  }
  return d;
}

// Words that start the next thing someone did, so a time phrase after them
// belongs to that next thing, not this one ("coffee for breakfast walked after lunch").
const NEXT_THING = /\b(?:woke|slept|went|walked|ran|jogged|had|ate|drank|took|did|feeling|felt|then|also|i|and then|call|need|played|worked)\b/;

/**
 * Text near a match, for working out when it happened. The words right after
 * a match ("walked 30 minutes after lunch") are checked first, then the words
 * right before it ("this morning I walked").
 */
function near(text: string, index: number, length: number): string {
  const after = text.slice(index + length, index + length + 40).split(/[,.;!?]/)[0] ?? '';
  const stop = after.search(NEXT_THING);
  const afterOwn = stop > 0 ? after.slice(0, stop) : after;
  const before = (text.slice(Math.max(0, index - 25), index).split(/[,.;!?]/).pop() ?? '').split(NEXT_THING).pop() ?? '';
  return `${text.slice(index, index + length)}${afterOwn}|${before}`;
}

/** resolveWhen for a near() string: the "after" part wins over the "before" part. */
function whenNear(n: string, now: Date, fallbackHour?: number): Date {
  const [after = '', before = ''] = n.split('|');
  const probe = resolveWhen(after, now, undefined);
  if (probe.getTime() !== now.getTime() || /\bnow\b/.test(after)) return probe;
  return resolveWhen(before, now, fallbackHour);
}

// ---------- helpers ----------

const FUTURE = /\b(?:need to|have to|want to|going to|gonna|will|should|plan(?:ning)? to|tomorrow|later|next)\b/i;
const NEGATED = (before: string) => /\b(?:no|not|never|didn't|did not|without|skip(?:ped)?)\s+(?:\w+\s+)?$/i.test(before);

function draft(metric: Metric, when: Date, p: Partial<SignalDraft> & { details?: SignalDetails } = {}): SignalDraft {
  return {
    metric,
    value_number: p.value_number ?? null,
    value_text: p.value_text ?? null,
    unit: p.unit ?? null,
    occurred_at: when.toISOString(),
    confidence: p.confidence ?? 0.8,
    details: p.details ?? {},
  };
}

function minutesFrom(s: string): number | null {
  const t = s.toLowerCase();
  let m = t.match(/\b(\d+(?:\.\d+)?)\s*(?:-\s*)?(?:minutes?|mins?)\b/);
  if (m) return Math.round(Number(m[1]));
  m = t.match(/\b(\d+(?:\.\d+)?)\s*(?:hours?|hrs?)\b/);
  if (m) return Math.round(Number(m[1]) * 60);
  if (/\bhalf an hour\b/.test(t)) return 30;
  if (/\b(?:an|one) hour and a half\b|\bhour and a half\b/.test(t)) return 90;
  if (/\b(?:an|one) hour\b/.test(t)) return 60;
  if (/\bquarter of an hour\b/.test(t)) return 15;
  return null;
}

// ---------- the extractor ----------

export function extractHealth(text: string, now: Date, opts: HealthRuleOptions): SignalDraft[] {
  const src = text.replace(/[\u2018\u2019]/g, "'");
  const lower = src.toLowerCase();
  const out: SignalDraft[] = [];
  const nowMs = now.getTime();

  // Sleep quality: "slept badly", "didn't sleep well", "slept great".
  {
    const bad = lower.match(/\b(?:slept|sleep was|night was|had a)\s+(?:really\s+|so\s+|very\s+|pretty\s+)?(badly|bad|poorly|terribly|terrible|awful|horribly|restlessly|rough(?:ly)?)\b|\b(didn't sleep well|did not sleep well|couldn't sleep|barely slept|tossed and turned|bad night|rough night|terrible night)\b/);
    const good = lower.match(/\bslept\s+(?:really\s+|so\s+|very\s+)?(well|great|amazing|amazingly|soundly|like a baby|deeply)\b|\b(great night's sleep|good night's sleep|good night of sleep)\b/);
    const ok = lower.match(/\bslept\s+(okay|ok|fine|alright|all right)\b/);
    if (bad) out.push(draft('sleep_quality', at(now, 7), { value_number: /really|so|very|terribl|awful|horribl/.test(bad[0]) ? 1 : 2, confidence: 0.6 }));
    else if (good) out.push(draft('sleep_quality', at(now, 7), { value_number: /really|so|amazing|like a baby/.test(good[0]) ? 5 : 4, confidence: 0.6 }));
    else if (ok) out.push(draft('sleep_quality', at(now, 7), { value_number: 3, confidence: 0.6 }));
  }

  // Wake time: "woke at 6:30", "got up around 7".
  {
    const m = lower.match(/\b(?:woke(?:\s+up)?|got up|was up|wake up was)\s+(?:at|around|about|by)\s+(\d{1,2})(?::(\d{2}))?\s*(am|pm|a\.m\.|p\.m\.)?/);
    if (m) {
      let h = Number(m[1]) % 24;
      if (m[3]?.startsWith('p') && h < 12) h += 12;
      let d = at(now, h, m[2] ? Number(m[2]) : 0);
      if (d.getTime() > nowMs + 3600e3) d = at(now, h, m[2] ? Number(m[2]) : 0, -1);
      out.push(draft('sleep_end', d, { confidence: 0.9 }));
    }
  }

  // Bedtime: "went to bed at 11", "fell asleep around 1am".
  {
    const m = lower.match(/\b(?:went to bed|went to sleep|fell asleep|got to bed|slept|in bed|lights out)\s+(?:at|around|about|by)\s+(\d{1,2})(?::(\d{2}))?\s*(am|pm|a\.m\.|p\.m\.)?/);
    if (m && !FUTURE.test(lower.slice(Math.max(0, (m.index ?? 0) - 25), m.index))) {
      let h = Number(m[1]) % 24;
      const ampm = m[3];
      if (ampm?.startsWith('p') && h < 12) h += 12;
      else if (ampm?.startsWith('a') && h === 12) h = 0;
      else if (!ampm) h = h >= 7 && h <= 11 ? h + 12 : h === 12 ? 0 : h; // 9-11 means evening; 1-5 means after midnight
      // An evening bedtime mentioned in the morning was last night.
      const evening = h >= 12;
      const morningCapture = now.getHours() < 15;
      let d = at(now, h, m[2] ? Number(m[2]) : 0, evening && morningCapture ? -1 : 0);
      if (d.getTime() > nowMs) d = at(now, h, m[2] ? Number(m[2]) : 0, -1); // "went to bed at 11" = last night
      out.push(draft('sleep_start', d, { confidence: 0.85 }));
    }
  }

  // Hours slept: "slept 6 hours", "got 7.5 hours of sleep".
  {
    const m =
      lower.match(/\bslept\s+(?:for\s+)?(?:only\s+|about\s+|around\s+|maybe\s+|like\s+)?(\d+(?:\.\d+)?|one|two|three|four|five|six|seven|eight|nine|ten)(\s+and a half)?\s*(?:hours?|hrs?)\b/) ??
      lower.match(/\b(\d+(?:\.\d+)?|one|two|three|four|five|six|seven|eight|nine|ten)(\s+and a half)?\s*(?:hours?|hrs?)\s+of\s+sleep\b/);
    if (m) {
      const h = (toNum(m[1]) ?? 0) + (m[2] ? 0.5 : 0);
      if (h > 0 && h <= 16) out.push(draft('sleep_hours', at(now, 7), { value_number: h, unit: 'h', confidence: 0.9 }));
    }
  }

  // Caffeine: "eggs and coffee for breakfast", "two coffees", "chai at 4".
  {
    const re = new RegExp(`(?:\\b${NUM}\\s+(?:cups?\\s+of\\s+|mugs?\\s+of\\s+)?)?\\b(coffees?|lattes?|espressos?|cappuccinos?|americanos?|flat whites?|cold brews?|teas?|chai|matcha|energy drinks?|red bull|colas?|coke)\\b`, 'gi');
    let m: RegExpExecArray | null;
    const seen = new Set<number>();
    while ((m = re.exec(lower))) {
      const before = lower.slice(Math.max(0, m.index - 25), m.index);
      const word = m[2]!;
      if (/\b(?:herbal|decaf|chamomile|peppermint|caffeine[- ]free|rooibos)\s*$/.test(before)) continue;
      if (/^\s*(?:shop|table|break|maker|machine|towel|party)\b/.test(lower.slice(m.index + m[0].length))) continue;
      if (NEGATED(before) || FUTURE.test(before.split(/[,.]/).pop() ?? '')) continue;
      if (seen.has(m.index)) continue;
      seen.add(m.index);
      const count = toNum(m[1]) ?? (/s$/.test(word) && !/^(?:chai|matcha)$/.test(word) && word !== 'teas' ? 2 : 1);
      const kind = word.replace(/s$/, '').replace(/^tea$/, 'tea').replace(/^coke$|^cola$/, 'cola').replace(/^red bull$/, 'energy drink');
      const when = whenNear(near(lower, m.index, m[0].length), now);
      out.push(draft('caffeine', when, { value_number: count, value_text: kind, unit: 'drinks', confidence: 0.85 }));
    }
  }

  // Meals: "eggs and coffee for breakfast", "had salad for lunch", "skipped breakfast".
  {
    const DEFAULT: Record<string, [number, number]> = { breakfast: [8, 0], brunch: [10, 30], lunch: [12, 30], dinner: [19, 0], supper: [19, 0], snack: [now.getHours(), now.getMinutes()] };
    const add = (type: string, tags: string[], whenText: string, conf: number) => {
      const t = type === 'supper' ? 'dinner' : type;
      if (out.some((s) => s.metric === 'meal' && s.value_text === t)) return;
      const [h, mm] = DEFAULT[type] ?? [now.getHours(), 0];
      const clock = findTimeInText((whenText.split('|')[0] ?? '').replace(/\bfor (?:breakfast|lunch|dinner|brunch)\b/, ''));
      let when = clock ? at(now, clock.h, clock.m) : at(now, h, mm);
      if (when.getTime() > nowMs) when = new Date(now);
      out.push(draft('meal', when, { value_text: t, details: { tags }, confidence: conf }));
    };
    let m: RegExpExecArray | null;
    const skipped = /\b(?:skipped|no|didn't (?:eat|have)|did not (?:eat|have))\s+(breakfast|lunch|dinner)\b/g;
    while ((m = skipped.exec(lower))) add(m[1]!, ['skipped'], '', 0.9);

    const forMeal = /\bfor\s+(breakfast|brunch|lunch|dinner|supper|a snack|snack)\b/g;
    while ((m = forMeal.exec(lower))) {
      const preceding = lower.slice(0, m.index);
      const piece = preceding
        .split(/,|;|\.|\b(?:had|ate|eaten|having|got|woke|slept|feeling|felt|then|walked|went)\b|\d[\d:.]*\s*(?:am|pm)?/)
        .pop()!
        .trim();
      const tags = piece
        .split(/\band\b|\bwith\b|&|\+/)
        .map((x) => x.trim().replace(/^(?:some|a|an|the|my|just|only)\s+/, '').replace(/\s+/g, ' '))
        .filter((x) => x && x.split(' ').length <= 3);
      add(m[1]!.replace(/^a /, ''), tags.slice(0, 6), near(lower, m.index, m[0].length), tags.length ? 0.85 : 0.7);
    }
    const wasMeal = /\b(breakfast|brunch|lunch|dinner|supper)\s+(?:was|:)\s+([^,.;]+)/g;
    while ((m = wasMeal.exec(lower))) {
      const tags = m[2]!.split(/\band\b|\bwith\b|&/).map((x) => x.trim().replace(/^(?:some|a|an|the|just)\s+/, '')).filter((x) => x && x.split(' ').length <= 3);
      add(m[1]!, tags.slice(0, 6), '', 0.85);
    }
    const hadMeal = /\b(?:had|ate)\s+(?:a\s+)?(?:late\s+|early\s+|big\s+|light\s+|quick\s+)?(breakfast|brunch|lunch|dinner|supper)\b/g;
    while ((m = hadMeal.exec(lower))) add(m[1]!, [], near(lower, m.index, m[0].length), 0.8);

    const last = lower.match(/\b(?:finished eating|stopped eating|last meal(?: was)?|ate last)\s+(?:at|around|about|by)\s+(\d{1,2})(?::(\d{2}))?\s*(am|pm)?/);
    if (last) {
      let h = Number(last[1]);
      if (last[3]?.startsWith('p') && h < 12) h += 12;
      else if (!last[3] && h >= 1 && h <= 11) h += 12;
      const d = at(now, h % 24, last[2] ? Number(last[2]) : 0, now.getHours() < 12 ? -1 : 0);
      out.push(draft('last_meal_at', d, { confidence: 0.85 }));
    }
  }

  // Water: "3 glasses of water", "a litre of water", "2 bottles water".
  {
    const re = new RegExp(`\\b${NUM}\\s+(glass(?:es)?|bottles?|cups?|liters?|litres?|l|ml|millilit(?:er|re)s?)\\s+(?:of\\s+)?water\\b`, 'gi');
    let total = 0;
    let first: RegExpExecArray | null = null;
    let m: RegExpExecArray | null;
    while ((m = re.exec(lower))) {
      if (NEGATED(lower.slice(Math.max(0, m.index - 20), m.index))) continue;
      const n = toNum(m[1]) ?? 1;
      const u = m[2]!;
      const ml = /^glass|^cup/.test(u) ? n * opts.glassMl : /^bottle/.test(u) ? n * opts.bottleMl : /^l$|^lit/.test(u) ? n * 1000 : n;
      total += ml;
      first ??= m;
    }
    if (total > 0 && first) {
      out.push(draft('water_ml', whenNear(near(lower, first.index, first[0].length), now), { value_number: Math.round(total), unit: 'ml', confidence: 0.85 }));
    }
  }

  // Exercise: "walked 30 minutes after lunch", "went for a run", "did yoga".
  {
    const KINDS: [RegExp, string][] = [
      [/\b(?:walked|went for a walk|took a walk|had a walk|walking|a walk)\b/g, 'walk'],
      [/\b(?:ran|jogged|went for a run|went running|went jogging|a run)\b/g, 'run'],
      [/\b(?:cycled|biked|bike ride|went cycling|cycling)\b/g, 'cycling'],
      [/\b(?:swam|went swimming|swimming)\b/g, 'swim'],
      [/\b(?:did yoga|yoga class|yoga)\b/g, 'yoga'],
      [/\b(?:pilates)\b/g, 'pilates'],
      [/\b(?:stretched|did some stretching|stretching)\b/g, 'stretch'],
      [/\b(?:worked out|work out at the gym|went to the gym|gym session|lifted weights|weights session|strength training|workout)\b/g, 'workout'],
      [/\b(?:hiked|went hiking|a hike)\b/g, 'hike'],
      [/\b(?:danced|dance class)\b/g, 'dance'],
    ];
    const used: [number, number][] = [];
    for (const [re, kind] of KINDS) {
      re.lastIndex = 0;
      let m: RegExpExecArray | null;
      while ((m = re.exec(lower))) {
        const start = m.index;
        if (used.some(([a, b]) => start >= a && start < b)) continue;
        const before = lower.slice(Math.max(0, start - 30), start).split(/[,.;]/).pop() ?? '';
        if (FUTURE.test(before) || NEGATED(before)) continue;
        if (out.some((s) => s.metric === 'exercise' && s.value_text === kind)) continue;
        const ctx = near(lower, start, m[0].length + 25);
        const minutes = minutesFrom(lower.slice(Math.max(0, start - 15), start + m[0].length + 30).split(/[,.;]/).find((x) => /\d|hour/.test(x)) ?? ctx);
        const intensity = /\b(?:hard|intense|tough|exhausting|sprint)\b/.test(ctx) ? 8 : /\b(?:easy|light|gentle|slow|short)\b/.test(ctx) ? 3 : undefined;
        used.push([start, start + m[0].length]);
        out.push(
          draft('exercise', whenNear(ctx, now), {
            value_number: minutes,
            value_text: kind,
            unit: minutes != null ? 'min' : null,
            details: intensity ? { intensity } : {},
            confidence: 0.85,
          }),
        );
      }
    }
  }

  // Steps
  {
    const m = lower.match(/\b(\d{1,3}(?:,\d{3})+|\d{3,6})\s+steps\b/);
    if (m) out.push(draft('steps', new Date(now), { value_number: Number(m[1]!.replace(/,/g, '')), unit: 'steps', confidence: 0.9 }));
  }

  // Energy: explicit number, or inferred from words (low confidence: to confirm).
  {
    const explicit = lower.match(/\benergy\s+(?:is|was|at|of|level)?\s*(?:a\s+)?([1-5])(?:\s*(?:\/|out of)\s*5)?\b/);
    if (explicit) {
      out.push(draft('energy', new Date(now), { value_number: Number(explicit[1]), confidence: 0.9 }));
    } else {
      const low = lower.match(/\b(tired|exhausted|drained|sluggish|wiped out|low energy|no energy|fatigued|knackered|sleepy|worn out|run down)\b/);
      const high = lower.match(/\b(energetic|full of energy|lots of energy|loads of energy|buzzing|great energy|high energy|energized|energised)\b/);
      if (low && !NEGATED(lower.slice(Math.max(0, low.index! - 15), low.index))) {
        out.push(draft('energy', new Date(now), { value_number: 2, confidence: 0.5 }));
      } else if (high && !NEGATED(lower.slice(Math.max(0, high.index! - 15), high.index))) {
        out.push(draft('energy', new Date(now), { value_number: 4, confidence: 0.5 }));
      }
    }
  }

  // Stress: explicit number, or inferred; with a source when one is named.
  {
    const explicit = lower.match(/\bstress\s+(?:is|was|at|level)?\s*(?:a\s+)?([1-5])(?:\s*(?:\/|out of)\s*5)?\b/);
    const inferred = lower.match(/\b(stressed|stressful|anxious|overwhelmed|tense|under pressure|panicking)\b/);
    if (explicit || (inferred && !NEGATED(lower.slice(Math.max(0, inferred.index! - 15), inferred.index)))) {
      const source = /\b(?:work|job|boss|deadline|meeting|office|client)\b/.test(lower)
        ? 'work'
        : /\b(?:kids?|children|family|husband|wife|partner|mum|mom|dad|parents|in-laws)\b/.test(lower)
          ? 'family'
          : /\b(?:money|bills?|rent|mortgage|debt|finances)\b/.test(lower)
            ? 'money'
            : /\b(?:health|doctor|sick|ill|hospital)\b/.test(lower)
              ? 'health'
              : null;
      out.push(draft('stress', new Date(now), { value_number: explicit ? Number(explicit[1]) : 4, value_text: source, confidence: explicit ? 0.9 : 0.5 }));
    }
  }

  // Symptoms (tags only; wellness, not diagnosis).
  {
    const SYMPTOMS: [RegExp, string][] = [
      [/\b(?:headache|head ache|head hurts)\b/, 'headache'],
      [/\bmigraine\b/, 'migraine'],
      [/\b(?:nausea|nauseous|queasy)\b/, 'nausea'],
      [/\bsore throat\b/, 'sore throat'],
      [/\b(?:cough|coughing)\b/, 'cough'],
      [/\b(?:congested|stuffy nose|blocked nose|runny nose)\b/, 'congested'],
      [/\b(?:cramps|cramping)\b/, 'cramps'],
      [/\b(?:back pain|back hurts|backache)\b/, 'back pain'],
      [/\b(?:stomach ache|stomachache|tummy ache|upset stomach)\b/, 'stomach ache'],
      [/\bbloated\b/, 'bloated'],
      [/\bdizzy\b/, 'dizzy'],
      [/\b(?:sore muscles|muscles are sore|feeling sore|i'm sore|so sore)\b/, 'sore'],
      [/\bstiff\b/, 'stiff'],
    ];
    for (const [re, tag] of SYMPTOMS) {
      const m = lower.match(re);
      if (m && !NEGATED(lower.slice(Math.max(0, m.index! - 15), m.index))) {
        out.push(draft('symptom', whenNear(near(lower, m.index!, m[0].length), now), { value_text: tag, confidence: 0.8 }));
      }
    }
  }

  // Alcohol
  {
    const m = lower.match(new RegExp(`\\b${NUM}\\s+(glass(?:es)?\\s+of\\s+(?:wine|champagne|prosecco|whisky|whiskey)|wines?|beers?|pints?|cocktails?|shots?|drinks)\\b`));
    if (m && !NEGATED(lower.slice(Math.max(0, m.index! - 15), m.index))) {
      const kind = /wine|champagne|prosecco/.test(m[2]!) ? 'wine' : /beer|pint/.test(m[2]!) ? 'beer' : /cocktail/.test(m[2]!) ? 'cocktail' : /shot|whisk/.test(m[2]!) ? 'spirits' : null;
      out.push(draft('alcohol', whenNear(near(lower, m.index!, m[0].length), now, 20), {
        value_number: toNum(m[1]) ?? 1,
        value_text: kind,
        unit: 'drinks',
        confidence: kind ? 0.85 : 0.6,
      }));
    }
  }

  // Nap, sunlight, meditation
  {
    const nap = lower.match(/\b(?:took|had)\s+a\s+(?:(\d+)[\s-]*(?:minute|min)\s+|quick\s+|short\s+|long\s+)?nap\b|\bnapped(?:\s+for\s+(\d+)\s*(?:minutes|mins))?/);
    if (nap) {
      const mins = Number(nap[1] ?? nap[2]) || null;
      out.push(draft('nap_minutes', whenNear(near(lower, nap.index!, nap[0].length), now), { value_number: mins, unit: mins ? 'min' : null, confidence: 0.85 }));
    }
    const sun = lower.match(/\b(?:got some sun(?:light)?|sat (?:out )?in the sun|some sunlight|sunshine walk|outside in the sun)\b/);
    if (sun) {
      const mins = minutesFrom(near(lower, sun.index!, sun[0].length));
      out.push(draft('sunlight_minutes', whenNear(near(lower, sun.index!, sun[0].length), now), { value_number: mins, unit: mins ? 'min' : null, confidence: 0.8 }));
    }
    const med = lower.match(/\bmeditat(?:ed|ion|ing)\b/);
    if (med && !FUTURE.test(lower.slice(Math.max(0, med.index! - 25), med.index))) {
      const mins = minutesFrom(near(lower, med.index!, med[0].length));
      out.push(draft('meditation_minutes', whenNear(near(lower, med.index!, med[0].length), now), { value_number: mins, unit: mins ? 'min' : null, confidence: 0.85 }));
    }
  }

  // Medication / supplements: the name only. Never a dose.
  {
    const m = lower.match(/\btook\s+(?:my\s+)?(meds|medication|medicine|vitamins?|supplements?|iron|vitamin\s+\w|magnesium|[a-z]+\s+(?:tablet|pill)s?)\b/);
    if (m) out.push(draft('medication_taken', whenNear(near(lower, m.index!, m[0].length), now), { value_text: m[1]!.replace(/\s+/g, ' '), confidence: 0.85 }));
  }

  // Screens before bed: "scrolled in bed for 40 minutes".
  {
    const m = lower.match(/\b(?:scrolled|on my phone|on the phone|watched tv|netflix|screens?)\b[^.,;]*?\b(?:in bed|before bed|before sleep)\b|\b(?:in bed|before bed)\b[^.,;]*?\b(?:scrolling|on my phone|screens?|tv)\b/);
    if (m) {
      const mins = minutesFrom(m[0]);
      if (mins != null) out.push(draft('screen_before_bed_minutes', at(now, 22, 0, now.getHours() < 15 ? -1 : 0), { value_number: mins, unit: 'min', confidence: 0.8 }));
    }
  }

  // Weight (volunteered only)
  {
    const m = lower.match(/\bweigh(?:ed|t is|t was|s)?\s+(?:in\s+at\s+)?(\d{2,3}(?:\.\d)?)\s*(kg|kilos?|lbs?|pounds)\b/);
    if (m) {
      const v = Number(m[1]);
      const kg = /^kg|^kilo/.test(m[2]!) ? v : Math.round(v * 0.4536 * 10) / 10;
      out.push(draft('weight_kg', new Date(now), { value_number: kg, unit: 'kg', confidence: 0.9 }));
    }
  }

  // Keep a stable order: by time.
  return out.sort((a, b) => a.occurred_at.localeCompare(b.occurred_at));
}

/** Same calendar day helper used by tests and the review card. */
export const dayOf = (iso: string) => toLocalDate(new Date(iso));


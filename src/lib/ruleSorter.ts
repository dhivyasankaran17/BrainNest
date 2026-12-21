// Basic on-device sorter used when AI sorting is off (if the user enables
// "simple rules"). It never touches the network. It is deliberately modest:
// anything it is unsure about gets a low confidence and waits in Unsorted.
//
// Dictated text often has no full stops, or has them in the wrong place, so
// this does not rely on punctuation alone: it also splits where a new
// intention starts ("I need to…", "remind me…", "idea…", "add … to the list").
import { addDays, findDateInText, findTimeInText, fromLocalDate, toLocalDate } from './dates.ts';
import type { SortedItem } from './sortSchema.ts';

const blank = (type: SortedItem['type']): SortedItem => ({
  type,
  title: '',
  body: '',
  mood: null,
  emotional: false,
  due_date: null,
  start_at: null,
  end_at: null,
  remind_at: null,
  list_name: null,
  checklist_items: [],
  tags: [],
  confidence: 0.7,
});

const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const capitalize = (s: string) => (s ? s[0]!.toUpperCase() + s.slice(1) : s);

// ---------- segmentation ----------

// Phrases that start a new thought. Matched case-insensitively.
const INTENT = String.raw`(?:i|we)\s+(?:really\s+|still\s+|also\s+|just\s+|definitely\s+)?(?:need|have|got|must|should|gotta|ought|want)\s+to\b|i'?ve\s+got\s+to\b|i\s+must\b|remind\s+me\b|don'?t\s+forget\b|(?:to\s*do|todo)\b`;
const IDEA_START = String.raw`(?:i\s+(?:have|had|got)\s+)?(?:an?\s+|another\s+|new\s+)?idea\b`;
const LIST_START = String.raw`(?:please\s+)?add\s+[^.!?]+?\s+to\s+(?:the\s+|my\s+|our\s+)?[\w'-]+(?:\s+[\w'-]+)?\s+list\b`;
const EVENT_START = String.raw`(?:i\s+have\s+|there's\s+|there\s+is\s+)?(?:an?\s+)?(?:meeting|appointment)\b`;
// "…and I feel exhausted", "I'm so tired": a feeling, which belongs in the diary.
const FEELING_START = String.raw`(?:i|we)\s+(?:feel|felt|am\s+feeling|was\s+feeling)\b|(?:i'm|i\s+am|we're)\s+(?:so|really|very|feeling|just|completely|totally)\b`;
// A plain instruction to oneself in the middle of a dump: "…feeling tired call the dentist tomorrow".
const COMMAND_START = String.raw`(?:call|phone|ring|buy|pay|book|email|text|schedule|pick\s+up|drop\s+off|renew|submit|send|order|cancel|return|reply\s+to|follow\s+up|remember\s+to)\b`;
const STARTERS = new RegExp(`\\b(?:${INTENT}|${IDEA_START}|${LIST_START}|${EVENT_START}|${FEELING_START}|${COMMAND_START})`, 'gi');
const COMMAND_RE = new RegExp(`^${COMMAND_START}`, 'i');
const COMMAND_NOT_NEXT = new Set(['as', 'is', 'was', 'are', 'were', 'of', 'and', 'or', 'club', 'shop', 'store', 'list', 'that', 'which', 'went', 'came', 'from', 'about', 'like', 'set', 'series', 'cover', 'fair', 'launch']);
// Words before a verb-looking word that make it a noun or part of the same thought ("a call", "the email", "I'll call").
const COMMAND_GLUE = new Set(['a', 'an', 'the', 'my', 'your', 'his', 'her', 'our', 'their', 'this', 'that', 'in', 'of', 'to', 'for', 'on', 'at', 'with', 'by', 'i', 'we', 'you', 'he', 'she', 'they', "i'll", "we'll", "i'd", 'will', 'would', 'could', 'can', 'should', 'must', 'or', 'phone', 'video', 'conference', 'work', 'long', 'quick', 'first', 'last', 'next', 'every', 'gift', 'post']);

const LEADING_FILLER = /^(?:and|but|so|also|plus|then|oh|um|uh|okay|ok|anyway|and then|also,)\s+/i;
const TRAILING_FILLER = /[\s,;:-]+(?:and|but|so|because|also|then|plus|which)?$/i;
// Words that make a bare "idea" part of the sentence before it ("a good idea").
const IDEA_GLUE = new Set(['a', 'an', 'the', 'my', 'good', 'great', 'bad', 'this', 'that', 'no', 'any', 'of', 'your', 'his', 'her', 'their', 'our', 'new', 'another', 'brilliant', 'some']);

function tidy(s: string): string {
  let t = s.trim();
  for (let i = 0; i < 3; i++) t = t.replace(LEADING_FILLER, '');
  return t.replace(TRAILING_FILLER, '').replace(/^[,;:\s-]+/, '').trim();
}

const words = (s: string) => s.trim().split(/\s+/).filter(Boolean);

/** Splits one sentence into clauses wherever a new intention starts. */
function splitClauses(sentence: string): string[] {
  const cuts: number[] = [];
  STARTERS.lastIndex = 0;
  let m: RegExpExecArray | null;
  while ((m = STARTERS.exec(sentence))) {
    const idx = m.index;
    if (idx === 0) continue;
    const before = sentence.slice(cuts.length ? cuts[cuts.length - 1] : 0, idx);
    const prevWords = words(before.toLowerCase().replace(/[^\w\s']/g, ' '));
    const prev = prevWords[prevWords.length - 1] ?? '';
    // "I want to add milk…": the add belongs to the intention already open.
    if (prev === 'to') continue;
    // "I had a good idea", "a meeting I enjoyed": part of the same sentence.
    if (/^idea/i.test(m[0]) && IDEA_GLUE.has(prev)) continue;
    if (COMMAND_RE.test(m[0])) {
      if (COMMAND_GLUE.has(prev)) continue;
      // "coloring book as a gift", "book club", "order is": a noun, not an instruction.
      const next = (sentence.slice(idx + m[0].length).trim().toLowerCase().match(/^[\w']+/) ?? [''])[0];
      if (!next || COMMAND_NOT_NEXT.has(next)) continue;
    }
    if (/^(?:an?\s+)?(?:meeting|appointment)/i.test(m[0]) && ['a', 'an', 'the', 'my', 'our', 'that', 'this', 'had', 'long', 'good', 'bad'].includes(prev)) continue;
    // Never leave a one-word scrap behind.
    if (words(tidy(before)).length < 2) continue;
    cuts.push(idx);
    STARTERS.lastIndex = idx + m[0].length;
  }
  const parts: string[] = [];
  let start = 0;
  for (const c of cuts) {
    parts.push(sentence.slice(start, c));
    start = c;
  }
  parts.push(sentence.slice(start));
  return parts.map(tidy).filter((p) => p.length > 0);
}

function splitIntoClauses(text: string): string[] {
  return text
    .replace(/([.!?])\s+/g, '$1\n')
    .split(/\n+/)
    .map((s) => s.trim())
    .filter(Boolean)
    .flatMap(splitClauses);
}

// ---------- feelings ----------

const NEG_WORDS = [
  'overwhelm', 'overwhelmed', 'overwhelming', 'stress', 'stressed', 'stressful', 'anxious', 'anxiety', 'exhausted',
  'exhausting', 'drained', 'sad', 'tired', 'upset', 'angry', 'mad', 'furious', 'lonely', 'alone', 'worried', 'worry',
  'worrying', 'awful', 'terrible', 'horrible', 'miserable', 'cried', 'crying', 'cry', 'tears', 'frustrated',
  'frustrating', 'annoyed', 'annoying', 'irritated', 'nervous', 'scared', 'afraid', 'panic', 'panicked',
  'disappointed', 'disappointing', 'hurt', 'heartbroken', 'depressed', 'feeling down', 'feeling low', 'feel down',
  'feel low', 'struggling', 'struggle',
  'tense', 'burnt out', 'burned out', 'worn out', 'fed up', 'sick of', "can't cope", 'cannot cope', 'hard day',
  'bad day', 'rough day', 'tough day', 'long day', 'rough', 'tough', 'heavy', 'fought', 'fighting', 'argument',
  'argued', 'yelled', 'shouted', 'guilty', 'ashamed', 'hopeless', 'helpless', 'dreading', 'dread',
  'headache', 'unwell', 'sleepless', "couldn't sleep", 'chaotic', 'chaos',
];
const POS_WORDS = [
  'happy', 'happier', 'grateful', 'thankful', 'blessed', 'excited', 'exciting', 'amazing', 'wonderful', 'great day',
  'good day', 'lovely', 'joy', 'joyful', 'proud', 'loved', 'delighted', 'thrilled', 'relieved', 'calm', 'peaceful',
  'content', 'fun', 'glad', 'awesome', 'fantastic', 'laughed', 'laughing', 'smiled', 'productive', 'energized',
  'energetic', 'confident', 'hopeful', 'beautiful', 'perfect', 'best day', 'enjoyed', 'relaxed', 'cheerful',
];
const toRe = (list: string[]) =>
  new RegExp(`\\b(?:${[...list].sort((a, b) => b.length - a.length).map(escapeRe).join('|')})\\b`, 'gi');
const NEG_RE = toRe(NEG_WORDS);
const SEVERE_RE = /\b(?:hopeless|helpless|depressed|heartbroken|miserable|can't cope|cannot cope|can't go on|worthless|devastated|breaking down)\b/i;
const POS_RE = toRe(POS_WORDS);
const INTENSIFIER = /\b(?:so|very|really|extremely|super|completely|totally|incredibly|too|truly|deeply|absolutely)$/;
const NEGATION = /\b(?:not|never|no|hardly|barely)\b|n't\b|\bdont\b|\bdidnt\b|\bwasnt\b|\bisnt\b/;

/** Reads the emotional tone of diary text. Returns mood 1-10 (or null) and whether it was a big day. */
export function readFeelings(text: string): { mood: number | null; emotional: boolean } {
  const lower = text.toLowerCase();
  let neg = 0;
  let pos = 0;
  let intense = 0;
  const scan = (re: RegExp, positive: boolean) => {
    re.lastIndex = 0;
    let m: RegExpExecArray | null;
    while ((m = re.exec(lower))) {
      const before = words(lower.slice(Math.max(0, m.index - 30), m.index)).slice(-3).join(' ');
      const negated = NEGATION.test(before);
      const strong = INTENSIFIER.test(before.trim());
      if (positive) {
        if (negated) neg += 1; // "not happy"
        else pos += 1;
      } else if (!negated) {
        neg += 1; // "not stressed" is simply not counted
      }
      if (strong && !negated) intense += 1;
    }
  };
  scan(NEG_RE, false);
  scan(POS_RE, true);

  if (neg === 0 && pos === 0) return { mood: null, emotional: false };
  if (neg > 0 && pos === 0) {
    // A hard day reads as 2-4. Only words of real despair go down to 1.
    const floor = SEVERE_RE.test(lower) ? 1 : 2;
    return { mood: Math.max(floor, 4 - (neg - 1) - intense), emotional: true };
  }
  if (pos > 0 && neg === 0) {
    const mood = Math.min(10, 7 + (pos - 1) + intense);
    return { mood, emotional: mood >= 9 };
  }
  // Mixed feelings: lean towards whichever was said more.
  const mood = Math.min(8, Math.max(3, Math.round(5 + (pos - neg))));
  return { mood, emotional: neg >= 2 || intense > 0 };
}

// ---------- classification ----------

function cleanTitle(s: string): string {
  return capitalize(
    s
      .replace(
        /^(?:(?:i|we)\s+(?:really\s+|still\s+|also\s+|just\s+|definitely\s+)?(?:need|have|got|must|should|gotta|ought|want)\s+to|i'?ve\s+got\s+to|i\s+must|remind\s+me\s+to|remind\s+me\s+(?:about|of)?|don'?t\s+forget\s+to|don'?t\s+forget|to\s*do:?|todo:?)\s+/i,
        '',
      )
      .replace(/[.!?,;:]+$/, '')
      .trim(),
  ).slice(0, 120);
}

function atTime(localDate: string, h: number, m: number): string {
  const d = fromLocalDate(localDate);
  d.setHours(h, m, 0, 0);
  return d.toISOString();
}

// Everyday groceries and household supplies. Used to recognise shopping that
// belongs on the Groceries list rather than as a task.
const GROCERIES = new Set(
  (
    'milk eggs egg bread butter cheese yogurt yoghurt curd rice flour atta dal lentils sugar salt pepper oil ghee tea ' +
    'coffee spinach onions onion tomatoes tomato potatoes potato garlic ginger carrots carrot apples apple bananas ' +
    'banana oranges orange grapes berries strawberries fruit fruits vegetables veggies chicken fish meat mutton prawns ' +
    'cereal oats pasta noodles juice water chips biscuits cookies snacks cream paneer tofu coriander cilantro chillies ' +
    'chilies lemons lemon limes lettuce cucumber cucumbers peppers capsicum beans peas corn honey jam ketchup sauce ' +
    'soap shampoo conditioner toothpaste detergent tissues diapers nappies wipes groceries bread sandwich buns ' +
    'avocado avocados mushrooms broccoli cauliflower cabbage okra eggplant brinjal mango mangoes watermelon ' +
    'nuts almonds cashews raisins dates chocolate icecream ice-cream foil bin-bags batteries toilet paper'
  ).split(/\s+/),
);

const isGrocery = (item: string) =>
  item
    .toLowerCase()
    .split(/\s+/)
    .some((w) => GROCERIES.has(w.replace(/[^\w-]/g, '')));

function splitList(s: string): string[] {
  const parts = s
    .split(/,|\band\b|&|\bplus\b/i)
    .map((x) => x.trim().replace(/^(?:some|a|an|the|more|a\s+few|a\s+bit\s+of|a\s+packet\s+of)\s+/i, ''))
    .filter(Boolean);
  // Dictation often drops commas: "milk eggs and spinach". If every word of a
  // chunk is a grocery, it is several items; otherwise ("peanut butter") one.
  return parts.flatMap((p) => {
    const w = p.split(/\s+/);
    return w.length > 1 && w.every((x) => GROCERIES.has(x.toLowerCase())) ? w : [p];
  });
}

/**
 * "I need to buy milk eggs and spinach", "pick up bread", "we're out of milk":
 * groceries go on the Groceries list. Returns null when it is not shopping for
 * groceries ("buy a gift for mum" stays a task).
 */
function groceryItems(clause: string, dateMatch: string | null): string[] | null {
  let t = clause;
  if (dateMatch) t = t.replace(new RegExp(`\\s*(?:on\\s+|by\\s+)?${escapeRe(dateMatch)}`, 'i'), '');
  const m =
    t.match(/\b(?:buy|get|grab|pick\s+up|order|purchase)\s+(?:some\s+|more\s+)?(.+)$/i) ??
    t.match(/\b(?:we(?:'re|\s+are)\s+out\s+of|(?:we|i)\s+ran\s+out\s+of|running\s+(?:low|out)\s+(?:on|of)|we\s+need)\s+(?:some\s+|more\s+)?(.+)$/i);
  if (!m) return null;
  const object = m[1]!
    .replace(/\s+(?:from|at)\s+(?:the\s+)?(?:store|shop|supermarket|market|costco|walmart|target|tesco|aldi|lidl|trader joe's)\b.*$/i, '')
    .replace(/\s+(?:today|tonight|this\s+week|later)$/i, '')
    .replace(/[.!?]+$/, '');
  if (/\bfor\s+(?:my\s+|the\s+)?\w+/i.test(object) && !/\bfor\s+(?:dinner|lunch|breakfast|the\s+week|the\s+house|home)\b/i.test(object)) {
    return null; // "buy a gift for mum"
  }
  const items = splitList(object);
  return items.length > 0 && items.every(isGrocery) ? items : null;
}

const INTENT_RE = new RegExp(`\\b(?:${INTENT})`, 'i');
const REMINDER_RE = /\bremind\s+me\b|\bdon'?t\s+forget\b/i;
// A clause that starts with a plain instruction to oneself: "call the plumber".
const IMPERATIVE_RE =
  /^(?:please\s+)?(?:call|phone|ring|buy|pay|book|email|e-mail|text|message|schedule|pick\s+up|drop\s+off|finish|submit|renew|check|send|order|return|cancel|clean|fix|post|print|sign|reply\s+to|write\s+to|follow\s+up)\b/i;
// "I had a meeting", "went to the appointment": already happened.
const PAST_RE = /\b(?:had|was|were|went|attended|did|finished|got\s+back)\b/i;
// "I should have…" is a regret, not a to-do.
const REGRET_RE = /\bshould(?:\s+have|'ve|\s+'ve)\b/i;
const IMPERATIVE_BUY_RE = /^(?:please\s+)?(?:buy|get|grab|pick\s+up|order)\b/i;
const PRONOUN_RE = /\b(?:that|it|this|them|those)\b/i;

const NOT_NOUNS = new Set(['lot', 'bit', 'few', 'little', 'day', 'morning', 'evening', 'night', 'week', 'time', 'while', 'moment']);
const DONE_TO_IT = /\b(scheduled|sent|ordered|booked|submitted|posted|uploaded|shared|drafted|prepared|printed|signed|paid|filed|wrote|written)\b/gi;

/**
 * "Check that" after "I set up an email and scheduled it" becomes
 * "Check the scheduled email", so the task makes sense on its own later.
 */
function resolveReference(title: string, prev: string): string {
  const nouns = [...prev.matchAll(/\b(?:a|an|the|my|our|this|that|his|her|their)\s+([a-z][a-z-]+)/gi)]
    .map((m) => m[1]!.toLowerCase())
    .filter((n) => !NOT_NOUNS.has(n));
  const noun = nouns[0];
  if (!noun) return title;
  const done = [...prev.matchAll(DONE_TO_IT)].map((m) => m[1]!.toLowerCase());
  const adjective = done.length ? done[done.length - 1]!.replace(/^wrote$/, 'written') + ' ' : '';
  return title.replace(/\b(?:that|it|this)\b/i, `the ${adjective}${noun}`);
}

export function ruleSort(text: string, now: Date = new Date()): SortedItem[] {
  const items: SortedItem[] = [];
  const diary: string[] = [];
  let previous: string | null = null;

  // iPhone keyboards and dictation type curly apostrophes and quotes (I’m, don’t).
  const normalized = text.replace(/[\u2018\u2019\u02BC]/g, "'").replace(/[\u201C\u201D]/g, '"');

  for (const clause of splitIntoClauses(normalized)) {
    const lower = clause.toLowerCase();
    const prevClause = previous;
    previous = clause;

    // "Add milk, eggs and spinach to the grocery list"
    const list = clause.match(
      /^(?:(?:i|we)\s+(?:need|want|have)\s+to\s+)?(?:please\s+)?add\s+(.+?)\s+to\s+(?:the\s+|my\s+|our\s+)?(.+?)\s+list\b/i,
    );
    if (list) {
      const name = capitalize(list[2]!.trim());
      items.push({
        ...blank('checklist_items'),
        title: name,
        list_name: /^(?:grocer|shopping|food)/i.test(name) ? 'Groceries' : name,
        checklist_items: splitList(list[1]!).map(capitalize),
        confidence: 0.8,
      });
      continue;
    }

    // "Idea: …", "idea Tamil alphabet coloring book", "I have an idea for …"
    const idea =
      clause.match(/^(?:i\s+(?:have|had|got)\s+)?(?:an?\s+|another\s+|new\s+)?idea\s*(?:[:\-–]|is\s+(?:to\s+)?|for\s+|about\s+)?\s*(.+)$/i) ??
      clause.match(/^what\s+if\s+(.+)$/i);
    if (idea && idea[1]!.trim().length > 2) {
      const body = capitalize(idea[1]!.replace(/[.!?]+$/, '').trim());
      items.push({ ...blank('idea'), title: body.slice(0, 80), body, confidence: 0.75 });
      continue;
    }

    const hasIntent = INTENT_RE.test(clause) && !REGRET_RE.test(clause);
    // "Today I need to pay the bill on Friday": the date that matters comes
    // after the intention, so look there first.
    const intentAt = hasIntent ? clause.search(INTENT_RE) : -1;
    const date =
      (intentAt > 0 ? findDateInText(clause.slice(intentAt), now) : null) ?? findDateInText(clause, now);
    const time = findTimeInText(clause);
    const isReminder = REMINDER_RE.test(clause);

    // Meetings / appointments with a date and time become events (unless already past).
    if (
      /\b(?:meeting|meet|appointment|dinner|lunch|call\s+with|party|interview|class|session|visit)\b/i.test(lower) &&
      date && time && !PAST_RE.test(clause)
    ) {
      const start = atTime(date.date, time.h, time.m);
      const s = new Date(start);
      items.push({
        ...blank('event'),
        title: cleanTitle(
          clause
            .replace(new RegExp(`\\s*(?:on\\s+)?${escapeRe(date.match)}`, 'i'), '')
            .replace(/\s*\bat\s+\d{1,2}(?::\d{2})?\s*(?:am|pm|a\.m\.|p\.m\.)?/i, '')
            .replace(/^(?:i\s+have\s+|there's\s+|there\s+is\s+)?(?:an?\s+)?/i, ''),
        ),
        body: clause,
        start_at: start,
        end_at: new Date(s.getTime() + 60 * 60 * 1000).toISOString(),
        remind_at: new Date(s.getTime() - 60 * 60 * 1000).toISOString(),
        confidence: 0.7,
      });
      continue;
    }

    // Shopping for groceries goes on the Groceries list, not into Tasks.
    if (hasIntent || IMPERATIVE_BUY_RE.test(clause) || /\b(?:out\s+of|ran\s+out|running\s+(?:low|out)|we\s+need)\b/i.test(clause)) {
      const groceries = groceryItems(intentAt > 0 ? clause.slice(intentAt) : clause, date?.match ?? null);
      if (groceries) {
        items.push({
          ...blank('checklist_items'),
          title: 'Groceries',
          list_name: 'Groceries',
          checklist_items: groceries.map(capitalize),
          confidence: 0.75,
        });
        continue;
      }
    }

    // Only an actual intention is a task. "I have set up an email and
    // scheduled it" describes something already done, so it is diary context.
    if (hasIntent || isReminder || IMPERATIVE_RE.test(clause)) {
      const due = date?.date ?? null;
      let remind: string | null = null;
      if (isReminder) {
        remind = due ? atTime(due, time?.h ?? 9, time?.m ?? 0) : time ? atTime(toLocalDate(now), time.h, time.m) : null;
        if (remind && new Date(remind) < now) {
          remind = atTime(toLocalDate(addDays(now, 1)), time?.h ?? 9, time?.m ?? 0);
        }
      }
      let title = intentAt > 0 ? clause.slice(intentAt) : clause;
      if (date) title = title.replace(new RegExp(`\\s*(?:on\\s+|by\\s+)?${escapeRe(date.match)}`, 'i'), '');
      if (time && isReminder) title = title.replace(/\s*\bat\s+\d{1,2}(?::\d{2})?\s*(?:am|pm|a\.m\.|p\.m\.)?/i, '');
      title = cleanTitle(title);
      // "Check that tomorrow": keep what "that" refers to, so the task makes sense later.
      const needsContext = prevClause != null && PRONOUN_RE.test(title);
      if (needsContext) title = resolveReference(title, prevClause!);
      items.push({
        ...blank('task'),
        title: title || cleanTitle(clause),
        body: needsContext ? `${capitalize(prevClause!)}. ${capitalize(clause)}.` : clause,
        due_date: due,
        remind_at: remind,
        confidence: 0.7,
      });
      continue;
    }

    diary.push(clause);
  }

  if (diary.length) {
    const body = diary.map((d) => capitalize(d.replace(/[.!?]+$/, ''))).join('. ') + '.';
    const { mood, emotional } = readFeelings(body);
    items.unshift({
      ...blank('diary'),
      title: body.split(/\s+/).slice(0, 6).join(' '),
      body,
      mood,
      emotional,
      // A reflective note with feelings is almost certainly a diary entry;
      // a short fragment with none might not be.
      confidence: body.length > 40 || mood != null ? 0.65 : 0.5,
    });
  }
  return items;
}

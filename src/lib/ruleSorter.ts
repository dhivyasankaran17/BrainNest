// Basic on-device sorter used when AI sorting is off (if the user enables
// "simple rules"). It never touches the network. It is deliberately modest:
// anything it is unsure about gets a low confidence and waits in Unsorted.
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

function cleanTitle(s: string): string {
  return capitalize(
    s
      .replace(/^(remind me to|remind me|i need to|i have to|i must|i should|todo:?|to do:?|don't forget to)\s+/i, '')
      .replace(/[.!?]+$/, '')
      .trim(),
  ).slice(0, 120);
}

function splitSentences(text: string): string[] {
  return text
    .replace(/([.!?])\s+/g, '$1\n')
    .split(/\n+/)
    .map((s) => s.trim())
    .filter(Boolean);
}

function atTime(localDate: string, h: number, m: number): string {
  const d = fromLocalDate(localDate);
  d.setHours(h, m, 0, 0);
  return d.toISOString();
}

function splitList(s: string): string[] {
  return s
    .split(/,|\band\b|&/i)
    .map((x) => x.trim().replace(/^(some|a|an|the)\s+/i, ''))
    .filter(Boolean);
}

const SAD = /\b(overwhelmed|stressed|anxious|exhausted|sad|tired|upset|angry|lonely|worried|awful|terrible|cried|crying|frustrated|heavy|hard day)\b/i;
const HAPPY = /\b(happy|grateful|excited|amazing|wonderful|great day|joy|proud|loved|delighted|thrilled)\b/i;

export function ruleSort(text: string, now: Date = new Date()): SortedItem[] {
  const items: SortedItem[] = [];
  const diary: string[] = [];

  for (const sentence of splitSentences(text)) {
    const lower = sentence.toLowerCase();

    // "Add milk, eggs and spinach to the grocery list"
    const list = sentence.match(/^(?:please\s+)?add\s+(.+?)\s+to\s+(?:the\s+|my\s+)?(.+?)\s+list\b/i);
    if (list) {
      const name = capitalize(list[2]!.trim());
      items.push({
        ...blank('checklist_items'),
        title: name,
        list_name: /^grocer/i.test(name) ? 'Groceries' : name,
        checklist_items: splitList(list[1]!),
        confidence: 0.8,
      });
      continue;
    }

    // "Idea: ..."
    const idea = sentence.match(/^(?:new\s+)?idea\s*[:\-–]\s*(.+)$/i) ?? sentence.match(/^what if\s+(.+)$/i);
    if (idea) {
      const body = idea[1]!.replace(/[.!?]+$/, '');
      items.push({ ...blank('idea'), title: capitalize(body).slice(0, 80), body: capitalize(body), confidence: 0.75 });
      continue;
    }

    const date = findDateInText(sentence, now);
    const time = findTimeInText(sentence);

    // Meetings / appointments with a time become events.
    if (/\b(meeting|meet|appointment|dinner|lunch|call with|party|interview|class)\b/i.test(lower) && date && time) {
      const start = atTime(date.date, time.h, time.m);
      const s = new Date(start);
      items.push({
        ...blank('event'),
        title: cleanTitle(sentence.replace(new RegExp(escapeRe(date.match), 'i'), '').replace(/\bat \d{1,2}(:\d{2})?\s*(am|pm)?/i, '')),
        body: sentence,
        start_at: start,
        end_at: new Date(s.getTime() + 60 * 60 * 1000).toISOString(),
        remind_at: new Date(s.getTime() - 60 * 60 * 1000).toISOString(),
        confidence: 0.7,
      });
      continue;
    }

    const isReminder = /\bremind me\b|\bdon't forget\b/i.test(lower);
    const isTask = /\b(i need to|i have to|i must|i should|todo|to do|call|buy|pay|book|email|text|schedule|pick up|finish|submit|renew)\b/i.test(lower);
    if (isReminder || isTask) {
      const due = date?.date ?? null;
      let remind: string | null = null;
      if (isReminder) {
        remind = due
          ? atTime(due, time?.h ?? 9, time?.m ?? 0)
          : time
            ? atTime(toLocalDate(now), time.h, time.m)
            : null;
        if (remind && new Date(remind) < now) {
          remind = atTime(toLocalDate(addDays(now, 1)), time?.h ?? 9, time?.m ?? 0);
        }
      }
      let title = cleanTitle(sentence);
      if (date) title = cleanTitle(title.replace(new RegExp(`\\s*(on\\s+)?${escapeRe(date.match)}`, 'i'), ''));
      items.push({
        ...blank('task'),
        title,
        body: sentence,
        due_date: due,
        remind_at: remind,
        confidence: isTask || isReminder ? 0.7 : 0.55,
      });
      continue;
    }

    diary.push(sentence);
  }

  if (diary.length) {
    const body = diary.join(' ');
    const sad = SAD.test(body);
    const happy = HAPPY.test(body);
    items.unshift({
      ...blank('diary'),
      title: body.split(/\s+/).slice(0, 6).join(' '),
      body,
      mood: sad ? 3 : happy ? 8 : null,
      emotional: sad || happy,
      // A long reflective note is almost certainly a diary entry; a single
      // short fragment might not be.
      confidence: body.length > 40 || sad || happy ? 0.65 : 0.5,
    });
  }
  return items;
}

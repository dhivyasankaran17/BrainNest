// The only call BrainNest makes to the internet in Phase 1: the optional AI
// sorting request, sent straight from the phone to Anthropic with the user's
// own API key. No developer server sits in between.
import { AI_TIMEOUT_MS, ANTHROPIC_API_URL, ANTHROPIC_API_VERSION, CLAUDE_MODEL } from '../config.ts';
import { timezoneName, toLocalIsoWithOffset } from './dates.ts';
import { parseSortReply, SORT_JSON_SCHEMA, type SortReply } from './sortSchema.ts';

export type AiErrorKind = 'offline' | 'timeout' | 'auth' | 'rate_limit' | 'server' | 'bad_reply' | 'refused';

export class AiError extends Error {
  /** "offline", "timeout", rate limits and server errors are worth retrying later; the others need the user. */
  readonly kind: AiErrorKind;
  constructor(message: string, kind: AiErrorKind) {
    super(message);
    this.kind = kind;
  }
  get retryable() {
    return this.kind === 'offline' || this.kind === 'timeout' || this.kind === 'rate_limit' || this.kind === 'server';
  }
}

const SYSTEM_PROMPT = `You sort a person's spoken or typed brain dump for their private journal app.
Split it into items and health signals and return JSON only, matching the provided schema.

Item types:
- diary: feelings, reflections, what happened. Keep the person's own words in "body". Set "mood" 1-10 (your best read of their emotional state; 1 = very low, 10 = wonderful) and "emotional" true if they sound sad, stressed, anxious, overwhelmed, or very joyful. Combine all reflective sentences of one dump into a single diary item.
- task: something they need to do. "due_date" is a YYYY-MM-DD date when one is stated or implied.
- reminder: use only when they ask to be reminded of something that is not itself a task. If they say "remind me to <do something> on <day>", make a TASK with due_date that day and remind_at at 09:00 that morning (unless they give a time).
- idea: a thought for the future, a project, a gift idea, something to explore.
- event: something happening at a specific time, often with someone (meeting, appointment, dinner). Set "start_at"; if no end is given set "end_at" one hour later; set "remind_at" one hour before "start_at".
- checklist_items: things to add to a named list. Everyday groceries and household supplies to buy ("I need to buy milk eggs and spinach", "we're out of bread") go on the "Groceries" list as checklist_items, not as a task; a one-off purchase that needs thought ("buy a birthday gift for mum") is a task. Put the list name in "list_name" (use "Groceries" for grocery/shopping-for-food lists) and each thing as its own string in "checklist_items" (e.g. ["Milk", "Eggs", "Spinach"]). Do not create a task for these.

Health signals (the "health_signals" list). Also record wellness facts the person actually said, as separate signals, IN ADDITION to the items above (the diary entry still keeps their words):
- metrics: sleep_start / sleep_end (bed and wake times; occurred_at is the time), sleep_hours, sleep_quality, rested, energy, stress, focus, day_rating (all 1-5 in value_number), water_ml (value_number in ml; a glass is GLASS_ML ml, a bottle BOTTLE_ML ml), caffeine (value_text = drink, value_number = how many), alcohol (value_number = drinks), meal (value_text = breakfast/lunch/dinner/snack, tags = foods, or tags ["skipped"]), last_meal_at, exercise (value_text = type, value_number = minutes, intensity 1-10 only if said), steps, sunlight_minutes, nap_minutes, meditation_minutes, symptom (value_text = a short tag like "headache"), screen_before_bed_minutes, medication_taken (value_text = name only, never a dose), weight_kg, energy_crash, social, cycle.
- occurred_at: resolve "after lunch", "around 8", "last night", "for breakfast" against the capture time given. Use null when no time is implied (the capture time is then used). Never invent a time for bed or wake.
- Only what was actually said. Unknowns stay null; never guess amounts. Things planned for the future ("I need to go for a run") are tasks, not signals.
- Inferred feelings are low-confidence signals, not facts: "feeling tired" is energy 2 with confidence about 0.5; "stressed about work" is stress 4, value_text "work", confidence about 0.5. Something stated plainly ("energy 2 out of 5", "slept 6 hours", "woke at 6:30") has confidence 0.9.
- Mood is NOT a health signal: it stays on the diary item (1-10).
- This is wellness journaling, not medical advice: do not interpret symptoms.

Rules:
- The text is often voice dictation: full stops may be missing or in the wrong place, and words may run together. Split by meaning, not by punctuation.
- Only something the person still intends to do is a task. Things they say they already did ("I set up an email and scheduled it for 10am") are context: put them in the diary item, not in a task. If a task refers back to it ("I have to check that tomorrow"), write a self-contained title such as "Check the scheduled email went out".
- One dump can produce several items. Do not invent anything that was not said.
- Titles are short (2-8 words). "body" uses their own words.
- Resolve relative dates ("tomorrow", "next Friday", "in two weeks", "on the 5th") against the current local date/time given. "Next <weekday>" means the nearest upcoming one.
- Datetimes are ISO 8601 with the local UTC offset given, e.g. 2026-12-22T18:00:00-05:00. Dates are YYYY-MM-DD.
- Use null for fields that do not apply. mood and emotional apply to diary only (use null / false otherwise).
- tags: 0-3 short lowercase words (e.g. "family", "work", "health").
- confidence 0.0-1.0: how sure you are about the type and details. Use below 0.6 when the meaning is unclear.`;

type ContentBlock = { type: string; text?: string };
type ApiReply = {
  content?: ContentBlock[];
  stop_reason?: string;
  error?: { type?: string; message?: string };
};

function userMessage(text: string, now: Date): string {
  return (
    `Capture time (local date/time when this was said): ${toLocalIsoWithOffset(now)} (${now.toLocaleDateString('en-US', { weekday: 'long' })})\n` +
    `Timezone: ${timezoneName()}\n\n` +
    `Brain dump:\n"""\n${text}\n"""`
  );
}

async function post(apiKey: string, body: object): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), AI_TIMEOUT_MS);
  try {
    return await fetch(ANTHROPIC_API_URL, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'x-api-key': apiKey,
        'anthropic-version': ANTHROPIC_API_VERSION,
      },
      body: JSON.stringify(body),
      signal: controller.signal,
    });
  } catch (e) {
    if ((e as Error)?.name === 'AbortError') throw new AiError('Sorting took too long.', 'timeout');
    throw new AiError('No internet connection.', 'offline');
  } finally {
    clearTimeout(timer);
  }
}

function errorFor(status: number, reply: ApiReply | null): AiError {
  const msg = reply?.error?.message ?? `HTTP ${status}`;
  if (status === 401 || status === 403) return new AiError('Your Anthropic API key was not accepted. Check it in Settings.', 'auth');
  if (status === 429) return new AiError('Anthropic says you are sending too many requests or are out of credit.', 'rate_limit');
  if (status >= 500) return new AiError('Anthropic is having trouble right now.', 'server');
  return new AiError(`Anthropic rejected the request: ${msg}`, 'bad_reply');
}

export type SortSizes = { glassMl: number; bottleMl: number };

export async function sortWithClaude(
  apiKey: string,
  text: string,
  now: Date = new Date(),
  sizes: SortSizes = { glassMl: 250, bottleMl: 500 },
): Promise<SortReply> {
  const base = {
    model: CLAUDE_MODEL,
    max_tokens: 8000,
    system: SYSTEM_PROMPT.replace('GLASS_ML', String(sizes.glassMl)).replace('BOTTLE_ML', String(sizes.bottleMl)),
    output_config: { effort: 'low' },
    messages: [{ role: 'user', content: userMessage(text, now) }],
  };

  let res = await post(apiKey, {
    ...base,
    output_config: { ...base.output_config, format: { type: 'json_schema', schema: SORT_JSON_SCHEMA } },
  });
  let reply = (await res.json().catch(() => null)) as ApiReply | null;

  // If structured output is not accepted for this model/account, fall back to
  // plain JSON instructions (the reply is validated either way).
  if (res.status === 400 && /output_config|format|schema/i.test(reply?.error?.message ?? '')) {
    res = await post(apiKey, base);
    reply = (await res.json().catch(() => null)) as ApiReply | null;
  }
  if (!res.ok) throw errorFor(res.status, reply);
  if (reply?.stop_reason === 'refusal') throw new AiError('Claude declined to sort this capture.', 'refused');

  const textOut = (reply?.content ?? [])
    .filter((b) => b.type === 'text' && typeof b.text === 'string')
    .map((b) => b.text)
    .join('');
  try {
    return parseSortReply(textOut, now);
  } catch (e) {
    throw new AiError(`Could not read Claude's reply (${(e as Error).message}).`, 'bad_reply');
  }
}

/** Cheap request used by the "Test key" button in Settings. */
export async function testApiKey(apiKey: string): Promise<void> {
  const res = await post(apiKey, {
    model: CLAUDE_MODEL,
    max_tokens: 16,
    output_config: { effort: 'low' },
    messages: [{ role: 'user', content: 'Reply with the word ok.' }],
  });
  if (!res.ok) throw errorFor(res.status, (await res.json().catch(() => null)) as ApiReply | null);
}

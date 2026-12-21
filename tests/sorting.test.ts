import assert from 'node:assert/strict';
import { afterEach, describe, it } from 'node:test';
import { findDateInText, normalizeDate, normalizeDateTime, toLocalDate } from '../src/lib/dates.ts';
import { ruleSort } from '../src/lib/ruleSorter.ts';
import { parseSortReply, validateItem } from '../src/lib/sortSchema.ts';
import { AiError, sortWithClaude } from '../src/lib/claude.ts';

// Monday 21 December 2026, 10:00 local time.
const NOW = new Date(2026, 11, 21, 10, 0, 0);

describe('dates', () => {
  it('resolves relative dates', () => {
    assert.equal(findDateInText('call the dentist tomorrow', NOW)?.date, '2026-12-22');
    assert.equal(findDateInText('pay the bill on Friday', NOW)?.date, '2026-12-25');
    assert.equal(findDateInText('next Tuesday at 6pm', NOW)?.date, '2026-12-22');
    assert.equal(findDateInText('in two weeks', NOW)?.date, '2027-01-04');
    assert.equal(findDateInText('on the 5th', NOW)?.date, '2027-01-05');
    assert.equal(findDateInText('Monday', NOW)?.date, '2026-12-28'); // said on a Monday -> next week
    assert.equal(findDateInText('next week', NOW)?.date, '2026-12-28');
    assert.equal(findDateInText('this weekend', NOW)?.date, '2026-12-26');
    assert.equal(findDateInText('next month', NOW)?.date, '2027-01-21');
    assert.equal(findDateInText('nothing here', NOW), null);
  });

  it('normalises model datetimes', () => {
    assert.equal(normalizeDateTime('2026-12-22T18:00:00Z'), '2026-12-22T18:00:00.000Z');
    assert.equal(normalizeDateTime('nonsense'), null);
    assert.equal(normalizeDateTime(null), null);
    // No offset = local wall time
    const local = new Date(normalizeDateTime('2026-12-22T18:00')!);
    assert.equal(local.getHours(), 18);
    assert.equal(normalizeDate('2026-12-25'), '2026-12-25');
    assert.equal(normalizeDate('2026-12-25T09:00:00'), '2026-12-25');
  });
});

describe('validateItem', () => {
  it('rejects unknown types and empty items', () => {
    assert.equal(validateItem({ type: 'photo', title: 'x' }), null);
    assert.equal(validateItem({ type: 'task', title: '', body: '' }), null);
    assert.equal(validateItem({ type: 'checklist_items', checklist_items: [] }), null);
  });

  it('clamps mood and confidence, drops mood on non-diary items', () => {
    const d = validateItem({ type: 'diary', body: 'hard day', mood: 14, emotional: true, confidence: 3 })!;
    assert.equal(d.mood, 10);
    assert.equal(d.confidence, 1);
    assert.equal(d.emotional, true);
    const t = validateItem({ type: 'task', title: 'x', mood: 3, emotional: true, confidence: 0.9 })!;
    assert.equal(t.mood, null);
    assert.equal(t.emotional, false);
  });

  it('lowers confidence for events without a start time', () => {
    const e = validateItem({ type: 'event', title: 'Meeting', confidence: 0.95 })!;
    assert.ok(e.confidence < 0.6);
  });
});

describe('parseSortReply', () => {
  it('reads JSON inside code fences', () => {
    const { items, signals } = parseSortReply('```json\n{"items":[{"type":"idea","title":"Coloring book","body":"","confidence":0.9}]}\n```');
    assert.equal(items.length, 1);
    assert.equal(items[0]!.type, 'idea');
    assert.equal(signals.length, 0);
  });
  it('throws on non-JSON', () => {
    assert.throws(() => parseSortReply('sorry, I cannot'));
  });
});

describe('ruleSort (on-device fallback) handles the four spec examples', () => {
  it('1. diary + task + idea', () => {
    const items = ruleSort(
      "I'm so overwhelmed today, the kids fought all morning. I need to call the dentist tomorrow. Idea: Tamil alphabet coloring book as a Diwali gift set.",
      NOW,
    );
    const diary = items.find((i) => i.type === 'diary')!;
    const task = items.find((i) => i.type === 'task')!;
    const idea = items.find((i) => i.type === 'idea')!;
    assert.ok(diary.mood! <= 4);
    assert.equal(diary.emotional, true);
    assert.ok(diary.confidence >= 0.6);
    assert.equal(task.due_date, '2026-12-22');
    assert.match(task.title, /call the dentist/i);
    assert.match(idea.title, /Tamil alphabet/);
  });

  it('2. reminder -> task due Friday with a morning reminder', () => {
    const [t] = ruleSort('Remind me to pay the electricity bill on Friday', NOW);
    assert.equal(t!.type, 'task');
    assert.equal(t!.due_date, '2026-12-25');
    const r = new Date(t!.remind_at!);
    assert.equal(toLocalDate(r), '2026-12-25');
    assert.equal(r.getHours(), 9);
    assert.match(t!.title, /pay the electricity bill/i);
  });

  it('3. meeting -> event with reminder 1 hour before', () => {
    const [e] = ruleSort('Meeting with my uncle next Tuesday at 6pm about SpeakApp', NOW);
    assert.equal(e!.type, 'event');
    const start = new Date(e!.start_at!);
    assert.equal(toLocalDate(start), '2026-12-22');
    assert.equal(start.getHours(), 18);
    assert.equal(new Date(e!.remind_at!).getHours(), 17);
  });

  it('4. grocery list', () => {
    const [c] = ruleSort('Add milk, eggs and spinach to the grocery list', NOW);
    assert.equal(c!.type, 'checklist_items');
    assert.equal(c!.list_name, 'Groceries');
    assert.deepEqual(c!.checklist_items, ['Milk', 'Eggs', 'Spinach']);
  });
});

describe('sortWithClaude (mocked network)', () => {
  const realFetch = globalThis.fetch;
  afterEach(() => {
    globalThis.fetch = realFetch;
  });

  it('sends the key, version header, date context and schema; parses the reply', async () => {
    let sent: { url: string; init: RequestInit } | null = null;
    globalThis.fetch = (async (url: string, init: RequestInit) => {
      sent = { url, init };
      return new Response(
        JSON.stringify({
          stop_reason: 'end_turn',
          content: [
            { type: 'thinking', thinking: '' },
            { type: 'text', text: '{"items":[{"type":"task","title":"Call the dentist","body":"call the dentist","mood":null,"emotional":false,"due_date":"2026-12-22","start_at":null,"end_at":null,"remind_at":null,"list_name":null,"checklist_items":[],"tags":[],"confidence":0.95}]}' },
          ],
        }),
        { status: 200 },
      );
    }) as typeof fetch;

    const { items } = await sortWithClaude('sk-ant-test', 'call the dentist tomorrow', NOW);
    assert.equal(items.length, 1);
    assert.equal(items[0]!.due_date, '2026-12-22');
    assert.equal(sent!.url, 'https://api.anthropic.com/v1/messages');
    const headers = sent!.init.headers as Record<string, string>;
    assert.equal(headers['x-api-key'], 'sk-ant-test');
    assert.ok(headers['anthropic-version']);
    const body = JSON.parse(String(sent!.init.body));
    assert.equal(body.model, 'claude-haiku-5-5');
    assert.equal(body.output_config.format.type, 'json_schema');
    assert.match(body.messages[0].content, /2026-12-21T10:00:00/);
    assert.match(body.messages[0].content, /call the dentist tomorrow/);
  });

  it('maps a 401 to an auth error and a network failure to offline', async () => {
    globalThis.fetch = (async () => new Response('{"error":{"message":"bad key"}}', { status: 401 })) as typeof fetch;
    await assert.rejects(sortWithClaude('bad', 'x', NOW), (e: AiError) => e.kind === 'auth' && !e.retryable);
    globalThis.fetch = (async () => {
      throw new TypeError('Network request failed');
    }) as typeof fetch;
    await assert.rejects(sortWithClaude('k', 'x', NOW), (e: AiError) => e.kind === 'offline' && e.retryable);
  });

  it('retries without structured output if the API rejects the format', async () => {
    const bodies: { output_config: { format?: unknown } }[] = [];
    globalThis.fetch = (async (_u: string, init: RequestInit) => {
      bodies.push(JSON.parse(String(init.body)));
      if (bodies.length === 1) {
        return new Response('{"error":{"message":"output_config.format is not supported"}}', { status: 400 });
      }
      return new Response(JSON.stringify({ content: [{ type: 'text', text: '{"items":[]}' }] }), { status: 200 });
    }) as typeof fetch;
    const { items } = await sortWithClaude('k', 'x', NOW);
    assert.equal(items.length, 0);
    assert.equal(bodies.length, 2);
    assert.ok(bodies[0]!.output_config.format);
    assert.equal(bodies[1]!.output_config.format, undefined);
  });
});

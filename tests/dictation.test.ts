import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { readFeelings, ruleSort } from '../src/lib/ruleSorter.ts';

// Monday 21 December 2026, 10:00 local time.
const NOW = new Date(2026, 11, 21, 10, 0, 0);
const types = (items: { type: string }[]) => items.map((i) => i.type).sort();

describe('dictation without full stops', () => {
  it('splits feelings, a task and an idea in one run-on sentence', () => {
    const items = ruleSort(
      "I'm so overwhelmed today the kids fought all morning I need to call the dentist tomorrow idea Tamil alphabet coloring book as a Diwali gift set",
      NOW,
    );
    assert.deepEqual(types(items), ['diary', 'idea', 'task']);
    const diary = items.find((i) => i.type === 'diary')!;
    assert.ok(diary.mood! <= 4, `mood ${diary.mood}`);
    assert.equal(diary.emotional, true);
    assert.match(diary.body, /overwhelmed/);
    assert.doesNotMatch(diary.body, /dentist/);
    const task = items.find((i) => i.type === 'task')!;
    assert.equal(task.title, 'Call the dentist');
    assert.equal(task.due_date, '2026-12-22');
    assert.match(items.find((i) => i.type === 'idea')!.title, /^Tamil alphabet/);
  });

  it('handles a full stop in the wrong place', () => {
    const items = ruleSort("I'm so stressed. Today I need to pay the electricity bill on Friday and I feel exhausted", NOW);
    assert.equal(items.filter((i) => i.type === 'task').length, 1);
    assert.equal(items.find((i) => i.type === 'task')!.due_date, '2026-12-25');
    assert.equal(items.find((i) => i.type === 'task')!.title, 'Pay the electricity bill');
    const diary = items.find((i) => i.type === 'diary')!;
    assert.equal(diary.emotional, true);
  });

  for (const [label, text] of [
    ['with a full stop', 'I have set up an email and scheduled it for tomorrow at 10 am. I have to check that tomorrow'],
    ['without punctuation', 'I have set up an email and scheduled it for tomorrow at 10 am and I have to check that tomorrow'],
  ] as const) {
    it(`something already done is not a task (${label})`, () => {
      const items = ruleSort(text, NOW);
      const tasks = items.filter((i) => i.type === 'task');
      assert.equal(tasks.length, 1, JSON.stringify(items, null, 1));
      assert.equal(tasks[0]!.title, 'Check the scheduled email');
      assert.equal(tasks[0]!.due_date, '2026-12-22');
      // The task keeps what "that" refers to.
      assert.match(tasks[0]!.body, /scheduled it/);
      const diary = items.find((i) => i.type === 'diary')!;
      assert.match(diary.body, /set up an email/);
    });
  }

  it('understands curly apostrophes from the iPhone keyboard', () => {
    const items = ruleSort('I\u2019m so tired today I\u2019ve got to renew my passport don\u2019t forget to call mum on Friday', NOW);
    assert.deepEqual(types(items), ['diary', 'task', 'task']);
    assert.equal(items.find((i) => i.type === 'diary')!.emotional, true);
    const reminder = items.find((i) => i.remind_at)!;
    assert.equal(reminder.title, 'Call mum');
    assert.equal(reminder.due_date, '2026-12-25');
  });

  it('keeps "I want to add … to the list" together', () => {
    const [c, ...rest] = ruleSort('I want to add bread and butter to the shopping list', NOW);
    assert.equal(rest.length, 0);
    assert.equal(c!.type, 'checklist_items');
    assert.equal(c!.list_name, 'Groceries');
    assert.deepEqual(c!.checklist_items, ['Bread', 'Butter']);
  });

  it('does not split "a good idea" out of a diary sentence', () => {
    const items = ruleSort('Talking to mum was a good idea and I feel calm now', NOW);
    assert.deepEqual(types(items), ['diary']);
  });

  it('a past meeting is diary, a future one is an event', () => {
    assert.deepEqual(types(ruleSort('I had a meeting with my boss today at 3pm and it was tough', NOW)), ['diary']);
    const [e] = ruleSort('I have a meeting with my uncle next Tuesday at 6pm about SpeakApp', NOW);
    assert.equal(e!.type, 'event');
  });

  it('"I should have called her" is a regret, not a task', () => {
    assert.deepEqual(types(ruleSort('I should have called her yesterday I feel guilty', NOW)), ['diary']);
  });
});

describe('readFeelings', () => {
  it('reads low, high, negated and neutral moods', () => {
    assert.deepEqual(readFeelings('The kids fought all morning and I am so overwhelmed'), { mood: 2, emotional: true });
    const happy = readFeelings('Such a wonderful day, so grateful and happy');
    assert.ok(happy.mood! >= 9 && happy.emotional);
    const notHappy = readFeelings("I'm not happy with how today went");
    assert.ok(notHappy.mood! <= 4 && notHappy.emotional);
    assert.deepEqual(readFeelings('Went to the shop and came back'), { mood: null, emotional: false });
    const calm = readFeelings('A calm evening');
    assert.equal(calm.mood, 7);
    assert.equal(calm.emotional, false);
  });
});

describe('shopping goes to the Groceries list', () => {
  const list = (t: string) => {
    const items = ruleSort(t, NOW);
    assert.equal(items.length, 1, JSON.stringify(items));
    assert.equal(items[0]!.type, 'checklist_items');
    assert.equal(items[0]!.list_name, 'Groceries');
    return items[0]!.checklist_items;
  };
  it('"I need to buy" with and without commas', () => {
    assert.deepEqual(list('I need to buy milk eggs and spinach'), ['Milk', 'Eggs', 'Spinach']);
    assert.deepEqual(list('I need to buy milk, eggs and spinach tomorrow'), ['Milk', 'Eggs', 'Spinach']);
  });
  it('"pick up", "we are out of", "from the store"', () => {
    assert.deepEqual(list('pick up bread and peanut butter from the store'), ['Bread', 'Peanut butter']);
    assert.deepEqual(list("we're out of rice"), ['Rice']);
  });
  it('a one-off purchase stays a task', () => {
    const [t] = ruleSort('I need to buy a birthday gift for mum', NOW);
    assert.equal(t!.type, 'task');
  });
  it('shopping mixed into a brain dump', () => {
    const items = ruleSort("I'm so tired today I need to buy milk eggs and spinach and I have to call the plumber tomorrow", NOW);
    assert.deepEqual(types(items), ['checklist_items', 'diary', 'task']);
  });
});

describe('mood is not overstated', () => {
  it('a hard, tiring day is low but not the very bottom', () => {
    const d = ruleSort("I'm so overwhelmed today the kids fought all morning I feel exhausted I feel guilty", NOW).find((i) => i.type === 'diary')!;
    assert.equal(d.mood, 2);
    assert.equal(d.emotional, true);
  });
  it('words of despair can reach 1', () => {
    assert.equal(readFeelings("I feel hopeless and so exhausted, I can't cope").mood, 1);
  });
});

describe('task titles that point back', () => {
  it('names what "it" refers to', () => {
    const t = ruleSort('I sent the invoice to the client and I need to follow up on it next week', NOW).find((i) => i.type === 'task')!;
    assert.equal(t.title, 'Follow up on the sent invoice');
    assert.equal(t.due_date, '2026-12-28');
  });
  it('leaves the title alone when there is nothing to point to', () => {
    const t = ruleSort('I need to check that', NOW).find((i) => i.type === 'task')!;
    assert.equal(t.title, 'Check that');
  });
});

describe("regrets with should've", () => {
  it('is diary, never a task', () => {
    assert.deepEqual(types(ruleSort("I should've called yesterday I feel guilty", NOW)), ['diary']);
    assert.deepEqual(types(ruleSort('I should\u2019ve called her. I feel guilty.', NOW)), ['diary']);
  });
});

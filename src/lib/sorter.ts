// Capture -> sorted records. Every capture is saved raw first (by the caller),
// so if anything here fails, the words are still safe in Unsorted.
import * as repo from '../db/repo';
import { AiError, sortWithClaude } from './claude';
import { formatDateTime, formatDay, toLocalDate } from './dates';
import { ruleSort } from './ruleSorter';
import { CONFIDENCE_THRESHOLD, type ItemType, type SortedItem } from './sortSchema';

export type SortingMode = 'ai' | 'rules' | 'manual';

/** One record created by sorting, shown on the "Sorted" review card. */
export type CreatedRef = {
  table: repo.TableName;
  id: string;
  type: ItemType;
  label: string;
  detail: string | null;
  /** For checklist items: the list, and whether this sort created it. */
  checklistId?: string;
  checklistCreated?: boolean;
};

export type SortResult =
  | { status: 'sorted'; created: CreatedRef[]; pendingCount: number }
  | { status: 'waiting'; reason: string };

const TYPE_LABEL: Record<ItemType, string> = {
  diary: 'Diary',
  task: 'Task',
  idea: 'Idea',
  event: 'Event',
  reminder: 'Reminder',
  checklist_items: 'List',
};
export const typeLabel = (t: ItemType) => TYPE_LABEL[t];

/** Writes one sorted item to the right table(s). */
export async function applyItem(captureId: string | null, item: SortedItem, captureCreatedAt?: string): Promise<CreatedRef[]> {
  switch (item.type) {
    case 'diary': {
      const id = await repo.createDiary({
        body: item.body || item.title,
        mood: item.mood,
        emotional: item.emotional,
        capture_id: captureId,
        created_at: captureCreatedAt,
      });
      return [{ table: 'diary_entries', id, type: 'diary', label: item.title, detail: item.mood ? `Mood ${item.mood}/10` : null }];
    }
    case 'task':
    case 'reminder': {
      // A reminder is stored as a task with a remind-at time; notifications for
      // it arrive in Phase 2.
      const id = await repo.createTask({
        title: item.title,
        body: item.body && item.body !== item.title ? item.body : null,
        due_date: item.due_date ?? (item.type === 'reminder' && item.remind_at ? toLocalDate(new Date(item.remind_at)) : null),
        remind_at: item.remind_at,
        capture_id: captureId,
      });
      const bits = [
        item.due_date ? `Due ${formatDay(item.due_date)}` : null,
        item.remind_at ? `Reminder ${formatDateTime(item.remind_at)}` : null,
      ].filter(Boolean);
      return [{ table: 'tasks', id, type: item.type, label: item.title, detail: bits.join(' · ') || null }];
    }
    case 'idea': {
      const id = await repo.createIdea({
        title: item.title,
        body: item.body && item.body !== item.title ? item.body : null,
        tags: item.tags,
        capture_id: captureId,
      });
      return [{ table: 'ideas', id, type: 'idea', label: item.title, detail: item.tags.length ? item.tags.map((t) => `#${t}`).join(' ') : null }];
    }
    case 'event': {
      if (!item.start_at) {
        // Should not happen (validator lowers confidence), but never lose it.
        const id = await repo.createTask({ title: item.title, body: item.body, capture_id: captureId });
        return [{ table: 'tasks', id, type: 'task', label: item.title, detail: 'No time given, saved as a task' }];
      }
      const id = await repo.createEvent({
        title: item.title,
        body: item.body && item.body !== item.title ? item.body : null,
        start_at: item.start_at,
        end_at: item.end_at,
        remind_at: item.remind_at,
        capture_id: captureId,
      });
      return [{ table: 'events', id, type: 'event', label: item.title, detail: formatDateTime(item.start_at) }];
    }
    case 'checklist_items': {
      const listName = item.list_name || 'List';
      const list = await repo.findOrCreateChecklist(listName);
      const refs: CreatedRef[] = [];
      for (const text of item.checklist_items) {
        const id = await repo.addChecklistItem(list.id, text, captureId);
        refs.push({
          table: 'checklist_items',
          id,
          type: 'checklist_items',
          label: text,
          detail: `${listName}${list.created ? ' (new list)' : ''}`,
          checklistId: list.id,
          checklistCreated: list.created,
        });
      }
      return refs;
    }
  }
}

/** Undo one created record (soft delete). Removes a list this sort created once it is empty. */
export async function undoRef(ref: CreatedRef) {
  await repo.softDelete(ref.table, ref.id);
  if (ref.checklistId && ref.checklistCreated && (await repo.countLiveChecklistItems(ref.checklistId)) === 0) {
    await repo.softDelete('checklists', ref.checklistId);
  }
}

/** Applies sorted items: confident ones are filed, unsure ones wait in Unsorted. */
async function fileItems(capture: repo.Capture, items: SortedItem[]): Promise<SortResult> {
  const created: CreatedRef[] = [];
  let pendingCount = 0;
  for (const item of items) {
    if (item.confidence < CONFIDENCE_THRESHOLD) {
      await repo.createPending(capture.id, item);
      pendingCount += 1;
    } else {
      created.push(...(await applyItem(capture.id, item, capture.created_at)));
    }
  }
  if (items.length === 0) {
    // Nothing recognisable: leave it in Unsorted for manual filing.
    await repo.setCaptureError(capture.id, 'Nothing to file was found. Choose where it goes.');
    return { status: 'waiting', reason: 'Nothing to file was found. It is waiting in Unsorted.' };
  }
  await repo.setCaptureSorted(capture.id, true);
  return { status: 'sorted', created, pendingCount };
}

export type SortOptions = { mode: SortingMode; apiKey: string | null; now?: Date };

export async function sortCapture(capture: repo.Capture, opts: SortOptions): Promise<SortResult> {
  if (opts.mode === 'manual') {
    return { status: 'waiting', reason: 'Saved to Unsorted. AI sorting is off, so file it when you like.' };
  }
  if (opts.mode === 'rules') {
    return fileItems(capture, ruleSort(capture.raw_text, opts.now));
  }
  if (!opts.apiKey) {
    await repo.setCaptureError(capture.id, 'No Anthropic API key yet.');
    return { status: 'waiting', reason: 'Saved to Unsorted. Add your Anthropic API key in Settings to sort it.' };
  }
  try {
    const items = await sortWithClaude(opts.apiKey, capture.raw_text, opts.now);
    return await fileItems(capture, items);
  } catch (e) {
    const msg = e instanceof AiError ? e.message : `Something went wrong (${(e as Error)?.message ?? e}).`;
    await repo.setCaptureError(capture.id, msg);
    const tail = e instanceof AiError && e.retryable ? ' It will sort automatically when possible.' : '';
    return { status: 'waiting', reason: `Saved to Unsorted. ${msg}${tail}` };
  }
}

let draining = false;

/**
 * Tries to sort every capture still waiting (oldest first). Stops at the first
 * failure that would just repeat (offline, bad key). Returns how many sorted.
 */
export async function drainUnsorted(opts: SortOptions): Promise<number> {
  if (draining || opts.mode !== 'ai' || !opts.apiKey) return 0;
  draining = true;
  let done = 0;
  try {
    for (const c of await repo.listUnsortedCaptures()) {
      // Captures the AI already looked at and found nothing in need a person.
      if (c.last_error?.startsWith('Nothing to file')) continue;
      try {
        const items = await sortWithClaude(opts.apiKey, c.raw_text, opts.now);
        const r = await fileItems(c, items);
        if (r.status === 'sorted') done += 1;
      } catch (e) {
        await repo.setCaptureError(c.id, e instanceof Error ? e.message : String(e));
        break;
      }
    }
  } finally {
    draining = false;
  }
  return done;
}

/** Files a raw capture by hand as one item of the chosen type. */
export async function fileCaptureAs(capture: repo.Capture, type: 'diary' | 'task' | 'idea'): Promise<CreatedRef[]> {
  const text = capture.raw_text.trim();
  const firstLine = text.split('\n')[0]!.slice(0, 120);
  const item: SortedItem = {
    type,
    title: type === 'diary' ? firstLine.split(/\s+/).slice(0, 6).join(' ') : firstLine,
    body: text,
    mood: null,
    emotional: false,
    due_date: null,
    start_at: null,
    end_at: null,
    remind_at: null,
    list_name: null,
    checklist_items: [],
    tags: [],
    confidence: 1,
  };
  const refs = await applyItem(capture.id, item, capture.created_at);
  await repo.setCaptureSorted(capture.id, true);
  return refs;
}

/** Confirms a low-confidence item: files it as-is (or with a changed type). */
export async function confirmPending(p: repo.PendingItem, type?: ItemType): Promise<CreatedRef[]> {
  const item = { ...p.item, type: type ?? p.item.type };
  if (item.type === 'event' && !item.start_at) item.type = 'task';
  if (item.type === 'checklist_items' && item.checklist_items.length === 0) {
    item.checklist_items = [item.title];
  }
  const capture = await repo.getCapture(p.capture_id);
  const refs = await applyItem(p.capture_id, item, capture?.created_at);
  await repo.softDelete('pending_items', p.id);
  return refs;
}

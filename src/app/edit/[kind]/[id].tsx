import { Stack, router, useLocalSearchParams } from 'expo-router';
import React, { useEffect, useState } from 'react';
import { Alert, KeyboardAvoidingView, Platform, Switch, View } from 'react-native';
import { MoodPicker } from '../../../components/MoodPicker';
import { Body, Button, Chip, Field, Row, Screen, Small } from '../../../components/ui';
import * as repo from '../../../db/repo';
import { addDays, findTimeInText, formatDateTime, fromLocalDate, toLocalDate } from '../../../lib/dates';
import { useApp } from '../../../store/appStore';
import { space, usePalette } from '../../../theme';

type Kind = 'diary' | 'task' | 'idea' | 'event' | 'item';
const TABLE: Record<Kind, repo.TableName> = {
  diary: 'diary_entries',
  task: 'tasks',
  idea: 'ideas',
  event: 'events',
  item: 'checklist_items',
};
const TITLES: Record<Kind, string> = { diary: 'Diary entry', task: 'Task', idea: 'Idea', event: 'Event', item: 'List item' };

const pad = (n: number) => String(n).padStart(2, '0');
const hhmm = (iso: string | null) => {
  if (!iso) return '';
  const d = new Date(iso);
  return `${pad(d.getHours())}:${pad(d.getMinutes())}`;
};
const isDate = (s: string) => /^\d{4}-\d{2}-\d{2}$/.test(s) && !isNaN(fromLocalDate(s).getTime());

/** Parses "18:30", "6pm", "6:15 am". */
function parseTime(s: string): { h: number; m: number } | null {
  const t = s.trim();
  if (!t) return null;
  const m = t.match(/^(\d{1,2}):(\d{2})$/);
  if (m && +m[1]! < 24 && +m[2]! < 60) return { h: +m[1]!, m: +m[2]! };
  return findTimeInText(t);
}
function combine(date: string, time: { h: number; m: number }): string {
  const d = fromLocalDate(date);
  d.setHours(time.h, time.m, 0, 0);
  return d.toISOString();
}

function DateChips({ value, onChange, allowNone = true }: { value: string; onChange: (s: string) => void; allowNone?: boolean }) {
  const now = new Date();
  const opts: [string, string][] = [
    ['Today', toLocalDate(now)],
    ['Tomorrow', toLocalDate(addDays(now, 1))],
    ['Next week', toLocalDate(addDays(now, 7))],
  ];
  return (
    <Row>
      {opts.map(([label, d]) => (
        <Chip key={label} label={label} selected={value === d} onPress={() => onChange(d)} />
      ))}
      {allowNone ? <Chip label="No date" selected={value === ''} onPress={() => onChange('')} /> : null}
    </Row>
  );
}

export default function EditScreen() {
  const p = usePalette();
  const { kind: kindParam, id } = useLocalSearchParams<{ kind: string; id: string }>();
  const kind = (['diary', 'task', 'idea', 'event', 'item'].includes(kindParam ?? '') ? kindParam : 'task') as Kind;
  const isNew = id === 'new';
  const bump = useApp((s) => s.bump);
  const relabel = useApp((s) => s.relabel);

  const [loaded, setLoaded] = useState(isNew);
  const [missing, setMissing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Shared form fields
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  // Diary
  const [mood, setMood] = useState<number | null>(null);
  const [emotional, setEmotional] = useState(false);
  const [place, setPlace] = useState('');
  const [createdAt, setCreatedAt] = useState<string | null>(null);
  // Task / event
  const [date, setDate] = useState('');
  const [time, setTime] = useState('');
  const [endTime, setEndTime] = useState('');
  const [remind, setRemind] = useState('');
  // Idea
  const [tagText, setTagText] = useState('');
  // Item
  const [listName, setListName] = useState('');

  useEffect(() => {
    if (isNew || !id) return;
    (async () => {
      if (kind === 'diary') {
        const d = await repo.getDiary(id);
        if (!d) return setMissing(true);
        setBody(d.body);
        setMood(d.mood);
        setEmotional(d.emotional);
        setPlace(d.place_name ?? '');
        setCreatedAt(d.created_at);
      } else if (kind === 'task') {
        const t = await repo.getTask(id);
        if (!t) return setMissing(true);
        setTitle(t.title);
        setBody(t.body ?? '');
        setDate(t.due_date ?? '');
        setRemind(hhmm(t.remind_at));
      } else if (kind === 'idea') {
        const i = await repo.getIdea(id);
        if (!i) return setMissing(true);
        setTitle(i.title);
        setBody(i.body ?? '');
        setTagText(i.tags.join(', '));
      } else if (kind === 'event') {
        const e = await repo.getEvent(id);
        if (!e) return setMissing(true);
        setTitle(e.title);
        setBody(e.body ?? '');
        setDate(toLocalDate(new Date(e.start_at)));
        setTime(hhmm(e.start_at));
        setEndTime(hhmm(e.end_at));
        setRemind(
          !e.remind_at
            ? 'none'
            : new Date(e.start_at).getTime() - new Date(e.remind_at).getTime() >= 23 * 3600e3
              ? 'day'
              : 'hour',
        );
      } else {
        const it = await repo.getChecklistItem(id);
        if (!it) return setMissing(true);
        setTitle(it.text);
        const list = await repo.getChecklist(it.checklist_id);
        setListName(list?.name ?? '');
      }
    })()
      .catch((e) => setError(String((e as Error)?.message ?? e)))
      .finally(() => setLoaded(true));
  }, [id, isNew, kind]);

  const save = async () => {
    setError(null);
    try {
      setSaving(true);
      let label = title.trim();
      if (kind === 'diary') {
        if (!body.trim()) throw new Error('Write something first.');
        const fields = { body: body.trim(), mood, emotional, place_name: place.trim() || null };
        if (isNew) await repo.createDiary(fields);
        else await repo.updateDiary(id!, fields);
        label = body.trim().split(/\s+/).slice(0, 6).join(' ');
      } else if (kind === 'task') {
        if (!label) throw new Error('Give the task a title.');
        if (date && !isDate(date)) throw new Error('Due date should look like 2026-12-24.');
        let remind_at: string | null = null;
        if (remind.trim()) {
          const t = parseTime(remind);
          if (!t) throw new Error('Reminder time should look like 09:00 or 6pm.');
          if (!date) throw new Error('Pick a due date for the reminder.');
          remind_at = combine(date, t);
        }
        const fields = { title: label, body: body.trim() || null, due_date: date || null, remind_at };
        if (isNew) await repo.createTask(fields);
        else await repo.updateTask(id!, fields);
      } else if (kind === 'idea') {
        if (!label) throw new Error('Give the idea a title.');
        const tags = tagText
          .split(',')
          .map((t) => t.trim().toLowerCase().replace(/^#/, ''))
          .filter(Boolean);
        const fields = { title: label, body: body.trim() || null, tags };
        if (isNew) await repo.createIdea(fields);
        else await repo.updateIdea(id!, fields);
      } else if (kind === 'event') {
        if (!label) throw new Error('Give the event a title.');
        if (!isDate(date)) throw new Error('Date should look like 2026-12-24.');
        const st = parseTime(time);
        if (!st) throw new Error('Start time should look like 18:00 or 6pm.');
        const start_at = combine(date, st);
        const et = parseTime(endTime);
        let end_at = et ? combine(date, et) : new Date(new Date(start_at).getTime() + 3600e3).toISOString();
        if (end_at <= start_at) end_at = new Date(new Date(start_at).getTime() + 3600e3).toISOString();
        const remind_at =
          remind === 'none' ? null : new Date(new Date(start_at).getTime() - (remind === 'day' ? 86400e3 : 3600e3)).toISOString();
        const fields = { title: label, body: body.trim() || null, start_at, end_at, remind_at };
        if (isNew) await repo.createEvent(fields);
        else await repo.updateEvent(id!, fields);
      } else {
        if (!label) throw new Error('The item needs some text.');
        await repo.updateChecklistItem(id!, label);
      }
      if (!isNew && id) relabel(id, label);
      bump();
      router.back();
    } catch (e) {
      setError((e as Error)?.message ?? String(e));
    } finally {
      setSaving(false);
    }
  };

  const remove = () => {
    Alert.alert('Delete this?', 'It will be removed from your journal.', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: () =>
          void repo.softDelete(TABLE[kind], id!).then(() => {
            bump();
            router.back();
          }),
      },
    ]);
  };

  const screenTitle = `${isNew ? 'New' : 'Edit'} ${TITLES[kind].toLowerCase()}`;

  if (missing) {
    return (
      <Screen edges={[]}>
        <Stack.Screen options={{ title: screenTitle }} />
        <Body muted>This item no longer exists (it may have been undone or deleted).</Body>
      </Screen>
    );
  }
  if (!loaded) return <Screen edges={[]}><Stack.Screen options={{ title: screenTitle }} /><View /></Screen>;

  return (
    <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <Screen edges={['bottom']}>
        <Stack.Screen options={{ title: screenTitle }} />

        {kind !== 'diary' ? (
          <Field
            label={kind === 'item' ? `Item${listName ? ` on ${listName}` : ''}` : 'Title'}
            value={title}
            onChangeText={setTitle}
            placeholder={kind === 'task' ? 'Call the dentist' : kind === 'event' ? 'Dinner with Priya' : ''}
            autoFocus={isNew}
          />
        ) : null}

        {kind === 'diary' ? (
          <>
            {createdAt ? <Small>{formatDateTime(createdAt)}</Small> : null}
            <Field label="Entry" value={body} onChangeText={setBody} multiline placeholder="How was today?" autoFocus={isNew} style={{ minHeight: 180 }} />
            <View style={{ gap: space.sm }}>
              <Small>Mood</Small>
              <MoodPicker value={mood} onChange={setMood} />
            </View>
            <Row style={{ justifyContent: 'space-between', flexWrap: 'nowrap' }}>
              <View style={{ flex: 1 }}>
                <Body>A big day</Body>
                <Small>Marks the entry as emotionally heavy or very joyful.</Small>
              </View>
              <Switch value={emotional} onValueChange={setEmotional} trackColor={{ true: p.accent }} />
            </Row>
            <Field label="Place (optional — typed by you, stays on this phone)" value={place} onChangeText={setPlace} placeholder="Home, Work, Grandma's…" />
            <Row>
              {['Home', 'Work'].map((pl) => (
                <Chip key={pl} label={pl} selected={place === pl} onPress={() => setPlace(place === pl ? '' : pl)} />
              ))}
            </Row>
          </>
        ) : null}

        {kind === 'task' ? (
          <>
            <Field label="Due date (YYYY-MM-DD)" value={date} onChangeText={setDate} placeholder="No date" autoCapitalize="none" />
            <DateChips value={date} onChange={setDate} />
            <Field label="Reminder time on the due date (optional)" value={remind} onChangeText={setRemind} placeholder="09:00" autoCapitalize="none" />
            <Small>Reminder notifications switch on in the next update; the time is saved now.</Small>
          </>
        ) : null}

        {kind === 'event' ? (
          <>
            <Field label="Date (YYYY-MM-DD)" value={date} onChangeText={setDate} autoCapitalize="none" />
            <DateChips value={date} onChange={setDate} allowNone={false} />
            <Row style={{ flexWrap: 'nowrap' }}>
              <View style={{ flex: 1 }}>
                <Field label="Starts" value={time} onChangeText={setTime} placeholder="18:00" autoCapitalize="none" />
              </View>
              <View style={{ flex: 1 }}>
                <Field label="Ends" value={endTime} onChangeText={setEndTime} placeholder="19:00" autoCapitalize="none" />
              </View>
            </Row>
            <Small>Reminder</Small>
            <Row>
              <Chip label="None" selected={remind === 'none'} onPress={() => setRemind('none')} />
              <Chip label="1 hour before" selected={remind === 'hour' || remind === ''} onPress={() => setRemind('hour')} />
              <Chip label="1 day before" selected={remind === 'day'} onPress={() => setRemind('day')} />
            </Row>
          </>
        ) : null}

        {kind === 'idea' ? (
          <Field label="Tags (comma separated)" value={tagText} onChangeText={setTagText} placeholder="family, gifts" autoCapitalize="none" />
        ) : null}

        {kind !== 'diary' && kind !== 'item' ? (
          <Field label="Notes" value={body} onChangeText={setBody} multiline placeholder="Anything else" />
        ) : null}

        {error ? <Small style={{ color: p.danger }}>{error}</Small> : null}
        <Button title="Save" onPress={() => void save()} busy={saving} />
        {!isNew ? <Button title="Delete" kind="danger" onPress={remove} /> : null}
      </Screen>
    </KeyboardAvoidingView>
  );
}

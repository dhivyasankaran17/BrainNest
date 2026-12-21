import { router } from 'expo-router';
import React, { useState } from 'react';
import { Keyboard, Pressable, Text, TextInput, View } from 'react-native';
import { moodFace, moodWord } from '../../components/MoodPicker';
import { CheckinCards, GapPromptsCard, QuickTaps } from '../../components/HealthToday';
import { SortedReview } from '../../components/SortedReview';
import { Body, Button, Card, ErrorNote, Row, Screen, SectionTitle, Small, Tick, Title, useLoader } from '../../components/ui';
import * as repo from '../../db/repo';
import { addDays, formatDateTime, formatDay, formatTime, toLocalDate } from '../../lib/dates';
import { getApiKey } from '../../lib/secrets';
import { sortCapture } from '../../lib/sorter';
import { useDictation } from '../../lib/speech';
import { refreshPrompts } from '../../health/actions';
import { rescheduleCheckins } from '../../health/checkins';
import { useApp } from '../../store/appStore';
import { radius, space, type, usePalette } from '../../theme';

type TodayData = {
  todaysEvents: repo.CalEvent[];
  upcomingEvents: repo.CalEvent[];
  dueToday: repo.Task[];
  overdue: repo.Task[];
  otherPending: repo.Task[];
  yesterday: { mood: number | null; emotional: boolean } | null;
  unsortedCount: number;
};

async function loadToday(): Promise<TodayData> {
  const now = new Date();
  const today = toLocalDate(now);
  const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const [events, tasks, yesterday, unsortedCount] = await Promise.all([
    repo.listEventsBetween(startOfToday.toISOString(), addDays(startOfToday, 8).toISOString()),
    repo.listTasks(),
    repo.moodForDay(toLocalDate(addDays(now, -1))),
    repo.countUnsorted(),
  ]);
  const pending = tasks.filter((t) => !t.done);
  const endOfToday = addDays(startOfToday, 1).toISOString();
  return {
    todaysEvents: events.filter((e) => e.start_at < endOfToday),
    upcomingEvents: events.filter((e) => e.start_at >= endOfToday),
    dueToday: pending.filter((t) => t.due_date === today),
    overdue: pending.filter((t) => t.due_date != null && t.due_date < today),
    otherPending: pending.filter((t) => t.due_date == null || t.due_date > today),
    yesterday,
    unsortedCount,
  };
}

const EMPTY: TodayData = {
  todaysEvents: [], upcomingEvents: [], dueToday: [], overdue: [], otherPending: [], yesterday: null, unsortedCount: 0,
};

function greeting(d: Date) {
  const h = d.getHours();
  return h < 12 ? 'Good morning' : h < 18 ? 'Good afternoon' : 'Good evening';
}

export default function Today() {
  const p = usePalette();
  const settings = useApp((s) => s.settings);
  const hasApiKey = useApp((s) => s.hasApiKey);
  const setReview = useApp((s) => s.setReview);
  const bump = useApp((s) => s.bump);
  const { data, error } = useLoader(loadToday, EMPTY);

  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const [usedMic, setUsedMic] = useState(false);
  const health = useApp((s) => s.health);
  const dictation = useDictation(setText);

  const toggleMic = () => {
    if (dictation.listening) dictation.stop();
    else {
      setUsedMic(true);
      void dictation.start(text);
    }
  };

  const save = async () => {
    const raw = text.trim();
    if (!raw || busy) return;
    setBusy(true);
    setNote(null);
    Keyboard.dismiss();
    if (dictation.listening) dictation.stop();
    try {
      // 1. Save the raw words first so nothing is ever lost.
      const capture = await repo.createCapture(raw, usedMic ? 'voice' : 'text');
      setText('');
      setUsedMic(false);
      bump();
      // 2. Then sort (or leave it waiting in Unsorted).
      const apiKey = settings.sortingMode === 'ai' ? await getApiKey().catch(() => null) : null;
      const result = await sortCapture(capture, {
        mode: settings.sortingMode,
        apiKey,
        sizes: { glassMl: health.glassMl, bottleMl: health.bottleMl },
      });
      if (result.status === 'sorted') {
        setReview({ captureId: capture.id, refs: result.created, undone: [], pendingCount: result.pendingCount });
        // At most three follow-ups, then refresh tomorrow's check-in text.
        await refreshPrompts();
        void rescheduleCheckins();
      } else {
        setReview(null);
        setNote(result.reason);
      }
    } catch (e) {
      setNote(`Could not save: ${(e as Error)?.message ?? e}`);
    } finally {
      setBusy(false);
      bump();
    }
  };

  const toggle = async (t: repo.Task) => {
    await repo.setTaskDone(t.id, !t.done);
    bump();
  };

  const now = new Date();
  const planEmpty = data.todaysEvents.length === 0 && data.dueToday.length === 0 && data.overdue.length === 0;
  const captureHint =
    settings.sortingMode === 'ai' && !hasApiKey
      ? 'Add your Anthropic key in Settings to sort automatically. Until then captures wait in Unsorted.'
      : dictation.available
        ? 'Tap the mic and talk. Your voice is turned into text on this iPhone.'
        : 'Tip: tap the mic on your keyboard to speak instead of typing.';

  return (
    <Screen>
      <Title subtitle={now.toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric' })}>
        {greeting(now)}
      </Title>

      <Card style={{ gap: space.md }}>
        <TextInput
          value={text}
          onChangeText={setText}
          placeholder="What's on your mind? Feelings, to-dos, ideas, plans — all in one go."
          placeholderTextColor={p.muted}
          multiline
          style={[type.body, { color: p.text, minHeight: 120, textAlignVertical: 'top' }]}
          accessibilityLabel="Brain dump"
        />
        <Small>{captureHint}</Small>
        {dictation.message ? <Small style={{ color: p.danger }}>{dictation.message}</Small> : null}
        <Row style={{ flexWrap: 'nowrap' }}>
          {dictation.available ? (
            <Pressable
              onPress={toggleMic}
              accessibilityRole="button"
              accessibilityLabel={dictation.listening ? 'Stop dictation' : 'Start dictation'}
              style={({ pressed }) => ({
                width: 64,
                height: 64,
                borderRadius: 32,
                alignItems: 'center',
                justifyContent: 'center',
                backgroundColor: dictation.listening ? p.danger : p.accentSoft,
                opacity: pressed ? 0.8 : 1,
              })}
            >
              <Text style={{ fontSize: 26 }}>{dictation.listening ? '■' : '🎙️'}</Text>
            </Pressable>
          ) : null}
          <Button
            title={busy ? 'Sorting…' : dictation.listening ? 'Stop & save' : 'Save'}
            onPress={() => void save()}
            busy={busy}
            disabled={!text.trim()}
            style={{ paddingVertical: 16, borderRadius: radius.lg, flex: 1 }}
          />
        </Row>
        {dictation.listening ? <Small>Listening… tap ■ when you’re done.</Small> : null}
      </Card>
      <QuickTaps />

      {note ? <Body muted>{note}</Body> : null}
      <SortedReview />
      <GapPromptsCard />
      <CheckinCards />
      <ErrorNote error={error} />

      {data.unsortedCount > 0 ? (
        <Card onPress={() => router.push('/unsorted')} style={{ backgroundColor: p.accentSoft, borderColor: p.accentSoft }}>
          <Row style={{ justifyContent: 'space-between' }}>
            <Body>
              {data.unsortedCount} {data.unsortedCount === 1 ? 'thing waits' : 'things wait'} in Unsorted
            </Body>
            <Text style={{ color: p.accent, fontWeight: '600' }}>Open ›</Text>
          </Row>
        </Card>
      ) : null}

      <View style={{ gap: space.sm }}>
        <SectionTitle>Today's plan</SectionTitle>
        {planEmpty ? (
          <Small>Nothing scheduled or due today.</Small>
        ) : (
          <Card>
            {data.todaysEvents.map((e) => (
              <Row key={e.id} style={{ flexWrap: 'nowrap' }}>
                <Text style={{ color: p.accent, width: 70, fontWeight: '600' }}>{formatTime(e.start_at)}</Text>
                <Body style={{ flex: 1 }} numberOfLines={2}>
                  {e.title}
                </Body>
              </Row>
            ))}
            {[...data.overdue, ...data.dueToday].map((t) => (
              <Row key={t.id} style={{ flexWrap: 'nowrap' }}>
                <Tick done={t.done} onPress={() => void toggle(t)} label={`Complete ${t.title}`} />
                <Body style={{ flex: 1 }} numberOfLines={2}>
                  {t.title}
                </Body>
                {t.due_date && t.due_date < toLocalDate(now) ? <Small style={{ color: p.danger }}>overdue</Small> : null}
              </Row>
            ))}
          </Card>
        )}
      </View>

      {data.otherPending.length > 0 ? (
        <View style={{ gap: space.sm }}>
          <SectionTitle right={<Button title="All tasks" kind="ghost" small onPress={() => router.navigate('/tasks')} />}>
            Pending tasks
          </SectionTitle>
          <Card>
            {data.otherPending.slice(0, 5).map((t) => (
              <Row key={t.id} style={{ flexWrap: 'nowrap' }}>
                <Tick done={t.done} onPress={() => void toggle(t)} label={`Complete ${t.title}`} />
                <Body style={{ flex: 1 }} numberOfLines={1}>
                  {t.title}
                </Body>
                {t.due_date ? <Small>{formatDay(t.due_date)}</Small> : null}
              </Row>
            ))}
            {data.otherPending.length > 5 ? <Small>+ {data.otherPending.length - 5} more</Small> : null}
          </Card>
        </View>
      ) : null}

      {data.upcomingEvents.length > 0 ? (
        <View style={{ gap: space.sm }}>
          <SectionTitle>Coming up</SectionTitle>
          <Card>
            {data.upcomingEvents.map((e) => (
              <Row key={e.id} style={{ flexWrap: 'nowrap', justifyContent: 'space-between' }}>
                <Body style={{ flex: 1 }} numberOfLines={1}>
                  {e.title}
                </Body>
                <Small>{formatDateTime(e.start_at)}</Small>
              </Row>
            ))}
          </Card>
        </View>
      ) : null}

      <View style={{ gap: space.sm }}>
        <SectionTitle>Yesterday</SectionTitle>
        {data.yesterday ? (
          <Row>
            <Text style={{ fontSize: 28 }}>{moodFace(data.yesterday.mood)}</Text>
            <Body muted>
              {data.yesterday.mood != null ? `${data.yesterday.mood}/10 · ${moodWord(data.yesterday.mood)}` : 'No mood recorded'}
              {data.yesterday.emotional ? ' · it sounded like a big day' : ''}
            </Body>
          </Row>
        ) : (
          <Small>No diary entry yesterday.</Small>
        )}
      </View>
    </Screen>
  );
}

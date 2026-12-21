import { router } from 'expo-router';
import React, { useState } from 'react';
import { Pressable, View } from 'react-native';
import { Body, Button, Card, Divider, ErrorNote, Field, Row, Screen, SectionTitle, Small, Tick, Title, useLoader } from '../../components/ui';
import * as repo from '../../db/repo';
import { formatDateTime, formatDay, toLocalDate } from '../../lib/dates';
import { useApp } from '../../store/appStore';
import { space, usePalette } from '../../theme';

function TaskRow({ t, onChanged }: { t: repo.Task; onChanged: () => void }) {
  const p = usePalette();
  const today = toLocalDate(new Date());
  const overdue = !t.done && t.due_date != null && t.due_date < today;
  return (
    <Row style={{ flexWrap: 'nowrap', alignItems: 'flex-start', paddingVertical: space.xs }}>
      <View style={{ paddingTop: 1 }}>
        <Tick
          done={t.done}
          label={t.done ? `Mark ${t.title} not done` : `Complete ${t.title}`}
          onPress={() => void repo.setTaskDone(t.id, !t.done).then(onChanged)}
        />
      </View>
      <Pressable style={{ flex: 1, gap: 2 }} onPress={() => router.push(`/edit/task/${t.id}`)}>
        <Body style={t.done ? { color: p.muted, textDecorationLine: 'line-through' } : undefined}>{t.title}</Body>
        {t.due_date || t.remind_at ? (
          <Small style={overdue ? { color: p.danger } : undefined}>
            {[t.due_date ? `${overdue ? 'Was due' : 'Due'} ${formatDay(t.due_date)}` : null, t.remind_at ? `Reminder ${formatDateTime(t.remind_at)}` : null]
              .filter(Boolean)
              .join(' · ')}
          </Small>
        ) : null}
      </Pressable>
      {/* Snooze only makes sense for something due now: it moves the task to tomorrow. */}
      {!t.done && t.due_date != null && t.due_date <= today ? (
        <Button title="Snooze" kind="secondary" small onPress={() => void repo.snoozeTaskToTomorrow(t.id).then(onChanged)} accessibilityLabel={`Move ${t.title} to tomorrow`} />
      ) : null}
    </Row>
  );
}

function Section({ title, tasks, onChanged, tone }: { title: string; tasks: repo.Task[]; onChanged: () => void; tone?: string }) {
  if (!tasks.length) return null;
  return (
    <View style={{ gap: space.sm }}>
      <SectionTitle>
        {title} <Small style={tone ? { color: tone } : undefined}>{tasks.length}</Small>
      </SectionTitle>
      <Card style={{ paddingVertical: space.sm }}>
        {tasks.map((t, i) => (
          <View key={t.id}>
            {i > 0 ? <Divider /> : null}
            <TaskRow t={t} onChanged={onChanged} />
          </View>
        ))}
      </Card>
    </View>
  );
}

export default function Tasks() {
  const p = usePalette();
  const bump = useApp((s) => s.bump);
  const { data: tasks, error } = useLoader(repo.listTasks, [] as repo.Task[]);
  const [quick, setQuick] = useState('');
  const [showDone, setShowDone] = useState(false);

  const today = toLocalDate(new Date());
  const pending = tasks.filter((t) => !t.done);
  const overdue = pending.filter((t) => t.due_date != null && t.due_date < today);
  const dueToday = pending.filter((t) => t.due_date === today);
  const upcoming = pending.filter((t) => t.due_date != null && t.due_date > today);
  const someday = pending.filter((t) => t.due_date == null);
  const done = tasks
    .filter((t) => t.done)
    .sort((a, b) => (b.completed_at ?? '').localeCompare(a.completed_at ?? ''));

  const addQuick = async () => {
    const title = quick.trim();
    if (!title) return;
    await repo.createTask({ title });
    setQuick('');
    bump();
  };

  return (
    <Screen>
      <Row style={{ justifyContent: 'space-between', flexWrap: 'nowrap' }}>
        <Title>Tasks</Title>
        <Button title="New task" kind="secondary" small onPress={() => router.push('/edit/task/new')} />
      </Row>
      <Field value={quick} onChangeText={setQuick} placeholder="Quick add a task and press return" onSubmitEditing={() => void addQuick()} returnKeyType="done" />
      <ErrorNote error={error} />

      {pending.length === 0 ? (
        <Body muted>No pending tasks. Anything you brain-dump that needs doing will show up here.</Body>
      ) : null}
      <Section title="Overdue" tasks={overdue} onChanged={bump} tone={p.danger} />
      <Section title="Today" tasks={dueToday} onChanged={bump} />
      <Section title="Upcoming" tasks={upcoming} onChanged={bump} />
      <Section title="Anytime" tasks={someday} onChanged={bump} />

      {done.length > 0 ? (
        <View style={{ gap: space.sm }}>
          <Button title={showDone ? 'Hide completed' : `Show completed (${done.length})`} kind="ghost" small onPress={() => setShowDone(!showDone)} style={{ alignSelf: 'flex-start' }} />
          {showDone ? <Section title="Completed" tasks={done.slice(0, 50)} onChanged={bump} /> : null}
        </View>
      ) : null}
    </Screen>
  );
}

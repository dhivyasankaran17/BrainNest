import { Stack, router, useLocalSearchParams } from 'expo-router';
import React from 'react';
import { Pressable, Text, View } from 'react-native';
import { moodFace } from '../../components/MoodPicker';
import { Body, Card, Divider, ErrorNote, Row, Screen, SectionTitle, Small, useLoader } from '../../components/ui';
import * as repo from '../../db/repo';
import { signalsForDay } from '../../db/healthRepo';
import { describeSignal, METRIC_ICON, moodToFive, type HealthSignal } from '../../health/metrics';
import { dayValues } from '../../health/stats';
import { formatDay, formatTime, toLocalDate } from '../../lib/dates';
import { space, usePalette } from '../../theme';

async function load(date: string) {
  const [signals, diary] = await Promise.all([signalsForDay(date), repo.listDiary()]);
  const entries = diary.filter((e) => toLocalDate(new Date(e.created_at)) === date).reverse();
  const [values] = dayValues([date], signals, entries);
  return { signals, entries, values: values! };
}

export default function DayView() {
  const p = usePalette();
  const { date: param } = useLocalSearchParams<{ date: string }>();
  const date = /^\d{4}-\d{2}-\d{2}$/.test(param ?? '') ? param! : toLocalDate(new Date());
  const { data, error } = useLoader(() => load(date), null as Awaited<ReturnType<typeof load>> | null, [date]);

  // One timeline: diary moods and health signals, in time order.
  type Point = { at: string; icon: string; text: string; onPress?: () => void; unsure?: boolean };
  const points: Point[] = [];
  if (data) {
    for (const s of data.signals as HealthSignal[]) {
      points.push({
        at: s.occurred_at,
        icon: METRIC_ICON[s.metric] ?? '•',
        text: describeSignal(s),
        unsure: !s.confirmed && s.confidence < 0.7,
        onPress: () => router.push(`/edit/signal/${s.id}`),
      });
    }
    for (const e of data.entries) {
      if (e.mood != null) points.push({ at: e.created_at, icon: moodFace(e.mood), text: `Mood · ${moodToFive(e.mood)}/5 (${e.mood}/10)` });
    }
    points.sort((a, b) => a.at.localeCompare(b.at));
  }
  const v = data?.values;

  return (
    <Screen edges={['bottom']}>
      <Stack.Screen options={{ title: formatDay(date) }} />
      <ErrorNote error={error} />
      {v ? (
        <Row style={{ gap: space.lg }}>
          {v.sleepHours != null ? <Small muted={false}>🛏️ {v.sleepHours} h sleep</Small> : null}
          {v.waterMl != null ? <Small muted={false}>💧 {v.waterMl} ml</Small> : null}
          {v.movementMin != null ? <Small muted={false}>🏃 {v.movementMin} min moving</Small> : null}
          {v.energy != null ? <Small muted={false}>⚡ energy {v.energy}/5</Small> : null}
        </Row>
      ) : null}

      <View style={{ gap: space.sm }}>
        <SectionTitle>Diary</SectionTitle>
        {data?.entries.length ? (
          data.entries.map((e) => (
            <Card key={e.id} onPress={() => router.push(`/edit/diary/${e.id}`)}>
              <Small>
                {formatTime(e.created_at)}
                {e.mood != null ? ` · ${moodFace(e.mood)} ${e.mood}/10` : ''}
                {e.place_name ? ` · ${e.place_name}` : ''}
              </Small>
              <Body>{e.body}</Body>
            </Card>
          ))
        ) : (
          <Small>No diary entries this day.</Small>
        )}
      </View>

      <View style={{ gap: space.sm }}>
        <SectionTitle>Health timeline</SectionTitle>
        {points.length === 0 ? (
          <Small>Nothing logged this day. That's fine — a missed day is just missing data.</Small>
        ) : (
          <Card style={{ paddingVertical: space.sm }}>
            {points.map((pt, i) => (
              <View key={`${pt.at}-${i}`}>
                {i > 0 ? <Divider /> : null}
                <Pressable onPress={pt.onPress} disabled={!pt.onPress} style={{ flexDirection: 'row', alignItems: 'center', gap: space.md, paddingVertical: space.sm }}>
                  <Text style={{ color: p.muted, width: 62, fontSize: 13 }}>{formatTime(pt.at)}</Text>
                  <Text style={{ fontSize: 18, width: 26 }}>{pt.icon}</Text>
                  <Body style={{ flex: 1 }}>{pt.text}</Body>
                  {pt.unsure ? <Small>guess</Small> : null}
                </Pressable>
              </View>
            ))}
          </Card>
        )}
      </View>
    </Screen>
  );
}

import { router } from 'expo-router';
import React, { useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { moodColor, moodFace } from '../../components/MoodPicker';
import { Body, Button, Card, ErrorNote, Row, Screen, SearchField, Small, Title, useLoader } from '../../components/ui';
import * as repo from '../../db/repo';
import { formatDay, formatTime, toLocalDate } from '../../lib/dates';
import { space, usePalette } from '../../theme';

export default function Diary() {
  const p = usePalette();
  const [search, setSearch] = useState('');
  const { data: entries, error } = useLoader(() => repo.listDiary(search), [] as repo.DiaryEntry[], [search]);

  // Group by local day, newest first.
  const groups: { day: string; items: repo.DiaryEntry[] }[] = [];
  for (const e of entries) {
    const day = toLocalDate(new Date(e.created_at));
    const g = groups[groups.length - 1];
    if (g && g.day === day) g.items.push(e);
    else groups.push({ day, items: [e] });
  }

  return (
    <Screen>
      <Row style={{ justifyContent: 'space-between', flexWrap: 'nowrap' }}>
        <Title>Diary</Title>
        <Row style={{ flexWrap: 'nowrap' }}>
          <Button title="Today" kind="ghost" small onPress={() => router.push(`/day/${toLocalDate(new Date())}`)} accessibilityLabel="Open today's day view" />
          <Button title="New entry" kind="secondary" small onPress={() => router.push('/edit/diary/new')} />
        </Row>
      </Row>
      <SearchField value={search} onChangeText={setSearch} placeholder="Search your diary" />
      <ErrorNote error={error} />

      {groups.length === 0 ? (
        <Body muted>
          {search
            ? 'No entries match that search.'
            : 'Your diary is empty. Write how your day went on the Today screen, or tap “New entry”.'}
        </Body>
      ) : (
        groups.map((g) => (
          <View key={g.day} style={{ gap: space.sm }}>
            <Pressable onPress={() => router.push(`/day/${g.day}`)} accessibilityRole="link" accessibilityLabel={`Open ${formatDay(g.day)} with its health timeline`}>
              <Row style={{ justifyContent: 'space-between' }}>
                <Small style={{ textTransform: 'uppercase', letterSpacing: 0.6 }}>{formatDay(g.day)}</Small>
                <Small style={{ color: p.accent }}>Day view ›</Small>
              </Row>
            </Pressable>
            {g.items.map((e) => (
              <Card key={e.id} onPress={() => router.push(`/edit/diary/${e.id}`)}>
                <Row style={{ flexWrap: 'nowrap', alignItems: 'flex-start' }}>
                  <View
                    style={{
                      width: 40,
                      height: 40,
                      borderRadius: 20,
                      alignItems: 'center',
                      justifyContent: 'center',
                      backgroundColor: e.mood != null ? moodColor(e.mood) + '55' : p.bg,
                    }}
                  >
                    <Text style={{ fontSize: 22 }}>{moodFace(e.mood)}</Text>
                  </View>
                  <View style={{ flex: 1, gap: 2 }}>
                    <Small>
                      {formatTime(e.created_at)}
                      {e.mood != null ? ` · ${e.mood}/10` : ''}
                      {e.place_name ? ` · ${e.place_name}` : ''}
                    </Small>
                    <Body numberOfLines={4}>{e.body}</Body>
                  </View>
                </Row>
              </Card>
            ))}
          </View>
        ))
      )}
    </Screen>
  );
}

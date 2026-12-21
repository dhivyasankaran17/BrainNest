import { router } from 'expo-router';
import React, { useState } from 'react';
import { Alert, View } from 'react-native';
import { Body, Button, Card, Chip, ErrorNote, Row, Screen, SearchField, Small, useLoader } from '../../../components/ui';
import * as repo from '../../../db/repo';
import { formatDay, toLocalDate } from '../../../lib/dates';
import { useApp } from '../../../store/appStore';
import { space } from '../../../theme';

export default function Ideas() {
  const bump = useApp((s) => s.bump);
  const [search, setSearch] = useState('');
  const [tag, setTag] = useState<string | null>(null);
  const { data: ideas, error } = useLoader(() => repo.listIdeas(search), [] as repo.Idea[], [search]);

  const allTags = Array.from(new Set(ideas.flatMap((i) => i.tags))).sort();
  const shown = tag ? ideas.filter((i) => i.tags.includes(tag)) : ideas;

  const promote = (idea: repo.Idea) => {
    Alert.alert('Turn into a task?', `“${idea.title}” will move from Ideas to your Tasks list.`, [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Make it a task',
        onPress: () =>
          void repo.promoteIdeaToTask(idea.id).then(() => {
            bump();
          }),
      },
    ]);
  };

  return (
    <Screen edges={[]}>
      <Row style={{ justifyContent: 'space-between', flexWrap: 'nowrap' }}>
        <View />
        <Button title="New idea" kind="secondary" small onPress={() => router.push('/edit/idea/new')} />
      </Row>
      <SearchField value={search} onChangeText={setSearch} placeholder="Search ideas and tags" />
      {allTags.length > 0 ? (
        <Row>
          {allTags.map((t) => (
            <Chip key={t} label={`#${t}`} selected={tag === t} onPress={() => setTag(tag === t ? null : t)} />
          ))}
        </Row>
      ) : null}
      <ErrorNote error={error} />

      {shown.length === 0 ? (
        <Body muted>
          {search || tag ? 'No ideas match.' : 'Your ideas vault is empty. Say “Idea: …” in a brain dump and it lands here.'}
        </Body>
      ) : (
        shown.map((i) => (
          <Card key={i.id} onPress={() => router.push(`/edit/idea/${i.id}`)}>
            <Body style={{ fontWeight: '600' }}>{i.title}</Body>
            {i.body ? <Body muted numberOfLines={3}>{i.body}</Body> : null}
            <Row style={{ justifyContent: 'space-between', flexWrap: 'nowrap' }}>
              <View style={{ flex: 1, gap: space.xs }}>
                <Small>{formatDay(toLocalDate(new Date(i.created_at)))}{i.tags.length ? ' · ' + i.tags.map((t) => `#${t}`).join(' ') : ''}</Small>
              </View>
              <Button title="Make task" kind="ghost" small onPress={() => promote(i)} />
            </Row>
          </Card>
        ))
      )}
    </Screen>
  );
}

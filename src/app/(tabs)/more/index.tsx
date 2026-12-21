import { router } from 'expo-router';
import React from 'react';
import { Text, View } from 'react-native';
import { Body, Card, Screen, Small, Title, useLoader } from '../../../components/ui';
import * as repo from '../../../db/repo';
import { space, usePalette } from '../../../theme';

function Row({ icon, title, detail, href }: { icon: string; title: string; detail: string; href: '/more/ideas' | '/more/lists' | '/more/settings' }) {
  const p = usePalette();
  return (
    <Card onPress={() => router.push(href)} style={{ flexDirection: 'row', alignItems: 'center', gap: space.md }}>
      <Text style={{ fontSize: 22, width: 30, textAlign: 'center' }}>{icon}</Text>
      <View style={{ flex: 1 }}>
        <Body style={{ fontWeight: '600' }}>{title}</Body>
        <Small>{detail}</Small>
      </View>
      <Text style={{ color: p.accent, fontSize: 18 }}>›</Text>
    </Card>
  );
}

async function counts() {
  const [ideas, lists] = await Promise.all([repo.listIdeas(), repo.listChecklistsWithItems()]);
  const toGet = lists.reduce((n, l) => n + l.items.filter((i) => !i.done).length, 0);
  return { ideas: ideas.length, lists: lists.length, toGet };
}

export default function More() {
  const { data } = useLoader(counts, { ideas: 0, lists: 0, toGet: 0 });
  return (
    <Screen>
      <Title>More</Title>
      <Row icon="✦" title="Ideas" detail={data.ideas ? `${data.ideas} in your vault` : 'Your ideas vault'} href="/more/ideas" />
      <Row
        icon="☰"
        title="Lists"
        detail={data.lists ? `${data.lists} list${data.lists === 1 ? '' : 's'}${data.toGet ? ` · ${data.toGet} to get` : ''}` : 'Groceries and other lists'}
        href="/more/lists"
      />
      <Row icon="⚙︎" title="Settings" detail="Privacy, AI sorting, health tracking, check-ins" href="/more/settings" />
    </Screen>
  );
}

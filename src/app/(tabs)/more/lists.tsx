import { router } from 'expo-router';
import React, { useState } from 'react';
import { Alert, Pressable, View } from 'react-native';
import { Body, Button, Card, Divider, ErrorNote, Field, Row, Screen, SectionTitle, Small, Tick, useLoader } from '../../../components/ui';
import * as repo from '../../../db/repo';
import { useApp } from '../../../store/appStore';
import { space, usePalette } from '../../../theme';

function ListCard({ entry, onChanged }: { entry: repo.ChecklistWithItems; onChanged: () => void }) {
  const p = usePalette();
  const { list, items } = entry;
  const [draft, setDraft] = useState('');
  const open = items.filter((i) => !i.done).length;
  const ticked = items.length - open;

  const add = async () => {
    // "milk, eggs, bread" typed at once becomes three items.
    const texts = draft
      .split(',')
      .map((t) => t.trim())
      .filter(Boolean);
    if (!texts.length) return;
    for (const t of texts) await repo.addChecklistItem(list.id, t[0]!.toUpperCase() + t.slice(1));
    setDraft('');
    onChanged();
  };

  const remove = () =>
    Alert.alert(`Delete “${list.name}”?`, 'The list and everything on it will be removed.', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Delete list', style: 'destructive', onPress: () => void repo.deleteChecklist(list.id).then(onChanged) },
    ]);

  return (
    <Card>
      <SectionTitle right={<Button title="Delete" kind="ghost" small onPress={remove} accessibilityLabel={`Delete list ${list.name}`} />}>
        {list.name} <Small>{open ? `${open} to get` : items.length ? 'all done' : 'empty'}</Small>
      </SectionTitle>
      {items.map((it, i) => (
        <View key={it.id}>
          {i > 0 ? <Divider /> : null}
          <Row style={{ flexWrap: 'nowrap', paddingVertical: space.xs + 2 }}>
            <Tick
              done={it.done}
              label={it.done ? `Untick ${it.text}` : `Tick ${it.text}`}
              onPress={() => void repo.setChecklistItemDone(it.id, !it.done).then(onChanged)}
            />
            <Pressable style={{ flex: 1 }} onPress={() => router.push(`/edit/item/${it.id}`)}>
              <Body style={it.done ? { color: p.muted, textDecorationLine: 'line-through' } : undefined}>{it.text}</Body>
            </Pressable>
          </Row>
        </View>
      ))}
      <Field
        value={draft}
        onChangeText={setDraft}
        placeholder={`Add to ${list.name}`}
        onSubmitEditing={() => void add()}
        returnKeyType="done"
        blurOnSubmit={false}
      />
      {ticked > 0 ? (
        <Button
          title={`Clear ${ticked} ticked`}
          kind="ghost"
          small
          onPress={() => void repo.clearCompletedItems(list.id).then(onChanged)}
          style={{ alignSelf: 'flex-start' }}
        />
      ) : null}
    </Card>
  );
}

export default function Lists() {
  const bump = useApp((s) => s.bump);
  const { data: lists, error } = useLoader(repo.listChecklistsWithItems, [] as repo.ChecklistWithItems[]);
  const [creating, setCreating] = useState(false);
  const [name, setName] = useState('');

  const create = async () => {
    const n = name.trim();
    if (!n) return;
    await repo.findOrCreateChecklist(n[0]!.toUpperCase() + n.slice(1));
    setName('');
    setCreating(false);
    bump();
  };

  return (
    <Screen edges={[]}>
      <Row style={{ justifyContent: 'space-between', flexWrap: 'nowrap' }}>
        <View />
        <Button title={creating ? 'Cancel' : 'New list'} kind="secondary" small onPress={() => setCreating(!creating)} />
      </Row>
      {creating ? (
        <Row style={{ flexWrap: 'nowrap' }}>
          <View style={{ flex: 1 }}>
            <Field value={name} onChangeText={setName} placeholder="Packing, Pharmacy, Gifts…" autoFocus onSubmitEditing={() => void create()} returnKeyType="done" />
          </View>
          <Button title="Create" small onPress={() => void create()} disabled={!name.trim()} />
        </Row>
      ) : null}
      <ErrorNote error={error} />

      {lists.length === 0 ? (
        <Body muted>
          No lists yet. On the Today screen, say something like “I need to buy milk, eggs and spinach” or “add sunscreen to
          the packing list”, and it will show up here.
        </Body>
      ) : (
        lists.map((entry) => <ListCard key={entry.list.id} entry={entry} onChanged={bump} />)
      )}
    </Screen>
  );
}

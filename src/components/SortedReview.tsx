import { router } from 'expo-router';
import React from 'react';
import { Text, View } from 'react-native';
import type { TableName } from '../db/repo';
import { typeLabel, undoRef, type CreatedRef } from '../lib/sorter';
import { useApp } from '../store/appStore';
import { space, usePalette } from '../theme';
import { Button, Card, Divider, Row, SectionTitle, Small } from './ui';

export const EDIT_KIND: Partial<Record<TableName, string>> = {
  diary_entries: 'diary',
  tasks: 'task',
  ideas: 'idea',
  events: 'event',
  checklist_items: 'item',
  health_signals: 'signal',
};

export function editHref(table: TableName, id: string) {
  const kind = EDIT_KIND[table];
  return kind ? (`/edit/${kind}/${id}` as const) : null;
}

export function SortedReview() {
  const p = usePalette();
  const review = useApp((s) => s.review);
  const setReview = useApp((s) => s.setReview);
  const markUndone = useApp((s) => s.markUndone);
  const bump = useApp((s) => s.bump);
  if (!review) return null;

  const undo = async (ref: CreatedRef) => {
    await undoRef(ref);
    markUndone(ref.id);
    bump();
  };

  return (
    <Card style={{ borderColor: p.accent, borderWidth: 1 }}>
      <SectionTitle right={<Button title="Done" kind="ghost" small onPress={() => setReview(null)} />}>
        Sorted
      </SectionTitle>
      {review.refs.length === 0 ? (
        <Small>Nothing was filed automatically.</Small>
      ) : (
        review.refs.map((ref, i) => {
          const undone = review.undone.includes(ref.id);
          const href = editHref(ref.table, ref.id);
          return (
            <View key={ref.id} style={{ gap: space.xs }}>
              {i > 0 ? <Divider /> : null}
              <Row style={{ justifyContent: 'space-between', flexWrap: 'nowrap', paddingTop: i > 0 ? space.sm : 0 }}>
                <View style={{ flex: 1, gap: 2 }}>
                  <Text style={{ color: p.accent, fontSize: 12, fontWeight: '600', textTransform: 'uppercase', letterSpacing: 0.6 }}>
                    {typeLabel(ref.type)}
                  </Text>
                  <Text
                    style={{ color: undone ? p.muted : p.text, fontSize: 16, textDecorationLine: undone ? 'line-through' : 'none' }}
                    numberOfLines={2}
                  >
                    {ref.label}
                  </Text>
                  {ref.detail ? <Small>{ref.detail}</Small> : null}
                </View>
                {undone ? (
                  <Small>Undone</Small>
                ) : (
                  <Row style={{ flexWrap: 'nowrap', gap: 0 }}>
                    {href ? <Button title="Edit" kind="ghost" small onPress={() => router.push(href)} /> : null}
                    <Button title="Undo" kind="ghost" small onPress={() => void undo(ref)} />
                  </Row>
                )}
              </Row>
            </View>
          );
        })
      )}
      {review.pendingCount > 0 ? (
        <>
          <Divider />
          <Row style={{ justifyContent: 'space-between', flexWrap: 'nowrap' }}>
            <Small style={{ flex: 1 }}>
              {review.pendingCount === 1 ? '1 item was' : `${review.pendingCount} items were`} unclear and wait in
              Unsorted for you to confirm.
            </Small>
            <Button title="Review" kind="secondary" small onPress={() => router.push('/unsorted')} />
          </Row>
        </>
      ) : null}
    </Card>
  );
}

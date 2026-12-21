import React, { useState } from 'react';
import { Alert, View } from 'react-native';
import { Body, Button, Card, ErrorNote, Row, Screen, SectionTitle, Small, useLoader } from '../components/ui';
import * as repo from '../db/repo';
import { formatDateTime } from '../lib/dates';
import { getApiKey } from '../lib/secrets';
import { confirmPending, fileCaptureAs, sortCapture, typeLabel } from '../lib/sorter';
import type { ItemType } from '../lib/sortSchema';
import { useApp } from '../store/appStore';
import { space, usePalette } from '../theme';

async function load() {
  const [captures, pending] = await Promise.all([repo.listUnsortedCaptures(), repo.listPending()]);
  return { captures, pending };
}

function describe(item: repo.PendingItem['item']): string | null {
  if (item.type === 'checklist_items') return `${item.list_name ?? 'List'}: ${item.checklist_items.join(', ')}`;
  if (item.start_at) return formatDateTime(item.start_at);
  if (item.due_date) return `Due ${item.due_date}`;
  return item.body && item.body !== item.title ? item.body : null;
}

const CHOICES: ItemType[] = ['diary', 'task', 'idea'];

export default function Unsorted() {
  const p = usePalette();
  const bump = useApp((s) => s.bump);
  const setReview = useApp((s) => s.setReview);
  const mode = useApp((s) => s.settings.sortingMode);
  const hasApiKey = useApp((s) => s.hasApiKey);
  const { data, error } = useLoader(load, { captures: [] as repo.Capture[], pending: [] as repo.PendingItem[] });
  const [busyId, setBusyId] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  const run = async (id: string, fn: () => Promise<void>) => {
    setBusyId(id);
    setMessage(null);
    try {
      await fn();
    } catch (e) {
      setMessage((e as Error)?.message ?? String(e));
    } finally {
      setBusyId(null);
      bump();
    }
  };

  const sortNow = (c: repo.Capture) =>
    run(c.id, async () => {
      const apiKey = await getApiKey().catch(() => null);
      const r = await sortCapture(c, { mode, apiKey });
      if (r.status === 'sorted') {
        setReview({ captureId: c.id, refs: r.created, undone: [], pendingCount: r.pendingCount });
        setMessage(`Sorted into ${r.created.length} item${r.created.length === 1 ? '' : 's'}. See the Today screen to review or undo.`);
      } else setMessage(r.reason);
    });

  const discardCapture = (c: repo.Capture) =>
    Alert.alert('Delete this capture?', 'The words will be removed from your journal.', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Delete', style: 'destructive', onPress: () => void run(c.id, () => repo.softDelete('captures', c.id)) },
    ]);

  const empty = data.captures.length === 0 && data.pending.length === 0;

  return (
    <Screen edges={['bottom']}>
      <Body muted>
        Captures land here when they could not be sorted yet (no internet, no API key, or AI sorting is off), and
        when the sorter was unsure about something. Nothing here is ever lost.
      </Body>
      {message ? <Body>{message}</Body> : null}
      <ErrorNote error={error} />
      {empty ? <Body>All clear — nothing waiting.</Body> : null}

      {data.pending.length > 0 ? (
        <View style={{ gap: space.sm }}>
          <SectionTitle>Please confirm</SectionTitle>
          {data.pending.map((pi) => (
            <Card key={pi.id}>
              <Small style={{ color: p.accent, fontWeight: '600' }}>
                Looks like: {typeLabel(pi.item.type)} · {Math.round(pi.item.confidence * 100)}% sure
              </Small>
              <Body style={{ fontWeight: '600' }}>{pi.item.title}</Body>
              {describe(pi.item) ? <Small>{describe(pi.item)}</Small> : null}
              <Row>
                <Button title="Looks right" small busy={busyId === pi.id} onPress={() => void run(pi.id, async () => void (await confirmPending(pi)))} />
                {CHOICES.filter((t) => t !== pi.item.type).map((t) => (
                  <Button key={t} title={`It's ${t === 'idea' ? 'an' : 'a'} ${typeLabel(t).toLowerCase()}`} kind="secondary" small onPress={() => void run(pi.id, async () => void (await confirmPending(pi, t)))} />
                ))}
                <Button title="Discard" kind="ghost" small onPress={() => void run(pi.id, () => repo.softDelete('pending_items', pi.id))} />
              </Row>
            </Card>
          ))}
        </View>
      ) : null}

      {data.captures.length > 0 ? (
        <View style={{ gap: space.sm }}>
          <SectionTitle>Not sorted yet</SectionTitle>
          {data.captures.map((c) => (
            <Card key={c.id}>
              <Small>{formatDateTime(c.created_at)}</Small>
              <Body>{c.raw_text}</Body>
              {c.last_error ? <Small style={{ color: p.muted, fontStyle: 'italic' }}>{c.last_error}</Small> : null}
              <Row>
                {mode !== 'manual' && (mode === 'rules' || hasApiKey) ? (
                  <Button title={mode === 'ai' ? 'Sort with AI' : 'Sort with rules'} small busy={busyId === c.id} onPress={() => void sortNow(c)} />
                ) : null}
                {CHOICES.map((t) => (
                  <Button key={t} title={`Save as ${typeLabel(t).toLowerCase()}`} kind="secondary" small onPress={() => void run(c.id, async () => void (await fileCaptureAs(c, t as 'diary' | 'task' | 'idea')))} />
                ))}
                <Button title="Delete" kind="ghost" small onPress={() => discardCapture(c)} />
              </Row>
            </Card>
          ))}
        </View>
      ) : null}
    </Screen>
  );
}

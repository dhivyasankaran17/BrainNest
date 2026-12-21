import { router } from 'expo-router';
import React, { useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import * as repo from '../db/repo';
import { answerPrompt, logSignal, skipPrompt } from '../health/actions';
import { checkinDoneDates } from '../health/checkins';
import type { GapPrompt } from '../health/gapPrompts';
import { hhmmToParts } from '../health/prefs';
import { toLocalDate } from '../lib/dates';
import { useApp } from '../store/appStore';
import { radius, space, usePalette } from '../theme';
import { Body, Button, Card, Chip, Row, Small, useLoader } from './ui';

function Tap({ icon, label, onPress, onLongPress }: { icon: string; label: string; onPress: () => void; onLongPress?: () => void }) {
  const p = usePalette();
  return (
    <Pressable
      onPress={onPress}
      onLongPress={onLongPress}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityHint={onLongPress ? 'Long press for more options' : undefined}
      style={({ pressed }) => ({
        flex: 1,
        alignItems: 'center',
        paddingVertical: space.sm,
        borderRadius: radius.md,
        backgroundColor: pressed ? p.accentSoft : 'transparent',
      })}
    >
      <Text style={{ fontSize: 22 }}>{icon}</Text>
      <Text style={{ fontSize: 12, color: p.muted, marginTop: 2 }}>{label}</Text>
    </Pressable>
  );
}

/** One small row of taps under the capture box. Not a dashboard. */
export function QuickTaps() {
  const health = useApp((s) => s.health);
  const bump = useApp((s) => s.bump);
  const [last, setLast] = useState<{ id: string; text: string } | null>(null);
  if (!health.setupDone) return null;
  const on = (m: (typeof health.modules)[number]) => health.modules.includes(m);

  const water = async () => {
    const s = await logSignal({ metric: 'water_ml', value_number: health.glassMl, value_text: null, unit: 'ml' });
    setLast({ id: s.id, text: `Added ${health.glassMl} ml water` });
  };
  const undo = async () => {
    if (!last) return;
    await repo.softDelete('health_signals', last.id);
    setLast(null);
    bump();
  };

  return (
    <View style={{ gap: space.xs }}>
      <Row style={{ flexWrap: 'nowrap', gap: 0 }}>
        {on('hydration') ? <Tap icon="💧" label="Water" onPress={() => void water()} onLongPress={() => router.push('/log/water')} /> : null}
        {on('caffeine') ? <Tap icon="☕" label="Caffeine" onPress={() => router.push('/log/caffeine')} /> : null}
        {on('food') ? <Tap icon="🍽️" label="Meal" onPress={() => router.push('/log/meal')} /> : null}
        {on('movement') ? <Tap icon="🏃" label="Move" onPress={() => router.push('/log/exercise')} /> : null}
        {on('movement') || on('sleep') ? <Tap icon="✨" label="Quick win" onPress={() => router.push('/log/win')} /> : null}
      </Row>
      {last ? (
        <Row style={{ justifyContent: 'center' }}>
          <Small>{last.text}</Small>
          <Button title="Undo" kind="ghost" small onPress={() => void undo()} />
        </Row>
      ) : null}
    </View>
  );
}

function PromptView({ prompt }: { prompt: GapPrompt }) {
  const [busy, setBusy] = useState(false);
  return (
    <View style={{ gap: space.xs }}>
      <Body>{prompt.question}</Body>
      <Row>
        {prompt.chips.map((c) => (
          <Chip
            key={c.label}
            label={c.label}
            onPress={() => {
              if (busy) return;
              setBusy(true);
              void answerPrompt(prompt, c).finally(() => setBusy(false));
            }}
          />
        ))}
        <Button title="Skip" kind="ghost" small onPress={() => void skipPrompt(prompt)} />
      </Row>
    </View>
  );
}

/** At most three follow-ups, only for what matters to this user's goal. */
export function GapPromptsCard() {
  const prompts = useApp((s) => s.prompts);
  if (!prompts.length) return null;
  return (
    <Card>
      <Small>{prompts.length === 1 ? 'One quick question' : `${prompts.length} quick questions`} · or just say it next time</Small>
      {prompts.map((pr) => (
        <PromptView key={pr.key} prompt={pr} />
      ))}
    </Card>
  );
}

async function loadCheckinState() {
  return checkinDoneDates();
}

/** A gentle card when a check-in is due (works even with notifications off). */
export function CheckinCards() {
  const p = usePalette();
  const health = useApp((s) => s.health);
  const { data } = useLoader(loadCheckinState, { morning: null, evening: null } as { morning: string | null; evening: string | null });
  if (!health.setupDone) {
    return (
      <Card onPress={() => router.push('/settings/health')} style={{ borderColor: p.accent }}>
        <Body style={{ fontWeight: '600' }}>New: notice what moves your mood, energy and sleep</Body>
        <Small>
          Pick what you want to understand. BrainNest will quietly note sleep, water, meals and movement from your brain
          dumps — on this phone. About a minute to set up.
        </Small>
      </Card>
    );
  }
  const now = new Date();
  const today = toLocalDate(now);
  const mins = now.getHours() * 60 + now.getMinutes();
  const at = (t: string) => hhmmToParts(t).h * 60 + hhmmToParts(t).m;
  const showMorning = health.morningOn && data.morning !== today && mins >= at(health.morningTime) - 90 && now.getHours() < 14;
  const showEvening = health.eveningOn && data.evening !== today && mins >= at(health.eveningTime) - 60;
  if (!showMorning && !showEvening) return null;
  return (
    <Card onPress={() => router.push(showEvening ? '/checkin/evening' : '/checkin/morning')} style={{ backgroundColor: p.accentSoft, borderColor: p.accentSoft }}>
      <Row style={{ justifyContent: 'space-between', flexWrap: 'nowrap' }}>
        <View style={{ flex: 1 }}>
          <Body style={{ fontWeight: '600' }}>{showEvening ? 'Evening check-in' : 'Morning check-in'}</Body>
          <Small>{showEvening ? 'About two minutes' : 'About a minute'}</Small>
        </View>
        <Text style={{ color: p.accent, fontWeight: '600' }}>Start ›</Text>
      </Row>
    </Card>
  );
}

import { router } from 'expo-router';
import React, { useState } from 'react';
import { View } from 'react-native';
import { CheckinForm, GoalPicker, HEALTH_PRIVACY, ModuleForm, RoutineForm, type HealthDraft } from '../../components/HealthSetup';
import { Body, Button, Card, SectionTitle, Small, Screen } from '../../components/ui';
import { refreshPrompts } from '../../health/actions';
import { askForNotifications, rescheduleCheckins } from '../../health/checkins';
import { useApp } from '../../store/appStore';
import { space, usePalette } from '../../theme';

export default function HealthSettings() {
  const p = usePalette();
  const health = useApp((s) => s.health);
  const updateHealth = useApp((s) => s.updateHealth);
  const [draft, setDraft] = useState<HealthDraft>(health);
  const [saving, setSaving] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const change = (patch: Partial<HealthDraft>) => setDraft((d) => ({ ...d, ...patch }));

  const save = async () => {
    setSaving(true);
    setNote(null);
    try {
      // Goal changes keep all history: prompts simply adapt from now on.
      const { skipCounts: _s, skippedToday: _t, ...rest } = draft;
      await updateHealth({ ...rest, setupDone: true });
      let warning: string | null = null;
      if (draft.morningOn || draft.eveningOn || draft.middayOn) {
        const ok = await askForNotifications();
        if (!ok) warning = 'Saved. Notifications are off for BrainNest, so check-ins will wait for you on the Today screen instead. You can allow them in iPhone Settings → BrainNest.';
      }
      await rescheduleCheckins();
      await refreshPrompts();
      if (warning) setNote(warning);
      else router.back();
    } finally {
      setSaving(false);
    }
  };

  return (
    <Screen edges={['bottom']}>
      <Small>Changing anything here keeps all your history. Questions and the Patterns page simply adapt from now on.</Small>
      <View style={{ gap: space.sm }}>
        <SectionTitle>What do you most want to understand or improve?</SectionTitle>
        <GoalPicker draft={draft} onChange={change} />
      </View>
      <View style={{ gap: space.sm }}>
        <SectionTitle>Check-ins</SectionTitle>
        <CheckinForm draft={draft} onChange={change} />
      </View>
      <View style={{ gap: space.sm }}>
        <SectionTitle>Your routine</SectionTitle>
        <RoutineForm draft={draft} onChange={change} />
      </View>
      <View style={{ gap: space.sm }}>
        <SectionTitle>What to track</SectionTitle>
        <ModuleForm draft={draft} onChange={change} />
      </View>
      <Card>
        <Body style={{ fontWeight: '600' }}>Your health data & privacy</Body>
        {HEALTH_PRIVACY.map((t) => (
          <Small key={t.slice(0, 16)}>{t}</Small>
        ))}
      </Card>
      {note ? <Small style={{ color: p.danger }}>{note}</Small> : null}
      <Button title="Save" onPress={() => void save()} busy={saving} />
    </Screen>
  );
}

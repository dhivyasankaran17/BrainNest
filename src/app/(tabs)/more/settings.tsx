import Constants from 'expo-constants';
import { router } from 'expo-router';
import React from 'react';
import { Alert, Text, View } from 'react-native';
import { Body, Button, Card, Divider, Screen, Small } from '../../../components/ui';
import * as repo from '../../../db/repo';
import { deleteApiKey } from '../../../lib/secrets';
import { rescheduleCheckins } from '../../../health/checkins';
import { GOAL_LABEL } from '../../../health/metrics';
import { useApp } from '../../../store/appStore';
import { space, usePalette } from '../../../theme';

function NavRow({ title, value, onPress }: { title: string; value?: string; onPress: () => void }) {
  const p = usePalette();
  return (
    <Card onPress={onPress} style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
      <Body>{title}</Body>
      <Text style={{ color: p.muted }}>
        {value ? `${value}  ` : ''}
        <Text style={{ color: p.accent }}>›</Text>
      </Text>
    </Card>
  );
}

export default function SettingsTab() {
  const settings = useApp((s) => s.settings);
  const hasApiKey = useApp((s) => s.hasApiKey);
  const health = useApp((s) => s.health);
  const load = useApp((s) => s.load);
  const setReview = useApp((s) => s.setReview);
  const bump = useApp((s) => s.bump);

  const sortingLabel =
    settings.sortingMode === 'ai' ? (hasApiKey ? 'On' : 'On · no key yet') : settings.sortingMode === 'rules' ? 'On-device rules' : 'Off';

  const erase = () => {
    Alert.alert(
      'Erase everything on this phone?',
      'Your diary, tasks, ideas, events, lists, health notes, settings and saved API key will be permanently deleted. This cannot be undone.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Erase everything',
          style: 'destructive',
          onPress: () =>
            Alert.alert('Are you sure?', 'There is no backup unless you made one.', [
              { text: 'Keep my journal', style: 'cancel' },
              {
                text: 'Erase',
                style: 'destructive',
                onPress: () =>
                  void (async () => {
                    await repo.eraseAllData();
                    await deleteApiKey().catch(() => undefined);
                    setReview(null);
                    await load();
                    await rescheduleCheckins(); // cancels all check-in notifications
                    bump();
                    router.replace('/onboarding');
                  })(),
              },
            ]),
        },
      ],
    );
  };

  return (
    <Screen edges={[]}>
      <View style={{ gap: space.sm }}>
        <NavRow
          title="Your data & privacy"
          value={settings.dataMode === 'local' ? 'Only on this phone' : 'Synced'}
          onPress={() => router.push('/settings/privacy')}
        />
        <NavRow title="AI sorting & API key" value={sortingLabel} onPress={() => router.push('/settings/ai')} />
        <NavRow
          title="Health tracking & check-ins"
          value={health.setupDone ? (health.primaryGoal ? GOAL_LABEL[health.primaryGoal] : 'On') : 'Not set up'}
          onPress={() => router.push('/settings/health')}
        />
      </View>

      <Card>
        <Body style={{ fontWeight: '600' }}>About</Body>
        <Small>BrainNest {Constants.expoConfig?.version ?? ''} · early test version</Small>
        <Small>No ads, no analytics, no tracking. Calendar, reminders, search, Face ID, export and backups arrive in the next updates.</Small>
        <Divider />
        <Button title="Erase all data on this phone" kind="danger" small onPress={erase} style={{ alignSelf: 'flex-start' }} />
      </Card>
    </Screen>
  );
}

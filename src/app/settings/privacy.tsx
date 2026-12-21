import { router } from 'expo-router';
import React from 'react';
import { Platform, View } from 'react-native';
import { LOCAL_TEXT, LOCAL_TITLE, ModeCard, SYNC_TEXT, SYNC_TITLE } from '../../components/PrivacyCopy';
import { Body, Button, Card, SectionTitle, Small, Screen } from '../../components/ui';
import { useApp } from '../../store/appStore';
import { space } from '../../theme';

export default function PrivacyScreen() {
  const settings = useApp((s) => s.settings);
  const aiOn = settings.sortingMode === 'ai';

  return (
    <Screen edges={['bottom']}>
      <Card>
        <Small>Current mode</Small>
        <Body style={{ fontWeight: '600' }}>{settings.dataMode === 'local' ? LOCAL_TITLE : SYNC_TITLE}</Body>
        <Small>
          {aiOn
            ? 'AI sorting is on: the text of each capture is sent to Anthropic with your own key to be sorted. Nothing else leaves this phone.'
            : 'AI sorting is off: nothing you write leaves this phone.'}
        </Small>
      </Card>

      <View style={{ gap: space.sm }}>
        <SectionTitle>The two ways to keep your journal</SectionTitle>
        <ModeCard title={LOCAL_TITLE} text={LOCAL_TEXT} selected={settings.dataMode === 'local'} />
        <ModeCard title={SYNC_TITLE} text={SYNC_TEXT} badge="Coming soon" disabled />
        <Small>
          Encrypted sync is not built yet, so switching modes and account deletion are not available. When it arrives,
          the server will never be able to read your journal, but it will be able to see your account email, when you
          sign in, and how many encrypted records and how much storage your account uses.
        </Small>
      </View>

      <View style={{ gap: space.sm }}>
        <SectionTitle>What leaves this phone</SectionTitle>
        <Card>
          <Body style={{ fontWeight: '600' }}>AI sorting (optional)</Body>
          <Small>
            Only if you turn it on and add your own Anthropic key. Capture text goes straight from your phone to
            Anthropic — there is no BrainNest server.
          </Small>
          <Button title="AI sorting settings" kind="secondary" small onPress={() => router.push('/settings/ai')} style={{ alignSelf: 'flex-start' }} />
        </Card>
        <Card>
          <Body style={{ fontWeight: '600' }}>Health notes</Body>
          <Small>
            Sleep, water, meals, movement, energy and the rest are stored on this phone like your diary. Taps and
            check-ins are never sent anywhere. Health details you say in a brain dump are part of the capture text, so
            they go to Anthropic only when AI sorting is on. Check-in reminders are scheduled by this phone itself — no
            push server.
          </Small>
        </Card>
        <Card>
          <Body style={{ fontWeight: '600' }}>Voice</Body>
          <Small>
            The in-app mic turns speech into text on this iPhone. If on-device recognition isn’t available for your
            language, BrainNest tells you and you use the keyboard’s mic instead; it never sends your audio to a speech
            server.
          </Small>
        </Card>
        <Card>
          <Body style={{ fontWeight: '600' }}>Nothing else</Body>
          <Small>No account, no analytics, no ads, no crash reporting, no tracking SDKs.</Small>
        </Card>
        <Card>
          <Body style={{ fontWeight: '600' }}>Phone backups</Body>
          <Small>
            {Platform.OS === 'android'
              ? 'BrainNest is excluded from Android device backup, so your journal does not leave the phone that way.'
              : 'In this early version, if iCloud Backup is turned on for this iPhone, your iPhone’s backup may include BrainNest’s data. A setting that keeps BrainNest out of iCloud Backup (on by default) arrives in a later update, along with export and import.'}
          </Small>
        </Card>
      </View>
    </Screen>
  );
}

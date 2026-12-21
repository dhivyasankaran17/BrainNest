import React from 'react';
import { Text, View } from 'react-native';
import { radius, space, usePalette } from '../theme';
import { Body, Card, Small } from './ui';

// The wording here is deliberate. Do not shorten "stays on this device" without
// the AI exception, and do not promise more than the architecture delivers.

export const LOCAL_TITLE = 'Keep it only on this phone';
export const LOCAL_TEXT =
  'No account needed. Your journal stays on this device (the only exception is optional AI sorting, explained in Settings, which you can turn off). You can export a backup anytime. If you lose this phone without a backup, your journal is gone.';

export const SYNC_TITLE = 'Sync across my devices';
export const SYNC_TEXT =
  'Create an account. Your journal is encrypted on your phone before it syncs, using a key only you have. We store only scrambled data that we cannot read — not even we can open your journal. Sign in on any device to get it back. Important: if you forget your password and lose your recovery key, nobody can recover your data, including us.';

export const AI_PARAGRAPHS = [
  'AI sorting is what files your brain dump into diary, tasks, ideas, events and lists for you.',
  'When it is on, the text of each capture (plus the date, time and timezone it was said, so “tomorrow” and “after lunch” can be worked out) is sent from your phone directly to Anthropic, the company that makes Claude, using your own API key. That includes any health details you mention in it — sleep, food, symptoms, medication names. BrainNest has no server in the middle, and the developer never sees your words.',
  'Anthropic states that API inputs and outputs are deleted within 30 days and are not used to train their models. Your key is billed by Anthropic for what you use; sorting one capture typically costs a small fraction of a cent.',
  'Your key is stored in this phone’s secure keychain, only on this device.',
  'When AI sorting is off, nothing leaves your phone: captures wait in Unsorted for you to file by hand, or you can let simple on-device rules do a basic job. Health taps and check-ins never leave the phone either way.',
];

export function ModeCard({
  title,
  text,
  selected,
  badge,
  disabled,
  onPress,
}: {
  title: string;
  text: string;
  selected?: boolean;
  badge?: string;
  disabled?: boolean;
  onPress?: () => void;
}) {
  const p = usePalette();
  return (
    <Card
      onPress={disabled ? undefined : onPress}
      style={{
        borderWidth: selected ? 2 : 1,
        borderColor: selected ? p.accent : p.border,
        opacity: disabled ? 0.65 : 1,
      }}
    >
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: space.sm }}>
        <Text style={{ color: p.text, fontSize: 17, fontWeight: '600', flex: 1 }}>{title}</Text>
        {badge ? (
          <View style={{ backgroundColor: p.accentSoft, borderRadius: radius.pill, paddingHorizontal: 10, paddingVertical: 3 }}>
            <Text style={{ color: p.accent, fontSize: 12, fontWeight: '600' }}>{badge}</Text>
          </View>
        ) : null}
      </View>
      <Body muted>{text}</Body>
    </Card>
  );
}

export function AiExplainer() {
  return (
    <View style={{ gap: space.sm }}>
      {AI_PARAGRAPHS.map((t) => (
        <Body key={t.slice(0, 20)} muted>
          {t}
        </Body>
      ))}
    </View>
  );
}

export function KeyHowTo() {
  return (
    <Card>
      <Body style={{ fontWeight: '600' }}>How to get your key</Body>
      <Small muted={false}>1. On any browser, go to console.anthropic.com and sign in or create an account.</Small>
      <Small muted={false}>2. Add a little credit under Billing (a few dollars lasts a long time for sorting).</Small>
      <Small muted={false}>3. Open “API keys”, tap “Create key”, name it “BrainNest”, and copy it. It starts with “sk-ant-”.</Small>
      <Small muted={false}>4. Paste it in the box below and tap Save.</Small>
    </Card>
  );
}

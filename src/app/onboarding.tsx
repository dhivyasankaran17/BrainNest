import { router } from 'expo-router';
import React, { useState } from 'react';
import { KeyboardAvoidingView, Platform, Text, View } from 'react-native';
import { ApiKeyForm } from '../components/ApiKeyForm';
import { AiExplainer, KeyHowTo, LOCAL_TEXT, LOCAL_TITLE, ModeCard, SYNC_TEXT, SYNC_TITLE } from '../components/PrivacyCopy';
import { Body, Button, Card, Screen, Small, Title } from '../components/ui';
import type { SortingMode } from '../lib/sorter';
import { useApp } from '../store/appStore';
import { space, usePalette } from '../theme';

type Step = 'welcome' | 'mode' | 'ai' | 'done';

export default function Onboarding() {
  const p = usePalette();
  const updateSettings = useApp((s) => s.updateSettings);
  const hasApiKey = useApp((s) => s.hasApiKey);
  const [step, setStep] = useState<Step>('welcome');
  const [sorting, setSorting] = useState<SortingMode>('ai');

  const finish = async () => {
    await updateSettings({ onboarded: true, dataMode: 'local', sortingMode: sorting });
    router.replace('/');
  };

  return (
    <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <Screen edges={['top', 'bottom']} contentStyle={{ gap: space.xl }}>
        {step === 'welcome' ? (
          <>
            <View style={{ marginTop: space.xxl * 2, gap: space.md }}>
              <Text style={{ fontSize: 44 }}>🪺</Text>
              <Title>BrainNest</Title>
              <Body muted>
                One quiet place to empty your head. Speak or type whatever is on your mind — how you feel, what you need
                to do, ideas, plans — and BrainNest files it into your diary, tasks, ideas, calendar and lists.
              </Body>
              <Body muted>You never have to decide where something goes.</Body>
            </View>
            <Button title="Get started" onPress={() => setStep('mode')} />
          </>
        ) : null}

        {step === 'mode' ? (
          <>
            <Title subtitle="Where should your journal live? You can change this later in Settings.">Your data</Title>
            <ModeCard title={LOCAL_TITLE} text={LOCAL_TEXT} selected onPress={() => undefined} />
            <ModeCard title={SYNC_TITLE} text={SYNC_TEXT} badge="Coming soon" disabled />
            <Small>Encrypted sync isn’t built yet. Everything starts on this phone; you can switch later.</Small>
            <Button title="Keep it only on this phone" onPress={() => setStep('ai')} />
            <Button title="Decide later" kind="ghost" onPress={() => setStep('ai')} />
            <Small>“Decide later” keeps everything on this phone for now.</Small>
          </>
        ) : null}

        {step === 'ai' ? (
          <>
            <Title subtitle="Optional — you can set this up later in Settings.">AI sorting</Title>
            <AiExplainer />
            <KeyHowTo />
            <Card>
              <Body style={{ fontWeight: '600' }}>Paste your Anthropic API key</Body>
              <ApiKeyForm onSaved={() => setSorting('ai')} />
            </Card>
            <Button
              title={hasApiKey ? 'Continue' : 'Skip for now'}
              kind={hasApiKey ? 'primary' : 'secondary'}
              onPress={() => {
                setSorting('ai');
                setStep('done');
              }}
            />
            <Button
              title="Don’t use AI — keep everything on my phone"
              kind="ghost"
              onPress={() => {
                setSorting('rules');
                setStep('done');
              }}
            />
          </>
        ) : null}

        {step === 'done' ? (
          <>
            <View style={{ marginTop: space.xxl, gap: space.md }}>
              <Title>You’re set</Title>
              <Body muted>
                {sorting === 'ai'
                  ? hasApiKey
                    ? 'Captures will be sorted by Claude using your key.'
                    : 'Without a key, captures wait safely in Unsorted until you add one in Settings → AI sorting.'
                  : 'AI sorting is off. Simple on-device rules will do a basic sort, and anything unclear waits in Unsorted for you. Nothing leaves your phone.'}
              </Body>
              <Body muted>
                Tip: tap the microphone on your iPhone keyboard to dictate instead of typing. BrainNest will only ask for
                other permissions (like notifications or calendar) when a feature needs them, and works fine if you say no.
              </Body>
            </View>
            <Button title="Start journaling" onPress={() => void finish()} />
            <Text style={{ color: p.muted, textAlign: 'center', fontSize: 13 }}>No ads. No analytics. No tracking.</Text>
          </>
        ) : null}
      </Screen>
    </KeyboardAvoidingView>
  );
}

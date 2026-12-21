import { router } from 'expo-router';
import React, { useState } from 'react';
import { KeyboardAvoidingView, Platform, Text, View } from 'react-native';
import { ApiKeyForm } from '../components/ApiKeyForm';
import { AiExplainer, KeyHowTo, LOCAL_TEXT, LOCAL_TITLE, ModeCard, SYNC_TEXT, SYNC_TITLE } from '../components/PrivacyCopy';
import { CheckinForm, GoalPicker, HEALTH_PRIVACY, ModuleForm, RoutineForm, type HealthDraft } from '../components/HealthSetup';
import { Body, Button, Card, Screen, SectionTitle, Small, Title } from '../components/ui';
import { askForNotifications, rescheduleCheckins } from '../health/checkins';
import { DEFAULT_PREFS } from '../health/prefs';
import type { SortingMode } from '../lib/sorter';
import { useApp } from '../store/appStore';
import { space, usePalette } from '../theme';

type Step = 'welcome' | 'mode' | 'ai' | 'goal' | 'health' | 'done';

export default function Onboarding() {
  const p = usePalette();
  const updateSettings = useApp((s) => s.updateSettings);
  const hasApiKey = useApp((s) => s.hasApiKey);
  const [step, setStep] = useState<Step>('welcome');
  const [sorting, setSorting] = useState<SortingMode>('ai');
  const updateHealth = useApp((s) => s.updateHealth);
  const [draft, setDraft] = useState<HealthDraft>(DEFAULT_PREFS);
  const [notifNote, setNotifNote] = useState<string | null>(null);
  const change = (p: Partial<HealthDraft>) => setDraft((d) => ({ ...d, ...p }));

  const saveHealth = async (useDraft: boolean) => {
    const chosen = useDraft ? draft : { ...DEFAULT_PREFS, primaryGoal: draft.primaryGoal, secondaryGoal: draft.secondaryGoal, modules: draft.modules };
    const { skipCounts: _s, skippedToday: _t, ...rest } = chosen;
    await updateHealth({ ...rest, setupDone: true });
    if (chosen.morningOn || chosen.eveningOn || chosen.middayOn) {
      const ok = await askForNotifications();
      setNotifNote(
        ok
          ? null
          : 'Notifications are off, so check-ins will wait for you on the Today screen. You can allow them later in iPhone Settings → BrainNest.',
      );
    }
    setStep('done');
  };

  const finish = async () => {
    await updateSettings({ onboarded: true, dataMode: 'local', sortingMode: sorting });
    void rescheduleCheckins();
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
                setStep('goal');
              }}
            />
            <Button
              title="Don’t use AI — keep everything on my phone"
              kind="ghost"
              onPress={() => {
                setSorting('rules');
                setStep('goal');
              }}
            />
          </>
        ) : null}

        {step === 'goal' ? (
          <>
            <Title subtitle="Your choice. It decides what BrainNest asks about and what it shows first. Change it anytime in Settings.">
              What do you most want to understand or improve?
            </Title>
            <GoalPicker draft={draft} onChange={change} />
            <Button title="Continue" onPress={() => setStep('health')} disabled={!draft.primaryGoal} />
            <Button
              title="Skip — keep it light"
              kind="ghost"
              onPress={() => {
                change({ primaryGoal: null, secondaryGoal: null, modules: DEFAULT_PREFS.modules });
                setStep('health');
              }}
            />
          </>
        ) : null}

        {step === 'health' ? (
          <>
            <Title subtitle="A few defaults so taps and questions fit your day. All optional.">Your routine</Title>
            <Card>
              <Body style={{ fontWeight: '600' }}>Your health notes & privacy</Body>
              {HEALTH_PRIVACY.map((t) => (
                <Small key={t.slice(0, 16)}>{t}</Small>
              ))}
            </Card>
            <SectionTitle>Check-ins</SectionTitle>
            <Small>A gentle reminder each morning and evening, sent by this phone (no server). You can say no to notifications; check-ins then wait on the Today screen.</Small>
            <CheckinForm draft={draft} onChange={change} />
            <SectionTitle>Routine</SectionTitle>
            <RoutineForm draft={draft} onChange={change} />
            <SectionTitle>What to track</SectionTitle>
            <ModuleForm draft={draft} onChange={change} />
            <Button title="Save and continue" onPress={() => void saveHealth(true)} />
            <Button title="Skip — use simple defaults" kind="ghost" onPress={() => void saveHealth(false)} />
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
                Tip: tap the big mic on the Today screen (or the one on your keyboard) to talk instead of typing.
                BrainNest only asks for a permission when a feature needs it, and works fine if you say no.
              </Body>
              {notifNote ? <Body muted>{notifNote}</Body> : null}
            </View>
            <Button title="Start journaling" onPress={() => void finish()} />
            <Text style={{ color: p.muted, textAlign: 'center', fontSize: 13 }}>No ads. No analytics. No tracking.</Text>
          </>
        ) : null}
      </Screen>
    </KeyboardAvoidingView>
  );
}

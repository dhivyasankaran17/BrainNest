import React, { useState } from 'react';
import { Switch, Text, View } from 'react-native';
import { CORE_MODULES, GOAL_LABEL, GOALS, MODULE_LABEL, MODULES, suggestedModules, type Goal, type Module } from '../health/metrics';
import type { HealthPrefs } from '../health/prefs';
import { space, usePalette } from '../theme';
import { Body, Card, Chip, Field, Row, SectionTitle, Small } from './ui';

export type HealthDraft = HealthPrefs;

const GOAL_HELP: Record<Goal, string> = {
  energy: 'Feel less drained, fewer crashes',
  sleep: 'Fall asleep easier, wake rested',
  mood: 'Understand your better and harder days',
  weight: 'Meal timing, hunger, movement (no calorie counting)',
  performance: 'Training, recovery, focus',
  just_journaling: 'Light check-ins: mood, energy, sleep',
};

function Choice<T extends string>({ options, value, onChange, labels }: { options: readonly T[]; value: T | null; onChange: (v: T | null) => void; labels?: Partial<Record<T, string>> }) {
  return (
    <Row>
      {options.map((o) => (
        <Chip key={o} label={labels?.[o] ?? o} selected={value === o} onPress={() => onChange(value === o ? null : o)} />
      ))}
    </Row>
  );
}

const isTime = (s: string) => /^([01]\d|2[0-3]):[0-5]\d$/.test(s);
const pretty = (t: string) => {
  const [h, m] = t.split(':').map(Number);
  return `${((h! + 11) % 12) + 1}:${String(m).padStart(2, '0')} ${h! < 12 ? 'AM' : 'PM'}`;
};

function TimeChoice({ label, value, options, onChange }: { label: string; value: string; options: string[]; onChange: (v: string) => void }) {
  const [custom, setCustom] = useState(options.includes(value) ? '' : value);
  return (
    <View style={{ gap: space.xs }}>
      <Small>{label}</Small>
      <Row>
        {options.map((o) => (
          <Chip key={o} label={pretty(o)} selected={value === o} onPress={() => onChange(o)} />
        ))}
      </Row>
      <Field
        value={custom}
        onChangeText={(t) => {
          setCustom(t);
          if (isTime(t)) onChange(t);
        }}
        placeholder="Other time, e.g. 06:45"
        autoCapitalize="none"
        keyboardType="numbers-and-punctuation"
      />
    </View>
  );
}

/** "What do you most want to understand or improve?" — chosen by the user, never hardcoded. */
export function GoalPicker({ draft, onChange }: { draft: HealthDraft; onChange: (p: Partial<HealthDraft>) => void }) {
  const p = usePalette();
  const setGoals = (primaryGoal: Goal | null, secondaryGoal: Goal | null) =>
    onChange({ primaryGoal, secondaryGoal, modules: suggestedModules(primaryGoal, secondaryGoal) });
  return (
    <View style={{ gap: space.md }}>
      <View style={{ gap: space.sm }}>
        {GOALS.map((g) => {
          const selected = draft.primaryGoal === g;
          return (
            <Card
              key={g}
              onPress={() => setGoals(selected ? null : g, draft.secondaryGoal === g ? null : draft.secondaryGoal)}
              style={{ borderWidth: selected ? 2 : 1, borderColor: selected ? p.accent : p.border, paddingVertical: space.md }}
            >
              <Text style={{ color: p.text, fontSize: 16, fontWeight: '600' }}>{GOAL_LABEL[g]}</Text>
              <Small>{GOAL_HELP[g]}</Small>
            </Card>
          );
        })}
      </View>
      {draft.primaryGoal && draft.primaryGoal !== 'just_journaling' ? (
        <View style={{ gap: space.xs }}>
          <Small>Anything else? (optional second goal)</Small>
          <Row>
            {GOALS.filter((g) => g !== draft.primaryGoal && g !== 'just_journaling').map((g) => (
              <Chip
                key={g}
                label={GOAL_LABEL[g]}
                selected={draft.secondaryGoal === g}
                onPress={() => setGoals(draft.primaryGoal, draft.secondaryGoal === g ? null : g)}
              />
            ))}
          </Row>
        </View>
      ) : null}
    </View>
  );
}

export function RoutineForm({ draft, onChange }: { draft: HealthDraft; onChange: (p: Partial<HealthDraft>) => void }) {
  return (
    <View style={{ gap: space.lg }}>
      <TimeChoice label="Usual wake-up time" value={draft.wakeTime} options={['06:00', '06:30', '07:00', '07:30', '08:00']} onChange={(wakeTime) => onChange({ wakeTime })} />
      <TimeChoice label="Usual bedtime" value={draft.sleepTime} options={['21:30', '22:00', '22:30', '23:00', '23:30']} onChange={(sleepTime) => onChange({ sleepTime })} />
      <View style={{ gap: space.xs }}>
        <Small>Your usual glass (one water tap adds this much)</Small>
        <Row>
          {[200, 250, 300, 350, 500].map((ml) => (
            <Chip key={ml} label={`${ml} ml`} selected={draft.glassMl === ml} onPress={() => onChange({ glassMl: ml })} />
          ))}
        </Row>
        <Small>Your usual bottle</Small>
        <Row>
          {[500, 750, 1000].map((ml) => (
            <Chip key={ml} label={`${ml} ml`} selected={draft.bottleMl === ml} onPress={() => onChange({ bottleMl: ml })} />
          ))}
        </Row>
      </View>
      <View style={{ gap: space.xs }}>
        <Small>How you usually eat (optional)</Small>
        <Choice options={['no particular pattern', 'vegetarian', 'vegan', 'pescatarian', 'other'] as const} value={draft.diet as never} onChange={(diet) => onChange({ diet })} />
      </View>
      <View style={{ gap: space.xs }}>
        <Small>How active you usually are (optional)</Small>
        <Choice options={['rarely', 'sometimes', 'regularly', 'very active'] as const} value={draft.exerciseLevel as never} onChange={(exerciseLevel) => onChange({ exerciseLevel })} />
      </View>
      <View style={{ gap: space.xs }}>
        <Small>Caffeine on a usual day (optional)</Small>
        <Choice options={['none', '1 a day', '2 a day', '3+ a day'] as const} value={draft.caffeineBaseline as never} onChange={(caffeineBaseline) => onChange({ caffeineBaseline })} />
      </View>
      <View style={{ gap: space.xs }}>
        <Small>Alcohol, usually (optional)</Small>
        <Choice options={['rarely or never', 'weekly', 'most days'] as const} value={draft.alcoholBaseline as never} onChange={(alcoholBaseline) => onChange({ alcoholBaseline })} />
      </View>
    </View>
  );
}

function Toggle({ title, help, value, onChange }: { title: string; help?: string; value: boolean; onChange: (v: boolean) => void }) {
  const p = usePalette();
  return (
    <Row style={{ justifyContent: 'space-between', flexWrap: 'nowrap' }}>
      <View style={{ flex: 1 }}>
        <Body>{title}</Body>
        {help ? <Small>{help}</Small> : null}
      </View>
      <Switch value={value} onValueChange={onChange} trackColor={{ true: p.accent }} accessibilityLabel={title} />
    </Row>
  );
}

export function CheckinForm({ draft, onChange }: { draft: HealthDraft; onChange: (p: Partial<HealthDraft>) => void }) {
  return (
    <View style={{ gap: space.lg }}>
      <Toggle title="Morning check-in" help="About a minute: sleep, energy, mood, and today's plan." value={draft.morningOn} onChange={(morningOn) => onChange({ morningOn })} />
      {draft.morningOn ? (
        <TimeChoice label="Morning check-in time" value={draft.morningTime} options={['07:30', '08:00', '08:30', '09:00', '09:30']} onChange={(morningTime) => onChange({ morningTime })} />
      ) : null}
      <Toggle title="Evening check-in" help="About two minutes: how the day went, stress, what helped." value={draft.eveningOn} onChange={(eveningOn) => onChange({ eveningOn })} />
      {draft.eveningOn ? (
        <TimeChoice label="Evening check-in time" value={draft.eveningTime} options={['20:00', '20:30', '21:00', '21:30', '22:00']} onChange={(eveningTime) => onChange({ eveningTime })} />
      ) : null}
      <Toggle title="Midday pulse" help="Optional, 20 seconds. Only sent on days with nothing logged yet." value={draft.middayOn} onChange={(middayOn) => onChange({ middayOn })} />
      {draft.middayOn ? (
        <TimeChoice label="Midday pulse time" value={draft.middayTime} options={['12:30', '13:00', '13:30', '14:00']} onChange={(middayTime) => onChange({ middayTime })} />
      ) : null}
    </View>
  );
}

export function ModuleForm({ draft, onChange }: { draft: HealthDraft; onChange: (p: Partial<HealthDraft>) => void }) {
  const toggle = (m: Module, on: boolean) =>
    onChange({ modules: on ? MODULES.filter((x) => x === m || draft.modules.includes(x)) : draft.modules.filter((x) => x !== m) });
  return (
    <View style={{ gap: space.md }}>
      <Small>
        Pre-checked from your goal; change anything. These decide what BrainNest asks about. Whatever you mention in a
        brain dump is still noted, even if it is off here.
      </Small>
      <SectionTitle>Everyday</SectionTitle>
      {CORE_MODULES.map((m) => (
        <Toggle key={m} title={MODULE_LABEL[m]} value={draft.modules.includes(m)} onChange={(v) => toggle(m, v)} />
      ))}
      <SectionTitle>Optional</SectionTitle>
      {MODULES.filter((m) => !CORE_MODULES.includes(m)).map((m) => (
        <Toggle key={m} title={MODULE_LABEL[m]} value={draft.modules.includes(m)} onChange={(v) => toggle(m, v)} />
      ))}
    </View>
  );
}

export const HEALTH_PRIVACY = [
  'In “only on this phone” mode, your health notes stay on this phone, like the rest of your journal.',
  'If AI sorting is on, the text of each capture goes to Anthropic with your own key to be sorted — including any health details you mention in it (sleep, food, symptoms, medication names). Taps and check-ins are never sent anywhere.',
  'With AI sorting off, everything stays on this phone and you add things with taps, check-ins and on-device rules.',
  'This is wellness journaling, not medical advice. BrainNest never diagnoses and never suggests doses. If something worries you, talk to a doctor or nurse.',
];

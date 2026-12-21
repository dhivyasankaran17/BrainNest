import { Stack, router, useLocalSearchParams } from 'expo-router';
import React, { useState } from 'react';
import { KeyboardAvoidingView, Platform, View } from 'react-native';
import { Button, Chip, Field, Row, Screen, Small } from '../../components/ui';
import { logSignal } from '../../health/actions';
import { useApp } from '../../store/appStore';
import { space } from '../../theme';

type Kind = 'water' | 'caffeine' | 'meal' | 'exercise' | 'win';
const TITLES: Record<Kind, string> = {
  water: 'Water',
  caffeine: 'Caffeine',
  meal: 'Meal',
  exercise: 'Movement',
  win: 'Quick win',
};

function Pick<T extends string>({ label, options, value, onChange }: { label: string; options: readonly T[]; value: T | null; onChange: (v: T) => void }) {
  return (
    <View style={{ gap: space.xs }}>
      <Small>{label}</Small>
      <Row>
        {options.map((o) => (
          <Chip key={o} label={o} selected={value === o} onPress={() => onChange(o)} />
        ))}
      </Row>
    </View>
  );
}

const done = () => router.back();

export default function LogSheet() {
  const { kind: k } = useLocalSearchParams<{ kind: string }>();
  const kind: Kind = (['water', 'caffeine', 'meal', 'exercise', 'win'].includes(k ?? '') ? k : 'water') as Kind;
  const health = useApp((s) => s.health);

  // water
  const [ml, setMl] = useState('');
  // meal
  const hour = new Date().getHours();
  const guess = hour < 11 ? 'breakfast' : hour < 16 ? 'lunch' : hour < 21 ? 'dinner' : 'snack';
  const [mealType, setMealType] = useState<'breakfast' | 'lunch' | 'dinner' | 'snack'>(guess);
  const [foods, setFoods] = useState('');
  const [portion, setPortion] = useState<'S' | 'M' | 'L' | null>(null);
  const [feel, setFeel] = useState<'still hungry' | 'satisfied' | 'too full' | null>(null);
  // exercise
  const [exType, setExType] = useState<string | null>(null);
  const [minutes, setMinutes] = useState('');
  const [intensity, setIntensity] = useState<number | null>(null);

  const saveWater = async (amount: number) => {
    if (amount > 0) await logSignal({ metric: 'water_ml', value_number: amount, value_text: null, unit: 'ml' });
    done();
  };

  return (
    <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <Screen edges={['bottom']}>
        <Stack.Screen options={{ title: TITLES[kind] }} />

        {kind === 'water' ? (
          <>
            <Row>
              {[health.glassMl, health.bottleMl, 100, 150, 330, 1000]
                .filter((v, i, a) => a.indexOf(v) === i)
                .map((v) => (
                  <Chip key={v} label={v === health.glassMl ? `Glass ${v} ml` : v === health.bottleMl ? `Bottle ${v} ml` : `${v} ml`} onPress={() => void saveWater(v)} />
                ))}
            </Row>
            <Field label="Or type an amount (ml)" value={ml} onChangeText={setMl} keyboardType="number-pad" placeholder="e.g. 400" />
            <Button title="Add" onPress={() => void saveWater(Math.min(5000, Number(ml) || 0))} disabled={!(Number(ml) > 0)} />
            <Small>Your one-tap glass size is set in Settings → Health tracking.</Small>
          </>
        ) : null}

        {kind === 'caffeine' ? (
          <Row>
            {['coffee', 'tea', 'chai', 'espresso', 'matcha', 'energy drink', 'cola'].map((t) => (
              <Chip
                key={t}
                label={t}
                onPress={() =>
                  void logSignal({ metric: 'caffeine', value_number: 1, value_text: t, unit: 'drinks' }).then(done)
                }
              />
            ))}
          </Row>
        ) : null}

        {kind === 'meal' ? (
          <>
            <Pick label="Which meal" options={['breakfast', 'lunch', 'dinner', 'snack'] as const} value={mealType} onChange={setMealType} />
            <Field label="What you had (optional, comma separated)" value={foods} onChangeText={setFoods} placeholder="eggs, toast, coffee" />
            <Pick label="Portion (optional)" options={['S', 'M', 'L'] as const} value={portion} onChange={setPortion} />
            <Pick label="Afterwards (optional)" options={['still hungry', 'satisfied', 'too full'] as const} value={feel} onChange={setFeel} />
            <Small>No calorie counting — just what and when.</Small>
            <Button
              title="Save meal"
              onPress={() =>
                void logSignal({
                  metric: 'meal',
                  value_number: null,
                  value_text: mealType,
                  unit: null,
                  details: {
                    tags: foods.split(',').map((t) => t.trim().toLowerCase()).filter(Boolean),
                    ...(portion ? { portion } : {}),
                    ...(feel ? { fullness: feel === 'still hungry' ? 2 : feel === 'satisfied' ? 3 : 5 } : {}),
                  },
                }).then(done)
              }
            />
          </>
        ) : null}

        {kind === 'exercise' ? (
          <>
            <Pick label="What" options={['walk', 'run', 'workout', 'yoga', 'cycling', 'swim', 'sport', 'other'] as const} value={exType as never} onChange={setExType} />
            <Pick label="Minutes" options={['10', '20', '30', '45', '60'] as const} value={minutes as never} onChange={setMinutes} />
            <Field value={minutes} onChangeText={setMinutes} keyboardType="number-pad" placeholder="Or type minutes" />
            <View style={{ gap: space.xs }}>
              <Small>Intensity (optional, 1 easy – 10 all-out)</Small>
              <Row>
                {[2, 4, 6, 8, 10].map((v) => (
                  <Chip key={v} label={String(v)} selected={intensity === v} onPress={() => setIntensity(intensity === v ? null : v)} />
                ))}
              </Row>
            </View>
            <Button
              title="Save"
              disabled={!exType}
              onPress={() =>
                void logSignal({
                  metric: 'exercise',
                  value_number: Number(minutes) > 0 ? Math.min(600, Number(minutes)) : null,
                  value_text: exType,
                  unit: Number(minutes) > 0 ? 'min' : null,
                  details: intensity ? { intensity } : {},
                }).then(done)
              }
            />
          </>
        ) : null}

        {kind === 'win' ? (
          <>
            <Small>One tap each. Small things count.</Small>
            <Row>
              <Chip label="🚶 Walk" onPress={() => void logSignal({ metric: 'exercise', value_number: null, value_text: 'walk', unit: null }).then(done)} />
              <Chip label="🤸 Stretch" onPress={() => void logSignal({ metric: 'exercise', value_number: null, value_text: 'stretch', unit: null }).then(done)} />
              <Chip label="☀️ Sunlight" onPress={() => void logSignal({ metric: 'sunlight_minutes', value_number: null, value_text: null, unit: null }).then(done)} />
              <Chip label="😴 Nap" onPress={() => void logSignal({ metric: 'nap_minutes', value_number: null, value_text: null, unit: null }).then(done)} />
              <Chip label="🧘 Meditation" onPress={() => void logSignal({ metric: 'meditation_minutes', value_number: null, value_text: null, unit: null }).then(done)} />
            </Row>
          </>
        ) : null}
      </Screen>
    </KeyboardAvoidingView>
  );
}

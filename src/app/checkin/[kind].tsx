import { Stack, router, useLocalSearchParams } from 'expo-router';
import React, { useState } from 'react';
import { KeyboardAvoidingView, Platform, View } from 'react-native';
import { MoodPicker } from '../../components/MoodPicker';
import { Body, Button, Card, Chip, Field, Row, Screen, SectionTitle, Small, useLoader } from '../../components/ui';
import * as repo from '../../db/repo';
import { insertSignals, signalsForDay, signalsForDays } from '../../db/healthRepo';
import { refreshPrompts, setTodaysMood } from '../../health/actions';
import { markCheckinDone } from '../../health/checkins';
import type { HealthSignal, Metric, Module, SignalDraft } from '../../health/metrics';
import { hhmmToParts } from '../../health/prefs';
import { addDays, formatTime, toLocalDate } from '../../lib/dates';
import { useApp } from '../../store/appStore';
import { space, usePalette } from '../../theme';

type Kind = 'morning' | 'evening' | 'midday';

function Scale({ label, value, onChange, ends }: { label: string; value: number | null; onChange: (v: number | null) => void; ends: [string, string] }) {
  return (
    <View style={{ gap: space.xs }}>
      <Small>
        {label} <Small>(1 {ends[0]} – 5 {ends[1]})</Small>
      </Small>
      <Row>
        {[1, 2, 3, 4, 5].map((v) => (
          <Chip key={v} label={String(v)} selected={value === v} onPress={() => onChange(value === v ? null : v)} />
        ))}
      </Row>
    </View>
  );
}

function Tags({ label, options, value, onChange }: { label: string; options: string[]; value: string[]; onChange: (v: string[]) => void }) {
  return (
    <View style={{ gap: space.xs }}>
      <Small>{label}</Small>
      <Row>
        {options.map((o) => (
          <Chip key={o} label={o} selected={value.includes(o)} onPress={() => onChange(value.includes(o) ? value.filter((x) => x !== o) : [...value, o])} />
        ))}
      </Row>
    </View>
  );
}

function OneOf({ label, options, value, onChange }: { label: string; options: string[]; value: string | null; onChange: (v: string | null) => void }) {
  return (
    <View style={{ gap: space.xs }}>
      <Small>{label}</Small>
      <Row>
        {options.map((o) => (
          <Chip key={o} label={o} selected={value === o} onPress={() => onChange(value === o ? null : o)} />
        ))}
      </Row>
    </View>
  );
}

/** Half-hour steps around a usual time, e.g. 06:00 ... 08:00 around 07:00. */
function around(hhmm: string, steps = 2): string[] {
  const { h, m } = hhmmToParts(hhmm);
  const base = h * 60 + m;
  const out: string[] = [];
  for (let i = -steps; i <= steps; i++) {
    const t = (((base + i * 30) % 1440) + 1440) % 1440;
    out.push(`${String(Math.floor(t / 60)).padStart(2, '0')}:${String(t % 60).padStart(2, '0')}`);
  }
  return out;
}
const label12 = (t: string) => {
  const { h, m } = hhmmToParts(t);
  return `${((h + 11) % 12) + 1}:${String(m).padStart(2, '0')}${h < 12 ? 'am' : 'pm'}`;
};

type Loaded = {
  today: HealthSignal[];
  moodToday: number | null;
  yesterdayHeavy: boolean;
  plan: { events: repo.CalEvent[]; tasks: repo.Task[] };
  weightThisWeek: boolean;
};

async function load(): Promise<Loaded> {
  const now = new Date();
  const date = toLocalDate(now);
  const start = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const [today, mood, yest, events, tasks, lastWeek] = await Promise.all([
    signalsForDay(date),
    repo.moodForDay(date),
    repo.moodForDay(toLocalDate(addDays(now, -1))),
    repo.listEventsBetween(start.toISOString(), addDays(start, 1).toISOString()),
    repo.listTasks(),
    signalsForDays(toLocalDate(addDays(now, -6)), date),
  ]);
  return {
    today,
    moodToday: mood?.mood ?? null,
    yesterdayHeavy: (yest?.mood != null && yest.mood <= 4) || (yest?.emotional ?? false),
    plan: { events, tasks: tasks.filter((t) => !t.done && t.due_date != null && t.due_date <= date) },
    weightThisWeek: lastWeek.some((s) => s.metric === 'weight_kg'),
  };
}

export default function Checkin() {
  const p = usePalette();
  const { kind: kindParam } = useLocalSearchParams<{ kind: string }>();
  const kind: Kind = kindParam === 'evening' || kindParam === 'midday' ? kindParam : 'morning';
  const health = useApp((s) => s.health);
  const bump = useApp((s) => s.bump);
  const on = (m: Module) => health.modules.includes(m);
  const { data } = useLoader(load, null as Loaded | null);
  const has = (m: Metric) => data?.today.some((s) => s.metric === m) ?? false;
  const noted = (m: Metric) => data?.today.find((s) => s.metric === m);

  // Morning
  const [bed, setBed] = useState<string | null>(null);
  const [wake, setWake] = useState<string | null>(null);
  const [sleepQ, setSleepQ] = useState<number | null>(null);
  const [rested, setRested] = useState<number | null>(null);
  const [mood, setMood] = useState<number | null>(null);
  const [energy, setEnergy] = useState<number | null>(null);
  const [body, setBody] = useState<string[]>([]);
  const [priority, setPriority] = useState('');
  const [weight, setWeight] = useState('');
  // Evening
  const [day, setDay] = useState<number | null>(null);
  const [crash, setCrash] = useState<string | null>(null);
  const [stress, setStress] = useState<number | null>(null);
  const [source, setSource] = useState<string | null>(null);
  const [focus, setFocus] = useState<number | null>(null);
  const [social, setSocial] = useState<string | null>(null);
  const [symptoms, setSymptoms] = useState<string[]>([]);
  const [cycle, setCycle] = useState<string | null>(null);
  const [helped, setHelped] = useState('');
  const [hurt, setHurt] = useState('');
  const [bedtime, setBedtime] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const now = new Date();
  const atToday = (hhmm: string, dayOffset = 0) => {
    const { h, m } = hhmmToParts(hhmm);
    return new Date(now.getFullYear(), now.getMonth(), now.getDate() + dayOffset, h, m).toISOString();
  };
  const sig = (metric: Metric, p: Partial<SignalDraft> = {}): SignalDraft => ({
    metric,
    value_number: p.value_number ?? null,
    value_text: p.value_text ?? null,
    unit: p.unit ?? null,
    occurred_at: p.occurred_at ?? now.toISOString(),
    confidence: 1,
    details: p.details ?? {},
  });

  const save = async () => {
    setSaving(true);
    try {
      const out: SignalDraft[] = [];
      if (kind === 'morning') {
        if (bed) out.push(sig('sleep_start', { occurred_at: atToday(bed, hhmmToParts(bed).h >= 12 ? -1 : 0) }));
        if (wake) out.push(sig('sleep_end', { occurred_at: atToday(wake) }));
        if (sleepQ) out.push(sig('sleep_quality', { value_number: sleepQ, occurred_at: atToday(wake ?? health.wakeTime) }));
        if (rested) out.push(sig('rested', { value_number: rested, occurred_at: atToday(wake ?? health.wakeTime) }));
        if (energy) out.push(sig('energy', { value_number: energy }));
        for (const t of body.filter((b) => b !== 'fine')) out.push(sig('symptom', { value_text: t }));
        const kg = Number(weight.replace(',', '.'));
        if (weight.trim() && kg > 20 && kg < 400) out.push(sig('weight_kg', { value_number: kg, unit: 'kg' }));
      } else {
        if (day) out.push(sig('day_rating', { value_number: day }));
        if (crash) {
          const times: Record<string, string> = { 'Late morning': '11:00', 'After lunch': '14:00', 'Late afternoon': '16:30', Evening: '19:00' };
          out.push(crash === 'No crash' ? sig('energy_crash', { value_text: 'none' }) : sig('energy_crash', { occurred_at: atToday(times[crash]!) }));
        }
        if (energy) out.push(sig('energy', { value_number: energy }));
        if (stress) out.push(sig('stress', { value_number: stress, value_text: source }));
        if (focus) out.push(sig('focus', { value_number: focus }));
        if (social) out.push(sig('social', { value_text: social }));
        for (const t of symptoms) out.push(sig('symptom', { value_text: t }));
        if (cycle) out.push(sig('cycle', { value_text: cycle }));
        if (bedtime) out.push(sig('planned_bedtime', { occurred_at: atToday(bedtime, hhmmToParts(bedtime).h < 12 ? 1 : 0) }));
      }
      await insertSignals(out, { source: 'checkin' });
      if (mood != null) await setTodaysMood(mood, kind === 'morning' ? 'Morning check-in' : kind === 'evening' ? 'Evening check-in' : 'Midday check-in');
      if (kind === 'morning' && priority.trim()) {
        await repo.createTask({ title: priority.trim(), due_date: toLocalDate(now) });
      }
      if (kind === 'evening' && (helped.trim() || hurt.trim())) {
        const lines = [helped.trim() ? `What helped: ${helped.trim()}` : '', hurt.trim() ? `What hurt: ${hurt.trim()}` : ''].filter(Boolean);
        await repo.createDiary({ body: lines.join('\n'), mood: mood ?? null });
      }
      await markCheckinDone(kind);
      await refreshPrompts();
      bump();
      router.back();
    } finally {
      setSaving(false);
    }
  };

  const title = kind === 'morning' ? 'Morning check-in' : kind === 'evening' ? 'Evening check-in' : 'Midday pulse';
  if (!data) return <Screen edges={['bottom']}><Stack.Screen options={{ title }} /><View /></Screen>;

  const already = (m: Metric) => {
    const s = noted(m);
    return s ? <Small>Already noted today ✓</Small> : null;
  };

  return (
    <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <Screen edges={['bottom']}>
        <Stack.Screen options={{ title }} />
        {kind === 'morning' && data.yesterdayHeavy ? (
          <Card style={{ backgroundColor: p.accentSoft, borderColor: p.accentSoft }}>
            <Body>Yesterday sounded heavy. How are you feeling this morning?</Body>
          </Card>
        ) : null}
        <Small>Everything is optional. Tap what you know and skip the rest — a missed answer is just missing data.</Small>

        {kind === 'morning' ? (
          <>
            {on('sleep') ? (
              <View style={{ gap: space.md }}>
                <SectionTitle>Sleep</SectionTitle>
                {has('sleep_start') ? <Small>Bedtime already noted ✓ ({formatTime(noted('sleep_start')!.occurred_at)})</Small> : <OneOf label="Went to bed around" options={around(health.sleepTime).map(label12)} value={bed ? label12(bed) : null} onChange={(v) => setBed(v ? around(health.sleepTime).find((t) => label12(t) === v) ?? null : null)} />}
                {has('sleep_end') ? <Small>Wake time already noted ✓ ({formatTime(noted('sleep_end')!.occurred_at)})</Small> : <OneOf label="Woke up around" options={around(health.wakeTime).map(label12)} value={wake ? label12(wake) : null} onChange={(v) => setWake(v ? around(health.wakeTime).find((t) => label12(t) === v) ?? null : null)} />}
                {has('sleep_quality') ? already('sleep_quality') : <Scale label="Sleep quality" value={sleepQ} onChange={setSleepQ} ends={['awful', 'great']} />}
                <Scale label="How rested do you feel?" value={rested} onChange={setRested} ends={['not at all', 'fully']} />
              </View>
            ) : null}
            <View style={{ gap: space.md }}>
              <SectionTitle>Right now</SectionTitle>
              {data.moodToday != null ? <Small>Mood already noted today ✓ ({data.moodToday}/10)</Small> : (
                <View style={{ gap: space.xs }}>
                  <Small>Mood</Small>
                  <MoodPicker value={mood} onChange={setMood} />
                </View>
              )}
              {on('energy') ? has('energy') ? already('energy') : <Scale label="Energy" value={energy} onChange={setEnergy} ends={['drained', 'full']} /> : null}
              <Tags label="Body" options={['fine', 'sore', 'stiff', 'headache', 'congested']} value={body} onChange={setBody} />
              {on('weight') && !data.weightThisWeek ? (
                <Field label="Weight this week (optional, kg)" value={weight} onChangeText={setWeight} keyboardType="decimal-pad" placeholder="e.g. 64.5" />
              ) : null}
            </View>
            <View style={{ gap: space.sm }}>
              <SectionTitle>Today</SectionTitle>
              {data.plan.events.length === 0 && data.plan.tasks.length === 0 ? <Small>Nothing scheduled or due today.</Small> : null}
              {data.plan.events.map((e) => (
                <Small key={e.id} muted={false}>
                  {formatTime(e.start_at)} · {e.title}
                </Small>
              ))}
              {data.plan.tasks.map((t) => (
                <Small key={t.id} muted={false}>
                  ○ {t.title}
                </Small>
              ))}
              <Field label="One priority for today (optional — becomes a task)" value={priority} onChangeText={setPriority} placeholder="The one thing that matters most" />
            </View>
          </>
        ) : null}

        {kind === 'evening' ? (
          <>
            {has('day_rating') ? already('day_rating') : <Scale label="Overall, today was" value={day} onChange={setDay} ends={['hard', 'great']} />}
            {data.moodToday == null ? (
              <View style={{ gap: space.xs }}>
                <Small>Mood</Small>
                <MoodPicker value={mood} onChange={setMood} />
              </View>
            ) : null}
            {on('energy') && !has('energy_crash') ? (
              <OneOf label="Energy crash today?" options={['No crash', 'Late morning', 'After lunch', 'Late afternoon', 'Evening']} value={crash} onChange={setCrash} />
            ) : null}
            {on('stress_focus') ? (
              <>
                {has('stress') ? already('stress') : (
                  <>
                    <Scale label="Stress" value={stress} onChange={setStress} ends={['calm', 'very']} />
                    {stress ? <OneOf label="Mostly about" options={['work', 'family', 'health', 'money', 'other']} value={source} onChange={setSource} /> : null}
                  </>
                )}
                {has('focus') ? already('focus') : <Scale label="Focus" value={focus} onChange={setFocus} ends={['scattered', 'sharp']} />}
              </>
            ) : null}
            {!has('social') ? <OneOf label="Social connection" options={['too little', 'enough', 'too much']} value={social} onChange={setSocial} /> : null}
            {on('symptoms') ? <Tags label="Any symptoms?" options={['headache', 'sore', 'stiff', 'congested', 'tummy', 'cramps']} value={symptoms} onChange={setSymptoms} /> : null}
            {on('cycle') ? <OneOf label="Period today?" options={['no', 'yes', 'spotting']} value={cycle} onChange={setCycle} /> : null}
            <Field label="What helped today?" value={helped} onChangeText={setHelped} placeholder="One line (saved to your diary)" />
            <Field label="What hurt?" value={hurt} onChangeText={setHurt} placeholder="One line (saved to your diary)" />
            {on('sleep') && !has('planned_bedtime') ? (
              <OneOf label="Planning to go to bed around" options={around(health.sleepTime).map(label12)} value={bedtime ? label12(bedtime) : null} onChange={(v) => setBedtime(v ? around(health.sleepTime).find((t) => label12(t) === v) ?? null : null)} />
            ) : null}
          </>
        ) : null}

        {kind === 'midday' ? (
          <>
            <Scale label="Energy" value={energy} onChange={setEnergy} ends={['drained', 'full']} />
            {data.moodToday == null ? (
              <View style={{ gap: space.xs }}>
                <Small>Mood</Small>
                <MoodPicker value={mood} onChange={setMood} />
              </View>
            ) : null}
            <Scale label="Focus" value={focus} onChange={setFocus} ends={['scattered', 'sharp']} />
            <Scale label="Stress" value={stress} onChange={setStress} ends={['calm', 'very']} />
          </>
        ) : null}

        <Button title="Done" onPress={() => void save()} busy={saving} />
        <Button title="Not now" kind="ghost" onPress={() => router.back()} />
      </Screen>
    </KeyboardAvoidingView>
  );
}

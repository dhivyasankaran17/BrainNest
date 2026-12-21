import { router } from 'expo-router';
import React, { useState } from 'react';
import { Text, View } from 'react-native';
import { Body, Button, Card, Chip, ErrorNote, Row, Screen, Small, Title, useLoader } from '../../components/ui';
import * as repo from '../../db/repo';
import { signalsForDays } from '../../db/healthRepo';
import { formatDay } from '../../lib/dates';
import { trendOrder } from '../../health/metrics';
import { completeness, dayValues, lastNDays, trend, weekdayShort, type DayValues, type Trend } from '../../health/stats';
import { useApp } from '../../store/appStore';
import { space, usePalette } from '../../theme';

async function load(n: number): Promise<DayValues[]> {
  const days = lastNDays(n);
  const [signals, diary] = await Promise.all([signalsForDays(days[0]!, days[days.length - 1]!), repo.listDiary()]);
  return dayValues(days, signals, diary);
}

function fmt(t: Trend, v: number | null): string {
  if (v == null) return '–';
  if (t.unit === 'ml') return v >= 1000 ? `${(v / 1000).toFixed(1)} L` : `${Math.round(v)} ml`;
  if (t.unit === 'h') return `${v.toFixed(1)} h`;
  if (t.unit === 'min') return `${Math.round(v)} min`;
  return `${v.toFixed(1)}${t.unit}`;
}

function Bars({ t }: { t: Trend }) {
  const p = usePalette();
  const H = 70;
  const many = t.values.length > 10;
  return (
    <View style={{ gap: 4 }}>
      <View style={{ height: H, flexDirection: 'row', alignItems: 'flex-end', gap: many ? 2 : 6 }}>
        {t.values.map((v) => (
          <View key={v.date} style={{ flex: 1, alignItems: 'center', justifyContent: 'flex-end', height: H }}>
            {v.value == null ? (
              <View style={{ width: '100%', height: 2, backgroundColor: p.border, borderRadius: 1 }} />
            ) : (
              <View
                style={{
                  width: '100%',
                  height: Math.max(4, (Math.min(v.value, t.scaleMax) / t.scaleMax) * H),
                  backgroundColor: p.accent,
                  opacity: 0.75,
                  borderRadius: many ? 2 : 4,
                }}
              />
            )}
          </View>
        ))}
      </View>
      {!many ? (
        <View style={{ flexDirection: 'row', gap: 6 }}>
          {t.values.map((v) => (
            <Text key={v.date} style={{ flex: 1, textAlign: 'center', fontSize: 11, color: p.muted }}>
              {weekdayShort(v.date)}
            </Text>
          ))}
        </View>
      ) : null}
    </View>
  );
}

function TrendCard({ t }: { t: Trend }) {
  const p = usePalette();
  return (
    <Card>
      <Row style={{ justifyContent: 'space-between', flexWrap: 'nowrap' }}>
        <Text style={{ color: p.text, fontSize: 17, fontWeight: '600' }}>{t.label}</Text>
        <Small>
          {t.daysWithData} of {t.totalDays} days
        </Small>
      </Row>
      {t.daysWithData === 0 ? (
        <Small>Nothing logged yet. Mention it in a brain dump, or use the quick taps and check-ins.</Small>
      ) : (
        <>
          <Row style={{ gap: space.lg }}>
            <View>
              <Small>Average</Small>
              <Body style={{ fontWeight: '600' }}>{fmt(t, t.average)}</Body>
            </View>
            <View>
              <Small>Range</Small>
              <Body>
                {fmt(t, t.min)} – {fmt(t, t.max)}
              </Body>
            </View>
          </Row>
          <Bars t={t} />
          <Small>
            {t.high ? `${t.highLabel}: ${formatDay(t.high.date)} (${fmt(t, t.high.value)})` : ''}
            {t.low ? ` · ${t.lowLabel}: ${formatDay(t.low.date)} (${fmt(t, t.low.value)})` : ''}
          </Small>
        </>
      )}
    </Card>
  );
}

export default function Patterns() {
  const health = useApp((s) => s.health);
  const [n, setN] = useState<7 | 30>(7);
  const { data: days, error } = useLoader(() => load(n), [] as DayValues[], [n]);
  const c = completeness(days);
  const order = trendOrder(health.primaryGoal, health.secondaryGoal);

  return (
    <Screen>
      <Title subtitle="Your own baseline, compared only with yourself.">Patterns</Title>
      {!health.setupDone ? (
        <Card onPress={() => router.push('/settings/health')}>
          <Body style={{ fontWeight: '600' }}>Set up health tracking</Body>
          <Small>Pick what you want to understand (energy, sleep, mood…) so BrainNest knows what to notice.</Small>
        </Card>
      ) : null}
      <Row>
        <Chip label="7 days" selected={n === 7} onPress={() => setN(7)} />
        <Chip label="30 days" selected={n === 30} onPress={() => setN(30)} />
      </Row>
      <ErrorNote error={error} />
      {days.length ? (
        <Small>
          Logged something on {c.logged} of {c.total} days. A missed day is just missing data.
        </Small>
      ) : null}
      {days.length ? order.map((k) => <TrendCard key={k} t={trend(k, days)} />) : null}
      <Card>
        <Body style={{ fontWeight: '600' }}>What about patterns?</Body>
        <Small>
          After a few weeks of notes, BrainNest will start pointing out what tends to go with your better and harder
          days — worked out on this phone, always showing the days behind it. For now this page is just your
          baseline: no scores and no comparisons with other people.
        </Small>
        <Button title="Open a day's timeline" kind="ghost" small onPress={() => router.navigate('/diary')} style={{ alignSelf: 'flex-start' }} />
      </Card>
    </Screen>
  );
}

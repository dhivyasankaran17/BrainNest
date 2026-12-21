import React from 'react';
import { View } from 'react-native';
import { ApiKeyForm } from '../../components/ApiKeyForm';
import { AiExplainer, KeyHowTo } from '../../components/PrivacyCopy';
import { Body, Card, Chip, Row, Screen, SectionTitle, Small } from '../../components/ui';
import { CLAUDE_MODEL } from '../../config';
import type { SortingMode } from '../../lib/sorter';
import { useApp } from '../../store/appStore';
import { space } from '../../theme';

const MODES: { mode: SortingMode; label: string; help: string }[] = [
  { mode: 'ai', label: 'AI sorting', help: 'Claude sorts each capture using your key. Capture text is sent to Anthropic.' },
  { mode: 'rules', label: 'On-device rules', help: 'Simple keyword and date rules on your phone. Nothing is sent anywhere. Unclear captures wait in Unsorted.' },
  { mode: 'manual', label: 'Off', help: 'Every capture waits in Unsorted and you choose where it goes. Nothing is sent anywhere.' },
];

export default function AiSettings() {
  const sortingMode = useApp((s) => s.settings.sortingMode);
  const updateSettings = useApp((s) => s.updateSettings);
  const current = MODES.find((m) => m.mode === sortingMode)!;

  return (
    <Screen edges={['bottom']}>
      <View style={{ gap: space.sm }}>
        <SectionTitle>How captures are sorted</SectionTitle>
        <Row>
          {MODES.map((m) => (
            <Chip key={m.mode} label={m.label} selected={sortingMode === m.mode} onPress={() => void updateSettings({ sortingMode: m.mode })} />
          ))}
        </Row>
        <Small>{current.help}</Small>
      </View>

      <View style={{ gap: space.sm }}>
        <SectionTitle>What this means for your privacy</SectionTitle>
        <AiExplainer />
      </View>

      <View style={{ gap: space.sm }}>
        <SectionTitle>Your Anthropic API key</SectionTitle>
        <KeyHowTo />
        <Card>
          <ApiKeyForm />
        </Card>
        <Small>Model: {CLAUDE_MODEL}. Requests go to api.anthropic.com only.</Small>
        {sortingMode !== 'ai' ? <Body muted>Your key is only used while AI sorting is selected above.</Body> : null}
      </View>
    </Screen>
  );
}

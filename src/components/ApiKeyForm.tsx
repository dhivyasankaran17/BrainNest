import React, { useState } from 'react';
import { View } from 'react-native';
import { AiError, testApiKey } from '../lib/claude';
import { deleteApiKey, getApiKey, setApiKey } from '../lib/secrets';
import { useApp } from '../store/appStore';
import { space, usePalette } from '../theme';
import { Button, Field, Row, Small } from './ui';

export function ApiKeyForm({ onSaved }: { onSaved?: () => void }) {
  const p = usePalette();
  const hasApiKey = useApp((s) => s.hasApiKey);
  const refreshApiKey = useApp((s) => s.refreshApiKey);
  const [value, setValue] = useState('');
  const [status, setStatus] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState<'save' | 'test' | null>(null);

  const save = async () => {
    const key = value.trim();
    if (!key) return;
    setBusy('save');
    setStatus(null);
    try {
      await setApiKey(key);
      await refreshApiKey();
      setValue('');
      // Check it straight away so a typo is caught now, not on the first capture.
      try {
        await testApiKey(key);
        setStatus({ ok: true, text: 'Saved and working.' });
      } catch (e) {
        setStatus({
          ok: false,
          text: `Saved, but the test failed: ${e instanceof AiError ? e.message : String(e)}`,
        });
      }
      onSaved?.();
    } catch (e) {
      setStatus({ ok: false, text: `Could not save the key: ${(e as Error)?.message ?? e}` });
    } finally {
      setBusy(null);
    }
  };

  const test = async () => {
    setBusy('test');
    setStatus(null);
    try {
      const key = await getApiKey();
      if (!key) throw new Error('No key saved.');
      await testApiKey(key);
      setStatus({ ok: true, text: 'Your key works.' });
    } catch (e) {
      setStatus({ ok: false, text: (e as Error)?.message ?? String(e) });
    } finally {
      setBusy(null);
    }
  };

  const remove = async () => {
    await deleteApiKey();
    await refreshApiKey();
    setStatus({ ok: true, text: 'Key removed from this phone.' });
  };

  return (
    <View style={{ gap: space.sm }}>
      <Small>{hasApiKey ? 'A key is saved on this phone. Paste a new one to replace it.' : 'No key saved yet.'}</Small>
      <Field
        value={value}
        onChangeText={setValue}
        placeholder="sk-ant-..."
        autoCapitalize="none"
        autoCorrect={false}
        secureTextEntry
        textContentType="password"
        accessibilityLabel="Anthropic API key"
      />
      {value.trim() && !value.trim().startsWith('sk-ant-') ? (
        <Small>Anthropic keys usually start with “sk-ant-”. Check you copied the whole key.</Small>
      ) : null}
      <Row>
        <Button title="Save key" small onPress={() => void save()} disabled={!value.trim()} busy={busy === 'save'} />
        {hasApiKey ? <Button title="Test key" kind="secondary" small onPress={() => void test()} busy={busy === 'test'} /> : null}
        {hasApiKey ? <Button title="Remove key" kind="ghost" small onPress={() => void remove()} /> : null}
      </Row>
      {status ? <Small style={{ color: status.ok ? p.accent : p.danger }}>{status.text}</Small> : null}
    </View>
  );
}

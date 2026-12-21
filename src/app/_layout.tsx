import { DarkTheme, DefaultTheme, Stack, ThemeProvider } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import React, { useEffect } from 'react';
import { ActivityIndicator, AppState, Text, View, useColorScheme } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { getApiKey } from '../lib/secrets';
import { drainUnsorted } from '../lib/sorter';
import { useApp } from '../store/appStore';
import { usePalette } from '../theme';

/** Sorts anything still waiting in Unsorted (e.g. captured while offline). */
async function trySortingQueue() {
  const { settings, ready, bump } = useApp.getState();
  if (!ready || !settings.onboarded || settings.sortingMode !== 'ai') return;
  const apiKey = await getApiKey().catch(() => null);
  const n = await drainUnsorted({ mode: settings.sortingMode, apiKey }).catch(() => 0);
  if (n > 0) bump();
}

export default function RootLayout() {
  const scheme = useColorScheme();
  const p = usePalette();
  const ready = useApp((s) => s.ready);
  const loadError = useApp((s) => s.loadError);
  const load = useApp((s) => s.load);

  useEffect(() => {
    void load().then(trySortingQueue);
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') void trySortingQueue();
    });
    return () => sub.remove();
  }, [load]);

  const base = scheme === 'dark' ? DarkTheme : DefaultTheme;
  const theme = {
    ...base,
    colors: { ...base.colors, background: p.bg, card: p.bg, text: p.text, primary: p.accent, border: p.border },
  };

  if (!ready || loadError) {
    return (
      <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: p.bg, padding: 24 }}>
        {loadError ? (
          <Text style={{ color: p.danger, textAlign: 'center' }}>Could not open your journal: {loadError}</Text>
        ) : (
          <ActivityIndicator color={p.accent} />
        )}
      </View>
    );
  }

  return (
    <SafeAreaProvider>
      <ThemeProvider value={theme}>
        <StatusBar style={scheme === 'dark' ? 'light' : 'dark'} />
        <Stack
          screenOptions={{
            headerTintColor: p.accent,
            headerTitleStyle: { color: p.text },
            headerShadowVisible: false,
            // A solid header, so a page never starts hidden underneath it.
            headerTransparent: false,
            headerStyle: { backgroundColor: p.bg },
            contentStyle: { backgroundColor: p.bg },
          }}
        >
          <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
          <Stack.Screen name="onboarding" options={{ headerShown: false, gestureEnabled: false }} />
          <Stack.Screen name="unsorted" options={{ title: 'Unsorted' }} />
          <Stack.Screen name="edit/[kind]/[id]" options={{ title: 'Edit', presentation: 'modal' }} />
          <Stack.Screen name="settings/privacy" options={{ title: 'Your data & privacy' }} />
          <Stack.Screen name="settings/ai" options={{ title: 'AI sorting' }} />
        </Stack>
      </ThemeProvider>
    </SafeAreaProvider>
  );
}

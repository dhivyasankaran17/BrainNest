import { DarkTheme, DefaultTheme, Stack, ThemeProvider, router } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import React, { useEffect } from 'react';
import { ActivityIndicator, AppState, Text, View, useColorScheme } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { Notifications, rescheduleCheckins } from '../health/checkins';
import { getApiKey } from '../lib/secrets';
import { drainUnsorted } from '../lib/sorter';
import { useApp } from '../store/appStore';
import { usePalette } from '../theme';

/** Sorts anything still waiting in Unsorted (e.g. captured while offline). */
async function trySortingQueue() {
  const { settings, ready, bump, health } = useApp.getState();
  if (!ready || !settings.onboarded || settings.sortingMode !== 'ai') return;
  const apiKey = await getApiKey().catch(() => null);
  const n = await drainUnsorted({ mode: settings.sortingMode, apiKey, sizes: { glassMl: health.glassMl, bottleMl: health.bottleMl } }).catch(() => 0);
  if (n > 0) bump();
}

/** Opens the check-in a notification was for. Only our own in-app paths. */
function openFromNotification(data: unknown) {
  const url = (data as { url?: unknown } | undefined)?.url;
  if (typeof url === 'string' && /^\/checkin\/(morning|evening|midday)$/.test(url)) {
    router.push(url as '/checkin/morning');
  }
}

export default function RootLayout() {
  const scheme = useColorScheme();
  const p = usePalette();
  const ready = useApp((s) => s.ready);
  const loadError = useApp((s) => s.loadError);
  const load = useApp((s) => s.load);

  useEffect(() => {
    void load().then(() => {
      void trySortingQueue();
      // Notification text is fixed when scheduled: rebuild it on every open.
      void rescheduleCheckins();
    });
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') {
        void trySortingQueue();
        void rescheduleCheckins();
      }
    });
    return () => sub.remove();
  }, [load]);

  // Tapping a check-in notification opens that check-in.
  useEffect(() => {
    if (!ready || !useApp.getState().settings.onboarded) return;
    const last = Notifications.getLastNotificationResponse();
    if (last) {
      openFromNotification(last.notification.request.content.data);
      Notifications.clearLastNotificationResponse();
    }
    const sub = Notifications.addNotificationResponseReceivedListener((r) => openFromNotification(r.notification.request.content.data));
    return () => sub.remove();
  }, [ready]);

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
          <Stack.Screen name="settings/health" options={{ title: 'Health tracking' }} />
          <Stack.Screen name="checkin/[kind]" options={{ title: 'Check-in', presentation: 'modal' }} />
          <Stack.Screen name="log/[kind]" options={{ title: 'Log', presentation: 'modal' }} />
          <Stack.Screen name="day/[date]" options={{ title: 'Day' }} />
        </Stack>
      </ThemeProvider>
    </SafeAreaProvider>
  );
}

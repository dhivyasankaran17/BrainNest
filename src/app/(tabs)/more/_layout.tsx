import { Stack } from 'expo-router';
import React from 'react';
import { usePalette } from '../../../theme';

export default function MoreLayout() {
  const p = usePalette();
  return (
    <Stack
      screenOptions={{
        headerTintColor: p.accent,
        headerTitleStyle: { color: p.text },
        headerShadowVisible: false,
        headerTransparent: false,
        headerStyle: { backgroundColor: p.bg },
        contentStyle: { backgroundColor: p.bg },
      }}
    >
      <Stack.Screen name="index" options={{ headerShown: false }} />
      <Stack.Screen name="ideas" options={{ title: 'Ideas' }} />
      <Stack.Screen name="lists" options={{ title: 'Lists' }} />
      <Stack.Screen name="settings" options={{ title: 'Settings' }} />
    </Stack>
  );
}

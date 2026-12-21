import { Redirect } from 'expo-router';
import Tabs from 'expo-router/js-tabs';
import React from 'react';
import { Text, type ColorValue } from 'react-native';
import { useApp } from '../../store/appStore';
import { usePalette } from '../../theme';

// Text glyphs instead of an icon font keep the app free of extra dependencies.
function Glyph({ g, color }: { g: string; color: ColorValue }) {
  return <Text style={{ color, fontSize: 20, lineHeight: 24 }}>{g}</Text>;
}

export default function TabsLayout() {
  const p = usePalette();
  const onboarded = useApp((s) => s.settings.onboarded);
  if (!onboarded) return <Redirect href="/onboarding" />;

  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: p.accent,
        tabBarInactiveTintColor: p.muted,
        tabBarStyle: { backgroundColor: p.card, borderTopColor: p.border },
      }}
    >
      <Tabs.Screen name="index" options={{ title: 'Today', tabBarIcon: ({ color }) => <Glyph g="☀︎" color={color} /> }} />
      <Tabs.Screen name="diary" options={{ title: 'Diary', tabBarIcon: ({ color }) => <Glyph g="✎" color={color} /> }} />
      <Tabs.Screen name="tasks" options={{ title: 'Tasks', tabBarIcon: ({ color }) => <Glyph g="✓" color={color} /> }} />
      <Tabs.Screen name="ideas" options={{ title: 'Ideas', tabBarIcon: ({ color }) => <Glyph g="✦" color={color} /> }} />
      <Tabs.Screen name="lists" options={{ title: 'Lists', tabBarIcon: ({ color }) => <Glyph g="☰" color={color} /> }} />
      <Tabs.Screen name="settings" options={{ title: 'Settings', tabBarIcon: ({ color }) => <Glyph g="⚙︎" color={color} /> }} />
    </Tabs>
  );
}

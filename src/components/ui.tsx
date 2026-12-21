import { useFocusEffect } from 'expo-router';
import React, { useCallback, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
  type StyleProp,
  type TextInputProps,
  type TextStyle,
  type ViewStyle,
} from 'react-native';
import { SafeAreaView, type Edge } from 'react-native-safe-area-context';
import { useApp } from '../store/appStore';
import { radius, space, type, usePalette } from '../theme';

export function Screen({
  children,
  scroll = true,
  edges = ['top'],
  contentStyle,
}: {
  children: React.ReactNode;
  scroll?: boolean;
  edges?: Edge[];
  contentStyle?: StyleProp<ViewStyle>;
}) {
  const p = usePalette();
  const inner = [{ padding: space.lg, paddingBottom: space.xxl * 2, gap: space.lg }, contentStyle];
  return (
    <SafeAreaView edges={edges} style={{ flex: 1, backgroundColor: p.bg }}>
      {scroll ? (
        <ScrollView
          contentContainerStyle={inner}
          keyboardShouldPersistTaps="handled"
          // Screens with a navigation header: let iOS keep content clear of it.
          contentInsetAdjustmentBehavior={edges.includes('top') ? 'never' : 'automatic'}
        >
          {children}
        </ScrollView>
      ) : (
        <View style={[{ flex: 1 }, inner]}>{children}</View>
      )}
    </SafeAreaView>
  );
}

export function Title({ children, subtitle }: { children: React.ReactNode; subtitle?: string }) {
  const p = usePalette();
  return (
    <View style={{ gap: 2, marginTop: space.sm }}>
      <Text style={[type.title, { color: p.text }]}>{children}</Text>
      {subtitle ? <Text style={[type.body, { color: p.muted }]}>{subtitle}</Text> : null}
    </View>
  );
}

export function SectionTitle({ children, right }: { children: React.ReactNode; right?: React.ReactNode }) {
  const p = usePalette();
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
      <Text style={[type.heading, { color: p.text }]}>{children}</Text>
      {right}
    </View>
  );
}

export function Body({ children, muted, style, numberOfLines }: {
  children: React.ReactNode;
  muted?: boolean;
  style?: StyleProp<TextStyle>;
  numberOfLines?: number;
}) {
  const p = usePalette();
  return (
    <Text numberOfLines={numberOfLines} style={[type.body, { color: muted ? p.muted : p.text }, style]}>
      {children}
    </Text>
  );
}

export function Small({ children, muted = true, style }: { children: React.ReactNode; muted?: boolean; style?: StyleProp<TextStyle> }) {
  const p = usePalette();
  return <Text style={[type.small, { color: muted ? p.muted : p.text }, style]}>{children}</Text>;
}

export function Card({ children, style, onPress }: { children: React.ReactNode; style?: StyleProp<ViewStyle>; onPress?: () => void }) {
  const p = usePalette();
  const base = [
    { backgroundColor: p.card, borderRadius: radius.md, padding: space.lg, gap: space.sm, borderWidth: StyleSheet.hairlineWidth, borderColor: p.border },
    style,
  ];
  if (!onPress) return <View style={base}>{children}</View>;
  return (
    <Pressable onPress={onPress} style={({ pressed }) => [base, pressed && { opacity: 0.7 }]}>
      {children}
    </Pressable>
  );
}

type ButtonKind = 'primary' | 'secondary' | 'ghost' | 'danger';
export function Button({
  title,
  onPress,
  kind = 'primary',
  disabled,
  busy,
  small,
  style,
  accessibilityLabel,
}: {
  title: string;
  onPress: () => void;
  kind?: ButtonKind;
  disabled?: boolean;
  busy?: boolean;
  small?: boolean;
  style?: StyleProp<ViewStyle>;
  accessibilityLabel?: string;
}) {
  const p = usePalette();
  const bg = kind === 'primary' ? p.accent : kind === 'secondary' ? p.accentSoft : 'transparent';
  const fg = kind === 'primary' ? p.onAccent : kind === 'danger' ? p.danger : p.accent;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? title}
      disabled={disabled || busy}
      onPress={onPress}
      style={({ pressed }) => [
        {
          backgroundColor: bg,
          borderRadius: radius.pill,
          paddingVertical: small ? 6 : 12,
          paddingHorizontal: small ? 12 : 20,
          alignItems: 'center',
          justifyContent: 'center',
          opacity: disabled ? 0.4 : pressed ? 0.75 : 1,
          borderWidth: kind === 'danger' ? 1 : 0,
          borderColor: p.danger,
        },
        style,
      ]}
    >
      {busy ? (
        <ActivityIndicator color={fg} />
      ) : (
        <Text style={{ color: fg, fontSize: small ? 14 : 16, fontWeight: '600' }}>{title}</Text>
      )}
    </Pressable>
  );
}

export function Field({ label, style, ...props }: TextInputProps & { label?: string }) {
  const p = usePalette();
  return (
    <View style={{ gap: space.xs }}>
      {label ? <Small>{label}</Small> : null}
      <TextInput
        placeholderTextColor={p.muted}
        {...props}
        style={[
          type.body,
          {
            color: p.text,
            backgroundColor: p.card,
            borderRadius: radius.sm,
            borderWidth: StyleSheet.hairlineWidth,
            borderColor: p.border,
            paddingHorizontal: space.md,
            paddingVertical: space.sm + 2,
          },
          props.multiline && { minHeight: 110, textAlignVertical: 'top' },
          style,
        ]}
      />
    </View>
  );
}

export function SearchField({ value, onChangeText, placeholder }: { value: string; onChangeText: (s: string) => void; placeholder: string }) {
  return (
    <Field
      value={value}
      onChangeText={onChangeText}
      placeholder={placeholder}
      clearButtonMode="while-editing"
      autoCorrect={false}
      returnKeyType="search"
    />
  );
}

export function Chip({ label, selected, onPress }: { label: string; selected?: boolean; onPress?: () => void }) {
  const p = usePalette();
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityState={{ selected }}
      style={{
        paddingVertical: 6,
        paddingHorizontal: 12,
        borderRadius: radius.pill,
        backgroundColor: selected ? p.accent : p.accentSoft,
      }}
    >
      <Text style={{ color: selected ? p.onAccent : p.accent, fontSize: 14, fontWeight: '500' }}>{label}</Text>
    </Pressable>
  );
}

export function Row({ children, style }: { children: React.ReactNode; style?: StyleProp<ViewStyle> }) {
  return <View style={[{ flexDirection: 'row', alignItems: 'center', gap: space.sm, flexWrap: 'wrap' }, style]}>{children}</View>;
}

export function Divider() {
  const p = usePalette();
  return <View style={{ height: StyleSheet.hairlineWidth, backgroundColor: p.border }} />;
}

/** A round tick box used for tasks and checklist items. */
export function Tick({ done, onPress, label }: { done: boolean; onPress: () => void; label: string }) {
  const p = usePalette();
  return (
    <Pressable
      onPress={onPress}
      hitSlop={10}
      accessibilityRole="checkbox"
      accessibilityState={{ checked: done }}
      accessibilityLabel={label}
      style={{
        width: 24,
        height: 24,
        borderRadius: 12,
        borderWidth: 2,
        borderColor: done ? p.accent : p.muted,
        backgroundColor: done ? p.accent : 'transparent',
        alignItems: 'center',
        justifyContent: 'center',
      }}
    >
      {done ? <Text style={{ color: p.onAccent, fontSize: 13, fontWeight: '700' }}>✓</Text> : null}
    </Pressable>
  );
}

/**
 * Loads data when the screen gains focus and whenever anything was written
 * (the store's version counter), so lists are never stale.
 */
export function useLoader<T>(load: () => Promise<T>, initial: T, deps: unknown[] = []) {
  const version = useApp((s) => s.version);
  const [data, setData] = useState<T>(initial);
  const [error, setError] = useState<string | null>(null);
  const loadRef = useRef(load);
  loadRef.current = load;
  const reload = useCallback(() => {
    let live = true;
    loadRef
      .current()
      .then((d) => live && (setData(d), setError(null)))
      .catch((e: unknown) => live && setError((e as Error)?.message ?? String(e)));
    return () => {
      live = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [version, ...deps]);
  useFocusEffect(reload);
  return { data, error, reload };
}

export function ErrorNote({ error }: { error: string | null }) {
  const p = usePalette();
  if (!error) return null;
  return <Text style={[type.small, { color: p.danger }]}>Something went wrong: {error}</Text>;
}

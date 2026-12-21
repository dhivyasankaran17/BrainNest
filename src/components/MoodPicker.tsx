import React from 'react';
import { Pressable, Text, View } from 'react-native';
import { radius, usePalette } from '../theme';

const FACES = ['😣', '😢', '😟', '🙁', '😐', '🙂', '😊', '😄', '😁', '🤩'];

export const moodFace = (mood: number | null | undefined) =>
  mood == null ? '·' : FACES[Math.min(10, Math.max(1, mood)) - 1]!;

const WORDS = ['Very low', 'Very low', 'Low', 'Low', 'Okay', 'Okay', 'Good', 'Good', 'Great', 'Wonderful'];
export const moodWord = (mood: number | null | undefined) =>
  mood == null ? 'No mood set' : WORDS[Math.min(10, Math.max(1, mood)) - 1]!;

/** Soft colour from muted blue (low) to warm gold (high). */
export function moodColor(mood: number | null | undefined): string {
  if (mood == null) return 'transparent';
  const stops = ['#7C93B5', '#93A6BE', '#B3B7B8', '#D9C28E', '#E8B04E'];
  return stops[Math.min(4, Math.floor((mood - 1) / 2))]!;
}

export function MoodPicker({ value, onChange }: { value: number | null; onChange: (m: number | null) => void }) {
  const p = usePalette();
  return (
    <View style={{ gap: 6 }}>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
        {FACES.map((face, i) => {
          const m = i + 1;
          const selected = value === m;
          return (
            <Pressable
              key={m}
              onPress={() => onChange(selected ? null : m)}
              accessibilityRole="button"
              accessibilityLabel={`Mood ${m} of 10`}
              accessibilityState={{ selected }}
              hitSlop={4}
              style={{
                width: 31,
                height: 38,
                borderRadius: radius.sm,
                alignItems: 'center',
                justifyContent: 'center',
                backgroundColor: selected ? p.accentSoft : 'transparent',
                borderWidth: selected ? 1.5 : 0,
                borderColor: p.accent,
              }}
            >
              <Text style={{ fontSize: selected ? 22 : 18, opacity: value == null || selected ? 1 : 0.45 }}>{face}</Text>
              <Text style={{ fontSize: 9, color: p.muted }}>{m}</Text>
            </Pressable>
          );
        })}
      </View>
      <Text style={{ color: p.muted, fontSize: 13, textAlign: 'center' }}>
        {value == null ? 'Tap a face to set your mood' : `${value}/10 · ${moodWord(value)}`}
      </Text>
    </View>
  );
}

import { useColorScheme } from 'react-native';

// One accent colour (a warm clay), paper-like backgrounds, quiet greys.
export type Palette = {
  bg: string;
  card: string;
  text: string;
  muted: string;
  border: string;
  accent: string;
  accentSoft: string;
  onAccent: string;
  danger: string;
};

const light: Palette = {
  bg: '#F6F1EA',
  card: '#FFFDF9',
  text: '#2E2A26',
  muted: '#8A8178',
  border: '#E6DED3',
  accent: '#B8664A',
  accentSoft: '#F1DDD3',
  onAccent: '#FFFFFF',
  danger: '#B5483D',
};

const dark: Palette = {
  bg: '#191715',
  card: '#24211E',
  text: '#EDE7DF',
  muted: '#9B9187',
  border: '#36312C',
  accent: '#D98A6C',
  accentSoft: '#3D2C24',
  onAccent: '#1B1310',
  danger: '#E0786B',
};

export function usePalette(): Palette {
  return useColorScheme() === 'dark' ? dark : light;
}

export const space = { xs: 4, sm: 8, md: 12, lg: 16, xl: 24, xxl: 32 };
export const radius = { sm: 8, md: 14, lg: 22, pill: 999 };
export const type = {
  title: { fontSize: 28, fontWeight: '700' as const, letterSpacing: -0.3 },
  heading: { fontSize: 18, fontWeight: '600' as const },
  body: { fontSize: 16, lineHeight: 23 },
  small: { fontSize: 13, lineHeight: 18 },
};

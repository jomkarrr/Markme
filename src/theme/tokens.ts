export type ThemeMode = 'system' | 'light' | 'dark';
export type ResolvedTheme = 'light' | 'dark';
export type ColorChoice = 'graphite' | 'indigo' | 'ocean' | 'violet';

export interface ThemeColors {
  background: string;
  card: string;
  surfaceLow: string;
  surfaceContainer: string;
  surfaceHigh: string;
  textPrimary: string;
  textSecondary: string;
  border: string;
  outline: string;
  primary: string;
  onPrimary: string;
  primaryContainer: string;
  onPrimaryContainer: string;
  accent: string;
  accentSubtle: string;
  onAccentSubtle: string;
  success: string;
  successSubtle: string;
  onSuccessSubtle: string;
  warning: string;
  warningSubtle: string;
  onWarningSubtle: string;
  danger: string;
  dangerSubtle: string;
  onDangerSubtle: string;
  lab: string;
  labSubtle: string;
  onLabSubtle: string;
}

const lightBase: ThemeColors = {
  background: '#FBF9F9',
  card: '#FFFFFF',
  surfaceLow: '#F5F3F3',
  surfaceContainer: '#EFEDED',
  surfaceHigh: '#E9E8E7',
  textPrimary: '#1B1C1C',
  textSecondary: '#464747',
  border: '#C7C6C6',
  outline: '#777777',
  primary: '#3F3F46',
  onPrimary: '#FFFFFF',
  primaryContainer: '#3B3B42',
  onPrimaryContainer: '#FFFFFF',
  accent: '#4F46E5',
  accentSubtle: '#F2EFFF',
  onAccentSubtle: '#1D00A5',
  success: '#006C4B',
  successSubtle: '#BEFFDC',
  onSuccessSubtle: '#003825',
  warning: '#A14002',
  warningSubtle: '#FFEDE6',
  onWarningSubtle: '#571F00',
  danger: '#BD0047',
  dangerSubtle: '#FFECED',
  onDangerSubtle: '#670023',
  lab: '#00696E',
  labSubtle: '#BFFCFF',
  onLabSubtle: '#003739',
};

const darkBase: ThemeColors = {
  background: '#121414',
  card: '#1B1C1C',
  surfaceLow: '#171818',
  surfaceContainer: '#1F2020',
  surfaceHigh: '#292A2A',
  textPrimary: '#E3E2E2',
  textSecondary: '#C7C6C6',
  border: '#464747',
  outline: '#8E918F',
  primary: '#E3E2E2',
  onPrimary: '#1B1C1C',
  primaryContainer: '#2B2C30',
  onPrimaryContainer: '#F4F4F5',
  accent: '#C3C0FF',
  accentSubtle: '#3A394D',
  onAccentSubtle: '#E2DFFF',
  success: '#5FDDA8',
  successSubtle: '#2A4035',
  onSuccessSubtle: '#7DF9C2',
  warning: '#FFB694',
  warningSubtle: '#503529',
  onWarningSubtle: '#FFDBCC',
  danger: '#FFB2BC',
  dangerSubtle: '#4F3438',
  onDangerSubtle: '#FFD9DD',
  lab: '#69D7DD',
  labSubtle: '#273F41',
  onLabSubtle: '#87F3F9',
};

const paletteAccents: Record<
  ColorChoice,
  Record<ResolvedTheme, Pick<ThemeColors, 'accent' | 'accentSubtle' | 'onAccentSubtle'>>
> = {
  graphite: {
    light: { accent: '#4F46E5', accentSubtle: '#F2EFFF', onAccentSubtle: '#1D00A5' },
    dark: { accent: '#C3C0FF', accentSubtle: '#3A394D', onAccentSubtle: '#E2DFFF' },
  },
  indigo: {
    light: { accent: '#3730A3', accentSubtle: '#E0E7FF', onAccentSubtle: '#1E1B4B' },
    dark: { accent: '#A5B4FC', accentSubtle: '#312E81', onAccentSubtle: '#E0E7FF' },
  },
  ocean: {
    light: { accent: '#0369A1', accentSubtle: '#E0F2FE', onAccentSubtle: '#082F49' },
    dark: { accent: '#7DD3FC', accentSubtle: '#0C4A6E', onAccentSubtle: '#E0F2FE' },
  },
  violet: {
    light: { accent: '#7C3AED', accentSubtle: '#EDE9FE', onAccentSubtle: '#2E1065' },
    dark: { accent: '#C4B5FD', accentSubtle: '#4C1D95', onAccentSubtle: '#EDE9FE' },
  },
};

export function getThemeColors(
  resolvedTheme: ResolvedTheme,
  colorChoice: ColorChoice,
  pureBlack: boolean,
): ThemeColors {
  const base = resolvedTheme === 'dark' ? darkBase : lightBase;

  return {
    ...base,
    ...paletteAccents[colorChoice][resolvedTheme],
    ...(resolvedTheme === 'dark' && pureBlack
      ? {
          background: '#000000',
          card: '#0A0A0A',
          surfaceLow: '#050505',
          surfaceContainer: '#111111',
          surfaceHigh: '#1A1A1A',
        }
      : {}),
  };
}
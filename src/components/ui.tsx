import { SymbolView } from 'expo-symbols';
import type { ComponentProps, ReactNode } from 'react';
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
import { SafeAreaView } from 'react-native-safe-area-context';

import type { ThemeColors } from '@/theme/tokens';
import { useTheme } from '@/theme/use-theme';

/**
 * MarkMe design system — vitap-mate visual language adapted for MarkMe.
 * Neutral grey Material 3 Expressive surfaces, Graphite primary, indigo
 * selected/live accent, semantic tones, large soft radii, tonal containers
 * instead of harsh borders, pill controls and icon-led rows.
 */

export const radii = {
  chip: 10,
  tile: 14,
  inset: 18,
  panel: 22,
  card: 26,
  pill: 999,
} as const;

export const spacing = {
  xs: 4,
  sm: 8,
  md: 12,
  lg: 16,
  xl: 24,
  xxl: 32,
} as const;

export type Tone = 'accent' | 'success' | 'warning' | 'danger' | 'lab' | 'neutral';

export function toneColors(colors: ThemeColors, tone: Tone) {
  switch (tone) {
    case 'success':
      return { base: colors.success, subtle: colors.successSubtle, onSubtle: colors.onSuccessSubtle };
    case 'warning':
      return { base: colors.warning, subtle: colors.warningSubtle, onSubtle: colors.onWarningSubtle };
    case 'danger':
      return { base: colors.danger, subtle: colors.dangerSubtle, onSubtle: colors.onDangerSubtle };
    case 'lab':
      return { base: colors.lab, subtle: colors.labSubtle, onSubtle: colors.onLabSubtle };
    case 'neutral':
      return { base: colors.textSecondary, subtle: colors.surfaceContainer, onSubtle: colors.textPrimary };
    case 'accent':
    default:
      return { base: colors.accent, subtle: colors.accentSubtle, onSubtle: colors.onAccentSubtle };
  }
}

const iconMap = {
  home: { ios: 'house.fill', android: 'home', web: 'home' },
  attendance: { ios: 'checkmark.circle.fill', android: 'fact_check', web: 'fact_check' },
  timetable: { ios: 'tablecells.fill', android: 'calendar_view_week', web: 'calendar_view_week' },
  calendar: { ios: 'calendar', android: 'calendar_month', web: 'calendar_month' },
  settings: { ios: 'gearshape.fill', android: 'settings', web: 'settings' },
  dark: { ios: 'moon.fill', android: 'dark_mode', web: 'dark_mode' },
  light: { ios: 'sun.max.fill', android: 'light_mode', web: 'light_mode' },
  spreadsheet: { ios: 'tablecells', android: 'table_chart', web: 'table_chart' },
  pdf: { ios: 'doc.richtext.fill', android: 'picture_as_pdf', web: 'picture_as_pdf' },
  manual: { ios: 'square.and.pencil', android: 'edit_note', web: 'edit_note' },
  demo: { ios: 'play.circle.fill', android: 'play_circle', web: 'play_circle' },
  chevron: { ios: 'chevron.right', android: 'chevron_right', web: 'chevron_right' },
  back: { ios: 'chevron.left', android: 'arrow_back', web: 'arrow_back' },
  check: { ios: 'checkmark', android: 'check', web: 'check' },
  close: { ios: 'xmark', android: 'close', web: 'close' },
  add: { ios: 'plus', android: 'add', web: 'add' },
  remove: { ios: 'minus', android: 'remove', web: 'remove' },
  clock: { ios: 'clock.fill', android: 'schedule', web: 'schedule' },
  room: { ios: 'door.left.hand.open', android: 'meeting_room', web: 'meeting_room' },
  lab: { ios: 'flask.fill', android: 'science', web: 'science' },
  book: { ios: 'book.fill', android: 'menu_book', web: 'menu_book' },
  bell: { ios: 'bell.fill', android: 'notifications', web: 'notifications' },
  backup: { ios: 'externaldrive.fill.badge.timemachine', android: 'backup', web: 'backup' },
  download: { ios: 'arrow.down.circle.fill', android: 'download', web: 'download' },
  upload: { ios: 'arrow.up.circle.fill', android: 'upload', web: 'upload' },
  trash: { ios: 'trash.fill', android: 'delete', web: 'delete' },
  palette: { ios: 'paintpalette.fill', android: 'palette', web: 'palette' },
  target: { ios: 'target', android: 'target', web: 'target' },
  timer: { ios: 'timer', android: 'timer', web: 'timer' },
  event: { ios: 'calendar.badge.clock', android: 'event', web: 'event' },
  school: { ios: 'graduationcap.fill', android: 'school', web: 'school' },
  warning: { ios: 'exclamationmark.triangle.fill', android: 'warning', web: 'warning' },
  info: { ios: 'info.circle.fill', android: 'info', web: 'info' },
  success: { ios: 'checkmark.circle.fill', android: 'check_circle', web: 'check_circle' },
  absent: { ios: 'xmark.circle.fill', android: 'cancel', web: 'cancel' },
  pending: { ios: 'hourglass', android: 'pending', web: 'pending' },
  insights: { ios: 'chart.line.uptrend.xyaxis', android: 'insights', web: 'insights' },
  calculator: { ios: 'function', android: 'calculate', web: 'calculate' },
  file: { ios: 'doc.fill', android: 'description', web: 'description' },
  today: { ios: 'calendar.circle.fill', android: 'today', web: 'today' },
  tune: { ios: 'slider.horizontal.3', android: 'tune', web: 'tune' },
  lock: { ios: 'lock.fill', android: 'lock', web: 'lock' },
  verified: { ios: 'checkmark.seal.fill', android: 'verified', web: 'verified' },
  bolt: { ios: 'bolt.fill', android: 'bolt', web: 'bolt' },
  group: { ios: 'person.2.fill', android: 'group', web: 'group' },
  place: { ios: 'mappin.circle.fill', android: 'place', web: 'place' },
  more: { ios: 'ellipsis', android: 'more_horiz', web: 'more_horiz' },
} as const;

export type IconName = keyof typeof iconMap;

export function AppIcon({
  name,
  size = 22,
  color,
}: {
  name: IconName;
  size?: number;
  color?: string;
}) {
  const { colors } = useTheme();
  return (
    <SymbolView
      name={iconMap[name] as ComponentProps<typeof SymbolView>['name']}
      size={size}
      tintColor={color ?? colors.textPrimary}
      weight="semibold"
    />
  );
}

export function Screen({
  children,
  scroll = true,
  keyboard = false,
}: {
  children: ReactNode;
  scroll?: boolean;
  keyboard?: boolean;
}) {
  const { colors } = useTheme();
  if (!scroll) {
    return (
      <SafeAreaView edges={['top', 'left', 'right']} style={[styles.screen, { backgroundColor: colors.background }]}>
        <View style={styles.screenContent}>{children}</View>
      </SafeAreaView>
    );
  }
  return (
    <SafeAreaView edges={['top', 'left', 'right']} style={[styles.screen, { backgroundColor: colors.background }]}>
      <ScrollView
        contentContainerStyle={styles.screenContent}
        keyboardShouldPersistTaps={keyboard ? 'handled' : undefined}
        showsVerticalScrollIndicator={false}>
        {children}
      </ScrollView>
    </SafeAreaView>
  );
}

export function ScreenHeader({
  title,
  subtitle,
  eyebrow,
  onBack,
  action,
}: {
  title: string;
  subtitle?: string;
  eyebrow?: string;
  onBack?: () => void;
  action?: ReactNode;
}) {
  const { colors } = useTheme();
  return (
    <View style={styles.header}>
      {onBack ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Back"
          onPress={onBack}
          style={({ pressed }) => [
            styles.iconButton,
            { backgroundColor: colors.surfaceContainer, opacity: pressed ? 0.72 : 1 },
          ]}>
          <AppIcon name="back" size={20} />
        </Pressable>
      ) : null}
      <View style={styles.headerText}>
        {eyebrow ? (
          <Text style={[styles.eyebrow, { color: colors.accent }]}>{eyebrow.toUpperCase()}</Text>
        ) : null}
        <Text style={[styles.title, { color: colors.textPrimary }]}>{title}</Text>
        {subtitle ? (
          <Text style={[styles.subtitle, { color: colors.textSecondary }]}>{subtitle}</Text>
        ) : null}
      </View>
      {action}
    </View>
  );
}

export function Card({
  children,
  style,
  tone,
  padded = true,
}: {
  children: ReactNode;
  style?: StyleProp<ViewStyle>;
  tone?: Tone;
  padded?: boolean;
}) {
  const { colors, isDark } = useTheme();
  const backgroundColor = tone ? toneColors(colors, tone).subtle : colors.card;
  return (
    <View
      style={[
        styles.card,
        padded && styles.cardPadded,
        {
          backgroundColor,
          borderColor: isDark ? colors.border : 'transparent',
          shadowColor: colors.textPrimary,
          shadowOpacity: isDark ? 0 : 0.055,
        },
        style,
      ]}>
      {children}
    </View>
  );
}

export function SectionTitle({
  title,
  subtitle,
  action,
}: {
  title: string;
  subtitle?: string;
  action?: ReactNode;
}) {
  const { colors } = useTheme();
  return (
    <View style={styles.sectionHeader}>
      <View style={styles.headerText}>
        <Text style={[styles.sectionTitle, { color: colors.textPrimary }]}>{title}</Text>
        {subtitle ? (
          <Text style={[styles.caption, { color: colors.textSecondary }]}>{subtitle}</Text>
        ) : null}
      </View>
      {action}
    </View>
  );
}

export function PillButton({
  label,
  onPress,
  icon,
  variant = 'primary',
  disabled,
  loading,
  style,
}: {
  label: string;
  onPress?: () => void;
  icon?: IconName;
  variant?: 'primary' | 'accent' | 'tonal' | 'danger' | 'ghost';
  disabled?: boolean;
  loading?: boolean;
  style?: StyleProp<ViewStyle>;
}) {
  const { colors } = useTheme();
  const palette =
    variant === 'accent'
      ? { bg: colors.accent, fg: '#FFFFFF' }
      : variant === 'tonal'
        ? { bg: colors.surfaceContainer, fg: colors.textPrimary }
        : variant === 'danger'
          ? { bg: colors.dangerSubtle, fg: colors.onDangerSubtle }
          : variant === 'ghost'
            ? { bg: 'transparent', fg: colors.accent }
            : { bg: colors.primary, fg: colors.onPrimary };
  return (
    <Pressable
      accessibilityRole="button"
      disabled={disabled || loading}
      onPress={onPress}
      style={({ pressed }) => [
        styles.pillButton,
        {
          backgroundColor: palette.bg,
          opacity: disabled ? 0.48 : pressed ? 0.78 : 1,
          transform: [{ scale: pressed ? 0.985 : 1 }],
        },
        style,
      ]}>
      {loading ? (
        <ActivityIndicator color={palette.fg} />
      ) : (
        <>
          {icon ? <AppIcon name={icon} size={19} color={palette.fg} /> : null}
          <Text style={[styles.pillLabel, { color: palette.fg }]}>{label}</Text>
        </>
      )}
    </Pressable>
  );
}

export function Chip({
  label,
  selected,
  onPress,
  tone = 'accent',
  icon,
  disabled,
}: {
  label: string;
  selected?: boolean;
  onPress?: () => void;
  tone?: Tone;
  icon?: IconName;
  disabled?: boolean;
}) {
  const { colors } = useTheme();
  const toneValue = toneColors(colors, tone);
  const content = (
    <>
      {icon ? (
        <AppIcon name={icon} size={15} color={selected ? toneValue.onSubtle : colors.textSecondary} />
      ) : null}
      <Text
        style={[
          styles.chipLabel,
          { color: selected ? toneValue.onSubtle : colors.textPrimary },
        ]}>
        {label}
      </Text>
    </>
  );
  const chipStyle = [
    styles.chip,
    {
      backgroundColor: selected ? toneValue.subtle : colors.surfaceContainer,
      borderColor: selected ? toneValue.base : 'transparent',
      opacity: disabled ? 0.5 : 1,
    },
  ];
  if (!onPress) return <View style={chipStyle}>{content}</View>;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ selected: !!selected, disabled: !!disabled }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [...chipStyle, { opacity: disabled ? 0.5 : pressed ? 0.75 : 1 }]}>
      {content}
    </Pressable>
  );
}

export function IconBadge({
  icon,
  tone = 'accent',
  size = 46,
}: {
  icon: IconName;
  tone?: Tone;
  size?: number;
}) {
  const { colors } = useTheme();
  const toneValue = toneColors(colors, tone);
  return (
    <View
      style={[
        styles.iconBadge,
        {
          width: size,
          height: size,
          borderRadius: Math.max(14, size * 0.36),
          backgroundColor: toneValue.subtle,
        },
      ]}>
      <AppIcon name={icon} size={Math.round(size * 0.48)} color={toneValue.base} />
    </View>
  );
}

export function ListRow({
  icon,
  tone = 'accent',
  title,
  subtitle,
  trailing,
  onPress,
  disabled,
}: {
  icon?: IconName;
  tone?: Tone;
  title: string;
  subtitle?: string;
  trailing?: ReactNode;
  onPress?: () => void;
  disabled?: boolean;
}) {
  const { colors, isDark } = useTheme();
  const content = (
    <>
      {icon ? <IconBadge icon={icon} tone={tone} /> : null}
      <View style={styles.rowText}>
        <Text style={[styles.rowTitle, { color: colors.textPrimary }]}>{title}</Text>
        {subtitle ? (
          <Text style={[styles.caption, { color: colors.textSecondary }]}>{subtitle}</Text>
        ) : null}
      </View>
      {trailing ?? (onPress ? <AppIcon name="chevron" size={20} color={colors.textSecondary} /> : null)}
    </>
  );
  const rowStyle = [
    styles.listRow,
    {
      backgroundColor: colors.card,
      borderColor: isDark ? colors.border : 'transparent',
      shadowColor: colors.textPrimary,
      shadowOpacity: isDark ? 0 : 0.045,
    },
  ];
  if (!onPress) return <View style={rowStyle}>{content}</View>;
  return (
    <Pressable
      accessibilityRole="button"
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [
        ...rowStyle,
        { opacity: disabled ? 0.55 : pressed ? 0.8 : 1, transform: [{ scale: pressed ? 0.99 : 1 }] },
      ]}>
      {content}
    </Pressable>
  );
}

export function StatCard({
  value,
  label,
  icon,
  tone = 'accent',
  style,
}: {
  value: string;
  label: string;
  icon?: IconName;
  tone?: Tone;
  style?: StyleProp<ViewStyle>;
}) {
  const { colors } = useTheme();
  return (
    <Card style={[styles.statCard, style]}>
      {icon ? <IconBadge icon={icon} tone={tone} size={38} /> : null}
      <Text style={[styles.statValue, { color: colors.textPrimary }]}>{value}</Text>
      <Text style={[styles.caption, { color: colors.textSecondary }]}>{label}</Text>
    </Card>
  );
}

export function ProgressBar({
  value,
  tone = 'accent',
  height = 8,
}: {
  value: number | null;
  tone?: Tone;
  height?: number;
}) {
  const { colors } = useTheme();
  const pct = value === null || !Number.isFinite(value) ? 0 : Math.max(0, Math.min(100, value));
  return (
    <View
      accessibilityRole="progressbar"
      accessibilityValue={{ min: 0, max: 100, now: Math.round(pct) }}
      style={[styles.progressTrack, { height, backgroundColor: colors.surfaceContainer }]}>
      <View
        style={[
          styles.progressFill,
          { width: `${pct}%`, backgroundColor: toneColors(colors, tone).base },
        ]}
      />
    </View>
  );
}

export function ProgressRing({
  value,
  label,
  tone = 'success',
  size = 104,
  dark = false,
}: {
  value: number | null;
  label: string;
  tone?: Tone;
  size?: number;
  dark?: boolean;
}) {
  const { colors } = useTheme();
  const toneValue = toneColors(colors, tone);
  const pct = value === null || !Number.isFinite(value) ? 0 : Math.max(0, Math.min(100, value));
  // A segmented ring approximation without an SVG dependency: the outer
  // tonal disc + inner surface disc reads as a ring, with the exact value
  // centred and a progress bar available in the surrounding card.
  return (
    <View
      style={[
        styles.ringOuter,
        {
          width: size,
          height: size,
          borderRadius: size / 2,
          borderColor: dark ? 'rgba(255,255,255,0.18)' : colors.surfaceContainer,
          borderTopColor: toneValue.base,
          borderRightColor: pct > 25 ? toneValue.base : dark ? 'rgba(255,255,255,0.18)' : colors.surfaceContainer,
          borderBottomColor: pct > 50 ? toneValue.base : dark ? 'rgba(255,255,255,0.18)' : colors.surfaceContainer,
          borderLeftColor: pct > 75 ? toneValue.base : dark ? 'rgba(255,255,255,0.18)' : colors.surfaceContainer,
        },
      ]}>
      <View style={styles.ringCenter}>
        <Text style={[styles.ringValue, { color: dark ? '#FFFFFF' : colors.textPrimary }]}>
          {value === null ? '—' : `${Math.round(value)}%`}
        </Text>
        <Text style={[styles.ringLabel, { color: dark ? 'rgba(255,255,255,0.72)' : colors.textSecondary }]}>
          {label}
        </Text>
      </View>
    </View>
  );
}

export function EmptyState({
  icon = 'info',
  title,
  message,
  actionLabel,
  onAction,
  tone = 'accent',
}: {
  icon?: IconName;
  title: string;
  message: string;
  actionLabel?: string;
  onAction?: () => void;
  tone?: Tone;
}) {
  const { colors } = useTheme();
  return (
    <Card style={styles.emptyState}>
      <IconBadge icon={icon} tone={tone} size={58} />
      <Text style={[styles.emptyTitle, { color: colors.textPrimary }]}>{title}</Text>
      <Text style={[styles.emptyMessage, { color: colors.textSecondary }]}>{message}</Text>
      {actionLabel && onAction ? (
        <PillButton label={actionLabel} onPress={onAction} style={styles.emptyAction} />
      ) : null}
    </Card>
  );
}

export function SegmentedControl<T extends string>({
  options,
  value,
  onChange,
}: {
  options: { value: T; label: string; icon?: IconName }[];
  value: T;
  onChange: (value: T) => void;
}) {
  const { colors, isDark } = useTheme();
  return (
    <View style={[styles.segmented, { backgroundColor: colors.surfaceContainer }]}>
      {options.map((option) => {
        const selected = option.value === value;
        return (
          <Pressable
            key={option.value}
            accessibilityRole="button"
            accessibilityState={{ selected }}
            onPress={() => onChange(option.value)}
            style={({ pressed }) => [
              styles.segment,
              {
                backgroundColor: selected ? colors.card : 'transparent',
                shadowColor: colors.textPrimary,
                shadowOpacity: selected && !isDark ? 0.08 : 0,
                opacity: pressed ? 0.78 : 1,
              },
            ]}>
            {option.icon ? (
              <AppIcon
                name={option.icon}
                size={17}
                color={selected ? colors.accent : colors.textSecondary}
              />
            ) : null}
            <Text
              style={[
                styles.segmentLabel,
                { color: selected ? colors.textPrimary : colors.textSecondary },
              ]}>
              {option.label}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

export function InputField({
  label,
  style,
  ...props
}: TextInputProps & { label?: string; style?: StyleProp<TextStyle> }) {
  const { colors } = useTheme();
  return (
    <View style={styles.fieldWrap}>
      {label ? (
        <Text style={[styles.fieldLabel, { color: colors.textSecondary }]}>{label}</Text>
      ) : null}
      <TextInput
        placeholderTextColor={colors.textSecondary}
        {...props}
        style={[
          styles.input,
          {
            backgroundColor: colors.surfaceLow,
            borderColor: colors.border,
            color: colors.textPrimary,
          },
          style,
        ]}
      />
    </View>
  );
}

export function Callout({
  icon = 'info',
  title,
  message,
  tone = 'accent',
  action,
}: {
  icon?: IconName;
  title: string;
  message?: string;
  tone?: Tone;
  action?: ReactNode;
}) {
  const { colors } = useTheme();
  const toneValue = toneColors(colors, tone);
  return (
    <View style={[styles.callout, { backgroundColor: toneValue.subtle }]}>
      <AppIcon name={icon} size={22} color={toneValue.base} />
      <View style={styles.rowText}>
        <Text style={[styles.rowTitle, { color: toneValue.onSubtle }]}>{title}</Text>
        {message ? (
          <Text style={[styles.body, { color: toneValue.onSubtle }]}>{message}</Text>
        ) : null}
      </View>
      {action}
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  screenContent: {
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.md,
    paddingBottom: 132,
    gap: spacing.lg,
    width: '100%',
    maxWidth: 760,
    alignSelf: 'center',
  },
  header: { flexDirection: 'row', alignItems: 'flex-start', gap: spacing.md },
  headerText: { flex: 1, gap: 3, minWidth: 0 },
  eyebrow: { fontSize: 11, fontWeight: '800', letterSpacing: 1.1 },
  title: { fontSize: 31, lineHeight: 36, fontWeight: '800', letterSpacing: -0.7 },
  subtitle: { fontSize: 14, lineHeight: 20 },
  caption: { fontSize: 12.5, lineHeight: 17 },
  body: { fontSize: 14, lineHeight: 20 },
  iconButton: {
    width: 44,
    height: 44,
    borderRadius: radii.pill,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 2,
  },
  card: {
    borderRadius: radii.card,
    borderWidth: 1,
    shadowOffset: { width: 0, height: 8 },
    shadowRadius: 22,
    elevation: 2,
  },
  cardPadded: { padding: 18, gap: spacing.md },
  sectionHeader: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    justifyContent: 'space-between',
    gap: spacing.md,
    marginTop: spacing.sm,
  },
  sectionTitle: { fontSize: 20, lineHeight: 25, fontWeight: '800', letterSpacing: -0.35 },
  pillButton: {
    minHeight: 50,
    borderRadius: radii.pill,
    paddingHorizontal: 20,
    paddingVertical: 13,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.sm,
  },
  pillLabel: { fontSize: 15, fontWeight: '800', textAlign: 'center' },
  chip: {
    minHeight: 38,
    borderRadius: radii.pill,
    borderWidth: 1,
    paddingHorizontal: 13,
    paddingVertical: 8,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  chipLabel: { fontSize: 13, fontWeight: '800' },
  iconBadge: { alignItems: 'center', justifyContent: 'center' },
  listRow: {
    minHeight: 76,
    borderRadius: radii.panel,
    borderWidth: 1,
    padding: 14,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    shadowOffset: { width: 0, height: 6 },
    shadowRadius: 18,
    elevation: 1,
  },
  rowText: { flex: 1, gap: 3, minWidth: 0 },
  rowTitle: { fontSize: 16, lineHeight: 21, fontWeight: '800' },
  statCard: { flex: 1, gap: 6 },
  statValue: { fontSize: 30, lineHeight: 34, fontWeight: '800', letterSpacing: -0.6 },
  progressTrack: { borderRadius: radii.pill, overflow: 'hidden' },
  progressFill: { height: '100%', borderRadius: radii.pill },
  ringOuter: {
    borderWidth: 10,
    alignItems: 'center',
    justifyContent: 'center',
    transform: [{ rotate: '-45deg' }],
  },
  ringCenter: { alignItems: 'center', transform: [{ rotate: '45deg' }] },
  ringValue: { fontSize: 27, lineHeight: 31, fontWeight: '800', letterSpacing: -0.6 },
  ringLabel: { fontSize: 11, fontWeight: '700' },
  emptyState: { alignItems: 'center', paddingVertical: 28, gap: spacing.sm },
  emptyTitle: { fontSize: 20, fontWeight: '800', textAlign: 'center' },
  emptyMessage: { fontSize: 14, lineHeight: 20, textAlign: 'center', maxWidth: 420 },
  emptyAction: { marginTop: spacing.sm, alignSelf: 'stretch' },
  segmented: {
    flexDirection: 'row',
    borderRadius: radii.pill,
    padding: 4,
    gap: 4,
  },
  segment: {
    flex: 1,
    minHeight: 44,
    borderRadius: radii.pill,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingHorizontal: 10,
    shadowOffset: { width: 0, height: 3 },
    shadowRadius: 8,
    elevation: 1,
  },
  segmentLabel: { fontSize: 14, fontWeight: '800' },
  fieldWrap: { gap: 6, flex: 1, minWidth: 0 },
  fieldLabel: { fontSize: 12, fontWeight: '800', letterSpacing: 0.2 },
  input: {
    minHeight: 50,
    borderWidth: 1,
    borderRadius: radii.inset,
    paddingHorizontal: 14,
    paddingVertical: 12,
    fontSize: 15,
  },
  callout: {
    borderRadius: radii.panel,
    padding: 16,
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: spacing.md,
  },
});

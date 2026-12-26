import { useRouter } from 'expo-router';
import { useState } from 'react';
import {
  Alert,
  Pressable,
  StyleSheet,
  Switch,
  Text,
  View,
} from 'react-native';

import { exportBackup, pickBackupFile } from '@/backup/backup-service';
import {
  summarizeBackup,
  type MarkMeBackup,
} from '@/backup/schema';
import {
  AppIcon,
  Callout,
  Card,
  Chip,
  IconBadge,
  PillButton,
  ProgressBar,
  ProgressRing,
  Screen,
  ScreenHeader,
  SectionTitle,
  SegmentedControl,
  radii,
  spacing,
  type IconName,
  type Tone,
} from '@/components/ui';
import { clearTimetableData, restoreBackupData } from '@/db/repository';
import {
  LECTURE_DURATION_OPTIONS,
  TARGET_PERCENT_OPTIONS,
} from '@/domain/app-defaults';
import {
  cancelAllReminders,
  ensureNotificationPermission,
  refreshReminders,
} from '@/reminders/scheduler';
import type { ReminderSettings } from '@/reminders/types';
import { useDefaultsStore } from '@/store/defaults-store';
import { useReminderStore } from '@/store/reminder-store';
import { useThemeStore } from '@/store/theme-store';
import type { ColorChoice, ThemeMode } from '@/theme/tokens';
import { useTheme } from '@/theme/use-theme';
import { formatTime } from '@/utils/date-time';

const themeModes: { value: ThemeMode; label: string; description: string; icon: IconName }[] = [
  { value: 'system', label: 'System', description: 'Follow phone appearance', icon: 'tune' },
  { value: 'light', label: 'Light', description: 'Always use light theme', icon: 'light' },
  { value: 'dark', label: 'Dark', description: 'Always use dark theme', icon: 'dark' },
];

const palettes: { value: ColorChoice; label: string; swatch: string }[] = [
  { value: 'graphite', label: 'Graphite', swatch: '#3F3F46' },
  { value: 'indigo', label: 'Indigo', swatch: '#3730A3' },
  { value: 'ocean', label: 'Ocean', swatch: '#0369A1' },
  { value: 'violet', label: 'Violet', swatch: '#7C3AED' },
];

const lectureMinuteOptions = [5, 10, 15, 30];
const eveningMinuteOptions = [18 * 60, 19 * 60, 20 * 60, 21 * 60];
const sundayMinuteOptions = [9 * 60, 10 * 60, 11 * 60, 18 * 60];

export default function SettingsScreen() {
  const router = useRouter();
  const { colors, isDark, resolvedTheme } = useTheme();
  const themeMode = useThemeStore((state) => state.themeMode);
  const colorChoice = useThemeStore((state) => state.colorChoice);
  const pureBlack = useThemeStore((state) => state.pureBlack);
  const setThemeMode = useThemeStore((state) => state.setThemeMode);
  const setColorChoice = useThemeStore((state) => state.setColorChoice);
  const setPureBlack = useThemeStore((state) => state.setPureBlack);
  const [deleting, setDeleting] = useState(false);
  const defaultTargetPercent = useDefaultsStore(
    (state) => state.defaultTargetPercent,
  );
  const defaultLectureDurationMinutes = useDefaultsStore(
    (state) => state.defaultLectureDurationMinutes,
  );
  const setDefaultTargetPercent = useDefaultsStore(
    (state) => state.setDefaultTargetPercent,
  );
  const setDefaultLectureDurationMinutes = useDefaultsStore(
    (state) => state.setDefaultLectureDurationMinutes,
  );
  const reminders = useReminderStore();
  const [reminderBusy, setReminderBusy] = useState(false);
  const [backupBusy, setBackupBusy] = useState<'export' | 'import' | 'restore' | null>(
    null,
  );
  const [pendingBackup, setPendingBackup] = useState<MarkMeBackup | null>(null);

  async function applyReminderPatch(patch: Partial<ReminderSettings>) {
    const enabling =
      patch.lectureEnabled === true ||
      patch.eveningEnabled === true ||
      patch.sundayEnabled === true;
    try {
      setReminderBusy(true);
      if (enabling && !(await ensureNotificationPermission())) {
        Alert.alert(
          'Notification permission chahiye',
          'Reminders ke liye phone settings me MarkMe notifications allow karo, phir dobara try karo.',
        );
        return;
      }
      reminders.updateSettings(patch);
      const next = { ...reminders, ...patch };
      await refreshReminders({
        lectureEnabled: next.lectureEnabled,
        lectureMinutesBefore: next.lectureMinutesBefore,
        eveningEnabled: next.eveningEnabled,
        eveningMinute: next.eveningMinute,
        sundayEnabled: next.sundayEnabled,
        sundayMinute: next.sundayMinute,
      });
    } catch {
      Alert.alert('Reminder update nahi hua', 'Dobara try karo.');
    } finally {
      setReminderBusy(false);
    }
  }

  async function handleExportBackup() {
    try {
      setBackupBusy('export');
      await exportBackup();
    } catch (error) {
      Alert.alert(
        'Backup export nahi hua',
        error instanceof Error ? error.message : 'Dobara try karo.',
      );
    } finally {
      setBackupBusy(null);
    }
  }

  async function handlePickBackup() {
    try {
      setBackupBusy('import');
      const backup = await pickBackupFile();
      if (backup) setPendingBackup(backup);
    } catch (error) {
      Alert.alert(
        'Backup import nahi hua',
        error instanceof Error ? error.message : 'File read karne me problem aayi.',
      );
    } finally {
      setBackupBusy(null);
    }
  }

  async function restorePendingBackup() {
    if (!pendingBackup) return;
    try {
      setBackupBusy('restore');
      await restoreBackupData(pendingBackup);
      setThemeMode(pendingBackup.theme.themeMode);
      setColorChoice(pendingBackup.theme.colorChoice);
      setPureBlack(pendingBackup.theme.pureBlack);
      reminders.replaceSettings(pendingBackup.reminders);
      const anyEnabled =
        pendingBackup.reminders.lectureEnabled ||
        pendingBackup.reminders.eveningEnabled ||
        pendingBackup.reminders.sundayEnabled;
      if (anyEnabled) {
        const granted = await ensureNotificationPermission();
        if (!granted) {
          reminders.disableAll();
          Alert.alert(
            'Backup restore ho gaya',
            'Lekin notification permission nahi mili, isliye reminders off kar diye gaye hain.',
          );
          setPendingBackup(null);
          return;
        }
      }
      await refreshReminders(pendingBackup.reminders);
      setPendingBackup(null);
      Alert.alert('Backup restore ho gaya', 'Timetable, attendance aur calendar wapas aa gaye.', [
          { text: 'OK', onPress: () => router.replace('/') },
        ],
      );
    } catch {
      Alert.alert('Restore nahi hua', 'Backup file check karke dobara try karo.');
    } finally {
      setBackupBusy(null);
    }
  }

  function confirmRestoreBackup() {
    if (!pendingBackup) return;
    const summary = summarizeBackup(pendingBackup);
    Alert.alert(
      'Backup restore karein?',
      `Current timetable, attendance, calendar, theme aur reminder settings replace ho jayenge. Backup me ${summary.subjects} subjects, ${summary.lectures} lectures, ${summary.attendanceRecords} attendance records aur ${summary.calendarEvents} calendar events hain.`,
      [
        { text: 'Cancel', style: 'cancel' },
        { text: 'Restore', style: 'destructive', onPress: restorePendingBackup },
      ],
    );
  }

  async function deleteData() {
    try {
      setDeleting(true);
      await clearTimetableData();
      reminders.disableAll();
      await cancelAllReminders();
      Alert.alert(
        'Data deleted',
        'Timetable aur attendance delete ho gaye aur reminders off/cancel kar diye gaye.',
        [
        { text: 'OK', onPress: () => router.replace('/') },
      ]);
    } catch {
      Alert.alert('Delete nahi hua', 'Dobara try karo.');
    } finally {
      setDeleting(false);
    }
  }

  function confirmDelete() {
    Alert.alert(
      'Delete timetable and attendance?',
      'Ye action undo nahi hoga. Reminders off/cancel ho jayenge. Theme settings aur calendar events delete nahi honge.',
      [
        { text: 'Cancel', style: 'cancel' },
        { text: 'Delete', style: 'destructive', onPress: deleteData },
      ],
    );
  }

  const pendingSummary = pendingBackup ? summarizeBackup(pendingBackup) : null;
  const onHero = colors.onPrimaryContainer;
  const onHeroMuted = 'rgba(255,255,255,0.72)';

  function divider() {
    return <View style={[styles.divider, { backgroundColor: colors.surfaceHigh }]} />;
  }

  function groupRowHeader(icon: IconName, tone: Tone, title: string, subtitle: string) {
    return (
      <View style={styles.rowHeader}>
        <IconBadge icon={icon} tone={tone} size={46} />
        <View style={styles.rowText}>
          <Text style={[styles.rowTitle, { color: colors.textPrimary }]}>{title}</Text>
          <Text style={[styles.caption, { color: colors.textSecondary }]}>{subtitle}</Text>
        </View>
      </View>
    );
  }

  function switchRow(
    icon: IconName,
    tone: Tone,
    title: string,
    subtitle: string,
    value: boolean,
    disabled: boolean,
    onValueChange: (value: boolean) => void,
  ) {
    return (
      <View style={[styles.switchRow, { opacity: disabled ? 0.55 : 1 }]}>
        <IconBadge icon={icon} tone={tone} size={46} />
        <View style={styles.rowText}>
          <Text style={[styles.rowTitle, { color: colors.textPrimary }]}>{title}</Text>
          <Text style={[styles.caption, { color: colors.textSecondary }]}>{subtitle}</Text>
        </View>
        <Switch
          value={value}
          disabled={disabled}
          onValueChange={onValueChange}
          trackColor={{ false: colors.surfaceHigh, true: colors.accent }}
          thumbColor={colors.card}
        />
      </View>
    );
  }

  function modePreview(mode: ThemeMode) {
    const darkSurface = pureBlack ? '#000000' : '#1B1C1C';
    const lightHalf = (
      <View style={[styles.previewHalf, { backgroundColor: '#FFFFFF' }]}>
        <View style={[styles.previewBar, { backgroundColor: '#3F3F46', width: '72%' }]} />
        <View style={[styles.previewBar, { backgroundColor: '#E9E8E7', width: '88%' }]} />
        <View
          style={[
            styles.previewDot,
            { backgroundColor: colors.accent },
          ]}
        />
      </View>
    );
    const darkHalf = (
      <View style={[styles.previewHalf, { backgroundColor: darkSurface }]}>
        <View style={[styles.previewBar, { backgroundColor: '#E3E2E2', width: '72%' }]} />
        <View style={[styles.previewBar, { backgroundColor: '#292A2A', width: '88%' }]} />
        <View style={[styles.previewDot, { backgroundColor: colors.accent }]} />
      </View>
    );
    return (
      <View style={[styles.modePreview, { borderColor: colors.border }]}>
        {mode === 'light' ? lightHalf : null}
        {mode === 'dark' ? darkHalf : null}
        {mode === 'system' ? (
          <>
            {lightHalf}
            {darkHalf}
          </>
        ) : null}
      </View>
    );
  }

  return (
    <Screen>
      <ScreenHeader
        eyebrow="MarkMe"
        title="Settings"
        subtitle="Appearance, defaults, reminders, backup aur local data controls."
        onBack={() => router.back()}
      />

      {/* Live preview hero */}
      <Card style={{ backgroundColor: colors.primaryContainer, borderColor: 'transparent' }}>
        <View style={styles.heroTopRow}>
          <View style={[styles.heroLabelPill, { backgroundColor: 'rgba(255,255,255,0.14)' }]}>
            <AppIcon name={isDark ? 'dark' : 'light'} size={14} color={onHero} />
            <Text style={[styles.heroLabel, { color: onHero }]}>
              Live preview • {resolvedTheme === 'dark' ? 'Dark' : 'Light'}
              {isDark && pureBlack ? ' • Pure black' : ''}
            </Text>
          </View>
          <Chip
            label={palettes.find((palette) => palette.value === colorChoice)?.label ?? 'Graphite'}
            icon="palette"
            tone="accent"
            selected
          />
        </View>

        <View style={styles.heroMainRow}>
          <View style={styles.rowText}>
            <Text style={[styles.heroTitle, { color: onHero }]}>MarkMe attendance</Text>
            <Text style={[styles.heroPercent, { color: onHero }]}>82.5%</Text>
            <Text style={[styles.body, { color: onHeroMuted }]}>
              You can safely skip 2 lectures.
            </Text>
          </View>
          <ProgressRing value={82.5} label="attendance" tone="success" size={104} dark />
        </View>

        <ProgressBar value={82.5} tone="success" height={9} />

        <View style={styles.chipRow}>
          <Chip label="Next lecture" icon="clock" tone="accent" selected />
          <Chip label="Safe" icon="success" tone="success" selected />
          <Chip label={`Target ${defaultTargetPercent}%`} icon="target" tone="warning" selected />
        </View>
      </Card>

      {/* Appearance */}
      <SectionTitle
        title="Appearance"
        subtitle="Theme, pure black aur colour palette"
        action={<IconBadge icon="palette" tone="accent" size={40} />}
      />
      <Card>
        <View style={styles.modeGrid}>
          {themeModes.map((mode) => {
            const selected = themeMode === mode.value;
            return (
              <Pressable
                key={mode.value}
                accessibilityRole="button"
                accessibilityState={{ selected }}
                onPress={() => setThemeMode(mode.value)}
                style={({ pressed }) => [
                  styles.modeCard,
                  {
                    backgroundColor: selected ? colors.accentSubtle : colors.surfaceLow,
                    borderColor: selected ? colors.accent : 'transparent',
                    opacity: pressed ? 0.78 : 1,
                    transform: [{ scale: pressed ? 0.985 : 1 }],
                  },
                ]}>
                {modePreview(mode.value)}
                <View style={styles.modeLabelRow}>
                  <AppIcon
                    name={mode.icon}
                    size={16}
                    color={selected ? colors.onAccentSubtle : colors.textSecondary}
                  />
                  <Text
                    style={[
                      styles.modeLabel,
                      { color: selected ? colors.onAccentSubtle : colors.textPrimary },
                    ]}>
                    {mode.label}
                  </Text>
                  {selected ? (
                    <AppIcon name="success" size={17} color={colors.accent} />
                  ) : null}
                </View>
                <Text
                  style={[
                    styles.modeDescription,
                    { color: selected ? colors.onAccentSubtle : colors.textSecondary },
                  ]}>
                  {mode.description}
                </Text>
              </Pressable>
            );
          })}
        </View>

        <View style={styles.fieldGroup}>
          <Text style={[styles.fieldLabel, { color: colors.textSecondary }]}>
            Quick switch
          </Text>
          <SegmentedControl
            options={[
              { value: 'light' as const, label: 'Light', icon: 'light' as const },
              { value: 'dark' as const, label: 'Dark', icon: 'dark' as const },
            ]}
            value={resolvedTheme}
            onChange={(value) => setThemeMode(value)}
          />
        </View>

        {divider()}

        {switchRow(
          'dark',
          'neutral',
          'Pure black',
          'OLED-friendly black background. Dark theme me hi available hai.',
          pureBlack,
          !isDark,
          setPureBlack,
        )}

        {divider()}

        <View style={styles.fieldGroup}>
          {groupRowHeader(
            'palette',
            'accent',
            'Colour palette',
            'Accent colour poori app me apply hoga.',
          )}
          <View style={styles.paletteGrid}>
            {palettes.map((palette) => {
              const selected = colorChoice === palette.value;
              return (
                <Pressable
                  key={palette.value}
                  accessibilityRole="button"
                  accessibilityState={{ selected }}
                  onPress={() => setColorChoice(palette.value)}
                  style={({ pressed }) => [
                    styles.paletteCard,
                    {
                      backgroundColor: selected ? colors.accentSubtle : colors.surfaceLow,
                      borderColor: selected ? colors.accent : 'transparent',
                      opacity: pressed ? 0.78 : 1,
                      transform: [{ scale: pressed ? 0.985 : 1 }],
                    },
                  ]}>
                  <View style={styles.paletteTopRow}>
                    <View style={[styles.swatch, { backgroundColor: palette.swatch }]}>
                      <View
                        style={[
                          styles.swatchInner,
                          { backgroundColor: 'rgba(255,255,255,0.28)' },
                        ]}
                      />
                    </View>
                    {selected ? (
                      <AppIcon name="success" size={20} color={colors.accent} />
                    ) : null}
                  </View>
                  <Text
                    style={[
                      styles.paletteLabel,
                      { color: selected ? colors.onAccentSubtle : colors.textPrimary },
                    ]}>
                    {palette.label}
                  </Text>
                  <View
                    style={[
                      styles.paletteStrip,
                      { backgroundColor: palette.swatch, opacity: selected ? 1 : 0.35 },
                    ]}
                  />
                </Pressable>
              );
            })}
          </View>
        </View>
      </Card>

      {/* Defaults */}
      <SectionTitle
        title="Defaults"
        subtitle="Naye subjects aur lectures ke liye"
        action={<IconBadge icon="tune" tone="lab" size={40} />}
      />
      <Card>
        <View style={styles.fieldGroup}>
          {groupRowHeader(
            'target',
            'success',
            'Default target percentage',
            'Overall attendance, Sunday summary, aur naye manual/imported/demo subjects ke liye use hoga. Existing subjects ka apna target change nahi hoga.',
          )}
          <View style={[styles.chipRow, styles.indented]}>
            {TARGET_PERCENT_OPTIONS.map((target) => (
              <Chip
                key={target}
                label={`${target}%`}
                icon={defaultTargetPercent === target ? 'check' : undefined}
                tone="success"
                selected={defaultTargetPercent === target}
                onPress={() => {
                  setDefaultTargetPercent(target);
                  refreshReminders().catch(() => undefined);
                }}
              />
            ))}
          </View>
        </View>

        {divider()}

        <View style={styles.fieldGroup}>
          {groupRowHeader(
            'timer',
            'accent',
            'Default lecture duration',
            'Manual builder ke naye lectures aur import me missing end time ke liye use hoga. Existing lectures change nahi honge.',
          )}
          <View style={[styles.chipRow, styles.indented]}>
            {LECTURE_DURATION_OPTIONS.map((minutes) => (
              <Chip
                key={minutes}
                label={`${minutes} min`}
                icon={defaultLectureDurationMinutes === minutes ? 'check' : undefined}
                tone="accent"
                selected={defaultLectureDurationMinutes === minutes}
                onPress={() => setDefaultLectureDurationMinutes(minutes)}
              />
            ))}
          </View>
        </View>
      </Card>

      {/* Reminders */}
      <SectionTitle
        title="Reminders"
        subtitle="Sirf is phone par, local notifications"
        action={<IconBadge icon="bell" tone="warning" size={40} />}
      />
      <Card>
        <Callout
          icon="bell"
          tone="accent"
          title="Local reminders"
          message="Local reminders sirf is phone par schedule hote hain — koi server ya push notification nahi. Holiday/study-leave wale din lecture aur evening reminders skip ho jate hain. Permission sirf reminder on karne par mangi jayegi."
        />

        <View style={styles.fieldGroup}>
          {switchRow(
            'bell',
            'accent',
            'Next lecture reminder',
            'Lecture se pehle yaad dilao.',
            reminders.lectureEnabled,
            reminderBusy,
            (value) => applyReminderPatch({ lectureEnabled: value }),
          )}
          <View style={[styles.chipRow, styles.indented]}>
            {lectureMinuteOptions.map((minutes) => (
              <Chip
                key={minutes}
                label={`${minutes} min pehle`}
                icon="clock"
                tone="accent"
                selected={reminders.lectureMinutesBefore === minutes}
                disabled={reminderBusy}
                onPress={() => applyReminderPatch({ lectureMinutesBefore: minutes })}
              />
            ))}
          </View>
        </View>

        {divider()}

        <View style={styles.fieldGroup}>
          {switchRow(
            'clock',
            'warning',
            'Evening pending marking',
            'Din ke unmarked lectures ke liye yaad dilao.',
            reminders.eveningEnabled,
            reminderBusy,
            (value) => applyReminderPatch({ eveningEnabled: value }),
          )}
          <View style={[styles.chipRow, styles.indented]}>
            {eveningMinuteOptions.map((minute) => (
              <Chip
                key={minute}
                label={formatTime(minute)}
                icon="dark"
                tone="warning"
                selected={reminders.eveningMinute === minute}
                disabled={reminderBusy}
                onPress={() => applyReminderPatch({ eveningMinute: minute })}
              />
            ))}
          </View>
        </View>

        {divider()}

        <View style={styles.fieldGroup}>
          {switchRow(
            'insights',
            'success',
            'Sunday weekly summary',
            'Overall attendance aur safe-bunk/must-attend decision.',
            reminders.sundayEnabled,
            reminderBusy,
            (value) => applyReminderPatch({ sundayEnabled: value }),
          )}
          <View style={[styles.chipRow, styles.indented]}>
            {sundayMinuteOptions.map((minute) => (
              <Chip
                key={minute}
                label={`Sun ${formatTime(minute)}`}
                icon="calendar"
                tone="success"
                selected={reminders.sundayMinute === minute}
                disabled={reminderBusy}
                onPress={() => applyReminderPatch({ sundayMinute: minute })}
              />
            ))}
          </View>
        </View>

        <Callout
          icon="info"
          tone="neutral"
          title="Expo Go note"
          message="Note: Expo Go me local reminders available hain, lekin final bharosa development/production build par device test ke baad hi hoga."
        />
      </Card>

      {/* Backup */}
      <SectionTitle
        title="Backup"
        subtitle="JSON file export / import"
        action={<IconBadge icon="backup" tone="accent" size={40} />}
      />
      <Card>
        {groupRowHeader(
          'backup',
          'accent',
          'Export / import JSON backup',
          'Backup me timetable, attendance, calendar events, theme aur reminder settings hoti hain. File tum jahan save/share karoge wahi jayegi — MarkMe khud kuch upload nahi karta.',
        )}
        <PillButton
          label="Export backup"
          icon="upload"
          disabled={backupBusy !== null}
          loading={backupBusy === 'export'}
          onPress={handleExportBackup}
        />
        <PillButton
          label="Import backup file"
          icon="download"
          variant="tonal"
          disabled={backupBusy !== null}
          loading={backupBusy === 'import'}
          onPress={handlePickBackup}
        />

        {pendingBackup && pendingSummary ? (
          <View style={[styles.backupPreview, { backgroundColor: colors.warningSubtle }]}>
            <View style={styles.rowHeader}>
              <IconBadge icon="warning" tone="warning" size={46} />
              <View style={styles.rowText}>
                <Text style={[styles.rowTitle, { color: colors.onWarningSubtle }]}>
                  Backup preview
                </Text>
                <Text style={[styles.caption, { color: colors.onWarningSubtle }]}>
                  Exported: {pendingBackup.exportedAt}
                </Text>
              </View>
            </View>

            <View style={styles.previewStats}>
              {[
                { value: pendingSummary.subjects, label: 'Subjects' },
                { value: pendingSummary.lectures, label: 'Lectures' },
                { value: pendingSummary.attendanceRecords, label: 'Attendance' },
                { value: pendingSummary.calendarEvents, label: 'Events' },
              ].map((stat) => (
                <View
                  key={stat.label}
                  style={[
                    styles.previewStat,
                    { backgroundColor: 'rgba(255,255,255,0.35)' },
                  ]}>
                  <Text style={[styles.previewStatValue, { color: colors.onWarningSubtle }]}>
                    {stat.value}
                  </Text>
                  <Text style={[styles.previewStatLabel, { color: colors.onWarningSubtle }]}>
                    {stat.label}
                  </Text>
                </View>
              ))}
            </View>

            <Text style={[styles.body, { color: colors.onWarningSubtle }]}>
              {pendingSummary.subjects} subjects • {pendingSummary.lectures} lectures •{' '}
              {pendingSummary.attendanceRecords} attendance records •{' '}
              {pendingSummary.calendarEvents} calendar events
            </Text>
            <Text style={[styles.body, { color: colors.onWarningSubtle }]}>
              Restore karne par current data replace ho jayega.
            </Text>
            <PillButton
              label="Restore this backup"
              icon="backup"
              disabled={backupBusy !== null}
              loading={backupBusy === 'restore'}
              onPress={confirmRestoreBackup}
            />
            <PillButton
              label="Cancel"
              variant="ghost"
              disabled={backupBusy !== null}
              onPress={() => setPendingBackup(null)}
            />
          </View>
        ) : null}
      </Card>

      {/* Data / danger zone */}
      <SectionTitle
        title="Data"
        subtitle="Local-first, no login"
        action={<IconBadge icon="lock" tone="danger" size={40} />}
      />
      <Card style={{ borderColor: colors.danger }}>
        {groupRowHeader(
          'lock',
          'danger',
          'Local-first, no login',
          'MarkMe timetable aur attendance sirf is device ke local SQLite database me rakhta hai. Koi account, cloud sync ya backend setup nahi hai.',
        )}
        <Callout
          icon="warning"
          tone="danger"
          title="Danger zone"
          message="Delete karne par timetable aur attendance chale jayenge aur reminders off/cancel ho jayenge. Theme settings aur calendar events delete nahi honge."
        />
        <PillButton
          label="Delete timetable & attendance"
          icon="trash"
          variant="danger"
          disabled={deleting}
          loading={deleting}
          onPress={confirmDelete}
        />
      </Card>
    </Screen>
  );
}

const styles = StyleSheet.create({
  caption: { fontSize: 12.5, lineHeight: 17 },
  body: { fontSize: 14, lineHeight: 20 },
  rowTitle: { fontSize: 16, lineHeight: 21, fontWeight: '800' },
  rowText: { flex: 1, gap: 3, minWidth: 0 },
  rowHeader: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  switchRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  divider: { height: 1, borderRadius: radii.pill, opacity: 0.7 },
  fieldGroup: { gap: spacing.md },
  fieldLabel: { fontSize: 12, fontWeight: '800', letterSpacing: 0.2 },
  chipRow: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  indented: { paddingLeft: 58 },
  heroTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.md,
    flexWrap: 'wrap',
  },
  heroLabelPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    borderRadius: radii.pill,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  heroLabel: { fontSize: 12, fontWeight: '800' },
  heroMainRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.lg },
  heroTitle: { fontSize: 22, lineHeight: 27, fontWeight: '800', letterSpacing: -0.4 },
  heroPercent: { fontSize: 40, lineHeight: 44, fontWeight: '800', letterSpacing: -1 },
  modeGrid: { flexDirection: 'row', gap: 10 },
  modeCard: {
    flex: 1,
    borderWidth: 2,
    borderRadius: radii.panel,
    padding: 10,
    gap: 7,
    minWidth: 0,
  },
  modePreview: {
    flexDirection: 'row',
    height: 62,
    borderRadius: radii.tile,
    borderWidth: 1,
    overflow: 'hidden',
  },
  previewHalf: { flex: 1, padding: 8, gap: 5 },
  previewBar: { height: 7, borderRadius: radii.pill },
  previewDot: { width: 14, height: 14, borderRadius: radii.pill, marginTop: 2 },
  modeLabelRow: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  modeLabel: { flex: 1, fontSize: 15, fontWeight: '800' },
  modeDescription: { fontSize: 11, lineHeight: 15 },
  paletteGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  paletteCard: {
    width: '48%',
    flexGrow: 1,
    borderWidth: 2,
    borderRadius: radii.panel,
    padding: spacing.md,
    gap: spacing.sm,
  },
  paletteTopRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
  },
  swatch: {
    width: 40,
    height: 40,
    borderRadius: radii.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  swatchInner: { width: 16, height: 16, borderRadius: radii.pill },
  paletteLabel: { fontSize: 16, fontWeight: '800' },
  paletteStrip: { height: 6, borderRadius: radii.pill },
  backupPreview: {
    borderRadius: radii.panel,
    padding: spacing.lg,
    gap: spacing.md,
  },
  previewStats: { flexDirection: 'row', gap: spacing.sm },
  previewStat: {
    flex: 1,
    borderRadius: radii.tile,
    paddingVertical: 10,
    paddingHorizontal: 4,
    alignItems: 'center',
    gap: 2,
  },
  previewStatValue: { fontSize: 19, fontWeight: '800' },
  previewStatLabel: { fontSize: 10.5, fontWeight: '800' },
});

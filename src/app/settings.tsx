import { useRouter } from 'expo-router';
import { useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { exportBackup, pickBackupFile } from '@/backup/backup-service';
import {
  summarizeBackup,
  type MarkMeBackup,
} from '@/backup/schema';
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

const themeModes: { value: ThemeMode; label: string; description: string }[] = [
  { value: 'system', label: 'System', description: 'Follow phone appearance' },
  { value: 'light', label: 'Light', description: 'Always use light theme' },
  { value: 'dark', label: 'Dark', description: 'Always use dark theme' },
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

  return (
    <SafeAreaView style={[styles.safeArea, { backgroundColor: colors.background }]}>
      <ScrollView contentContainerStyle={styles.container}>
        <Pressable
          onPress={() => router.back()}
          style={[styles.backButton, { backgroundColor: colors.surfaceContainer }]}>
          <Text style={{ color: colors.textPrimary, fontWeight: '800' }}>‹ Back</Text>
        </Pressable>

        <View style={styles.heading}>
          <Text style={[styles.title, { color: colors.textPrimary }]}>Settings</Text>
          <Text style={{ color: colors.textSecondary }}>
            Appearance, defaults, reminders, backup aur local data controls.
          </Text>
        </View>

        <View
          style={[
            styles.previewCard,
            { backgroundColor: colors.card, borderColor: colors.border },
          ]}>
          <Text style={[styles.previewLabel, { color: colors.textSecondary }]}>
            Live preview • {resolvedTheme === 'dark' ? 'Dark' : 'Light'}
            {isDark && pureBlack ? ' • Pure black' : ''}
          </Text>
          <Text style={[styles.previewTitle, { color: colors.textPrimary }]}>
            MarkMe attendance
          </Text>
          <Text style={{ color: colors.textSecondary }}>
            82.5% • You can safely skip 2 lectures.
          </Text>
          <View style={styles.previewRow}>
            <View style={[styles.previewPill, { backgroundColor: colors.accentSubtle }]}>
              <Text style={{ color: colors.onAccentSubtle, fontWeight: '800' }}>
                Next lecture
              </Text>
            </View>
            <View style={[styles.previewPill, { backgroundColor: colors.successSubtle }]}>
              <Text style={{ color: colors.onSuccessSubtle, fontWeight: '800' }}>Safe</Text>
            </View>
          </View>
        </View>

        <Text style={[styles.sectionTitle, { color: colors.textPrimary }]}>Appearance</Text>
        <View style={styles.optionGroup}>
          {themeModes.map((mode) => {
            const selected = themeMode === mode.value;
            return (
              <Pressable
                key={mode.value}
                onPress={() => setThemeMode(mode.value)}
                style={[
                  styles.optionCard,
                  {
                    backgroundColor: selected ? colors.accentSubtle : colors.card,
                    borderColor: selected ? colors.accent : colors.border,
                  },
                ]}>
                <Text
                  style={{
                    color: selected ? colors.onAccentSubtle : colors.textPrimary,
                    fontWeight: '800',
                    fontSize: 17,
                  }}>
                  {mode.label}
                </Text>
                <Text
                  style={{
                    color: selected ? colors.onAccentSubtle : colors.textSecondary,
                  }}>
                  {mode.description}
                </Text>
              </Pressable>
            );
          })}
        </View>

        <View
          style={[
            styles.rowCard,
            { backgroundColor: colors.card, borderColor: colors.border },
          ]}>
          <View style={styles.rowText}>
            <Text style={[styles.rowTitle, { color: colors.textPrimary }]}>Pure black</Text>
            <Text style={{ color: colors.textSecondary }}>
              OLED-friendly black background. Dark theme me hi available hai.
            </Text>
          </View>
          <Switch
            value={pureBlack}
            disabled={!isDark}
            onValueChange={setPureBlack}
            trackColor={{ false: colors.surfaceHigh, true: colors.accent }}
            thumbColor={colors.card}
          />
        </View>

        <Text style={[styles.sectionTitle, { color: colors.textPrimary }]}>
          Colour palette
        </Text>
        <View style={styles.paletteGrid}>
          {palettes.map((palette) => {
            const selected = colorChoice === palette.value;
            return (
              <Pressable
                key={palette.value}
                onPress={() => setColorChoice(palette.value)}
                style={[
                  styles.paletteCard,
                  {
                    backgroundColor: selected ? colors.accentSubtle : colors.card,
                    borderColor: selected ? colors.accent : colors.border,
                  },
                ]}>
                <View style={[styles.swatch, { backgroundColor: palette.swatch }]} />
                <Text
                  style={{
                    color: selected ? colors.onAccentSubtle : colors.textPrimary,
                    fontWeight: '800',
                  }}>
                  {palette.label}
                </Text>
              </Pressable>
            );
          })}
        </View>


        <Text style={[styles.sectionTitle, { color: colors.textPrimary }]}>Defaults</Text>
        <View
          style={[
            styles.card,
            { backgroundColor: colors.card, borderColor: colors.border },
          ]}>
          <Text style={[styles.rowTitle, { color: colors.textPrimary }]}>
            Default target percentage
          </Text>
          <Text style={{ color: colors.textSecondary, lineHeight: 21 }}>
            Overall attendance, Sunday summary, aur naye manual/imported/demo
            subjects ke liye use hoga. Existing subjects ka apna target change
            nahi hoga.
          </Text>
          <View style={styles.chipRow}>
            {TARGET_PERCENT_OPTIONS.map((target) => {
              const selected = defaultTargetPercent === target;
              return (
                <Pressable
                  key={target}
                  onPress={() => {
                    setDefaultTargetPercent(target);
                    refreshReminders().catch(() => undefined);
                  }}
                  style={[
                    styles.chip,
                    {
                      backgroundColor: selected
                        ? colors.accentSubtle
                        : colors.surfaceContainer,
                      borderColor: selected ? colors.accent : colors.border,
                    },
                  ]}>
                  <Text
                    style={{
                      color: selected ? colors.onAccentSubtle : colors.textPrimary,
                      fontWeight: '800',
                    }}>
                    {target}%
                  </Text>
                </Pressable>
              );
            })}
          </View>

          <Text style={[styles.rowTitle, { color: colors.textPrimary }]}>
            Default lecture duration
          </Text>
          <Text style={{ color: colors.textSecondary, lineHeight: 21 }}>
            Manual builder ke naye lectures aur import me missing end time ke
            liye use hoga. Existing lectures change nahi honge.
          </Text>
          <View style={styles.chipRow}>
            {LECTURE_DURATION_OPTIONS.map((minutes) => {
              const selected = defaultLectureDurationMinutes === minutes;
              return (
                <Pressable
                  key={minutes}
                  onPress={() => setDefaultLectureDurationMinutes(minutes)}
                  style={[
                    styles.chip,
                    {
                      backgroundColor: selected
                        ? colors.accentSubtle
                        : colors.surfaceContainer,
                      borderColor: selected ? colors.accent : colors.border,
                    },
                  ]}>
                  <Text
                    style={{
                      color: selected ? colors.onAccentSubtle : colors.textPrimary,
                      fontWeight: '800',
                    }}>
                    {minutes} min
                  </Text>
                </Pressable>
              );
            })}
          </View>
        </View>

        <Text style={[styles.sectionTitle, { color: colors.textPrimary }]}>Reminders</Text>
        <View
          style={[
            styles.card,
            { backgroundColor: colors.card, borderColor: colors.border },
          ]}>
          <Text style={{ color: colors.textSecondary, lineHeight: 21 }}>
            Local reminders sirf is phone par schedule hote hain — koi server ya push
            notification nahi. Holiday/study-leave wale din lecture aur evening
            reminders skip ho jate hain. Permission sirf reminder on karne par mangi
            jayegi.
          </Text>

          <View style={styles.reminderRow}>
            <View style={styles.rowText}>
              <Text style={[styles.rowTitle, { color: colors.textPrimary }]}>
                Next lecture reminder
              </Text>
              <Text style={{ color: colors.textSecondary }}>
                Lecture se pehle yaad dilao.
              </Text>
            </View>
            <Switch
              value={reminders.lectureEnabled}
              disabled={reminderBusy}
              onValueChange={(value) => applyReminderPatch({ lectureEnabled: value })}
              trackColor={{ false: colors.surfaceHigh, true: colors.accent }}
              thumbColor={colors.card}
            />
          </View>
          <View style={styles.chipRow}>
            {lectureMinuteOptions.map((minutes) => {
              const selected = reminders.lectureMinutesBefore === minutes;
              return (
                <Pressable
                  key={minutes}
                  disabled={reminderBusy}
                  onPress={() => applyReminderPatch({ lectureMinutesBefore: minutes })}
                  style={[
                    styles.chip,
                    {
                      backgroundColor: selected
                        ? colors.accentSubtle
                        : colors.surfaceContainer,
                      borderColor: selected ? colors.accent : colors.border,
                    },
                  ]}>
                  <Text
                    style={{
                      color: selected ? colors.onAccentSubtle : colors.textPrimary,
                      fontWeight: '800',
                    }}>
                    {minutes} min pehle
                  </Text>
                </Pressable>
              );
            })}
          </View>

          <View style={styles.reminderRow}>
            <View style={styles.rowText}>
              <Text style={[styles.rowTitle, { color: colors.textPrimary }]}>
                Evening pending marking
              </Text>
              <Text style={{ color: colors.textSecondary }}>
                Din ke unmarked lectures ke liye yaad dilao.
              </Text>
            </View>
            <Switch
              value={reminders.eveningEnabled}
              disabled={reminderBusy}
              onValueChange={(value) => applyReminderPatch({ eveningEnabled: value })}
              trackColor={{ false: colors.surfaceHigh, true: colors.accent }}
              thumbColor={colors.card}
            />
          </View>
          <View style={styles.chipRow}>
            {eveningMinuteOptions.map((minute) => {
              const selected = reminders.eveningMinute === minute;
              return (
                <Pressable
                  key={minute}
                  disabled={reminderBusy}
                  onPress={() => applyReminderPatch({ eveningMinute: minute })}
                  style={[
                    styles.chip,
                    {
                      backgroundColor: selected
                        ? colors.accentSubtle
                        : colors.surfaceContainer,
                      borderColor: selected ? colors.accent : colors.border,
                    },
                  ]}>
                  <Text
                    style={{
                      color: selected ? colors.onAccentSubtle : colors.textPrimary,
                      fontWeight: '800',
                    }}>
                    {formatTime(minute)}
                  </Text>
                </Pressable>
              );
            })}
          </View>

          <View style={styles.reminderRow}>
            <View style={styles.rowText}>
              <Text style={[styles.rowTitle, { color: colors.textPrimary }]}>
                Sunday weekly summary
              </Text>
              <Text style={{ color: colors.textSecondary }}>
                Overall attendance aur safe-bunk/must-attend decision.
              </Text>
            </View>
            <Switch
              value={reminders.sundayEnabled}
              disabled={reminderBusy}
              onValueChange={(value) => applyReminderPatch({ sundayEnabled: value })}
              trackColor={{ false: colors.surfaceHigh, true: colors.accent }}
              thumbColor={colors.card}
            />
          </View>
          <View style={styles.chipRow}>
            {sundayMinuteOptions.map((minute) => {
              const selected = reminders.sundayMinute === minute;
              return (
                <Pressable
                  key={minute}
                  disabled={reminderBusy}
                  onPress={() => applyReminderPatch({ sundayMinute: minute })}
                  style={[
                    styles.chip,
                    {
                      backgroundColor: selected
                        ? colors.accentSubtle
                        : colors.surfaceContainer,
                      borderColor: selected ? colors.accent : colors.border,
                    },
                  ]}>
                  <Text
                    style={{
                      color: selected ? colors.onAccentSubtle : colors.textPrimary,
                      fontWeight: '800',
                    }}>
                    Sun {formatTime(minute)}
                  </Text>
                </Pressable>
              );
            })}
          </View>
          <Text style={{ color: colors.textSecondary, lineHeight: 20 }}>
            Note: Expo Go me local reminders available hain, lekin final bharosa
            development/production build par device test ke baad hi hoga.
          </Text>
        </View>

        <Text style={[styles.sectionTitle, { color: colors.textPrimary }]}>Backup</Text>
        <View
          style={[
            styles.card,
            { backgroundColor: colors.card, borderColor: colors.border },
          ]}>
          <Text style={[styles.rowTitle, { color: colors.textPrimary }]}>
            Export / import JSON backup
          </Text>
          <Text style={{ color: colors.textSecondary, lineHeight: 21 }}>
            Backup me timetable, attendance, calendar events, theme aur reminder
            settings hoti hain. File tum jahan save/share karoge wahi jayegi —
            MarkMe khud kuch upload nahi karta.
          </Text>
          <Pressable
            disabled={backupBusy !== null}
            onPress={handleExportBackup}
            style={[styles.primaryButton, { backgroundColor: colors.primary }]}>
            {backupBusy === 'export' ? (
              <ActivityIndicator color={colors.onPrimary} />
            ) : (
              <Text style={{ color: colors.onPrimary, fontWeight: '800' }}>
                Export backup
              </Text>
            )}
          </Pressable>
          <Pressable
            disabled={backupBusy !== null}
            onPress={handlePickBackup}
            style={[
              styles.secondaryButton,
              { backgroundColor: colors.surfaceContainer, borderColor: colors.border },
            ]}>
            {backupBusy === 'import' ? (
              <ActivityIndicator color={colors.textPrimary} />
            ) : (
              <Text style={{ color: colors.textPrimary, fontWeight: '800' }}>
                Import backup file
              </Text>
            )}
          </Pressable>

          {pendingBackup ? (
            <View
              style={[
                styles.backupPreview,
                { backgroundColor: colors.warningSubtle, borderColor: colors.warning },
              ]}>
              <Text style={{ color: colors.onWarningSubtle, fontWeight: '800' }}>
                Backup preview
              </Text>
              <Text style={{ color: colors.onWarningSubtle, lineHeight: 21 }}>
                {summarizeBackup(pendingBackup).subjects} subjects •{' '}
                {summarizeBackup(pendingBackup).lectures} lectures •{' '}
                {summarizeBackup(pendingBackup).attendanceRecords} attendance records
                • {summarizeBackup(pendingBackup).calendarEvents} calendar events
              </Text>
              <Text style={{ color: colors.onWarningSubtle }}>
                Exported: {pendingBackup.exportedAt}
              </Text>
              <Text style={{ color: colors.onWarningSubtle, lineHeight: 21 }}>
                Restore karne par current data replace ho jayega.
              </Text>
              <Pressable
                disabled={backupBusy !== null}
                onPress={confirmRestoreBackup}
                style={[styles.primaryButton, { backgroundColor: colors.primary }]}>
                {backupBusy === 'restore' ? (
                  <ActivityIndicator color={colors.onPrimary} />
                ) : (
                  <Text style={{ color: colors.onPrimary, fontWeight: '800' }}>
                    Restore this backup
                  </Text>
                )}
              </Pressable>
              <Pressable
                disabled={backupBusy !== null}
                onPress={() => setPendingBackup(null)}
                style={styles.cancelButton}>
                <Text style={{ color: colors.onWarningSubtle, fontWeight: '800' }}>
                  Cancel
                </Text>
              </Pressable>
            </View>
          ) : null}
        </View>

        <Text style={[styles.sectionTitle, { color: colors.textPrimary }]}>Data</Text>
        <View
          style={[
            styles.card,
            { backgroundColor: colors.card, borderColor: colors.border },
          ]}>
          <Text style={[styles.rowTitle, { color: colors.textPrimary }]}>
            Local-first, no login
          </Text>
          <Text style={{ color: colors.textSecondary, lineHeight: 21 }}>
            MarkMe timetable aur attendance sirf is device ke local SQLite database me
            rakhta hai. Koi account, cloud sync ya backend setup nahi hai.
          </Text>
          <Pressable
            disabled={deleting}
            onPress={confirmDelete}
            style={[styles.deleteButton, { backgroundColor: colors.dangerSubtle }]}>
            {deleting ? (
              <ActivityIndicator color={colors.onDangerSubtle} />
            ) : (
              <Text style={{ color: colors.onDangerSubtle, fontWeight: '800' }}>
                Delete timetable & attendance
              </Text>
            )}
          </Pressable>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: { flex: 1 },
  container: { padding: 24, paddingBottom: 120, gap: 18 },
  backButton: {
    alignSelf: 'flex-start',
    paddingHorizontal: 14,
    paddingVertical: 9,
    borderRadius: 999,
  },
  heading: { gap: 6 },
  title: { fontSize: 34, fontWeight: '800' },
  sectionTitle: { fontSize: 22, fontWeight: '800', marginTop: 8 },
  previewCard: { padding: 20, borderWidth: 1, borderRadius: 24, gap: 8 },
  previewLabel: { fontWeight: '800' },
  previewTitle: { fontSize: 24, fontWeight: '800' },
  previewRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 4 },
  previewPill: { paddingHorizontal: 12, paddingVertical: 8, borderRadius: 999 },
  optionGroup: { gap: 12 },
  optionCard: { padding: 18, borderWidth: 1, borderRadius: 22, gap: 4 },
  rowCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 16,
    padding: 18,
    borderWidth: 1,
    borderRadius: 22,
  },
  rowText: { flex: 1, gap: 4 },
  rowTitle: { fontSize: 17, fontWeight: '800' },
  paletteGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 12 },
  paletteCard: {
    width: '47%',
    flexGrow: 1,
    padding: 16,
    borderWidth: 1,
    borderRadius: 22,
    gap: 10,
  },
  swatch: { width: 34, height: 34, borderRadius: 999 },
  card: { padding: 20, borderWidth: 1, borderRadius: 24, gap: 12 },
  reminderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 16,
    marginTop: 6,
  },
  chipRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: {
    paddingHorizontal: 12,
    paddingVertical: 9,
    borderRadius: 999,
    borderWidth: 1,
  },
  primaryButton: {
    paddingVertical: 14,
    borderRadius: 999,
    alignItems: 'center',
  },
  secondaryButton: {
    paddingVertical: 14,
    borderRadius: 999,
    alignItems: 'center',
    borderWidth: 1,
  },
  backupPreview: {
    padding: 16,
    borderWidth: 1,
    borderRadius: 20,
    gap: 10,
  },
  cancelButton: { alignItems: 'center', paddingVertical: 6 },
  deleteButton: {
    paddingVertical: 14,
    borderRadius: 999,
    alignItems: 'center',
  },
});

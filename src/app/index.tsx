import { useFocusEffect, useRouter } from 'expo-router';
import { useCallback, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import {
  getAttendanceForDate,
  getSubjectAttendanceCounts,
  getTimetable,
  replaceTimetable,
  type SubjectAttendanceCounts,
} from '@/db/repository';
import { calculateAttendance } from '@/domain/attendance';
import { demoTimetable } from '@/domain/demo-timetable';
import { refreshReminders } from '@/reminders/scheduler';
import type {
  AttendanceRecord,
  CanonicalTimetable,
  TimetableSlot,
} from '@/domain/timetable';
import { pickSpreadsheetTimetable } from '@/importer/pick-spreadsheet';
import {
  PdfImportWebView,
  pickAndStagePdfTimetable,
  type PdfImportJob,
} from '@/importer/pdf-import';
import type { PendingImport } from '@/importer/types';
import { useDefaultsStore } from '@/store/defaults-store';
import { useImportStore } from '@/store/import-store';
import { useThemeStore } from '@/store/theme-store';
import { useTheme } from '@/theme/use-theme';
import {
  canonicalDay,
  formatPercent,
  formatTime,
  toDateKey,
} from '@/utils/date-time';

const options = [
  {
    id: 'excel',
    title: 'Upload Excel / CSV',
    description: 'University timetable spreadsheet se import karo',
  },
  {
    id: 'pdf',
    title: 'Upload PDF',
    description: 'Text-based timetable PDF se import karo',
  },
  {
    id: 'manual',
    title: 'Build manually',
    description: 'Subjects aur lectures khud add karo',
  },
  {
    id: 'demo',
    title: 'Try demo timetable',
    description: 'Sample timetable ke saath app explore karo',
  },
] as const;

type OptionId = (typeof options)[number]['id'];

interface NextLecture {
  slot: TimetableSlot;
  dayOffset: number;
  date: Date;
}

function findNextLecture(timetable: CanonicalTimetable, now: Date): NextLecture | null {
  const nowMinute = now.getHours() * 60 + now.getMinutes();

  for (let dayOffset = 0; dayOffset <= 7; dayOffset += 1) {
    const date = new Date(now);
    date.setDate(date.getDate() + dayOffset);
    const day = canonicalDay(date);
    const slots = timetable.slots
      .filter((slot) => slot.day === day)
      .filter((slot) => dayOffset > 0 || slot.endMinute > nowMinute)
      .sort((a, b) => a.startMinute - b.startMinute);

    if (slots[0]) return { slot: slots[0], dayOffset, date };
  }

  return null;
}

export default function HomeScreen() {
  const router = useRouter();
  const { colors, isDark } = useTheme();
  const setThemeMode = useThemeStore((state) => state.setThemeMode);
  const [loadingDemo, setLoadingDemo] = useState(false);
  const [loadingImport, setLoadingImport] = useState(false);
  const [loadingPdf, setLoadingPdf] = useState(false);
  const [pdfJob, setPdfJob] = useState<PdfImportJob | null>(null);
  const defaultTargetPercent = useDefaultsStore(
    (state) => state.defaultTargetPercent,
  );
  const setPendingImport = useImportStore((state) => state.setPending);
  const [timetable, setTimetable] = useState<CanonicalTimetable | null>(null);
  const [counts, setCounts] = useState<SubjectAttendanceCounts[]>([]);
  const [todayRecords, setTodayRecords] = useState<AttendanceRecord[]>([]);
  const [now, setNow] = useState(() => new Date());

  const loadDashboard = useCallback(async () => {
    const current = new Date();
    setNow(current);
    const [loadedTimetable, loadedCounts, records] = await Promise.all([
      getTimetable(),
      getSubjectAttendanceCounts(),
      getAttendanceForDate(toDateKey(current)),
    ]);
    setTimetable(loadedTimetable);
    setCounts(loadedCounts);
    setTodayRecords(records);
  }, []);

  useFocusEffect(
    useCallback(() => {
      loadDashboard().catch(() => {
        setTimetable({ version: 1, subjects: [], slots: [], warnings: [] });
        setCounts([]);
        setTodayRecords([]);
      });
    }, [loadDashboard]),
  );

  const hasTimetable = (timetable?.slots.length ?? 0) > 0;
  const todaySlots = useMemo(
    () => timetable?.slots.filter((slot) => slot.day === canonicalDay(now)) ?? [],
    [now, timetable],
  );
  const pendingCount = useMemo(() => {
    const marked = new Set(
      todayRecords
        .filter((record) => record.status !== 'pending')
        .map((record) => record.slotId),
    );
    return todaySlots.filter((slot) => !marked.has(slot.id)).length;
  }, [todayRecords, todaySlots]);

  const overallSummary = useMemo(
    () =>
      calculateAttendance(
        counts.reduce((sum, count) => sum + count.present, 0),
        counts.reduce((sum, count) => sum + count.absent, 0),
        defaultTargetPercent,
      ),
    [counts, defaultTargetPercent],
  );

  const nextLecture = useMemo(
    () => (timetable ? findNextLecture(timetable, now) : null),
    [now, timetable],
  );
  const nextSubject = nextLecture
    ? timetable?.subjects.find((subject) => subject.id === nextLecture.slot.subjectId)
    : undefined;

  async function loadDemo() {
    try {
      setLoadingDemo(true);
      await replaceTimetable({
        ...demoTimetable,
        subjects: demoTimetable.subjects.map((subject) => ({
          ...subject,
          targetPercent: defaultTargetPercent,
        })),
      });
      refreshReminders().catch(() => undefined);
      await loadDashboard();
      router.push('/timetable');
    } catch {
      Alert.alert('Demo load nahi hua', 'Database me kuch problem aayi. Dobara try karo.');
    } finally {
      setLoadingDemo(false);
    }
  }

  async function importSpreadsheet() {
    try {
      setLoadingImport(true);
      const pending = await pickSpreadsheetTimetable();
      if (!pending) return; // user cancelled the picker
      if (!pending.timetable.slots.length) {
        Alert.alert(
          'Timetable samajh nahi aaya',
          pending.timetable.warnings[0] ??
            'Is file me lectures detect nahi hue. Dusri Excel/CSV file try karo.',
        );
        return;
      }
      setPendingImport(pending);
      router.push('/import-preview');
    } catch (error) {
      Alert.alert(
        'Import nahi hua',
        error instanceof Error ? error.message : 'File read karne me problem aayi.',
      );
    } finally {
      setLoadingImport(false);
    }
  }

  async function importPdf() {
    try {
      setLoadingPdf(true);
      const job = await pickAndStagePdfTimetable();
      if (!job) {
        setLoadingPdf(false);
        return; // user cancelled the picker
      }
      // The hidden PdfImportWebView extracts text on-device and calls back
      // through handlePdfSuccess/handlePdfError; loading stays on until then.
      setPdfJob(job);
    } catch (error) {
      setLoadingPdf(false);
      Alert.alert(
        'PDF import nahi hua',
        error instanceof Error ? error.message : 'PDF file read karne me problem aayi.',
      );
    }
  }

  function handlePdfSuccess(pending: PendingImport) {
    setPdfJob(null);
    setLoadingPdf(false);
    if (!pending.timetable.slots.length) {
      Alert.alert(
        'Timetable samajh nahi aaya',
        pending.timetable.warnings[0] ??
          'Is PDF me lectures detect nahi hue. Dusri text-based PDF ya Excel/CSV try karo.',
      );
      return;
    }
    setPendingImport(pending);
    router.push('/import-preview');
  }

  function handlePdfError(error: Error) {
    setPdfJob(null);
    setLoadingPdf(false);
    Alert.alert('PDF import nahi hua', error.message);
  }

  function handleOption(id: OptionId, title: string) {
    if (id === 'excel') {
      importSpreadsheet();
      return;
    }
    if (id === 'pdf') {
      importPdf();
      return;
    }
    if (id === 'manual') {
      router.push('/manual-builder');
      return;
    }
    if (id !== 'demo') {
      Alert.alert(title, 'Ye flow agle steps me connect karenge.');
      return;
    }

    if (hasTimetable) {
      Alert.alert(
        'Replace current timetable?',
        'Demo load karne se current timetable aur attendance history delete ho jayegi.',
        [
          { text: 'Cancel', style: 'cancel' },
          { text: 'Load demo', style: 'destructive', onPress: loadDemo },
        ],
      );
      return;
    }

    loadDemo();
  }

  const header = (
    <View style={styles.header}>
      <View style={styles.headerText}>
        <Text style={[styles.logo, { color: colors.textPrimary }]}>MarkMe</Text>
        <Text style={[styles.subtitle, { color: colors.textSecondary }]}>
          {hasTimetable
            ? 'Your timetable and attendance decision, at a glance.'
            : 'Any timetable format in. One clean timetable and attendance decision out.'}
        </Text>
      </View>
      <Pressable
        onPress={() => setThemeMode(isDark ? 'light' : 'dark')}
        style={[styles.themeButton, { backgroundColor: colors.surfaceContainer }]}>
        <Text style={{ color: colors.textPrimary, fontWeight: '700' }}>
          {isDark ? 'Light' : 'Dark'}
        </Text>
      </Pressable>
    </View>
  );

  const importOptions = (
    <View style={styles.options}>
      {options.map((option) => (
        <Pressable
          key={option.id}
          disabled={loadingDemo || loadingImport || loadingPdf}
          onPress={() => handleOption(option.id, option.title)}
          style={({ pressed }) => [
            styles.card,
            {
              backgroundColor: colors.card,
              borderColor: colors.border,
              opacity: pressed || loadingDemo || loadingImport || loadingPdf ? 0.75 : 1,
            },
          ]}>
          <View style={styles.cardHeader}>
            <Text style={[styles.cardTitle, { color: colors.textPrimary }]}>
              {hasTimetable && option.id === 'demo'
                ? 'Reset with demo timetable'
                : option.title}
            </Text>
            {(option.id === 'demo' && loadingDemo) ||
            (option.id === 'excel' && loadingImport) ||
            (option.id === 'pdf' && loadingPdf) ? (
              <ActivityIndicator color={colors.accent} />
            ) : null}
          </View>
          <Text style={{ color: colors.textSecondary }}>{option.description}</Text>
        </Pressable>
      ))}
    </View>
  );

  if (!timetable) {
    return (
      <SafeAreaView style={[styles.center, { backgroundColor: colors.background }]}>
        <ActivityIndicator color={colors.accent} />
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={[styles.safeArea, { backgroundColor: colors.background }]}>
      <ScrollView contentContainerStyle={styles.container}>
        {header}

        {hasTimetable ? (
          <>
            <View
              style={[
                styles.heroCard,
                { backgroundColor: colors.card, borderColor: colors.border },
              ]}>
              <Text style={[styles.cardLabel, { color: colors.textSecondary }]}>
                Overall attendance
              </Text>
              <Text style={[styles.heroPercent, { color: colors.textPrimary }]}>
                {formatPercent(overallSummary.percentage)}
              </Text>
              <Text style={{ color: colors.textSecondary }}>
                {overallSummary.present} present • {overallSummary.absent} absent • Target{' '}
                {defaultTargetPercent}%
              </Text>
              <Text style={[styles.decision, { color: colors.textPrimary }]}>
                {overallSummary.zone === 'no-data'
                  ? 'Mark today’s lectures to get your first decision.'
                  : overallSummary.mustAttend > 0
                    ? `Attend next ${overallSummary.mustAttend} lectures to recover.`
                    : overallSummary.canSkip > 0
                      ? `You can safely skip ${overallSummary.canSkip} lectures.`
                      : 'Careful: do not skip the next lecture.'}
              </Text>
            </View>

            <View style={styles.statsRow}>
              <View
                style={[
                  styles.statCard,
                  { backgroundColor: colors.card, borderColor: colors.border },
                ]}>
                <Text style={[styles.statValue, { color: colors.textPrimary }]}>
                  {todaySlots.length}
                </Text>
                <Text style={{ color: colors.textSecondary }}>Lectures today</Text>
              </View>
              <View
                style={[
                  styles.statCard,
                  { backgroundColor: colors.card, borderColor: colors.border },
                ]}>
                <Text style={[styles.statValue, { color: colors.textPrimary }]}>
                  {pendingCount}
                </Text>
                <Text style={{ color: colors.textSecondary }}>Pending marking</Text>
              </View>
            </View>

            <View
              style={[
                styles.card,
                { backgroundColor: colors.card, borderColor: colors.border },
              ]}>
              <Text style={[styles.cardLabel, { color: colors.textSecondary }]}>
                Next lecture
              </Text>
              {nextLecture ? (
                <>
                  <Text style={[styles.cardTitle, { color: colors.textPrimary }]}>
                    {nextSubject?.name ?? 'Unknown subject'}
                  </Text>
                  <Text style={{ color: colors.textSecondary }}>
                    {nextLecture.dayOffset === 0
                      ? 'Today'
                      : nextLecture.dayOffset === 1
                        ? 'Tomorrow'
                        : nextLecture.date.toLocaleDateString('en-IN', {
                            weekday: 'long',
                          })}{' '}
                    • {formatTime(nextLecture.slot.startMinute)} –{' '}
                    {formatTime(nextLecture.slot.endMinute)} • {nextLecture.slot.room}
                  </Text>
                </>
              ) : (
                <Text style={{ color: colors.textSecondary }}>
                  No upcoming lecture in this timetable.
                </Text>
              )}
            </View>

            <View style={styles.quickActions}>
              {[
                { label: 'Mark attendance', route: '/attendance' as const },
                { label: 'What-if simulator', route: '/what-if' as const },
                { label: 'Timetable', route: '/timetable' as const },
                { label: 'Settings', route: '/settings' as const },
              ].map((action) => (
                <Pressable
                  key={action.route}
                  onPress={() => router.push(action.route)}
                  style={[styles.quickButton, { backgroundColor: colors.primary }]}>
                  <Text style={{ color: colors.onPrimary, fontWeight: '800' }}>
                    {action.label}
                  </Text>
                </Pressable>
              ))}
            </View>

            <Text style={[styles.sectionTitle, { color: colors.textPrimary }]}>
              Manage timetable
            </Text>
            {importOptions}
          </>
        ) : (
          <>
            {importOptions}
            <Pressable
              onPress={() => router.push('/settings')}
              style={[styles.settingsButton, { backgroundColor: colors.surfaceContainer }]}>
              <Text style={{ color: colors.textPrimary, fontWeight: '800' }}>
                Appearance & settings
              </Text>
            </Pressable>
          </>
        )}

        <Text style={[styles.privacy, { color: colors.textSecondary }]}>
          No login needed. Excel/CSV and PDF are read on this device; your timetable stays here.
        </Text>
      </ScrollView>
      {pdfJob ? (
        <PdfImportWebView
          job={pdfJob}
          onSuccess={handlePdfSuccess}
          onError={handlePdfError}
        />
      ) : null}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: { flex: 1 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  container: { padding: 24, paddingBottom: 120, gap: 22 },
  header: { flexDirection: 'row', alignItems: 'flex-start', gap: 16 },
  headerText: { flex: 1, gap: 8 },
  logo: { fontSize: 42, fontWeight: '800' },
  subtitle: { fontSize: 16, lineHeight: 23 },
  themeButton: { paddingHorizontal: 16, paddingVertical: 10, borderRadius: 999 },
  heroCard: { padding: 22, borderWidth: 1, borderRadius: 28, gap: 8 },
  cardLabel: { fontSize: 14, fontWeight: '800' },
  heroPercent: { fontSize: 48, fontWeight: '800' },
  decision: { fontWeight: '700', lineHeight: 21 },
  statsRow: { flexDirection: 'row', gap: 14 },
  statCard: {
    flex: 1,
    padding: 18,
    borderWidth: 1,
    borderRadius: 24,
    gap: 4,
  },
  statValue: { fontSize: 32, fontWeight: '800' },
  quickActions: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  quickButton: { paddingHorizontal: 16, paddingVertical: 12, borderRadius: 999 },
  sectionTitle: { fontSize: 22, fontWeight: '800' },
  options: { gap: 14 },
  card: { padding: 20, borderWidth: 1, borderRadius: 24, gap: 6 },
  cardHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
  },
  cardTitle: { fontSize: 19, fontWeight: '700' },
  settingsButton: { paddingVertical: 14, borderRadius: 999, alignItems: 'center' },
  privacy: { textAlign: 'center', fontSize: 13 },
});

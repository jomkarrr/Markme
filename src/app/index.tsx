import { useFocusEffect, useRouter } from 'expo-router';
import { useCallback, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';

import {
  AppIcon,
  Callout,
  Card,
  Chip,
  EmptyState,
  IconBadge,
  ListRow,
  PillButton,
  ProgressRing,
  Screen,
  SectionTitle,
  StatCard,
  radii,
  spacing,
  toneColors,
  type IconName,
  type Tone,
} from '@/components/ui';
import {
  getAttendanceForDate,
  getSubjectAttendanceCounts,
  getTimetable,
  replaceTimetable,
  type SubjectAttendanceCounts,
} from '@/db/repository';
import { calculateAttendance, type AttendanceZone } from '@/domain/attendance';
import { demoTimetable } from '@/domain/demo-timetable';
import { refreshReminders } from '@/reminders/scheduler';
import type {
  AttendanceRecord,
  AttendanceStatus,
  CanonicalTimetable,
  SubjectKind,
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
    icon: 'spreadsheet',
    tone: 'success',
  },
  {
    id: 'pdf',
    title: 'Upload PDF',
    description: 'Text-based timetable PDF se import karo',
    icon: 'pdf',
    tone: 'danger',
  },
  {
    id: 'manual',
    title: 'Build manually',
    description: 'Subjects aur lectures khud add karo',
    icon: 'manual',
    tone: 'accent',
  },
  {
    id: 'demo',
    title: 'Try demo timetable',
    description: 'Sample timetable ke saath app explore karo',
    icon: 'demo',
    tone: 'warning',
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

function zoneTone(zone: AttendanceZone): Tone {
  if (zone === 'safe') return 'success';
  if (zone === 'danger') return 'danger';
  if (zone === 'careful') return 'warning';
  return 'neutral';
}

function kindTone(kind: SubjectKind | undefined): Tone {
  if (kind === 'lab') return 'lab';
  if (kind === 'project') return 'warning';
  if (kind === 'other') return 'neutral';
  return 'accent';
}

function kindIcon(kind: SubjectKind | undefined): IconName {
  if (kind === 'lab') return 'lab';
  if (kind === 'project') return 'bolt';
  return 'book';
}

function kindLabel(kind: SubjectKind | undefined): string {
  if (kind === 'lab') return 'Lab';
  if (kind === 'project') return 'Project';
  if (kind === 'other') return 'Class';
  return 'Theory';
}

function statusTone(status: AttendanceStatus): Tone {
  if (status === 'present') return 'success';
  if (status === 'absent') return 'danger';
  if (status === 'no-class') return 'warning';
  return 'neutral';
}

function statusLabel(status: AttendanceStatus): string {
  if (status === 'present') return 'Present';
  if (status === 'absent') return 'Absent';
  if (status === 'no-class') return 'No class';
  return 'Pending';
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
    () =>
      [...(timetable?.slots.filter((slot) => slot.day === canonicalDay(now)) ?? [])].sort(
        (a, b) => a.startMinute - b.startMinute,
      ),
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

  const statusBySlot = useMemo(
    () => new Map(todayRecords.map((record) => [record.slotId, record.status])),
    [todayRecords],
  );
  const subjectById = useMemo(
    () => new Map(timetable?.subjects.map((subject) => [subject.id, subject]) ?? []),
    [timetable],
  );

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

  const anyLoading = loadingDemo || loadingImport || loadingPdf;
  const hour = now.getHours();
  const greeting =
    hour < 12 ? 'Good morning' : hour < 17 ? 'Good afternoon' : 'Good evening';
  const dateLabel = now.toLocaleDateString('en-IN', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
  });
  const decision =
    overallSummary.zone === 'no-data'
      ? 'Mark today’s lectures to get your first decision.'
      : overallSummary.mustAttend > 0
        ? `Attend next ${overallSummary.mustAttend} lectures to recover.`
        : overallSummary.canSkip > 0
          ? `You can safely skip ${overallSummary.canSkip} lectures.`
          : 'Careful: do not skip the next lecture.';
  const heroTone = zoneTone(overallSummary.zone);
  const heroPct =
    overallSummary.percentage === null
      ? 0
      : Math.max(0, Math.min(100, overallSummary.percentage));

  const iconButton = (icon: IconName, label: string, onPress: () => void) => (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      style={({ pressed }) => [
        styles.iconButton,
        { backgroundColor: colors.surfaceContainer, opacity: pressed ? 0.72 : 1 },
      ]}>
      <AppIcon name={icon} size={21} />
    </Pressable>
  );

  const importOptions = (
    <View style={styles.stack}>
      {options.map((option) => {
        const loading =
          (option.id === 'demo' && loadingDemo) ||
          (option.id === 'excel' && loadingImport) ||
          (option.id === 'pdf' && loadingPdf);
        return (
          <ListRow
            key={option.id}
            icon={option.icon}
            tone={option.tone}
            title={
              hasTimetable && option.id === 'demo'
                ? 'Reset with demo timetable'
                : option.title
            }
            subtitle={option.description}
            disabled={anyLoading}
            onPress={() => handleOption(option.id, option.title)}
            trailing={
              loading ? (
                <ActivityIndicator color={colors.accent} />
              ) : (
                <AppIcon name="chevron" size={20} color={colors.textSecondary} />
              )
            }
          />
        );
      })}
    </View>
  );

  if (!timetable) {
    return (
      <Screen scroll={false}>
        <View style={styles.center}>
          <View style={[styles.brandMark, { backgroundColor: colors.primaryContainer }]}>
            <AppIcon name="check" size={30} color={colors.onPrimaryContainer} />
          </View>
          <ActivityIndicator color={colors.accent} />
        </View>
      </Screen>
    );
  }

  if (!hasTimetable) {
    return (
      <Screen>
        <View style={styles.onboardingHead}>
          <View style={styles.brandRow}>
            <View style={[styles.brandMark, { backgroundColor: colors.primaryContainer }]}>
              <AppIcon name="check" size={30} color={colors.onPrimaryContainer} />
            </View>
            <View style={styles.flexText}>
              <Text style={[styles.eyebrow, { color: colors.accent }]}>MARKME</Text>
              <Text style={[styles.caption, { color: colors.textSecondary }]}>
                Timetable in. Decision out.
              </Text>
            </View>
            {iconButton(isDark ? 'light' : 'dark', isDark ? 'Switch to light theme' : 'Switch to dark theme', () =>
              setThemeMode(isDark ? 'light' : 'dark'),
            )}
          </View>
          <Text style={[styles.headline, { color: colors.textPrimary }]}>
            Attendance,{'\n'}decided.
          </Text>
          <Text style={[styles.subtitle, { color: colors.textSecondary }]}>
            Any timetable format in. One clean timetable and attendance decision out.
          </Text>
        </View>

        <SectionTitle title="Add your timetable" subtitle="Pick whichever format you have" />
        {importOptions}

        <Callout
          icon="lock"
          tone="success"
          title="Private by design"
          message="No login needed. Excel/CSV and PDF are read on this device; your timetable stays here."
        />
        <ListRow
          icon="settings"
          tone="neutral"
          title="Appearance & settings"
          subtitle="Theme, target percentage and more"
          onPress={() => router.push('/settings')}
        />
        {pdfJob ? (
          <PdfImportWebView job={pdfJob} onSuccess={handlePdfSuccess} onError={handlePdfError} />
        ) : null}
      </Screen>
    );
  }

  return (
    <Screen>
      <View style={styles.header}>
        <View style={styles.flexText}>
          <Text style={[styles.eyebrow, { color: colors.accent }]}>
            {dateLabel.toUpperCase()}
          </Text>
          <Text style={[styles.greeting, { color: colors.textPrimary }]}>{greeting}</Text>
          <Text style={[styles.caption, { color: colors.textSecondary }]}>
            Your timetable and attendance decision, at a glance.
          </Text>
        </View>
        {iconButton(isDark ? 'light' : 'dark', isDark ? 'Switch to light theme' : 'Switch to dark theme', () =>
          setThemeMode(isDark ? 'light' : 'dark'),
        )}
        {iconButton('settings', 'Settings', () => router.push('/settings'))}
      </View>

      <Card
        style={[
          styles.hero,
          { backgroundColor: colors.primaryContainer, borderColor: 'transparent' },
        ]}>
        <View style={styles.heroRow}>
          <View style={styles.flexText}>
            <Text style={[styles.heroEyebrow, { color: colors.onPrimaryContainer }]}>
              OVERALL ATTENDANCE
            </Text>
            <Text style={[styles.heroDecision, { color: colors.onPrimaryContainer }]}>
              {decision}
            </Text>
            <Text style={[styles.heroMeta, { color: colors.onPrimaryContainer }]}>
              {overallSummary.present} present • {overallSummary.absent} absent • Target{' '}
              {defaultTargetPercent}%
            </Text>
          </View>
          <ProgressRing
            value={overallSummary.percentage}
            label="overall"
            tone={heroTone === 'neutral' ? 'accent' : heroTone}
            size={104}
            dark
          />
        </View>
        <View style={styles.heroTrack}>
          <View
            style={[
              styles.heroFill,
              {
                width: `${heroPct}%`,
                backgroundColor: toneColors(colors, heroTone).base,
              },
            ]}
          />
        </View>
        <View style={styles.heroFoot}>
          <Text style={[styles.heroMeta, { color: colors.onPrimaryContainer }]}>
            {formatPercent(overallSummary.percentage)} of marked lectures
          </Text>
          <Chip
            label={
              overallSummary.zone === 'no-data'
                ? 'No data yet'
                : overallSummary.mustAttend > 0
                  ? `Must attend ${overallSummary.mustAttend}`
                  : overallSummary.canSkip > 0
                    ? `Can skip ${overallSummary.canSkip}`
                    : 'Careful zone'
            }
            tone={heroTone}
            selected
          />
        </View>
      </Card>

      {nextLecture ? (
        <Card tone={kindTone(nextSubject?.kind)} style={styles.nextCard}>
          <View style={styles.nextRow}>
            <IconBadge icon={kindIcon(nextSubject?.kind)} tone={kindTone(nextSubject?.kind)} size={50} />
            <View style={styles.flexText}>
              <Text
                style={[
                  styles.eyebrow,
                  { color: toneColors(colors, kindTone(nextSubject?.kind)).onSubtle },
                ]}>
                NEXT LECTURE •{' '}
                {(nextLecture.dayOffset === 0
                  ? 'Today'
                  : nextLecture.dayOffset === 1
                    ? 'Tomorrow'
                    : nextLecture.date.toLocaleDateString('en-IN', { weekday: 'long' })
                ).toUpperCase()}
              </Text>
              <Text
                style={[
                  styles.nextTitle,
                  { color: toneColors(colors, kindTone(nextSubject?.kind)).onSubtle },
                ]}>
                {nextSubject?.name ?? 'Unknown subject'}
              </Text>
              <Text
                style={[
                  styles.caption,
                  { color: toneColors(colors, kindTone(nextSubject?.kind)).onSubtle },
                ]}>
                {formatTime(nextLecture.slot.startMinute)} –{' '}
                {formatTime(nextLecture.slot.endMinute)}
                {nextLecture.slot.room ? ` • ${nextLecture.slot.room}` : ''}
              </Text>
            </View>
            <Chip label={kindLabel(nextSubject?.kind)} tone={kindTone(nextSubject?.kind)} selected />
          </View>
        </Card>
      ) : (
        <EmptyState
          icon="calendar"
          title="No upcoming lecture"
          message="No upcoming lecture in this timetable."
        />
      )}

      {pendingCount > 0 ? (
        <Callout
          icon="pending"
          tone="warning"
          title={`${pendingCount} lecture${pendingCount === 1 ? '' : 's'} pending marking`}
          message="Mark today’s lectures so your decision stays accurate."
          action={
            <PillButton
              label="Mark"
              icon="check"
              onPress={() => router.push('/attendance')}
              style={styles.calloutAction}
            />
          }
        />
      ) : todaySlots.length > 0 ? (
        <Callout
          icon="success"
          tone="success"
          title="All of today is marked"
          message="Your attendance decision is up to date."
        />
      ) : null}

      <SectionTitle
        title="Today"
        subtitle={`${dateLabel} • ${todaySlots.length} lecture${todaySlots.length === 1 ? '' : 's'}`}
        action={
          <Chip label="Timetable" icon="timetable" onPress={() => router.push('/timetable')} />
        }
      />
      {todaySlots.length === 0 ? (
        <EmptyState
          icon="calendar"
          title="No lectures today"
          message="Enjoy the break — your next lecture is shown above."
        />
      ) : (
        <View style={styles.stack}>
          {todaySlots.map((slot) => {
            const subject = subjectById.get(slot.subjectId);
            const status = statusBySlot.get(slot.id) ?? 'pending';
            const tone = kindTone(subject?.kind);
            return (
              <Card key={slot.id} style={styles.timelineCard}>
                <View style={styles.timelineRow}>
                  <View style={styles.timeRail}>
                    <Text style={[styles.timeStart, { color: colors.textPrimary }]}>
                      {formatTime(slot.startMinute)}
                    </Text>
                    <View
                      style={[
                        styles.railLine,
                        { backgroundColor: toneColors(colors, tone).base },
                      ]}
                    />
                    <Text style={[styles.timeEnd, { color: colors.textSecondary }]}>
                      {formatTime(slot.endMinute)}
                    </Text>
                  </View>
                  <View style={styles.flexText}>
                    <Text style={[styles.rowTitle, { color: colors.textPrimary }]}>
                      {subject?.name ?? 'Unknown subject'}
                    </Text>
                    <Text style={[styles.caption, { color: colors.textSecondary }]}>
                      {[subject?.code, slot.room].filter(Boolean).join(' • ') || '—'}
                    </Text>
                    <View style={styles.chipRow}>
                      <Chip label={kindLabel(subject?.kind)} tone={tone} selected />
                      <Chip
                        label={statusLabel(status)}
                        tone={statusTone(status)}
                        selected={status !== 'pending'}
                      />
                    </View>
                  </View>
                </View>
              </Card>
            );
          })}
        </View>
      )}

      <View style={styles.statsRow}>
        <StatCard
          value={String(todaySlots.length)}
          label="Lectures today"
          icon="today"
          tone="accent"
        />
        <StatCard
          value={String(pendingCount)}
          label="Pending marking"
          icon="pending"
          tone={pendingCount > 0 ? 'warning' : 'success'}
        />
      </View>

      <SectionTitle title="Quick actions" />
      <View style={styles.quickGrid}>
        {(
          [
            { label: 'Mark attendance', route: '/attendance', icon: 'attendance', tone: 'success' },
            { label: 'What-if simulator', route: '/what-if', icon: 'calculator', tone: 'accent' },
            { label: 'Timetable', route: '/timetable', icon: 'timetable', tone: 'lab' },
            { label: 'Settings', route: '/settings', icon: 'settings', tone: 'neutral' },
          ] as const
        ).map((action) => (
          <Pressable
            key={action.route}
            accessibilityRole="button"
            onPress={() => router.push(action.route)}
            style={({ pressed }) => [
              styles.quickCard,
              {
                backgroundColor: colors.card,
                borderColor: isDark ? colors.border : 'transparent',
                opacity: pressed ? 0.8 : 1,
                transform: [{ scale: pressed ? 0.99 : 1 }],
              },
            ]}>
            <IconBadge icon={action.icon} tone={action.tone} size={42} />
            <Text style={[styles.quickLabel, { color: colors.textPrimary }]}>
              {action.label}
            </Text>
          </Pressable>
        ))}
      </View>

      <SectionTitle
        title="Manage timetable"
        subtitle="Replace or rebuild your current timetable"
      />
      {importOptions}

      <Callout
        icon="lock"
        tone="neutral"
        title="On this device only"
        message="No login needed. Excel/CSV and PDF are read on this device; your timetable stays here."
      />
      {pdfJob ? (
        <PdfImportWebView job={pdfJob} onSuccess={handlePdfSuccess} onError={handlePdfError} />
      ) : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: spacing.lg },
  flexText: { flex: 1, gap: 3, minWidth: 0 },
  caption: { fontSize: 12.5, lineHeight: 17 },
  eyebrow: { fontSize: 11, fontWeight: '800', letterSpacing: 1.1 },
  header: { flexDirection: 'row', alignItems: 'flex-start', gap: spacing.sm },
  greeting: { fontSize: 31, lineHeight: 36, fontWeight: '800', letterSpacing: -0.7 },
  iconButton: {
    width: 44,
    height: 44,
    borderRadius: radii.pill,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 2,
  },
  onboardingHead: { gap: spacing.md, paddingTop: spacing.xl },
  brandRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  brandMark: {
    width: 58,
    height: 58,
    borderRadius: 19,
    alignItems: 'center',
    justifyContent: 'center',
  },
  headline: { fontSize: 46, lineHeight: 50, fontWeight: '800', letterSpacing: -1.2 },
  subtitle: { fontSize: 16, lineHeight: 23 },
  stack: { gap: spacing.md },
  hero: { gap: spacing.lg },
  heroRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.lg },
  heroEyebrow: { fontSize: 11, fontWeight: '800', letterSpacing: 1.1, opacity: 0.72 },
  heroDecision: { fontSize: 23, lineHeight: 29, fontWeight: '800', letterSpacing: -0.4 },
  heroMeta: { fontSize: 13, lineHeight: 18, opacity: 0.82 },
  heroTrack: {
    height: 8,
    borderRadius: radii.pill,
    overflow: 'hidden',
    backgroundColor: 'rgba(255,255,255,0.18)',
  },
  heroFill: { height: '100%', borderRadius: radii.pill },
  heroFoot: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.md,
    flexWrap: 'wrap',
  },
  nextCard: { gap: spacing.sm },
  nextRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  nextTitle: { fontSize: 19, lineHeight: 24, fontWeight: '800' },
  calloutAction: { minHeight: 42, paddingVertical: 9, paddingHorizontal: 16, alignSelf: 'center' },
  timelineCard: { paddingVertical: 14 },
  timelineRow: { flexDirection: 'row', gap: spacing.lg },
  timeRail: { width: 74, alignItems: 'flex-start', gap: 4 },
  timeStart: { fontSize: 14, fontWeight: '800' },
  timeEnd: { fontSize: 12.5 },
  railLine: { width: 4, flex: 1, minHeight: 14, borderRadius: radii.pill, marginLeft: 2 },
  rowTitle: { fontSize: 16, lineHeight: 21, fontWeight: '800' },
  chipRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 4 },
  statsRow: { flexDirection: 'row', gap: spacing.md },
  quickGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.md },
  quickCard: {
    flexBasis: '47%',
    flexGrow: 1,
    borderRadius: radii.card,
    borderWidth: 1,
    padding: 16,
    gap: spacing.md,
  },
  quickLabel: { fontSize: 15, lineHeight: 20, fontWeight: '800' },
});

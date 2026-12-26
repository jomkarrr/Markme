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
  PillButton,
  ProgressBar,
  ProgressRing,
  Screen,
  ScreenHeader,
  SectionTitle,
  radii,
  spacing,
  toneColors,
  type IconName,
  type Tone,
} from '@/components/ui';
import {
  getAttendanceForDate,
  getCalendarEventsForDate,
  getSubjectAttendanceCounts,
  getTimetable,
  saveAttendance,
  type SubjectAttendanceCounts,
} from '@/db/repository';
import {
  calculateAttendance,
  type AttendanceSummary,
  type AttendanceZone,
} from '@/domain/attendance';
import type {
  AttendanceStatus,
  CalendarEvent,
  CanonicalTimetable,
  SubjectKind,
  TimetableSlot,
} from '@/domain/timetable';
import { refreshReminders } from '@/reminders/scheduler';
import { useDefaultsStore } from '@/store/defaults-store';
import { useTheme } from '@/theme/use-theme';
import {
  canonicalDay,
  formatPercent,
  formatTime,
  toDateKey,
} from '@/utils/date-time';

const statusOptions: {
  value: AttendanceStatus;
  label: string;
  icon: IconName;
  tone: Tone;
}[] = [
  { value: 'present', label: 'Present', icon: 'check', tone: 'success' },
  { value: 'absent', label: 'Absent', icon: 'close', tone: 'danger' },
  { value: 'no-class', label: 'No class', icon: 'pending', tone: 'warning' },
];

const zoneLabels: Record<AttendanceZone, string> = {
  'no-data': 'No data',
  safe: 'Safe',
  careful: 'Careful',
  danger: 'Danger',
};

function decisionText(summary: AttendanceSummary): string {
  if (summary.zone === 'no-data') return 'Mark lectures to see your decision.';
  if (summary.mustAttend > 0) {
    return `Attend next ${summary.mustAttend} lecture${summary.mustAttend === 1 ? '' : 's'} to recover.`;
  }
  if (summary.canSkip > 0) {
    return `You can safely skip ${summary.canSkip} lecture${summary.canSkip === 1 ? '' : 's'}.`;
  }
  return 'Do not skip the next lecture.';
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

export default function AttendanceScreen() {
  const router = useRouter();
  const { colors } = useTheme();
  const [selectedDate, setSelectedDate] = useState(() => new Date());
  const [timetable, setTimetable] = useState<CanonicalTimetable | null>(null);
  const [statusBySlot, setStatusBySlot] = useState<Record<string, AttendanceStatus>>({});
  const [counts, setCounts] = useState<SubjectAttendanceCounts[]>([]);
  const [dateEvents, setDateEvents] = useState<CalendarEvent[]>([]);
  const [savingSlotId, setSavingSlotId] = useState<string | null>(null);
  const defaultTargetPercent = useDefaultsStore(
    (state) => state.defaultTargetPercent,
  );

  const dateKey = toDateKey(selectedDate);
  const day = canonicalDay(selectedDate);
  const isToday = dateKey === toDateKey(new Date());

  const loadData = useCallback(async () => {
    const [loadedTimetable, records, loadedCounts, loadedEvents] = await Promise.all([
      getTimetable(),
      getAttendanceForDate(dateKey),
      getSubjectAttendanceCounts(),
      getCalendarEventsForDate(dateKey),
    ]);

    setTimetable(loadedTimetable);
    setStatusBySlot(
      Object.fromEntries(records.map((record) => [record.slotId, record.status])),
    );
    setCounts(loadedCounts);
    setDateEvents(loadedEvents);
  }, [dateKey]);

  const refreshCounts = useCallback(async () => {
    setCounts(await getSubjectAttendanceCounts());
  }, []);

  useFocusEffect(
    useCallback(() => {
      loadData().catch(() => {
        setTimetable({ version: 1, subjects: [], slots: [], warnings: [] });
        setCounts([]);
        setDateEvents([]);
      });
    }, [loadData]),
  );

  const todaySlots = useMemo(
    () =>
      [...(timetable?.slots.filter((slot) => slot.day === day) ?? [])].sort(
        (a, b) => a.startMinute - b.startMinute,
      ),
    [day, timetable],
  );

  const subjectById = useMemo(
    () => new Map(timetable?.subjects.map((subject) => [subject.id, subject]) ?? []),
    [timetable],
  );

  const countsBySubject = useMemo(
    () => new Map(counts.map((count) => [count.subjectId, count])),
    [counts],
  );

  const overallSummary = useMemo(() => {
    const present = counts.reduce((sum, count) => sum + count.present, 0);
    const absent = counts.reduce((sum, count) => sum + count.absent, 0);
    return calculateAttendance(present, absent, defaultTargetPercent);
  }, [counts, defaultTargetPercent]);

  function changeDate(days: number) {
    setSelectedDate((current) => {
      const next = new Date(current);
      next.setDate(next.getDate() + days);
      return next;
    });
  }

  async function markAttendance(slot: TimetableSlot, status: AttendanceStatus) {
    try {
      setSavingSlotId(slot.id);
      await saveAttendance(slot.id, slot.subjectId, dateKey, status);
      refreshReminders().catch(() => undefined);
      setStatusBySlot((current) => ({ ...current, [slot.id]: status }));
      await refreshCounts();
    } catch {
      Alert.alert('Attendance save nahi hui', 'Dobara try karo.');
    } finally {
      setSavingSlotId(null);
    }
  }

  async function markAllPresent() {
    try {
      setSavingSlotId('all');
      await Promise.all(
        todaySlots.map((slot) =>
          saveAttendance(slot.id, slot.subjectId, dateKey, 'present'),
        ),
      );
      refreshReminders().catch(() => undefined);
      setStatusBySlot((current) => ({
        ...current,
        ...Object.fromEntries(todaySlots.map((slot) => [slot.id, 'present' as const])),
      }));
      await refreshCounts();
    } catch {
      Alert.alert('Attendance save nahi hui', 'Dobara try karo.');
    } finally {
      setSavingSlotId(null);
    }
  }

  if (!timetable) {
    return (
      <Screen scroll={false}>
        <View style={styles.center}>
          <ActivityIndicator color={colors.accent} />
        </View>
      </Screen>
    );
  }

  const overallTone = zoneTone(overallSummary.zone);
  const heroPct =
    overallSummary.percentage === null
      ? 0
      : Math.max(0, Math.min(100, overallSummary.percentage));
  return (
    <Screen>
      <ScreenHeader
        eyebrow="MarkMe"
        title="Attendance"
        subtitle="Mark lectures and see exactly where you stand."
      />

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
              {decisionText(overallSummary)}
            </Text>
            <Text style={[styles.heroMeta, { color: colors.onPrimaryContainer }]}>
              {overallSummary.present} present • {overallSummary.absent} absent • Target{' '}
              {defaultTargetPercent}%
            </Text>
          </View>
          <ProgressRing
            value={overallSummary.percentage}
            label="overall"
            tone={overallTone === 'neutral' ? 'accent' : overallTone}
            size={104}
            dark
          />
        </View>
        <View style={styles.heroTrack}>
          <View
            style={[
              styles.heroFill,
              { width: `${heroPct}%`, backgroundColor: toneColors(colors, overallTone).base },
            ]}
          />
        </View>
        <View style={styles.heroFoot}>
          <Text style={[styles.heroMeta, { color: colors.onPrimaryContainer }]}>
            {formatPercent(overallSummary.percentage)} of marked lectures
          </Text>
          <Chip label={zoneLabels[overallSummary.zone]} tone={overallTone} selected />
        </View>
      </Card>

      <PillButton
        label="What-if simulator: bunk / attend karke dekho"
        icon="calculator"
        variant="accent"
        onPress={() => router.push('/what-if')}
      />

      {dateEvents.length > 0 ? (
        <View style={styles.stack}>
          {dateEvents.map((event) => {
            const blocked = event.type === 'holiday' || event.type === 'study-leave';
            return (
              <Callout
                key={event.id}
                icon="event"
                tone={blocked ? 'warning' : 'accent'}
                title={`${
                  event.type === 'holiday'
                    ? 'Holiday'
                    : event.type === 'study-leave'
                      ? 'Study leave'
                      : event.type === 'exam'
                        ? 'Exam'
                        : 'Event'
                }: ${event.title}`}
                message={
                  blocked
                    ? 'Ye no-class day hai. Is din ke purane records delete nahi hue hain, lekin jab tak ye calendar block hai, percentage me count nahi honge.'
                    : undefined
                }
              />
            );
          })}
        </View>
      ) : null}

      <Card style={styles.dateCard}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Previous day"
          onPress={() => changeDate(-1)}
          style={({ pressed }) => [
            styles.dateButton,
            { backgroundColor: colors.surfaceContainer, opacity: pressed ? 0.72 : 1 },
          ]}>
          <AppIcon name="back" size={20} />
        </Pressable>
        <View style={styles.dateTextWrap}>
          <View style={styles.dateTitleRow}>
            <AppIcon name="calendar" size={18} color={colors.accent} />
            <Text style={[styles.dateText, { color: colors.textPrimary }]}>
              {selectedDate.toLocaleDateString('en-IN', {
                weekday: 'long',
                day: 'numeric',
                month: 'short',
              })}
            </Text>
          </View>
          {isToday ? (
            <Chip label="Today" tone="accent" selected />
          ) : (
            <Chip label="Go to today" icon="today" onPress={() => setSelectedDate(new Date())} />
          )}
        </View>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Next day"
          onPress={() => changeDate(1)}
          style={({ pressed }) => [
            styles.dateButton,
            { backgroundColor: colors.surfaceContainer, opacity: pressed ? 0.72 : 1 },
          ]}>
          <AppIcon name="chevron" size={20} />
        </Pressable>
      </Card>

      <SectionTitle
        title="Lectures"
        subtitle={`${todaySlots.length} lecture${todaySlots.length === 1 ? '' : 's'} on this day`}
        action={
          todaySlots.length > 0 ? (
            <Chip
              label="Mark all present"
              icon="check"
              tone="success"
              selected
              disabled={savingSlotId !== null}
              onPress={markAllPresent}
            />
          ) : undefined
        }
      />

      {todaySlots.length === 0 ? (
        <EmptyState
          icon="calendar"
          title="No lectures"
          message="Is din timetable me koi lecture nahi hai."
        />
      ) : (
        <View style={styles.stack}>
          {todaySlots.map((slot) => {
            const subject = subjectById.get(slot.subjectId);
            const selectedStatus = statusBySlot[slot.id] ?? 'pending';
            const tone = kindTone(subject?.kind);
            return (
              <Card key={slot.id} style={styles.lectureCard}>
                <View style={styles.timelineRow}>
                  <View style={styles.timeRail}>
                    <Text style={[styles.timeStart, { color: colors.textPrimary }]}>
                      {formatTime(slot.startMinute)}
                    </Text>
                    <View
                      style={[styles.railLine, { backgroundColor: toneColors(colors, tone).base }]}
                    />
                    <Text style={[styles.timeEnd, { color: colors.textSecondary }]}>
                      {formatTime(slot.endMinute)}
                    </Text>
                  </View>
                  <View style={styles.flexText}>
                    <View style={styles.lectureHead}>
                      <Text style={[styles.rowTitle, styles.flexText, { color: colors.textPrimary }]}>
                        {subject?.name ?? 'Unknown subject'}
                      </Text>
                      {savingSlotId === slot.id ? (
                        <ActivityIndicator color={colors.accent} />
                      ) : null}
                    </View>
                    <Text style={[styles.caption, { color: colors.textSecondary }]}>
                      {[subject?.code, slot.room].filter(Boolean).join(' • ') || '—'}
                    </Text>
                    <View style={styles.chipRow}>
                      <Chip label={kindLabel(subject?.kind)} tone={tone} selected />
                      <Chip
                        label={
                          selectedStatus === 'pending'
                            ? 'Pending'
                            : selectedStatus === 'present'
                              ? 'Present'
                              : selectedStatus === 'absent'
                                ? 'Absent'
                                : 'No class'
                        }
                        tone={
                          selectedStatus === 'present'
                            ? 'success'
                            : selectedStatus === 'absent'
                              ? 'danger'
                              : selectedStatus === 'no-class'
                                ? 'warning'
                                : 'neutral'
                        }
                        selected={selectedStatus !== 'pending'}
                      />
                    </View>
                  </View>
                </View>

                <View
                  style={[styles.segmented, { backgroundColor: colors.surfaceContainer }]}>
                  {statusOptions.map((option) => {
                    const selected = selectedStatus === option.value;
                    const toneValue = toneColors(colors, option.tone);
                    return (
                      <Pressable
                        key={option.value}
                        accessibilityRole="button"
                        accessibilityState={{ selected, disabled: savingSlotId !== null }}
                        disabled={savingSlotId !== null}
                        onPress={() => markAttendance(slot, option.value)}
                        style={({ pressed }) => [
                          styles.segment,
                          {
                            backgroundColor: selected ? toneValue.subtle : 'transparent',
                            borderColor: selected ? toneValue.base : 'transparent',
                            opacity: savingSlotId !== null ? 0.6 : pressed ? 0.78 : 1,
                          },
                        ]}>
                        <AppIcon
                          name={option.icon}
                          size={16}
                          color={selected ? toneValue.base : colors.textSecondary}
                        />
                        <Text
                          style={[
                            styles.segmentLabel,
                            { color: selected ? toneValue.onSubtle : colors.textSecondary },
                          ]}>
                          {option.label}
                        </Text>
                      </Pressable>
                    );
                  })}
                </View>
              </Card>
            );
          })}
        </View>
      )}

      {timetable.subjects.length > 0 ? (
        <>
          <SectionTitle
            title="Subject summary"
            subtitle="Per-subject standing against each target"
          />
          <View style={styles.stack}>
            {timetable.subjects.map((subject) => {
              const count = countsBySubject.get(subject.id);
              const summary = calculateAttendance(
                count?.present ?? 0,
                count?.absent ?? 0,
                subject.targetPercent,
              );
              const tone = zoneTone(summary.zone);
              return (
                <Card key={subject.id} style={styles.subjectCard}>
                  <View style={styles.subjectHead}>
                    <IconBadge icon={kindIcon(subject.kind)} tone={kindTone(subject.kind)} size={44} />
                    <View style={styles.flexText}>
                      <Text style={[styles.rowTitle, { color: colors.textPrimary }]}>
                        {subject.name}
                      </Text>
                      <Text style={[styles.caption, { color: colors.textSecondary }]}>
                        {subject.code} • Target {subject.targetPercent}% •{' '}
                        {kindLabel(subject.kind)}
                      </Text>
                    </View>
                    <Chip
                      label={formatPercent(summary.percentage)}
                      tone={tone}
                      selected
                    />
                  </View>
                  <ProgressBar value={summary.percentage} tone={tone} />
                  <View style={styles.subjectFoot}>
                    <Text style={[styles.caption, { color: colors.textSecondary }]}>
                      {summary.present} present • {summary.absent} absent
                    </Text>
                    <Chip label={zoneLabels[summary.zone]} tone={tone} selected />
                  </View>
                  <Text style={[styles.decision, { color: colors.textPrimary }]}>
                    {decisionText(summary)}
                  </Text>
                </Card>
              );
            })}
          </View>
        </>
      ) : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  flexText: { flex: 1, gap: 3, minWidth: 0 },
  caption: { fontSize: 12.5, lineHeight: 17 },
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
  dateCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    paddingVertical: 14,
  },
  dateButton: {
    width: 44,
    height: 44,
    borderRadius: radii.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  dateTextWrap: { flex: 1, alignItems: 'center', gap: 6 },
  dateTitleRow: { flexDirection: 'row', alignItems: 'center', gap: 7 },
  dateText: { fontSize: 17, fontWeight: '800', textAlign: 'center' },
  lectureCard: { gap: spacing.lg },
  timelineRow: { flexDirection: 'row', gap: spacing.lg },
  timeRail: { width: 74, alignItems: 'flex-start', gap: 4 },
  timeStart: { fontSize: 14, fontWeight: '800' },
  timeEnd: { fontSize: 12.5 },
  railLine: { width: 4, flex: 1, minHeight: 14, borderRadius: radii.pill, marginLeft: 2 },
  lectureHead: { flexDirection: 'row', alignItems: 'flex-start', gap: spacing.sm },
  rowTitle: { fontSize: 16, lineHeight: 21, fontWeight: '800' },
  chipRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 4 },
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
    borderWidth: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
    paddingHorizontal: 6,
  },
  segmentLabel: { fontSize: 13.5, fontWeight: '800' },
  subjectCard: { gap: spacing.md },
  subjectHead: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  subjectFoot: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.md,
    flexWrap: 'wrap',
  },
  decision: { fontWeight: '700', lineHeight: 21 },
});

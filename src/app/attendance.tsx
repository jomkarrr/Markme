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

const statusOptions: { value: AttendanceStatus; label: string }[] = [
  { value: 'present', label: 'Present' },
  { value: 'absent', label: 'Absent' },
  { value: 'no-class', label: 'No class' },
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
    () => timetable?.slots.filter((slot) => slot.day === day) ?? [],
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

  function statusColors(status: AttendanceStatus, selected: boolean) {
    if (!selected) {
      return { backgroundColor: colors.surfaceContainer, color: colors.textPrimary };
    }
    if (status === 'present') {
      return { backgroundColor: colors.successSubtle, color: colors.onSuccessSubtle };
    }
    if (status === 'absent') {
      return { backgroundColor: colors.dangerSubtle, color: colors.onDangerSubtle };
    }
    return { backgroundColor: colors.warningSubtle, color: colors.onWarningSubtle };
  }

  function zoneColors(zone: AttendanceZone) {
    if (zone === 'safe') {
      return { backgroundColor: colors.successSubtle, color: colors.onSuccessSubtle };
    }
    if (zone === 'danger') {
      return { backgroundColor: colors.dangerSubtle, color: colors.onDangerSubtle };
    }
    if (zone === 'careful') {
      return { backgroundColor: colors.warningSubtle, color: colors.onWarningSubtle };
    }
    return { backgroundColor: colors.surfaceContainer, color: colors.textSecondary };
  }

  if (!timetable) {
    return (
      <SafeAreaView style={[styles.center, { backgroundColor: colors.background }]}>
        <ActivityIndicator color={colors.accent} />
      </SafeAreaView>
    );
  }

  const overallZone = zoneColors(overallSummary.zone);

  return (
    <SafeAreaView style={[styles.safeArea, { backgroundColor: colors.background }]}>
      <ScrollView contentContainerStyle={styles.container}>
        <Text style={[styles.title, { color: colors.textPrimary }]}>Attendance</Text>

        <View
          style={[
            styles.summaryCard,
            { backgroundColor: colors.card, borderColor: colors.border },
          ]}>
          <View style={styles.summaryHeader}>
            <View>
              <Text style={[styles.summaryLabel, { color: colors.textSecondary }]}>
                Overall attendance
              </Text>
              <Text style={[styles.summaryPercent, { color: colors.textPrimary }]}>
                {formatPercent(overallSummary.percentage)}
              </Text>
            </View>
            <View style={[styles.zoneBadge, { backgroundColor: overallZone.backgroundColor }]}>
              <Text style={{ color: overallZone.color, fontWeight: '800' }}>
                {zoneLabels[overallSummary.zone]}
              </Text>
            </View>
          </View>
          <Text style={{ color: colors.textSecondary }}>
            {overallSummary.present} present • {overallSummary.absent} absent • Target{' '}
            {defaultTargetPercent}%
          </Text>
          <Text style={[styles.decision, { color: colors.textPrimary }]}>
            {decisionText(overallSummary)}
          </Text>
        </View>

        <Pressable
          onPress={() => router.push('/what-if')}
          style={[styles.whatIfButton, { backgroundColor: colors.accentSubtle }]}>
          <Text style={{ color: colors.onAccentSubtle, fontWeight: '800' }}>
            What-if simulator: bunk / attend karke dekho
          </Text>
        </Pressable>

        {dateEvents.length > 0 ? (
          <View
            style={[
              styles.eventBanner,
              {
                backgroundColor: dateEvents.some(
                  (event) => event.type === 'holiday' || event.type === 'study-leave',
                )
                  ? colors.warningSubtle
                  : colors.accentSubtle,
                borderColor: colors.border,
              },
            ]}>
            {dateEvents.map((event) => (
              <Text
                key={event.id}
                style={{
                  color:
                    event.type === 'holiday' || event.type === 'study-leave'
                      ? colors.onWarningSubtle
                      : colors.onAccentSubtle,
                  fontWeight: '800',
                }}>
                {event.type === 'holiday'
                  ? 'Holiday'
                  : event.type === 'study-leave'
                    ? 'Study leave'
                    : event.type === 'exam'
                      ? 'Exam'
                      : 'Event'}
                : {event.title}
              </Text>
            ))}
            {dateEvents.some(
              (event) => event.type === 'holiday' || event.type === 'study-leave',
            ) ? (
              <Text style={{ color: colors.onWarningSubtle }}>
                Ye no-class day hai. Is din ke purane records delete nahi hue hain, lekin
                jab tak ye calendar block hai, percentage me count nahi honge.
              </Text>
            ) : null}
          </View>
        ) : null}

        <View style={styles.dateRow}>
          <Pressable
            onPress={() => changeDate(-1)}
            style={[styles.dateButton, { backgroundColor: colors.surfaceContainer }]}>
            <Text style={{ color: colors.textPrimary, fontWeight: '700' }}>‹</Text>
          </Pressable>
          <Text style={[styles.dateText, { color: colors.textPrimary }]}>
            {selectedDate.toLocaleDateString('en-IN', {
              weekday: 'long',
              day: 'numeric',
              month: 'short',
            })}
          </Text>
          <Pressable
            onPress={() => changeDate(1)}
            style={[styles.dateButton, { backgroundColor: colors.surfaceContainer }]}>
            <Text style={{ color: colors.textPrimary, fontWeight: '700' }}>›</Text>
          </Pressable>
        </View>

        {todaySlots.length > 0 ? (
          <Pressable
            disabled={savingSlotId !== null}
            onPress={markAllPresent}
            style={[styles.allPresentButton, { backgroundColor: colors.primary }]}>
            <Text style={{ color: colors.onPrimary, fontWeight: '700' }}>
              Mark all present
            </Text>
          </Pressable>
        ) : null}

        {todaySlots.length === 0 ? (
          <View
            style={[
              styles.emptyCard,
              { backgroundColor: colors.card, borderColor: colors.border },
            ]}>
            <Text style={[styles.emptyTitle, { color: colors.textPrimary }]}>
              No lectures
            </Text>
            <Text style={{ color: colors.textSecondary }}>
              Is din timetable me koi lecture nahi hai.
            </Text>
          </View>
        ) : (
          todaySlots.map((slot) => {
            const subject = subjectById.get(slot.subjectId);
            const selectedStatus = statusBySlot[slot.id] ?? 'pending';

            return (
              <View
                key={slot.id}
                style={[
                  styles.card,
                  { backgroundColor: colors.card, borderColor: colors.border },
                ]}>
                <Text style={[styles.subject, { color: colors.textPrimary }]}>
                  {subject?.name ?? 'Unknown subject'}
                </Text>
                <Text style={{ color: colors.textSecondary }}>
                  {formatTime(slot.startMinute)} – {formatTime(slot.endMinute)}
                  {'  •  '}
                  {slot.room}
                  {'  •  '}
                  {selectedStatus === 'pending' ? 'Pending' : selectedStatus}
                </Text>
                <View style={styles.statusRow}>
                  {statusOptions.map((option) => {
                    const selected = selectedStatus === option.value;
                    const buttonColors = statusColors(option.value, selected);
                    return (
                      <Pressable
                        key={option.value}
                        disabled={savingSlotId !== null}
                        onPress={() => markAttendance(slot, option.value)}
                        style={[
                          styles.statusButton,
                          { backgroundColor: buttonColors.backgroundColor },
                        ]}>
                        <Text style={{ color: buttonColors.color, fontWeight: '700' }}>
                          {option.label}
                        </Text>
                      </Pressable>
                    );
                  })}
                </View>
              </View>
            );
          })
        )}

        {timetable.subjects.length > 0 ? (
          <>
            <Text style={[styles.sectionTitle, { color: colors.textPrimary }]}>
              Subject summary
            </Text>
            {timetable.subjects.map((subject) => {
              const count = countsBySubject.get(subject.id);
              const summary = calculateAttendance(
                count?.present ?? 0,
                count?.absent ?? 0,
                subject.targetPercent,
              );
              const badge = zoneColors(summary.zone);

              return (
                <View
                  key={subject.id}
                  style={[
                    styles.card,
                    { backgroundColor: colors.card, borderColor: colors.border },
                  ]}>
                  <View style={styles.summaryHeader}>
                    <View style={styles.subjectHeaderText}>
                      <Text style={[styles.subject, { color: colors.textPrimary }]}>
                        {subject.name}
                      </Text>
                      <Text style={{ color: colors.textSecondary }}>
                        {subject.code} • Target {subject.targetPercent}%
                      </Text>
                    </View>
                    <View style={[styles.zoneBadge, { backgroundColor: badge.backgroundColor }]}>
                      <Text style={{ color: badge.color, fontWeight: '800' }}>
                        {formatPercent(summary.percentage)}
                      </Text>
                    </View>
                  </View>
                  <Text style={{ color: colors.textSecondary }}>
                    {summary.present} present • {summary.absent} absent •{' '}
                    {zoneLabels[summary.zone]}
                  </Text>
                  <Text style={[styles.decision, { color: colors.textPrimary }]}>
                    {decisionText(summary)}
                  </Text>
                </View>
              );
            })}
          </>
        ) : null}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: { flex: 1 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  container: { padding: 24, paddingBottom: 120, gap: 18 },
  title: { fontSize: 34, fontWeight: '800' },
  sectionTitle: { fontSize: 22, fontWeight: '800', marginTop: 8 },
  summaryCard: { padding: 20, borderWidth: 1, borderRadius: 24, gap: 10 },
  summaryHeader: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: 12,
  },
  summaryLabel: { fontSize: 14, fontWeight: '700' },
  summaryPercent: { fontSize: 40, fontWeight: '800' },
  subjectHeaderText: { flex: 1, gap: 3 },
  zoneBadge: { paddingHorizontal: 12, paddingVertical: 7, borderRadius: 999 },
  decision: { fontWeight: '700', lineHeight: 21 },
  whatIfButton: {
    paddingVertical: 14,
    paddingHorizontal: 16,
    borderRadius: 999,
    alignItems: 'center',
  },
  eventBanner: { padding: 16, borderWidth: 1, borderRadius: 20, gap: 6 },
  dateRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  dateButton: {
    width: 42,
    height: 42,
    borderRadius: 999,
    alignItems: 'center',
    justifyContent: 'center',
  },
  dateText: { fontSize: 17, fontWeight: '700' },
  allPresentButton: {
    paddingVertical: 14,
    borderRadius: 999,
    alignItems: 'center',
  },
  emptyCard: { padding: 20, borderWidth: 1, borderRadius: 24, gap: 6 },
  emptyTitle: { fontSize: 20, fontWeight: '700' },
  card: { padding: 18, borderWidth: 1, borderRadius: 24, gap: 12 },
  subject: { fontSize: 18, fontWeight: '700' },
  statusRow: { flexDirection: 'row', gap: 8 },
  statusButton: {
    flex: 1,
    paddingVertical: 11,
    borderRadius: 999,
    alignItems: 'center',
  },
});

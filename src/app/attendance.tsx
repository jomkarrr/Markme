import { useFocusEffect } from 'expo-router';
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
  getTimetable,
  saveAttendance,
} from '@/db/repository';
import type {
  AttendanceStatus,
  CanonicalTimetable,
  TimetableSlot,
} from '@/domain/timetable';
import { useTheme } from '@/theme/use-theme';

const statusOptions: { value: AttendanceStatus; label: string }[] = [
  { value: 'present', label: 'Present' },
  { value: 'absent', label: 'Absent' },
  { value: 'no-class', label: 'No class' },
];

function toDateKey(date: Date) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function canonicalDay(date: Date) {
  return ((date.getDay() + 6) % 7) + 1;
}

function formatTime(minute: number) {
  const hours24 = Math.floor(minute / 60);
  const minutes = minute % 60;
  const period = hours24 >= 12 ? 'PM' : 'AM';
  const hours12 = hours24 % 12 || 12;
  return `${hours12}:${String(minutes).padStart(2, '0')} ${period}`;
}

export default function AttendanceScreen() {
  const { colors } = useTheme();
  const [selectedDate, setSelectedDate] = useState(() => new Date());
  const [timetable, setTimetable] = useState<CanonicalTimetable | null>(null);
  const [statusBySlot, setStatusBySlot] = useState<Record<string, AttendanceStatus>>({});
  const [savingSlotId, setSavingSlotId] = useState<string | null>(null);

  const dateKey = toDateKey(selectedDate);
  const day = canonicalDay(selectedDate);

  const loadData = useCallback(async () => {
    const [loadedTimetable, records] = await Promise.all([
      getTimetable(),
      getAttendanceForDate(dateKey),
    ]);

    setTimetable(loadedTimetable);
    setStatusBySlot(
      Object.fromEntries(records.map((record) => [record.slotId, record.status])),
    );
  }, [dateKey]);

  useFocusEffect(
    useCallback(() => {
      loadData().catch(() => {
        setTimetable({ version: 1, subjects: [], slots: [], warnings: [] });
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
      setStatusBySlot((current) => ({ ...current, [slot.id]: status }));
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
      setStatusBySlot((current) => ({
        ...current,
        ...Object.fromEntries(todaySlots.map((slot) => [slot.id, 'present' as const])),
      }));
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
        <Text style={[styles.title, { color: colors.textPrimary }]}>Attendance</Text>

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
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: { flex: 1 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  container: { padding: 24, paddingBottom: 120, gap: 18 },
  title: { fontSize: 34, fontWeight: '800' },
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
import { useFocusEffect } from 'expo-router';
import { useCallback, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import {
  deleteCalendarEvent,
  getCalendarEvents,
  getTimetable,
  saveCalendarEvent,
} from '@/db/repository';
import type {
  CalendarEvent,
  CalendarEventType,
  CanonicalTimetable,
} from '@/domain/timetable';
import { refreshReminders } from '@/reminders/scheduler';
import { useTheme } from '@/theme/use-theme';
import {
  DAY_SHORT,
  canonicalDay,
  dateFromKey,
  formatTime,
  isValidDateKey,
  toDateKey,
} from '@/utils/date-time';

const EVENT_TYPES: { value: CalendarEventType; label: string }[] = [
  { value: 'holiday', label: 'Holiday' },
  { value: 'exam', label: 'Exam' },
  { value: 'study-leave', label: 'Study leave' },
  { value: 'custom', label: 'Custom' },
];

const typeLabels: Record<CalendarEventType, string> = {
  holiday: 'Holiday',
  exam: 'Exam',
  'study-leave': 'Study leave',
  custom: 'Custom',
};

interface EventDraft {
  id: string | null;
  title: string;
  type: CalendarEventType;
  startDate: string;
  endDate: string;
  note: string;
}

function eventCoversDate(event: CalendarEvent, dateKey: string): boolean {
  return dateKey >= event.startDate && dateKey <= event.endDate;
}

function prettyDate(dateKey: string): string {
  const date = dateFromKey(dateKey);
  if (!date) return dateKey;
  return date.toLocaleDateString('en-IN', {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
}

export default function CalendarScreen() {
  const { colors } = useTheme();
  const todayKey = toDateKey(new Date());
  const [cursor, setCursor] = useState(() => {
    const now = new Date();
    return { year: now.getFullYear(), month: now.getMonth() };
  });
  const [selectedDate, setSelectedDate] = useState(todayKey);
  const [events, setEvents] = useState<CalendarEvent[] | null>(null);
  const [timetable, setTimetable] = useState<CanonicalTimetable | null>(null);
  const [draft, setDraft] = useState<EventDraft | null>(null);
  const [saving, setSaving] = useState(false);

  const loadData = useCallback(async () => {
    const [loadedEvents, loadedTimetable] = await Promise.all([
      getCalendarEvents(),
      getTimetable(),
    ]);
    setEvents(loadedEvents);
    setTimetable(loadedTimetable);
  }, []);

  useFocusEffect(
    useCallback(() => {
      loadData().catch(() => {
        setEvents([]);
        setTimetable({ version: 1, subjects: [], slots: [], warnings: [] });
      });
    }, [loadData]),
  );

  const monthCells = useMemo(() => {
    const first = new Date(cursor.year, cursor.month, 1);
    const daysInMonth = new Date(cursor.year, cursor.month + 1, 0).getDate();
    const leadingBlanks = canonicalDay(first) - 1;
    const cells: (string | null)[] = Array.from({ length: leadingBlanks }, () => null);
    for (let day = 1; day <= daysInMonth; day += 1) {
      cells.push(toDateKey(new Date(cursor.year, cursor.month, day)));
    }
    while (cells.length % 7 !== 0) cells.push(null);
    return cells;
  }, [cursor]);

  const selectedEvents = useMemo(
    () => (events ?? []).filter((event) => eventCoversDate(event, selectedDate)),
    [events, selectedDate],
  );

  const selectedLectures = useMemo(() => {
    const date = dateFromKey(selectedDate);
    if (!date || !timetable) return [];
    return timetable.slots
      .filter((slot) => slot.day === canonicalDay(date))
      .sort((a, b) => a.startMinute - b.startMinute);
  }, [selectedDate, timetable]);

  const subjectById = useMemo(
    () => new Map(timetable?.subjects.map((subject) => [subject.id, subject]) ?? []),
    [timetable],
  );

  const upcomingEvents = useMemo(
    () =>
      (events ?? [])
        .filter((event) => event.endDate >= todayKey)
        .sort((a, b) => a.startDate.localeCompare(b.startDate))
        .slice(0, 10),
    [events, todayKey],
  );

  const selectedNoClass = selectedEvents.some(
    (event) => event.type === 'holiday' || event.type === 'study-leave',
  );

  function changeMonth(offset: number) {
    setCursor((current) => {
      const next = new Date(current.year, current.month + offset, 1);
      return { year: next.getFullYear(), month: next.getMonth() };
    });
  }

  function startAdd() {
    setDraft({
      id: null,
      title: '',
      type: 'holiday',
      startDate: selectedDate,
      endDate: selectedDate,
      note: '',
    });
  }

  function startEdit(event: CalendarEvent) {
    setDraft({
      id: event.id,
      title: event.title,
      type: event.type,
      startDate: event.startDate,
      endDate: event.endDate,
      note: event.note,
    });
  }

  async function saveDraft() {
    if (!draft) return;
    if (!draft.title.trim()) {
      Alert.alert('Title required hai', 'Event ka naam likho, jaise Diwali holiday.');
      return;
    }
    if (!isValidDateKey(draft.startDate) || !isValidDateKey(draft.endDate)) {
      Alert.alert('Date check karo', 'Date YYYY-MM-DD format me honi chahiye, jaise 2026-12-25.');
      return;
    }
    if (draft.endDate < draft.startDate) {
      Alert.alert('Date check karo', 'End date start date se pehle nahi ho sakti.');
      return;
    }
    try {
      setSaving(true);
      await saveCalendarEvent({
        id:
          draft.id ??
          `event_${Date.now()}_${draft.title.trim().toLowerCase().replace(/[^a-z0-9]+/g, '_')}`,
        title: draft.title.trim(),
        type: draft.type,
        startDate: draft.startDate,
        endDate: draft.endDate,
        note: draft.note.trim(),
      });
      refreshReminders().catch(() => undefined);
      setSelectedDate(draft.startDate);
      const start = dateFromKey(draft.startDate);
      if (start) setCursor({ year: start.getFullYear(), month: start.getMonth() });
      setDraft(null);
      await loadData();
    } catch {
      Alert.alert('Event save nahi hua', 'Dobara try karo.');
    } finally {
      setSaving(false);
    }
  }

  function confirmDelete(event: CalendarEvent) {
    Alert.alert('Delete event?', `"${event.title}" calendar se remove ho jayega.`, [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: async () => {
          try {
            await deleteCalendarEvent(event.id);
            refreshReminders().catch(() => undefined);
            if (draft?.id === event.id) setDraft(null);
            await loadData();
          } catch {
            Alert.alert('Event delete nahi hua', 'Dobara try karo.');
          }
        },
      },
    ]);
  }

  function typeColors(type: CalendarEventType) {
    if (type === 'holiday') {
      return { backgroundColor: colors.successSubtle, color: colors.onSuccessSubtle, dot: colors.success };
    }
    if (type === 'exam') {
      return { backgroundColor: colors.dangerSubtle, color: colors.onDangerSubtle, dot: colors.danger };
    }
    if (type === 'study-leave') {
      return { backgroundColor: colors.warningSubtle, color: colors.onWarningSubtle, dot: colors.warning };
    }
    return { backgroundColor: colors.accentSubtle, color: colors.onAccentSubtle, dot: colors.accent };
  }

  const inputStyle = [
    styles.input,
    {
      backgroundColor: colors.surfaceLow,
      borderColor: colors.border,
      color: colors.textPrimary,
    },
  ];

  if (!events || !timetable) {
    return (
      <SafeAreaView style={[styles.center, { backgroundColor: colors.background }]}>
        <ActivityIndicator color={colors.accent} />
      </SafeAreaView>
    );
  }

  const monthLabel = new Date(cursor.year, cursor.month, 1).toLocaleDateString('en-IN', {
    month: 'long',
    year: 'numeric',
  });

  return (
    <SafeAreaView style={[styles.safeArea, { backgroundColor: colors.background }]}>
      <ScrollView contentContainerStyle={styles.container} keyboardShouldPersistTaps="handled">
        <Text style={[styles.title, { color: colors.textPrimary }]}>Calendar</Text>
        <Text style={{ color: colors.textSecondary }}>
          Holidays aur study leave attendance percentage se excluded rahenge; purane records
          delete nahi honge.
        </Text>

        <View
          style={[styles.card, { backgroundColor: colors.card, borderColor: colors.border }]}>
          <View style={styles.monthHeader}>
            <Pressable
              onPress={() => changeMonth(-1)}
              style={[styles.navButton, { backgroundColor: colors.surfaceContainer }]}>
              <Text style={{ color: colors.textPrimary, fontWeight: '800' }}>‹</Text>
            </Pressable>
            <Text style={[styles.monthLabel, { color: colors.textPrimary }]}>{monthLabel}</Text>
            <Pressable
              onPress={() => changeMonth(1)}
              style={[styles.navButton, { backgroundColor: colors.surfaceContainer }]}>
              <Text style={{ color: colors.textPrimary, fontWeight: '800' }}>›</Text>
            </Pressable>
          </View>

          <View style={styles.weekRow}>
            {DAY_SHORT.map((dayName) => (
              <Text
                key={dayName}
                style={[styles.weekLabel, { color: colors.textSecondary }]}>
                {dayName}
              </Text>
            ))}
          </View>

          <View style={styles.grid}>
            {monthCells.map((dateKey, index) => {
              if (!dateKey) return <View key={`blank-${index}`} style={styles.dayCell} />;
              const dayEvents = events.filter((event) => eventCoversDate(event, dateKey));
              const selected = dateKey === selectedDate;
              const isToday = dateKey === todayKey;
              return (
                <Pressable
                  key={dateKey}
                  onPress={() => setSelectedDate(dateKey)}
                  style={[
                    styles.dayCell,
                    styles.dayButton,
                    {
                      backgroundColor: selected ? colors.accentSubtle : 'transparent',
                      borderColor: isToday ? colors.accent : 'transparent',
                    },
                  ]}>
                  <Text
                    style={{
                      color: selected ? colors.onAccentSubtle : colors.textPrimary,
                      fontWeight: selected || isToday ? '800' : '600',
                    }}>
                    {Number(dateKey.slice(8, 10))}
                  </Text>
                  <View style={styles.dotRow}>
                    {dayEvents.slice(0, 3).map((event) => (
                      <View
                        key={event.id}
                        style={[
                          styles.dot,
                          { backgroundColor: typeColors(event.type).dot },
                        ]}
                      />
                    ))}
                  </View>
                </Pressable>
              );
            })}
          </View>

          <Pressable
            onPress={() => {
              const now = new Date();
              setCursor({ year: now.getFullYear(), month: now.getMonth() });
              setSelectedDate(todayKey);
            }}
            style={[styles.todayButton, { backgroundColor: colors.surfaceContainer }]}>
            <Text style={{ color: colors.textPrimary, fontWeight: '800' }}>Go to today</Text>
          </Pressable>
        </View>

        <View
          style={[styles.card, { backgroundColor: colors.card, borderColor: colors.border }]}>
          <Text style={[styles.cardTitle, { color: colors.textPrimary }]}>
            {prettyDate(selectedDate)}
          </Text>
          <Text style={{ color: colors.textSecondary }}>
            {selectedLectures.length} lecture{selectedLectures.length === 1 ? '' : 's'} in
            timetable
            {selectedNoClass ? ' • Holiday / study leave: no-class day' : ''}
          </Text>
          {selectedLectures.map((slot) => (
            <Text key={slot.id} style={{ color: colors.textSecondary }}>
              • {subjectById.get(slot.subjectId)?.name ?? 'Unknown subject'} •{' '}
              {formatTime(slot.startMinute)} – {formatTime(slot.endMinute)} • {slot.room}
            </Text>
          ))}

          {selectedEvents.length === 0 ? (
            <Text style={{ color: colors.textSecondary }}>Is din koi calendar event nahi hai.</Text>
          ) : (
            selectedEvents.map((event) => {
              const badge = typeColors(event.type);
              return (
                <View
                  key={event.id}
                  style={[
                    styles.eventCard,
                    { backgroundColor: colors.surfaceLow, borderColor: colors.border },
                  ]}>
                  <View style={styles.eventHeader}>
                    <Text style={[styles.eventTitle, { color: colors.textPrimary }]}>
                      {event.title}
                    </Text>
                    <View style={[styles.badge, { backgroundColor: badge.backgroundColor }]}>
                      <Text style={{ color: badge.color, fontWeight: '800' }}>
                        {typeLabels[event.type]}
                      </Text>
                    </View>
                  </View>
                  <Text style={{ color: colors.textSecondary }}>
                    {prettyDate(event.startDate)}
                    {event.endDate !== event.startDate
                      ? ` – ${prettyDate(event.endDate)}`
                      : ''}
                  </Text>
                  {event.note ? (
                    <Text style={{ color: colors.textSecondary }}>{event.note}</Text>
                  ) : null}
                  <View style={styles.eventActions}>
                    <Pressable onPress={() => startEdit(event)}>
                      <Text style={{ color: colors.accent, fontWeight: '800' }}>Edit</Text>
                    </Pressable>
                    <Pressable onPress={() => confirmDelete(event)}>
                      <Text style={{ color: colors.danger, fontWeight: '800' }}>Delete</Text>
                    </Pressable>
                  </View>
                </View>
              );
            })
          )}

          {!draft ? (
            <Pressable
              onPress={startAdd}
              style={[styles.primaryButton, { backgroundColor: colors.primary }]}>
              <Text style={{ color: colors.onPrimary, fontWeight: '800' }}>
                + Add event on this date
              </Text>
            </Pressable>
          ) : null}
        </View>

        {draft ? (
          <View
            style={[styles.card, { backgroundColor: colors.card, borderColor: colors.border }]}>
            <Text style={[styles.cardTitle, { color: colors.textPrimary }]}>
              {draft.id ? 'Edit event' : 'Add event'}
            </Text>
            <TextInput
              value={draft.title}
              onChangeText={(title) => setDraft({ ...draft, title })}
              placeholder="Title, jaise Diwali holiday / CAT-1"
              placeholderTextColor={colors.textSecondary}
              style={inputStyle}
            />
            <View style={styles.chipRow}>
              {EVENT_TYPES.map((type) => {
                const selected = draft.type === type.value;
                return (
                  <Pressable
                    key={type.value}
                    onPress={() => setDraft({ ...draft, type: type.value })}
                    style={[
                      styles.chip,
                      {
                        backgroundColor: selected
                          ? colors.accentSubtle
                          : colors.surfaceContainer,
                      },
                    ]}>
                    <Text
                      style={{
                        color: selected ? colors.onAccentSubtle : colors.textPrimary,
                        fontWeight: '800',
                      }}>
                      {type.label}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
            <View style={styles.row}>
              <TextInput
                value={draft.startDate}
                onChangeText={(startDate) => setDraft({ ...draft, startDate })}
                placeholder="Start YYYY-MM-DD"
                placeholderTextColor={colors.textSecondary}
                style={[inputStyle, styles.flexInput]}
              />
              <TextInput
                value={draft.endDate}
                onChangeText={(endDate) => setDraft({ ...draft, endDate })}
                placeholder="End YYYY-MM-DD"
                placeholderTextColor={colors.textSecondary}
                style={[inputStyle, styles.flexInput]}
              />
            </View>
            <TextInput
              value={draft.note}
              onChangeText={(note) => setDraft({ ...draft, note })}
              placeholder="Note (optional)"
              placeholderTextColor={colors.textSecondary}
              multiline
              style={inputStyle}
            />
            <Text style={{ color: colors.textSecondary }}>
              Holiday / study leave wale din attendance percentage me count nahi honge.
            </Text>
            <View style={styles.actionRow}>
              <Pressable
                disabled={saving}
                onPress={() => setDraft(null)}
                style={[styles.cancelButton, { backgroundColor: colors.surfaceContainer }]}>
                <Text style={{ color: colors.textPrimary, fontWeight: '800' }}>Cancel</Text>
              </Pressable>
              <Pressable
                disabled={saving}
                onPress={saveDraft}
                style={[
                  styles.saveButton,
                  { backgroundColor: colors.primary, opacity: saving ? 0.7 : 1 },
                ]}>
                {saving ? (
                  <ActivityIndicator color={colors.onPrimary} />
                ) : (
                  <Text style={{ color: colors.onPrimary, fontWeight: '800' }}>Save event</Text>
                )}
              </Pressable>
            </View>
          </View>
        ) : null}

        <Text style={[styles.sectionTitle, { color: colors.textPrimary }]}>Upcoming</Text>
        {upcomingEvents.length === 0 ? (
          <Text style={{ color: colors.textSecondary }}>
            Koi upcoming holiday, exam ya event add nahi hai.
          </Text>
        ) : (
          upcomingEvents.map((event) => {
            const badge = typeColors(event.type);
            return (
              <Pressable
                key={event.id}
                onPress={() => {
                  setSelectedDate(event.startDate);
                  const start = dateFromKey(event.startDate);
                  if (start) setCursor({ year: start.getFullYear(), month: start.getMonth() });
                }}
                style={[
                  styles.card,
                  { backgroundColor: colors.card, borderColor: colors.border },
                ]}>
                <View style={styles.eventHeader}>
                  <Text style={[styles.eventTitle, { color: colors.textPrimary }]}>
                    {event.title}
                  </Text>
                  <View style={[styles.badge, { backgroundColor: badge.backgroundColor }]}>
                    <Text style={{ color: badge.color, fontWeight: '800' }}>
                      {typeLabels[event.type]}
                    </Text>
                  </View>
                </View>
                <Text style={{ color: colors.textSecondary }}>
                  {prettyDate(event.startDate)}
                  {event.endDate !== event.startDate ? ` – ${prettyDate(event.endDate)}` : ''}
                </Text>
              </Pressable>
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
  container: { padding: 24, paddingBottom: 120, gap: 16 },
  title: { fontSize: 34, fontWeight: '800' },
  sectionTitle: { fontSize: 22, fontWeight: '800', marginTop: 8 },
  card: { padding: 18, borderWidth: 1, borderRadius: 24, gap: 12 },
  cardTitle: { fontSize: 20, fontWeight: '800' },
  monthHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  monthLabel: { fontSize: 19, fontWeight: '800' },
  navButton: {
    width: 42,
    height: 42,
    borderRadius: 999,
    alignItems: 'center',
    justifyContent: 'center',
  },
  weekRow: { flexDirection: 'row' },
  weekLabel: { flex: 1, textAlign: 'center', fontWeight: '800', fontSize: 12 },
  grid: { flexDirection: 'row', flexWrap: 'wrap' },
  dayCell: { width: '14.2857%', minHeight: 48 },
  dayButton: {
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderRadius: 14,
    gap: 3,
  },
  dotRow: { flexDirection: 'row', gap: 3, minHeight: 6 },
  dot: { width: 6, height: 6, borderRadius: 999 },
  todayButton: {
    paddingVertical: 11,
    borderRadius: 999,
    alignItems: 'center',
  },
  eventCard: { padding: 14, borderWidth: 1, borderRadius: 18, gap: 6 },
  eventHeader: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: 12,
  },
  eventTitle: { flex: 1, fontSize: 17, fontWeight: '800' },
  badge: { paddingHorizontal: 10, paddingVertical: 6, borderRadius: 999 },
  eventActions: { flexDirection: 'row', gap: 22, marginTop: 4 },
  primaryButton: {
    paddingVertical: 14,
    borderRadius: 999,
    alignItems: 'center',
  },
  input: {
    borderWidth: 1,
    borderRadius: 14,
    paddingHorizontal: 14,
    paddingVertical: 12,
    fontSize: 16,
  },
  row: { flexDirection: 'row', gap: 10 },
  flexInput: { flex: 1 },
  chipRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: { paddingHorizontal: 14, paddingVertical: 10, borderRadius: 999 },
  actionRow: { flexDirection: 'row', gap: 12 },
  cancelButton: {
    flex: 1,
    paddingVertical: 14,
    borderRadius: 999,
    alignItems: 'center',
  },
  saveButton: {
    flex: 2,
    paddingVertical: 14,
    borderRadius: 999,
    alignItems: 'center',
  },
});

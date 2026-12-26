import { useFocusEffect } from 'expo-router';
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
  InputField,
  ListRow,
  PillButton,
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

const typeTones: Record<CalendarEventType, Tone> = {
  holiday: 'success',
  exam: 'danger',
  'study-leave': 'warning',
  custom: 'accent',
};

const typeIcons: Record<CalendarEventType, IconName> = {
  holiday: 'success',
  exam: 'book',
  'study-leave': 'clock',
  custom: 'event',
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

function dateBadgeParts(dateKey: string): { day: string; month: string } {
  const date = dateFromKey(dateKey);
  if (!date) return { day: dateKey.slice(8, 10), month: '' };
  return {
    day: String(date.getDate()),
    month: date.toLocaleDateString('en-IN', { month: 'short' }),
  };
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

  if (!events || !timetable) {
    return (
      <Screen scroll={false}>
        <View style={styles.loading}>
          <IconBadge icon="calendar" tone="accent" size={64} />
          <ActivityIndicator color={colors.accent} />
          <Text style={[styles.caption, { color: colors.textSecondary }]}>
            Calendar load ho raha hai…
          </Text>
        </View>
      </Screen>
    );
  }

  const monthLabel = new Date(cursor.year, cursor.month, 1).toLocaleDateString('en-IN', {
    month: 'long',
    year: 'numeric',
  });

  return (
    <Screen keyboard>
      <ScreenHeader
        eyebrow="Holidays • Exams • Leave"
        title="Calendar"
        subtitle="Holidays, exams aur study leave — attendance ke saath synced."
        action={
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Add event"
            onPress={startAdd}
            style={({ pressed }) => [
              styles.addButton,
              {
                backgroundColor: colors.primary,
                opacity: pressed ? 0.78 : 1,
                transform: [{ scale: pressed ? 0.96 : 1 }],
              },
            ]}>
            <AppIcon name="add" size={22} color={colors.onPrimary} />
          </Pressable>
        }
      />

      <Callout
        icon="info"
        tone="accent"
        title="No-class days attendance se bahar"
        message="Holidays aur study leave attendance percentage se excluded rahenge; purane records delete nahi honge."
      />

      {/* Month */}
      <Card>
        <View style={styles.monthHeader}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Previous month"
            onPress={() => changeMonth(-1)}
            style={({ pressed }) => [
              styles.navButton,
              { backgroundColor: colors.surfaceContainer, opacity: pressed ? 0.72 : 1 },
            ]}>
            <AppIcon name="back" size={19} />
          </Pressable>
          <View style={styles.monthTitleWrap}>
            <Text style={[styles.monthLabel, { color: colors.textPrimary }]}>{monthLabel}</Text>
            <Text style={[styles.caption, { color: colors.textSecondary }]}>
              Date tap karo, us din ka plan dekho
            </Text>
          </View>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Next month"
            onPress={() => changeMonth(1)}
            style={({ pressed }) => [
              styles.navButton,
              { backgroundColor: colors.surfaceContainer, opacity: pressed ? 0.72 : 1 },
            ]}>
            <AppIcon name="chevron" size={19} />
          </Pressable>
        </View>

        <View style={styles.weekRow}>
          {DAY_SHORT.map((dayName) => (
            <Text key={dayName} style={[styles.weekLabel, { color: colors.textSecondary }]}>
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
            const dayOfWeek = dateFromKey(dateKey)?.getDay();
            const isWeekend = dayOfWeek === 0 || dayOfWeek === 6;
            return (
              <Pressable
                key={dateKey}
                accessibilityRole="button"
                accessibilityState={{ selected }}
                accessibilityLabel={prettyDate(dateKey)}
                onPress={() => setSelectedDate(dateKey)}
                style={({ pressed }) => [
                  styles.dayCell,
                  { opacity: pressed ? 0.72 : 1 },
                ]}>
                <View
                  style={[
                    styles.dayInner,
                    {
                      backgroundColor: selected
                        ? colors.primaryContainer
                        : isToday
                          ? colors.accentSubtle
                          : 'transparent',
                      borderColor: isToday ? colors.accent : 'transparent',
                      borderWidth: isToday ? 2 : 0,
                    },
                  ]}>
                  <Text
                    style={[
                      styles.dayNumber,
                      {
                        color: selected
                          ? colors.onPrimaryContainer
                          : isToday
                            ? colors.onAccentSubtle
                            : isWeekend
                              ? colors.textSecondary
                              : colors.textPrimary,
                        fontWeight: selected || isToday ? '800' : '600',
                      },
                    ]}>
                    {Number(dateKey.slice(8, 10))}
                  </Text>
                  <View style={styles.dotRow}>
                    {dayEvents.slice(0, 3).map((event) => (
                      <View
                        key={event.id}
                        style={[
                          styles.dot,
                          {
                            backgroundColor: selected
                              ? colors.onPrimaryContainer
                              : toneColors(colors, typeTones[event.type]).base,
                          },
                        ]}
                      />
                    ))}
                  </View>
                </View>
              </Pressable>
            );
          })}
        </View>

        <View style={styles.legendRow}>
          {EVENT_TYPES.map((type) => (
            <Chip
              key={type.value}
              label={type.label}
              icon={typeIcons[type.value]}
              tone={typeTones[type.value]}
              selected
            />
          ))}
        </View>

        <PillButton
          label="Go to today"
          icon="today"
          variant="tonal"
          onPress={() => {
            const now = new Date();
            setCursor({ year: now.getFullYear(), month: now.getMonth() });
            setSelectedDate(todayKey);
          }}
        />
      </Card>

      {/* Selected date */}
      <Card>
        <View style={styles.cardHeaderRow}>
          <IconBadge
            icon={selectedNoClass ? 'success' : 'calendar'}
            tone={selectedNoClass ? 'success' : 'accent'}
            size={52}
          />
          <View style={styles.headerText}>
            <Text style={[styles.cardTitle, { color: colors.textPrimary }]}>
              {prettyDate(selectedDate)}
            </Text>
            <Text style={[styles.caption, { color: colors.textSecondary }]}>
              {selectedLectures.length} lecture{selectedLectures.length === 1 ? '' : 's'} in
              timetable
              {selectedNoClass ? ' • Holiday / study leave: no-class day' : ''}
            </Text>
          </View>
          {selectedDate === todayKey ? <Chip label="Today" tone="accent" selected /> : null}
        </View>

        {selectedNoClass ? (
          <Callout
            icon="success"
            tone="success"
            title="No-class day"
            message="Is din ke lectures attendance percentage me count nahi honge."
          />
        ) : null}

        {selectedLectures.length === 0 ? (
          <View style={[styles.insetRow, { backgroundColor: colors.surfaceLow }]}>
            <IconBadge icon="clock" tone="neutral" size={42} />
            <View style={styles.headerText}>
              <Text style={[styles.rowTitle, { color: colors.textPrimary }]}>
                Koi lecture nahi
              </Text>
              <Text style={[styles.caption, { color: colors.textSecondary }]}>
                Is din timetable me koi lecture scheduled nahi hai.
              </Text>
            </View>
          </View>
        ) : (
          <View>
            {selectedLectures.map((slot, index) => {
              const subject = subjectById.get(slot.subjectId);
              const isLab = subject?.kind === 'lab';
              const tone: Tone = isLab ? 'lab' : 'accent';
              const toneValue = toneColors(colors, tone);
              const isLast = index === selectedLectures.length - 1;
              return (
                <View key={slot.id} style={styles.timelineRow}>
                  <View style={styles.timelineTime}>
                    <Text style={[styles.timeStart, { color: colors.textPrimary }]}>
                      {formatTime(slot.startMinute)}
                    </Text>
                    <Text style={[styles.caption, { color: colors.textSecondary }]}>
                      {formatTime(slot.endMinute)}
                    </Text>
                  </View>
                  <View style={styles.timelineRail}>
                    <View
                      style={[
                        styles.timelineDot,
                        { backgroundColor: toneValue.base, borderColor: toneValue.subtle },
                      ]}
                    />
                    {!isLast ? (
                      <View
                        style={[styles.timelineLine, { backgroundColor: colors.surfaceHigh }]}
                      />
                    ) : null}
                  </View>
                  <View
                    style={[
                      styles.lectureCard,
                      { backgroundColor: colors.surfaceLow },
                      isLast && styles.lectureCardLast,
                    ]}>
                    <View style={styles.headerText}>
                      <Text style={[styles.rowTitle, { color: colors.textPrimary }]}>
                        {subject?.name ?? 'Unknown subject'}
                      </Text>
                      <View style={styles.metaRow}>
                        <AppIcon name="room" size={14} color={colors.textSecondary} />
                        <Text style={[styles.caption, { color: colors.textSecondary }]}>
                          {slot.room}
                        </Text>
                        <Text style={[styles.caption, { color: colors.textSecondary }]}>
                          • {formatTime(slot.startMinute)} – {formatTime(slot.endMinute)}
                        </Text>
                      </View>
                    </View>
                    <Chip
                      label={
                        subject?.kind === 'lab'
                          ? 'Lab'
                          : subject?.kind === 'project'
                            ? 'Project'
                            : subject?.kind === 'other'
                              ? 'Other'
                              : 'Theory'
                      }
                      icon={isLab ? 'lab' : 'book'}
                      tone={tone}
                      selected
                    />
                  </View>
                </View>
              );
            })}
          </View>
        )}

        {selectedEvents.length === 0 ? (
          <View style={[styles.insetRow, { backgroundColor: colors.surfaceLow }]}>
            <IconBadge icon="event" tone="neutral" size={42} />
            <View style={styles.headerText}>
              <Text style={[styles.rowTitle, { color: colors.textPrimary }]}>
                Koi event nahi
              </Text>
              <Text style={[styles.caption, { color: colors.textSecondary }]}>
                Is din koi calendar event nahi hai.
              </Text>
            </View>
          </View>
        ) : (
          selectedEvents.map((event) => {
            const tone = typeTones[event.type];
            const toneValue = toneColors(colors, tone);
            const badge = dateBadgeParts(event.startDate);
            return (
              <View
                key={event.id}
                style={[styles.eventCard, { backgroundColor: colors.surfaceLow }]}>
                <View style={styles.eventTopRow}>
                  <View
                    style={[styles.dateBadge, { backgroundColor: toneValue.subtle }]}>
                    <Text style={[styles.dateBadgeDay, { color: toneValue.onSubtle }]}>
                      {badge.day}
                    </Text>
                    <Text style={[styles.dateBadgeMonth, { color: toneValue.onSubtle }]}>
                      {badge.month}
                    </Text>
                  </View>
                  <View style={styles.headerText}>
                    <Text style={[styles.rowTitle, { color: colors.textPrimary }]}>
                      {event.title}
                    </Text>
                    <Text style={[styles.caption, { color: colors.textSecondary }]}>
                      {prettyDate(event.startDate)}
                      {event.endDate !== event.startDate
                        ? ` – ${prettyDate(event.endDate)}`
                        : ''}
                    </Text>
                    {event.note ? (
                      <Text style={[styles.body, { color: colors.textSecondary }]}>
                        {event.note}
                      </Text>
                    ) : null}
                  </View>
                  <Chip
                    label={typeLabels[event.type]}
                    icon={typeIcons[event.type]}
                    tone={tone}
                    selected
                  />
                </View>
                <View style={styles.eventActions}>
                  <Pressable
                    accessibilityRole="button"
                    onPress={() => startEdit(event)}
                    style={({ pressed }) => [
                      styles.smallAction,
                      {
                        backgroundColor: colors.surfaceContainer,
                        opacity: pressed ? 0.72 : 1,
                      },
                    ]}>
                    <AppIcon name="manual" size={15} color={colors.textPrimary} />
                    <Text style={[styles.smallActionLabel, { color: colors.textPrimary }]}>
                      Edit
                    </Text>
                  </Pressable>
                  <Pressable
                    accessibilityRole="button"
                    onPress={() => confirmDelete(event)}
                    style={({ pressed }) => [
                      styles.smallAction,
                      {
                        backgroundColor: colors.dangerSubtle,
                        opacity: pressed ? 0.72 : 1,
                      },
                    ]}>
                    <AppIcon name="trash" size={15} color={colors.onDangerSubtle} />
                    <Text style={[styles.smallActionLabel, { color: colors.onDangerSubtle }]}>
                      Delete
                    </Text>
                  </Pressable>
                </View>
              </View>
            );
          })
        )}

        {!draft ? (
          <PillButton label="Add event on this date" icon="add" onPress={startAdd} />
        ) : null}
      </Card>

      {/* Add / edit form */}
      {draft ? (
        <Card tone="accent">
          <View style={styles.cardHeaderRow}>
            <IconBadge icon="manual" tone="accent" size={52} />
            <View style={styles.headerText}>
              <Text style={[styles.cardTitle, { color: colors.onAccentSubtle }]}>
                {draft.id ? 'Edit event' : 'Add event'}
              </Text>
              <Text style={[styles.caption, { color: colors.onAccentSubtle }]}>
                {draft.id
                  ? 'Details update karke save karo.'
                  : `${prettyDate(selectedDate)} se start hoga — dates badal sakte ho.`}
              </Text>
            </View>
          </View>

          <InputField
            label="Title"
            value={draft.title}
            onChangeText={(title) => setDraft({ ...draft, title })}
            placeholder="Title, jaise Diwali holiday / CAT-1"
          />

          <View style={styles.fieldGroup}>
            <Text style={[styles.fieldLabel, { color: colors.onAccentSubtle }]}>Type</Text>
            <View style={styles.chipRow}>
              {EVENT_TYPES.map((type) => (
                <Chip
                  key={type.value}
                  label={type.label}
                  icon={typeIcons[type.value]}
                  tone={typeTones[type.value]}
                  selected={draft.type === type.value}
                  onPress={() => setDraft({ ...draft, type: type.value })}
                />
              ))}
            </View>
          </View>

          <View style={styles.dateRow}>
            <InputField
              label="Start date"
              value={draft.startDate}
              onChangeText={(startDate) => setDraft({ ...draft, startDate })}
              placeholder="Start YYYY-MM-DD"
            />
            <InputField
              label="End date"
              value={draft.endDate}
              onChangeText={(endDate) => setDraft({ ...draft, endDate })}
              placeholder="End YYYY-MM-DD"
            />
          </View>

          <InputField
            label="Note"
            value={draft.note}
            onChangeText={(note) => setDraft({ ...draft, note })}
            placeholder="Note (optional)"
            multiline
          />

          <Callout
            icon="info"
            tone="warning"
            title="Attendance par asar"
            message="Holiday / study leave wale din attendance percentage me count nahi honge."
          />

          <View style={styles.actionRow}>
            <PillButton
              label="Cancel"
              variant="tonal"
              disabled={saving}
              onPress={() => setDraft(null)}
              style={styles.cancelAction}
            />
            <PillButton
              label="Save event"
              icon="check"
              variant="accent"
              disabled={saving}
              loading={saving}
              onPress={saveDraft}
              style={styles.saveAction}
            />
          </View>
        </Card>
      ) : null}

      {/* Upcoming */}
      <SectionTitle
        title="Upcoming"
        subtitle="Aane wale holidays, exams aur events"
        action={
          upcomingEvents.length > 0 ? (
            <Chip label={`${upcomingEvents.length}`} icon="event" tone="accent" selected />
          ) : undefined
        }
      />
      {upcomingEvents.length === 0 ? (
        <EmptyState
          icon="calendar"
          tone="accent"
          title="Nothing upcoming"
          message="Koi upcoming holiday, exam ya event add nahi hai."
          actionLabel="Add event"
          onAction={startAdd}
        />
      ) : (
        <View style={styles.upcomingList}>
          {upcomingEvents.map((event) => {
            const tone = typeTones[event.type];
            const toneValue = toneColors(colors, tone);
            const badge = dateBadgeParts(event.startDate);
            return (
              <ListRow
                key={event.id}
                icon={typeIcons[event.type]}
                tone={tone}
                title={event.title}
                subtitle={`${typeLabels[event.type]} • ${prettyDate(event.startDate)}${
                  event.endDate !== event.startDate ? ` – ${prettyDate(event.endDate)}` : ''
                }`}
                trailing={
                  <View style={styles.trailingWrap}>
                    <View style={[styles.dateBadgeSmall, { backgroundColor: toneValue.subtle }]}>
                      <Text style={[styles.dateBadgeDaySmall, { color: toneValue.onSubtle }]}>
                        {badge.day}
                      </Text>
                      <Text style={[styles.dateBadgeMonthSmall, { color: toneValue.onSubtle }]}>
                        {badge.month}
                      </Text>
                    </View>
                    <AppIcon name="chevron" size={20} color={colors.textSecondary} />
                  </View>
                }
                onPress={() => {
                  setSelectedDate(event.startDate);
                  const start = dateFromKey(event.startDate);
                  if (start) setCursor({ year: start.getFullYear(), month: start.getMonth() });
                }}
              />
            );
          })}
        </View>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  loading: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.lg,
    paddingBottom: 96,
  },
  caption: { fontSize: 12.5, lineHeight: 17 },
  body: { fontSize: 14, lineHeight: 20 },
  addButton: {
    width: 52,
    height: 52,
    borderRadius: radii.pill,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 2,
  },
  monthHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
  },
  monthTitleWrap: { flex: 1, alignItems: 'center', gap: 2, minWidth: 0 },
  monthLabel: { fontSize: 21, lineHeight: 26, fontWeight: '800', letterSpacing: -0.4 },
  navButton: {
    width: 44,
    height: 44,
    borderRadius: radii.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  weekRow: { flexDirection: 'row' },
  weekLabel: {
    flex: 1,
    textAlign: 'center',
    fontWeight: '800',
    fontSize: 11,
    letterSpacing: 0.6,
  },
  grid: { flexDirection: 'row', flexWrap: 'wrap' },
  dayCell: { width: '14.2857%', minHeight: 54, padding: 2 },
  dayInner: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: radii.tile,
    gap: 3,
    paddingVertical: 5,
  },
  dayNumber: { fontSize: 15, lineHeight: 19 },
  dotRow: { flexDirection: 'row', gap: 3, minHeight: 6 },
  dot: { width: 6, height: 6, borderRadius: radii.pill },
  legendRow: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  cardHeaderRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  headerText: { flex: 1, gap: 3, minWidth: 0 },
  cardTitle: { fontSize: 20, lineHeight: 25, fontWeight: '800', letterSpacing: -0.35 },
  rowTitle: { fontSize: 16, lineHeight: 21, fontWeight: '800' },
  insetRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    borderRadius: radii.inset,
    padding: spacing.md,
  },
  timelineRow: { flexDirection: 'row', gap: spacing.sm },
  timelineTime: { width: 62, alignItems: 'flex-end', paddingTop: 12, gap: 1 },
  timeStart: { fontSize: 13, fontWeight: '800' },
  timelineRail: { width: 18, alignItems: 'center' },
  timelineDot: {
    width: 13,
    height: 13,
    borderRadius: radii.pill,
    borderWidth: 3,
    marginTop: 16,
  },
  timelineLine: { flex: 1, width: 2, borderRadius: radii.pill, marginVertical: 4 },
  lectureCard: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    borderRadius: radii.inset,
    padding: spacing.md,
    marginBottom: spacing.sm,
    minWidth: 0,
  },
  lectureCardLast: { marginBottom: 0 },
  metaRow: { flexDirection: 'row', alignItems: 'center', gap: 4, flexWrap: 'wrap' },
  eventCard: { borderRadius: radii.inset, padding: spacing.md, gap: spacing.md },
  eventTopRow: { flexDirection: 'row', alignItems: 'flex-start', gap: spacing.md },
  dateBadge: {
    width: 52,
    minHeight: 56,
    borderRadius: radii.tile,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 6,
  },
  dateBadgeDay: { fontSize: 20, lineHeight: 23, fontWeight: '800' },
  dateBadgeMonth: { fontSize: 11, fontWeight: '800', letterSpacing: 0.4 },
  eventActions: { flexDirection: 'row', gap: spacing.sm },
  smallAction: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    borderRadius: radii.pill,
    paddingHorizontal: 14,
    paddingVertical: 9,
  },
  smallActionLabel: { fontSize: 13, fontWeight: '800' },
  fieldGroup: { gap: 6 },
  fieldLabel: { fontSize: 12, fontWeight: '800', letterSpacing: 0.2 },
  chipRow: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  dateRow: { flexDirection: 'row', gap: spacing.md },
  actionRow: { flexDirection: 'row', gap: spacing.md },
  cancelAction: { flex: 1 },
  saveAction: { flex: 2 },
  upcomingList: { gap: 10 },
  trailingWrap: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  dateBadgeSmall: {
    width: 44,
    minHeight: 48,
    borderRadius: radii.chip,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 4,
  },
  dateBadgeDaySmall: { fontSize: 17, lineHeight: 20, fontWeight: '800' },
  dateBadgeMonthSmall: { fontSize: 10, fontWeight: '800', letterSpacing: 0.4 },
});

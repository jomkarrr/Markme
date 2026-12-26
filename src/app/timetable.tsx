import { useFocusEffect, useRouter } from 'expo-router';
import { useCallback, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';

import {
  Card,
  Chip,
  EmptyState,
  IconBadge,
  Screen,
  ScreenHeader,
  SectionTitle,
  StatCard,
  radii,
  spacing,
  toneColors,
  type IconName,
  type Tone,
} from '@/components/ui';
import { getTimetable } from '@/db/repository';
import type {
  CanonicalTimetable,
  SubjectKind,
  TimetableSlot,
} from '@/domain/timetable';
import { useTheme } from '@/theme/use-theme';
import { DAY_NAMES, DAY_SHORT, canonicalDay, formatTime } from '@/utils/date-time';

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

export default function TimetableScreen() {
  const router = useRouter();
  const { colors } = useTheme();
  const [timetable, setTimetable] = useState<CanonicalTimetable | null>(null);
  const [selectedDay, setSelectedDay] = useState(() => canonicalDay(new Date()));
  const today = canonicalDay(new Date());

  useFocusEffect(
    useCallback(() => {
      let active = true;

      getTimetable()
        .then((data) => {
          if (active) setTimetable(data);
        })
        .catch(() => {
          if (active) {
            setTimetable({ version: 1, subjects: [], slots: [], warnings: [] });
          }
        });

      return () => {
        active = false;
      };
    }, []),
  );

  const subjectById = useMemo(
    () => new Map(timetable?.subjects.map((subject) => [subject.id, subject]) ?? []),
    [timetable],
  );

  const slotsByDay = useMemo(() => {
    const grouped = new Map<number, TimetableSlot[]>();
    for (const slot of timetable?.slots ?? []) {
      const list = grouped.get(slot.day) ?? [];
      list.push(slot);
      grouped.set(slot.day, list);
    }
    for (const list of grouped.values()) {
      list.sort((a, b) => a.startMinute - b.startMinute);
    }
    return grouped;
  }, [timetable]);

  if (!timetable) {
    return (
      <Screen scroll={false}>
        <View style={styles.center}>
          <ActivityIndicator color={colors.accent} />
        </View>
      </Screen>
    );
  }

  const selectedSlots = slotsByDay.get(selectedDay) ?? [];
  const labCount = timetable.slots.filter(
    (slot) => subjectById.get(slot.subjectId)?.kind === 'lab',
  ).length;

  return (
    <Screen>
      <ScreenHeader
        eyebrow="MarkMe"
        title="Timetable"
        subtitle={
          timetable.slots.length === 0
            ? 'Your week, once you add a timetable.'
            : `${timetable.slots.length} lectures • ${timetable.subjects.length} subjects across your week.`
        }
      />

      {timetable.slots.length === 0 ? (
        <EmptyState
          icon="timetable"
          title="No timetable yet"
          message="Home se Excel, PDF, manual ya demo timetable add karo."
          actionLabel="Go to Home"
          onAction={() => router.push('/')}
        />
      ) : (
        <>
          <View style={styles.statsRow}>
            <StatCard
              value={String(timetable.slots.length)}
              label="Lectures / week"
              icon="calendar"
              tone="accent"
            />
            <StatCard
              value={String(timetable.subjects.length)}
              label="Subjects"
              icon="book"
              tone="success"
            />
            <StatCard value={String(labCount)} label="Labs / week" icon="lab" tone="lab" />
          </View>

          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.dayChips}>
            {DAY_SHORT.map((label, index) => {
              const day = index + 1;
              const count = slotsByDay.get(day)?.length ?? 0;
              return (
                <Chip
                  key={label}
                  label={`${label}${day === today ? ' •' : ''} · ${count}`}
                  selected={selectedDay === day}
                  onPress={() => setSelectedDay(day)}
                />
              );
            })}
          </ScrollView>

          <SectionTitle
            title={DAY_NAMES[selectedDay - 1]}
            subtitle={`${selectedSlots.length} lecture${selectedSlots.length === 1 ? '' : 's'}`}
            action={
              selectedDay === today ? (
                <Chip label="Today" icon="today" selected />
              ) : (
                <Chip label="Today" icon="today" onPress={() => setSelectedDay(today)} />
              )
            }
          />

          {selectedSlots.length === 0 ? (
            <EmptyState
              icon="calendar"
              title={`No lectures on ${DAY_NAMES[selectedDay - 1]}`}
              message="Is din timetable me koi lecture nahi hai. Dusra din select karo."
              tone="neutral"
            />
          ) : (
            <View style={styles.stack}>
              {selectedSlots.map((slot) => {
                const subject = subjectById.get(slot.subjectId);
                const tone = kindTone(subject?.kind);
                const isLab = subject?.kind === 'lab';
                return (
                  <Card
                    key={slot.id}
                    tone={isLab ? 'lab' : undefined}
                    style={styles.timelineCard}>
                    <View style={styles.timelineRow}>
                      <View style={styles.timeRail}>
                        <Text
                          style={[
                            styles.timeStart,
                            {
                              color: isLab
                                ? toneColors(colors, 'lab').onSubtle
                                : colors.textPrimary,
                            },
                          ]}>
                          {formatTime(slot.startMinute)}
                        </Text>
                        <View
                          style={[
                            styles.railLine,
                            { backgroundColor: toneColors(colors, tone).base },
                          ]}
                        />
                        <Text
                          style={[
                            styles.timeEnd,
                            {
                              color: isLab
                                ? toneColors(colors, 'lab').onSubtle
                                : colors.textSecondary,
                            },
                          ]}>
                          {formatTime(slot.endMinute)}
                        </Text>
                      </View>
                      <View style={styles.flexText}>
                        <View style={styles.slotHead}>
                          <IconBadge icon={kindIcon(subject?.kind)} tone={tone} size={40} />
                          <View style={styles.flexText}>
                            <Text
                              style={[
                                styles.rowTitle,
                                {
                                  color: isLab
                                    ? toneColors(colors, 'lab').onSubtle
                                    : colors.textPrimary,
                                },
                              ]}>
                              {subject?.name ?? 'Unknown subject'}
                            </Text>
                            <Text
                              style={[
                                styles.caption,
                                {
                                  color: isLab
                                    ? toneColors(colors, 'lab').onSubtle
                                    : colors.textSecondary,
                                },
                              ]}>
                              {[subject?.code, slot.room].filter(Boolean).join(' • ') || '—'}
                            </Text>
                          </View>
                        </View>
                        <View style={styles.chipRow}>
                          <Chip label={kindLabel(subject?.kind)} tone={tone} selected />
                          {slot.slotCode ? <Chip label={slot.slotCode} tone="neutral" /> : null}
                          {slot.group ? <Chip label={slot.group} tone="neutral" /> : null}
                          {slot.weekPattern !== 'every' ? (
                            <Chip
                              label={slot.weekPattern === 'odd' ? 'Odd weeks' : 'Even weeks'}
                              tone="warning"
                              selected
                            />
                          ) : null}
                        </View>
                      </View>
                    </View>
                  </Card>
                );
              })}
            </View>
          )}

        </>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  flexText: { flex: 1, gap: 3, minWidth: 0 },
  caption: { fontSize: 12.5, lineHeight: 17 },
  statsRow: { flexDirection: 'row', gap: spacing.md },
  dayChips: { gap: spacing.sm, paddingRight: spacing.lg },
  stack: { gap: spacing.md },
  timelineCard: { paddingVertical: 14 },
  timelineRow: { flexDirection: 'row', gap: spacing.lg },
  timeRail: { width: 74, alignItems: 'flex-start', gap: 4 },
  timeStart: { fontSize: 14, fontWeight: '800' },
  timeEnd: { fontSize: 12.5 },
  railLine: { width: 4, flex: 1, minHeight: 14, borderRadius: radii.pill, marginLeft: 2 },
  slotHead: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  rowTitle: { fontSize: 16, lineHeight: 21, fontWeight: '800' },
  chipRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 4 },
});

import { useRouter } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import { Alert, Pressable, StyleSheet, Text, View } from 'react-native';

import {
  AppIcon,
  Callout,
  Card,
  Chip,
  EmptyState,
  IconBadge,
  InputField,
  PillButton,
  ProgressBar,
  Screen,
  ScreenHeader,
  SectionTitle,
  spacing,
  type Tone,
} from '@/components/ui';
import { getTimetable, replaceTimetable } from '@/db/repository';
import {
  distinctGroups,
  filterSlotsByGroup,
  normalizeGroup,
  pruneSubjects,
} from '@/importer/group-filter';
import type { CanonicalTimetable, Subject, TimetableSlot } from '@/domain/timetable';
import { refreshReminders } from '@/reminders/scheduler';
import { useImportStore } from '@/store/import-store';
import { useTheme } from '@/theme/use-theme';
import { formatTime } from '@/utils/date-time';

const DAY_NAMES = [
  'Monday',
  'Tuesday',
  'Wednesday',
  'Thursday',
  'Friday',
  'Saturday',
  'Sunday',
];
const DAY_SHORT = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

interface EditableSlot extends TimetableSlot {
  startText: string;
  endText: string;
}

function minuteToText(minute: number): string {
  const hours = Math.floor(minute / 60);
  const minutes = minute % 60;
  return `${String(hours).padStart(2, '0')}:${String(minutes).padStart(2, '0')}`;
}

/** Accepts "9:00", "09:00" and "9:00 AM" style input. */
function textToMinute(text: string): number | null {
  const match = text.trim().match(/^(\d{1,2}):(\d{2})\s*(am|pm)?$/i);
  if (!match) return null;
  let hours = Number(match[1]);
  const minutes = Number(match[2]);
  const meridiem = match[3]?.toLowerCase();
  if (minutes > 59) return null;
  if (meridiem === 'pm' && hours < 12) hours += 12;
  if (meridiem === 'am' && hours === 12) hours = 0;
  if (hours > 23) return null;
  return hours * 60 + minutes;
}

export default function ImportPreviewScreen() {
  const router = useRouter();
  const { colors } = useTheme();
  const pending = useImportStore((state) => state.pending);
  const clearPending = useImportStore((state) => state.clearPending);

  const [subjects, setSubjects] = useState<Subject[]>(
    () => pending?.timetable.subjects ?? [],
  );
  const [slots, setSlots] = useState<EditableSlot[]>(() =>
    (pending?.timetable.slots ?? []).map((slot) => ({
      ...slot,
      startText: minuteToText(slot.startMinute),
      endText: minuteToText(slot.endMinute),
    })),
  );
  const [selectedGroup, setSelectedGroup] = useState<string | null>(null);
  const [hasExisting, setHasExisting] = useState(false);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    let active = true;
    getTimetable()
      .then((existing) => {
        if (active) setHasExisting(existing.slots.length > 0);
      })
      .catch(() => {
        if (active) setHasExisting(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const subjectById = useMemo(
    () => new Map(subjects.map((subject) => [subject.id, subject])),
    [subjects],
  );

  const groups = useMemo(() => distinctGroups(slots), [slots]);
  // If edits/removals make the selected group disappear, fall back to all.
  const effectiveGroup =
    selectedGroup && groups.some((group) => group.toLowerCase() === selectedGroup.toLowerCase())
      ? selectedGroup
      : null;
  const visibleSlots = useMemo(
    () => filterSlotsByGroup(slots, effectiveGroup),
    [slots, effectiveGroup],
  );
  const visibleSubjects = useMemo(
    () => pruneSubjects(subjects, visibleSlots),
    [subjects, visibleSlots],
  );

  const slotWarnings = useMemo(() => {
    const all = new Set<string>();
    visibleSlots.forEach((slot) =>
      slot.warnings.forEach((warning) => all.add(warning)),
    );
    return [...all];
  }, [visibleSlots]);

  if (!pending) {
    return (
      <Screen keyboard>
        <ScreenHeader
          eyebrow="Timetable import"
          title="Import preview"
          onBack={() => router.replace('/')}
        />
        <EmptyState
          icon="spreadsheet"
          title="No import waiting"
          message="Home se Excel / CSV timetable upload karo, phir preview yahan dikhega."
          actionLabel="Go to Home"
          onAction={() => router.replace('/')}
        />
      </Screen>
    );
  }

  const { meta } = pending;
  const pendingWarnings = pending.timetable.warnings;
  const adapterLabel =
    meta.adapter === 'grid'
      ? 'Grid timetable'
      : meta.adapter === 'list'
        ? 'Subject list'
        : 'Unknown format';
  const confidencePercent = Math.round(meta.confidence * 100);
  const confidenceTone: Tone =
    meta.confidence >= 0.8 ? 'success' : meta.confidence >= 0.5 ? 'warning' : 'danger';
  const activeDays = new Set(visibleSlots.map((slot) => slot.day)).size;

  function updateSubject(id: string, patch: Partial<Subject>) {
    setSubjects((current) =>
      current.map((subject) => (subject.id === id ? { ...subject, ...patch } : subject)),
    );
  }

  function updateSlot(id: string, patch: Partial<EditableSlot>) {
    setSlots((current) =>
      current.map((slot) => (slot.id === id ? { ...slot, ...patch } : slot)),
    );
  }

  function removeSlot(id: string) {
    setSlots((current) => current.filter((slot) => slot.id !== id));
  }

  function buildEditedTimetable(): CanonicalTimetable | null {
    if (!visibleSlots.length) {
      Alert.alert('No lectures left', 'Kam se kam ek lecture rakho, ya import cancel karo.');
      return null;
    }

    const editedSlots: TimetableSlot[] = [];
    const seen = new Set<string>();
    for (const slot of visibleSlots) {
      const startMinute = textToMinute(slot.startText);
      const endMinute = textToMinute(slot.endText);
      const subject = subjectById.get(slot.subjectId);
      if (startMinute === null || endMinute === null || endMinute <= startMinute) {
        Alert.alert(
          'Check lecture time',
          `${subject?.name ?? 'Ek lecture'} ka time sahi karo (jaise 09:00 – 10:00).`,
        );
        return null;
      }
      const group = normalizeGroup(slot.group);
      const key = `${slot.subjectId}|${slot.day}|${startMinute}|${endMinute}|${group.toLowerCase()}`;
      if (seen.has(key)) continue; // duplicate after edits — keep one
      seen.add(key);
      const { startText: _startText, endText: _endText, ...rest } = slot;
      editedSlots.push({
        ...rest,
        startMinute,
        endMinute,
        room: slot.room.trim() || 'TBA',
        group,
      });
    }

    const usedSubjectIds = new Set(editedSlots.map((slot) => slot.subjectId));
    const editedSubjects = subjects
      .filter((subject) => usedSubjectIds.has(subject.id))
      .map((subject) => ({
        ...subject,
        name: subject.name.trim() || subject.code.trim() || 'Subject',
        code: subject.code.trim() || 'SUB',
      }));

    editedSlots.sort((a, b) => a.day - b.day || a.startMinute - b.startMinute);
    return {
      version: 1,
      subjects: editedSubjects,
      slots: editedSlots,
      warnings: pendingWarnings,
    };
  }

  async function saveImport() {
    const edited = buildEditedTimetable();
    if (!edited) return;
    try {
      setSaving(true);
      await replaceTimetable(edited);
      refreshReminders().catch(() => undefined);
      clearPending();
      router.replace('/timetable');
    } catch {
      Alert.alert('Import save nahi hua', 'Database me kuch problem aayi. Dobara try karo.');
    } finally {
      setSaving(false);
    }
  }

  function confirmImport() {
    if (hasExisting) {
      Alert.alert(
        'Replace current timetable?',
        'Import confirm karne se current timetable aur uski attendance history delete ho jayegi.',
        [
          { text: 'Cancel', style: 'cancel' },
          { text: 'Replace & import', style: 'destructive', onPress: saveImport },
        ],
      );
      return;
    }
    saveImport();
  }

  function cancelImport() {
    clearPending();
    if (router.canGoBack()) router.back();
    else router.replace('/');
  }

  function goBack() {
    if (router.canGoBack()) router.back();
    else router.replace('/');
  }

  return (
    <Screen keyboard>
      <ScreenHeader
        eyebrow="Timetable import"
        title="Import preview"
        subtitle="Kuch galat dikhe to yahin fix kar lo. Confirm karne se pehle kuch save nahi hoga."
        onBack={goBack}
      />

      <Card style={{ backgroundColor: colors.primaryContainer, borderColor: 'transparent' }}>
        <View style={styles.summaryHeader}>
          <IconBadge icon="spreadsheet" tone="accent" size={50} />
          <View style={styles.flexText}>
            <Text
              numberOfLines={2}
              style={[styles.summaryTitle, { color: colors.onPrimaryContainer }]}>
              {meta.fileName}
            </Text>
            <Text style={[styles.summaryMeta, { color: colors.onPrimaryContainer }]}>
              {adapterLabel}
              {meta.sheetName ? ` • Sheet: ${meta.sheetName}` : ''}
              {effectiveGroup ? ` • Group ${effectiveGroup} + common lectures` : ''}
            </Text>
          </View>
          <Chip
            label={`${confidencePercent}% match`}
            icon="verified"
            tone={confidenceTone}
            selected
          />
        </View>

        <ProgressBar value={confidencePercent} tone={confidenceTone} height={9} />

        <View style={styles.statRow}>
          {[
            { value: visibleSlots.length, label: 'Lectures / week' },
            { value: visibleSubjects.length, label: 'Subjects' },
            { value: activeDays, label: activeDays === 1 ? 'Day' : 'Days' },
          ].map((stat) => (
            <View
              key={stat.label}
              style={[styles.statTile, { backgroundColor: colors.surfaceContainer }]}>
              <Text style={[styles.statValue, { color: colors.textPrimary }]}>{stat.value}</Text>
              <Text style={[styles.caption, { color: colors.textSecondary }]}>{stat.label}</Text>
            </View>
          ))}
        </View>

        {meta.signals.length ? (
          <Text style={[styles.summaryMeta, { color: colors.onPrimaryContainer }]}>
            Detected: {meta.signals.join(', ')}
          </Text>
        ) : null}
      </Card>

      {groups.length > 1 ? (
        <Card>
          <View style={styles.cardHeader}>
            <IconBadge icon="group" tone="accent" />
            <View style={styles.flexText}>
              <Text style={[styles.cardTitle, { color: colors.textPrimary }]}>
                Apni division / group choose karo
              </Text>
              <Text style={[styles.caption, { color: colors.textSecondary }]}>
                File me {groups.length} groups mile. Ek group choose karne par sirf usi
                group ke lectures save honge; All/common lectures har group ke saath
                rahenge.
              </Text>
            </View>
          </View>
          <View style={styles.chipRow}>
            {[null, ...groups].map((group) => {
              const selected = effectiveGroup === group;
              const count = filterSlotsByGroup(slots, group).length;
              return (
                <Chip
                  key={group ?? 'all-groups'}
                  label={`${group ?? 'All groups'} (${count})`}
                  icon={group ? 'group' : 'timetable'}
                  selected={selected}
                  onPress={() => setSelectedGroup(group)}
                />
              );
            })}
          </View>
        </Card>
      ) : null}

      {hasExisting ? (
        <Callout
          icon="warning"
          tone="warning"
          title="Current timetable replace hoga"
          message="Confirm karne par purana timetable aur uski attendance history delete ho jayegi."
        />
      ) : null}

      {pendingWarnings.length || slotWarnings.length ? (
        <Callout
          icon="warning"
          tone="warning"
          title="Check kar lo"
          message={[...pendingWarnings, ...slotWarnings]
            .map((warning) => `• ${warning}`)
            .join('\n')}
        />
      ) : null}

      <SectionTitle
        title="Subjects"
        subtitle={`${visibleSubjects.length} subject${visibleSubjects.length === 1 ? '' : 's'} save honge`}
      />
      {visibleSubjects.map((subject) => {
        const isLab = subject.kind === 'lab';
        return (
          <Card key={subject.id}>
            <View style={styles.cardHeader}>
              <IconBadge icon={isLab ? 'lab' : 'book'} tone={isLab ? 'lab' : 'accent'} />
              <View style={styles.flexText}>
                <Text numberOfLines={1} style={[styles.cardTitle, { color: colors.textPrimary }]}>
                  {subject.name || subject.code || 'Subject'}
                </Text>
                <Text style={[styles.caption, { color: colors.textSecondary }]}>
                  {subject.code || 'Code add karo'}
                </Text>
              </View>
              <Chip
                label={isLab ? 'Lab' : subject.kind}
                icon={isLab ? 'lab' : 'book'}
                tone={isLab ? 'lab' : 'accent'}
                selected
              />
            </View>
            <InputField
              label="Subject name"
              value={subject.name}
              onChangeText={(name) => updateSubject(subject.id, { name })}
              placeholder="Subject name"
            />
            <InputField
              label="Code"
              value={subject.code}
              onChangeText={(code) => updateSubject(subject.id, { code })}
              placeholder="Code"
              autoCapitalize="characters"
            />
          </Card>
        );
      })}

      <SectionTitle
        title="Lectures"
        subtitle={`${visibleSlots.length} lecture${visibleSlots.length === 1 ? '' : 's'} har week`}
      />
      {DAY_NAMES.map((dayName, index) => {
        const day = index + 1;
        const daySlots = visibleSlots
          .filter((slot) => slot.day === day)
          .sort((a, b) => a.startMinute - b.startMinute);
        if (!daySlots.length) return null;

        return (
          <View key={dayName} style={styles.daySection}>
            <View style={styles.dayHeader}>
              <Text style={[styles.dayTitle, { color: colors.textPrimary }]}>{dayName}</Text>
              <Chip
                label={`${daySlots.length} lecture${daySlots.length === 1 ? '' : 's'}`}
                icon="clock"
                tone="neutral"
              />
            </View>
            {daySlots.map((slot) => {
              const subject = subjectById.get(slot.subjectId);
              const hasWarnings = slot.warnings.length > 0;
              return (
                <Card key={slot.id} tone={hasWarnings ? 'warning' : undefined}>
                  <View style={styles.timelineRow}>
                    <View style={styles.timeRail}>
                      <Text style={[styles.railTime, { color: colors.textPrimary }]}>
                        {formatTime(slot.startMinute)}
                      </Text>
                      <View
                        style={[
                          styles.railDot,
                          {
                            backgroundColor: hasWarnings ? colors.warning : colors.accent,
                          },
                        ]}
                      />
                      <View style={[styles.railLine, { backgroundColor: colors.outline }]} />
                      <Text style={[styles.railTime, { color: colors.textSecondary }]}>
                        {formatTime(slot.endMinute)}
                      </Text>
                    </View>

                    <View style={styles.lectureBody}>
                      <View style={styles.cardHeader}>
                        <View style={styles.flexText}>
                          <Text
                            numberOfLines={2}
                            style={[styles.cardTitle, { color: colors.textPrimary }]}>
                            {subject?.name ?? 'Unknown subject'}
                          </Text>
                          <Text style={[styles.caption, { color: colors.textSecondary }]}>
                            {formatTime(slot.startMinute)} – {formatTime(slot.endMinute)} •{' '}
                            {slot.group}
                            {slot.warnings.length ? ` • ${slot.warnings.join(', ')}` : ''}
                          </Text>
                        </View>
                        <Pressable
                          accessibilityRole="button"
                          accessibilityLabel={`Remove ${subject?.name ?? 'lecture'}`}
                          onPress={() => removeSlot(slot.id)}
                          style={({ pressed }) => [
                            styles.removePill,
                            {
                              backgroundColor: colors.dangerSubtle,
                              opacity: pressed ? 0.75 : 1,
                            },
                          ]}>
                          <AppIcon name="trash" size={15} color={colors.onDangerSubtle} />
                          <Text style={[styles.removeLabel, { color: colors.onDangerSubtle }]}>
                            Remove
                          </Text>
                        </Pressable>
                      </View>

                      <View style={styles.chipRow}>
                        {DAY_SHORT.map((label, dayIndex) => (
                          <Chip
                            key={label}
                            label={label}
                            selected={slot.day === dayIndex + 1}
                            onPress={() => updateSlot(slot.id, { day: dayIndex + 1 })}
                          />
                        ))}
                      </View>

                      <View style={styles.fieldRow}>
                        <InputField
                          label="Start"
                          value={slot.startText}
                          onChangeText={(startText) => updateSlot(slot.id, { startText })}
                          placeholder="09:00"
                          keyboardType="numbers-and-punctuation"
                        />
                        <InputField
                          label="End"
                          value={slot.endText}
                          onChangeText={(endText) => updateSlot(slot.id, { endText })}
                          placeholder="10:00"
                          keyboardType="numbers-and-punctuation"
                        />
                        <InputField
                          label="Room"
                          value={slot.room}
                          onChangeText={(room) => updateSlot(slot.id, { room })}
                          placeholder="Room"
                        />
                      </View>
                      <InputField
                        label="Group"
                        value={slot.group}
                        onChangeText={(group) => updateSlot(slot.id, { group })}
                        placeholder="All"
                        autoCapitalize="characters"
                      />
                    </View>
                  </View>
                </Card>
              );
            })}
          </View>
        );
      })}

      <Card style={styles.actionCard}>
        <View style={styles.cardHeader}>
          <IconBadge icon="check" tone="success" />
          <View style={styles.flexText}>
            <Text style={[styles.cardTitle, { color: colors.textPrimary }]}>Sab sahi hai?</Text>
            <Text style={[styles.caption, { color: colors.textSecondary }]}>
              {visibleSubjects.length} subjects • {visibleSlots.length} lectures/week
              {effectiveGroup ? ` • Group ${effectiveGroup} + common lectures` : ''}
            </Text>
          </View>
        </View>
        <PillButton
          label="Confirm import"
          icon="check"
          disabled={saving}
          loading={saving}
          onPress={confirmImport}
        />
        <PillButton
          label="Cancel"
          icon="close"
          variant="tonal"
          disabled={saving}
          onPress={cancelImport}
        />
      </Card>
    </Screen>
  );
}

const styles = StyleSheet.create({
  flexText: { flex: 1, gap: 3, minWidth: 0 },
  caption: { fontSize: 12.5, lineHeight: 17 },
  cardHeader: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  cardTitle: { fontSize: 17, lineHeight: 22, fontWeight: '800' },
  summaryHeader: { flexDirection: 'row', alignItems: 'flex-start', gap: spacing.md },
  summaryTitle: { fontSize: 19, lineHeight: 24, fontWeight: '800', letterSpacing: -0.3 },
  summaryMeta: { fontSize: 13, lineHeight: 18, opacity: 0.82 },
  statRow: { flexDirection: 'row', gap: spacing.sm },
  statTile: { flex: 1, borderRadius: 18, padding: 12, gap: 2 },
  statValue: { fontSize: 26, lineHeight: 30, fontWeight: '800', letterSpacing: -0.5 },
  chipRow: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  daySection: { gap: spacing.md },
  dayHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.md,
  },
  dayTitle: { fontSize: 19, lineHeight: 24, fontWeight: '800', letterSpacing: -0.3 },
  timelineRow: { flexDirection: 'row', gap: spacing.md },
  timeRail: { width: 64, alignItems: 'center', gap: 5, paddingTop: 2 },
  railTime: { fontSize: 11.5, lineHeight: 14, fontWeight: '800', textAlign: 'center' },
  railDot: { width: 11, height: 11, borderRadius: 999 },
  railLine: { width: 2, flex: 1, minHeight: 42, borderRadius: 999, opacity: 0.45 },
  lectureBody: { flex: 1, gap: spacing.md, minWidth: 0 },
  removePill: {
    minHeight: 36,
    borderRadius: 999,
    paddingHorizontal: 11,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  removeLabel: { fontSize: 12.5, fontWeight: '800' },
  fieldRow: { flexDirection: 'row', gap: spacing.sm },
  actionCard: { marginTop: spacing.sm },
});

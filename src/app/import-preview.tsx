import { useRouter } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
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
      <SafeAreaView style={[styles.safeArea, { backgroundColor: colors.background }]}>
        <View style={styles.emptyContainer}>
          <Text style={[styles.title, { color: colors.textPrimary }]}>
            No import waiting
          </Text>
          <Text style={{ color: colors.textSecondary }}>
            Home se Excel / CSV timetable upload karo, phir preview yahan dikhega.
          </Text>
          <Pressable
            onPress={() => router.replace('/')}
            style={[styles.primaryButton, { backgroundColor: colors.primary }]}>
            <Text style={{ color: colors.onPrimary, fontWeight: '800' }}>Go to Home</Text>
          </Pressable>
        </View>
      </SafeAreaView>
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

  const inputStyle = [
    styles.input,
    {
      backgroundColor: colors.surfaceLow,
      borderColor: colors.border,
      color: colors.textPrimary,
    },
  ];

  return (
    <SafeAreaView style={[styles.safeArea, { backgroundColor: colors.background }]}>
      <ScrollView contentContainerStyle={styles.container}>
        <Text style={[styles.title, { color: colors.textPrimary }]}>Import preview</Text>
        <Text style={{ color: colors.textSecondary }}>
          Kuch galat dikhe to yahin fix kar lo. Confirm karne se pehle kuch save nahi hoga.
        </Text>

        <View
          style={[styles.card, { backgroundColor: colors.card, borderColor: colors.border }]}>
          <Text style={[styles.cardTitle, { color: colors.textPrimary }]}>{meta.fileName}</Text>
          <Text style={{ color: colors.textSecondary }}>
            {adapterLabel} • {Math.round(meta.confidence * 100)}% match
            {meta.sheetName ? ` • Sheet: ${meta.sheetName}` : ''}
          </Text>
          <Text style={{ color: colors.textSecondary }}>
            {visibleSubjects.length} subjects • {visibleSlots.length} lectures/week
            {effectiveGroup ? ` • Group ${effectiveGroup} + common lectures` : ''}
          </Text>
          {meta.signals.length ? (
            <Text style={{ color: colors.textSecondary }}>
              Detected: {meta.signals.join(', ')}
            </Text>
          ) : null}
        </View>

        {groups.length > 1 ? (
          <View
            style={[styles.card, { backgroundColor: colors.card, borderColor: colors.border }]}>
            <Text style={[styles.cardTitle, { color: colors.textPrimary }]}>
              Apni division / group choose karo
            </Text>
            <Text style={{ color: colors.textSecondary }}>
              File me {groups.length} groups mile. Ek group choose karne par sirf usi
              group ke lectures save honge; All/common lectures har group ke saath
              rahenge.
            </Text>
            <View style={styles.dayChips}>
              {[null, ...groups].map((group) => {
                const selected = effectiveGroup === group;
                const count = filterSlotsByGroup(slots, group).length;
                return (
                  <Pressable
                    key={group ?? 'all-groups'}
                    onPress={() => setSelectedGroup(group)}
                    style={[
                      styles.groupChip,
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
                      {group ?? 'All groups'} ({count})
                    </Text>
                  </Pressable>
                );
              })}
            </View>
          </View>
        ) : null}

        {hasExisting ? (
          <View
            style={[
              styles.warningCard,
              { backgroundColor: colors.warningSubtle, borderColor: colors.warning },
            ]}>
            <Text style={[styles.warningTitle, { color: colors.onWarningSubtle }]}>
              Current timetable replace hoga
            </Text>
            <Text style={{ color: colors.onWarningSubtle }}>
              Confirm karne par purana timetable aur uski attendance history delete ho
              jayegi.
            </Text>
          </View>
        ) : null}

        {pendingWarnings.length || slotWarnings.length ? (
          <View
            style={[styles.card, { backgroundColor: colors.card, borderColor: colors.border }]}>
            <Text style={[styles.cardTitle, { color: colors.textPrimary }]}>
              Check kar lo
            </Text>
            {[...pendingWarnings, ...slotWarnings].map((warning) => (
              <Text key={warning} style={{ color: colors.textSecondary }}>
                • {warning}
              </Text>
            ))}
          </View>
        ) : null}

        <Text style={[styles.sectionTitle, { color: colors.textPrimary }]}>Subjects</Text>
        {visibleSubjects.map((subject) => (
          <View
            key={subject.id}
            style={[styles.card, { backgroundColor: colors.card, borderColor: colors.border }]}>
            <TextInput
              value={subject.name}
              onChangeText={(name) => updateSubject(subject.id, { name })}
              placeholder="Subject name"
              placeholderTextColor={colors.textSecondary}
              style={inputStyle}
            />
            <View style={styles.row}>
              <TextInput
                value={subject.code}
                onChangeText={(code) => updateSubject(subject.id, { code })}
                placeholder="Code"
                placeholderTextColor={colors.textSecondary}
                autoCapitalize="characters"
                style={[inputStyle, styles.flexInput]}
              />
              <Text style={{ color: colors.textSecondary }}>
                {subject.kind === 'lab' ? 'Lab' : subject.kind}
              </Text>
            </View>
          </View>
        ))}

        <Text style={[styles.sectionTitle, { color: colors.textPrimary }]}>Lectures</Text>
        {DAY_NAMES.map((dayName, index) => {
          const day = index + 1;
          const daySlots = visibleSlots
            .filter((slot) => slot.day === day)
            .sort((a, b) => a.startMinute - b.startMinute);
          if (!daySlots.length) return null;

          return (
            <View key={dayName} style={styles.daySection}>
              <Text style={[styles.dayTitle, { color: colors.textPrimary }]}>{dayName}</Text>
              {daySlots.map((slot) => {
                const subject = subjectById.get(slot.subjectId);
                return (
                  <View
                    key={slot.id}
                    style={[
                      styles.card,
                      { backgroundColor: colors.card, borderColor: colors.border },
                    ]}>
                    <View style={styles.row}>
                      <Text
                        style={[styles.cardTitle, styles.flexInput, { color: colors.textPrimary }]}>
                        {subject?.name ?? 'Unknown subject'}
                      </Text>
                      <Pressable onPress={() => removeSlot(slot.id)}>
                        <Text style={{ color: colors.danger, fontWeight: '800' }}>Remove</Text>
                      </Pressable>
                    </View>
                    <Text style={{ color: colors.textSecondary }}>
                      {formatTime(slot.startMinute)} – {formatTime(slot.endMinute)} •{' '}
                      {slot.group}
                      {slot.warnings.length ? ` • ${slot.warnings.join(', ')}` : ''}
                    </Text>

                    <View style={styles.dayChips}>
                      {DAY_SHORT.map((label, dayIndex) => {
                        const selected = slot.day === dayIndex + 1;
                        return (
                          <Pressable
                            key={label}
                            onPress={() => updateSlot(slot.id, { day: dayIndex + 1 })}
                            style={[
                              styles.dayChip,
                              {
                                backgroundColor: selected
                                  ? colors.accentSubtle
                                  : colors.surfaceContainer,
                              },
                            ]}>
                            <Text
                              style={{
                                color: selected
                                  ? colors.onAccentSubtle
                                  : colors.textSecondary,
                                fontWeight: '700',
                                fontSize: 12,
                              }}>
                              {label}
                            </Text>
                          </Pressable>
                        );
                      })}
                    </View>

                    <View style={styles.row}>
                      <TextInput
                        value={slot.startText}
                        onChangeText={(startText) => updateSlot(slot.id, { startText })}
                        placeholder="09:00"
                        placeholderTextColor={colors.textSecondary}
                        keyboardType="numbers-and-punctuation"
                        style={[inputStyle, styles.flexInput]}
                      />
                      <Text style={{ color: colors.textSecondary }}>–</Text>
                      <TextInput
                        value={slot.endText}
                        onChangeText={(endText) => updateSlot(slot.id, { endText })}
                        placeholder="10:00"
                        placeholderTextColor={colors.textSecondary}
                        keyboardType="numbers-and-punctuation"
                        style={[inputStyle, styles.flexInput]}
                      />
                      <TextInput
                        value={slot.room}
                        onChangeText={(room) => updateSlot(slot.id, { room })}
                        placeholder="Room"
                        placeholderTextColor={colors.textSecondary}
                        style={[inputStyle, styles.flexInput]}
                      />
                    </View>
                    <View style={styles.row}>
                      <Text style={{ color: colors.textSecondary, fontWeight: '700' }}>
                        Group
                      </Text>
                      <TextInput
                        value={slot.group}
                        onChangeText={(group) => updateSlot(slot.id, { group })}
                        placeholder="All"
                        placeholderTextColor={colors.textSecondary}
                        autoCapitalize="characters"
                        style={[inputStyle, styles.flexInput]}
                      />
                    </View>
                  </View>
                );
              })}
            </View>
          );
        })}

        <Pressable
          disabled={saving}
          onPress={confirmImport}
          style={[styles.primaryButton, { backgroundColor: colors.primary, opacity: saving ? 0.7 : 1 }]}>
          {saving ? (
            <ActivityIndicator color={colors.onPrimary} />
          ) : (
            <Text style={{ color: colors.onPrimary, fontWeight: '800' }}>
              Confirm import
            </Text>
          )}
        </Pressable>
        <Pressable
          disabled={saving}
          onPress={cancelImport}
          style={[styles.cancelButton, { backgroundColor: colors.surfaceContainer }]}>
          <Text style={{ color: colors.textPrimary, fontWeight: '800' }}>Cancel</Text>
        </Pressable>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: { flex: 1 },
  emptyContainer: { flex: 1, padding: 24, justifyContent: 'center', gap: 14 },
  container: { padding: 24, paddingBottom: 120, gap: 16 },
  title: { fontSize: 34, fontWeight: '800' },
  sectionTitle: { fontSize: 22, fontWeight: '800', marginTop: 8 },
  daySection: { gap: 10 },
  dayTitle: { fontSize: 18, fontWeight: '800' },
  card: { padding: 16, borderWidth: 1, borderRadius: 20, gap: 10 },
  cardTitle: { fontSize: 17, fontWeight: '700' },
  warningCard: { padding: 16, borderWidth: 1, borderRadius: 20, gap: 6 },
  warningTitle: { fontSize: 16, fontWeight: '800' },
  row: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  flexInput: { flex: 1 },
  input: {
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 15,
  },
  dayChips: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  dayChip: { paddingHorizontal: 10, paddingVertical: 6, borderRadius: 999 },
  groupChip: {
    paddingHorizontal: 14,
    paddingVertical: 9,
    borderRadius: 999,
    borderWidth: 1,
  },
  primaryButton: {
    paddingVertical: 15,
    borderRadius: 999,
    alignItems: 'center',
  },
  cancelButton: {
    paddingVertical: 15,
    borderRadius: 999,
    alignItems: 'center',
  },
});

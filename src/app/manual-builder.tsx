import { useRouter } from 'expo-router';
import { useEffect, useMemo, useRef, useState } from 'react';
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
import { refreshReminders } from '@/reminders/scheduler';
import type {
  CanonicalTimetable,
  Subject,
  SubjectKind,
  TimetableSlot,
} from '@/domain/timetable';
import { useDefaultsStore } from '@/store/defaults-store';
import { useTheme } from '@/theme/use-theme';
import {
  DAY_NAMES,
  DAY_SHORT,
  formatTime,
  minuteToTimeInput,
  parseTimeInput,
} from '@/utils/date-time';

const KINDS: { value: SubjectKind; label: string }[] = [
  { value: 'theory', label: 'Theory' },
  { value: 'lab', label: 'Lab' },
  { value: 'project', label: 'Project' },
  { value: 'other', label: 'Other' },
];

const PALETTE = ['#4F46E5', '#006C4B', '#A14002', '#BD0047', '#00696E', '#7C3AED', '#0369A1'];

interface DraftSubject {
  key: string;
  name: string;
  code: string;
  kind: SubjectKind;
  targetText: string;
}

interface DraftLecture {
  key: string;
  subjectKey: string;
  day: number;
  startText: string;
  endText: string;
  room: string;
}

const slug = (value: string): string =>
  value.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '') || 'subject';

const initials = (name: string): string =>
  name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 4)
    .map((word) => word[0]?.toUpperCase())
    .join('') || 'SUB';

export default function ManualBuilderScreen() {
  const router = useRouter();
  const { colors } = useTheme();
  const defaultTargetPercent = useDefaultsStore(
    (state) => state.defaultTargetPercent,
  );
  const defaultLectureDurationMinutes = useDefaultsStore(
    (state) => state.defaultLectureDurationMinutes,
  );
  const counter = useRef(1);
  const nextKey = (prefix: string) => `${prefix}-${counter.current++}`;

  const [subjects, setSubjects] = useState<DraftSubject[]>([
    {
      key: 'subject-0',
      name: '',
      code: '',
      kind: 'theory',
      targetText: String(defaultTargetPercent),
    },
  ]);
  const [lectures, setLectures] = useState<DraftLecture[]>([
    {
      key: 'lecture-0',
      subjectKey: 'subject-0',
      day: 1,
      startText: '09:00',
      endText: minuteToTimeInput(9 * 60 + defaultLectureDurationMinutes),
      room: '',
    },
  ]);
  const [existing, setExisting] = useState<CanonicalTimetable | null>(null);
  const [loadedExisting, setLoadedExisting] = useState(false);
  const [saving, setSaving] = useState(false);
  const [dirty, setDirty] = useState(false);

  useEffect(() => {
    let active = true;
    getTimetable()
      .then((timetable) => {
        if (active) setExisting(timetable);
      })
      .catch(() => {
        if (active) setExisting({ version: 1, subjects: [], slots: [], warnings: [] });
      });
    return () => {
      active = false;
    };
  }, []);

  const hasExisting = (existing?.slots.length ?? 0) > 0;

  function updateSubject(key: string, patch: Partial<DraftSubject>) {
    setDirty(true);
    setSubjects((current) =>
      current.map((subject) => (subject.key === key ? { ...subject, ...patch } : subject)),
    );
  }

  function updateLecture(key: string, patch: Partial<DraftLecture>) {
    setDirty(true);
    setLectures((current) =>
      current.map((lecture) => (lecture.key === key ? { ...lecture, ...patch } : lecture)),
    );
  }

  function addSubject() {
    const key = nextKey('subject');
    setDirty(true);
    setSubjects((current) => [
      ...current,
      {
        key,
        name: '',
        code: '',
        kind: 'theory',
        targetText: String(defaultTargetPercent),
      },
    ]);
  }

  function removeSubject(key: string) {
    const subject = subjects.find((item) => item.key === key);
    const used = lectures.filter((lecture) => lecture.subjectKey === key).length;
    const doRemove = () => {
      setDirty(true);
      setSubjects((current) => current.filter((item) => item.key !== key));
      setLectures((current) => current.filter((lecture) => lecture.subjectKey !== key));
    };
    if (used > 0) {
      Alert.alert(
        'Remove subject?',
        `${subject?.name || 'This subject'} ke ${used} lecture${used === 1 ? '' : 's'} bhi builder se remove ho jayenge.`,
        [
          { text: 'Cancel', style: 'cancel' },
          { text: 'Remove', style: 'destructive', onPress: doRemove },
        ],
      );
    } else {
      doRemove();
    }
  }

  function addLecture() {
    if (!subjects.length) {
      Alert.alert('Pehle subject add karo', 'Lecture ke liye kam se kam ek subject chahiye.');
      return;
    }
    const last = lectures[lectures.length - 1];
    const startText = last?.endText ?? '09:00';
    const startMinute = parseTimeInput(startText) ?? 9 * 60;
    const endMinute = Math.min(
      23 * 60 + 59,
      startMinute + defaultLectureDurationMinutes,
    );
    setDirty(true);
    setLectures((current) => [
      ...current,
      {
        key: nextKey('lecture'),
        subjectKey: last?.subjectKey ?? subjects[0].key,
        day: last?.day ?? 1,
        startText,
        endText: minuteToTimeInput(endMinute),
        room: last?.room ?? '',
      },
    ]);
  }

  function loadExisting() {
    if (!existing) return;
    const keyBySubjectId = new Map<string, string>();
    const draftSubjects = existing.subjects.map((subject) => {
      const key = nextKey('subject');
      keyBySubjectId.set(subject.id, key);
      return {
        key,
        name: subject.name,
        code: subject.code,
        kind: subject.kind,
        targetText: String(subject.targetPercent),
      };
    });
    const draftLectures = existing.slots.map((slot) => ({
      key: nextKey('lecture'),
      subjectKey: keyBySubjectId.get(slot.subjectId) ?? draftSubjects[0]?.key ?? '',
      day: slot.day,
      startText: minuteToTimeInput(slot.startMinute),
      endText: minuteToTimeInput(slot.endMinute),
      room: slot.room === 'TBA' ? '' : slot.room,
    }));
    setSubjects(draftSubjects);
    setLectures(draftLectures);
    setLoadedExisting(true);
    setDirty(true);
  }

  const validation = useMemo(() => {
    const errors: string[] = [];
    const warnings: string[] = [];

    if (!subjects.length) errors.push('Kam se kam ek subject add karo.');
    if (!lectures.length) errors.push('Kam se kam ek lecture add karo.');

    const identities = new Map<string, number>();
    subjects.forEach((subject, index) => {
      const label = subject.name.trim() || `Subject ${index + 1}`;
      if (!subject.name.trim()) errors.push(`Subject ${index + 1} ka name required hai.`);
      const target = Number(subject.targetText);
      if (!Number.isFinite(target) || target <= 0 || target >= 100) {
        errors.push(`${label}: target % 1 se 99 ke beech hona chahiye.`);
      }
      const identity = `${(subject.code.trim() || subject.name.trim()).toLowerCase()}_${subject.kind}`;
      if (subject.name.trim()) {
        if (identities.has(identity)) {
          errors.push(`${label}: same code/name aur kind wala subject already hai.`);
        }
        identities.set(identity, index);
      }
      if (!lectures.some((lecture) => lecture.subjectKey === subject.key)) {
        warnings.push(`${label} ka koi lecture nahi hai; save karne par ye subject skip hoga.`);
      }
    });

    const lectureKeys = new Set<string>();
    let duplicates = 0;
    lectures.forEach((lecture, index) => {
      const subject = subjects.find((item) => item.key === lecture.subjectKey);
      const label = `Lecture ${index + 1}${subject?.name ? ` (${subject.name})` : ''}`;
      if (!subject) errors.push(`${label}: subject select karo.`);
      const start = parseTimeInput(lecture.startText);
      const end = parseTimeInput(lecture.endText);
      if (start === null || end === null) {
        errors.push(`${label}: time HH:MM format me likho, jaise 09:00.`);
      } else if (end <= start) {
        errors.push(`${label}: end time start time se baad hona chahiye.`);
      } else if (end - start > 8 * 60) {
        errors.push(`${label}: lecture 8 hours se lamba nahi ho sakta.`);
      }
      const key = `${lecture.subjectKey}_${lecture.day}_${lecture.startText}_${lecture.endText}`;
      if (lectureKeys.has(key)) duplicates += 1;
      lectureKeys.add(key);
    });
    if (duplicates > 0) {
      warnings.push(`${duplicates} exact duplicate lecture${duplicates === 1 ? '' : 's'} save karte time merge ho jayenge.`);
    }

    // Overlap warning (not a blocker: parallel groups can legitimately overlap).
    const parsed = lectures
      .map((lecture) => ({
        lecture,
        start: parseTimeInput(lecture.startText),
        end: parseTimeInput(lecture.endText),
      }))
      .filter(
        (item): item is { lecture: DraftLecture; start: number; end: number } =>
          item.start !== null && item.end !== null && item.end > item.start,
      );
    let overlaps = 0;
    for (let i = 0; i < parsed.length; i += 1) {
      for (let j = i + 1; j < parsed.length; j += 1) {
        const a = parsed[i];
        const b = parsed[j];
        if (
          a.lecture.day === b.lecture.day &&
          a.lecture.subjectKey !== b.lecture.subjectKey &&
          a.start < b.end &&
          b.start < a.end
        ) {
          overlaps += 1;
        }
      }
    }
    if (overlaps > 0) {
      warnings.push(`${overlaps} lecture overlap${overlaps === 1 ? '' : 's'} mila — parallel groups hain to theek hai, warna time check karo.`);
    }

    return { errors, warnings };
  }, [subjects, lectures]);

  const lecturesByDay = useMemo(() => {
    const counts = new Array(7).fill(0) as number[];
    lectures.forEach((lecture) => {
      counts[lecture.day - 1] += 1;
    });
    return counts;
  }, [lectures]);

  function buildTimetable(): CanonicalTimetable {
    const usedCodes = new Set<string>();
    const subjectByKey = new Map<string, Subject>();

    subjects.forEach((draft, index) => {
      if (!lectures.some((lecture) => lecture.subjectKey === draft.key)) return;
      let code = draft.code.trim().toUpperCase() || initials(draft.name.trim());
      if (!draft.code.trim()) {
        let suffix = 2;
        const base = code;
        while (usedCodes.has(code)) code = `${base}${suffix++}`;
      }
      usedCodes.add(code);
      subjectByKey.set(draft.key, {
        id: `sub_${slug(`${code}_${draft.kind}`)}`,
        code,
        name: draft.name.trim(),
        kind: draft.kind,
        faculty: '',
        color: PALETTE[index % PALETTE.length],
        targetPercent: Number(draft.targetText),
      });
    });

    const slots: TimetableSlot[] = [];
    const seen = new Set<string>();
    lectures.forEach((lecture) => {
      const subject = subjectByKey.get(lecture.subjectKey);
      const start = parseTimeInput(lecture.startText);
      const end = parseTimeInput(lecture.endText);
      if (!subject || start === null || end === null) return;
      const id = `slot_${lecture.day}_${start}_${end}_${slug(subject.id)}`;
      if (seen.has(id)) return;
      seen.add(id);
      slots.push({
        id,
        subjectId: subject.id,
        day: lecture.day,
        startMinute: start,
        endMinute: end,
        room: lecture.room.trim() || 'TBA',
        group: 'All',
        slotCode: null,
        weekPattern: 'every',
        confidence: 1,
        warnings: lecture.room.trim() ? [] : ['Room auto-filled as TBA'],
      });
    });

    slots.sort((a, b) => a.day - b.day || a.startMinute - b.startMinute);
    return {
      version: 1,
      subjects: [...subjectByKey.values()].sort((a, b) => a.code.localeCompare(b.code)),
      slots,
      warnings: [],
    };
  }

  async function save() {
    try {
      setSaving(true);
      await replaceTimetable(buildTimetable());
      refreshReminders().catch(() => undefined);
      router.replace('/timetable');
    } catch {
      Alert.alert('Timetable save nahi hua', 'Database me kuch problem aayi. Dobara try karo.');
    } finally {
      setSaving(false);
    }
  }

  function confirmSave() {
    if (validation.errors.length) {
      Alert.alert('Pehle ye fix karo', validation.errors.join('\n'));
      return;
    }
    if (hasExisting) {
      Alert.alert(
        'Replace current timetable?',
        'Manual timetable save karne se current timetable aur uski attendance history delete ho jayegi. Calendar events safe rahenge.',
        [
          { text: 'Cancel', style: 'cancel' },
          { text: 'Replace & save', style: 'destructive', onPress: save },
        ],
      );
      return;
    }
    save();
  }

  function cancel() {
    if (!dirty) {
      router.back();
      return;
    }
    Alert.alert('Discard manual timetable?', 'Builder me kiye changes save nahi honge.', [
      { text: 'Keep editing', style: 'cancel' },
      { text: 'Discard', style: 'destructive', onPress: () => router.back() },
    ]);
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
      <ScrollView contentContainerStyle={styles.container} keyboardShouldPersistTaps="handled">
        <Text style={[styles.title, { color: colors.textPrimary }]}>Build manually</Text>
        <Text style={{ color: colors.textSecondary }}>
          Subjects aur weekly lectures add karo. Kuch bhi save nahi hoga jab tak tum confirm
          nahi karte.
        </Text>

        {hasExisting && !loadedExisting ? (
          <Pressable
            onPress={loadExisting}
            style={[styles.secondaryButton, { backgroundColor: colors.accentSubtle }]}>
            <Text style={{ color: colors.onAccentSubtle, fontWeight: '800' }}>
              Start from current timetable
            </Text>
          </Pressable>
        ) : null}
        {hasExisting ? (
          <View
            style={[
              styles.warningCard,
              { backgroundColor: colors.warningSubtle, borderColor: colors.border },
            ]}>
            <Text style={{ color: colors.onWarningSubtle, fontWeight: '700' }}>
              Save karne par current timetable aur attendance history replace ho jayegi.
            </Text>
          </View>
        ) : null}

        <Text style={[styles.sectionTitle, { color: colors.textPrimary }]}>Subjects</Text>
        {subjects.map((subject, index) => (
          <View
            key={subject.key}
            style={[styles.card, { backgroundColor: colors.card, borderColor: colors.border }]}>
            <View style={styles.cardHeader}>
              <Text style={[styles.cardTitle, { color: colors.textPrimary }]}>
                Subject {index + 1}
              </Text>
              <Pressable onPress={() => removeSubject(subject.key)}>
                <Text style={{ color: colors.danger, fontWeight: '800' }}>Remove</Text>
              </Pressable>
            </View>
            <TextInput
              value={subject.name}
              onChangeText={(name) => updateSubject(subject.key, { name })}
              placeholder="Subject name, jaise Data Structures"
              placeholderTextColor={colors.textSecondary}
              style={inputStyle}
            />
            <View style={styles.row}>
              <TextInput
                value={subject.code}
                onChangeText={(code) => updateSubject(subject.key, { code })}
                placeholder="Code (optional)"
                placeholderTextColor={colors.textSecondary}
                autoCapitalize="characters"
                style={[inputStyle, styles.flexInput]}
              />
              <TextInput
                value={subject.targetText}
                onChangeText={(targetText) => updateSubject(subject.key, { targetText })}
                placeholder="Target %"
                placeholderTextColor={colors.textSecondary}
                keyboardType="numeric"
                style={[inputStyle, styles.targetInput]}
              />
            </View>
            <Text style={{ color: colors.textSecondary }}>
              Code blank rakha to name se auto-generate hoga
              {subject.name.trim() ? `: ${initials(subject.name.trim())}` : ''}.
            </Text>
            <View style={styles.chipRow}>
              {KINDS.map((kind) => {
                const selected = subject.kind === kind.value;
                return (
                  <Pressable
                    key={kind.value}
                    onPress={() => updateSubject(subject.key, { kind: kind.value })}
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
                        fontWeight: '700',
                      }}>
                      {kind.label}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
          </View>
        ))}
        <Pressable
          onPress={addSubject}
          style={[styles.secondaryButton, { backgroundColor: colors.surfaceContainer }]}>
          <Text style={{ color: colors.textPrimary, fontWeight: '800' }}>+ Add subject</Text>
        </Pressable>

        <Text style={[styles.sectionTitle, { color: colors.textPrimary }]}>Lectures</Text>
        {lectures.map((lecture, index) => (
          <View
            key={lecture.key}
            style={[styles.card, { backgroundColor: colors.card, borderColor: colors.border }]}>
            <View style={styles.cardHeader}>
              <Text style={[styles.cardTitle, { color: colors.textPrimary }]}>
                Lecture {index + 1} • {DAY_NAMES[lecture.day - 1]}
              </Text>
              <Pressable
                onPress={() => {
                  setDirty(true);
                  setLectures((current) => current.filter((item) => item.key !== lecture.key));
                }}>
                <Text style={{ color: colors.danger, fontWeight: '800' }}>Remove</Text>
              </Pressable>
            </View>

            <View style={styles.chipRow}>
              {subjects.map((subject) => {
                const selected = lecture.subjectKey === subject.key;
                return (
                  <Pressable
                    key={subject.key}
                    onPress={() => updateLecture(lecture.key, { subjectKey: subject.key })}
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
                        fontWeight: '700',
                      }}>
                      {subject.name.trim() || subject.code.trim() || 'Unnamed subject'}
                    </Text>
                  </Pressable>
                );
              })}
            </View>

            <View style={styles.chipRow}>
              {DAY_SHORT.map((dayName, dayIndex) => {
                const selected = lecture.day === dayIndex + 1;
                return (
                  <Pressable
                    key={dayName}
                    onPress={() => updateLecture(lecture.key, { day: dayIndex + 1 })}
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
                        fontWeight: '700',
                      }}>
                      {dayName}
                    </Text>
                  </Pressable>
                );
              })}
            </View>

            <View style={styles.row}>
              <TextInput
                value={lecture.startText}
                onChangeText={(startText) => updateLecture(lecture.key, { startText })}
                placeholder="Start HH:MM"
                placeholderTextColor={colors.textSecondary}
                style={[inputStyle, styles.flexInput]}
              />
              <TextInput
                value={lecture.endText}
                onChangeText={(endText) => updateLecture(lecture.key, { endText })}
                placeholder="End HH:MM"
                placeholderTextColor={colors.textSecondary}
                style={[inputStyle, styles.flexInput]}
              />
              <TextInput
                value={lecture.room}
                onChangeText={(room) => updateLecture(lecture.key, { room })}
                placeholder="Room"
                placeholderTextColor={colors.textSecondary}
                style={[inputStyle, styles.flexInput]}
              />
            </View>
            {parseTimeInput(lecture.startText) !== null &&
            parseTimeInput(lecture.endText) !== null ? (
              <Text style={{ color: colors.textSecondary }}>
                {formatTime(parseTimeInput(lecture.startText) as number)} –{' '}
                {formatTime(parseTimeInput(lecture.endText) as number)}
                {lecture.room.trim() ? ` • ${lecture.room.trim()}` : ' • Room TBA'}
              </Text>
            ) : null}
          </View>
        ))}
        <Pressable
          onPress={addLecture}
          style={[styles.secondaryButton, { backgroundColor: colors.surfaceContainer }]}>
          <Text style={{ color: colors.textPrimary, fontWeight: '800' }}>+ Add lecture</Text>
        </Pressable>

        <View
          style={[styles.card, { backgroundColor: colors.card, borderColor: colors.border }]}>
          <Text style={[styles.cardTitle, { color: colors.textPrimary }]}>Preview summary</Text>
          <Text style={{ color: colors.textSecondary }}>
            {subjects.length} subject{subjects.length === 1 ? '' : 's'} • {lectures.length}{' '}
            lecture{lectures.length === 1 ? '' : 's'} per week
          </Text>
          <Text style={{ color: colors.textSecondary }}>
            {DAY_SHORT.map((dayName, index) => `${dayName} ${lecturesByDay[index]}`).join(' • ')}
          </Text>
          {validation.errors.map((error) => (
            <Text key={error} style={{ color: colors.danger, fontWeight: '700' }}>
              • {error}
            </Text>
          ))}
          {validation.warnings.map((warning) => (
            <Text key={warning} style={{ color: colors.warning, fontWeight: '700' }}>
              • {warning}
            </Text>
          ))}
          {!validation.errors.length ? (
            <Text style={{ color: colors.success, fontWeight: '800' }}>
              Ready to save. Duplicate lectures automatically merge honge.
            </Text>
          ) : null}
        </View>

        <View style={styles.actionRow}>
          <Pressable
            disabled={saving}
            onPress={cancel}
            style={[styles.cancelButton, { backgroundColor: colors.surfaceContainer }]}>
            <Text style={{ color: colors.textPrimary, fontWeight: '800' }}>Cancel</Text>
          </Pressable>
          <Pressable
            disabled={saving}
            onPress={confirmSave}
            style={[
              styles.saveButton,
              { backgroundColor: colors.primary, opacity: saving ? 0.7 : 1 },
            ]}>
            {saving ? (
              <ActivityIndicator color={colors.onPrimary} />
            ) : (
              <Text style={{ color: colors.onPrimary, fontWeight: '800' }}>
                Confirm & save
              </Text>
            )}
          </Pressable>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: { flex: 1 },
  container: { padding: 24, paddingBottom: 120, gap: 16 },
  title: { fontSize: 34, fontWeight: '800' },
  sectionTitle: { fontSize: 22, fontWeight: '800', marginTop: 8 },
  card: { padding: 18, borderWidth: 1, borderRadius: 24, gap: 12 },
  cardHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
  },
  cardTitle: { fontSize: 18, fontWeight: '800' },
  warningCard: { padding: 16, borderWidth: 1, borderRadius: 20 },
  input: {
    borderWidth: 1,
    borderRadius: 14,
    paddingHorizontal: 14,
    paddingVertical: 12,
    fontSize: 16,
  },
  row: { flexDirection: 'row', gap: 10 },
  flexInput: { flex: 1 },
  targetInput: { width: 96 },
  chipRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: { paddingHorizontal: 13, paddingVertical: 9, borderRadius: 999 },
  secondaryButton: {
    paddingVertical: 14,
    borderRadius: 999,
    alignItems: 'center',
  },
  actionRow: { flexDirection: 'row', gap: 12 },
  cancelButton: {
    flex: 1,
    paddingVertical: 15,
    borderRadius: 999,
    alignItems: 'center',
  },
  saveButton: {
    flex: 2,
    paddingVertical: 15,
    borderRadius: 999,
    alignItems: 'center',
  },
});

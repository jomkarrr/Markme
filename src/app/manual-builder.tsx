import { useRouter } from 'expo-router';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Alert, Pressable, StyleSheet, Text, View } from 'react-native';

import {
  AppIcon,
  Callout,
  Card,
  Chip,
  IconBadge,
  InputField,
  ListRow,
  PillButton,
  Screen,
  ScreenHeader,
  SectionTitle,
  spacing,
} from '@/components/ui';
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

  const activeDays = lecturesByDay.filter((count) => count > 0).length;

  return (
    <Screen keyboard>
      <ScreenHeader
        eyebrow="Manual timetable"
        title="Build manually"
        subtitle="Subjects aur weekly lectures add karo. Kuch bhi save nahi hoga jab tak tum confirm nahi karte."
        onBack={cancel}
      />

      {hasExisting && !loadedExisting ? (
        <ListRow
          icon="timetable"
          tone="accent"
          title="Start from current timetable"
          subtitle="Current subjects aur lectures copy karke edit karo"
          onPress={loadExisting}
        />
      ) : null}
      {hasExisting ? (
        <Callout
          icon="warning"
          tone="warning"
          title="Current timetable replace hoga"
          message="Save karne par current timetable aur attendance history replace ho jayegi."
        />
      ) : null}

      <SectionTitle
        title="Subjects"
        subtitle={`${subjects.length} subject${subjects.length === 1 ? '' : 's'} builder me`}
      />
      {subjects.map((subject, index) => {
        const isLab = subject.kind === 'lab';
        return (
          <Card key={subject.key}>
            <View style={styles.cardHeader}>
              <IconBadge icon={isLab ? 'lab' : 'book'} tone={isLab ? 'lab' : 'accent'} />
              <View style={styles.flexText}>
                <Text style={[styles.cardTitle, { color: colors.textPrimary }]}>
                  Subject {index + 1}
                </Text>
                <Text numberOfLines={1} style={[styles.caption, { color: colors.textSecondary }]}>
                  {subject.name.trim() || 'Name add karo'}
                  {subject.code.trim() ? ` • ${subject.code.trim()}` : ''}
                </Text>
              </View>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={`Remove subject ${index + 1}`}
                onPress={() => removeSubject(subject.key)}
                style={({ pressed }) => [
                  styles.removePill,
                  { backgroundColor: colors.dangerSubtle, opacity: pressed ? 0.75 : 1 },
                ]}>
                <AppIcon name="trash" size={15} color={colors.onDangerSubtle} />
                <Text style={[styles.removeLabel, { color: colors.onDangerSubtle }]}>Remove</Text>
              </Pressable>
            </View>

            <InputField
              label="Subject name"
              value={subject.name}
              onChangeText={(name) => updateSubject(subject.key, { name })}
              placeholder="Subject name, jaise Data Structures"
            />
            <View style={styles.fieldRow}>
              <View style={styles.flexField}>
                <InputField
                  label="Code"
                  value={subject.code}
                  onChangeText={(code) => updateSubject(subject.key, { code })}
                  placeholder="Code (optional)"
                  autoCapitalize="characters"
                />
              </View>
              <View style={styles.targetField}>
                <InputField
                  label="Target %"
                  value={subject.targetText}
                  onChangeText={(targetText) => updateSubject(subject.key, { targetText })}
                  placeholder="Target %"
                  keyboardType="numeric"
                />
              </View>
            </View>
            <Text style={[styles.caption, { color: colors.textSecondary }]}>
              Code blank rakha to name se auto-generate hoga
              {subject.name.trim() ? `: ${initials(subject.name.trim())}` : ''}.
            </Text>
            <View style={styles.chipRow}>
              {KINDS.map((kind) => (
                <Chip
                  key={kind.value}
                  label={kind.label}
                  icon={kind.value === 'lab' ? 'lab' : 'book'}
                  tone={kind.value === 'lab' ? 'lab' : 'accent'}
                  selected={subject.kind === kind.value}
                  onPress={() => updateSubject(subject.key, { kind: kind.value })}
                />
              ))}
            </View>
          </Card>
        );
      })}
      <ListRow
        icon="add"
        tone="accent"
        title="Add subject"
        subtitle="Ek aur subject builder me add karo"
        onPress={addSubject}
      />

      <SectionTitle
        title="Lectures"
        subtitle={`${lectures.length} lecture${lectures.length === 1 ? '' : 's'} har week`}
      />
      {lectures.map((lecture, index) => {
        const startMinute = parseTimeInput(lecture.startText);
        const endMinute = parseTimeInput(lecture.endText);
        const lectureSubject = subjects.find((item) => item.key === lecture.subjectKey);
        const isLab = lectureSubject?.kind === 'lab';
        return (
          <Card key={lecture.key}>
            <View style={styles.cardHeader}>
              <IconBadge icon={isLab ? 'lab' : 'clock'} tone={isLab ? 'lab' : 'accent'} />
              <View style={styles.flexText}>
                <Text style={[styles.cardTitle, { color: colors.textPrimary }]}>
                  Lecture {index + 1} • {DAY_NAMES[lecture.day - 1]}
                </Text>
                <Text numberOfLines={1} style={[styles.caption, { color: colors.textSecondary }]}>
                  {lectureSubject?.name.trim() ||
                    lectureSubject?.code.trim() ||
                    'Subject select karo'}
                </Text>
              </View>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={`Remove lecture ${index + 1}`}
                onPress={() => {
                  setDirty(true);
                  setLectures((current) => current.filter((item) => item.key !== lecture.key));
                }}
                style={({ pressed }) => [
                  styles.removePill,
                  { backgroundColor: colors.dangerSubtle, opacity: pressed ? 0.75 : 1 },
                ]}>
                <AppIcon name="trash" size={15} color={colors.onDangerSubtle} />
                <Text style={[styles.removeLabel, { color: colors.onDangerSubtle }]}>Remove</Text>
              </Pressable>
            </View>

            <Text style={[styles.fieldLabel, { color: colors.textSecondary }]}>Subject</Text>
            <View style={styles.chipRow}>
              {subjects.map((subject) => (
                <Chip
                  key={subject.key}
                  label={subject.name.trim() || subject.code.trim() || 'Unnamed subject'}
                  icon={subject.kind === 'lab' ? 'lab' : 'book'}
                  tone={subject.kind === 'lab' ? 'lab' : 'accent'}
                  selected={lecture.subjectKey === subject.key}
                  onPress={() => updateLecture(lecture.key, { subjectKey: subject.key })}
                />
              ))}
            </View>

            <Text style={[styles.fieldLabel, { color: colors.textSecondary }]}>Day</Text>
            <View style={styles.chipRow}>
              {DAY_SHORT.map((dayName, dayIndex) => (
                <Chip
                  key={dayName}
                  label={dayName}
                  selected={lecture.day === dayIndex + 1}
                  onPress={() => updateLecture(lecture.key, { day: dayIndex + 1 })}
                />
              ))}
            </View>

            <View style={styles.fieldRow}>
              <InputField
                label="Start"
                value={lecture.startText}
                onChangeText={(startText) => updateLecture(lecture.key, { startText })}
                placeholder="Start HH:MM"
                keyboardType="numbers-and-punctuation"
              />
              <InputField
                label="End"
                value={lecture.endText}
                onChangeText={(endText) => updateLecture(lecture.key, { endText })}
                placeholder="End HH:MM"
                keyboardType="numbers-and-punctuation"
              />
              <InputField
                label="Room"
                value={lecture.room}
                onChangeText={(room) => updateLecture(lecture.key, { room })}
                placeholder="Room"
              />
            </View>
            {startMinute !== null && endMinute !== null ? (
              <View style={styles.metaRow}>
                <AppIcon name="clock" size={16} color={colors.accent} />
                <Text style={[styles.caption, { color: colors.textSecondary }]}>
                  {formatTime(startMinute)} – {formatTime(endMinute)}
                  {lecture.room.trim() ? ` • ${lecture.room.trim()}` : ' • Room TBA'}
                </Text>
              </View>
            ) : null}
          </Card>
        );
      })}
      <ListRow
        icon="add"
        tone="accent"
        title="Add lecture"
        subtitle="Weekly timetable me ek aur lecture add karo"
        onPress={addLecture}
      />

      <SectionTitle title="Preview" subtitle="Save karne se pehle final check" />
      <Card style={{ backgroundColor: colors.primaryContainer, borderColor: 'transparent' }}>
        <View style={styles.cardHeader}>
          <IconBadge icon="timetable" tone="accent" size={50} />
          <View style={styles.flexText}>
            <Text style={[styles.cardTitle, { color: colors.onPrimaryContainer }]}>
              Preview summary
            </Text>
            <Text style={[styles.summaryMeta, { color: colors.onPrimaryContainer }]}>
              {subjects.length} subject{subjects.length === 1 ? '' : 's'} • {lectures.length}{' '}
              lecture{lectures.length === 1 ? '' : 's'} per week
            </Text>
          </View>
          <Chip
            label={validation.errors.length ? 'Fix needed' : 'Ready'}
            icon={validation.errors.length ? 'warning' : 'success'}
            tone={validation.errors.length ? 'danger' : 'success'}
            selected
          />
        </View>
        <View style={styles.statRow}>
          {[
            { value: subjects.length, label: 'Subjects' },
            { value: lectures.length, label: 'Lectures / week' },
            { value: activeDays, label: activeDays === 1 ? 'Active day' : 'Active days' },
          ].map((stat) => (
            <View
              key={stat.label}
              style={[styles.statTile, { backgroundColor: colors.surfaceContainer }]}>
              <Text style={[styles.statValue, { color: colors.textPrimary }]}>{stat.value}</Text>
              <Text style={[styles.caption, { color: colors.textSecondary }]}>{stat.label}</Text>
            </View>
          ))}
        </View>
        <View style={styles.chipRow}>
          {DAY_SHORT.map((dayName, index) => (
            <Chip
              key={dayName}
              label={`${dayName} ${lecturesByDay[index]}`}
              tone="neutral"
              selected={lecturesByDay[index] > 0}
            />
          ))}
        </View>
      </Card>

      {validation.errors.length ? (
        <Callout
          icon="absent"
          tone="danger"
          title="Pehle ye fix karo"
          message={validation.errors.map((error) => `• ${error}`).join('\n')}
        />
      ) : null}
      {validation.warnings.length ? (
        <Callout
          icon="warning"
          tone="warning"
          title="Check kar lo"
          message={validation.warnings.map((warning) => `• ${warning}`).join('\n')}
        />
      ) : null}
      {!validation.errors.length ? (
        <Callout
          icon="success"
          tone="success"
          title="Ready to save"
          message="Duplicate lectures automatically merge honge."
        />
      ) : null}

      <View style={styles.actionRow}>
        <PillButton
          label="Cancel"
          icon="close"
          variant="tonal"
          disabled={saving}
          onPress={cancel}
          style={styles.cancelButton}
        />
        <PillButton
          label="Confirm & save"
          icon="check"
          disabled={saving}
          loading={saving}
          onPress={confirmSave}
          style={styles.saveButton}
        />
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  flexText: { flex: 1, gap: 3, minWidth: 0 },
  caption: { fontSize: 12.5, lineHeight: 17 },
  cardHeader: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  cardTitle: { fontSize: 17, lineHeight: 22, fontWeight: '800' },
  summaryMeta: { fontSize: 13, lineHeight: 18, opacity: 0.82 },
  fieldLabel: { fontSize: 12, fontWeight: '800', letterSpacing: 0.2 },
  fieldRow: { flexDirection: 'row', gap: spacing.sm },
  flexField: { flex: 1, minWidth: 0 },
  targetField: { width: 104 },
  chipRow: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  removePill: {
    minHeight: 36,
    borderRadius: 999,
    paddingHorizontal: 11,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  removeLabel: { fontSize: 12.5, fontWeight: '800' },
  metaRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  statRow: { flexDirection: 'row', gap: spacing.sm },
  statTile: { flex: 1, borderRadius: 18, padding: 12, gap: 2 },
  statValue: { fontSize: 26, lineHeight: 30, fontWeight: '800', letterSpacing: -0.5 },
  actionRow: { flexDirection: 'row', gap: spacing.md },
  cancelButton: { flex: 1 },
  saveButton: { flex: 2 },
});

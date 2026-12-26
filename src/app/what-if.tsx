import { useFocusEffect, useRouter } from 'expo-router';
import { useCallback, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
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
  spacing,
  toneColors,
  type IconName,
  type Tone,
} from '@/components/ui';
import {
  getSubjectAttendanceCounts,
  getTimetable,
  type SubjectAttendanceCounts,
} from '@/db/repository';
import {
  calculateAttendance,
  simulateAttendance,
  type AttendanceSummary,
  type AttendanceZone,
} from '@/domain/attendance';
import type { CanonicalTimetable } from '@/domain/timetable';
import { useDefaultsStore } from '@/store/defaults-store';
import { useTheme } from '@/theme/use-theme';
import { formatPercent } from '@/utils/date-time';

const zoneLabels: Record<AttendanceZone, string> = {
  'no-data': 'No data',
  safe: 'Safe',
  careful: 'Careful',
  danger: 'Danger',
};

function decisionText(summary: AttendanceSummary): string {
  if (summary.zone === 'no-data') return 'Pehle kuch lectures mark karo, phir simulation useful hoga.';
  if (summary.mustAttend > 0) {
    return `Is scenario ke baad target tak pahunchne ke liye next ${summary.mustAttend} lecture${summary.mustAttend === 1 ? '' : 's'} attend karne honge.`;
  }
  if (summary.canSkip > 0) {
    return `Is scenario ke baad bhi ${summary.canSkip} lecture${summary.canSkip === 1 ? '' : 's'} safely skip kar sakte ho.`;
  }
  return 'Is scenario ke baad next lecture skip mat karo.';
}

function clampCount(text: string): number {
  const value = Math.floor(Number(text));
  if (!Number.isFinite(value) || value < 0) return 0;
  return Math.min(value, 200);
}

export default function WhatIfScreen() {
  const router = useRouter();
  const { colors } = useTheme();
  const [timetable, setTimetable] = useState<CanonicalTimetable | null>(null);
  const [counts, setCounts] = useState<SubjectAttendanceCounts[]>([]);
  const [selectedSubjectId, setSelectedSubjectId] = useState<string>('overall');
  const [bunkText, setBunkText] = useState('1');
  const [attendText, setAttendText] = useState('0');
  const defaultTargetPercent = useDefaultsStore(
    (state) => state.defaultTargetPercent,
  );

  useFocusEffect(
    useCallback(() => {
      let active = true;
      Promise.all([getTimetable(), getSubjectAttendanceCounts()])
        .then(([loadedTimetable, loadedCounts]) => {
          if (!active) return;
          setTimetable(loadedTimetable);
          setCounts(loadedCounts);
        })
        .catch(() => {
          if (!active) return;
          setTimetable({ version: 1, subjects: [], slots: [], warnings: [] });
          setCounts([]);
        });
      return () => {
        active = false;
      };
    }, []),
  );

  const selectedSubject = timetable?.subjects.find(
    (subject) => subject.id === selectedSubjectId,
  );
  const targetPercent = selectedSubject?.targetPercent ?? defaultTargetPercent;

  const currentCounts = useMemo(() => {
    if (selectedSubjectId === 'overall') {
      return {
        present: counts.reduce((sum, count) => sum + count.present, 0),
        absent: counts.reduce((sum, count) => sum + count.absent, 0),
      };
    }
    const count = counts.find((item) => item.subjectId === selectedSubjectId);
    return { present: count?.present ?? 0, absent: count?.absent ?? 0 };
  }, [counts, selectedSubjectId]);

  const bunkCount = clampCount(bunkText);
  const attendCount = clampCount(attendText);
  const current = calculateAttendance(
    currentCounts.present,
    currentCounts.absent,
    targetPercent,
  );
  const projected = simulateAttendance(
    currentCounts.present,
    currentCounts.absent,
    attendCount,
    bunkCount,
    targetPercent,
  );
  const delta =
    current.percentage !== null && projected.percentage !== null
      ? projected.percentage - current.percentage
      : null;

  function zoneTone(zone: AttendanceZone): Tone {
    if (zone === 'safe') return 'success';
    if (zone === 'danger') return 'danger';
    if (zone === 'careful') return 'warning';
    return 'neutral';
  }

  function zoneIcon(zone: AttendanceZone): IconName {
    if (zone === 'safe') return 'success';
    if (zone === 'danger') return 'absent';
    if (zone === 'careful') return 'warning';
    return 'pending';
  }

  function stepper(
    label: string,
    subtitle: string,
    icon: IconName,
    tone: Tone,
    valueText: string,
    setValueText: (value: string) => void,
  ) {
    const value = clampCount(valueText);
    const toneValue = toneColors(colors, tone);
    return (
      <Card>
        <View style={styles.cardHeader}>
          <IconBadge icon={icon} tone={tone} />
          <View style={styles.flexText}>
            <Text style={[styles.cardTitle, { color: colors.textPrimary }]}>{label}</Text>
            <Text style={[styles.caption, { color: colors.textSecondary }]}>{subtitle}</Text>
          </View>
          <Chip label={`${value}`} tone={tone} selected />
        </View>
        <View style={styles.stepperRow}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`Decrease ${label}`}
            onPress={() => setValueText(String(Math.max(0, value - 1)))}
            style={({ pressed }) => [
              styles.stepButton,
              {
                backgroundColor: colors.surfaceContainer,
                opacity: pressed ? 0.75 : 1,
                transform: [{ scale: pressed ? 0.96 : 1 }],
              },
            ]}>
            <AppIcon name="remove" size={24} />
          </Pressable>
          <TextInput
            accessibilityLabel={label}
            value={valueText}
            onChangeText={(text) => setValueText(text.replace(/[^0-9]/g, '').slice(0, 3))}
            keyboardType="numeric"
            style={[
              styles.countInput,
              {
                backgroundColor: toneValue.subtle,
                borderColor: toneValue.base,
                color: toneValue.onSubtle,
              },
            ]}
          />
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`Increase ${label}`}
            onPress={() => setValueText(String(Math.min(200, value + 1)))}
            style={({ pressed }) => [
              styles.stepButton,
              {
                backgroundColor: colors.surfaceContainer,
                opacity: pressed ? 0.75 : 1,
                transform: [{ scale: pressed ? 0.96 : 1 }],
              },
            ]}>
            <AppIcon name="add" size={24} />
          </Pressable>
        </View>
        <View style={styles.chipRow}>
          {[0, 1, 3, 5, 10].map((preset) => (
            <Chip
              key={preset}
              label={`${preset}`}
              tone={tone}
              selected={value === preset}
              onPress={() => setValueText(String(preset))}
            />
          ))}
        </View>
      </Card>
    );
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

  const projectedTone = zoneTone(projected.zone);
  const currentTone = zoneTone(current.zone);

  return (
    <Screen keyboard>
      <ScreenHeader
        eyebrow="Attendance simulator"
        title="What-if simulator"
        subtitle="Bunk ya attend karne se pehle projected attendance check karo. Ye simulation kuch save nahi karta."
      />

      {timetable.subjects.length === 0 ? (
        <EmptyState
          icon="calculator"
          title="Timetable pehle add karo"
          message="Excel/CSV import, manual builder ya demo timetable se start karo."
          actionLabel="Go to Home"
          onAction={() => router.replace('/')}
        />
      ) : (
        <>
          <SectionTitle
            title="Kis ke liye simulate karein?"
            subtitle={
              selectedSubject
                ? `${selectedSubject.name} • Target ${selectedSubject.targetPercent}%`
                : `Overall • Target ${defaultTargetPercent}%`
            }
          />
          <View style={styles.chipRow}>
            {[
              { id: 'overall', label: 'Overall' },
              ...timetable.subjects.map((subject) => ({
                id: subject.id,
                label: subject.code || subject.name,
              })),
            ].map((option) => (
              <Chip
                key={option.id}
                label={option.label}
                icon={option.id === 'overall' ? 'insights' : 'book'}
                selected={selectedSubjectId === option.id}
                onPress={() => setSelectedSubjectId(option.id)}
              />
            ))}
          </View>

          <Card style={{ backgroundColor: colors.primaryContainer, borderColor: 'transparent' }}>
            <View style={styles.heroRow}>
              <View style={styles.heroText}>
                <Text style={[styles.heroLabel, { color: colors.onPrimaryContainer }]}>
                  CURRENT
                </Text>
                <Text style={[styles.currentPercent, { color: colors.onPrimaryContainer }]}>
                  {formatPercent(current.percentage)}
                </Text>
                <Text style={[styles.heroMeta, { color: colors.onPrimaryContainer }]}>
                  {current.present} present • {current.absent} absent
                </Text>
                <View style={styles.heroChips}>
                  <Chip
                    label={zoneLabels[current.zone]}
                    icon={zoneIcon(current.zone)}
                    tone={currentTone}
                    selected
                  />
                </View>
              </View>

              <AppIcon name="chevron" size={24} color={colors.onPrimaryContainer} />

              <View style={styles.projectedWrap}>
                <ProgressRing
                  value={projected.percentage}
                  label="projected"
                  tone={projectedTone === 'neutral' ? 'accent' : projectedTone}
                  size={116}
                  dark
                />
                <Chip
                  label={zoneLabels[projected.zone]}
                  icon={zoneIcon(projected.zone)}
                  tone={projectedTone}
                  selected
                />
              </View>
            </View>

            <View style={styles.heroFooter}>
              <View style={styles.flexText}>
                <Text style={[styles.heroLabel, { color: colors.onPrimaryContainer }]}>
                  PROJECTED ATTENDANCE
                </Text>
                <Text style={[styles.heroMeta, { color: colors.onPrimaryContainer }]}>
                  {projected.present} present • {projected.absent} absent • Target{' '}
                  {targetPercent}%
                </Text>
              </View>
              {delta !== null ? (
                <Chip
                  label={`${delta >= 0 ? '+' : ''}${delta.toFixed(1)}% change`}
                  icon="insights"
                  tone={delta >= 0 ? 'success' : 'danger'}
                  selected
                />
              ) : null}
            </View>
            <ProgressBar
              value={projected.percentage}
              tone={projectedTone === 'neutral' ? 'accent' : projectedTone}
              height={9}
            />
          </Card>

          {stepper(
            'Kitne lectures bunk karoge?',
            'Absent add hoga simulation me',
            'absent',
            'danger',
            bunkText,
            setBunkText,
          )}
          {stepper(
            'Kitne lectures attend karoge?',
            'Present add hoga simulation me',
            'success',
            'success',
            attendText,
            setAttendText,
          )}

          <Callout
            icon={zoneIcon(projected.zone)}
            tone={projectedTone}
            title={`${formatPercent(projected.percentage)} projected • ${zoneLabels[projected.zone]}`}
            message={decisionText(projected)}
          />

          <PillButton
            label="Reset simulation"
            icon="tune"
            variant="tonal"
            onPress={() => {
              setBunkText('1');
              setAttendText('0');
            }}
          />
        </>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  flexText: { flex: 1, gap: 3, minWidth: 0 },
  caption: { fontSize: 12.5, lineHeight: 17 },
  cardHeader: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  cardTitle: { fontSize: 17, lineHeight: 22, fontWeight: '800' },
  chipRow: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  heroRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  heroText: { flex: 1, gap: 4, minWidth: 0 },
  heroLabel: { fontSize: 11, fontWeight: '800', letterSpacing: 1.1, opacity: 0.78 },
  currentPercent: { fontSize: 42, lineHeight: 46, fontWeight: '800', letterSpacing: -1 },
  heroMeta: { fontSize: 13, lineHeight: 18, opacity: 0.84 },
  heroChips: { flexDirection: 'row', flexWrap: 'wrap', marginTop: 4 },
  projectedWrap: { alignItems: 'center', gap: spacing.sm },
  heroFooter: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  stepperRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.md,
  },
  stepButton: {
    width: 54,
    height: 54,
    borderRadius: 999,
    alignItems: 'center',
    justifyContent: 'center',
  },
  countInput: {
    flex: 1,
    minHeight: 58,
    borderWidth: 1,
    borderRadius: 18,
    paddingVertical: 10,
    textAlign: 'center',
    fontSize: 28,
    fontWeight: '800',
  },
});

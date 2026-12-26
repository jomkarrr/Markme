import { useFocusEffect, useRouter } from 'expo-router';
import { useCallback, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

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

  function stepper(
    label: string,
    valueText: string,
    setValueText: (value: string) => void,
    accent: { backgroundColor: string; color: string },
  ) {
    const value = clampCount(valueText);
    return (
      <View
        style={[styles.card, { backgroundColor: colors.card, borderColor: colors.border }]}>
        <Text style={[styles.cardTitle, { color: colors.textPrimary }]}>{label}</Text>
        <View style={styles.stepperRow}>
          <Pressable
            onPress={() => setValueText(String(Math.max(0, value - 1)))}
            style={[styles.stepButton, { backgroundColor: colors.surfaceContainer }]}>
            <Text style={[styles.stepButtonText, { color: colors.textPrimary }]}>−</Text>
          </Pressable>
          <TextInput
            value={valueText}
            onChangeText={(text) => setValueText(text.replace(/[^0-9]/g, '').slice(0, 3))}
            keyboardType="numeric"
            style={[
              styles.countInput,
              {
                backgroundColor: accent.backgroundColor,
                borderColor: colors.border,
                color: accent.color,
              },
            ]}
          />
          <Pressable
            onPress={() => setValueText(String(Math.min(200, value + 1)))}
            style={[styles.stepButton, { backgroundColor: colors.surfaceContainer }]}>
            <Text style={[styles.stepButtonText, { color: colors.textPrimary }]}>+</Text>
          </Pressable>
        </View>
        <View style={styles.chipRow}>
          {[0, 1, 3, 5, 10].map((preset) => (
            <Pressable
              key={preset}
              onPress={() => setValueText(String(preset))}
              style={[
                styles.chip,
                {
                  backgroundColor:
                    value === preset ? colors.accentSubtle : colors.surfaceContainer,
                },
              ]}>
              <Text
                style={{
                  color: value === preset ? colors.onAccentSubtle : colors.textPrimary,
                  fontWeight: '700',
                }}>
                {preset}
              </Text>
            </Pressable>
          ))}
        </View>
      </View>
    );
  }

  if (!timetable) {
    return (
      <SafeAreaView style={[styles.center, { backgroundColor: colors.background }]}>
        <ActivityIndicator color={colors.accent} />
      </SafeAreaView>
    );
  }

  const projectedZone = zoneColors(projected.zone);

  return (
    <SafeAreaView style={[styles.safeArea, { backgroundColor: colors.background }]}>
      <ScrollView contentContainerStyle={styles.container} keyboardShouldPersistTaps="handled">
        <Text style={[styles.title, { color: colors.textPrimary }]}>What-if simulator</Text>
        <Text style={{ color: colors.textSecondary }}>
          Bunk ya attend karne se pehle projected attendance check karo. Ye simulation kuch
          save nahi karta.
        </Text>

        {timetable.subjects.length === 0 ? (
          <View
            style={[styles.card, { backgroundColor: colors.card, borderColor: colors.border }]}>
            <Text style={[styles.cardTitle, { color: colors.textPrimary }]}>
              Timetable pehle add karo
            </Text>
            <Text style={{ color: colors.textSecondary }}>
              Excel/CSV import, manual builder ya demo timetable se start karo.
            </Text>
            <Pressable
              onPress={() => router.replace('/')}
              style={[styles.primaryButton, { backgroundColor: colors.primary }]}>
              <Text style={{ color: colors.onPrimary, fontWeight: '800' }}>Go to Home</Text>
            </Pressable>
          </View>
        ) : (
          <>
            <Text style={[styles.sectionTitle, { color: colors.textPrimary }]}>
              Kis ke liye simulate karein?
            </Text>
            <View style={styles.chipRow}>
              {[
                { id: 'overall', label: 'Overall' },
                ...timetable.subjects.map((subject) => ({
                  id: subject.id,
                  label: subject.code || subject.name,
                })),
              ].map((option) => {
                const selected = selectedSubjectId === option.id;
                return (
                  <Pressable
                    key={option.id}
                    onPress={() => setSelectedSubjectId(option.id)}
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
                      {option.label}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
            {selectedSubject ? (
              <Text style={{ color: colors.textSecondary }}>
                {selectedSubject.name} • Target {selectedSubject.targetPercent}%
              </Text>
            ) : (
              <Text style={{ color: colors.textSecondary }}>
                Overall • Target {defaultTargetPercent}%
              </Text>
            )}

            <View
              style={[styles.card, { backgroundColor: colors.card, borderColor: colors.border }]}>
              <Text style={[styles.cardLabel, { color: colors.textSecondary }]}>Current</Text>
              <Text style={[styles.currentPercent, { color: colors.textPrimary }]}>
                {formatPercent(current.percentage)}
              </Text>
              <Text style={{ color: colors.textSecondary }}>
                {current.present} present • {current.absent} absent • {zoneLabels[current.zone]}
              </Text>
            </View>

            {stepper('Kitne lectures bunk karoge?', bunkText, setBunkText, {
              backgroundColor: colors.dangerSubtle,
              color: colors.onDangerSubtle,
            })}
            {stepper('Kitne lectures attend karoge?', attendText, setAttendText, {
              backgroundColor: colors.successSubtle,
              color: colors.onSuccessSubtle,
            })}

            <View
              style={[
                styles.resultCard,
                { backgroundColor: colors.card, borderColor: colors.border },
              ]}>
              <View style={styles.resultHeader}>
                <View>
                  <Text style={[styles.cardLabel, { color: colors.textSecondary }]}>
                    Projected attendance
                  </Text>
                  <Text style={[styles.projectedPercent, { color: colors.textPrimary }]}>
                    {formatPercent(projected.percentage)}
                  </Text>
                </View>
                <View
                  style={[
                    styles.zoneBadge,
                    { backgroundColor: projectedZone.backgroundColor },
                  ]}>
                  <Text style={{ color: projectedZone.color, fontWeight: '800' }}>
                    {zoneLabels[projected.zone]}
                  </Text>
                </View>
              </View>
              <Text style={{ color: colors.textSecondary }}>
                {projected.present} present • {projected.absent} absent
                {delta !== null
                  ? ` • ${delta >= 0 ? '+' : ''}${delta.toFixed(1)}% change`
                  : ''}
              </Text>
              <Text style={[styles.decision, { color: colors.textPrimary }]}>
                {decisionText(projected)}
              </Text>
            </View>

            <Pressable
              onPress={() => {
                setBunkText('1');
                setAttendText('0');
              }}
              style={[styles.secondaryButton, { backgroundColor: colors.surfaceContainer }]}>
              <Text style={{ color: colors.textPrimary, fontWeight: '800' }}>
                Reset simulation
              </Text>
            </Pressable>
          </>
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
  sectionTitle: { fontSize: 20, fontWeight: '800' },
  card: { padding: 18, borderWidth: 1, borderRadius: 24, gap: 12 },
  resultCard: { padding: 20, borderWidth: 1, borderRadius: 28, gap: 10 },
  cardTitle: { fontSize: 18, fontWeight: '800' },
  cardLabel: { fontSize: 14, fontWeight: '800' },
  currentPercent: { fontSize: 36, fontWeight: '800' },
  projectedPercent: { fontSize: 48, fontWeight: '800' },
  resultHeader: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: 12,
  },
  zoneBadge: { paddingHorizontal: 12, paddingVertical: 7, borderRadius: 999 },
  decision: { fontWeight: '700', lineHeight: 21 },
  chipRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: { paddingHorizontal: 14, paddingVertical: 10, borderRadius: 999 },
  stepperRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 14,
  },
  stepButton: {
    width: 52,
    height: 52,
    borderRadius: 999,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stepButtonText: { fontSize: 28, fontWeight: '800' },
  countInput: {
    flex: 1,
    borderWidth: 1,
    borderRadius: 18,
    paddingVertical: 12,
    textAlign: 'center',
    fontSize: 28,
    fontWeight: '800',
  },
  primaryButton: {
    paddingVertical: 14,
    borderRadius: 999,
    alignItems: 'center',
  },
  secondaryButton: {
    paddingVertical: 14,
    borderRadius: 999,
    alignItems: 'center',
  },
});

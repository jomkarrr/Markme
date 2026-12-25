import { useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { ActivityIndicator, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { getTimetable } from '@/db/repository';
import type { CanonicalTimetable } from '@/domain/timetable';
import { useTheme } from '@/theme/use-theme';

const dayNames = [
  'Monday',
  'Tuesday',
  'Wednesday',
  'Thursday',
  'Friday',
  'Saturday',
  'Sunday',
];

function formatTime(minute: number) {
  const hours24 = Math.floor(minute / 60);
  const minutes = minute % 60;
  const period = hours24 >= 12 ? 'PM' : 'AM';
  const hours12 = hours24 % 12 || 12;

  return `${hours12}:${String(minutes).padStart(2, '0')} ${period}`;
}

export default function TimetableScreen() {
  const { colors } = useTheme();
  const [timetable, setTimetable] = useState<CanonicalTimetable | null>(null);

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

  if (!timetable) {
    return (
      <SafeAreaView style={[styles.center, { backgroundColor: colors.background }]}>
        <ActivityIndicator color={colors.accent} />
      </SafeAreaView>
    );
  }

  const subjectById = new Map(
    timetable.subjects.map((subject) => [subject.id, subject]),
  );

  return (
    <SafeAreaView style={[styles.safeArea, { backgroundColor: colors.background }]}>
      <ScrollView contentContainerStyle={styles.container}>
        <Text style={[styles.title, { color: colors.textPrimary }]}>Timetable</Text>

        {timetable.slots.length === 0 ? (
          <View
            style={[
              styles.emptyCard,
              { backgroundColor: colors.card, borderColor: colors.border },
            ]}>
            <Text style={[styles.emptyTitle, { color: colors.textPrimary }]}>
              No timetable yet
            </Text>
            <Text style={{ color: colors.textSecondary }}>
              Home se Excel, PDF, manual ya demo timetable add karo.
            </Text>
          </View>
        ) : (
          dayNames.map((dayName, index) => {
            const day = index + 1;
            const slots = timetable.slots.filter((slot) => slot.day === day);

            if (slots.length === 0) return null;

            return (
              <View key={dayName} style={styles.daySection}>
                <Text style={[styles.dayTitle, { color: colors.textPrimary }]}>
                  {dayName}
                </Text>

                {slots.map((slot) => {
                  const subject = subjectById.get(slot.subjectId);

                  return (
                    <View
                      key={slot.id}
                      style={[
                        styles.card,
                        { backgroundColor: colors.card, borderColor: colors.border },
                      ]}>
                      <View
                        style={[
                          styles.colorBar,
                          { backgroundColor: subject?.color ?? colors.accent },
                        ]}
                      />
                      <View style={styles.cardText}>
                        <Text style={[styles.subject, { color: colors.textPrimary }]}>
                          {subject?.name ?? 'Unknown subject'}
                        </Text>
                        <Text style={{ color: colors.textSecondary }}>
                          {formatTime(slot.startMinute)} – {formatTime(slot.endMinute)}
                          {'  •  '}
                          {slot.room}
                        </Text>
                      </View>
                    </View>
                  );
                })}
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
  container: { padding: 24, paddingBottom: 120, gap: 22 },
  title: { fontSize: 34, fontWeight: '800' },
  emptyCard: { padding: 20, borderWidth: 1, borderRadius: 24, gap: 6 },
  emptyTitle: { fontSize: 20, fontWeight: '700' },
  daySection: { gap: 10 },
  dayTitle: { fontSize: 20, fontWeight: '700' },
  card: {
    flexDirection: 'row',
    gap: 14,
    padding: 16,
    borderWidth: 1,
    borderRadius: 20,
  },
  colorBar: { width: 6, borderRadius: 999 },
  cardText: { flex: 1, gap: 4 },
  subject: { fontSize: 17, fontWeight: '700' },
});
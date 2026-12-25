import { useRouter } from 'expo-router';
import { useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { replaceTimetable } from '@/db/repository';
import { demoTimetable } from '@/domain/demo-timetable';
import { useThemeStore } from '@/store/theme-store';
import { useTheme } from '@/theme/use-theme';

const options = [
  {
    id: 'excel',
    title: 'Upload Excel / CSV',
    description: 'University timetable spreadsheet se import karo',
  },
  {
    id: 'pdf',
    title: 'Upload PDF',
    description: 'Text-based timetable PDF se import karo',
  },
  {
    id: 'manual',
    title: 'Build manually',
    description: 'Subjects aur lectures khud add karo',
  },
  {
    id: 'demo',
    title: 'Try demo timetable',
    description: 'Sample timetable ke saath app explore karo',
  },
] as const;

export default function HomeScreen() {
  const router = useRouter();
  const { colors, isDark } = useTheme();
  const setThemeMode = useThemeStore((state) => state.setThemeMode);
  const [loadingDemo, setLoadingDemo] = useState(false);

  async function handleOption(id: (typeof options)[number]['id'], title: string) {
    if (id !== 'demo') {
      Alert.alert(title, 'Ye flow agle steps me connect karenge.');
      return;
    }

    try {
      setLoadingDemo(true);
      await replaceTimetable(demoTimetable);
      router.push('/timetable');
    } catch {
      Alert.alert('Demo load nahi hua', 'Database me kuch problem aayi. Dobara try karo.');
    } finally {
      setLoadingDemo(false);
    }
  }

  return (
    <SafeAreaView style={[styles.safeArea, { backgroundColor: colors.background }]}>
      <ScrollView contentContainerStyle={styles.container}>
        <View style={styles.header}>
          <View style={styles.headerText}>
            <Text style={[styles.logo, { color: colors.textPrimary }]}>MarkMe</Text>
            <Text style={[styles.subtitle, { color: colors.textSecondary }]}>
              Any timetable format in. One clean timetable and attendance decision out.
            </Text>
          </View>

          <Pressable
            onPress={() => setThemeMode(isDark ? 'light' : 'dark')}
            style={[styles.themeButton, { backgroundColor: colors.surfaceContainer }]}>
            <Text style={{ color: colors.textPrimary, fontWeight: '700' }}>
              {isDark ? 'Light' : 'Dark'}
            </Text>
          </Pressable>
        </View>

        <View style={styles.options}>
          {options.map((option) => (
            <Pressable
              key={option.id}
              disabled={loadingDemo}
              onPress={() => handleOption(option.id, option.title)}
              style={({ pressed }) => [
                styles.card,
                {
                  backgroundColor: colors.card,
                  borderColor: colors.border,
                  opacity: pressed || loadingDemo ? 0.75 : 1,
                },
              ]}>
              <View style={styles.cardHeader}>
                <Text style={[styles.cardTitle, { color: colors.textPrimary }]}>
                  {option.title}
                </Text>
                {option.id === 'demo' && loadingDemo ? (
                  <ActivityIndicator color={colors.accent} />
                ) : null}
              </View>
              <Text style={{ color: colors.textSecondary }}>{option.description}</Text>
            </Pressable>
          ))}
        </View>

        <Text style={[styles.privacy, { color: colors.textSecondary }]}>
          No login needed. Your timetable stays on this device.
        </Text>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: { flex: 1 },
  container: { padding: 24, paddingBottom: 120, gap: 28 },
  header: { flexDirection: 'row', alignItems: 'flex-start', gap: 16 },
  headerText: { flex: 1, gap: 8 },
  logo: { fontSize: 42, fontWeight: '800' },
  subtitle: { fontSize: 16, lineHeight: 23 },
  themeButton: {
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: 999,
  },
  options: { gap: 14 },
  card: {
    padding: 20,
    borderWidth: 1,
    borderRadius: 24,
    gap: 6,
  },
  cardHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
  },
  cardTitle: { fontSize: 19, fontWeight: '700' },
  privacy: { textAlign: 'center', fontSize: 13 },
});
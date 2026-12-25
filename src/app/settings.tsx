import { useRouter } from 'expo-router';
import { useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { clearTimetableData } from '@/db/repository';
import { useThemeStore } from '@/store/theme-store';
import type { ColorChoice, ThemeMode } from '@/theme/tokens';
import { useTheme } from '@/theme/use-theme';

const themeModes: { value: ThemeMode; label: string; description: string }[] = [
  { value: 'system', label: 'System', description: 'Follow phone appearance' },
  { value: 'light', label: 'Light', description: 'Always use light theme' },
  { value: 'dark', label: 'Dark', description: 'Always use dark theme' },
];

const palettes: { value: ColorChoice; label: string; swatch: string }[] = [
  { value: 'graphite', label: 'Graphite', swatch: '#3F3F46' },
  { value: 'indigo', label: 'Indigo', swatch: '#3730A3' },
  { value: 'ocean', label: 'Ocean', swatch: '#0369A1' },
  { value: 'violet', label: 'Violet', swatch: '#7C3AED' },
];

export default function SettingsScreen() {
  const router = useRouter();
  const { colors, isDark, resolvedTheme } = useTheme();
  const themeMode = useThemeStore((state) => state.themeMode);
  const colorChoice = useThemeStore((state) => state.colorChoice);
  const pureBlack = useThemeStore((state) => state.pureBlack);
  const setThemeMode = useThemeStore((state) => state.setThemeMode);
  const setColorChoice = useThemeStore((state) => state.setColorChoice);
  const setPureBlack = useThemeStore((state) => state.setPureBlack);
  const [deleting, setDeleting] = useState(false);

  async function deleteData() {
    try {
      setDeleting(true);
      await clearTimetableData();
      Alert.alert('Data deleted', 'Timetable aur attendance is device se delete ho gaye.', [
        { text: 'OK', onPress: () => router.replace('/') },
      ]);
    } catch {
      Alert.alert('Delete nahi hua', 'Dobara try karo.');
    } finally {
      setDeleting(false);
    }
  }

  function confirmDelete() {
    Alert.alert(
      'Delete timetable and attendance?',
      'Ye action undo nahi hoga. Theme settings aur calendar events delete nahi honge.',
      [
        { text: 'Cancel', style: 'cancel' },
        { text: 'Delete', style: 'destructive', onPress: deleteData },
      ],
    );
  }

  return (
    <SafeAreaView style={[styles.safeArea, { backgroundColor: colors.background }]}>
      <ScrollView contentContainerStyle={styles.container}>
        <Pressable
          onPress={() => router.back()}
          style={[styles.backButton, { backgroundColor: colors.surfaceContainer }]}>
          <Text style={{ color: colors.textPrimary, fontWeight: '800' }}>‹ Back</Text>
        </Pressable>

        <View style={styles.heading}>
          <Text style={[styles.title, { color: colors.textPrimary }]}>Settings</Text>
          <Text style={{ color: colors.textSecondary }}>
            Appearance aur local data controls.
          </Text>
        </View>

        <View
          style={[
            styles.previewCard,
            { backgroundColor: colors.card, borderColor: colors.border },
          ]}>
          <Text style={[styles.previewLabel, { color: colors.textSecondary }]}>
            Live preview • {resolvedTheme === 'dark' ? 'Dark' : 'Light'}
            {isDark && pureBlack ? ' • Pure black' : ''}
          </Text>
          <Text style={[styles.previewTitle, { color: colors.textPrimary }]}>
            MarkMe attendance
          </Text>
          <Text style={{ color: colors.textSecondary }}>
            82.5% • You can safely skip 2 lectures.
          </Text>
          <View style={styles.previewRow}>
            <View style={[styles.previewPill, { backgroundColor: colors.accentSubtle }]}>
              <Text style={{ color: colors.onAccentSubtle, fontWeight: '800' }}>
                Next lecture
              </Text>
            </View>
            <View style={[styles.previewPill, { backgroundColor: colors.successSubtle }]}>
              <Text style={{ color: colors.onSuccessSubtle, fontWeight: '800' }}>Safe</Text>
            </View>
          </View>
        </View>

        <Text style={[styles.sectionTitle, { color: colors.textPrimary }]}>Appearance</Text>
        <View style={styles.optionGroup}>
          {themeModes.map((mode) => {
            const selected = themeMode === mode.value;
            return (
              <Pressable
                key={mode.value}
                onPress={() => setThemeMode(mode.value)}
                style={[
                  styles.optionCard,
                  {
                    backgroundColor: selected ? colors.accentSubtle : colors.card,
                    borderColor: selected ? colors.accent : colors.border,
                  },
                ]}>
                <Text
                  style={{
                    color: selected ? colors.onAccentSubtle : colors.textPrimary,
                    fontWeight: '800',
                    fontSize: 17,
                  }}>
                  {mode.label}
                </Text>
                <Text
                  style={{
                    color: selected ? colors.onAccentSubtle : colors.textSecondary,
                  }}>
                  {mode.description}
                </Text>
              </Pressable>
            );
          })}
        </View>

        <View
          style={[
            styles.rowCard,
            { backgroundColor: colors.card, borderColor: colors.border },
          ]}>
          <View style={styles.rowText}>
            <Text style={[styles.rowTitle, { color: colors.textPrimary }]}>Pure black</Text>
            <Text style={{ color: colors.textSecondary }}>
              OLED-friendly black background. Dark theme me hi available hai.
            </Text>
          </View>
          <Switch
            value={pureBlack}
            disabled={!isDark}
            onValueChange={setPureBlack}
            trackColor={{ false: colors.surfaceHigh, true: colors.accent }}
            thumbColor={colors.card}
          />
        </View>

        <Text style={[styles.sectionTitle, { color: colors.textPrimary }]}>
          Colour palette
        </Text>
        <View style={styles.paletteGrid}>
          {palettes.map((palette) => {
            const selected = colorChoice === palette.value;
            return (
              <Pressable
                key={palette.value}
                onPress={() => setColorChoice(palette.value)}
                style={[
                  styles.paletteCard,
                  {
                    backgroundColor: selected ? colors.accentSubtle : colors.card,
                    borderColor: selected ? colors.accent : colors.border,
                  },
                ]}>
                <View style={[styles.swatch, { backgroundColor: palette.swatch }]} />
                <Text
                  style={{
                    color: selected ? colors.onAccentSubtle : colors.textPrimary,
                    fontWeight: '800',
                  }}>
                  {palette.label}
                </Text>
              </Pressable>
            );
          })}
        </View>

        <Text style={[styles.sectionTitle, { color: colors.textPrimary }]}>Data</Text>
        <View
          style={[
            styles.card,
            { backgroundColor: colors.card, borderColor: colors.border },
          ]}>
          <Text style={[styles.rowTitle, { color: colors.textPrimary }]}>
            Local-first, no login
          </Text>
          <Text style={{ color: colors.textSecondary, lineHeight: 21 }}>
            MarkMe timetable aur attendance sirf is device ke local SQLite database me
            rakhta hai. Koi account, cloud sync ya backend setup nahi hai.
          </Text>
          <Pressable
            disabled={deleting}
            onPress={confirmDelete}
            style={[styles.deleteButton, { backgroundColor: colors.dangerSubtle }]}>
            {deleting ? (
              <ActivityIndicator color={colors.onDangerSubtle} />
            ) : (
              <Text style={{ color: colors.onDangerSubtle, fontWeight: '800' }}>
                Delete timetable & attendance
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
  container: { padding: 24, paddingBottom: 120, gap: 18 },
  backButton: {
    alignSelf: 'flex-start',
    paddingHorizontal: 14,
    paddingVertical: 9,
    borderRadius: 999,
  },
  heading: { gap: 6 },
  title: { fontSize: 34, fontWeight: '800' },
  sectionTitle: { fontSize: 22, fontWeight: '800', marginTop: 8 },
  previewCard: { padding: 20, borderWidth: 1, borderRadius: 24, gap: 8 },
  previewLabel: { fontWeight: '800' },
  previewTitle: { fontSize: 24, fontWeight: '800' },
  previewRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 4 },
  previewPill: { paddingHorizontal: 12, paddingVertical: 8, borderRadius: 999 },
  optionGroup: { gap: 12 },
  optionCard: { padding: 18, borderWidth: 1, borderRadius: 22, gap: 4 },
  rowCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 16,
    padding: 18,
    borderWidth: 1,
    borderRadius: 22,
  },
  rowText: { flex: 1, gap: 4 },
  rowTitle: { fontSize: 17, fontWeight: '800' },
  paletteGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 12 },
  paletteCard: {
    width: '47%',
    flexGrow: 1,
    padding: 16,
    borderWidth: 1,
    borderRadius: 22,
    gap: 10,
  },
  swatch: { width: 34, height: 34, borderRadius: 999 },
  card: { padding: 20, borderWidth: 1, borderRadius: 24, gap: 12 },
  deleteButton: {
    paddingVertical: 14,
    borderRadius: 999,
    alignItems: 'center',
  },
});

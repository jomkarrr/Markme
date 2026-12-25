import { StyleSheet, Text, View } from 'react-native';

import { useTheme } from '@/theme/use-theme';

export default function AttendanceScreen() {
  const { colors } = useTheme();

  return (
    <View style={[styles.container, { backgroundColor: colors.background }]}>
      <Text style={[styles.title, { color: colors.textPrimary }]}>Attendance</Text>
      <Text style={{ color: colors.textSecondary }}>
        Subject-wise attendance yahan aayegi.
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, padding: 24, justifyContent: 'center', gap: 8 },
  title: { fontSize: 32, fontWeight: '700' },
});
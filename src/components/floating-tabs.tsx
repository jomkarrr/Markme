import { Tabs } from 'expo-router';
import type { ComponentProps } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { AppIcon, radii, type IconName } from '@/components/ui';
import { useTheme } from '@/theme/use-theme';

type BottomTabBarProps = Parameters<NonNullable<ComponentProps<typeof Tabs>['tabBar']>>[0];

const TAB_META: Record<string, { label: string; icon: IconName }> = {
  index: { label: 'Home', icon: 'home' },
  attendance: { label: 'Attendance', icon: 'attendance' },
  timetable: { label: 'Timetable', icon: 'timetable' },
  calendar: { label: 'Calendar', icon: 'calendar' },
};

function FloatingTabBar({ state, descriptors, emitter, navigateToTab, insets }: BottomTabBarProps) {
  const { colors, isDark } = useTheme();
  const visibleRoutes = state.routes.filter((route) => TAB_META[route.name]);
  const focusedRoute = state.routes[state.index];

  return (
    <View
      pointerEvents="box-none"
      style={[styles.wrap, { paddingBottom: Math.max(insets.bottom, 10) }]}>
      <View
        style={[
          styles.bar,
          {
            backgroundColor: colors.card,
            borderColor: isDark ? colors.border : 'transparent',
            shadowColor: colors.textPrimary,
            shadowOpacity: isDark ? 0.28 : 0.13,
          },
        ]}>
        {visibleRoutes.map((route) => {
          const meta = TAB_META[route.name];
          const focused = focusedRoute?.key === route.key;
          const options = descriptors[route.key]?.options;
          const label =
            typeof options?.tabBarLabel === 'string'
              ? options.tabBarLabel
              : typeof options?.title === 'string'
                ? options.title
                : meta.label;

          return (
            <Pressable
              key={route.key}
              accessibilityRole="tab"
              accessibilityLabel={label}
              accessibilityState={{ selected: focused }}
              onPress={() => {
                const event = emitter.emit({
                  type: 'tabPress',
                  target: route.key,
                  canPreventDefault: true,
                });
                if (!focused && !event.defaultPrevented) {
                  navigateToTab(route.key);
                }
              }}
              onLongPress={() => {
                emitter.emit({ type: 'tabLongPress', target: route.key });
              }}
              style={({ pressed }) => [
                styles.tab,
                {
                  backgroundColor: focused ? colors.accentSubtle : 'transparent',
                  opacity: pressed ? 0.76 : 1,
                  transform: [{ scale: pressed ? 0.97 : 1 }],
                },
              ]}>
              <AppIcon
                name={meta.icon}
                size={23}
                color={focused ? colors.accent : colors.textSecondary}
              />
              <Text
                numberOfLines={1}
                style={[
                  styles.label,
                  { color: focused ? colors.accent : colors.textSecondary },
                ]}>
                {label}
              </Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

export default function FloatingTabs() {
  const { colors } = useTheme();
  return (
    <Tabs
      tabBar={(props) => <FloatingTabBar {...props} />}
      screenOptions={{
        headerShown: false,
        sceneStyle: { backgroundColor: colors.background },
      }}>
      <Tabs.Screen name="index" options={{ title: 'Home', tabBarLabel: 'Home' }} />
      <Tabs.Screen
        name="attendance"
        options={{ title: 'Attendance', tabBarLabel: 'Attendance' }}
      />
      <Tabs.Screen
        name="timetable"
        options={{ title: 'Timetable', tabBarLabel: 'Timetable' }}
      />
      <Tabs.Screen
        name="calendar"
        options={{ title: 'Calendar', tabBarLabel: 'Calendar' }}
      />
      {/* Pushed flows stay routable but never appear in the floating bar. */}
      <Tabs.Screen name="settings" options={{ href: null, title: 'Settings' }} />
      <Tabs.Screen name="import-preview" options={{ href: null, title: 'Import preview' }} />
      <Tabs.Screen name="manual-builder" options={{ href: null, title: 'Build manually' }} />
      <Tabs.Screen name="what-if" options={{ href: null, title: 'What-if simulator' }} />
    </Tabs>
  );
}

const styles = StyleSheet.create({
  wrap: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    paddingHorizontal: 16,
    alignItems: 'center',
  },
  bar: {
    width: '100%',
    maxWidth: 560,
    minHeight: 72,
    borderRadius: 28,
    borderWidth: 1,
    padding: 7,
    flexDirection: 'row',
    gap: 4,
    shadowOffset: { width: 0, height: 12 },
    shadowRadius: 28,
    elevation: 10,
  },
  tab: {
    flex: 1,
    minHeight: 58,
    borderRadius: radii.panel,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 3,
    paddingHorizontal: 4,
  },
  label: { fontSize: 11.5, fontWeight: '800' },
});

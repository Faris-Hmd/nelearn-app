import React from 'react';
import { StyleSheet, View } from 'react-native';
import { Tabs } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useApp } from '@/context/AppContext';
import { Colors, Fonts, Radius } from '@/lib/theme';

function TabBarIcon({
  name,
  focused,
  color,
  size,
}: {
  name: keyof typeof Ionicons.glyphMap;
  focused: boolean;
  color: string;
  size: number;
}) {
  return (
    <View style={styles.iconWrap}>
      {focused && <View style={styles.activeIndicator} />}
      <View style={[styles.iconPill, focused && styles.iconPillActive]}>
        <Ionicons name={name} size={size - 4} color={color} />
      </View>
    </View>
  );
}

export default function TabsLayout() {
  const { t, unreadCount } = useApp();
  const insets = useSafeAreaInsets();

  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: Colors.brand,
        tabBarInactiveTintColor: Colors.textSecondary,
        tabBarStyle: {
          backgroundColor: Colors.card,
          borderTopColor: Colors.border,
          height: 52 + insets.bottom,
          paddingBottom: Math.max(4, insets.bottom),
          paddingTop: 4,
        },
        tabBarLabelStyle: { fontSize: 11, fontFamily: Fonts.bold, marginTop: 1 },
      }}
    >
      <Tabs.Screen
        name="index"
        options={{
          title: t('tabCourses'),
          tabBarIcon: ({ color, size, focused }) => (
            <TabBarIcon
              name={focused ? 'book' : 'book-outline'}
              focused={focused}
              size={size}
              color={typeof color === 'string' ? color : Colors.brand}
            />
          ),
        }}
      />
      <Tabs.Screen
        name="notifications"
        options={{
          title: t('tabNotifications'),
          tabBarBadge: unreadCount > 0 ? unreadCount : undefined,
          tabBarBadgeStyle: { backgroundColor: Colors.brand, color: '#fff', fontSize: 11 },
          tabBarIcon: ({ color, size, focused }) => (
            <TabBarIcon
              name={focused ? 'notifications' : 'notifications-outline'}
              focused={focused}
              size={size}
              color={typeof color === 'string' ? color : Colors.brand}
            />
          ),
        }}
      />
      <Tabs.Screen
        name="profile"
        options={{
          title: t('tabProfile'),
          tabBarIcon: ({ color, size, focused }) => (
            <TabBarIcon
              name={focused ? 'person' : 'person-outline'}
              focused={focused}
              size={size}
              color={typeof color === 'string' ? color : Colors.brand}
            />
          ),
        }}
      />
    </Tabs>
  );
}

const styles = StyleSheet.create({
  iconWrap: {
    alignItems: 'center',
    justifyContent: 'center',
    width: 48,
    height: 24,
  },
  activeIndicator: {
    position: 'absolute',
    top: -5,
    width: 24,
    height: 2.5,
    borderRadius: Radius.full,
    backgroundColor: Colors.brand,
  },
  iconPill: {
    width: 42,
    height: 24,
    borderRadius: Radius.full,
    alignItems: 'center',
    justifyContent: 'center',
  },
  iconPillActive: {
    backgroundColor: Colors.primaryLight,
  },
});

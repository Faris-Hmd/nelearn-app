import React from 'react';
import { Dimensions, Easing, StyleSheet, View } from 'react-native';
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
        <Ionicons name={name} size={size - 5} color={color} />
      </View>
    </View>
  );
}

const SCREEN_W = Dimensions.get('window').width;

export default function TabsLayout() {
  const { t, unreadCount, pendingHomeworkCount, isRTL } = useApp();
  const insets = useSafeAreaInsets();

  return (
    <Tabs
      detachInactiveScreens={false}
      screenOptions={{
        headerShown: false,
        lazy: false,
        freezeOnBlur: false,
        sceneStyleInterpolator: ({ current }) => ({
          sceneStyle: {
            transform: [
              {
                translateX: current.progress.interpolate({
                  inputRange: [-1, 0, 1],
                  outputRange: isRTL ? [SCREEN_W, 0, -SCREEN_W] : [-SCREEN_W, 0, SCREEN_W],
                }),
              },
            ],
          },
        }),
        transitionSpec: {
          animation: 'timing',
          config: { duration: 220, easing: Easing.out(Easing.cubic) },
        },
        tabBarActiveTintColor: Colors.brand,
        tabBarInactiveTintColor: Colors.textSecondary,
        tabBarStyle: {
          backgroundColor: Colors.card,
          borderTopColor: Colors.border,
          height: 60 + insets.bottom,
          paddingBottom: Math.max(8, insets.bottom),
          paddingTop: 4,
        },
        tabBarAllowFontScaling: false,
        tabBarItemStyle: { paddingVertical: 0 },
        tabBarLabelStyle: {
          fontSize: 10.5,
          fontFamily: Fonts.bold,
          lineHeight: 15,
          width: '100%',
          textAlign: 'center',
          marginTop: 1,
          includeFontPadding: false,
        },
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
        name="homework"
        options={{
          title: t('tabHomework'),
          tabBarBadge: pendingHomeworkCount > 0 ? pendingHomeworkCount : undefined,
          tabBarBadgeStyle: { backgroundColor: Colors.brand, color: '#fff', fontSize: 11 },
          tabBarIcon: ({ color, size, focused }) => (
            <TabBarIcon
              name={focused ? 'document-text' : 'document-text-outline'}
              focused={focused}
              size={size}
              color={typeof color === 'string' ? color : Colors.brand}
            />
          ),
        }}
      />
      <Tabs.Screen
        name="schedule"
        options={{
          title: t('tabSchedule'),
          tabBarIcon: ({ color, size, focused }) => (
            <TabBarIcon
              name={focused ? 'calendar' : 'calendar-outline'}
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
    height: 22,
  },
  activeIndicator: {
    position: 'absolute',
    top: -4,
    width: 24,
    height: 2.5,
    borderRadius: Radius.full,
    backgroundColor: Colors.brand,
  },
  iconPill: {
    width: 40,
    height: 22,
    borderRadius: Radius.full,
    alignItems: 'center',
    justifyContent: 'center',
  },
  iconPillActive: {
    backgroundColor: Colors.primaryLight,
  },
});

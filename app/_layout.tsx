import React, { useEffect } from 'react';
import { View } from 'react-native';
import {
  Cairo_400Regular,
  Cairo_600SemiBold,
  Cairo_700Bold,
  Cairo_800ExtraBold,
  useFonts,
} from '@expo-google-fonts/cairo';
import { Stack, useRootNavigationState, useRouter, useSegments } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { SplashOverlay } from '@/components/SplashOverlay';
import { AppProvider, useApp } from '@/context/AppContext';
import { setupNotificationListeners } from '@/lib/notifications';
import { Colors } from '@/lib/theme';

function RootNavigator() {
  const { ready, session, isRTL } = useApp();
  const segments = useSegments();
  const router = useRouter();
  const navState = useRootNavigationState();

  const [fontsLoaded] = useFonts({
    Cairo_400Regular,
    Cairo_600SemiBold,
    Cairo_700Bold,
    Cairo_800ExtraBold,
  });

  const appReady = ready && fontsLoaded;

  useEffect(() => {
    if (appReady) {
      SplashScreen.hideAsync().catch(() => {});
    }
  }, [appReady]);

  useEffect(() => {
    if (!appReady || !navState?.key || !session) return;
    return setupNotificationListeners((homeworkId) => {
      router.push(`/homework/${homeworkId}` as any);
    });
  }, [appReady, navState?.key, session, router]);

  useEffect(() => {
    if (!appReady || !navState?.key) return;
    const inLogin = segments[0] === 'login';
    if (!session && !inLogin) {
      router.replace('/login');
    } else if (session && inLogin) {
      router.replace('/(tabs)');
    }
  }, [appReady, navState?.key, session, segments, router]);

  return (
    <View style={{ flex: 1, backgroundColor: Colors.bg, direction: isRTL ? 'rtl' : 'ltr' }}>
      <StatusBar style="light" />
      <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: Colors.bg } }}>
        <Stack.Screen name="login" />
        <Stack.Screen name="(tabs)" />
        <Stack.Screen name="course/[id]" />
        <Stack.Screen name="material/[id]" />
        <Stack.Screen name="homework/[id]" />
      </Stack>
      <SplashOverlay ready={appReady} />
    </View>
  );
}

export default function RootLayout() {
  return (
    <AppProvider>
      <RootNavigator />
    </AppProvider>
  );
}

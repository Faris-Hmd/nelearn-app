import Constants from 'expo-constants';
import { Platform } from 'react-native';
import { supabase } from './supabase';

export async function registerPushTokenIfPossible(studentId: string): Promise<void> {
  try {
    if (Platform.OS === 'web') return;
    // Skip in Expo Go (remote push notifications require a dev/standalone APK build)
    if (Constants.appOwnership === 'expo') return;

    const projectId =
      Constants.expoConfig?.extra?.eas?.projectId ?? Constants.easConfig?.projectId;
    if (!projectId) return;

    const Notifications = await import('expo-notifications');
    const { status: existing } = await Notifications.getPermissionsAsync();
    let finalStatus = existing;
    if (existing !== 'granted') {
      const { status } = await Notifications.requestPermissionsAsync();
      finalStatus = status;
    }
    if (finalStatus !== 'granted') return;

    const tokenRes = await Notifications.getExpoPushTokenAsync({ projectId });
    if (!tokenRes?.data) return;

    await supabase.from('push_tokens').upsert(
      {
        token: tokenRes.data,
        student_id: studentId,
        platform: Platform.OS === 'ios' ? 'ios' : 'android',
      },
      { onConflict: 'token' },
    );
  } catch {
    // Non-fatal
  }
}

import Constants from 'expo-constants';
import { Platform } from 'react-native';
import { translate, type Lang } from './i18n';
import { supabase } from './supabase';
import type { HomeworkItem } from './types';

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

export function setupNotificationListeners(
  onOpenHomework: (homeworkId: number) => void,
): () => void {
  if (Platform.OS === 'web') {
    return () => {};
  }

  let sub: { remove: () => void } | null = null;
  let cancelled = false;

  import('expo-notifications')
    .then(async (Notifications) => {
      if (cancelled) return;
      Notifications.setNotificationHandler({
        handleNotification: async () => ({
          shouldShowAlert: true,
          shouldPlaySound: true,
          shouldSetBadge: true,
          shouldShowBanner: true,
          shouldShowList: true,
        }),
      });

      if (Platform.OS === 'android') {
        await Notifications.setNotificationChannelAsync('homework', {
          name: 'Homework Reminders',
          importance: Notifications.AndroidImportance.HIGH,
        }).catch(() => {});
      }

      Notifications.getLastNotificationResponseAsync()
        .then((resp) => {
          const hwId = Number((resp?.notification?.request?.content?.data as any)?.homework_id ?? 0);
          if (hwId > 0) onOpenHomework(hwId);
        })
        .catch(() => {});

      sub = Notifications.addNotificationResponseReceivedListener((resp) => {
        const hwId = Number((resp.notification.request.content.data as any)?.homework_id ?? 0);
        if (hwId > 0) onOpenHomework(hwId);
      });
    })
    .catch(() => {});

  return () => {
    cancelled = true;
    sub?.remove();
  };
}

export async function syncHomeworkLocalReminders(
  items: Array<{ homework: HomeworkItem; submitted: boolean }>,
  lang: Lang = 'ar',
): Promise<void> {
  try {
    if (Platform.OS === 'web') return;

    const Notifications = await import('expo-notifications');
    const { status: existing } = await Notifications.getPermissionsAsync();
    let finalStatus = existing;
    if (existing !== 'granted') {
      const { status } = await Notifications.requestPermissionsAsync();
      finalStatus = status;
    }
    if (finalStatus !== 'granted') return;

    if (Platform.OS === 'android') {
      await Notifications.setNotificationChannelAsync('homework', {
        name: 'Homework Reminders',
        importance: Notifications.AndroidImportance.HIGH,
      }).catch(() => {});
    }

    const scheduled = await Notifications.getAllScheduledNotificationsAsync();
    for (const s of scheduled) {
      if ((s.content.data as any)?.kind === 'hw_deadline_reminder') {
        await Notifications.cancelScheduledNotificationAsync(s.identifier).catch(() => {});
      }
    }

    const nowMs = Date.now();
    for (const { homework, submitted } of items) {
      if (submitted || homework.status !== 'published') continue;
      const dueMs = new Date(homework.due_at).getTime();
      if (!Number.isFinite(dueMs) || dueMs <= nowMs) continue;

      const title = lang === 'ar' ? (homework.title_ar || homework.title) : homework.title;
      const offsets = [
        { hours: 24, body: translate(lang, 'hwReminder24Title') },
        { hours: 2, body: translate(lang, 'hwReminder2Title') },
      ];

      for (const off of offsets) {
        const triggerMs = dueMs - off.hours * 3600 * 1000;
        if (triggerMs > nowMs + 60 * 1000) {
          await Notifications.scheduleNotificationAsync({
            content: {
              title,
              body: off.body,
              sound: true,
              data: {
                kind: 'hw_deadline_reminder',
                homework_id: homework.id,
                course_id: homework.course_id,
              },
            },
            trigger: {
              type: Notifications.SchedulableTriggerInputTypes.DATE,
              date: new Date(triggerMs),
            },
          });
        }
      }
    }
  } catch {
    // Non-fatal
  }
}

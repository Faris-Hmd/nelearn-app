import React, { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
  Pressable,
  RefreshControl,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { NelearnLogo } from '@/components/NelearnLogo';
import { useApp } from '@/context/AppContext';
import { getLocalNotifications, markLocalNotificationRead } from '@/lib/db';
import { supabase } from '@/lib/supabase';
import { Colors, Fonts, Radius, Spacing } from '@/lib/theme';
import type { NotificationItem } from '@/lib/types';

export default function NotificationsScreen() {
  const router = useRouter();
  const { profile, syncing, catalogVersion, isRTL, t, syncNow, bumpCatalog } = useApp();
  const [items, setItems] = useState<NotificationItem[]>([]);
  const [localLoaded, setLocalLoaded] = useState(false);

  const dirStyle = { textAlign: 'left', writingDirection: isRTL ? 'rtl' : 'ltr' } as const;

  useEffect(() => {
    getLocalNotifications()
      .then(setItems)
      .catch(() => {})
      .finally(() => setLocalLoaded(true));
  }, [catalogVersion]);

  async function handleTap(n: NotificationItem) {
    if (!n.is_read) {
      await markLocalNotificationRead(n.id);
      setItems((prev) => prev.map((x) => (x.id === n.id ? { ...x, is_read: true } : x)));
      if (profile && !profile.is_admin) {
        supabase
          .from('notification_reads')
          .upsert({ notification_id: n.id, student_id: profile.student_id })
          .then(() => {});
      }
      bumpCatalog();
    }
    if (
      (n.type === 'new_homework' || n.type === 'homework_graded' || n.type === 'homework_reminder') &&
      n.ref_id
    ) {
      router.push(`/homework/${n.ref_id}` as any);
      return;
    }
    if (n.course_id) {
      router.push(`/course/${n.course_id}` as any);
    }
  }

  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
      <View style={styles.header}>
        <View style={styles.headerRow}>
          <Text style={[styles.title, dirStyle]}>{t('notificationsTitle')}</Text>
          <NelearnLogo size="sm" />
        </View>
      </View>

      <FlatList
        data={items}
        keyExtractor={(item) => String(item.id)}
        contentContainerStyle={styles.list}
        refreshControl={
          <RefreshControl refreshing={syncing} onRefresh={() => syncNow(true)} colors={[Colors.primary]} />
        }
        ListEmptyComponent={
          !localLoaded || syncing ? (
            <View style={styles.emptyBox}>
              <ActivityIndicator size="large" color={Colors.brand} />
              <Text style={styles.emptyText}>{t('loadingNotifications')}</Text>
            </View>
          ) : (
            <View style={styles.emptyBox}>
              <Ionicons name="notifications-off-outline" size={44} color={Colors.textSecondary} />
              <Text style={styles.emptyText}>{t('noNotifications')}</Text>
            </View>
          )
        }
        renderItem={({ item }) => (
          <Pressable
            style={[styles.card, !item.is_read && styles.unreadCard]}
            onPress={() => handleTap(item)}
          >
            <View style={styles.row}>
              <View style={[styles.iconBox, !item.is_read && { backgroundColor: Colors.brand }]}>
                <Ionicons
                  name={
                    item.type === 'new_homework'
                      ? 'clipboard-outline'
                      : item.type === 'homework_graded'
                        ? 'checkmark-done-circle-outline'
                        : item.type === 'homework_reminder'
                          ? 'alarm-outline'
                          : 'sparkles-outline'
                  }
                  size={18}
                  color={!item.is_read ? '#fff' : Colors.brand}
                />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={[styles.notifTitle, dirStyle]}>{item.title}</Text>
                {!!item.body && (
                  <Text style={[styles.notifBody, dirStyle]}>{item.body}</Text>
                )}
                <Text style={[styles.dateText, dirStyle]}>
                  {new Date(item.created_at).toLocaleDateString()}
                </Text>
              </View>
            </View>
          </Pressable>
        )}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: Colors.primary },
  header: {
    backgroundColor: Colors.primary,
    paddingHorizontal: Spacing.md,
    height: 50,
    justifyContent: 'center',
    borderBottomWidth: 2.5,
    borderBottomColor: Colors.gold,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  title: { flex: 1, fontSize: 17, fontFamily: Fonts.extraBold, color: '#fff', includeFontPadding: false },
  list: { padding: Spacing.md, gap: Spacing.sm, backgroundColor: Colors.bg, flexGrow: 1 },
  emptyBox: { alignItems: 'center', paddingTop: 80, gap: 12 },
  emptyText: { color: Colors.textSecondary, fontSize: 15, fontFamily: Fonts.regular },
  card: {
    backgroundColor: Colors.card,
    borderRadius: Radius.md,
    padding: Spacing.md,
    borderWidth: 1,
    borderColor: Colors.border,
  },
  unreadCard: { borderColor: Colors.gold, backgroundColor: '#FFFDF8' },
  row: { flexDirection: 'row', gap: 12, alignItems: 'flex-start' },
  iconBox: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: Colors.primaryLight,
    justifyContent: 'center',
    alignItems: 'center',
  },
  notifTitle: { fontSize: 15, fontFamily: Fonts.bold, color: Colors.text },
  notifBody: { fontSize: 13, fontFamily: Fonts.regular, color: Colors.textSecondary, marginTop: 4, lineHeight: 20 },
  dateText: { fontSize: 11, fontFamily: Fonts.regular, color: '#8A9AA8', marginTop: 6 },
});

import React, { useEffect, useMemo, useState } from 'react';
import {
  FlatList,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { NelearnLogo } from '@/components/NelearnLogo';
import { useApp } from '@/context/AppContext';
import { getLocalCourses, getLocalHomeworks, type EnrichedHomeworkItem } from '@/lib/db';
import { Colors, Fonts, Radius, Spacing } from '@/lib/theme';
import type { CourseItem } from '@/lib/types';

type StatusTab = 'all' | 'pending' | 'submitted' | 'graded';

function formatDueCountdown(dueIso: string, lang: 'ar' | 'en'): { label: string; urgent: boolean; overdue: boolean } {
  const diffMs = new Date(dueIso).getTime() - Date.now();
  if (diffMs <= 0) {
    return {
      label: lang === 'ar' ? 'انتهى الموعد' : 'Past due',
      urgent: true,
      overdue: true,
    };
  }
  const hours = Math.floor(diffMs / (1000 * 60 * 60));
  const days = Math.floor(hours / 24);
  if (days >= 1) {
    return {
      label: lang === 'ar' ? `متبقي ${days} يوم` : `${days}d left`,
      urgent: days <= 1,
      overdue: false,
    };
  }
  const mins = Math.max(1, Math.floor(diffMs / (1000 * 60)));
  if (hours >= 1) {
    return {
      label: lang === 'ar' ? `متبقي ${hours} ساعة` : `${hours}h left`,
      urgent: true,
      overdue: false,
    };
  }
  return {
    label: lang === 'ar' ? `متبقي ${mins} دقيقة` : `${mins}m left`,
    urgent: true,
    overdue: false,
  };
}

export default function HomeworkTabScreen() {
  const router = useRouter();
  const params = useLocalSearchParams<{ courseId?: string }>();
  const { catalogVersion, syncing, isRTL, lang, t, syncNow } = useApp();

  const [courses, setCourses] = useState<CourseItem[]>([]);
  const [homeworks, setHomeworks] = useState<EnrichedHomeworkItem[]>([]);
  const [selectedCourseId, setSelectedCourseId] = useState<number>(0);
  const [statusTab, setStatusTab] = useState<StatusTab>('all');

  const dirStyle = { textAlign: 'left', writingDirection: isRTL ? 'rtl' : 'ltr' } as const;

  useEffect(() => {
    const cid = Number(params.courseId || 0);
    if (cid > 0) setSelectedCourseId(cid);
  }, [params.courseId]);

  useEffect(() => {
    Promise.all([getLocalCourses(), getLocalHomeworks()])
      .then(([c, h]) => {
        setCourses(c);
        setHomeworks(h);
      })
      .catch(() => {});
  }, [catalogVersion]);

  const filtered = useMemo(() => {
    return homeworks.filter((h) => {
      if (selectedCourseId && h.course_id !== selectedCourseId) return false;
      const isGraded =
        h.submission?.status === 'graded' ||
        h.effective_score != null ||
        h.effective_checked != null;
      const isSubmitted = Boolean(h.submission);
      if (statusTab === 'pending') return !isSubmitted;
      if (statusTab === 'submitted') return isSubmitted && !isGraded;
      if (statusTab === 'graded') return isGraded;
      return true;
    });
  }, [homeworks, selectedCourseId, statusTab]);

  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
      <View style={styles.header}>
        <View style={styles.headerRow}>
          <Text style={[styles.title, dirStyle]}>{t('homeworkTitle')}</Text>
          <NelearnLogo size="sm" />
        </View>
      </View>

      {/* Course Filter Chips */}
      <View style={styles.filtersWrap}>
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.chipScroll}
        >
          <Pressable
            onPress={() => setSelectedCourseId(0)}
            style={[styles.courseChip, selectedCourseId === 0 && styles.courseChipActive]}
          >
            <Text style={[styles.courseChipText, selectedCourseId === 0 && styles.courseChipTextActive]}>
              {t('hwAllCourses')}
            </Text>
          </Pressable>
          {courses.map((c) => {
            const active = selectedCourseId === c.id;
            return (
              <Pressable
                key={c.id}
                onPress={() => setSelectedCourseId(c.id)}
                style={[styles.courseChip, active && styles.courseChipActive]}
              >
                <Text style={[styles.courseChipText, active && styles.courseChipTextActive]}>
                  {isRTL ? c.name_ar || c.name : c.name}
                </Text>
              </Pressable>
            );
          })}
        </ScrollView>

        {/* Status Sub-tabs */}
        <View style={styles.statusRow}>
          {(['all', 'pending', 'submitted', 'graded'] as const).map((tab) => {
            const active = statusTab === tab;
            const label =
              tab === 'all'
                ? t('hwAllCourses')
                : tab === 'pending'
                  ? t('hwPendingTab')
                  : tab === 'submitted'
                    ? t('hwSubmittedTab')
                    : t('hwGradedTab');
            return (
              <Pressable
                key={tab}
                onPress={() => setStatusTab(tab)}
                style={[styles.statusPill, active && styles.statusPillActive]}
              >
                <Text style={[styles.statusPillText, active && styles.statusPillTextActive]}>
                  {label}
                </Text>
              </Pressable>
            );
          })}
        </View>
      </View>

      <FlatList
        data={filtered}
        keyExtractor={(item) => String(item.id)}
        contentContainerStyle={styles.list}
        refreshControl={
          <RefreshControl refreshing={syncing} onRefresh={() => syncNow(true)} colors={[Colors.brand]} />
        }
        ListEmptyComponent={
          <View style={styles.emptyBox}>
            <Ionicons name="document-text-outline" size={44} color={Colors.textSecondary} />
            <Text style={styles.emptyText}>{t('homeworkEmpty')}</Text>
          </View>
        }
        renderItem={({ item }) => {
          const hwTitle = isRTL ? item.title_ar || item.title : item.title;
          const cTitle = isRTL ? item.course_name_ar || item.course_name : item.course_name;
          const sub = item.submission;
          const isGraded =
            sub?.status === 'graded' ||
            item.effective_score != null ||
            item.effective_checked != null;
          const dueInfo = formatDueCountdown(item.due_at, lang);

          let statusBg: string = Colors.goldBg;
          let statusColor: string = Colors.offline;
          let statusLabel = dueInfo.label;

          if (isGraded) {
            statusBg = Colors.successBg;
            statusColor = Colors.accent;
            if (item.grading_mode === 'score' && item.effective_score != null) {
              statusLabel = `${item.effective_score} / ${item.max_score ?? ''}`;
            } else {
              statusLabel = item.effective_checked ? t('hwCheckedBadge') : t('hwNeedsRevisionBadge');
            }
          } else if (sub) {
            statusBg = Colors.successBg;
            statusColor = Colors.accent;
            statusLabel = sub.is_late ? `${t('hwSubmittedBadge')} (${t('hwLateBadge')})` : t('hwSubmittedBadge');
          } else if (dueInfo.overdue && !item.allow_late) {
            statusBg = Colors.dangerBg;
            statusColor = Colors.danger;
          }

          return (
            <Pressable
              style={styles.card}
              onPress={() => router.push(`/homework/${item.id}` as any)}
            >
              <View style={styles.cardTop}>
                <View style={styles.courseBadge}>
                  <Text style={styles.courseBadgeText} numberOfLines={1}>
                    {cTitle}
                  </Text>
                </View>

                <View style={[styles.statusBadge, { backgroundColor: statusBg }]}>
                  <Text style={[styles.statusBadgeText, { color: statusColor }]}>
                    {statusLabel}
                  </Text>
                </View>
              </View>

              <Text style={[styles.hwTitle, dirStyle]}>{hwTitle}</Text>

              <View style={styles.metaRow}>
                <View style={styles.metaChip}>
                  <Ionicons
                    name={item.submission_mode === 'group' ? 'people-outline' : 'person-outline'}
                    size={13}
                    color={Colors.brand}
                  />
                  <Text style={styles.metaText}>
                    {item.submission_mode === 'group'
                      ? `${t('hwGroupBadge')} (${item.min_group_size}-${item.max_group_size})`
                      : t('hwSoloBadge')}
                  </Text>
                </View>

                <View style={styles.metaChip}>
                  <Ionicons name="calendar-outline" size={13} color={Colors.textSecondary} />
                  <Text style={styles.metaText}>
                    {new Date(item.due_at).toLocaleDateString(isRTL ? 'ar-EG' : 'en-US', {
                      month: 'short',
                      day: 'numeric',
                      hour: '2-digit',
                      minute: '2-digit',
                    })}
                  </Text>
                </View>
              </View>
            </Pressable>
          );
        }}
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
  headerRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10 },
  title: { flex: 1, fontSize: 17, fontFamily: Fonts.extraBold, color: '#fff', includeFontPadding: false },
  filtersWrap: {
    backgroundColor: Colors.card,
    borderBottomWidth: 1,
    borderBottomColor: Colors.border,
    paddingTop: 10,
    paddingBottom: 8,
    gap: 8,
  },
  chipScroll: { paddingHorizontal: Spacing.md, gap: 6 },
  courseChip: {
    paddingHorizontal: 12,
    paddingVertical: 5,
    borderRadius: Radius.full,
    backgroundColor: Colors.bg,
    borderWidth: 1,
    borderColor: Colors.border,
  },
  courseChipActive: { backgroundColor: Colors.primary, borderColor: Colors.primary },
  courseChipText: { fontSize: 12, fontFamily: Fonts.bold, color: Colors.textSecondary },
  courseChipTextActive: { color: '#fff' },
  statusRow: { flexDirection: 'row', paddingHorizontal: Spacing.md, gap: 6 },
  statusPill: {
    flex: 1,
    paddingVertical: 6,
    borderRadius: Radius.sm,
    alignItems: 'center',
    backgroundColor: Colors.bg,
  },
  statusPillActive: { backgroundColor: Colors.primaryLight },
  statusPillText: { fontSize: 11.5, fontFamily: Fonts.bold, color: Colors.textSecondary },
  statusPillTextActive: { color: Colors.brand },
  list: { padding: Spacing.md, gap: 10, backgroundColor: Colors.bg, flexGrow: 1 },
  emptyBox: { alignItems: 'center', paddingTop: 80, gap: 12 },
  emptyText: { color: Colors.textSecondary, fontSize: 14, fontFamily: Fonts.regular },
  card: {
    backgroundColor: Colors.card,
    borderRadius: Radius.md,
    padding: Spacing.md,
    borderWidth: 1,
    borderColor: Colors.border,
    gap: 8,
  },
  cardTop: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  courseBadge: {
    backgroundColor: Colors.goldBg,
    paddingHorizontal: 9,
    paddingVertical: 3,
    borderRadius: Radius.full,
    maxWidth: '58%',
  },
  courseBadgeText: { fontSize: 11, fontFamily: Fonts.bold, color: Colors.gold },
  statusBadge: { paddingHorizontal: 9, paddingVertical: 3, borderRadius: Radius.full },
  statusBadgeText: { fontSize: 11, fontFamily: Fonts.extraBold },
  hwTitle: { fontSize: 15, fontFamily: Fonts.extraBold, color: Colors.text },
  metaRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 12, alignItems: 'center' },
  metaChip: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  metaText: { fontSize: 11.5, fontFamily: Fonts.semiBold, color: Colors.textSecondary },
});

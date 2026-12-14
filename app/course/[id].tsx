import React, { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Modal,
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
import { StatsCard } from '@/components/StatsCard';
import { useApp } from '@/context/AppContext';
import {
  getLocalChapters,
  getLocalCourseById,
  getLocalHomeworks,
  getLocalMaterialsForCourse,
} from '@/lib/db';
import { formatBytes, formatChapterTitle, formatMaterialTitle } from '@/lib/i18n';
import { Colors, Fonts, Radius, Spacing } from '@/lib/theme';
import type { ChapterItem, CourseItem, MaterialItem } from '@/lib/types';

function iconForType(type: MaterialItem['type']): keyof typeof Ionicons.glyphMap {
  switch (type) {
    case 'pdf':
      return 'document-text-outline';
    case 'video':
      return 'play-circle-outline';
    case 'audio':
      return 'headset-outline';
    case 'image':
      return 'image-outline';
    case 'slides':
      return 'easel-outline';
    case 'archive':
      return 'archive-outline';
    case 'link':
      return 'link-outline';
    default:
      return 'document-outline';
  }
}

export default function CourseDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const courseId = Number(id);
  const router = useRouter();
  const { catalogVersion, syncing, activeDownloads, isRTL, t, syncNow, enqueueDownload } = useApp();

  const [course, setCourse] = useState<CourseItem | null>(null);
  const [chapters, setChapters] = useState<ChapterItem[]>([]);
  const [materials, setMaterials] = useState<MaterialItem[]>([]);
  const [bulkBusy, setBulkBusy] = useState(false);
  const [bulkTargetIds, setBulkTargetIds] = useState<number[]>([]);
  const [busyChapterId, setBusyChapterId] = useState<number | null>(null);
  const [expandedChapters, setExpandedChapters] = useState<Record<number, boolean>>({});
  const [hwCounts, setHwCounts] = useState<{ total: number; pending: number }>({ total: 0, pending: 0 });

  const dirStyle = { textAlign: 'left', writingDirection: isRTL ? 'rtl' : 'ltr' } as const;

  useEffect(() => {
    if (!courseId) return;
    Promise.all([
      getLocalCourseById(courseId),
      getLocalChapters(courseId),
      getLocalMaterialsForCourse(courseId),
      getLocalHomeworks(courseId),
    ]).then(([c, chs, mats, hws]) => {
      setCourse(c);
      setChapters(chs);
      setMaterials(mats);
      const pending = hws.filter((h) => h.status === 'published' && !h.submission).length;
      setHwCounts({ total: hws.length, pending });
      if (chs.length > 0) {
        setExpandedChapters((prev) =>
          Object.keys(prev).length > 0 ? prev : { [chs[0].id]: true },
        );
      }
    });
  }, [courseId, catalogVersion]);

  function toggleChapter(chId: number) {
    setExpandedChapters((prev) => ({ ...prev, [chId]: !prev[chId] }));
  }

  async function handleDownloadCourse() {
    const pending = materials.filter(
      (m) => m.r2_key && (!m.local_uri || (m.downloaded_version ?? 0) < m.version),
    );
    setBulkTargetIds(pending.map((m) => m.id));
    setBulkBusy(true);
    try {
      const { failed } = await enqueueDownload(pending);
      if (failed.length > 0) Alert.alert(t('error'), failed[0]);
    } finally {
      setBulkBusy(false);
      setBulkTargetIds([]);
    }
  }

  async function handleDownloadChapter(chId: number, chMats: MaterialItem[]) {
    setBusyChapterId(chId);
    try {
      const { failed } = await enqueueDownload(chMats);
      if (failed.length > 0) Alert.alert(t('error'), failed[0]);
    } finally {
      setBusyChapterId(null);
    }
  }

  async function handleMaterialPress(m: MaterialItem) {
    if (m.local_uri || m.type === 'link') {
      router.push(`/material/${m.id}` as any);
      return;
    }
    const { ok, failed } = await enqueueDownload([m]);
    if (failed.length > 0) {
      Alert.alert(t('error'), failed[0]);
    } else if (ok > 0) {
      router.push(`/material/${m.id}` as any);
    }
  }

  const courseTitle = course ? (isRTL ? course.name_ar || course.name : course.name) : '';
  const pendingCourseMats = materials.filter(
    (m) => m.r2_key && (!m.local_uri || (m.downloaded_version ?? 0) < m.version),
  );
  const hasCoursePending = pendingCourseMats.length > 0;
  const pendingBytes = pendingCourseMats.reduce((sum, m) => sum + (m.size_bytes ?? 0), 0);

  const bulkTargets =
    bulkTargetIds.length > 0
      ? materials.filter((m) => bulkTargetIds.includes(m.id))
      : [];
  const bulkTotalBytes = bulkTargets.reduce((sum, m) => sum + (m.size_bytes ?? 0), 0);
  let bulkDownloadedBytes = 0;
  let bulkDoneCount = 0;
  let bulkCurrentMat: MaterialItem | null = null;
  for (const m of bulkTargets) {
    const sz = m.size_bytes ?? 0;
    const isDone = Boolean(m.local_uri) && (m.downloaded_version ?? 0) >= m.version;
    const frac = activeDownloads[m.id];
    if (isDone) {
      bulkDoneCount++;
      bulkDownloadedBytes += sz;
    } else if (frac !== undefined) {
      bulkCurrentMat = m;
      bulkDownloadedBytes += sz * frac;
    }
  }
  const bulkPct =
    bulkTotalBytes > 0
      ? Math.min(100, Math.round((bulkDownloadedBytes / bulkTotalBytes) * 100))
      : bulkTargets.length > 0
        ? Math.round((bulkDoneCount / bulkTargets.length) * 100)
        : 0;
  const totalMaterials = materials.length;
  const completedMaterials = materials.filter((m) => m.completed).length;
  const coursePct =
    totalMaterials > 0 ? Math.round((completedMaterials / totalMaterials) * 100) : 0;

  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
      {/* Header (no course code, compact download pill) */}
      <View style={styles.header}>
        <View style={styles.headerTop}>
          <Pressable onPress={() => router.back()} style={styles.backBtn} hitSlop={8}>
            <Ionicons name={isRTL ? 'arrow-forward' : 'arrow-back'} size={20} color="#fff" />
          </Pressable>
          <View style={{ flex: 1 }}>
            <Text style={[styles.title, dirStyle]} numberOfLines={2}>
              {courseTitle}
            </Text>
            {!!course?.doctors_label && (
              <Text style={[styles.doctorHeader, dirStyle]} numberOfLines={1}>
                {course.doctors_label}
              </Text>
            )}
          </View>
          {hasCoursePending && (
            <Pressable
              style={[styles.dlCoursePill, bulkBusy && { opacity: 0.7 }]}
              onPress={handleDownloadCourse}
              disabled={bulkBusy}
            >
              {bulkBusy ? (
                <ActivityIndicator size="small" color={Colors.brand} />
              ) : (
                <Ionicons name="cloud-download-outline" size={16} color={Colors.brand} />
              )}
              <Text style={styles.dlCoursePillText}>
                {bulkBusy
                  ? t('downloading')
                  : pendingBytes > 0
                    ? `${t('download')} (${formatBytes(pendingBytes)})`
                    : t('download')}
              </Text>
            </Pressable>
          )}
        </View>
      </View>

      <ScrollView
        contentContainerStyle={styles.body}
        refreshControl={
          <RefreshControl refreshing={syncing} onRefresh={() => syncNow(true)} colors={[Colors.brand]} />
        }
      >
        {(chapters.length > 0 || totalMaterials > 0) && (
          <StatsCard
            isRTL={isRTL}
            cells={[
              {
                icon: 'layers-outline',
                label: t('chapters'),
                value: chapters.length,
                iconColor: Colors.gold,
              },
              {
                icon: 'document-text-outline',
                label: t('materialsCount'),
                value: totalMaterials,
                iconColor: Colors.brand,
              },
              {
                icon: 'checkmark-circle-outline',
                label: t('courseProgress'),
                value: `${coursePct}% (${completedMaterials}/${totalMaterials})`,
                iconColor: Colors.accent,
                valueColor: coursePct === 100 ? Colors.accent : Colors.text,
                fullWidth: true,
                segments: chapters
                  .flatMap((ch) => materials.filter((m) => m.chapter_id === ch.id))
                  .map((m) => m.completed),
              },
            ]}
          />
        )}

        {hwCounts.total > 0 && (
          <Pressable
            style={styles.hwBanner}
            onPress={() => router.push({ pathname: '/(tabs)/homework', params: { courseId: String(courseId) } } as any)}
          >
            <View style={styles.hwBannerIcon}>
              <Ionicons name="clipboard-outline" size={20} color={Colors.brand} />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={[styles.hwBannerTitle, dirStyle]}>{t('hwCourseBanner')}</Text>
              <Text style={[styles.hwBannerSub, dirStyle]}>
                {hwCounts.pending > 0
                  ? `${hwCounts.pending} ${t('hwPendingCountLabel')}`
                  : t('hwAllDoneLabel')}
              </Text>
            </View>
            <Ionicons
              name={isRTL ? 'chevron-back' : 'chevron-forward'}
              size={18}
              color={Colors.brand}
            />
          </Pressable>
        )}

        {chapters.length === 0 ? (
          <View style={styles.emptyBox}>
            <Ionicons name="folder-open-outline" size={44} color={Colors.textSecondary} />
            <Text style={styles.emptyText}>{t('noChapters')}</Text>
          </View>
        ) : (
          chapters.map((ch) => {
            const chMats = materials.filter((m) => m.chapter_id === ch.id);
            const chDone = chMats.filter((m) => m.completed).length;
            const hasPending = chMats.some(
              (m) => m.r2_key && (!m.local_uri || (m.downloaded_version ?? 0) < m.version),
            );
            const isChBusy = busyChapterId === ch.id;
            const isExpanded = Boolean(expandedChapters[ch.id]);

            return (
              <View key={ch.id} style={styles.chapterCard}>
                {/* Expandable Chapter Header */}
                <Pressable
                  style={styles.chapterHead}
                  onPress={() => toggleChapter(ch.id)}
                >
                  <Ionicons
                    name={isExpanded ? 'chevron-up' : 'chevron-down'}
                    size={18}
                    color={Colors.primaryDark}
                  />
                  <View style={{ flex: 1, minWidth: 0 }}>
                    <Text style={[styles.chapterTitle, dirStyle]}>
                      {formatChapterTitle(ch.title)}
                    </Text>
                    <Text style={[styles.chapterSub, dirStyle]}>
                      {chDone}/{chMats.length} {t('completed')}
                    </Text>
                  </View>
                  {hasPending && (
                    <Pressable
                      onPress={(e) => {
                        e.stopPropagation();
                        handleDownloadChapter(ch.id, chMats);
                      }}
                      style={[styles.chDlPill, isChBusy && { opacity: 0.7 }]}
                      disabled={isChBusy}
                      hitSlop={6}
                    >
                      {isChBusy ? (
                        <ActivityIndicator size="small" color={Colors.brand} />
                      ) : (
                        <Ionicons name="download-outline" size={15} color={Colors.brand} />
                      )}
                      <Text style={styles.chDlText}>{t('download')}</Text>
                    </Pressable>
                  )}
                </Pressable>

                {/* Clean Material rows (shown when expanded) */}
                {isExpanded && chMats.map((m) => {
                  const dlProg = activeDownloads[m.id];
                  const isDownloading = dlProg !== undefined;
                  const needsUpdate =
                    Boolean(m.local_uri) && (m.downloaded_version ?? 0) < m.version;

                  return (
                    <Pressable
                      key={m.id}
                      style={styles.matRow}
                      onPress={() => handleMaterialPress(m)}
                    >
                      <View
                        style={[
                          styles.matIcon,
                          m.completed && { backgroundColor: Colors.successBg },
                        ]}
                      >
                        <Ionicons
                          name={m.completed ? 'checkmark' : iconForType(m.type)}
                          size={19}
                          color={m.completed ? Colors.success : Colors.brand}
                        />
                      </View>

                      <View style={{ flex: 1 }}>
                        <Text style={[styles.matTitle, dirStyle]}>{formatMaterialTitle(m.title)}</Text>
                        <View style={styles.matMetaRow}>
                          <Text style={styles.matMeta}>{m.type.toUpperCase()}</Text>
                          {needsUpdate && (
                            <View style={styles.updateBadge}>
                              <Text style={styles.updateBadgeText}>{t('updateAvailable')}</Text>
                            </View>
                          )}
                        </View>

                        {isDownloading && (
                          <View style={styles.progTrack}>
                            <View
                              style={[styles.progFill, { width: `${Math.round(dlProg * 100)}%` }]}
                            />
                          </View>
                        )}
                      </View>

                      {isDownloading ? (
                        <ActivityIndicator size="small" color={Colors.brand} />
                      ) : (
                        <Ionicons
                          name={isRTL ? 'chevron-back' : 'chevron-forward'}
                          size={18}
                          color="#B5ADA3"
                        />
                      )}
                    </Pressable>
                  );
                })}
              </View>
            );
          })
        )}
      </ScrollView>

      <Modal visible={bulkBusy} transparent statusBarTranslucent animationType="fade">
        <View style={styles.dlOverlay}>
          <View style={styles.dlModalCard}>
            <ActivityIndicator size="large" color={Colors.brand} />
            <Text style={[styles.dlModalTitle, dirStyle]}>{t('downloading')}</Text>
            <Text style={[styles.dlModalCourse, dirStyle]} numberOfLines={1}>
              {courseTitle}
            </Text>
            {bulkCurrentMat && (
              <Text style={[styles.dlModalFile, dirStyle]} numberOfLines={2}>
                {formatMaterialTitle(bulkCurrentMat.title)}
              </Text>
            )}
            <View style={styles.dlModalTrack}>
              <View style={[styles.dlModalFill, { width: `${bulkPct}%` }]} />
            </View>
            <View style={styles.dlModalMetaRow}>
              <Text style={styles.dlModalMeta}>
                {bulkTotalBytes > 0
                  ? `${formatBytes(bulkDownloadedBytes)} / ${formatBytes(bulkTotalBytes)}`
                  : `${bulkDoneCount} / ${bulkTargets.length}`}
              </Text>
              <Text style={styles.dlModalPct}>
                {bulkPct}% ({bulkDoneCount}/{bulkTargets.length})
              </Text>
            </View>
          </View>
        </View>
      </Modal>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: Colors.primary },
  header: {
    backgroundColor: Colors.primary,
    paddingHorizontal: Spacing.md,
    paddingVertical: 12,
    borderBottomWidth: 3,
    borderBottomColor: Colors.gold,
  },
  headerTop: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  backBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: 'rgba(255,255,255,0.14)',
    justifyContent: 'center',
    alignItems: 'center',
  },
  title: { fontSize: 17, fontFamily: Fonts.extraBold, color: '#fff' },
  doctorHeader: { fontSize: 12, fontFamily: Fonts.regular, color: 'rgba(255,255,255,0.8)' },
  dlCoursePill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: '#fff',
    paddingHorizontal: 10,
    height: 32,
    borderRadius: Radius.full,
  },
  dlCoursePillText: { color: Colors.brand, fontFamily: Fonts.bold, fontSize: 12 },
  hwBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: Colors.card,
    borderRadius: Radius.md,
    borderWidth: 1.5,
    borderColor: Colors.gold,
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  hwBannerIcon: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: Colors.primaryLight,
    justifyContent: 'center',
    alignItems: 'center',
  },
  hwBannerTitle: { fontSize: 14, fontFamily: Fonts.extraBold, color: Colors.text },
  hwBannerSub: { fontSize: 12, fontFamily: Fonts.bold, color: Colors.brand },
  body: { padding: 12, gap: 10, backgroundColor: Colors.bg, flexGrow: 1, paddingBottom: 24 },
  emptyBox: { alignItems: 'center', paddingTop: 80, gap: 12 },
  emptyText: { color: Colors.textSecondary, fontSize: 15, fontFamily: Fonts.regular },
  chapterCard: {
    backgroundColor: Colors.card,
    borderRadius: Radius.md,
    borderWidth: 1,
    borderColor: Colors.border,
    overflow: 'hidden',
  },
  chapterHead: {
    flexDirection: 'row',
    backgroundColor: Colors.goldBg,
    paddingHorizontal: 12,
    paddingVertical: 8,
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  chapterTitle: { fontSize: 13.5, fontFamily: Fonts.extraBold, color: Colors.primaryDark },
  chapterSub: { fontSize: 10.5, fontFamily: Fonts.semiBold, color: Colors.textSecondary, marginTop: 1 },
  chDlPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 8,
    height: 26,
    borderRadius: Radius.full,
    backgroundColor: '#fff',
    borderWidth: 1,
    borderColor: Colors.border,
  },
  chDlText: { fontSize: 10.5, fontFamily: Fonts.bold, color: Colors.brand },
  matRow: {
    flexDirection: 'row',
    paddingHorizontal: 12,
    paddingVertical: 8,
    alignItems: 'center',
    gap: 10,
    borderTopWidth: 1,
    borderTopColor: Colors.border,
  },
  matIcon: {
    width: 32,
    height: 32,
    borderRadius: 8,
    backgroundColor: Colors.primaryLight,
    justifyContent: 'center',
    alignItems: 'center',
  },
  matTitle: { fontSize: 13, fontFamily: Fonts.bold, color: Colors.text },
  matMetaRow: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 1 },
  matMeta: { fontSize: 10.5, fontFamily: Fonts.regular, color: Colors.textSecondary },
  updateBadge: {
    backgroundColor: Colors.goldBg,
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: Radius.full,
  },
  updateBadgeText: { fontSize: 11, fontFamily: Fonts.bold, color: '#8A5A00' },
  progTrack: {
    height: 4,
    backgroundColor: Colors.border,
    borderRadius: 2,
    marginTop: 6,
    overflow: 'hidden',
  },
  progFill: { height: 4, backgroundColor: Colors.accent },
  dlOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.55)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: Spacing.lg,
  },
  dlModalCard: {
    width: '100%',
    maxWidth: 340,
    backgroundColor: Colors.card,
    borderRadius: Radius.lg,
    padding: Spacing.lg,
    alignItems: 'center',
    gap: 8,
    borderWidth: 1,
    borderColor: Colors.border,
  },
  dlModalTitle: {
    fontSize: 16,
    fontFamily: Fonts.extraBold,
    color: Colors.primaryDark,
    marginTop: 4,
  },
  dlModalCourse: {
    fontSize: 13,
    fontFamily: Fonts.bold,
    color: Colors.textSecondary,
  },
  dlModalFile: {
    fontSize: 12.5,
    fontFamily: Fonts.semiBold,
    color: Colors.brand,
    textAlign: 'center',
  },
  dlModalTrack: {
    width: '100%',
    height: 8,
    borderRadius: 4,
    backgroundColor: Colors.border,
    overflow: 'hidden',
    marginTop: 6,
  },
  dlModalFill: {
    height: 8,
    backgroundColor: Colors.brand,
  },
  dlModalMetaRow: {
    width: '100%',
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginTop: 2,
  },
  dlModalMeta: {
    fontSize: 12,
    fontFamily: Fonts.semiBold,
    color: Colors.textSecondary,
  },
  dlModalPct: {
    fontSize: 12,
    fontFamily: Fonts.extraBold,
    color: Colors.brand,
  },
});

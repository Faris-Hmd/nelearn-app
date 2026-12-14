import React, { useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  BackHandler,
  Image,
  Linking,
  Pressable,
  ScrollView,
  Share,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useAudioPlayer, useAudioPlayerStatus } from 'expo-audio';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useVideoPlayer, VideoView } from 'expo-video';
import { SafeAreaView } from 'react-native-safe-area-context';
import { CourseOutlineSidebar } from '@/components/CourseOutlineSidebar';
import { OfflinePdfViewer } from '@/components/OfflinePdfViewer';
import { useApp } from '@/context/AppContext';
import {
  getLocalChapters,
  getLocalCourseById,
  getLocalMaterialById,
  getLocalMaterialsForCourse,
  saveLocalProgress,
} from '@/lib/db';
import {
  getPublicMaterialUrl,
  openDownloadedFileExternally,
  readLocalTextFile,
} from '@/lib/downloader';
import { formatBytes, formatChapterTitle, formatMaterialTitle } from '@/lib/i18n';
import { Colors, Fonts, Radius, Spacing } from '@/lib/theme';
import type { ChapterItem, CourseItem, MaterialItem } from '@/lib/types';

const VIDEO_SPEEDS = [0.75, 1, 1.25, 1.5, 2] as const;

function OfflineVideoPlayer({
  uri,
  initialSec,
  onSaveProgress,
}: {
  uri: string;
  initialSec: number;
  onSaveProgress: (sec: number, percent: number, completed: boolean) => void;
}) {
  const videoRef = useRef<VideoView>(null);
  const [speed, setSpeed] = useState<number>(1);
  const player = useVideoPlayer(uri, (p) => {
    p.loop = false;
    p.preservesPitch = true;
    if (initialSec > 2) {
      p.currentTime = initialSec;
    }
  });

  useEffect(() => {
    const interval = setInterval(() => {
      const pos = player.currentTime || 0;
      const dur = player.duration || 0;
      if (dur > 0 && pos > 0) {
        const pct = Math.min(100, (pos / dur) * 100);
        onSaveProgress(pos, pct, pct >= 90);
      }
    }, 5000);
    return () => clearInterval(interval);
  }, [player, onSaveProgress]);

  function handleSpeedChange(rate: number) {
    setSpeed(rate);
    player.preservesPitch = true;
    player.playbackRate = rate;
  }

  return (
    <View style={styles.videoSection}>
      <View style={styles.videoWrap}>
        <VideoView
          ref={videoRef}
          style={styles.video}
          player={player}
          nativeControls
          allowsPictureInPicture
          fullscreenOptions={{
            enable: true,
            orientation: 'landscape',
            autoExitOnRotate: true,
          }}
        />
      </View>
      <View style={styles.videoControlsBar}>
        <View style={styles.speedRow}>
          <Ionicons name="speedometer-outline" size={15} color={Colors.textSecondary} />
          {VIDEO_SPEEDS.map((rate) => {
            const active = speed === rate;
            return (
              <Pressable
                key={rate}
                onPress={() => handleSpeedChange(rate)}
                style={[styles.speedPill, active && styles.speedPillActive]}
                hitSlop={4}
              >
                <Text style={[styles.speedText, active && styles.speedTextActive]}>
                  {rate}x
                </Text>
              </Pressable>
            );
          })}
        </View>
        <Pressable
          onPress={() => videoRef.current?.enterFullscreen()}
          style={styles.rotateBtn}
          hitSlop={6}
        >
          <Ionicons name="phone-landscape-outline" size={17} color={Colors.brand} />
        </Pressable>
      </View>
    </View>
  );
}

function formatTime(sec: number): string {
  const s = Math.max(0, Math.floor(sec || 0));
  const mins = Math.floor(s / 60);
  const rem = s % 60;
  return `${String(mins).padStart(2, '0')}:${String(rem).padStart(2, '0')}`;
}

function OfflineAudioPlayer({
  uri,
  initialSec,
  onSaveProgress,
}: {
  uri: string;
  initialSec: number;
  onSaveProgress: (sec: number, percent: number, completed: boolean) => void;
}) {
  const player = useAudioPlayer(uri);
  const status = useAudioPlayerStatus(player);
  const [seekedInitial, setSeekedInitial] = useState(false);

  useEffect(() => {
    if (!seekedInitial && initialSec > 2 && (status.duration ?? 0) > initialSec) {
      player.seekTo(initialSec);
      setSeekedInitial(true);
    }
  }, [seekedInitial, initialSec, status.duration, player]);

  useEffect(() => {
    if (status.duration && status.duration > 0 && status.currentTime > 0) {
      const pct = Math.min(100, (status.currentTime / status.duration) * 100);
      if (pct >= 90) onSaveProgress(status.currentTime, 100, true);
    }
  }, [status.currentTime, status.duration, onSaveProgress]);

  const current = status.currentTime ?? 0;
  const duration = status.duration ?? 0;
  const pct = duration > 0 ? Math.min(100, (current / duration) * 100) : 0;

  return (
    <View style={styles.audioCard}>
      <Ionicons name="headset" size={44} color={Colors.brand} />
      <View style={styles.audioTrack}>
        <View style={[styles.audioFill, { width: `${pct}%` }]} />
      </View>
      <Text style={styles.audioTime}>
        {formatTime(current)} / {formatTime(duration)}
      </Text>
      <View style={styles.audioControls}>
        <Pressable
          style={styles.skipBtn}
          onPress={() => player.seekTo(Math.max(0, current - 15))}
        >
          <Ionicons name="play-back" size={20} color={Colors.primary} />
          <Text style={styles.skipLabel}>15s</Text>
        </Pressable>
        <Pressable
          style={styles.playBtn}
          onPress={() => (status.playing ? player.pause() : player.play())}
        >
          <Ionicons name={status.playing ? 'pause' : 'play'} size={28} color="#fff" />
        </Pressable>
        <Pressable
          style={styles.skipBtn}
          onPress={() => player.seekTo(Math.min(duration || current + 15, current + 15))}
        >
          <Ionicons name="play-forward" size={20} color={Colors.primary} />
          <Text style={styles.skipLabel}>15s</Text>
        </Pressable>
      </View>
    </View>
  );
}

type OrderedMaterial = MaterialItem & {
  chapterTitle: string;
};

export default function MaterialViewerScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const materialId = Number(id);
  const router = useRouter();
  const { isRTL, t, bumpCatalog, syncNow, enqueueDownload } = useApp();

  const [material, setMaterial] = useState<MaterialItem | null>(null);
  const [course, setCourse] = useState<CourseItem | null>(null);
  const [chapters, setChapters] = useState<ChapterItem[]>([]);
  const [courseMaterials, setCourseMaterials] = useState<MaterialItem[]>([]);
  const [orderedList, setOrderedList] = useState<OrderedMaterial[]>([]);
  const [textContent, setTextContent] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [navBusy, setNavBusy] = useState<'prev' | 'next' | null>(null);
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [sidebarBusyId, setSidebarBusyId] = useState<number | null>(null);
  const [pdfFullscreen, setPdfFullscreen] = useState(false);

  const dirStyle = { textAlign: 'left', writingDirection: isRTL ? 'rtl' : 'ltr' } as const;

  useEffect(() => {
    setPdfFullscreen(false);
  }, [materialId]);

  useEffect(() => {
    if (!pdfFullscreen) return;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      setPdfFullscreen(false);
      return true;
    });
    return () => sub.remove();
  }, [pdfFullscreen]);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setTextContent(null);
    (async () => {
      const m = await getLocalMaterialById(materialId);
      if (!active) return;
      setMaterial(m);

      if (m) {
        const [crs, chs, courseMats] = await Promise.all([
          getLocalCourseById(m.course_id),
          getLocalChapters(m.course_id),
          getLocalMaterialsForCourse(m.course_id),
        ]);
        if (active) {
          setCourse(crs);
          setChapters(chs);
          setCourseMaterials(courseMats);
          const ordered: OrderedMaterial[] = [];
          chs.forEach((ch) => {
            const chMats = courseMats.filter((cm) => cm.chapter_id === ch.id);
            chMats.forEach((cm) => {
              ordered.push({
                ...cm,
                chapterTitle: ch.title,
              });
            });
          });
          setOrderedList(ordered);
        }
      }

      const name = (m?.original_filename || '').toLowerCase();
      if (m?.local_uri && (name.endsWith('.txt') || name.endsWith('.md'))) {
        try {
          const txt = await readLocalTextFile(m.local_uri);
          if (active) setTextContent(txt);
        } catch {
          // fallback to external viewer
        }
      }
      if (active) setLoading(false);
    })();
    return () => {
      active = false;
    };
  }, [materialId]);

  async function persistProgress(pos: number, pct: number, completed: boolean) {
    if (!material) return;
    await saveLocalProgress(material.id, pos, pct, completed, true);
    setMaterial((prev) =>
      prev ? { ...prev, progress_position: pos, progress_percent: pct, completed } : prev,
    );
    bumpCatalog();
  }

  async function toggleCompleted() {
    if (!material) return;
    const next = !material.completed;
    await persistProgress(material.progress_position, next ? 100 : 0, next);
    syncNow();
  }

  async function handleOpenExternal() {
    if (!material) return;
    try {
      if (material.type === 'link' && material.url) {
        await Linking.openURL(material.url);
      } else {
        await openDownloadedFileExternally(material);
      }
    } catch (err) {
      Alert.alert(t('error'), err instanceof Error ? err.message : 'Unable to open file');
    }
  }

  async function handleShareLink() {
    if (!material) return;
    const url = getPublicMaterialUrl(material);
    if (!url) return;
    await Share.share({
      title: material.title,
      message: `${material.title}\n${url}`,
      url,
    });
  }

  async function navigateToItem(
    target: OrderedMaterial | null,
    dir: 'prev' | 'next',
  ) {
    if (!target || navBusy) return;
    if (target.local_uri || target.type === 'link') {
      router.replace(`/material/${target.id}` as any);
      return;
    }
    setNavBusy(dir);
    try {
      const { ok, failed } = await enqueueDownload([target]);
      if (failed.length > 0) {
        Alert.alert(t('error'), failed[0]);
      } else if (ok > 0) {
        router.replace(`/material/${target.id}` as any);
      }
    } finally {
      setNavBusy(null);
    }
  }

  async function handleSelectFromSidebar(target: MaterialItem) {
    if (target.id === material?.id) {
      setSidebarOpen(false);
      return;
    }
    if (target.local_uri || target.type === 'link') {
      setSidebarOpen(false);
      router.replace(`/material/${target.id}` as any);
      return;
    }
    setSidebarBusyId(target.id);
    try {
      const { ok, failed } = await enqueueDownload([target]);
      if (failed.length > 0) {
        Alert.alert(t('error'), failed[0]);
      } else if (ok > 0) {
        setSidebarOpen(false);
        router.replace(`/material/${target.id}` as any);
      }
    } finally {
      setSidebarBusyId(null);
    }
  }

  if (loading || !material) {
    return (
      <SafeAreaView style={styles.safe}>
        <ActivityIndicator style={{ marginTop: 100 }} size="large" color={Colors.primary} />
      </SafeAreaView>
    );
  }

  const isPdf =
    material.type === 'pdf' ||
    (material.original_filename || '').toLowerCase().endsWith('.pdf');
  const showFullPdf = isPdf && Boolean(material.local_uri);

  const currentIdx = orderedList.findIndex((x) => x.id === material.id);
  const currentItem = currentIdx >= 0 ? orderedList[currentIdx] : null;
  const prevItem = currentIdx > 0 ? orderedList[currentIdx - 1] : null;
  const nextItem =
    currentIdx >= 0 && currentIdx < orderedList.length - 1 ? orderedList[currentIdx + 1] : null;

  return (
    <SafeAreaView
      style={[styles.safe, pdfFullscreen && { backgroundColor: '#262626' }]}
      edges={['top', 'bottom']}
    >
      {!pdfFullscreen && (
        <View style={styles.header}>
          <Pressable onPress={() => router.back()} style={styles.backBtn} hitSlop={8}>
            <Ionicons name={isRTL ? 'arrow-forward' : 'arrow-back'} size={22} color="#fff" />
          </Pressable>
          {chapters.length > 0 && (
            <Pressable
              onPress={() => setSidebarOpen(true)}
              style={styles.headerActionBtn}
              hitSlop={8}
              accessibilityLabel={t('courseOutline')}
            >
              <Ionicons name="list-outline" size={21} color="#fff" />
            </Pressable>
          )}
          <View style={{ flex: 1 }} />
          <Pressable
            onPress={toggleCompleted}
            style={[
              styles.headerCompletePill,
              material.completed && styles.headerCompletePillDone,
            ]}
            hitSlop={6}
          >
            <Ionicons
              name={material.completed ? 'checkmark-circle' : 'checkmark-circle-outline'}
              size={17}
              color={material.completed ? Colors.success : '#fff'}
            />
            <Text
              style={[
                styles.headerCompleteText,
                material.completed && { color: Colors.success },
              ]}
              numberOfLines={1}
            >
              {material.completed ? t('completed') : t('markCompleted')}
            </Text>
          </Pressable>
          {getPublicMaterialUrl(material) && (
            <Pressable
              onPress={handleShareLink}
              style={styles.headerActionBtn}
              hitSlop={8}
              accessibilityLabel={t('shareLink')}
            >
              <Ionicons name="share-outline" size={20} color="#fff" />
            </Pressable>
          )}
        </View>
      )}

      {showFullPdf && material.local_uri ? (
        <View style={styles.pdfFullWrap}>
          <OfflinePdfViewer
            localUri={material.local_uri}
            initialPage={Math.max(1, material.progress_position)}
            fullScreen
            isFullscreenMode={pdfFullscreen}
            onToggleFullscreen={() => setPdfFullscreen((v) => !v)}
            onPageChange={(page, total) => {
              const pct = total > 0 ? (page / total) * 100 : 0;
              persistProgress(page, pct, total > 0 && page >= total);
            }}
            onOpenExternal={handleOpenExternal}
          />
        </View>
      ) : (
        <ScrollView contentContainerStyle={styles.body}>
        {/* Video */}
        {material.type === 'video' && material.local_uri && (
          <OfflineVideoPlayer
            uri={material.local_uri}
            initialSec={material.progress_position}
            onSaveProgress={persistProgress}
          />
        )}

        {/* Audio */}
        {material.type === 'audio' && material.local_uri && (
          <OfflineAudioPlayer
            uri={material.local_uri}
            initialSec={material.progress_position}
            onSaveProgress={persistProgress}
          />
        )}

        {/* Image */}
        {material.type === 'image' && material.local_uri && (
          <Image
            source={{ uri: material.local_uri }}
            style={styles.imagePreview}
            resizeMode="contain"
          />
        )}

        {/* Built-in Offline PDF Viewer */}
        {(material.type === 'pdf' ||
          (material.original_filename || '').toLowerCase().endsWith('.pdf')) &&
          material.local_uri && (
            <OfflinePdfViewer
              localUri={material.local_uri}
              initialPage={Math.max(1, material.progress_position)}
              onPageChange={(page, total) => {
                const pct = total > 0 ? (page / total) * 100 : 0;
                persistProgress(page, pct, total > 0 && page >= total);
              }}
              onOpenExternal={handleOpenExternal}
            />
          )}

        {/* Text summary / notes rendered inline */}
        {textContent !== null && (
          <View style={styles.textCard}>
            <Text style={[styles.textContent, dirStyle]}>{textContent}</Text>
          </View>
        )}

        {/* Slides / Doc / Archive / Link fallback */}
        {material.type !== 'pdf' &&
          !(material.original_filename || '').toLowerCase().endsWith('.pdf') &&
          material.type !== 'video' &&
          material.type !== 'audio' &&
          material.type !== 'image' &&
          textContent === null && (
            <View style={styles.externalCard}>
              <Ionicons name="document-text-outline" size={56} color={Colors.primary} />
              <Text style={styles.extFilename}>
                {material.original_filename || material.title}
              </Text>
              <Text style={styles.extHint}>{t('openExternalHint')}</Text>
              <Pressable style={styles.openBtn} onPress={handleOpenExternal}>
                <Ionicons name="open-outline" size={18} color="#fff" />
                <Text style={styles.openBtnText}>{t('openExternal')}</Text>
              </Pressable>
            </View>
          )}

        </ScrollView>
      )}

      {!pdfFullscreen && currentItem && (
        <View style={styles.currentFileBar}>
          <Ionicons name="document-text-outline" size={13} color={Colors.brand} />
          <Text style={[styles.currentFileText, dirStyle]} numberOfLines={2}>
            {`${formatChapterTitle(currentItem.chapterTitle)} / ${formatMaterialTitle(currentItem.title)}`}
          </Text>
        </View>
      )}

      {!pdfFullscreen && orderedList.length > 1 && (
        <View style={styles.navBar}>
          <Pressable
            style={[styles.navSideBtn, !prevItem && styles.navArrowDisabled]}
            onPress={() => navigateToItem(prevItem, 'prev')}
            disabled={!prevItem || navBusy !== null}
            hitSlop={6}
          >
            {navBusy === 'prev' ? (
              <ActivityIndicator size="small" color={Colors.brand} />
            ) : (
              <Ionicons
                name={isRTL ? 'chevron-forward' : 'chevron-back'}
                size={15}
                color={prevItem ? Colors.brand : Colors.textSecondary}
              />
            )}
            <Text
              style={[
                styles.navBtnLabel,
                !prevItem && { color: Colors.textSecondary },
              ]}
              numberOfLines={1}
            >
              {t('prevLabel')}
            </Text>
          </Pressable>

          <View style={styles.navDivider} />

          <Pressable
            style={[styles.navSideBtn, styles.navSideBtnEnd, !nextItem && styles.navArrowDisabled]}
            onPress={() => navigateToItem(nextItem, 'next')}
            disabled={!nextItem || navBusy !== null}
            hitSlop={6}
          >
            <Text
              style={[
                styles.navBtnLabel,
                !nextItem && { color: Colors.textSecondary },
              ]}
              numberOfLines={1}
            >
              {t('nextUp')}
            </Text>
            {navBusy === 'next' ? (
              <ActivityIndicator size="small" color={Colors.brand} />
            ) : (
              <Ionicons
                name={isRTL ? 'chevron-back' : 'chevron-forward'}
                size={15}
                color={nextItem ? Colors.brand : Colors.textSecondary}
              />
            )}
          </Pressable>
        </View>
      )}

      <CourseOutlineSidebar
        visible={sidebarOpen}
        onClose={() => setSidebarOpen(false)}
        course={course}
        chapters={chapters}
        materials={courseMaterials}
        activeMaterialId={material.id}
        busyMaterialId={sidebarBusyId}
        isRTL={isRTL}
        titleLabel={t('courseOutline')}
        onSelectMaterial={handleSelectFromSidebar}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: Colors.primary },
  header: {
    flexDirection: 'row',
    backgroundColor: Colors.primary,
    paddingHorizontal: Spacing.md,
    paddingVertical: Spacing.md,
    alignItems: 'center',
    gap: 12,
    borderBottomWidth: 3,
    borderBottomColor: Colors.gold,
  },
  backBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: 'rgba(255,255,255,0.16)',
    justifyContent: 'center',
    alignItems: 'center',
  },
  headerActionBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: 'rgba(255,255,255,0.16)',
    justifyContent: 'center',
    alignItems: 'center',
  },
  headerCompletePill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    height: 36,
    paddingHorizontal: 11,
    borderRadius: Radius.full,
    backgroundColor: 'rgba(255,255,255,0.16)',
  },
  headerCompletePillDone: {
    backgroundColor: Colors.successBg,
  },
  headerCompleteText: {
    fontSize: 12,
    fontFamily: Fonts.bold,
    color: '#fff',
  },
  body: { padding: Spacing.md, gap: Spacing.md, backgroundColor: Colors.bg, flexGrow: 1 },
  pdfFullWrap: { flex: 1, backgroundColor: '#262626' },
  videoSection: { width: '100%', borderRadius: Radius.md, overflow: 'hidden', backgroundColor: '#141414', borderWidth: 1, borderColor: Colors.border },
  videoWrap: { width: '100%', aspectRatio: 16 / 9, backgroundColor: '#000' },
  video: { width: '100%', height: '100%' },
  videoControlsBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 10,
    paddingVertical: 7,
    backgroundColor: Colors.card,
    borderTopWidth: 1,
    borderTopColor: Colors.border,
  },
  speedRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  speedPill: {
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: Radius.sm,
    backgroundColor: Colors.bg,
    borderWidth: 1,
    borderColor: Colors.border,
  },
  speedPillActive: {
    backgroundColor: Colors.brand,
    borderColor: Colors.brand,
  },
  speedText: {
    fontSize: 11.5,
    fontFamily: Fonts.bold,
    color: Colors.text,
  },
  speedTextActive: {
    color: '#fff',
  },
  rotateBtn: {
    width: 34,
    height: 28,
    borderRadius: Radius.sm,
    backgroundColor: Colors.primaryLight,
    alignItems: 'center',
    justifyContent: 'center',
  },
  audioCard: {
    backgroundColor: Colors.card,
    borderRadius: Radius.lg,
    padding: Spacing.xl,
    alignItems: 'center',
    gap: 14,
    borderWidth: 1,
    borderColor: Colors.border,
  },
  audioTime: { fontSize: 15, fontWeight: '700', color: Colors.text },
  audioTrack: {
    width: '100%',
    height: 6,
    borderRadius: 3,
    backgroundColor: Colors.border,
    overflow: 'hidden',
  },
  audioFill: { height: 6, backgroundColor: Colors.brand },
  audioControls: { flexDirection: 'row', alignItems: 'center', gap: 22, marginTop: 4 },
  skipBtn: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: Radius.md,
    backgroundColor: Colors.primaryLight,
  },
  skipLabel: { fontSize: 11, fontWeight: '700', color: Colors.primary, marginTop: 2 },
  playBtn: {
    width: 60,
    height: 60,
    borderRadius: 30,
    backgroundColor: Colors.brand,
    justifyContent: 'center',
    alignItems: 'center',
  },
  imagePreview: { width: '100%', height: 420, borderRadius: Radius.md, backgroundColor: '#000' },
  textCard: {
    backgroundColor: Colors.card,
    borderRadius: Radius.lg,
    padding: Spacing.lg,
    borderWidth: 1,
    borderColor: Colors.border,
  },
  textContent: { fontSize: 16, fontFamily: Fonts.regular, lineHeight: 30, color: Colors.text },
  externalCard: {
    backgroundColor: Colors.card,
    borderRadius: Radius.lg,
    padding: Spacing.xl,
    alignItems: 'center',
    gap: 10,
    borderWidth: 1,
    borderColor: Colors.border,
  },
  extFilename: { fontSize: 16, fontFamily: Fonts.bold, color: Colors.text, textAlign: 'center' },
  extSize: { fontSize: 13, fontFamily: Fonts.regular, color: Colors.textSecondary },
  extHint: { fontSize: 13, fontFamily: Fonts.regular, color: Colors.textSecondary, textAlign: 'center', marginTop: 4 },
  openBtn: {
    marginTop: 12,
    flexDirection: 'row',
    backgroundColor: Colors.brand,
    paddingHorizontal: 22,
    height: 46,
    borderRadius: Radius.md,
    justifyContent: 'center',
    alignItems: 'center',
    gap: 8,
  },
  openBtnText: { color: '#fff', fontFamily: Fonts.bold, fontSize: 15 },
  currentFileBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: Colors.goldBg,
    borderTopWidth: 1,
    borderTopColor: Colors.border,
    paddingHorizontal: Spacing.sm,
    paddingVertical: 4,
  },
  currentFileText: {
    flex: 1,
    fontSize: 10.5,
    lineHeight: 14,
    fontFamily: Fonts.bold,
    color: Colors.text,
  },
  navBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: Colors.card,
    borderTopWidth: 1,
    borderTopColor: Colors.border,
    paddingHorizontal: Spacing.xs,
    paddingVertical: 4,
  },
  navSideBtn: {
    flex: 1,
    minWidth: 0,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 8,
    borderRadius: Radius.md,
  },
  navSideBtnEnd: {
    justifyContent: 'flex-end',
  },
  navDivider: {
    width: 1,
    height: 22,
    backgroundColor: Colors.border,
  },
  navArrowDisabled: {
    opacity: 0.35,
  },
  navBtnLabel: {
    fontSize: 13,
    fontFamily: Fonts.bold,
    color: Colors.brand,
  },
});

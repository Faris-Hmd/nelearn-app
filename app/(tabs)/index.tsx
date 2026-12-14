import React, { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Image,
  Linking,
  Pressable,
  RefreshControl,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import Animated, {
  Extrapolation,
  interpolate,
  useAnimatedScrollHandler,
  useAnimatedStyle,
  useSharedValue,
} from 'react-native-reanimated';
import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { NelearnLogo } from '@/components/NelearnLogo';
import { useApp } from '@/context/AppContext';
import { getLocalCourses, searchOfflineMaterials } from '@/lib/db';
import { studentIdToAuthEmail } from '@/lib/supabase';
import { Colors, Fonts, Radius, Spacing } from '@/lib/theme';
import type { CourseItem, MaterialItem } from '@/lib/types';

export default function CoursesScreen() {
  const router = useRouter();
  const {
    profile,
    isOnline,
    syncing,
    catalogVersion,
    latestRelease,
    isRTL,
    t,
    syncNow,
  } = useApp();

  const [courses, setCourses] = useState<CourseItem[]>([]);
  const [localLoaded, setLocalLoaded] = useState(false);
  const [search, setSearch] = useState('');
  const [searchResults, setSearchResults] = useState<
    Array<MaterialItem & { course_code: string; course_name_ar: string | null; course_name: string }>
  >([]);

  // Inside a `direction: rtl` root, RN `<Text>` mirrors `textAlign: 'left'` to logical START,
  // whereas Android `<TextInput>` uses physical `textAlign: 'right'` for RTL.
  const dirStyle = { textAlign: 'left', writingDirection: isRTL ? 'rtl' : 'ltr' } as const;
  const inputAlign = { textAlign: isRTL ? 'right' : 'left', writingDirection: isRTL ? 'rtl' : 'ltr' } as const;

  useEffect(() => {
    getLocalCourses()
      .then(setCourses)
      .catch(() => {})
      .finally(() => setLocalLoaded(true));
  }, [catalogVersion]);

  useEffect(() => {
    if (!search.trim()) {
      setSearchResults([]);
      return;
    }
    searchOfflineMaterials(search).then(setSearchResults).catch(() => {});
  }, [search, catalogVersion]);

  const deptLabel = profile
    ? isRTL
      ? profile.department_name_ar || profile.department_name_en
      : profile.department_name_en
    : '';

  const compactInfo = profile
    ? profile.semester > 0
      ? `${deptLabel} · ${t('semester')} ${profile.semester}`
      : deptLabel
    : '';

  const totalChapters = courses.reduce((sum, c) => sum + (c.chapters_count ?? 0), 0);
  const totalMaterials = courses.reduce((sum, c) => sum + (c.materials_count ?? 0), 0);
  const totalCompleted = courses.reduce((sum, c) => sum + (c.completed_count ?? 0), 0);
  const overallPct =
    totalMaterials > 0 ? Math.round((totalCompleted / totalMaterials) * 100) : 0;

  const HEADER_MAX = 168;
  const HEADER_MIN = 50;
  const HEADER_DIFF = HEADER_MAX - HEADER_MIN;

  const scrollY = useSharedValue(0);
  const isSearching = search.trim().length > 0;
  useEffect(() => {
    if (isSearching) scrollY.value = 0;
  }, [isSearching, scrollY]);

  const scrollHandler = useAnimatedScrollHandler({
    onScroll: (event) => {
      scrollY.value = event.contentOffset.y;
    },
  });

  // Pure GPU transform: static 50px top bar + sliding drawer behind it (zero counter-transform desync)
  const SCROLL_RANGE = 64;
  const drawerSlideStyle = useAnimatedStyle(() => {
    const ty = interpolate(scrollY.value, [0, SCROLL_RANGE], [0, -HEADER_DIFF], Extrapolation.CLAMP);
    return { transform: [{ translateY: ty }] };
  });

  const extraFadeStyle = useAnimatedStyle(() => ({
    opacity: interpolate(scrollY.value, [0, SCROLL_RANGE * 0.55], [1, 0], Extrapolation.CLAMP),
  }));

  const studentEmail = profile
    ? profile.google_email || studentIdToAuthEmail(profile.student_id)
    : '';
  const expandedMeta = studentEmail ? `\u2066${studentEmail}\u2069` : '';

  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
      <View style={styles.bodyWrap}>
        {/* Search Results OR Course list (full height, padded below expanded header) */}
        {search.trim().length > 0 ? (
          <Animated.FlatList
            data={searchResults}
            keyExtractor={(item) => String(item.id)}
            contentContainerStyle={[styles.list, { paddingTop: HEADER_MAX + 12 }]}
            ListEmptyComponent={
              <View style={styles.emptyBox}>
                <Ionicons name="search-outline" size={40} color={Colors.textSecondary} />
                <Text style={styles.emptyText}>{t('noSearchResults')}</Text>
              </View>
            }
            renderItem={({ item }) => (
              <Pressable
                style={styles.card}
                onPress={() =>
                  router.push((item.local_uri ? `/material/${item.id}` : `/course/${item.course_id}`) as any)
                }
              >
                <Text style={[styles.courseTitle, { fontSize: 16 }, dirStyle]}>{item.title}</Text>
                <Text style={[styles.doctorText, dirStyle]}>
                  {isRTL ? item.course_name_ar || item.course_name : item.course_name} · {item.type.toUpperCase()}
                </Text>
              </Pressable>
            )}
          />
        ) : (
          <Animated.FlatList
            data={courses}
            keyExtractor={(item) => String(item.id)}
            contentContainerStyle={[styles.list, { paddingTop: HEADER_MAX + 12 }]}
            onScroll={scrollHandler}
            scrollEventThrottle={16}
            refreshControl={
              <RefreshControl
                refreshing={syncing}
                onRefresh={() => syncNow(true)}
                progressViewOffset={HEADER_MAX}
                colors={[Colors.primary]}
              />
            }
            ListEmptyComponent={
              !localLoaded || syncing ? (
                <View style={styles.emptyBox}>
                  <ActivityIndicator size="large" color={Colors.brand} />
                  <Text style={styles.emptyText}>{t('loadingCourses')}</Text>
                </View>
              ) : (
                <View style={styles.emptyBox}>
                  <Ionicons name="library-outline" size={48} color={Colors.textSecondary} />
                  <Text style={styles.emptyText}>{t('noCourses')}</Text>
                </View>
              )
            }
            renderItem={({ item }) => {
              const title = isRTL ? item.name_ar || item.name : item.name;
              const pct =
                item.materials_count > 0
                  ? Math.round((item.completed_count / item.materials_count) * 100)
                  : 0;

              return (
                <Pressable
                  style={styles.card}
                  onPress={() => router.push(`/course/${item.id}` as any)}
                >
                  <View style={styles.titleRow}>
                    <Text style={[styles.courseTitle, dirStyle, { flex: 1 }]}>{title}</Text>
                    {item.updates_count > 0 && (
                      <View style={[styles.pill, { backgroundColor: Colors.goldBg }]}>
                        <Text style={[styles.pillText, { color: '#8A5A00' }]}>
                          {t('updateAvailable')}
                        </Text>
                      </View>
                    )}
                  </View>

                  <View style={styles.metaRow}>
                    <Text style={[styles.doctorText, dirStyle]} numberOfLines={1}>
                      {item.doctors_label ? `${item.doctors_label} · ` : ''}
                      {item.chapters_count} {t('chaptersCount')}
                    </Text>
                  </View>

                  {item.materials_count > 0 && (
                    <View style={styles.progWrap}>
                      <View style={styles.progTrack}>
                        <View style={[styles.progFill, { width: `${pct}%` }]} />
                      </View>
                      <Text style={[styles.progText, dirStyle]}>
                        {t('progressLabel')}: {item.completed_count}/{item.materials_count} ({pct}%)
                      </Text>
                    </View>
                  )}
                </Pressable>
              );
            }}
          />
        )}

        {/* Static 50px top bar (never moves or transforms) */}
        <View style={styles.topBar}>
          <View style={styles.headerRow}>
            <View style={styles.studentInfoCol}>
              {!!profile?.full_name && (
                <Text style={[styles.studentName, dirStyle]} numberOfLines={1} ellipsizeMode="tail">
                  {profile.full_name}
                </Text>
              )}
              {!!compactInfo && (
                <Text style={[styles.subHeader, dirStyle]} numberOfLines={1} ellipsizeMode="tail">
                  {compactInfo}
                </Text>
              )}
            </View>
            <NelearnLogo size="sm" />
          </View>
        </View>

        {/* Sliding expanded drawer behind topBar */}
        <Animated.View style={[styles.expandedDrawer, { height: HEADER_DIFF }, drawerSlideStyle]}>
          {/* Subtle white-outlined book watermark pattern */}
          <View pointerEvents="none" style={styles.headerPattern}>
            {[
              { top: 6, left: '8%', rotate: '-16deg' },
              { top: 14, left: '38%', rotate: '14deg' },
              { top: 4, right: '10%', rotate: '-12deg' },
              { bottom: 6, left: '22%', rotate: '14deg' },
              { bottom: 8, right: '20%', rotate: '-14deg' },
            ].map((pos, idx) => (
              <Image
                key={idx}
                source={require('@/assets/images/nelearn-book-outline.png')}
                style={[
                  styles.patternBook,
                  {
                    top: pos.top,
                    bottom: pos.bottom,
                    left: pos.left as any,
                    right: pos.right as any,
                    transform: [{ rotate: pos.rotate }],
                  },
                ]}
                resizeMode="contain"
              />
            ))}
          </View>

          <Animated.View style={[styles.headerSearchWrap, extraFadeStyle]}>
            {!!expandedMeta && (
              <Text style={[styles.expandedMeta, dirStyle]} numberOfLines={1} ellipsizeMode="tail">
                {expandedMeta}
              </Text>
            )}
            {courses.length > 0 && (
              <View style={styles.headerStatsRow}>
                <View style={styles.headerStatPill}>
                  <Ionicons name="book-outline" size={12} color={Colors.goldLight} />
                  <Text style={styles.headerStatVal}>{courses.length}</Text>
                  <Text style={styles.headerStatLbl} numberOfLines={1}>{t('coursesCount')}</Text>
                </View>
                <View style={styles.headerStatPill}>
                  <Ionicons name="layers-outline" size={12} color={Colors.goldLight} />
                  <Text style={styles.headerStatVal}>{totalChapters}</Text>
                  <Text style={styles.headerStatLbl} numberOfLines={1}>{t('chapters')}</Text>
                </View>
                <View style={styles.headerStatPill}>
                  <Ionicons name="document-text-outline" size={12} color={Colors.goldLight} />
                  <Text style={styles.headerStatVal}>{totalMaterials}</Text>
                  <Text style={styles.headerStatLbl} numberOfLines={1}>{t('materialsCount')}</Text>
                </View>
                <View style={styles.headerStatPill}>
                  <Ionicons name="checkmark-circle-outline" size={12} color={Colors.accent} />
                  <Text style={[styles.headerStatVal, { color: overallPct === 100 ? Colors.accent : '#fff' }]}>
                    {overallPct}%
                  </Text>
                  <Text style={styles.headerStatLbl} numberOfLines={1}>
                    {totalCompleted}/{totalMaterials}
                  </Text>
                </View>
              </View>
            )}
            <View style={styles.searchBox}>
              <Ionicons name="search-outline" size={16} color="rgba(255,255,255,0.68)" />
              <View style={styles.searchInputWrap}>
                {search.length === 0 && (
                  <Text
                    pointerEvents="none"
                    numberOfLines={1}
                    style={[styles.searchPlaceholder, dirStyle]}
                  >
                    {t('searchPlaceholder')}
                  </Text>
                )}
                <TextInput
                  style={[styles.searchInput, inputAlign]}
                  cursorColor={Colors.goldLight}
                  selectionColor={Colors.goldLight}
                  value={search}
                  onChangeText={setSearch}
                />
              </View>
              {search.length > 0 && (
                <Pressable onPress={() => setSearch('')} hitSlop={8}>
                  <Ionicons name="close-circle" size={16} color="rgba(255,255,255,0.68)" />
                </Pressable>
              )}
            </View>
          </Animated.View>
        </Animated.View>

        {/* Offline / Update banners below header */}
        {(!isOnline || latestRelease) && (
          <View style={styles.floatingBanners}>
            {!isOnline && (
              <View style={[styles.banner, { backgroundColor: Colors.offlineBg }]}>
                <Ionicons name="cloud-offline-outline" size={18} color={Colors.offline} />
                <Text style={[styles.bannerText, { color: Colors.offline }, dirStyle]}>
                  {t('offlineBanner')}
                </Text>
              </View>
            )}
            {latestRelease && (
              <Pressable
                style={[styles.banner, { backgroundColor: Colors.goldBg }]}
                onPress={() => Linking.openURL(latestRelease.apk_url)}
              >
                <Ionicons name="arrow-up-circle-outline" size={18} color={Colors.gold} />
                <Text style={[styles.bannerText, { color: '#7A5200' }, dirStyle]}>
                  {t('appUpdateAvailable')} (v{latestRelease.version_name}) — {t('downloadApk')}
                </Text>
              </Pressable>
            )}
          </View>
        )}
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: Colors.primary },
  bodyWrap: { flex: 1, backgroundColor: Colors.bg },
  topBar: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    height: 50,
    zIndex: 12,
    backgroundColor: Colors.primary,
    paddingHorizontal: Spacing.md,
    justifyContent: 'center',
  },
  expandedDrawer: {
    position: 'absolute',
    top: 50,
    left: 0,
    right: 0,
    zIndex: 11,
    backgroundColor: Colors.primary,
    paddingHorizontal: Spacing.md,
    paddingBottom: 10,
    justifyContent: 'flex-end',
    borderBottomWidth: 2.5,
    borderBottomColor: Colors.gold,
    overflow: 'hidden',
  },
  floatingBanners: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    zIndex: 9,
  },
  headerPattern: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
  },
  patternBook: {
    position: 'absolute',
    width: 34,
    height: 29,
    opacity: 0.1,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  studentInfoCol: {
    flex: 1,
    justifyContent: 'center',
  },
  studentName: {
    fontSize: 12.5,
    lineHeight: 16,
    fontFamily: Fonts.extraBold,
    color: '#FFFFFF',
    includeFontPadding: false,
  },
  subHeader: {
    fontSize: 10,
    lineHeight: 14,
    fontFamily: Fonts.semiBold,
    color: Colors.goldLight,
    marginTop: 0,
    includeFontPadding: false,
  },
  extraHeader: {
    fontSize: 10,
    lineHeight: 14,
    fontFamily: Fonts.regular,
    color: 'rgba(255,255,255,0.72)',
    includeFontPadding: false,
  },
  banner: {
    flexDirection: 'row',
    paddingHorizontal: Spacing.md,
    paddingVertical: 10,
    alignItems: 'center',
    gap: 8,
  },
  bannerText: { flex: 1, fontSize: 13, fontFamily: Fonts.semiBold },
  list: {
    padding: 12,
    paddingBottom: 140,
    gap: Spacing.sm,
    backgroundColor: Colors.bg,
    flexGrow: 1,
  },
  emptyBox: { alignItems: 'center', justifyContent: 'center', paddingTop: 80, gap: 12 },
  emptyText: { fontSize: 15, fontFamily: Fonts.regular, color: Colors.textSecondary, textAlign: 'center' },
  card: {
    backgroundColor: Colors.card,
    borderRadius: Radius.md,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderWidth: 1,
    borderColor: Colors.border,
  },
  titleRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  pill: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: Radius.full,
  },
  pillText: { fontSize: 11, fontFamily: Fonts.bold },
  courseTitle: { fontSize: 15, fontFamily: Fonts.bold, color: Colors.text },
  doctorText: { fontSize: 12, fontFamily: Fonts.regular, color: Colors.textSecondary, marginTop: 2 },
  metaRow: { flexDirection: 'row', alignItems: 'center' },
  headerSearchWrap: {
    overflow: 'hidden',
    justifyContent: 'flex-end',
    gap: 6,
  },
  headerStatsRow: {
    flexDirection: 'row',
    gap: 6,
  },
  headerStatPill: {
    flex: 1,
    minWidth: 0,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 3,
    backgroundColor: 'rgba(255,255,255,0.08)',
    borderRadius: Radius.sm,
    paddingVertical: 5,
    paddingHorizontal: 4,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.1)',
  },
  headerStatVal: {
    fontSize: 11.5,
    fontFamily: Fonts.extraBold,
    color: '#FFFFFF',
    includeFontPadding: false,
  },
  headerStatLbl: {
    fontSize: 9.5,
    fontFamily: Fonts.regular,
    color: 'rgba(255,255,255,0.72)',
    includeFontPadding: false,
    flexShrink: 1,
  },
  expandedMeta: {
    fontSize: 10.5,
    lineHeight: 14,
    fontFamily: Fonts.regular,
    color: 'rgba(255,255,255,0.72)',
    includeFontPadding: false,
  },
  searchBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: 'transparent',
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(255,255,255,0.28)',
    paddingHorizontal: 2,
    height: 34,
  },
  searchInputWrap: { flex: 1, justifyContent: 'center', height: '100%' },
  searchPlaceholder: {
    position: 'absolute',
    left: 0,
    right: 0,
    fontSize: 12,
    fontFamily: Fonts.regular,
    color: 'rgba(255,255,255,0.55)',
    includeFontPadding: false,
  },
  searchInput: {
    flex: 1,
    fontSize: 12.5,
    fontFamily: Fonts.regular,
    color: '#FFFFFF',
    paddingVertical: 0,
    includeFontPadding: false,
  },
  progWrap: { marginTop: 7 },
  progTrack: {
    height: 4,
    borderRadius: 2,
    backgroundColor: Colors.border,
    overflow: 'hidden',
  },
  progFill: { height: 4, backgroundColor: Colors.accent },
  progText: { fontSize: 10.5, fontFamily: Fonts.semiBold, color: Colors.textSecondary, marginTop: 3 },
});

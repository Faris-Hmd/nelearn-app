import React, { useEffect, useState } from 'react';
import {
  FlatList,
  Linking,
  Pressable,
  RefreshControl,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { NelearnLogo } from '@/components/NelearnLogo';
import { StatsCard } from '@/components/StatsCard';
import { useApp } from '@/context/AppContext';
import { getLocalCourses, searchOfflineMaterials } from '@/lib/db';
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
  const [search, setSearch] = useState('');
  const [searchResults, setSearchResults] = useState<
    Array<MaterialItem & { course_code: string; course_name_ar: string | null; course_name: string }>
  >([]);

  // Inside a `direction: rtl` root, RN `<Text>` mirrors `textAlign: 'left'` to logical START,
  // whereas Android `<TextInput>` uses physical `textAlign: 'right'` for RTL.
  const dirStyle = { textAlign: 'left', writingDirection: isRTL ? 'rtl' : 'ltr' } as const;
  const inputAlign = { textAlign: isRTL ? 'right' : 'left', writingDirection: isRTL ? 'rtl' : 'ltr' } as const;

  useEffect(() => {
    getLocalCourses().then(setCourses).catch(() => {});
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

  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
      {/* Compact header: Student name + info on start side, smaller Logo on end side */}
      <View style={styles.header}>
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

      {/* Offline banner */}
      {!isOnline && (
        <View style={[styles.banner, { backgroundColor: Colors.offlineBg }]}>
          <Ionicons name="cloud-offline-outline" size={18} color={Colors.offline} />
          <Text style={[styles.bannerText, { color: Colors.offline }, dirStyle]}>
            {t('offlineBanner')}
          </Text>
        </View>
      )}

      {/* APK Update banner */}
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

      {/* Offline Search Bar */}
      <View style={styles.searchWrap}>
        <View style={styles.searchBox}>
          <Ionicons name="search-outline" size={18} color={Colors.textSecondary} />
          <TextInput
            style={[styles.searchInput, inputAlign]}
            placeholder={t('searchPlaceholder')}
            placeholderTextColor="#9A948D"
            value={search}
            onChangeText={setSearch}
          />
          {search.length > 0 && (
            <Pressable onPress={() => setSearch('')} hitSlop={8}>
              <Ionicons name="close-circle" size={18} color={Colors.textSecondary} />
            </Pressable>
          )}
        </View>
      </View>

      {/* Search Results OR Course list */}
      {search.trim().length > 0 ? (
        <FlatList
          data={searchResults}
          keyExtractor={(item) => String(item.id)}
          contentContainerStyle={styles.list}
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
        <FlatList
          data={courses}
          keyExtractor={(item) => String(item.id)}
          contentContainerStyle={styles.list}
          refreshControl={
            <RefreshControl refreshing={syncing} onRefresh={syncNow} colors={[Colors.primary]} />
          }
          ListHeaderComponent={
            courses.length > 0 ? (
              <StatsCard
                isRTL={isRTL}
                cells={[
                  {
                    icon: 'book-outline',
                    label: t('coursesCount'),
                    value: courses.length,
                    iconColor: Colors.brand,
                  },
                  {
                    icon: 'layers-outline',
                    label: t('chapters'),
                    value: totalChapters,
                    iconColor: Colors.gold,
                  },
                  {
                    icon: 'document-text-outline',
                    label: t('materialsCount'),
                    value: totalMaterials,
                    iconColor: Colors.primary,
                  },
                  {
                    icon: 'checkmark-circle-outline',
                    label: t('overallProgress'),
                    value: `${overallPct}% (${totalCompleted}/${totalMaterials})`,
                    iconColor: Colors.accent,
                    valueColor: overallPct === 100 ? Colors.accent : Colors.text,
                  },
                ]}
              />
            ) : undefined
          }
          ListEmptyComponent={
            <View style={styles.emptyBox}>
              <Ionicons name="library-outline" size={48} color={Colors.textSecondary} />
              <Text style={styles.emptyText}>{t('noCourses')}</Text>
            </View>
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
    fontSize: 15,
    fontFamily: Fonts.extraBold,
    color: '#FFFFFF',
  },
  subHeader: {
    fontSize: 12,
    fontFamily: Fonts.semiBold,
    color: Colors.goldLight,
    marginTop: 1,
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
  searchWrap: { backgroundColor: Colors.bg, paddingHorizontal: Spacing.md, paddingTop: Spacing.sm },
  searchBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: Colors.card,
    borderWidth: 1,
    borderColor: Colors.border,
    borderRadius: Radius.md,
    paddingHorizontal: 12,
    height: 44,
  },
  searchInput: { flex: 1, fontSize: 14, fontFamily: Fonts.regular, color: Colors.text },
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

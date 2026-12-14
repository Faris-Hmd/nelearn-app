import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { NelearnLogo } from '@/components/NelearnLogo';
import { useApp } from '@/context/AppContext';
import { getLocalCalendarEvents, getLocalTimetableSlots } from '@/lib/db';
import type { Lang, TranslationKey } from '@/lib/i18n';
import { Colors, Fonts, Radius, Spacing } from '@/lib/theme';
import type { CalendarEventItem, CalendarEventType, TimetableSlotItem } from '@/lib/types';

type SubTab = 'timetable' | 'calendar';

const DAY_KEYS: TranslationKey[] = ['day0', 'day1', 'day2', 'day3', 'day4', 'day5', 'day6'];

function formatSlotTime(timeStr: string): string {
  const parts = timeStr.split(':');
  const hour = Number(parts[0] ?? 0);
  const minute = parts[1] ?? '00';
  const h12 = hour % 12 === 0 ? 12 : hour % 12;
  return `${h12}:${minute}`;
}

function formatSlotRange(startStr: string, endStr: string): string {
  return `\u2066\u200E${formatSlotTime(startStr)}–\u200E${formatSlotTime(endStr)}\u200E\u2069`;
}

function getPeriodKey(timeStr: string): TranslationKey {
  const hour = Number(timeStr.split(':')[0] ?? 0);
  if (hour < 12) return 'periodMorning';
  if (hour < 14) return 'periodNoon';
  if (hour < 16) return 'periodAfternoon';
  return 'periodEvening';
}

function getEventAccent(type: CalendarEventType): {
  color: string;
  bg: string;
  icon: keyof typeof Ionicons.glyphMap;
} {
  switch (type) {
    case 'exams_start':
    case 'exams_end':
      return { color: Colors.danger, bg: Colors.dangerBg, icon: 'document-text-outline' };
    case 'results':
      return { color: Colors.accent, bg: Colors.successBg, icon: 'checkmark-circle-outline' };
    case 'supplementary':
      return { color: Colors.gold, bg: Colors.goldBg, icon: 'refresh-circle-outline' };
    case 'classes_start':
    case 'classes_end':
      return { color: Colors.brand, bg: Colors.primaryLight, icon: 'school-outline' };
    default:
      return { color: Colors.textSecondary, bg: '#EFECE6', icon: 'calendar-outline' };
  }
}

function daysBetweenLocal(dateStr: string): number {
  const [y, m, d] = dateStr.split('-').map(Number);
  const target = new Date(y, (m || 1) - 1, d || 1);
  const now = new Date();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  return Math.round((target.getTime() - today.getTime()) / (1000 * 60 * 60 * 24));
}

function formatTimeLeftLabel(
  dateStr: string,
  lang: Lang,
  todayText: string,
  passedText: string,
): string {
  const diff = daysBetweenLocal(dateStr);
  if (diff < 0) return passedText;
  if (diff === 0) return todayText;

  if (lang === 'ar') {
    const dayUnit =
      diff === 1 ? 'يوم' : diff === 2 ? 'يومين' : diff <= 10 ? `${diff} أيام` : `${diff} يوم`;
    return `باقي ${dayUnit}`;
  }

  return diff === 1 ? '1 day left' : `${diff} days left`;
}

function formatDateDisplay(dateStr: string, endDateStr: string | null): string {
  const main = dateStr.replace(/-/g, '/');
  if (!endDateStr) return main;
  return `${main} – ${endDateStr.replace(/-/g, '/')}`;
}

function parseMinutesOfDay(timeStr: string): number {
  const parts = timeStr.split(':');
  return Number(parts[0] ?? 0) * 60 + Number(parts[1] ?? 0);
}

function formatDurationCompact(totalMinutes: number, lang: Lang): string {
  const mins = Math.max(1, Math.round(totalMinutes));
  const days = Math.floor(mins / 1440);
  const hours = Math.floor((mins % 1440) / 60);
  const remMins = mins % 60;

  if (lang === 'ar') {
    if (days > 0) {
      const dLabel =
        days === 1 ? 'يوم' : days === 2 ? 'يومين' : days <= 10 ? `${days} أيام` : `${days} يوم`;
      return hours > 0 ? `${dLabel} و${hours}س` : dLabel;
    }
    if (hours > 0) {
      return remMins > 0 ? `${hours}س ${remMins}د` : `${hours}س`;
    }
    return `${mins}د`;
  }

  if (days > 0) return hours > 0 ? `${days}d ${hours}h` : `${days}d`;
  if (hours > 0) return remMins > 0 ? `${hours}h ${remMins}m` : `${hours}h`;
  return `${mins}m`;
}

function formatSlotCountdown(minutes: number, isLive: boolean, lang: Lang): string {
  const dur = formatDurationCompact(minutes, lang);
  if (isLive) {
    return lang === 'ar' ? `متبقي ${dur}` : `${dur} left`;
  }
  return lang === 'ar' ? `بعد ${dur}` : `In ${dur}`;
}

function findNextOrLiveSlot(
  slots: TimetableSlotItem[],
  nowMs: number,
): { slot: TimetableSlotItem; isLive: boolean; minutes: number } | null {
  if (slots.length === 0) return null;
  const now = new Date(nowMs);
  const nowDow = now.getDay();
  const nowMin = now.getHours() * 60 + now.getMinutes();

  let liveMatch: { slot: TimetableSlotItem; isLive: true; minutes: number } | null = null;
  let nextMatch: { slot: TimetableSlotItem; isLive: false; minutes: number } | null = null;

  for (const slot of slots) {
    const startMin = parseMinutesOfDay(slot.start_time);
    const endMin = parseMinutesOfDay(slot.end_time);
    const dayDelta = (slot.day_of_week - nowDow + 7) % 7;

    if (dayDelta === 0 && nowMin >= startMin && nowMin < endMin) {
      const rem = endMin - nowMin;
      if (!liveMatch || rem < liveMatch.minutes) {
        liveMatch = { slot, isLive: true, minutes: rem };
      }
      continue;
    }

    const untilMin =
      dayDelta === 0 && startMin <= nowMin
        ? 7 * 1440 - (nowMin - startMin)
        : dayDelta * 1440 + (startMin - nowMin);

    if (!nextMatch || untilMin < nextMatch.minutes) {
      nextMatch = { slot, isLive: false, minutes: untilMin };
    }
  }

  return liveMatch ?? nextMatch;
}

export default function ScheduleScreen() {
  const router = useRouter();
  const { isOnline, syncing, catalogVersion, lang, isRTL, t, syncNow } = useApp();

  const [subTab, setSubTab] = useState<SubTab>('timetable');
  const [slots, setSlots] = useState<TimetableSlotItem[]>([]);
  const [events, setEvents] = useState<CalendarEventItem[]>([]);
  const [localLoaded, setLocalLoaded] = useState(false);
  const [selectedSemester, setSelectedSemester] = useState<number | null>(null);
  const [nowTick, setNowTick] = useState(() => Date.now());
  const autoSyncedRef = useRef(false);

  useEffect(() => {
    const id = setInterval(() => setNowTick(Date.now()), 30_000);
    return () => clearInterval(id);
  }, []);

  const dirStyle = { textAlign: 'left', writingDirection: isRTL ? 'rtl' : 'ltr' } as const;

  useEffect(() => {
    Promise.all([getLocalTimetableSlots(), getLocalCalendarEvents()])
      .then(([s, e]) => {
        setSlots(s);
        setEvents(e);
        if (s.length === 0 && isOnline && !autoSyncedRef.current) {
          autoSyncedRef.current = true;
          syncNow(true);
        }
      })
      .catch(() => {})
      .finally(() => setLocalLoaded(true));
  }, [catalogVersion, isOnline, syncNow]);

  const semesters = useMemo(() => {
    const uniq = Array.from(new Set(slots.map((s) => s.semester))).sort((a, b) => b - a);
    return uniq;
  }, [slots]);

  const activeSemester =
    selectedSemester != null && semesters.includes(selectedSemester)
      ? selectedSemester
      : semesters[0] ?? null;

  const filteredSlots = useMemo(() => {
    return activeSemester == null ? slots : slots.filter((s) => s.semester === activeSemester);
  }, [slots, activeSemester]);

  const groupedDays = useMemo(() => {
    const map = new Map<number, TimetableSlotItem[]>();
    for (const s of filteredSlots) {
      const list = map.get(s.day_of_week) ?? [];
      list.push(s);
      map.set(s.day_of_week, list);
    }
    return Array.from(map.entries()).sort((a, b) => a[0] - b[0]);
  }, [filteredSlots]);

  const upcomingSlot = useMemo(() => {
    return findNextOrLiveSlot(filteredSlots, nowTick);
  }, [filteredSlots, nowTick]);

  const todayDow = new Date(nowTick).getDay();

  const nextEvent = useMemo(() => {
    return events.find((ev) => daysBetweenLocal(ev.event_date) >= 0) ?? null;
  }, [events]);

  const academicYear = events[0]?.academic_year ?? '2026-2027';

  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
      <View style={styles.header}>
        <View style={styles.headerRow}>
          <Text style={[styles.title, dirStyle]}>{t('scheduleTitle')}</Text>
          <NelearnLogo size="sm" />
        </View>
      </View>

      <View style={styles.segmentWrap}>
        <View style={styles.segmentBar}>
          <Pressable
            style={[styles.segmentBtn, subTab === 'timetable' && styles.segmentBtnActive]}
            onPress={() => setSubTab('timetable')}
          >
            <Ionicons
              name={subTab === 'timetable' ? 'grid' : 'grid-outline'}
              size={16}
              color={subTab === 'timetable' ? '#fff' : Colors.textSecondary}
            />
            <Text
              style={[styles.segmentText, subTab === 'timetable' && styles.segmentTextActive]}
              numberOfLines={1}
              adjustsFontSizeToFit
              minimumFontScale={0.85}
            >
              {t('timetableTab')}
            </Text>
          </Pressable>

          <Pressable
            style={[styles.segmentBtn, subTab === 'calendar' && styles.segmentBtnActive]}
            onPress={() => setSubTab('calendar')}
          >
            <Ionicons
              name={subTab === 'calendar' ? 'calendar' : 'calendar-outline'}
              size={16}
              color={subTab === 'calendar' ? '#fff' : Colors.textSecondary}
            />
            <Text
              style={[styles.segmentText, subTab === 'calendar' && styles.segmentTextActive]}
              numberOfLines={1}
              adjustsFontSizeToFit
              minimumFontScale={0.85}
            >
              {t('calendarTab')}
            </Text>
          </Pressable>
        </View>
      </View>

      <ScrollView
        style={styles.scroll}
        contentContainerStyle={styles.content}
        refreshControl={
          <RefreshControl refreshing={syncing} onRefresh={() => syncNow(true)} colors={[Colors.primary]} />
        }
      >
        {subTab === 'timetable' ? (
          <>
            {semesters.length > 0 && (
              <View style={styles.metaRow}>
                <View style={styles.semChipsRow}>
                  {semesters.map((sem) => {
                    const active = sem === activeSemester;
                    return (
                      <Pressable
                        key={sem}
                        style={[styles.semPill, active && styles.semPillActive]}
                        onPress={() => setSelectedSemester(sem)}
                      >
                        <Text style={[styles.semPillText, active && styles.semPillTextActive]}>
                          {t('semester')} {sem}
                        </Text>
                      </Pressable>
                    );
                  })}
                </View>

                <View style={styles.legendRow}>
                  <View style={styles.legendItem}>
                    <View style={[styles.legendDot, { backgroundColor: Colors.brand }]} />
                    <Text style={styles.legendText}>{t('lectureLabel')}</Text>
                  </View>
                  <View style={styles.legendItem}>
                    <View style={[styles.legendDot, { backgroundColor: Colors.accent }]} />
                    <Text style={styles.legendText}>{t('labLabel')}</Text>
                  </View>
                </View>
              </View>
            )}

            {upcomingSlot && (
              <Pressable
                disabled={!upcomingSlot.slot.course_id}
                onPress={() => {
                  if (upcomingSlot.slot.course_id) {
                    router.push(`/course/${upcomingSlot.slot.course_id}` as any);
                  }
                }}
                style={({ pressed }) => [
                  styles.nextLecBanner,
                  upcomingSlot.isLive && styles.liveLecBanner,
                  upcomingSlot.slot.course_id != null && pressed && styles.cardPressed,
                ]}
              >
                <View style={styles.nextLecTop}>
                  <View style={styles.nextLecLabelRow}>
                    <Ionicons
                      name={upcomingSlot.isLive ? 'radio' : 'time-outline'}
                      size={13}
                      color={upcomingSlot.isLive ? '#6EE7B7' : Colors.goldLight}
                    />
                    <Text style={styles.nextLecLabel}>
                      {upcomingSlot.isLive ? t('liveNowLabel') : t('nextLectureLabel')}
                    </Text>
                  </View>
                  <View
                    style={[
                      styles.nextLecPill,
                      upcomingSlot.isLive && styles.liveLecPill,
                    ]}
                  >
                    <Text style={styles.nextLecPillText}>
                      {formatSlotCountdown(upcomingSlot.minutes, upcomingSlot.isLive, lang)}
                    </Text>
                  </View>
                </View>

                <Text style={[styles.nextLecTitle, dirStyle]} numberOfLines={1}>
                  {isRTL
                    ? upcomingSlot.slot.title_ar || upcomingSlot.slot.title
                    : upcomingSlot.slot.title}
                </Text>
                <View style={styles.nextLecSubRow}>
                  <Text style={[styles.nextLecSub, dirStyle]}>
                    {t(DAY_KEYS[upcomingSlot.slot.day_of_week] ?? 'day0')} ·
                  </Text>
                  <View style={styles.ltrWrap}>
                    <Text style={[styles.nextLecSub, styles.ltrText]}>
                      {formatSlotTime(upcomingSlot.slot.start_time)}–
                      {formatSlotTime(upcomingSlot.slot.end_time)}
                    </Text>
                  </View>
                  <Text style={[styles.nextLecSub, dirStyle]}>
                    ({t(getPeriodKey(upcomingSlot.slot.start_time))})
                  </Text>
                </View>
              </Pressable>
            )}

            {groupedDays.length === 0 ? (
              !localLoaded || syncing ? (
                <View style={styles.emptyBox}>
                  <ActivityIndicator size="large" color={Colors.brand} />
                  <Text style={styles.emptyText}>{t('loadingSchedule')}</Text>
                </View>
              ) : (
                <View style={styles.emptyBox}>
                  <Ionicons name="calendar-clear-outline" size={44} color={Colors.textSecondary} />
                  <Text style={styles.emptyText}>{t('noTimetable')}</Text>
                </View>
              )
            ) : (
              groupedDays.map(([dow, daySlots]) => {
                const isToday = dow === todayDow;
                return (
                  <View key={dow} style={styles.dayGroup}>
                    <View style={styles.dayHeader}>
                      <Text style={[styles.dayTitle, dirStyle]}>{t(DAY_KEYS[dow] ?? 'day0')}</Text>
                      {isToday && (
                        <View style={styles.todayPill}>
                          <Text style={styles.todayPillText}>{t('todayBadge')}</Text>
                        </View>
                      )}
                    </View>

                    <View style={styles.dayCards}>
                      {daySlots.map((slot) => {
                        const isLab = slot.session_type === 'lab';
                        const accentColor = isLab ? Colors.accent : Colors.brand;
                        const badgeBg = isLab ? Colors.successBg : Colors.primaryLight;
                        const titleText = isRTL ? slot.title_ar || slot.title : slot.title;
                        const instructorText = isRTL
                          ? slot.instructor_ar || slot.instructor
                          : slot.instructor;
                        const periodLabel = t(getPeriodKey(slot.start_time));
                        const isUpcoming = upcomingSlot?.slot.id === slot.id;
                        const isLiveSlot = isUpcoming && upcomingSlot.isLive;

                        return (
                          <Pressable
                            key={slot.id}
                            disabled={!slot.course_id}
                            onPress={() => {
                              if (slot.course_id) router.push(`/course/${slot.course_id}` as any);
                            }}
                            style={({ pressed }) => [
                              styles.slotCard,
                              { borderStartColor: accentColor },
                              isUpcoming && (isLiveSlot ? styles.slotCardLive : styles.slotCardNext),
                              slot.course_id != null && pressed && styles.cardPressed,
                            ]}
                          >
                            <View style={styles.timeCol}>
                              <Text
                                style={styles.timeRange}
                                numberOfLines={1}
                                adjustsFontSizeToFit
                                minimumFontScale={0.85}
                              >
                                {formatSlotRange(slot.start_time, slot.end_time)}
                              </Text>
                              <Text style={styles.periodText}>{periodLabel}</Text>
                            </View>

                            <View style={styles.slotBody}>
                              <View style={styles.slotTopRow}>
                                <View style={[styles.typeBadge, { backgroundColor: badgeBg }]}>
                                  <Text style={[styles.typeBadgeText, { color: accentColor }]}>
                                    {isLab ? t('labLabel') : t('lectureLabel')}
                                  </Text>
                                </View>
                                {isUpcoming && (
                                  <View
                                    style={[
                                      styles.slotCountdownBadge,
                                      isLiveSlot ? styles.slotLiveBadge : styles.slotNextBadge,
                                    ]}
                                  >
                                    <Text
                                      style={[
                                        styles.slotCountdownText,
                                        { color: isLiveSlot ? Colors.accent : Colors.offline },
                                      ]}
                                    >
                                      {isLiveSlot ? t('liveBadge') : t('nextBadge')} ·{' '}
                                      {formatSlotCountdown(upcomingSlot.minutes, isLiveSlot, lang)}
                                    </Text>
                                  </View>
                                )}
                                {!!slot.room && (
                                  <Text style={styles.roomText}>{slot.room}</Text>
                                )}
                              </View>

                              <Text style={[styles.slotTitle, dirStyle]}>{titleText}</Text>

                              {!!instructorText && (
                                <View style={styles.instructorRow}>
                                  <Ionicons name="person-outline" size={11} color={Colors.textSecondary} />
                                  <Text style={[styles.instructorText, dirStyle]} numberOfLines={2}>
                                    {instructorText}
                                  </Text>
                                </View>
                              )}
                            </View>

                            {slot.course_id != null && (
                              <Ionicons
                                name={isRTL ? 'chevron-back' : 'chevron-forward'}
                                size={15}
                                color={Colors.textSecondary}
                                style={styles.slotChevron}
                              />
                            )}
                          </Pressable>
                        );
                      })}
                    </View>
                  </View>
                );
              })
            )}
          </>
        ) : (
          <>
            {events.length === 0 ? (
              !localLoaded || syncing ? (
                <View style={styles.emptyBox}>
                  <ActivityIndicator size="large" color={Colors.brand} />
                  <Text style={styles.emptyText}>{t('loadingSchedule')}</Text>
                </View>
              ) : (
                <View style={styles.emptyBox}>
                  <Ionicons name="calendar-outline" size={44} color={Colors.textSecondary} />
                  <Text style={styles.emptyText}>{t('noCalendarEvents')}</Text>
                </View>
              )
            ) : (
              <>
                <View style={styles.calBanner}>
                  <View style={styles.calBannerTop}>
                    <Text style={styles.calYearBadge}>
                      {t('academicYearLabel')} {'\u2066'}
                      {academicYear}
                      {'\u2069'}
                    </Text>
                    {nextEvent && (
                      <View style={styles.countdownPill}>
                        <Text style={styles.countdownText}>
                          {formatTimeLeftLabel(
                            nextEvent.event_date,
                            lang,
                            t('todayBadge'),
                            t('passedLabel'),
                          )}
                        </Text>
                      </View>
                    )}
                  </View>
                  {nextEvent && (
                    <Text style={[styles.calBannerNext, dirStyle]}>
                      {t('nextMilestone')}:{' '}
                      {isRTL ? nextEvent.title_ar || nextEvent.title : nextEvent.title}
                    </Text>
                  )}
                </View>

                <View style={styles.eventList}>
                  {events.map((ev) => {
                    const diff = daysBetweenLocal(ev.event_date);
                    const isPassed = diff < 0;
                    const isNext = nextEvent?.id === ev.id;
                    const accent = getEventAccent(ev.event_type);
                    const evTitle = isRTL ? ev.title_ar || ev.title : ev.title;
                    const evNotes = isRTL ? ev.notes_ar || ev.notes : ev.notes;

                    return (
                      <View
                        key={ev.id}
                        style={[
                          styles.eventCard,
                          { borderStartColor: accent.color },
                          isNext && styles.eventCardNext,
                          isPassed && styles.eventCardPassed,
                        ]}
                      >
                        <View style={[styles.eventIconBox, { backgroundColor: accent.bg }]}>
                          <Ionicons name={accent.icon} size={15} color={accent.color} />
                        </View>

                        <View style={{ flex: 1 }}>
                          <View style={styles.eventDateRow}>
                            <Text style={[styles.eventDate, { color: accent.color }]}>
                              {'\u2066'}
                              {formatDateDisplay(ev.event_date, ev.end_date)}
                              {'\u2069'}
                            </Text>
                            <View
                              style={[
                                styles.timeLeftPill,
                                isPassed
                                  ? styles.passedPill
                                  : isNext
                                    ? styles.nextTag
                                    : { backgroundColor: accent.bg },
                              ]}
                            >
                              <Text
                                style={[
                                  styles.timeLeftText,
                                  {
                                    color: isPassed
                                      ? Colors.textSecondary
                                      : isNext
                                        ? Colors.offline
                                        : accent.color,
                                  },
                                ]}
                              >
                                {formatTimeLeftLabel(
                                  ev.event_date,
                                  lang,
                                  t('todayBadge'),
                                  t('passedLabel'),
                                )}
                              </Text>
                            </View>
                          </View>

                          <Text style={[styles.eventTitle, dirStyle]}>{evTitle}</Text>
                          {!!evNotes && (
                            <Text style={[styles.eventNotes, dirStyle]}>{evNotes}</Text>
                          )}
                        </View>
                      </View>
                    );
                  })}
                </View>
              </>
            )}
          </>
        )}
      </ScrollView>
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
  title: {
    flex: 1,
    fontSize: 17,
    fontFamily: Fonts.extraBold,
    color: '#fff',
    includeFontPadding: false,
  },
  segmentWrap: {
    backgroundColor: Colors.bg,
    paddingHorizontal: Spacing.md,
    paddingTop: Spacing.sm + 2,
    paddingBottom: Spacing.xs,
  },
  segmentBar: {
    flexDirection: 'row',
    backgroundColor: '#EDE6DC',
    borderRadius: Radius.md,
    padding: 3,
    gap: 4,
  },
  segmentBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
    paddingVertical: 7,
    borderRadius: Radius.sm + 1,
  },
  segmentBtnActive: {
    backgroundColor: Colors.primary,
  },
  segmentText: {
    fontSize: 12,
    fontFamily: Fonts.bold,
    color: Colors.textSecondary,
    includeFontPadding: false,
  },
  segmentTextActive: {
    color: '#fff',
  },
  scroll: { flex: 1, backgroundColor: Colors.bg },
  content: { padding: Spacing.md, gap: Spacing.sm + 2, paddingBottom: Spacing.xl },
  metaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    flexWrap: 'wrap',
    gap: 8,
  },
  semChipsRow: { flexDirection: 'row', gap: 6 },
  semPill: {
    backgroundColor: Colors.card,
    borderWidth: 1,
    borderColor: Colors.border,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: Radius.full,
  },
  semPillActive: {
    backgroundColor: Colors.primaryLight,
    borderColor: Colors.brand,
  },
  semPillText: {
    fontSize: 11,
    fontFamily: Fonts.bold,
    color: Colors.textSecondary,
  },
  semPillTextActive: {
    color: Colors.brand,
  },
  legendRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  legendItem: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  legendDot: { width: 7, height: 7, borderRadius: 3.5 },
  legendText: { fontSize: 11, fontFamily: Fonts.semiBold, color: Colors.textSecondary },
  nextLecBanner: {
    backgroundColor: Colors.primary,
    borderRadius: Radius.md,
    paddingHorizontal: 12,
    paddingVertical: 8,
    gap: 2,
    borderBottomWidth: 2,
    borderBottomColor: Colors.gold,
  },
  liveLecBanner: {
    borderBottomColor: Colors.accent,
  },
  nextLecTop: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  nextLecLabelRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  nextLecLabel: {
    fontSize: 10.5,
    fontFamily: Fonts.bold,
    color: Colors.goldLight,
  },
  nextLecPill: {
    backgroundColor: 'rgba(255,255,255,0.14)',
    paddingHorizontal: 8,
    paddingVertical: 1.5,
    borderRadius: Radius.full,
  },
  liveLecPill: {
    backgroundColor: 'rgba(0,164,80,0.28)',
  },
  nextLecPillText: {
    fontSize: 9.5,
    fontFamily: Fonts.bold,
    color: '#fff',
  },
  nextLecTitle: {
    fontSize: 12,
    fontFamily: Fonts.bold,
    color: '#fff',
  },
  nextLecSubRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 4,
  },
  ltrWrap: {
    direction: 'ltr',
  },
  ltrText: {
    writingDirection: 'ltr',
  },
  nextLecSub: {
    fontSize: 10.5,
    fontFamily: Fonts.regular,
    color: '#D7CFC5',
  },
  emptyBox: { alignItems: 'center', paddingTop: 80, gap: 12 },
  emptyText: { color: Colors.textSecondary, fontSize: 14, fontFamily: Fonts.regular },
  dayGroup: { gap: 5 },
  dayHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 2,
  },
  dayTitle: {
    fontSize: 12.5,
    fontFamily: Fonts.extraBold,
    color: Colors.primary,
  },
  todayPill: {
    backgroundColor: Colors.goldBg,
    borderWidth: 1,
    borderColor: Colors.goldLight,
    paddingHorizontal: 6,
    paddingVertical: 1,
    borderRadius: Radius.full,
  },
  todayPillText: {
    fontSize: 9.5,
    fontFamily: Fonts.bold,
    color: Colors.offline,
  },
  dayCards: { gap: 5 },
  slotCard: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: Colors.card,
    borderRadius: Radius.md,
    borderWidth: 1,
    borderColor: Colors.border,
    borderStartWidth: 3.5,
    paddingVertical: 8,
    paddingHorizontal: 10,
    gap: 9,
  },
  slotCardNext: {
    borderColor: Colors.gold,
    backgroundColor: '#FFFDF8',
  },
  slotCardLive: {
    borderColor: Colors.accent,
    backgroundColor: '#F5FBF7',
  },
  cardPressed: { opacity: 0.85 },
  timeCol: {
    width: 82,
    direction: 'ltr',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 5,
    paddingHorizontal: 4,
    backgroundColor: '#F7F3EC',
    borderRadius: Radius.sm,
  },
  timeRange: {
    fontSize: 10.5,
    fontFamily: Fonts.extraBold,
    color: Colors.primary,
    writingDirection: 'ltr',
  },
  periodText: {
    fontSize: 9,
    fontFamily: Fonts.semiBold,
    color: Colors.textSecondary,
    marginTop: 1,
  },
  slotBody: { flex: 1, minWidth: 0, gap: 2 },
  slotTopRow: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 5 },
  typeBadge: {
    paddingHorizontal: 6,
    paddingVertical: 1,
    borderRadius: Radius.full,
  },
  typeBadgeText: {
    fontSize: 9.5,
    fontFamily: Fonts.bold,
  },
  slotCountdownBadge: {
    paddingHorizontal: 6,
    paddingVertical: 1,
    borderRadius: Radius.full,
  },
  slotNextBadge: {
    backgroundColor: Colors.goldBg,
  },
  slotLiveBadge: {
    backgroundColor: Colors.successBg,
  },
  slotCountdownText: {
    fontSize: 9.5,
    fontFamily: Fonts.bold,
  },
  roomText: {
    fontSize: 9.5,
    fontFamily: Fonts.semiBold,
    color: Colors.textSecondary,
  },
  slotTitle: {
    fontSize: 12,
    fontFamily: Fonts.bold,
    color: Colors.text,
  },
  instructorRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  instructorText: {
    flex: 1,
    fontSize: 10.5,
    fontFamily: Fonts.regular,
    color: Colors.textSecondary,
  },
  slotChevron: { marginStart: 2 },
  calBanner: {
    backgroundColor: Colors.primary,
    borderRadius: Radius.md,
    padding: 11,
    gap: 4,
    borderBottomWidth: 2,
    borderBottomColor: Colors.gold,
  },
  calBannerTop: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  calYearBadge: {
    fontSize: 11.5,
    fontFamily: Fonts.bold,
    color: Colors.goldLight,
  },
  countdownPill: {
    backgroundColor: 'rgba(255,255,255,0.14)',
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: Radius.full,
  },
  countdownText: {
    fontSize: 10,
    fontFamily: Fonts.bold,
    color: '#fff',
  },
  calBannerNext: {
    fontSize: 12,
    fontFamily: Fonts.semiBold,
    color: '#fff',
    lineHeight: 18,
  },
  eventList: { gap: 6 },
  eventCard: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    backgroundColor: Colors.card,
    borderRadius: Radius.md,
    borderWidth: 1,
    borderColor: Colors.border,
    borderStartWidth: 3.5,
    padding: 10,
    gap: 10,
  },
  eventCardNext: {
    borderColor: Colors.gold,
    backgroundColor: '#FFFDF8',
  },
  eventCardPassed: {
    opacity: 0.68,
  },
  eventIconBox: {
    width: 30,
    height: 30,
    borderRadius: 15,
    alignItems: 'center',
    justifyContent: 'center',
  },
  eventDateRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    flexWrap: 'wrap',
    gap: 6,
  },
  eventDate: {
    fontSize: 11.5,
    fontFamily: Fonts.extraBold,
    flexShrink: 1,
  },
  timeLeftPill: {
    paddingHorizontal: 7,
    paddingVertical: 1.5,
    borderRadius: Radius.full,
  },
  passedPill: {
    backgroundColor: '#EDE6DC',
  },
  nextTag: {
    backgroundColor: Colors.goldBg,
  },
  timeLeftText: {
    fontSize: 10,
    fontFamily: Fonts.bold,
  },
  eventTitle: {
    fontSize: 12,
    fontFamily: Fonts.bold,
    color: Colors.text,
    marginTop: 2,
  },
  eventNotes: {
    fontSize: 10.5,
    fontFamily: Fonts.regular,
    color: Colors.textSecondary,
    marginTop: 2,
    lineHeight: 16,
  },
});

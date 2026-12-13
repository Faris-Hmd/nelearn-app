import React, { useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Animated,
  Dimensions,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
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

function pad2(n: number | null | undefined): string {
  return String(Math.max(1, n ?? 1)).padStart(2, '0');
}

function cleanChapterTitle(title: string): string {
  const stripped = title
    .replace(
      /^(?:الفصل\s+(?:الأول|الثاني|الثالث|الرابع|الخامس|السادس|السابع|الثامن|التاسع|العاشر|\d+)|Chapter\s+\d+)\s*[:\-–]\s*/i,
      '',
    )
    .trim();
  return stripped || title;
}

interface CourseOutlineSidebarProps {
  visible: boolean;
  onClose: () => void;
  course: CourseItem | null;
  chapters: ChapterItem[];
  materials: MaterialItem[];
  activeMaterialId: number;
  busyMaterialId: number | null;
  isRTL: boolean;
  titleLabel: string;
  onSelectMaterial: (material: MaterialItem) => void;
}

export function CourseOutlineSidebar({
  visible,
  onClose,
  course,
  chapters,
  materials,
  activeMaterialId,
  busyMaterialId,
  isRTL,
  titleLabel,
  onSelectMaterial,
}: CourseOutlineSidebarProps) {
  const insets = useSafeAreaInsets();
  const drawerWidth = Math.min(320, Math.round(Dimensions.get('window').width * 0.84));
  const hiddenX = isRTL ? drawerWidth : -drawerWidth;
  const slideAnim = useRef(new Animated.Value(hiddenX)).current;
  const fadeAnim = useRef(new Animated.Value(0)).current;

  const [expandedIds, setExpandedIds] = useState<Record<number, boolean>>({});

  useEffect(() => {
    const activeMat = materials.find((m) => m.id === activeMaterialId);
    if (activeMat) {
      setExpandedIds((prev) => ({ ...prev, [activeMat.chapter_id]: true }));
    }
  }, [activeMaterialId, materials]);

  useEffect(() => {
    if (visible) {
      slideAnim.setValue(hiddenX);
      Animated.parallel([
        Animated.timing(slideAnim, {
          toValue: 0,
          duration: 220,
          useNativeDriver: true,
        }),
        Animated.timing(fadeAnim, {
          toValue: 1,
          duration: 220,
          useNativeDriver: true,
        }),
      ]).start();
    }
  }, [visible, hiddenX, slideAnim, fadeAnim]);

  function handleClose() {
    Animated.parallel([
      Animated.timing(slideAnim, {
        toValue: hiddenX,
        duration: 180,
        useNativeDriver: true,
      }),
      Animated.timing(fadeAnim, {
        toValue: 0,
        duration: 180,
        useNativeDriver: true,
      }),
    ]).start(() => onClose());
  }

  function toggleChapter(chId: number) {
    setExpandedIds((prev) => ({ ...prev, [chId]: !prev[chId] }));
  }

  const dirStyle = { textAlign: 'left', writingDirection: isRTL ? 'rtl' : 'ltr' } as const;
  const courseName = course ? (isRTL ? course.name_ar || course.name : course.name) : titleLabel;
  const completedCount = materials.filter((m) => m.completed).length;
  const pct = materials.length > 0 ? Math.round((completedCount / materials.length) * 100) : 0;

  return (
    <Modal
      visible={visible}
      transparent
      statusBarTranslucent
      animationType="none"
      onRequestClose={handleClose}
    >
      <View style={[styles.root, { direction: isRTL ? 'rtl' : 'ltr' }]}>
        <Animated.View style={[styles.backdrop, { opacity: fadeAnim }]}>
          <Pressable style={StyleSheet.absoluteFill} onPress={handleClose} />
        </Animated.View>

        <Animated.View
          style={[
            styles.drawer,
            {
              width: drawerWidth,
              paddingBottom: insets.bottom,
              transform: [{ translateX: slideAnim }],
              start: 0,
            },
          ]}
        >
          {/* Coursera-style course header */}
          <View style={[styles.drawerHeader, { paddingTop: Math.max(14, insets.top + 8) }]}>
            <View style={styles.headerTopRow}>
              <Text style={[styles.kicker, dirStyle]}>{titleLabel}</Text>
              <Pressable onPress={handleClose} style={styles.closeBtn} hitSlop={8}>
                <Ionicons name="close" size={20} color="#fff" />
              </Pressable>
            </View>
            <Text style={[styles.courseTitle, dirStyle]} numberOfLines={2}>
              {courseName}
            </Text>
            <View style={styles.progRow}>
              <View style={styles.progTrack}>
                <View style={[styles.progFill, { width: `${pct}%` }]} />
              </View>
              <Text style={styles.progText}>{pct}%</Text>
            </View>
          </View>

          {/* Expandable chapters & materials */}
          <ScrollView contentContainerStyle={styles.scrollBody}>
            {chapters.map((ch, chIdx) => {
              const chMats = materials.filter((m) => m.chapter_id === ch.id);
              const chDone = chMats.filter((m) => m.completed).length;
              const isExpanded = Boolean(expandedIds[ch.id]);
              const chNum = ch.chapter_number ?? chIdx + 1;

              return (
                <View key={ch.id} style={styles.chapterSection}>
                  <Pressable
                    style={[styles.chapterRow, isExpanded && styles.chapterRowExpanded]}
                    onPress={() => toggleChapter(ch.id)}
                  >
                    <View style={styles.chapterNumBadge}>
                      <Text style={styles.chapterNumText}>{pad2(chNum)}</Text>
                    </View>
                    <View style={{ flex: 1, minWidth: 0 }}>
                      <Text style={[styles.chapterTitle, dirStyle]} numberOfLines={2}>
                        {cleanChapterTitle(ch.title)}
                      </Text>
                      <Text style={[styles.chapterMeta, dirStyle]}>
                        {chDone}/{chMats.length}
                      </Text>
                    </View>
                    <Ionicons
                      name={isExpanded ? 'chevron-up' : 'chevron-down'}
                      size={18}
                      color={Colors.textSecondary}
                    />
                  </Pressable>

                  {isExpanded && (
                    <View style={styles.materialsList}>
                      {chMats.map((m, mIdx) => {
                        const isActive = m.id === activeMaterialId;
                        const isBusy = busyMaterialId === m.id;
                        return (
                          <Pressable
                            key={m.id}
                            style={[styles.matRow, isActive && styles.matRowActive]}
                            onPress={() => onSelectMaterial(m)}
                            disabled={busyMaterialId !== null}
                          >
                            <View
                              style={[
                                styles.matIcon,
                                m.completed && { backgroundColor: Colors.successBg },
                                isActive && !m.completed && { backgroundColor: Colors.brand },
                              ]}
                            >
                              {isBusy ? (
                                <ActivityIndicator size="small" color={Colors.brand} />
                              ) : (
                                <Ionicons
                                  name={m.completed ? 'checkmark' : iconForType(m.type)}
                                  size={15}
                                  color={
                                    m.completed
                                      ? Colors.success
                                      : isActive
                                        ? '#fff'
                                        : Colors.brand
                                  }
                                />
                              )}
                            </View>

                            <View style={{ flex: 1, minWidth: 0 }}>
                              <Text
                                style={[
                                  styles.matTitle,
                                  dirStyle,
                                  isActive && { color: Colors.brand, fontFamily: Fonts.extraBold },
                                ]}
                                numberOfLines={2}
                              >
                                {pad2(mIdx + 1)} - {m.title}
                              </Text>
                              <Text style={[styles.matType, dirStyle]}>
                                {m.type.toUpperCase()}
                                {m.local_uri ? ' · ✓' : ''}
                              </Text>
                            </View>
                          </Pressable>
                        );
                      })}
                    </View>
                  )}
                </View>
              );
            })}
          </ScrollView>
        </Animated.View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  backdrop: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    backgroundColor: 'rgba(0,0,0,0.48)',
  },
  drawer: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    backgroundColor: Colors.bg,
    shadowColor: '#000',
    shadowOpacity: 0.25,
    shadowRadius: 12,
    elevation: 12,
  },
  drawerHeader: {
    backgroundColor: Colors.primary,
    paddingHorizontal: Spacing.md,
    paddingVertical: 14,
    borderBottomWidth: 3,
    borderBottomColor: Colors.gold,
  },
  headerTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  kicker: {
    fontSize: 11,
    fontFamily: Fonts.bold,
    color: Colors.goldLight,
  },
  closeBtn: {
    width: 30,
    height: 30,
    borderRadius: 15,
    backgroundColor: 'rgba(255,255,255,0.14)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  courseTitle: {
    fontSize: 16,
    fontFamily: Fonts.extraBold,
    color: '#fff',
    marginTop: 4,
  },
  progRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginTop: 10,
  },
  progTrack: {
    flex: 1,
    height: 5,
    borderRadius: 3,
    backgroundColor: 'rgba(255,255,255,0.2)',
    overflow: 'hidden',
  },
  progFill: {
    height: 5,
    borderRadius: 3,
    backgroundColor: Colors.accent,
  },
  progText: {
    fontSize: 11,
    fontFamily: Fonts.bold,
    color: '#fff',
  },
  scrollBody: {
    padding: Spacing.sm,
    gap: 8,
    paddingBottom: 24,
  },
  chapterSection: {
    backgroundColor: Colors.card,
    borderRadius: Radius.md,
    borderWidth: 1,
    borderColor: Colors.border,
    overflow: 'hidden',
  },
  chapterRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 10,
    paddingVertical: 10,
  },
  chapterRowExpanded: {
    backgroundColor: Colors.goldBg,
    borderBottomWidth: 1,
    borderBottomColor: Colors.border,
  },
  chapterNumBadge: {
    width: 28,
    height: 28,
    borderRadius: 8,
    backgroundColor: Colors.primaryLight,
    alignItems: 'center',
    justifyContent: 'center',
  },
  chapterNumText: {
    fontSize: 11,
    fontFamily: Fonts.extraBold,
    color: Colors.brand,
  },
  chapterTitle: {
    fontSize: 13,
    fontFamily: Fonts.bold,
    color: Colors.text,
  },
  chapterMeta: {
    fontSize: 11,
    fontFamily: Fonts.semiBold,
    color: Colors.textSecondary,
    marginTop: 1,
  },
  materialsList: {
    backgroundColor: Colors.card,
  },
  matRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 10,
    paddingVertical: 9,
    borderTopWidth: 1,
    borderTopColor: Colors.border,
  },
  matRowActive: {
    backgroundColor: Colors.primaryLight,
  },
  matIcon: {
    width: 28,
    height: 28,
    borderRadius: 8,
    backgroundColor: Colors.bg,
    alignItems: 'center',
    justifyContent: 'center',
  },
  matTitle: {
    fontSize: 12,
    lineHeight: 16,
    fontFamily: Fonts.semiBold,
    color: Colors.text,
  },
  matType: {
    fontSize: 10,
    fontFamily: Fonts.regular,
    color: Colors.textSecondary,
    marginTop: 1,
  },
});

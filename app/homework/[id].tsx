import React, { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Linking,
  Pressable,
  RefreshControl,
  ScrollView,
  Share,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import * as DocumentPicker from 'expo-document-picker';
import * as FileSystem from 'expo-file-system/legacy';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useApp } from '@/context/AppContext';
import {
  getLocalGroupMembers,
  getLocalHomeworkById,
  getLocalHomeworks,
  type EnrichedHomeworkItem,
} from '@/lib/db';
import {
  expandAllowedExtensions,
  getExtension,
  getHomeworkPromptUrl,
  openSubmissionFile,
  uploadHomeworkSubmission,
} from '@/lib/homeworkApi';
import { formatBytes } from '@/lib/i18n';
import { syncHomeworkLocalReminders } from '@/lib/notifications';
import { supabase } from '@/lib/supabase';
import { Colors, Fonts, Radius, Spacing } from '@/lib/theme';
import type { HomeworkGroupMemberInfo } from '@/lib/types';

export default function HomeworkDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const hwId = Number(id);
  const router = useRouter();
  const { catalogVersion, syncing, isRTL, lang, t, syncNow, bumpCatalog } = useApp();

  const [hw, setHw] = useState<EnrichedHomeworkItem | null>(null);
  const [members, setMembers] = useState<HomeworkGroupMemberInfo[]>([]);
  const [teamName, setTeamName] = useState('');
  const [joinCode, setJoinCode] = useState('');
  const [busyGroup, setBusyGroup] = useState(false);
  const [uploading, setUploading] = useState(false);

  const dirStyle = { textAlign: 'left', writingDirection: isRTL ? 'rtl' : 'ltr' } as const;

  useEffect(() => {
    if (!hwId) return;
    getLocalHomeworkById(hwId)
      .then(async (item) => {
        setHw(item);
        if (item?.group) {
          const m = await getLocalGroupMembers(item.group.id);
          setMembers(m);
        } else {
          setMembers([]);
        }
      })
      .catch(() => {});
  }, [hwId, catalogVersion]);

  async function handleCreateTeam() {
    if (!hw) return;
    setBusyGroup(true);
    try {
      const { error } = await supabase.rpc('create_homework_group', {
        p_homework_id: hw.id,
        p_name: teamName.trim(),
      });
      if (error) throw error;
      setTeamName('');
      await syncNow(true);
    } catch (e: any) {
      Alert.alert(t('error'), e?.message || 'Failed to create team');
    } finally {
      setBusyGroup(false);
    }
  }

  async function handleJoinTeam() {
    if (!joinCode.trim()) return;
    setBusyGroup(true);
    try {
      const { error } = await supabase.rpc('join_homework_group', {
        p_join_code: joinCode.trim().toUpperCase(),
      });
      if (error) throw error;
      setJoinCode('');
      await syncNow(true);
    } catch (e: any) {
      Alert.alert(t('error'), e?.message || 'Failed to join team');
    } finally {
      setBusyGroup(false);
    }
  }

  async function handleLeaveTeam() {
    if (!hw?.group) return;
    setBusyGroup(true);
    try {
      const { error } = await supabase.rpc('leave_homework_group', {
        p_group_id: hw.group.id,
      });
      if (error) throw error;
      await syncNow(true);
    } catch (e: any) {
      Alert.alert(t('error'), e?.message || 'Failed to leave team');
    } finally {
      setBusyGroup(false);
    }
  }

  async function handlePickAndUpload() {
    if (!hw) return;
    const pastDue = Date.now() > new Date(hw.due_at).getTime();
    if (pastDue && !hw.allow_late) {
      Alert.alert(t('error'), t('hwDeadlinePassed'));
      return;
    }

    const res = await DocumentPicker.getDocumentAsync({
      copyToCacheDirectory: true,
      multiple: false,
    });
    if (res.canceled || !res.assets?.[0]) return;

    const asset = res.assets[0];
    const fileName = asset.name || 'submission';
    const ext = getExtension(fileName);
    const allowed = expandAllowedExtensions(hw.allowed_extensions);

    if (!ext || !allowed.includes(ext)) {
      Alert.alert(t('error'), `${t('hwInvalidType')} ${allowed.join(', ').toUpperCase()}`);
      return;
    }

    let sizeBytes = asset.size ?? 0;
    if (!sizeBytes && asset.uri) {
      const info = await FileSystem.getInfoAsync(asset.uri).catch(() => null);
      if (info?.exists && 'size' in info && info.size) {
        sizeBytes = info.size;
      }
    }
    const maxBytes = hw.max_size_mb * 1024 * 1024;
    if (sizeBytes > maxBytes) {
      Alert.alert(t('error'), `${t('hwTooLarge')} (${hw.max_size_mb} MB)`);
      return;
    }

    setUploading(true);
    try {
      await uploadHomeworkSubmission({
        homework: hw,
        fileUri: asset.uri,
        fileName,
        mimeType: asset.mimeType || 'application/octet-stream',
        sizeBytes,
        webFile: (asset as any).file,
      });

      const allHws = await getLocalHomeworks();
      await syncHomeworkLocalReminders(
        allHws.map((h) => ({ homework: h, submitted: Boolean(h.submission) })),
        lang,
      );
      bumpCatalog();
      Alert.alert(t('success'), t('hwUploadSuccess'));
    } catch (e: any) {
      const msg = e?.message === 'NO_INTERNET' ? t('hwNeedInternet') : e?.message || 'Upload failed';
      Alert.alert(t('error'), msg);
    } finally {
      setUploading(false);
    }
  }

  async function handleOpenSubmitted() {
    if (!hw?.submission) return;
    try {
      await openSubmissionFile(hw.submission);
    } catch (e: any) {
      Alert.alert(t('error'), e?.message || 'Failed to open file');
    }
  }

  if (!hw) {
    return (
      <SafeAreaView style={styles.safe} edges={['top']}>
        <View style={styles.header}>
          <Pressable onPress={() => router.back()} style={styles.backBtn}>
            <Ionicons name={isRTL ? 'arrow-forward' : 'arrow-back'} size={20} color="#fff" />
          </Pressable>
        </View>
        <View style={styles.center}>
          <ActivityIndicator size="large" color={Colors.brand} />
        </View>
      </SafeAreaView>
    );
  }

  const hwTitle = isRTL ? hw.title_ar || hw.title : hw.title;
  const courseTitle = isRTL ? hw.course_name_ar || hw.course_name : hw.course_name;
  const promptUrl = getHomeworkPromptUrl(hw.attachment_r2_key);
  const sub = hw.submission;
  const isGraded =
    sub?.status === 'graded' || hw.effective_score != null || hw.effective_checked != null;
  const pastDue = Date.now() > new Date(hw.due_at).getTime();
  const canSubmit =
    hw.status === 'published' &&
    !isGraded &&
    (!pastDue || hw.allow_late) &&
    (hw.submission_mode === 'individual' || Boolean(hw.group));

  const fileExpired = Boolean(
    sub?.file_expires_at && new Date(sub.file_expires_at).getTime() < Date.now(),
  );

  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
      <View style={styles.header}>
        <View style={styles.headerRow}>
          <Pressable onPress={() => router.back()} style={styles.backBtn} hitSlop={8}>
            <Ionicons name={isRTL ? 'arrow-forward' : 'arrow-back'} size={20} color="#fff" />
          </Pressable>
          <View style={{ flex: 1 }}>
            <Text style={[styles.headerTitle, dirStyle]} numberOfLines={2}>
              {hwTitle}
            </Text>
            <Text style={[styles.headerSub, dirStyle]} numberOfLines={1}>
              {courseTitle}
            </Text>
          </View>
        </View>
      </View>

      <ScrollView
        contentContainerStyle={styles.body}
        refreshControl={
          <RefreshControl refreshing={syncing} onRefresh={() => syncNow(true)} colors={[Colors.brand]} />
        }
      >
        {/* Instructions & Rules Card */}
        <View style={styles.card}>
          <Text style={[styles.sectionTitle, dirStyle]}>{t('hwInstructions')}</Text>
          {!!hw.description && <Text style={[styles.descText, dirStyle]}>{hw.description}</Text>}

          <View style={styles.rulesGrid}>
            <View style={styles.rulePill}>
              <Ionicons name="calendar-outline" size={14} color={pastDue ? Colors.danger : Colors.brand} />
              <Text style={[styles.ruleText, pastDue && { color: Colors.danger }]}>
                {t('hwDueLabel')}:{' '}
                {new Date(hw.due_at).toLocaleString(isRTL ? 'ar-EG' : 'en-US', {
                  dateStyle: 'medium',
                  timeStyle: 'short',
                })}
              </Text>
            </View>

            <View style={styles.rulePill}>
              <Ionicons name="document-attach-outline" size={14} color={Colors.gold} />
              <Text style={styles.ruleText}>
                {hw.allowed_extensions.join(', ').toUpperCase()} · ≤ {hw.max_size_mb} MB
              </Text>
            </View>
          </View>

          {!!promptUrl && (
            <Pressable style={styles.promptBtn} onPress={() => Linking.openURL(promptUrl)}>
              <Ionicons name="cloud-download-outline" size={18} color={Colors.brand} />
              <Text style={[styles.promptBtnText, dirStyle]} numberOfLines={1}>
                {hw.attachment_filename || t('hwPromptFile')}
                {hw.attachment_size_bytes ? ` (${formatBytes(hw.attachment_size_bytes)})` : ''}
              </Text>
            </Pressable>
          )}
        </View>

        {/* Grade & Feedback Card (when graded) */}
        {isGraded && (
          <View style={[styles.card, styles.gradedCard]}>
            <Text style={[styles.sectionTitle, dirStyle]}>{t('hwFeedbackTitle')}</Text>
            <View style={styles.gradeBadgeRow}>
              {hw.grading_mode === 'score' && hw.effective_score != null ? (
                <Text style={styles.scoreBig}>
                  {hw.effective_score} / {hw.max_score ?? ''}
                </Text>
              ) : (
                <Text style={styles.scoreBig}>
                  {hw.effective_checked ? t('hwCheckedBadge') : t('hwNeedsRevisionBadge')}
                </Text>
              )}
            </View>
            {!!hw.effective_feedback && (
              <Text style={[styles.descText, dirStyle]}>{hw.effective_feedback}</Text>
            )}
          </View>
        )}

        {/* Group Team Card (if group project) */}
        {hw.submission_mode === 'group' && (
          <View style={styles.card}>
            <View style={styles.rowBetween}>
              <Text style={[styles.sectionTitle, dirStyle]}>{t('hwTeamSection')}</Text>
              <Text style={styles.teamSizeTag}>
                {hw.min_group_size}–{hw.max_group_size}
              </Text>
            </View>

            {hw.group ? (
              <View style={{ gap: 10 }}>
                <View style={styles.teamBanner}>
                  <View style={{ flex: 1 }}>
                    <Text style={[styles.teamName, dirStyle]}>{hw.group.name}</Text>
                    <Text style={styles.codeLabel}>
                      {t('hwJoinCodePlaceholder').split(' ')[0]}: {hw.group.join_code}
                    </Text>
                  </View>
                  <Pressable
                    style={styles.shareCodeBtn}
                    onPress={() =>
                      Share.share({
                        message: `${hwTitle}\nJoin Code: ${hw.group!.join_code}`,
                      })
                    }
                  >
                    <Ionicons name="share-social-outline" size={16} color="#fff" />
                    <Text style={styles.shareCodeText}>{hw.group.join_code}</Text>
                  </Pressable>
                </View>

                <View style={{ gap: 6 }}>
                  {members.map((m) => (
                    <View key={m.student_id} style={styles.memberRow}>
                      <Ionicons name="person-circle-outline" size={18} color={Colors.brand} />
                      <Text style={[styles.memberName, dirStyle]}>{m.full_name}</Text>
                      {m.role === 'leader' && (
                        <View style={styles.leaderTag}>
                          <Text style={styles.leaderTagText}>{t('hwLeaderTag')}</Text>
                        </View>
                      )}
                    </View>
                  ))}
                </View>

                {!sub && !hw.group.is_locked ? (
                  <Pressable
                    onPress={handleLeaveTeam}
                    disabled={busyGroup}
                    style={styles.leaveBtn}
                  >
                    <Text style={styles.leaveBtnText}>{t('hwLeaveTeam')}</Text>
                  </Pressable>
                ) : (
                  <Text style={[styles.hintText, dirStyle]}>{t('hwTeamLocked')}</Text>
                )}
              </View>
            ) : hw.group_formation === 'doctor_assigned' ? (
              <Text style={[styles.hintText, dirStyle]}>{t('hwTeamDoctorAssigned')}</Text>
            ) : (
              <View style={{ gap: 12 }}>
                <View style={{ gap: 6 }}>
                  <TextInput
                    value={teamName}
                    onChangeText={setTeamName}
                    placeholder={t('hwTeamNamePlaceholder')}
                    placeholderTextColor="#9A938A"
                    style={[styles.input, { textAlign: isRTL ? 'right' : 'left' }]}
                  />
                  <Pressable
                    onPress={handleCreateTeam}
                    disabled={busyGroup}
                    style={styles.primaryBtn}
                  >
                    <Text style={styles.primaryBtnText}>{t('hwCreateTeam')}</Text>
                  </Pressable>
                </View>

                <View style={styles.divider} />

                <View style={{ flexDirection: 'row', gap: 8 }}>
                  <TextInput
                    value={joinCode}
                    onChangeText={setJoinCode}
                    placeholder={t('hwJoinCodePlaceholder')}
                    placeholderTextColor="#9A938A"
                    autoCapitalize="characters"
                    maxLength={8}
                    style={[styles.input, { flex: 1, textAlign: 'center' }]}
                  />
                  <Pressable
                    onPress={handleJoinTeam}
                    disabled={busyGroup || !joinCode.trim()}
                    style={styles.secondaryBtn}
                  >
                    <Text style={styles.secondaryBtnText}>{t('hwJoinTeam')}</Text>
                  </Pressable>
                </View>
              </View>
            )}
          </View>
        )}

        {/* Upload / Submission Receipt Card */}
        <View style={styles.card}>
          <Text style={[styles.sectionTitle, dirStyle]}>{t('hwUploadTitle')}</Text>

          {sub && (
            <View style={styles.receiptBox}>
              <View style={styles.rowBetween}>
                <Text style={[styles.receiptFile, dirStyle]} numberOfLines={1}>
                  {sub.original_filename}
                </Text>
                {sub.is_late && (
                  <View style={styles.latePill}>
                    <Text style={styles.latePillText}>{t('hwLateBadge')}</Text>
                  </View>
                )}
              </View>
              <Text style={[styles.receiptMeta, dirStyle]}>
                {t('hwSubmittedAt')}:{' '}
                {new Date(sub.submitted_at).toLocaleString(isRTL ? 'ar-EG' : 'en-US', {
                  dateStyle: 'medium',
                  timeStyle: 'short',
                })}{' '}
                · {formatBytes(sub.size_bytes)}
              </Text>

              {fileExpired ? (
                <Text style={[styles.hintText, dirStyle]}>{t('hwFileArchived')}</Text>
              ) : (
                <Pressable onPress={handleOpenSubmitted} style={styles.promptBtn}>
                  <Ionicons name="eye-outline" size={17} color={Colors.brand} />
                  <Text style={styles.promptBtnText}>{t('hwDownloadSubmitted')}</Text>
                </Pressable>
              )}
            </View>
          )}

          {hw.submission_mode === 'group' && !hw.group ? (
            <Text style={[styles.hintText, dirStyle]}>{t('hwJoinTeamFirst')}</Text>
          ) : canSubmit ? (
            <Pressable
              onPress={handlePickAndUpload}
              disabled={uploading}
              style={[styles.primaryBtn, uploading && { opacity: 0.7 }]}
            >
              {uploading ? (
                <ActivityIndicator size="small" color="#fff" />
              ) : (
                <Ionicons name="cloud-upload-outline" size={19} color="#fff" />
              )}
              <Text style={styles.primaryBtnText}>
                {uploading
                  ? t('hwUploading')
                  : sub
                    ? t('hwReplaceUpload')
                    : t('hwPickAndUpload')}
              </Text>
            </Pressable>
          ) : (
            pastDue &&
            !hw.allow_late &&
            !sub && <Text style={[styles.dangerHint, dirStyle]}>{t('hwDeadlinePassed')}</Text>
          )}
        </View>
      </ScrollView>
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
  headerRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  backBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: 'rgba(255,255,255,0.14)',
    justifyContent: 'center',
    alignItems: 'center',
  },
  headerTitle: { fontSize: 16, fontFamily: Fonts.extraBold, color: '#fff' },
  headerSub: { fontSize: 12, fontFamily: Fonts.regular, color: 'rgba(255,255,255,0.78)' },
  center: { flex: 1, justifyContent: 'center', alignItems: 'center', backgroundColor: Colors.bg },
  body: { padding: Spacing.md, gap: 12, backgroundColor: Colors.bg, flexGrow: 1, paddingBottom: 32 },
  card: {
    backgroundColor: Colors.card,
    borderRadius: Radius.md,
    padding: Spacing.md,
    borderWidth: 1,
    borderColor: Colors.border,
    gap: 10,
  },
  gradedCard: { borderColor: Colors.accent, backgroundColor: '#F7FCF9' },
  sectionTitle: { fontSize: 15, fontFamily: Fonts.extraBold, color: Colors.text },
  descText: { fontSize: 13.5, fontFamily: Fonts.regular, color: Colors.textSecondary, lineHeight: 22 },
  rulesGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  rulePill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: Colors.bg,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: Radius.full,
    borderWidth: 1,
    borderColor: Colors.border,
  },
  ruleText: { fontSize: 11.5, fontFamily: Fonts.bold, color: Colors.textSecondary },
  promptBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: Colors.primaryLight,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: Radius.sm,
  },
  promptBtnText: { flex: 1, fontSize: 13, fontFamily: Fonts.bold, color: Colors.brand },
  gradeBadgeRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  scoreBig: { fontSize: 22, fontFamily: Fonts.extraBold, color: Colors.accent },
  rowBetween: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  teamSizeTag: {
    fontSize: 12,
    fontFamily: Fonts.extraBold,
    color: Colors.brand,
    backgroundColor: Colors.primaryLight,
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: Radius.full,
  },
  teamBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: Colors.goldBg,
    padding: 10,
    borderRadius: Radius.sm,
  },
  teamName: { fontSize: 14, fontFamily: Fonts.extraBold, color: Colors.primaryDark },
  codeLabel: { fontSize: 12, fontFamily: Fonts.bold, color: Colors.textSecondary },
  shareCodeBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: Colors.primary,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: Radius.full,
  },
  shareCodeText: { color: '#fff', fontFamily: Fonts.extraBold, fontSize: 12 },
  memberRow: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 3 },
  memberName: { flex: 1, fontSize: 13, fontFamily: Fonts.semiBold, color: Colors.text },
  leaderTag: { backgroundColor: Colors.primaryLight, paddingHorizontal: 8, paddingVertical: 2, borderRadius: Radius.full },
  leaderTagText: { fontSize: 10.5, fontFamily: Fonts.bold, color: Colors.brand },
  leaveBtn: { alignSelf: 'flex-start', paddingVertical: 6, paddingHorizontal: 10 },
  leaveBtnText: { color: Colors.danger, fontSize: 12, fontFamily: Fonts.bold },
  input: {
    borderWidth: 1,
    borderColor: Colors.border,
    borderRadius: Radius.sm,
    paddingHorizontal: 12,
    paddingVertical: 9,
    fontSize: 13.5,
    fontFamily: Fonts.semiBold,
    backgroundColor: Colors.bg,
    color: Colors.text,
  },
  divider: { height: 1, backgroundColor: Colors.border },
  primaryBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: Colors.brand,
    paddingVertical: 12,
    paddingHorizontal: 16,
    borderRadius: Radius.sm,
  },
  primaryBtnText: { color: '#fff', fontFamily: Fonts.extraBold, fontSize: 13.5 },
  secondaryBtn: {
    backgroundColor: Colors.primary,
    paddingHorizontal: 14,
    justifyContent: 'center',
    borderRadius: Radius.sm,
  },
  secondaryBtnText: { color: '#fff', fontFamily: Fonts.bold, fontSize: 13 },
  receiptBox: {
    backgroundColor: Colors.bg,
    borderRadius: Radius.sm,
    padding: 12,
    borderWidth: 1,
    borderColor: Colors.border,
    gap: 6,
  },
  receiptFile: { flex: 1, fontSize: 13.5, fontFamily: Fonts.bold, color: Colors.text },
  receiptMeta: { fontSize: 11.5, fontFamily: Fonts.regular, color: Colors.textSecondary },
  latePill: { backgroundColor: Colors.dangerBg, paddingHorizontal: 8, paddingVertical: 2, borderRadius: Radius.full },
  latePillText: { fontSize: 10.5, fontFamily: Fonts.bold, color: Colors.danger },
  hintText: { fontSize: 12.5, fontFamily: Fonts.semiBold, color: Colors.textSecondary },
  dangerHint: { fontSize: 12.5, fontFamily: Fonts.bold, color: Colors.danger },
});

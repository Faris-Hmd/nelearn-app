import React, { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  KeyboardAvoidingView,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import * as Linking from 'expo-linking';
import * as WebBrowser from 'expo-web-browser';
import { SafeAreaView } from 'react-native-safe-area-context';
import { NelearnLogo } from '@/components/NelearnLogo';
import { useApp } from '@/context/AppContext';
import { getLocalCourses } from '@/lib/db';
import { deleteAllDownloads, deleteCourseDownloads } from '@/lib/downloader';
import { formatBytes } from '@/lib/i18n';
import { supabase } from '@/lib/supabase';
import { Colors, Fonts, Radius, Spacing } from '@/lib/theme';
import type { CourseItem } from '@/lib/types';

WebBrowser.maybeCompleteAuthSession();

export default function ProfileScreen() {
  const {
    profile,
    catalogVersion,
    isRTL,
    wifiOnly,
    t,
    toggleLang,
    setWifiOnly,
    syncNow,
    bumpCatalog,
    signOut,
  } = useApp();

  const [courses, setCourses] = useState<CourseItem[]>([]);
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [savingPw, setSavingPw] = useState(false);
  const [linkingGoogle, setLinkingGoogle] = useState(false);

  const dirStyle = { textAlign: 'left', writingDirection: isRTL ? 'rtl' : 'ltr' } as const;
  const inputAlign = { textAlign: isRTL ? 'right' : 'left', writingDirection: isRTL ? 'rtl' : 'ltr' } as const;

  useEffect(() => {
    getLocalCourses().then(setCourses).catch(() => {});
  }, [catalogVersion]);

  const totalBytes = courses.reduce((sum, c) => sum + (c.downloaded_bytes ?? 0), 0);

  async function handleChangePassword() {
    if (newPassword.length < 6) {
      Alert.alert(t('error'), t('passwordTooShort'));
      return;
    }
    if (newPassword !== confirmPassword) {
      Alert.alert(t('error'), t('passwordMismatch'));
      return;
    }
    setSavingPw(true);
    try {
      const { error } = await supabase.auth.updateUser({ password: newPassword });
      if (error) {
        Alert.alert(t('error'), error.message);
      } else {
        setNewPassword('');
        setConfirmPassword('');
        Alert.alert(t('success'), t('passwordUpdated'));
      }
    } finally {
      setSavingPw(false);
    }
  }

  async function handleLinkGoogle() {
    setLinkingGoogle(true);
    try {
      const redirectTo = Linking.createURL('auth/callback');
      const { data, error } = await supabase.auth.linkIdentity({
        provider: 'google',
        options: { redirectTo, skipBrowserRedirect: true },
      });
      if (error || !data?.url) {
        Alert.alert(t('error'), error?.message ?? 'Google linking unavailable');
        return;
      }
      const res = await WebBrowser.openAuthSessionAsync(data.url, redirectTo);
      if (res.type === 'success') {
        await supabase.functions.invoke('create-students', {
          body: { action: 'sync_google_email' },
        });
        await syncNow();
      }
    } catch (err) {
      Alert.alert(t('error'), err instanceof Error ? err.message : 'Failed to link Google');
    } finally {
      setLinkingGoogle(false);
    }
  }

  function confirmClearAll() {
    Alert.alert(t('clearAllDownloads'), t('clearAllConfirm'), [
      { text: t('cancel'), style: 'cancel' },
      {
        text: t('delete'),
        style: 'destructive',
        onPress: async () => {
          await deleteAllDownloads();
          bumpCatalog();
        },
      },
    ]);
  }

  function confirmSignOut() {
    Alert.alert(t('signOut'), t('signOutConfirm'), [
      { text: t('cancel'), style: 'cancel' },
      { text: t('signOut'), style: 'destructive', onPress: signOut },
    ]);
  }

  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
      <View style={styles.header}>
        <View style={styles.headerRow}>
          <Text style={[styles.title, dirStyle]}>{t('profileTitle')}</Text>
          <NelearnLogo size="sm" />
        </View>
      </View>

      <KeyboardAvoidingView style={{ flex: 1 }} behavior="padding">
        <ScrollView contentContainerStyle={styles.body} keyboardShouldPersistTaps="handled">
        {/* Student info card */}
        {profile && (
          <View style={styles.card}>
            <Text style={[styles.sectionTitle, dirStyle]}>{t('studentInfo')}</Text>
            <Text style={[styles.name, dirStyle]}>{profile.full_name}</Text>
            <Text style={[styles.meta, dirStyle]}>
              {t('studentIdLabel')}: {`\u2066${profile.student_id}\u2069`}
            </Text>
            <Text style={[styles.meta, dirStyle]}>
              {t('department')}: {isRTL ? profile.department_name_ar || profile.department_name_en : profile.department_name_en}
              {profile.semester > 0 ? ` · ${t('semester')} ${profile.semester}` : ''}
            </Text>

            {!profile.is_admin && (
              <View style={{ marginTop: 12 }}>
                {profile.google_email ? (
                  <View style={styles.googleLinkedBadge}>
                    <Ionicons name="checkmark-circle" size={18} color={Colors.success} />
                    <Text style={[styles.googleLinkedText, dirStyle]}>
                      {t('googleLinked')}: {profile.google_email}
                    </Text>
                  </View>
                ) : (
                  <>
                    <Pressable
                      style={styles.outlineBtn}
                      onPress={handleLinkGoogle}
                      disabled={linkingGoogle}
                    >
                      {linkingGoogle ? (
                        <ActivityIndicator size="small" color={Colors.primary} />
                      ) : (
                        <Ionicons name="logo-google" size={18} color={Colors.primary} />
                      )}
                      <Text style={styles.outlineBtnText}>{t('linkGoogle')}</Text>
                    </Pressable>
                    <Text style={[styles.hint, dirStyle]}>{t('linkGoogleHint')}</Text>
                  </>
                )}
              </View>
            )}
          </View>
        )}

        {/* Settings */}
        <View style={styles.card}>
          <Text style={[styles.sectionTitle, dirStyle]}>{t('settings')}</Text>

          <Pressable style={styles.settingRow} onPress={toggleLang}>
            <Text style={styles.settingLabel}>{t('language')}</Text>
            <View style={styles.langChip}>
              <Text style={styles.langChipText}>{t('switchLangLabel')}</Text>
            </View>
          </Pressable>

          <View style={[styles.settingRow, { borderBottomWidth: 0 }]}>
            <Text style={styles.settingLabel}>{t('wifiOnly')}</Text>
            <Switch
              value={wifiOnly}
              onValueChange={setWifiOnly}
              trackColor={{ false: Colors.border, true: Colors.accent }}
              thumbColor="#fff"
            />
          </View>
        </View>

        {/* Change Password */}
        <View style={styles.card}>
          <Text style={[styles.sectionTitle, dirStyle]}>{t('changePassword')}</Text>
          <TextInput
            style={[styles.input, inputAlign]}
            placeholder={t('newPassword')}
            placeholderTextColor="#9AA9B6"
            secureTextEntry
            value={newPassword}
            onChangeText={setNewPassword}
          />
          <TextInput
            style={[styles.input, inputAlign]}
            placeholder={t('confirmPassword')}
            placeholderTextColor="#9AA9B6"
            secureTextEntry
            value={confirmPassword}
            onChangeText={setConfirmPassword}
          />
          <Pressable
            style={[styles.primaryBtn, savingPw && { opacity: 0.7 }]}
            onPress={handleChangePassword}
            disabled={savingPw}
          >
            {savingPw ? (
              <ActivityIndicator color="#fff" />
            ) : (
              <Text style={styles.primaryBtnText}>{t('savePassword')}</Text>
            )}
          </Pressable>
        </View>

        {/* Offline Storage Manager */}
        <View style={styles.card}>
          <View style={styles.storageHeader}>
            <Text style={styles.sectionTitle}>{t('storageTitle')}</Text>
            <Text style={styles.totalSize}>{formatBytes(totalBytes)}</Text>
          </View>

          {courses
            .filter((c) => c.downloaded_bytes > 0)
            .map((c) => (
              <View key={c.id} style={styles.storageRow}>
                <View style={{ flex: 1 }}>
                  <Text style={[styles.storageName, dirStyle]}>
                    {isRTL ? c.name_ar || c.name : c.name}
                  </Text>
                  <Text style={[styles.meta, dirStyle]}>
                    {formatBytes(c.downloaded_bytes)}
                  </Text>
                </View>
                <Pressable
                  onPress={async () => {
                    await deleteCourseDownloads(c.id);
                    bumpCatalog();
                  }}
                  hitSlop={8}
                >
                  <Ionicons name="trash-outline" size={20} color={Colors.danger} />
                </Pressable>
              </View>
            ))}

          {totalBytes > 0 && (
            <Pressable style={styles.dangerOutlineBtn} onPress={confirmClearAll}>
              <Text style={styles.dangerOutlineText}>{t('clearAllDownloads')}</Text>
            </Pressable>
          )}
        </View>

        {/* Sign out */}
        <Pressable style={styles.signOutBtn} onPress={confirmSignOut}>
          <Ionicons name="log-out-outline" size={18} color={Colors.danger} />
          <Text style={styles.signOutText}>{t('signOut')}</Text>
        </Pressable>
        </ScrollView>
      </KeyboardAvoidingView>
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
  body: { padding: Spacing.md, gap: Spacing.md, backgroundColor: Colors.bg, flexGrow: 1, paddingBottom: 40 },
  card: {
    backgroundColor: Colors.card,
    borderRadius: Radius.lg,
    padding: Spacing.md,
    borderWidth: 1,
    borderColor: Colors.border,
  },
  sectionTitle: { fontSize: 15, fontFamily: Fonts.extraBold, color: Colors.brand, marginBottom: 10 },
  name: { fontSize: 18, fontFamily: Fonts.bold, color: Colors.text },
  meta: { fontSize: 13, fontFamily: Fonts.regular, color: Colors.textSecondary, marginTop: 3 },
  hint: { fontSize: 12, fontFamily: Fonts.regular, color: Colors.textSecondary, marginTop: 6 },
  googleLinkedBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    padding: 10,
    borderRadius: Radius.md,
    backgroundColor: Colors.successBg,
  },
  googleLinkedText: { color: Colors.success, fontSize: 13, fontFamily: Fonts.semiBold, flex: 1 },
  outlineBtn: {
    flexDirection: 'row',
    height: 44,
    borderRadius: Radius.md,
    borderWidth: 1,
    borderColor: Colors.primary,
    justifyContent: 'center',
    alignItems: 'center',
    gap: 8,
  },
  outlineBtnText: { color: Colors.primary, fontFamily: Fonts.bold, fontSize: 14 },
  settingRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: 10,
    borderBottomWidth: 1,
    borderBottomColor: Colors.border,
  },
  settingLabel: { fontSize: 14, color: Colors.text, fontFamily: Fonts.semiBold },
  langChip: {
    backgroundColor: Colors.primaryLight,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: Radius.full,
  },
  langChipText: { color: Colors.brand, fontFamily: Fonts.bold, fontSize: 13 },
  input: {
    borderWidth: 1,
    borderColor: Colors.border,
    borderRadius: Radius.md,
    paddingHorizontal: 12,
    height: 44,
    marginBottom: 10,
    fontFamily: Fonts.regular,
    color: Colors.text,
    backgroundColor: '#FAFDFE',
  },
  primaryBtn: {
    backgroundColor: Colors.brand,
    height: 44,
    borderRadius: Radius.md,
    justifyContent: 'center',
    alignItems: 'center',
  },
  primaryBtnText: { color: '#fff', fontFamily: Fonts.bold, fontSize: 14 },
  storageHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 4 },
  totalSize: { fontSize: 14, fontFamily: Fonts.extraBold, color: Colors.text },
  storageRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingVertical: 8,
    borderTopWidth: 1,
    borderTopColor: Colors.border,
  },
  storageName: { fontSize: 14, fontFamily: Fonts.semiBold, color: Colors.text },
  dangerOutlineBtn: {
    marginTop: 12,
    height: 40,
    borderRadius: Radius.md,
    borderWidth: 1,
    borderColor: Colors.danger,
    justifyContent: 'center',
    alignItems: 'center',
  },
  dangerOutlineText: { color: Colors.danger, fontFamily: Fonts.bold, fontSize: 13 },
  signOutBtn: {
    flexDirection: 'row',
    height: 48,
    borderRadius: Radius.md,
    backgroundColor: Colors.dangerBg,
    justifyContent: 'center',
    alignItems: 'center',
    gap: 8,
  },
  signOutText: { color: Colors.danger, fontFamily: Fonts.bold, fontSize: 15 },
});

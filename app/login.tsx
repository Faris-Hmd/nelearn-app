import React, { useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  KeyboardAvoidingView,
  Pressable,
  ScrollView,
  StyleSheet,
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
import { studentIdToAuthEmail, supabase } from '@/lib/supabase';
import { Colors, Fonts, Radius, Spacing } from '@/lib/theme';

WebBrowser.maybeCompleteAuthSession();

export default function LoginScreen() {
  const { t, isRTL, toggleLang } = useApp();
  const [studentId, setStudentId] = useState('');
  const [numericKb, setNumericKb] = useState(true);
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [googleLoading, setGoogleLoading] = useState(false);

  // Inside a `direction: rtl` root, RN `<Text>` mirrors `textAlign: 'left'` to logical START,
  // whereas Android `<TextInput>` uses physical `textAlign: 'right'` for RTL.
  const dirStyle = { textAlign: 'left', writingDirection: isRTL ? 'rtl' : 'ltr' } as const;
  const inputAlign = { textAlign: isRTL ? 'right' : 'left', writingDirection: isRTL ? 'rtl' : 'ltr' } as const;

  async function handleSignIn() {
    if (!studentId.trim() || !password) {
      Alert.alert(t('error'), t('missingFields'));
      return;
    }
    setLoading(true);
    try {
      const raw = studentId.trim();
      const email = studentIdToAuthEmail(raw);
      let { error } = await supabase.auth.signInWithPassword({ email, password });

      // If no '@' was typed, also try the staff/admin domain (@nelearn.edu) automatically
      if (error && !raw.includes('@')) {
        const slug = raw.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
        const fallback = await supabase.auth.signInWithPassword({
          email: `${slug}@nelearn.edu`,
          password,
        });
        error = fallback.error;
      }

      if (error) {
        Alert.alert(t('error'), t('invalidCredentials'));
      }
    } finally {
      setLoading(false);
    }
  }

  async function handleGoogleSignIn() {
    setGoogleLoading(true);
    try {
      const redirectTo = Linking.createURL('auth/callback');
      const { data, error } = await supabase.auth.signInWithOAuth({
        provider: 'google',
        options: { redirectTo, skipBrowserRedirect: true },
      });
      if (error || !data?.url) {
        Alert.alert(t('error'), error?.message ?? 'Google sign-in unavailable');
        return;
      }
      const res = await WebBrowser.openAuthSessionAsync(data.url, redirectTo);
      if (res.type === 'success' && res.url) {
        const parsed = new URL(res.url.replace('#', '?'));
        const accessToken = parsed.searchParams.get('access_token');
        const refreshToken = parsed.searchParams.get('refresh_token');
        const code = parsed.searchParams.get('code');
        if (code) {
          await supabase.auth.exchangeCodeForSession(code);
        } else if (accessToken && refreshToken) {
          await supabase.auth.setSession({
            access_token: accessToken,
            refresh_token: refreshToken,
          });
        }
      }
    } catch (err) {
      Alert.alert(t('error'), err instanceof Error ? err.message : 'Google sign-in failed');
    } finally {
      setGoogleLoading(false);
    }
  }

  return (
    <SafeAreaView style={styles.safe}>
      <KeyboardAvoidingView style={{ flex: 1 }} behavior="padding">
        <ScrollView contentContainerStyle={styles.scroll} keyboardShouldPersistTaps="handled">
          {/* Top language switcher */}
          <View style={styles.topBar}>
            <Pressable style={styles.langPill} onPress={toggleLang}>
              <Ionicons name="globe-outline" size={16} color="#fff" />
              <Text style={styles.langText}>{t('switchLangLabel')}</Text>
            </Pressable>
          </View>

          {/* Brand Header (Original Al-Neelain Shield Crest + NELEARN) */}
          <View style={styles.brandBox}>
            <NelearnLogo size="lg" subtitle={t('appSubtitle')} />
          </View>

          {/* Form Card */}
          <View style={styles.card}>
            <Text style={[styles.cardTitle, dirStyle]}>{t('loginTitle')}</Text>

            <Text style={[styles.label, dirStyle]}>{t('studentIdLabel')}</Text>
            <View style={styles.inputWrap}>
              <Ionicons name="card-outline" size={20} color={Colors.textSecondary} />
              <TextInput
                style={[styles.input, inputAlign]}
                placeholder={t('studentIdPlaceholder')}
                placeholderTextColor="#9AA9B6"
                keyboardType={numericKb ? 'phone-pad' : 'email-address'}
                autoCapitalize="none"
                autoCorrect={false}
                value={studentId}
                onChangeText={setStudentId}
              />
              <Pressable onPress={() => setNumericKb((n) => !n)} hitSlop={8} style={styles.kbToggle}>
                <Text style={styles.kbToggleText}>{numericKb ? 'ABC' : '123'}</Text>
              </Pressable>
            </View>
            {studentId.trim().length > 0 && !studentId.includes('@') && (
              <Text style={[styles.autoEmailPreview, dirStyle]}>
                {studentIdToAuthEmail(studentId)}
              </Text>
            )}

            <Text style={[styles.label, dirStyle]}>{t('passwordLabel')}</Text>
            <View style={styles.inputWrap}>
              <Ionicons name="lock-closed-outline" size={20} color={Colors.textSecondary} />
              <TextInput
                style={[styles.input, inputAlign]}
                placeholder={t('passwordPlaceholder')}
                placeholderTextColor="#9AA9B6"
                secureTextEntry={!showPassword}
                value={password}
                onChangeText={setPassword}
                onSubmitEditing={handleSignIn}
              />
              <Pressable onPress={() => setShowPassword((s) => !s)} hitSlop={8}>
                <Ionicons
                  name={showPassword ? 'eye-off-outline' : 'eye-outline'}
                  size={20}
                  color={Colors.textSecondary}
                />
              </Pressable>
            </View>

            <Pressable
              style={[styles.primaryBtn, loading && { opacity: 0.7 }]}
              onPress={handleSignIn}
              disabled={loading}
            >
              {loading ? (
                <ActivityIndicator color="#fff" />
              ) : (
                <Text style={styles.primaryBtnText}>{t('signIn')}</Text>
              )}
            </Pressable>

            <View style={styles.dividerRow}>
              <View style={styles.dividerLine} />
              <Text style={styles.dividerText}>{isRTL ? 'أو' : 'OR'}</Text>
              <View style={styles.dividerLine} />
            </View>

            <Pressable
              style={[styles.googleBtn, googleLoading && { opacity: 0.7 }]}
              onPress={handleGoogleSignIn}
              disabled={googleLoading}
            >
              {googleLoading ? (
                <ActivityIndicator color={Colors.primary} />
              ) : (
                <>
                  <Ionicons name="logo-google" size={18} color={Colors.primary} />
                  <Text style={styles.googleBtnText}>{t('signInWithGoogle')}</Text>
                </>
              )}
            </Pressable>

            <Text style={[styles.hint, dirStyle]}>{t('loginHint')}</Text>
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: Colors.primary },
  scroll: { flexGrow: 1, padding: Spacing.lg, justifyContent: 'center' },
  topBar: { position: 'absolute', top: Spacing.md, left: Spacing.lg, right: Spacing.lg, flexDirection: 'row', justifyContent: 'flex-end' },
  langPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: Radius.full,
    backgroundColor: 'rgba(255,255,255,0.18)',
  },
  langText: { color: '#fff', fontSize: 13, fontFamily: Fonts.semiBold },
  brandBox: { alignItems: 'center', marginBottom: Spacing.xl, marginTop: Spacing.xl },
  card: {
    backgroundColor: Colors.card,
    borderRadius: Radius.lg,
    padding: Spacing.lg,
    shadowColor: '#000',
    shadowOpacity: 0.12,
    shadowRadius: 14,
    elevation: 4,
  },
  cardTitle: { fontSize: 21, fontFamily: Fonts.bold, color: Colors.text, marginBottom: Spacing.md },
  label: { fontSize: 13, fontFamily: Fonts.semiBold, color: Colors.textSecondary, marginBottom: 6, marginTop: Spacing.sm },
  inputWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    borderWidth: 1,
    borderColor: Colors.border,
    borderRadius: Radius.md,
    paddingHorizontal: 12,
    height: 48,
    backgroundColor: '#FAFDFE',
  },
  input: { flex: 1, fontSize: 15, fontFamily: Fonts.regular, color: Colors.text },
  kbToggle: {
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 6,
    backgroundColor: Colors.primaryLight,
  },
  kbToggleText: { fontSize: 11, fontFamily: Fonts.bold, color: Colors.brand },
  autoEmailPreview: { fontSize: 11, fontFamily: Fonts.regular, color: Colors.textSecondary, marginTop: 4 },
  primaryBtn: {
    backgroundColor: Colors.brand,
    height: 50,
    borderRadius: Radius.md,
    justifyContent: 'center',
    alignItems: 'center',
    marginTop: Spacing.lg,
  },
  primaryBtnText: { color: '#fff', fontSize: 16, fontFamily: Fonts.bold },
  dividerRow: { flexDirection: 'row', alignItems: 'center', marginVertical: Spacing.md, gap: 10 },
  dividerLine: { flex: 1, height: 1, backgroundColor: Colors.border },
  dividerText: { fontSize: 12, fontFamily: Fonts.semiBold, color: Colors.textSecondary },
  googleBtn: {
    flexDirection: 'row',
    height: 48,
    borderRadius: Radius.md,
    borderWidth: 1,
    borderColor: Colors.border,
    justifyContent: 'center',
    alignItems: 'center',
    gap: 10,
    backgroundColor: '#fff',
  },
  googleBtnText: { color: Colors.primary, fontSize: 15, fontFamily: Fonts.semiBold },
  hint: { fontSize: 12, fontFamily: Fonts.regular, color: Colors.textSecondary, marginTop: Spacing.md, lineHeight: 20 },
});

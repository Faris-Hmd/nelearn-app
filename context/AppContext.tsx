import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { AppState } from 'react-native';
import * as Network from 'expo-network';
import type { Session } from '@supabase/supabase-js';
import { supabase } from '@/lib/supabase';
import {
  clearAllUserData,
  getLocalProfile,
  getSetting,
  getUnreadNotificationCount,
  setSetting,
} from '@/lib/db';
import { registerPushTokenIfPossible } from '@/lib/notifications';
import {
  checkNetworkForDownload,
  downloadMaterial,
} from '@/lib/downloader';
import { translate, type Lang, type TranslationKey } from '@/lib/i18n';
import { syncAllFromServer } from '@/lib/sync';
import type { AppRelease, MaterialItem, StudentProfile } from '@/lib/types';

interface AppContextValue {
  ready: boolean;
  session: Session | null;
  profile: StudentProfile | null;
  isOnline: boolean;
  syncing: boolean;
  catalogVersion: number;
  unreadCount: number;
  latestRelease: AppRelease | null;
  lang: Lang;
  isRTL: boolean;
  wifiOnly: boolean;
  activeDownloads: Record<number, number>; // material_id -> 0..1 progress
  t: (key: TranslationKey) => string;
  toggleLang: () => Promise<void>;
  setWifiOnly: (val: boolean) => Promise<void>;
  syncNow: () => Promise<void>;
  bumpCatalog: () => void;
  enqueueDownload: (materials: MaterialItem[]) => Promise<{ ok: number; failed: string[] }>;
  signOut: () => Promise<void>;
}

const AppContext = createContext<AppContextValue | null>(null);

export function AppProvider({ children }: { children: React.ReactNode }) {
  const [ready, setReady] = useState(false);
  const [session, setSession] = useState<Session | null>(null);
  const [profile, setProfile] = useState<StudentProfile | null>(null);
  const [isOnline, setIsOnline] = useState(true);
  const [syncing, setSyncing] = useState(false);
  const [catalogVersion, setCatalogVersion] = useState(0);
  const [unreadCount, setUnreadCount] = useState(0);
  const [latestRelease, setLatestRelease] = useState<AppRelease | null>(null);
  const [lang, setLang] = useState<Lang>('ar');
  const [wifiOnly, setWifiOnlyState] = useState(true);
  const [activeDownloads, setActiveDownloads] = useState<Record<number, number>>({});

  const bumpCatalog = useCallback(() => {
    setCatalogVersion((v) => v + 1);
    getUnreadNotificationCount().then(setUnreadCount).catch(() => {});
  }, []);

  const syncNow = useCallback(async () => {
    const net = await Network.getNetworkStateAsync();
    const online = Boolean(net.isConnected);
    setIsOnline(online);
    if (!online) return;

    setSyncing(true);
    try {
      const result = await syncAllFromServer();
      if (result.profile) {
        setProfile(result.profile);
        if (!result.profile.is_admin) {
          registerPushTokenIfPossible(result.profile.student_id);
        }
      }
      if (result.latestRelease) setLatestRelease(result.latestRelease);
      bumpCatalog();
    } catch {
      // Offline or transient network error — keep cached SQLite state intact
    } finally {
      setSyncing(false);
    }
  }, [bumpCatalog]);

  useEffect(() => {
    let mounted = true;

    (async () => {
      const withTimeout = <T,>(p: Promise<T>, ms: number, fallback: T): Promise<T> =>
        Promise.race([p, new Promise<T>((r) => setTimeout(() => r(fallback), ms))]);

      try {
        // Initialize SQLite tables sequentially first to avoid concurrent init locks
        const savedLang = await withTimeout(getSetting('lang'), 2500, null).catch(() => null);
        const savedWifi = await withTimeout(getSetting('wifi_only'), 2000, null).catch(() => null);
        const cachedProfile = await withTimeout(getLocalProfile(), 2000, null).catch(() => null);
        const net = await withTimeout(
          Network.getNetworkStateAsync(),
          2000,
          { isConnected: true } as Network.NetworkState,
        ).catch(() => ({ isConnected: true } as Network.NetworkState));
        const sessionRes = await withTimeout(
          supabase.auth.getSession(),
          3000,
          { data: { session: null }, error: null } as any,
        ).catch(() => ({ data: { session: null }, error: null } as any));

        if (!mounted) return;
        if (savedLang === 'en' || savedLang === 'ar') setLang(savedLang);
        if (savedWifi != null) setWifiOnlyState(savedWifi === 'true');
        if (cachedProfile) setProfile(cachedProfile);
        setIsOnline(Boolean(net.isConnected));
        setSession(sessionRes?.data?.session ?? null);
        getUnreadNotificationCount().then(setUnreadCount).catch(() => {});
        setReady(true);

        if (sessionRes?.data?.session && net.isConnected) {
          syncNow();
        }
      } catch {
        if (mounted) setReady(true);
      }
    })();

    const { data: sub } = supabase.auth.onAuthStateChange((_event, nextSession) => {
      setSession(nextSession);
      if (nextSession) {
        syncNow();
      } else {
        setProfile(null);
      }
    });

    const netSub = Network.addNetworkStateListener((state) => {
      const online = Boolean(state.isConnected);
      setIsOnline(online);
      if (online) {
        syncNow();
      }
    });

    const appSub = AppState.addEventListener('change', (nextState) => {
      if (nextState === 'active') {
        syncNow();
      }
    });

    return () => {
      mounted = false;
      sub.subscription.unsubscribe();
      netSub.remove();
      appSub.remove();
    };
  }, [syncNow]);

  const toggleLang = useCallback(async () => {
    const next: Lang = lang === 'ar' ? 'en' : 'ar';
    setLang(next);
    await setSetting('lang', next);
  }, [lang]);

  const setWifiOnly = useCallback(async (val: boolean) => {
    setWifiOnlyState(val);
    await setSetting('wifi_only', String(val));
  }, []);

  const enqueueDownload = useCallback(
    async (materials: MaterialItem[]): Promise<{ ok: number; failed: string[] }> => {
      let ok = 0;
      const failed: string[] = [];

      for (const m of materials) {
        if (!m.r2_key) continue;
        // Skip already up-to-date downloads
        if (m.local_uri && m.downloaded_version != null && m.downloaded_version >= m.version) {
          ok++;
          continue;
        }

        const netCheck = await checkNetworkForDownload(m, wifiOnly);
        if (!netCheck.ok) {
          failed.push(
            netCheck.reason === 'wifi_only'
              ? translate(lang, 'wifiOnlyBlocked')
              : translate(lang, 'needInternetToDownload'),
          );
          break;
        }

        setActiveDownloads((prev) => ({ ...prev, [m.id]: 0.02 }));
        try {
          await downloadMaterial(m, (fraction) => {
            setActiveDownloads((prev) => ({ ...prev, [m.id]: fraction }));
          });
          ok++;
          bumpCatalog();
        } catch (err) {
          failed.push(err instanceof Error ? err.message : 'Download error');
        } finally {
          setActiveDownloads((prev) => {
            const copy = { ...prev };
            delete copy[m.id];
            return copy;
          });
        }
      }

      return { ok, failed };
    },
    [bumpCatalog, lang, wifiOnly],
  );

  const signOut = useCallback(async () => {
    await supabase.auth.signOut();
    await clearAllUserData();
    setProfile(null);
    setSession(null);
    bumpCatalog();
  }, [bumpCatalog]);

  const t = useCallback((key: TranslationKey) => translate(lang, key), [lang]);

  return (
    <AppContext.Provider
      value={{
        ready,
        session,
        profile,
        isOnline,
        syncing,
        catalogVersion,
        unreadCount,
        latestRelease,
        lang,
        isRTL: lang === 'ar',
        wifiOnly,
        activeDownloads,
        t,
        toggleLang,
        setWifiOnly,
        syncNow,
        bumpCatalog,
        enqueueDownload,
        signOut,
      }}
    >
      {children}
    </AppContext.Provider>
  );
}

export function useApp(): AppContextValue {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error('useApp must be used inside AppProvider');
  return ctx;
}

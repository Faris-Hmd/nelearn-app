import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { AppState } from 'react-native';
import * as Network from 'expo-network';
import type { Session } from '@supabase/supabase-js';
import { supabase } from '@/lib/supabase';
import {
  clearAllUserData,
  getLocalProfile,
  getPendingHomeworkCount,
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
  pendingHomeworkCount: number;
  latestRelease: AppRelease | null;
  lang: Lang;
  isRTL: boolean;
  wifiOnly: boolean;
  activeDownloads: Record<number, number>; // material_id -> 0..1 progress
  t: (key: TranslationKey) => string;
  toggleLang: () => Promise<void>;
  setWifiOnly: (val: boolean) => Promise<void>;
  syncNow: (force?: boolean) => Promise<void>;
  bumpCatalog: () => void;
  enqueueDownload: (materials: MaterialItem[]) => Promise<{ ok: number; failed: string[] }>;
  signOut: () => Promise<void>;
}

const AppContext = createContext<AppContextValue | null>(null);

const SYNC_COOLDOWN_MS = 5 * 60 * 1000;

export function AppProvider({ children }: { children: React.ReactNode }) {
  const [ready, setReady] = useState(false);
  const [session, setSession] = useState<Session | null>(null);
  const [profile, setProfile] = useState<StudentProfile | null>(null);
  const [isOnline, setIsOnline] = useState(true);
  const [syncing, setSyncing] = useState(false);
  const [catalogVersion, setCatalogVersion] = useState(0);
  const [unreadCount, setUnreadCount] = useState(0);
  const [pendingHomeworkCount, setPendingHomeworkCount] = useState(0);
  const [latestRelease, setLatestRelease] = useState<AppRelease | null>(null);
  const [lang, setLang] = useState<Lang>('ar');
  const [wifiOnly, setWifiOnlyState] = useState(true);
  const [activeDownloads, setActiveDownloads] = useState<Record<number, number>>({});
  const lastSyncAtRef = useRef(0);
  const syncInFlightRef = useRef<Promise<void> | null>(null);

  const bumpCatalog = useCallback(() => {
    setCatalogVersion((v) => v + 1);
    getUnreadNotificationCount().then(setUnreadCount).catch(() => {});
    getPendingHomeworkCount().then(setPendingHomeworkCount).catch(() => {});
  }, []);

  const syncNow = useCallback(
    async (force = false) => {
      if (!force && Date.now() - lastSyncAtRef.current < SYNC_COOLDOWN_MS) {
        return;
      }
      if (syncInFlightRef.current) {
        if (force) setSyncing(true);
        return syncInFlightRef.current;
      }

      if (force) setSyncing(true);

      const run = (async () => {
        try {
          const net = await Network.getNetworkStateAsync();
          const online = Boolean(net.isConnected);
          setIsOnline(online);
          if (!online) return;

          const result = await syncAllFromServer();
          lastSyncAtRef.current = Date.now();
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
          syncInFlightRef.current = null;
        }
      })();

      syncInFlightRef.current = run;
      return run;
    },
    [bumpCatalog],
  );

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

        if (sessionRes?.error) {
          await supabase.auth.signOut({ scope: 'local' }).catch(() => {});
          setSession(null);
        } else {
          setSession(sessionRes?.data?.session ?? null);
        }

        getUnreadNotificationCount().then(setUnreadCount).catch(() => {});
        getPendingHomeworkCount().then(setPendingHomeworkCount).catch(() => {});
        setReady(true);

        if (!sessionRes?.error && sessionRes?.data?.session && net.isConnected) {
          syncNow(!cachedProfile);
        }
      } catch {
        if (mounted) setReady(true);
      }
    })();

    const { data: sub } = supabase.auth.onAuthStateChange((event, nextSession) => {
      setSession(nextSession);
      if (nextSession) {
        if (event === 'SIGNED_IN') {
          lastSyncAtRef.current = 0;
          syncNow(true);
        } else {
          syncNow();
        }
      } else {
        lastSyncAtRef.current = 0;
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
    lastSyncAtRef.current = 0;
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
        pendingHomeworkCount,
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

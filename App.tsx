import { StatusBar } from 'expo-status-bar';
import { StyleSheet, View } from 'react-native';
import * as Linking from 'expo-linking';
import Constants from 'expo-constants';
import Auth from './components/Auth';
import UserProfile from './components/UserProfile';
import { useEffect, useState } from 'react';
import { supabase } from './lib/supabase';
import AsyncStorage from '@react-native-async-storage/async-storage';
import type { User } from '@supabase/supabase-js';

export default function App() {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    // 获取当前用户会话
    supabase.auth.getSession().then(({ data: { session } }) => {
      setUser(session?.user ?? null);
      setLoading(false);
    });

    // 监听认证状态变化
    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, session) => {
      setUser(session?.user ?? null);
      setLoading(false);
    });

    return () => subscription.unsubscribe();
  }, []);

  useEffect(() => {
    const delay = (ms: number) => new Promise((res) => setTimeout(res, ms));
    const setSessionWithRetry = async (accessToken: string, refreshToken: string) => {
      const maxAttempts = 3;
      for (let attempt = 1; attempt <= maxAttempts; attempt++) {
        try {
          await supabase.auth.setSession({ access_token: accessToken, refresh_token: refreshToken });
          return true;
        } catch (e: any) {
          // eslint-disable-next-line no-console
          console.warn(`[DeepLink] setSession failed (attempt ${attempt})`, e?.message || e);
          if (attempt < maxAttempts) {
            await delay(500 * attempt);
            continue;
          }
          return false;
        }
      }
      return false;
    };
    const handleUrl = async (url: string | null) => {
      if (!url) return;
      try {
        // 支持 exp://…/--/auth-callback 形式
        const normalized = url.replace('/--/', '/');
        // eslint-disable-next-line no-console
        console.log('[DeepLink] url:', url, 'normalized:', normalized);
        const parsed = Linking.parse(normalized);
        let params = parsed.queryParams || {};
        // Supabase 在移动端常把 token 放在 hash 片段，需要手动解析
        if (!params || Object.keys(params).length === 0) {
          const hash = normalized.split('#')[1] || '';
          const obj: Record<string, string> = {};
          hash.split('&').forEach(kv => {
            const [k, v] = kv.split('=');
            if (k) obj[decodeURIComponent(k)] = decodeURIComponent(v || '');
          });
          params = obj;
        }
        // eslint-disable-next-line no-console
        console.log('[DeepLink] parsed:', parsed, 'params:', params);
        const code = (params.code as string) || '';
        const accessToken = (params.access_token as string) || '';
        const refreshToken = (params.refresh_token as string) || '';
        const type = (params.type as string) || '';
        if (type === 'recovery') {
          // 只有明确是密码恢复链接时才标记需要显示重置密码 UI
          try {
            await AsyncStorage.setItem('cb_need_reset', '1');
            if (accessToken) await AsyncStorage.setItem('cb_recovery_access_token', accessToken);
            if (refreshToken) await AsyncStorage.setItem('cb_recovery_refresh_token', refreshToken);
          } catch {}
        }
        if (code) {
          // eslint-disable-next-line no-console
          console.log('[DeepLink] exchanging code');
          await supabase.auth.exchangeCodeForSession(code);
        } else if (accessToken && refreshToken) {
          // eslint-disable-next-line no-console
          console.log('[DeepLink] setting session via tokens');
          const ok = await setSessionWithRetry(accessToken, refreshToken);
          if (!ok) {
            // eslint-disable-next-line no-console
            console.warn('[DeepLink] setSession retries exhausted');
          }
        }
      } catch (e) {
        // eslint-disable-next-line no-console
        console.warn('[DeepLink] handle error:', e);
      }
    };

    const sub = Linking.addEventListener('url', (e) => handleUrl(e.url));
    (async () => {
      try {
        const initial = await Linking.getInitialURL();
        // eslint-disable-next-line no-console
        console.log('[DeepLink] initialURL:', initial);
        await handleUrl(initial);
      } catch (e) {
        // eslint-disable-next-line no-console
        console.warn('[DeepLink] initial error:', e);
      }
    })();
    return () => sub.remove();
  }, []);

  const handleLogout = () => {
    setUser(null);
  };

  if (loading) {
    return (
      <View style={[styles.container, styles.centered]}>
        <StatusBar style="auto" />
      </View>
    );
  }

  return (
    <View style={styles.container}>
      {user ? (
        <UserProfile user={user} onLogout={handleLogout} />
      ) : (
        <Auth />
      )}
      <StatusBar style="auto" />
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#fff' },
  centered: { justifyContent: 'center', alignItems: 'center' },
});

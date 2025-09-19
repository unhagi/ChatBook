import React, { useEffect, useMemo, useState } from 'react';
import { View, Text, TextInput, TouchableOpacity, StyleSheet, ActivityIndicator } from 'react-native';
import * as Linking from 'expo-linking';
import { supabase } from '../lib/supabase';
import { fetchIpAndCountry } from '../lib/ip';
import { Platform } from 'react-native';
import Constants from 'expo-constants';
import AsyncStorage from '@react-native-async-storage/async-storage';

const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const passwordRegex = /^.{6}$/; // 固定6位，允许任意字符

type Mode = 'signIn' | 'signUp';

export default function Auth() {
  const [mode, setMode] = useState<Mode>('signIn');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [forgotLoading, setForgotLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);
  const [needReset, setNeedReset] = useState(false);
  const [newPwd, setNewPwd] = useState('');
  const [newPwd2, setNewPwd2] = useState('');

  const isEmailValid = useMemo(() => emailRegex.test(email), [email]);
  const isPasswordValid = useMemo(() => passwordRegex.test(password), [password]);

  useEffect(() => {
    const { subscription } = supabase.auth.onAuthStateChange(async (event, session) => {
      if (event === 'SIGNED_IN') {
        const user = session?.user;
        if (user) {
          const latest = await fetchIpAndCountry();
          await supabase.from('profiles').upsert({
            id: user.id,
            email: user.email,
            ip_address: latest.ip,
            country: latest.country,
          });
        }
      } else if (event === 'PASSWORD_RECOVERY') {
        setNeedReset(true);
        setInfo('请设置新密码（6位）');
      }
    }).data;
    return () => subscription.unsubscribe();
  }, []);

  // 监听深链回流：当 type=recovery 时展示重置密码表单
  useEffect(() => {
    const delay = (ms: number) => new Promise((res) => setTimeout(res, ms));
    const setSessionWithRetry = async (accessToken: string, refreshToken: string) => {
      const maxAttempts = 4;
      for (let attempt = 1; attempt <= maxAttempts; attempt++) {
        try {
          await supabase.auth.setSession({ access_token: accessToken, refresh_token: refreshToken });
          // eslint-disable-next-line no-console
          console.log('[Auth DeepLink] setSession ok');
          return true;
        } catch (e: any) {
          // eslint-disable-next-line no-console
          console.warn(`[Auth DeepLink] setSession failed (attempt ${attempt})`, e?.message || e);
          if (attempt < maxAttempts) await delay(600 * attempt);
        }
      }
      return false;
    };

    const normalizeAndParse = (url: string) => {
      const normalized = url.replace('/--/', '/');
      let params: Record<string, any> = (Linking.parse(normalized).queryParams || {}) as any;
      if (!params || Object.keys(params).length === 0) {
        const hash = normalized.split('#')[1] || '';
        const obj: Record<string, string> = {};
        hash.split('&').forEach((kv) => {
          const [k, v] = kv.split('=');
          if (k) obj[decodeURIComponent(k)] = decodeURIComponent(v || '');
        });
        params = obj;
      }
      return params;
    };

    const onUrl = async (u: string | null) => {
      if (!u) return;
      const params = normalizeAndParse(u);
      if (params.error_code) {
        setError(params.error_description ? decodeURIComponent(params.error_description) : '链接无效或已过期');
        setNeedReset(false);
        return;
      }
      const accessToken = params.access_token as string | undefined;
      const refreshToken = params.refresh_token as string | undefined;
      if (accessToken && refreshToken) {
        await setSessionWithRetry(accessToken, refreshToken);
      }
      if ((params.type as string) === 'recovery') {
        setNeedReset(true);
        setInfo('请设置新密码（6位）');
      }
    };

    const checkFlag = async () => {
      try {
        const flag = await AsyncStorage.getItem('cb_need_reset');
        if (flag === '1') {
          setNeedReset(true);
          setInfo('请设置新密码（6位）');
          await AsyncStorage.removeItem('cb_need_reset');
        }
      } catch {}
    };

    const sub = Linking.addEventListener('url', (e) => { void onUrl(e.url); void checkFlag(); });
    Linking.getInitialURL().then(async (u) => {
      await onUrl(u);
      await checkFlag();
      setTimeout(() => { void checkFlag(); }, 800);
      setTimeout(() => { void checkFlag(); }, 2000);
    });
    return () => sub.remove();
  }, []);

  const handleSubmit = async () => {
    setError(null);
    setInfo(null);
    if (!isEmailValid) {
      setError('请输入有效的邮箱地址');
      return;
    }
    if (!isPasswordValid) {
      setError('密码长度至少 6 位');
      return;
    }

    setLoading(true);
    try {
      if (mode === 'signUp') {
        const { ip, country } = await fetchIpAndCountry();
        const redirectTo = (() => {
          if (Constants.appOwnership === 'expo' || Platform.OS === 'web') {
            let u = Linking.createURL('auth-callback');
            if (u.startsWith('exp://') && !u.includes('/--/')) {
              // 确保包含 /--/ 前缀，Expo Go 才能把路径转发到项目
              const m = u.match(/^exp:\/\/[^/]+\//);
              if (m) u = u.replace(m[0], m[0] + '--/');
            }
            return u;
          }
          return 'chatbook://auth-callback';
        })();
        try {
          const { data, error } = await supabase.auth.signUp({
            email,
            password,
            options: { data: { ip_address: ip, country }, emailRedirectTo: redirectTo },
          });
          if (error) throw error;
          setInfo('验证邮件已发送，请前往邮箱完成确认');
        } catch (e: any) {
          const msg: string = e?.message || '';
          const status: number | undefined = e?.status || e?.error?.status;
          // 如果该邮箱已注册：提示并尝试重发验证邮件
          if (status === 422 || /already|registered|exists/i.test(msg)) {
            try {
              const { error: resendErr } = await supabase.auth.resend({ type: 'signup', email, options: { emailRedirectTo: redirectTo } });
              if (resendErr) {
                setInfo('该邮箱已注册，请直接登录');
              } else {
                setInfo('该邮箱已注册，已重发验证邮件，请前往邮箱确认');
              }
            } catch {
              setInfo('该邮箱已注册，请直接登录');
            }
            return;
          }
          throw e;
        }
      } else {
        const { data, error } = await supabase.auth.signInWithPassword({ email, password });
        if (error) throw error;
        if (!data.user?.email_confirmed_at) {
          setInfo('邮箱未验证，请前往邮箱完成确认或点击下方重发');
          return;
        }
        const latest = await fetchIpAndCountry();
        await supabase.auth.updateUser({ data: { ip_address: latest.ip, country: latest.country } });
        await supabase.from('profiles').upsert({ id: data.user.id, email: data.user.email, ip_address: latest.ip, country: latest.country });
        setInfo('登录成功');
      }
    } catch (e: any) {
      setError(e?.message ?? '操作失败');
    } finally {
      setLoading(false);
    }
  };

  const handleResend = async () => {
    try {
      setLoading(true);
      const redirectTo = (() => {
        if (Constants.appOwnership === 'expo' || Platform.OS === 'web') {
          let u = Linking.createURL('auth-callback');
          if (u.startsWith('exp://') && !u.includes('/--/')) {
            const m = u.match(/^exp:\/\/[^/]+\//);
            if (m) u = u.replace(m[0], m[0] + '--/');
          }
          return u;
        }
        return 'chatbook://auth-callback';
      })();
      const { error } = await supabase.auth.resend({ type: 'signup', email, options: { emailRedirectTo: redirectTo } });
      if (error) throw error;
      setInfo('已重发验证邮件');
    } catch (e: any) {
      setError(e?.message ?? '重发失败');
    } finally {
      setLoading(false);
    }
  };

  const handleForgotPassword = async () => {
    setError(null);
    setInfo(null);
    if (!isEmailValid) {
      setError('请输入有效的邮箱地址');
      return;
    }
    try {
      setForgotLoading(true);
      const redirectTo = (() => {
        if (Constants.appOwnership === 'expo' || Platform.OS === 'web') {
          let u = Linking.createURL('auth-callback');
          if (u.startsWith('exp://') && !u.includes('/--/')) {
            const m = u.match(/^exp:\/\/[^/]+\//);
            if (m) u = u.replace(m[0], m[0] + '--/');
          }
          return u;
        }
        return 'chatbook://auth-callback';
      })();
      
      // 重试发送重置密码邮件，避免网络抖动
      let lastErr: any = null;
      for (let i = 1; i <= 3; i++) {
        try {
          const { error } = await supabase.auth.resetPasswordForEmail(email, { redirectTo });
          if (error) throw error;
          lastErr = null;
          break;
        } catch (e: any) {
          lastErr = e;
          // eslint-disable-next-line no-console
          console.warn(`[ForgotPwd] attempt ${i} failed:`, e?.message || e);
          if (i < 3) await new Promise((r) => setTimeout(r, 600 * i));
        }
      }
      if (lastErr) throw lastErr;
      
      setInfo('已发送重置密码链接到邮箱');
    } catch (e: any) {
      const msg = e?.message || '发送失败';
      if (msg.includes('Network request failed')) {
        setError('网络连接失败，请检查网络后重试');
      } else {
        setError(msg);
      }
      // eslint-disable-next-line no-console
      console.warn('[ForgotPwd] final error:', e);
    } finally {
      setForgotLoading(false);
    }
  };

  const handleDoReset = async () => {
    setError(null);
    if (!passwordRegex.test(newPwd) || !passwordRegex.test(newPwd2)) {
      setError('新密码必须为6位');
      return;
    }
    if (newPwd !== newPwd2) {
      setError('两次输入不一致');
      return;
    }
    try {
      setLoading(true);
      // 先尝试通过 SDK 正常更新
      let ok = false;
      try {
        const { error } = await supabase.auth.updateUser({ password: newPwd });
        if (error) throw error;
        ok = true;
      } catch (e: any) {
        // eslint-disable-next-line no-console
        console.warn('[ResetPwd] sdk update failed, fallback REST:', e?.message || e);
      }

      if (!ok) {
        // 会话失败时，使用恢复 access_token 直接调用 REST /auth/v1/user 更新
        const accessToken = await AsyncStorage.getItem('cb_recovery_access_token');
        const supabaseUrl = (Constants.expoConfig?.extra as any)?.SUPABASE_URL || (Constants.manifest as any)?.extra?.SUPABASE_URL || process.env.SUPABASE_URL;
        const supabaseKey = (Constants.expoConfig?.extra as any)?.SUPABASE_ANON_KEY || (Constants.manifest as any)?.extra?.SUPABASE_ANON_KEY || process.env.SUPABASE_ANON_KEY;
        if (!supabaseUrl || !supabaseKey || !accessToken) {
          throw new Error('会话建立失败，请重新从邮箱打开重置链接');
        }
        let lastErr: any = null;
        for (let i = 1; i <= 3; i++) {
          try {
            const resp = await fetch(`${supabaseUrl}/auth/v1/user`, {
              method: 'PUT',
              headers: {
                'Content-Type': 'application/json',
                'apikey': supabaseKey,
                'Authorization': `Bearer ${accessToken}`,
              },
              body: JSON.stringify({ password: newPwd }),
            });
            if (!resp.ok) {
              const txt = await resp.text();
              throw new Error(`HTTP ${resp.status}: ${txt}`);
            }
            lastErr = null;
            ok = true;
            break;
          } catch (e: any) {
            lastErr = e;
            // eslint-disable-next-line no-console
            console.warn(`[ResetPwd] REST attempt ${i} failed:`, e?.message || e);
            await new Promise((r) => setTimeout(r, 600 * i));
          }
        }
        if (lastErr) throw lastErr;
      }

      // 成功
      setInfo('密码已更新，请使用新密码登录');
      setNeedReset(false);
      setMode('signIn');
      setPassword('');
      setNewPwd('');
      setNewPwd2('');
      try {
        await AsyncStorage.multiRemove(['cb_need_reset', 'cb_recovery_access_token', 'cb_recovery_refresh_token']);
      } catch {}
    } catch (e: any) {
      setError(e?.message ?? '重置失败');
      // eslint-disable-next-line no-console
      console.warn('[ResetPwd] error:', e);
    } finally {
      setLoading(false);
    }
  };

  return (
    <View style={styles.container}>
      <View style={styles.bg} />
      <Text style={styles.brand}>ChatBook</Text>
      <View style={styles.card}>
        <View style={styles.tabRow}>
          <TouchableOpacity onPress={() => setMode('signIn')}>
            <Text style={[styles.tab, mode==='signIn' && styles.tabActive]}>登录</Text>
          </TouchableOpacity>
          <TouchableOpacity onPress={() => setMode('signUp')}>
            <Text style={[styles.tab, mode==='signUp' && styles.tabActive]}>注册</Text>
          </TouchableOpacity>
        </View>

        <View style={styles.field}>
          <Text style={styles.label}>邮箱</Text>
          <TextInput
            style={[styles.input, !isEmailValid && email.length>0 && styles.inputError]}
            placeholder="name@example.com"
            placeholderTextColor="#9CA3AF"
            autoCapitalize="none"
            keyboardType="email-address"
            value={email}
            onChangeText={(t) => setEmail(t.replace(/\s+/g, ''))}
          />
        </View>

        <View style={styles.field}>
          <Text style={styles.label}>密码（6位）</Text>
          <TextInput
            style={[styles.input, !isPasswordValid && password.length>0 && styles.inputError]}
            placeholder="••••••"
            placeholderTextColor="#9CA3AF"
            secureTextEntry
            maxLength={6}
            value={password}
            onChangeText={(t) => setPassword(t.slice(0, 6))}
          />
        </View>

        {!needReset && (
          <TouchableOpacity style={[styles.ctaBtn, !(isEmailValid && isPasswordValid) && styles.btnDisabled]} onPress={handleSubmit} disabled={loading || !(isEmailValid && isPasswordValid)}>
            {loading ? <ActivityIndicator color="#fff" /> : <Text style={styles.ctaText}>{mode === 'signUp' ? '创建账户' : '立即登录'}</Text>}
          </TouchableOpacity>
        )}

        {!!info && <Text style={styles.info}>{info}</Text>}
        {!!error && <Text style={styles.error}>{error}</Text>}

        {!needReset && (
          <View style={styles.linkRow}>
            {mode === 'signUp' && (
              <TouchableOpacity onPress={handleResend} disabled={loading || !isEmailValid}>
                <Text style={[styles.link, (!isEmailValid || loading) && styles.linkDisabled]}>重发验证邮件</Text>
              </TouchableOpacity>
            )}
            {mode === 'signIn' && (
              <TouchableOpacity onPress={handleForgotPassword} disabled={forgotLoading || !isEmailValid}>
                <Text style={[styles.link, (!isEmailValid || forgotLoading) && styles.linkDisabled]}>忘记密码？</Text>
              </TouchableOpacity>
            )}
          </View>
        )}

        {needReset && (
          <View style={{ marginTop: 12 }}>
            <View style={styles.field}>
              <Text style={styles.label}>新密码</Text>
              <TextInput
                style={styles.input}
                placeholder="••••••"
                placeholderTextColor="#9CA3AF"
                secureTextEntry
                maxLength={6}
                value={newPwd}
                onChangeText={(t) => setNewPwd(t.slice(0, 6))}
              />
            </View>
            <View style={styles.field}>
              <Text style={styles.label}>确认新密码</Text>
              <TextInput
                style={styles.input}
                placeholder="••••••"
                placeholderTextColor="#9CA3AF"
                secureTextEntry
                maxLength={6}
                value={newPwd2}
                onChangeText={(t) => setNewPwd2(t.slice(0, 6))}
              />
            </View>
            <TouchableOpacity style={[styles.ctaBtn, !(passwordRegex.test(newPwd) && newPwd === newPwd2) && styles.btnDisabled]} onPress={handleDoReset} disabled={loading || !(passwordRegex.test(newPwd) && newPwd === newPwd2)}>
              {loading ? <ActivityIndicator color="#fff" /> : <Text style={styles.ctaText}>确认重置</Text>}
            </TouchableOpacity>
          </View>
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#E0F2FE', justifyContent: 'center' },
  bg: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: '#E0F2FE' },
  card: { margin: 24, padding: 20, borderRadius: 16, backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: '#E5E7EB' },
  brand: { 
    fontSize: 36, 
    fontWeight: '800', 
    color: '#FF6600', 
    textAlign: 'center', 
    marginBottom: 24,
    textShadowColor: 'rgba(255, 102, 0, 0.3)',
    textShadowOffset: { width: 1, height: 1 },
    textShadowRadius: 2,
  },
  tabRow: { flexDirection: 'row', justifyContent: 'center', gap: 24, marginBottom: 16 },
  tab: { fontSize: 16, color: '#6B7280' },
  tabActive: { color: '#111827', fontWeight: '700' },
  field: { marginBottom: 12 },
  label: { color: '#374151', marginBottom: 6 },
  input: { backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: '#E5E7EB', color: '#111827', padding: 12, borderRadius: 10 },
  inputError: { borderColor: '#EF4444' },
  ctaBtn: { backgroundColor: '#2563EB', padding: 14, borderRadius: 10, alignItems: 'center', marginTop: 4 },
  btnDisabled: { opacity: 0.6 },
  ctaText: { color: '#fff', fontSize: 16, fontWeight: '700' },
  info: { color: '#16A34A', marginTop: 10, textAlign: 'center' },
  error: { color: '#DC2626', marginTop: 10, textAlign: 'center' },
  linkRow: { marginTop: 8, flexDirection: 'row', justifyContent: 'space-between' },
  link: { color: '#2563EB' },
  linkDisabled: { color: '#9CA3AF' },
});



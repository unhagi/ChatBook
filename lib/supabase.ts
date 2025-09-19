import 'react-native-url-polyfill/auto';
import { createClient } from '@supabase/supabase-js';
import Constants from 'expo-constants';
import { Platform } from 'react-native';

let AsyncStorage: any;
try {
  AsyncStorage = require('@react-native-async-storage/async-storage').default;
} catch {}

const extra = (Constants.expoConfig?.extra || (Constants as any).manifest?.extra || {}) as any;
const SUPABASE_URL = process.env.EXPO_PUBLIC_SUPABASE_URL || extra?.SUPABASE_URL || '';
const SUPABASE_ANON_KEY = process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY || extra?.SUPABASE_ANON_KEY || '';

// 使用 AsyncStorage 作为 RN 会话存储，避免 SecureStore 2KB 限制
const storage = Platform.OS === 'web' ? undefined : AsyncStorage;

export const supabase = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
  auth: {
    storage: storage as any,
    autoRefreshToken: true,
    persistSession: true,
    detectSessionInUrl: Platform.OS === 'web',
  },
});

export type Profile = {
  id: string;
  email: string | null;
  ip_address?: string | null;
  country?: string | null;
  created_at?: string;
};



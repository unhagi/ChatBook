import React, { useEffect, useState } from 'react';
import { View, Text, StyleSheet, TouchableOpacity, ScrollView, ActivityIndicator } from 'react-native';
import { supabase } from '../lib/supabase';
import type { User } from '@supabase/supabase-js';

interface Profile {
  id: string;
  email: string;
  ip_address: string | null;
  country: string | null;
  created_at: string;
  updated_at: string;
}

interface UserProfileProps {
  user: User;
  onLogout: () => void;
}

export default function UserProfile({ user, onLogout }: UserProfileProps) {
  const [profile, setProfile] = useState<Profile | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    fetchProfile();
  }, [user.id]);

  const fetchProfile = async () => {
    try {
      setLoading(true);
      const { data, error } = await supabase
        .from('profiles')
        .select('*')
        .eq('id', user.id)
        .single();

      if (error) throw error;
      setProfile(data);
    } catch (e: any) {
      setError(e?.message ?? '获取用户信息失败');
      console.warn('[UserProfile] fetch error:', e);
    } finally {
      setLoading(false);
    }
  };

  const handleLogout = async () => {
    try {
      await supabase.auth.signOut();
      onLogout();
    } catch (e: any) {
      console.warn('[UserProfile] logout error:', e);
    }
  };

  const formatDate = (dateString: string) => {
    return new Date(dateString).toLocaleString('zh-CN', {
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit'
    });
  };

  if (loading) {
    return (
      <View style={styles.container}>
        <View style={styles.loadingContainer}>
          <ActivityIndicator size="large" color="#2563EB" />
          <Text style={styles.loadingText}>加载用户信息中...</Text>
        </View>
      </View>
    );
  }

  return (
    <View style={styles.container}>
      <ScrollView style={styles.scrollView} showsVerticalScrollIndicator={false}>
        <View style={styles.header}>
          <Text style={styles.title}>用户信息</Text>
          <Text style={styles.subtitle}>ChatBook</Text>
        </View>

        <View style={styles.card}>
          <Text style={styles.sectionTitle}>基本信息</Text>
          
          <View style={styles.infoRow}>
            <Text style={styles.label}>用户ID:</Text>
            <Text style={styles.value}>{user.id}</Text>
          </View>

          <View style={styles.infoRow}>
            <Text style={styles.label}>邮箱:</Text>
            <Text style={styles.value}>{user.email || '未设置'}</Text>
          </View>

          <View style={styles.infoRow}>
            <Text style={styles.label}>邮箱验证状态:</Text>
            <Text style={[styles.value, user.email_confirmed_at ? styles.verified : styles.unverified]}>
              {user.email_confirmed_at ? '已验证' : '未验证'}
            </Text>
          </View>

          <View style={styles.infoRow}>
            <Text style={styles.label}>注册时间:</Text>
            <Text style={styles.value}>{formatDate(user.created_at)}</Text>
          </View>

          <View style={styles.infoRow}>
            <Text style={styles.label}>最后登录:</Text>
            <Text style={styles.value}>{user.last_sign_in_at ? formatDate(user.last_sign_in_at) : '未知'}</Text>
          </View>
        </View>

        <View style={styles.card}>
          <Text style={styles.sectionTitle}>位置信息</Text>
          
          {profile ? (
            <>
              <View style={styles.infoRow}>
                <Text style={styles.label}>IP地址:</Text>
                <Text style={styles.value}>{profile.ip_address || '未获取'}</Text>
              </View>

              <View style={styles.infoRow}>
                <Text style={styles.label}>所在国家:</Text>
                <Text style={styles.value}>{profile.country || '未获取'}</Text>
              </View>

              <View style={styles.infoRow}>
                <Text style={styles.label}>信息创建时间:</Text>
                <Text style={styles.value}>{formatDate(profile.created_at)}</Text>
              </View>

              <View style={styles.infoRow}>
                <Text style={styles.label}>信息更新时间:</Text>
                <Text style={styles.value}>{formatDate(profile.updated_at)}</Text>
              </View>
            </>
          ) : (
            <View style={styles.errorContainer}>
              <Text style={styles.errorText}>
                {error || '暂无位置信息'}
              </Text>
              <TouchableOpacity style={styles.retryButton} onPress={fetchProfile}>
                <Text style={styles.retryButtonText}>重新获取</Text>
              </TouchableOpacity>
            </View>
          )}
        </View>

        <View style={styles.card}>
          <Text style={styles.sectionTitle}>用户元数据</Text>
          
          {user.user_metadata && Object.keys(user.user_metadata).length > 0 ? (
            Object.entries(user.user_metadata).map(([key, value]) => (
              <View key={key} style={styles.infoRow}>
                <Text style={styles.label}>{key}:</Text>
                <Text style={styles.value}>{String(value) || '空'}</Text>
              </View>
            ))
          ) : (
            <Text style={styles.noDataText}>暂无元数据</Text>
          )}
        </View>

        <TouchableOpacity style={styles.logoutButton} onPress={handleLogout}>
          <Text style={styles.logoutButtonText}>退出登录</Text>
        </TouchableOpacity>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#F3F4F6',
  },
  loadingContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
  },
  loadingText: {
    marginTop: 12,
    color: '#6B7280',
    fontSize: 16,
  },
  scrollView: {
    flex: 1,
  },
  header: {
    backgroundColor: '#FFFFFF',
    padding: 24,
    alignItems: 'center',
    borderBottomWidth: 1,
    borderBottomColor: '#E5E7EB',
  },
  title: {
    fontSize: 28,
    fontWeight: '800',
    color: '#111827',
    marginBottom: 4,
  },
  subtitle: {
    fontSize: 16,
    color: '#6B7280',
  },
  card: {
    margin: 16,
    padding: 20,
    backgroundColor: '#FFFFFF',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#E5E7EB',
  },
  sectionTitle: {
    fontSize: 18,
    fontWeight: '700',
    color: '#111827',
    marginBottom: 16,
    paddingBottom: 8,
    borderBottomWidth: 1,
    borderBottomColor: '#E5E7EB',
  },
  infoRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    paddingVertical: 8,
    borderBottomWidth: 1,
    borderBottomColor: '#F3F4F6',
  },
  label: {
    flex: 1,
    fontSize: 14,
    fontWeight: '600',
    color: '#374151',
  },
  value: {
    flex: 2,
    fontSize: 14,
    color: '#111827',
    textAlign: 'right',
    flexWrap: 'wrap',
  },
  verified: {
    color: '#16A34A',
    fontWeight: '600',
  },
  unverified: {
    color: '#DC2626',
    fontWeight: '600',
  },
  errorContainer: {
    alignItems: 'center',
    paddingVertical: 16,
  },
  errorText: {
    color: '#DC2626',
    fontSize: 14,
    marginBottom: 12,
    textAlign: 'center',
  },
  retryButton: {
    backgroundColor: '#2563EB',
    paddingHorizontal: 16,
    paddingVertical: 8,
    borderRadius: 6,
  },
  retryButtonText: {
    color: '#FFFFFF',
    fontSize: 14,
    fontWeight: '600',
  },
  noDataText: {
    color: '#6B7280',
    fontSize: 14,
    fontStyle: 'italic',
    textAlign: 'center',
    paddingVertical: 12,
  },
  logoutButton: {
    margin: 16,
    backgroundColor: '#DC2626',
    padding: 16,
    borderRadius: 12,
    alignItems: 'center',
  },
  logoutButtonText: {
    color: '#FFFFFF',
    fontSize: 16,
    fontWeight: '700',
  },
});

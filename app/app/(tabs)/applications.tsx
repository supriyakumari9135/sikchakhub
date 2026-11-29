import React, { useState } from 'react';
import {
  View,
  Text,
  FlatList,
  StyleSheet,
  TouchableOpacity,
  ActivityIndicator,
  Linking,
} from 'react-native';
import { useRouter } from 'expo-router';
import { useQuery } from '@tanstack/react-query';
import { Ionicons } from '@expo/vector-icons';
import { fetchFromApi } from '../../src/api/client';
import { useAuth } from '../../src/context/AuthContext';
import { Interview, JobApplication } from '../../src/types';

export default function ApplicationsScreen() {
  const router = useRouter();
  const { isAuthenticated, token, user } = useAuth();
  const [segment, setSegment] = useState<'APPLICATIONS' | 'INTERVIEWS'>('APPLICATIONS');

  const {
    data: appsData,
    isLoading: appsLoading,
    refetch: refetchApps,
  } = useQuery({
    queryKey: ['mobile-my-applications', user?.id],
    queryFn: () => fetchFromApi('/applications/my-applications', {}, token),
    enabled: Boolean(isAuthenticated && token),
  });

  const {
    data: interviewsData,
    isLoading: interviewsLoading,
    refetch: refetchInterviews,
  } = useQuery({
    queryKey: ['mobile-my-interviews', user?.id],
    queryFn: () => fetchFromApi('/interviews/my-interviews', {}, token),
    enabled: Boolean(isAuthenticated && token),
  });

  if (!isAuthenticated) {
    return (
      <View style={styles.authGate}>
        <View style={styles.authIconWrap}>
          <Ionicons name="document-text-outline" size={34} color="#ea580c" />
        </View>
        <Text style={styles.authTitle}>Track Your Applications</Text>
        <Text style={styles.authSub}>
          Sign in with your SikchaKhub Job Seeker account to view applied teaching jobs, AI match scores, and interview calls.
        </Text>
        <TouchableOpacity style={styles.loginBtn} onPress={() => router.push('/login')}>
          <Text style={styles.loginBtnText}>Login as Job Seeker</Text>
        </TouchableOpacity>
      </View>
    );
  }

  const applications: JobApplication[] = appsData?.applications || [];
  const interviews: Interview[] = interviewsData?.interviews || [];

  return (
    <View style={styles.container}>
      {/* Segment Switcher */}
      <View style={styles.segmentWrap}>
        <TouchableOpacity
          style={[styles.segBtn, segment === 'APPLICATIONS' && styles.segBtnActive]}
          onPress={() => setSegment('APPLICATIONS')}
        >
          <Text style={[styles.segText, segment === 'APPLICATIONS' && styles.segTextActive]}>
            Applications ({applications.length})
          </Text>
        </TouchableOpacity>
        <TouchableOpacity
          style={[styles.segBtn, segment === 'INTERVIEWS' && styles.segBtnActive]}
          onPress={() => setSegment('INTERVIEWS')}
        >
          <Text style={[styles.segText, segment === 'INTERVIEWS' && styles.segTextActive]}>
            Interviews ({interviews.length})
          </Text>
        </TouchableOpacity>
      </View>

      {segment === 'APPLICATIONS' ? (
        appsLoading ? (
          <View style={styles.center}>
            <ActivityIndicator size="large" color="#ea580c" />
          </View>
        ) : applications.length === 0 ? (
          <View style={styles.emptyBox}>
            <Ionicons name="briefcase-outline" size={40} color="#cbd5e1" />
            <Text style={styles.emptyTitle}>No applications yet</Text>
            <Text style={styles.emptySub}>Explore teaching vacancies and apply in one tap.</Text>
            <TouchableOpacity style={styles.loginBtn} onPress={() => router.push('/(tabs)')}>
              <Text style={styles.loginBtnText}>Explore Jobs</Text>
            </TouchableOpacity>
          </View>
        ) : (
          <FlatList
            data={applications}
            keyExtractor={(item) => item.id}
            refreshing={appsLoading}
            onRefresh={refetchApps}
            contentContainerStyle={styles.list}
            renderItem={({ item }) => (
              <View style={styles.card}>
                <View style={styles.header}>
                  <Text style={styles.stageBadge}>{item.stage.replace(/_/g, ' ')}</Text>
                  {item.matchResult && (
                    <Text style={styles.scoreBadge}>{item.matchResult.overallScore}% MATCH</Text>
                  )}
                </View>

                <Text style={styles.jobTitle}>{item.job?.title || 'Teaching Position'}</Text>
                <Text style={styles.subtext}>
                  {item.job?.institution?.name || item.job?.institutionName || 'Verified Institute'} •{' '}
                  {item.job?.city || 'India'}
                </Text>

                {item.matchResult?.aiAnalysisSummary && (
                  <Text style={styles.analysis} numberOfLines={3}>
                    {item.matchResult.aiAnalysisSummary}
                  </Text>
                )}

                <View style={styles.footer}>
                  <Text style={styles.date}>
                    Applied on {new Date(item.appliedAt).toLocaleDateString()}
                  </Text>
                  {item.job && (
                    <Text style={styles.salaryText}>
                      ₹{item.job.minSalaryLPA}–{item.job.maxSalaryLPA} LPA
                    </Text>
                  )}
                </View>
              </View>
            )}
          />
        )
      ) : interviewsLoading ? (
        <View style={styles.center}>
          <ActivityIndicator size="large" color="#ea580c" />
        </View>
      ) : interviews.length === 0 ? (
        <View style={styles.emptyBox}>
          <Ionicons name="calendar-outline" size={40} color="#cbd5e1" />
          <Text style={styles.emptyTitle}>No interviews scheduled yet</Text>
          <Text style={styles.emptySub}>
            When an institution shortlists you for a demo or interview, it will appear here.
          </Text>
        </View>
      ) : (
        <FlatList
          data={interviews}
          keyExtractor={(item) => item.id}
          refreshing={interviewsLoading}
          onRefresh={refetchInterviews}
          contentContainerStyle={styles.list}
          renderItem={({ item }) => (
            <View style={styles.card}>
              <View style={styles.header}>
                <Text style={styles.interviewBadge}>{item.interviewType.replace(/_/g, ' ')}</Text>
                <Text style={styles.statusBadge}>{item.status}</Text>
              </View>
              <Text style={styles.jobTitle}>{item.job?.title || 'Faculty Interview'}</Text>
              <Text style={styles.subtext}>
                {item.institution?.name || 'Institution'} •{' '}
                {new Date(item.scheduledTime).toLocaleString()}
              </Text>
              {item.locationDetails && (
                <Text style={styles.analysis}>Location: {item.locationDetails}</Text>
              )}
              {item.meetingLink && (
                <TouchableOpacity
                  style={styles.meetingBtn}
                  onPress={() => Linking.openURL(item.meetingLink!)}
                >
                  <Ionicons name="videocam-outline" size={16} color="#fff" />
                  <Text style={styles.meetingBtnText}>Join Online Demo / Interview</Text>
                </TouchableOpacity>
              )}
            </View>
          )}
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#FFFDF9' },
  segmentWrap: {
    flexDirection: 'row',
    margin: 12,
    backgroundColor: '#f1f5f9',
    borderRadius: 12,
    padding: 4,
  },
  segBtn: { flex: 1, paddingVertical: 8, borderRadius: 9, alignItems: 'center' },
  segBtnActive: { backgroundColor: '#ffffff', shadowColor: '#000', shadowOpacity: 0.06, shadowRadius: 4, elevation: 1 },
  segText: { fontSize: 12, fontWeight: '700', color: '#64748b' },
  segTextActive: { color: '#ea580c' },
  center: { flex: 1, justifyContent: 'center', alignItems: 'center' },
  list: { padding: 12, gap: 12 },
  card: {
    backgroundColor: '#ffffff',
    borderRadius: 16,
    padding: 15,
    borderWidth: 1,
    borderColor: '#e2e8f0',
  },
  header: { flexDirection: 'row', justifyContent: 'space-between', marginBottom: 8 },
  stageBadge: {
    fontSize: 10,
    fontWeight: '800',
    color: '#c2410c',
    backgroundColor: '#FFF3E8',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
  },
  scoreBadge: {
    fontSize: 10,
    fontWeight: '800',
    color: '#15803d',
    backgroundColor: '#dcfce7',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
  },
  interviewBadge: {
    fontSize: 10,
    fontWeight: '800',
    color: '#0369a1',
    backgroundColor: '#e0f2fe',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
  },
  statusBadge: {
    fontSize: 10,
    fontWeight: '700',
    color: '#475569',
    backgroundColor: '#f1f5f9',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
  },
  jobTitle: { fontSize: 15, fontWeight: '800', color: '#0f172a' },
  subtext: { fontSize: 12, color: '#64748b', marginTop: 2 },
  analysis: {
    fontSize: 11,
    color: '#334155',
    backgroundColor: '#f8fafc',
    padding: 9,
    borderRadius: 8,
    marginTop: 8,
  },
  footer: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginTop: 10,
    paddingTop: 8,
    borderTopWidth: 1,
    borderTopColor: '#f1f5f9',
  },
  date: { fontSize: 11, color: '#94a3b8' },
  salaryText: { fontSize: 11, fontWeight: '800', color: '#059669' },
  meetingBtn: {
    marginTop: 10,
    backgroundColor: '#0284c7',
    borderRadius: 10,
    paddingVertical: 9,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  meetingBtnText: { color: '#fff', fontSize: 12, fontWeight: '700' },
  authGate: { flex: 1, justifyContent: 'center', alignItems: 'center', padding: 28, backgroundColor: '#FFFDF9', gap: 10 },
  authIconWrap: { width: 68, height: 68, borderRadius: 20, backgroundColor: '#FFF3E8', alignItems: 'center', justifyContent: 'center', marginBottom: 4 },
  authTitle: { fontSize: 19, fontWeight: '900', color: '#0f172a' },
  authSub: { fontSize: 12, color: '#64748b', textAlign: 'center', lineHeight: 18 },
  loginBtn: { marginTop: 8, backgroundColor: '#ea580c', paddingHorizontal: 22, paddingVertical: 12, borderRadius: 12 },
  loginBtnText: { color: '#ffffff', fontSize: 13, fontWeight: '800' },
  emptyBox: { flex: 1, justifyContent: 'center', alignItems: 'center', padding: 28, gap: 8 },
  emptyTitle: { fontSize: 16, fontWeight: '800', color: '#0f172a' },
  emptySub: { fontSize: 12, color: '#64748b', textAlign: 'center' },
});

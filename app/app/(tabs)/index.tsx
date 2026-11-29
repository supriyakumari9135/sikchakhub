import React, { useState } from 'react';
import {
  View,
  Text,
  FlatList,
  TextInput,
  TouchableOpacity,
  StyleSheet,
  ActivityIndicator,
  Modal,
  ScrollView,
  Image,
  Alert,
} from 'react-native';
import { useRouter } from 'expo-router';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Ionicons } from '@expo/vector-icons';
import { fetchFromApi, resolveAssetUrl } from '../../src/api/client';
import { useAuth } from '../../src/context/AuthContext';
import { BrandLogo } from '../../src/components/BrandLogo';
import { JobVacancy } from '../../src/types';

const LEVEL_FILTERS = [
  { label: 'All Levels', value: '' },
  { label: 'PRT', value: 'PRT' },
  { label: 'TGT', value: 'TGT' },
  { label: 'PGT', value: 'PGT' },
  { label: 'IIT-JEE', value: 'COACHING_JEE' },
  { label: 'NEET', value: 'COACHING_NEET' },
  { label: 'JEE/NEET', value: 'COACHING_JEE_NEET' },
];

const CITY_FILTERS = ['All', 'Kota', 'Delhi', 'Jaipur', 'Mumbai', 'Pune', 'Bengaluru', 'Patna'];

export default function JobsScreen() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const { user, profile, token, isAuthenticated } = useAuth();

  const [search, setSearch] = useState('');
  const [selectedLevel, setSelectedLevel] = useState('');
  const [selectedCity, setSelectedCity] = useState('All');

  // Modals
  const [detailJob, setDetailJob] = useState<JobVacancy | null>(null);
  const [applyJob, setApplyJob] = useState<JobVacancy | null>(null);

  // Apply form state
  const [coverLetter, setCoverLetter] = useState('');
  const [customAnswers, setCustomAnswers] = useState<Record<string, string>>({});
  const [submitting, setSubmitting] = useState(false);
  const [applyError, setApplyError] = useState<string | null>(null);
  const [applySuccessScore, setApplySuccessScore] = useState<number | null>(null);

  const { data, isLoading, refetch } = useQuery({
    queryKey: ['mobile-jobs', search, selectedLevel, selectedCity],
    queryFn: () => {
      const params = new URLSearchParams();
      if (search.trim()) params.append('q', search.trim());
      if (selectedLevel) params.append('teachingLevel', selectedLevel);
      if (selectedCity !== 'All') params.append('city', selectedCity);
      return fetchFromApi(`/jobs?${params.toString()}`);
    },
  });

  const { data: myAppsData } = useQuery({
    queryKey: ['mobile-my-applications', user?.id],
    queryFn: () => fetchFromApi('/applications/my-applications', {}, token),
    enabled: Boolean(isAuthenticated && token),
  });

  const appliedJobIds = new Set(
    ((myAppsData?.applications as any[]) || []).map((a) => a.jobId)
  );

  const jobs: JobVacancy[] = data?.jobs || [];

  const openApplyFlow = (job: JobVacancy) => {
    if (!isAuthenticated || !token) {
      Alert.alert(
        'Job Seeker Login Required',
        'Sign in with your SikchaKhub Job Seeker account to apply for this teaching opening.',
        [
          { text: 'Cancel', style: 'cancel' },
          { text: 'Sign In', onPress: () => router.push('/login') },
        ]
      );
      return;
    }

    if (appliedJobIds.has(job.id)) {
      Alert.alert('Already Applied', 'You have already applied for this opening. Track it in the Applied tab.');
      return;
    }

    setDetailJob(null);
    setApplyError(null);
    setApplySuccessScore(null);
    setCustomAnswers({});
    setCoverLetter(
      `Dear Hiring Committee, I am writing to express my interest in the ${job.title} position. With my background in ${job.subject} instruction, I am eager to contribute to your academic team.`
    );
    setApplyJob(job);
  };

  const handleSubmitApplication = async () => {
    if (!applyJob || !token) return;
    setApplyError(null);

    const questions = applyJob.customQuestions || [];
    for (const q of questions) {
      if (q.required && !(customAnswers[q.id] || '').trim()) {
        setApplyError(`Please answer: "${q.question}"`);
        return;
      }
    }

    setSubmitting(true);
    try {
      const res = await fetchFromApi(
        '/applications',
        {
          method: 'POST',
          body: JSON.stringify({
            jobId: applyJob.id,
            resumeUrl: profile?.resumeUrl || '',
            resumeFileName: profile?.resumeFileName || 'Educator_Profile_CV.pdf',
            coverLetter: coverLetter.trim(),
            customAnswers,
          }),
        },
        token
      );

      if (!res?.success) {
        setApplyError(res?.message || 'Could not submit application.');
        return;
      }

      setApplySuccessScore(res.application?.matchResult?.overallScore ?? 85);
      queryClient.invalidateQueries({ queryKey: ['mobile-my-applications'] });
    } catch (err: any) {
      setApplyError(err?.message || 'Network error while submitting application.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <View style={styles.container}>
      {/* Guest Top Bar (shown only when not logged in, since navbar/footer are hidden) */}
      {!isAuthenticated && (
        <View style={styles.guestTopBar}>
          <BrandLogo size={32} showText />
          <TouchableOpacity
            style={styles.guestLoginBtn}
            onPress={() => router.push('/login')}
          >
            <Ionicons name="log-in-outline" size={15} color="#fff" />
            <Text style={styles.guestLoginBtnText}>Job Seeker Login</Text>
          </TouchableOpacity>
        </View>
      )}

      {/* Search & Filter Header */}
      <View style={styles.searchHeader}>
        <View style={styles.searchBox}>
          <Ionicons name="search" size={18} color="#ea580c" />
          <TextInput
            style={styles.searchInput}
            placeholder="Search subject, role, school, city..."
            placeholderTextColor="#94a3b8"
            value={search}
            onChangeText={setSearch}
          />
          {search.length > 0 && (
            <TouchableOpacity onPress={() => setSearch('')}>
              <Ionicons name="close-circle" size={18} color="#94a3b8" />
            </TouchableOpacity>
          )}
        </View>

        {/* Level Filter Pills */}
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.pillRow}>
          {LEVEL_FILTERS.map((lvl) => {
            const active = selectedLevel === lvl.value;
            return (
              <TouchableOpacity
                key={lvl.label}
                onPress={() => setSelectedLevel(lvl.value)}
                style={[styles.filterPill, active && styles.filterPillActive]}
              >
                <Text style={[styles.filterPillText, active && styles.filterPillTextActive]}>
                  {lvl.label}
                </Text>
              </TouchableOpacity>
            );
          })}
        </ScrollView>

        {/* City Filter Pills */}
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.pillRow}>
          {CITY_FILTERS.map((c) => {
            const active = selectedCity === c;
            return (
              <TouchableOpacity
                key={c}
                onPress={() => setSelectedCity(c)}
                style={[styles.cityPill, active && styles.cityPillActive]}
              >
                <Ionicons
                  name="location-outline"
                  size={12}
                  color={active ? '#ea580c' : '#64748b'}
                />
                <Text style={[styles.cityPillText, active && styles.cityPillTextActive]}>{c}</Text>
              </TouchableOpacity>
            );
          })}
        </ScrollView>
      </View>

      {isLoading ? (
        <View style={styles.center}>
          <ActivityIndicator size="large" color="#ea580c" />
          <Text style={styles.loadingText}>Finding verified teaching openings...</Text>
        </View>
      ) : jobs.length === 0 ? (
        <View style={styles.emptyBox}>
          <Ionicons name="briefcase-outline" size={44} color="#cbd5e1" />
          <Text style={styles.emptyTitle}>No matching vacancies found</Text>
          <Text style={styles.emptySub}>Try clearing your search or level filter.</Text>
          <TouchableOpacity
            style={styles.resetBtn}
            onPress={() => {
              setSearch('');
              setSelectedLevel('');
              setSelectedCity('All');
            }}
          >
            <Text style={styles.resetBtnText}>Reset Filters</Text>
          </TouchableOpacity>
        </View>
      ) : (
        <FlatList
          data={jobs}
          keyExtractor={(item) => item.id}
          refreshing={isLoading}
          onRefresh={refetch}
          contentContainerStyle={styles.listContent}
          renderItem={({ item }) => {
            const isApplied = appliedJobIds.has(item.id);
            const logoUri = resolveAssetUrl(item.institution?.logoUrl);

            return (
              <TouchableOpacity
                activeOpacity={0.9}
                onPress={() => setDetailJob(item)}
                style={styles.card}
              >
                <View style={styles.cardHeader}>
                  <View style={styles.instRow}>
                    {logoUri ? (
                      <Image source={{ uri: logoUri }} style={styles.instLogo} />
                    ) : (
                      <View style={styles.instLogoFallback}>
                        <Ionicons name="school" size={18} color="#ea580c" />
                      </View>
                    )}
                    <View style={{ flex: 1 }}>
                      <View style={styles.badgeRow}>
                        <Text style={styles.tag}>
                          {item.teachingLevel} • {item.subject}
                        </Text>
                      </View>
                      <Text style={styles.jobTitle} numberOfLines={1}>
                        {item.title}
                      </Text>
                      <Text style={styles.institutionName} numberOfLines={1}>
                        {item.institution?.name || item.institutionName || 'Verified Institute'} • {item.city}
                      </Text>
                    </View>
                  </View>
                  <View style={styles.salaryBadge}>
                    <Text style={styles.salary}>
                      ₹{item.minSalaryLPA}-{item.maxSalaryLPA}L
                    </Text>
                  </View>
                </View>

                <Text style={styles.description} numberOfLines={2}>
                  {item.description}
                </Text>

                <View style={styles.cardFooter}>
                  <View style={styles.metaRow}>
                    <Ionicons name="time-outline" size={13} color="#64748b" />
                    <Text style={styles.footerInfo}>
                      {item.minExperienceYears}+ Yrs • {item.board}
                    </Text>
                  </View>

                  <TouchableOpacity
                    style={[styles.applyBtn, isApplied && styles.appliedBtn]}
                    onPress={() => openApplyFlow(item)}
                  >
                    <Text style={[styles.applyBtnText, isApplied && styles.appliedBtnText]}>
                      {isApplied ? 'Applied ✓' : 'Quick Apply'}
                    </Text>
                  </TouchableOpacity>
                </View>
              </TouchableOpacity>
            );
          }}
        />
      )}

      {/* JOB DETAIL MODAL */}
      <Modal visible={Boolean(detailJob)} animationType="slide" presentationStyle="pageSheet">
        {detailJob && (
          <View style={styles.modalContainer}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalHeaderTitle}>Vacancy Details</Text>
              <TouchableOpacity onPress={() => setDetailJob(null)} style={styles.modalCloseBtn}>
                <Ionicons name="close" size={22} color="#0f172a" />
              </TouchableOpacity>
            </View>

            <ScrollView contentContainerStyle={styles.modalBody}>
              <Text style={styles.tag}>
                {detailJob.teachingLevel} • {detailJob.board} • {detailJob.employmentType.replace('_', ' ')}
              </Text>
              <Text style={styles.detailTitle}>{detailJob.title}</Text>
              <Text style={styles.detailInst}>
                {detailJob.institution?.name || detailJob.institutionName || 'Verified Institution'} — {detailJob.city}, {detailJob.state}
              </Text>

              <View style={styles.detailStatsGrid}>
                <View style={styles.detailStatBox}>
                  <Text style={styles.detailStatLabel}>Salary</Text>
                  <Text style={styles.detailStatVal}>
                    ₹{detailJob.minSalaryLPA}–{detailJob.maxSalaryLPA} LPA
                  </Text>
                </View>
                <View style={styles.detailStatBox}>
                  <Text style={styles.detailStatLabel}>Experience</Text>
                  <Text style={styles.detailStatVal}>{detailJob.minExperienceYears}+ Years</Text>
                </View>
                <View style={styles.detailStatBox}>
                  <Text style={styles.detailStatLabel}>Openings</Text>
                  <Text style={styles.detailStatVal}>{detailJob.vacanciesCount || 1}</Text>
                </View>
              </View>

              <Text style={styles.detailSectionTitle}>Required Qualification</Text>
              <Text style={styles.detailText}>{detailJob.requiredQualification}</Text>

              <Text style={styles.detailSectionTitle}>Role Overview & Details</Text>
              <Text style={styles.detailText}>{detailJob.description}</Text>

              {detailJob.benefits && detailJob.benefits.length > 0 && (
                <>
                  <Text style={styles.detailSectionTitle}>Policies & Benefits</Text>
                  <View style={styles.benefitWrap}>
                    {detailJob.benefits.map((b, i) => (
                      <View key={i} style={styles.benefitPill}>
                        <Text style={styles.benefitText}>{b}</Text>
                      </View>
                    ))}
                  </View>
                </>
              )}
            </ScrollView>

            <View style={styles.modalFooter}>
              <TouchableOpacity
                style={[
                  styles.modalApplyBtn,
                  appliedJobIds.has(detailJob.id) && styles.appliedBtn,
                ]}
                onPress={() => openApplyFlow(detailJob)}
              >
                <Text
                  style={[
                    styles.modalApplyBtnText,
                    appliedJobIds.has(detailJob.id) && styles.appliedBtnText,
                  ]}
                >
                  {appliedJobIds.has(detailJob.id) ? 'Already Applied ✓' : 'Apply for this Position'}
                </Text>
              </TouchableOpacity>
            </View>
          </View>
        )}
      </Modal>

      {/* APPLY MODAL */}
      <Modal visible={Boolean(applyJob)} animationType="slide" presentationStyle="pageSheet">
        {applyJob && (
          <View style={styles.modalContainer}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalHeaderTitle}>Apply as Job Seeker</Text>
              <TouchableOpacity onPress={() => setApplyJob(null)} style={styles.modalCloseBtn}>
                <Ionicons name="close" size={22} color="#0f172a" />
              </TouchableOpacity>
            </View>

            <ScrollView contentContainerStyle={styles.modalBody} keyboardShouldPersistTaps="handled">
              {applySuccessScore !== null ? (
                <View style={styles.successCard}>
                  <View style={styles.successIcon}>
                    <Ionicons name="checkmark-circle" size={44} color="#059669" />
                  </View>
                  <Text style={styles.successTitle}>Application Submitted!</Text>
                  <Text style={styles.successSub}>
                    Your profile has been sent to {applyJob.institution?.name || 'the institution'}.
                  </Text>
                  <View style={styles.matchPill}>
                    <Text style={styles.matchPillText}>AI Match Score: {applySuccessScore}%</Text>
                  </View>
                  <TouchableOpacity
                    style={styles.modalApplyBtn}
                    onPress={() => {
                      setApplyJob(null);
                      router.push('/(tabs)/applications');
                    }}
                  >
                    <Text style={styles.modalApplyBtnText}>Track My Applications</Text>
                  </TouchableOpacity>
                </View>
              ) : (
                <>
                  <Text style={styles.detailTitle}>{applyJob.title}</Text>
                  <Text style={styles.detailInst}>
                    {applyJob.institution?.name || 'Verified Institute'} • {applyJob.city}
                  </Text>

                  <View style={styles.cvNotice}>
                    <Ionicons name="document-attach-outline" size={18} color="#0284c7" />
                    <Text style={styles.cvNoticeText}>
                      Resume: {profile?.resumeFileName || 'Synced Website Educator Profile'}
                    </Text>
                  </View>

                  {applyError && (
                    <View style={styles.errorBox}>
                      <Ionicons name="alert-circle" size={16} color="#dc2626" />
                      <Text style={styles.errorText}>{applyError}</Text>
                    </View>
                  )}

                  {(applyJob.customQuestions || []).map((q) => (
                    <View key={q.id} style={styles.qBlock}>
                      <Text style={styles.qLabel}>
                        {q.question} {q.required ? '*' : ''}
                      </Text>
                      <TextInput
                        style={styles.qInput}
                        placeholder="Enter your answer..."
                        placeholderTextColor="#94a3b8"
                        value={customAnswers[q.id] || ''}
                        onChangeText={(val) =>
                          setCustomAnswers((prev) => ({ ...prev, [q.id]: val }))
                        }
                      />
                    </View>
                  ))}

                  <Text style={styles.qLabel}>Cover Letter / Teaching Pitch</Text>
                  <TextInput
                    style={styles.coverInput}
                    multiline
                    numberOfLines={4}
                    value={coverLetter}
                    onChangeText={setCoverLetter}
                    placeholder="Highlight your teaching achievements..."
                    placeholderTextColor="#94a3b8"
                  />

                  <TouchableOpacity
                    style={styles.modalApplyBtn}
                    onPress={handleSubmitApplication}
                    disabled={submitting}
                  >
                    {submitting ? (
                      <ActivityIndicator color="#fff" />
                    ) : (
                      <Text style={styles.modalApplyBtnText}>Submit Application</Text>
                    )}
                  </TouchableOpacity>
                </>
              )}
            </ScrollView>
          </View>
        )}
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#FFFDF9' },
  guestTopBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: '#ffffff',
    paddingHorizontal: 14,
    paddingTop: 48,
    paddingBottom: 12,
    borderBottomWidth: 1,
    borderBottomColor: '#f1f5f9',
  },
  guestLoginBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: '#ea580c',
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 999,
  },
  guestLoginBtnText: { color: '#ffffff', fontSize: 12, fontWeight: '800' },
  searchHeader: {
    backgroundColor: '#ffffff',
    paddingTop: 12,
    paddingBottom: 10,
    borderBottomWidth: 1,
    borderBottomColor: '#f1f5f9',
    gap: 10,
  },
  searchBox: {
    marginHorizontal: 14,
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#f8fafc',
    borderRadius: 14,
    paddingHorizontal: 12,
    height: 44,
    borderWidth: 1,
    borderColor: '#e2e8f0',
    gap: 8,
  },
  searchInput: { flex: 1, fontSize: 13, color: '#0f172a' },
  pillRow: { paddingHorizontal: 14, gap: 8 },
  filterPill: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 999,
    backgroundColor: '#f1f5f9',
  },
  filterPillActive: { backgroundColor: '#ea580c' },
  filterPillText: { fontSize: 11, fontWeight: '700', color: '#475569' },
  filterPillTextActive: { color: '#ffffff' },
  cityPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
    backgroundColor: '#ffffff',
    borderWidth: 1,
    borderColor: '#e2e8f0',
  },
  cityPillActive: { backgroundColor: '#FFF3E8', borderColor: '#fdba74' },
  cityPillText: { fontSize: 11, fontWeight: '600', color: '#64748b' },
  cityPillTextActive: { color: '#ea580c', fontWeight: '700' },
  center: { flex: 1, justifyContent: 'center', alignItems: 'center', gap: 10 },
  loadingText: { fontSize: 12, color: '#64748b', fontWeight: '600' },
  emptyBox: { flex: 1, justifyContent: 'center', alignItems: 'center', padding: 24, gap: 8 },
  emptyTitle: { fontSize: 16, fontWeight: '800', color: '#0f172a' },
  emptySub: { fontSize: 12, color: '#64748b' },
  resetBtn: {
    marginTop: 8,
    backgroundColor: '#ea580c',
    paddingHorizontal: 18,
    paddingVertical: 9,
    borderRadius: 999,
  },
  resetBtnText: { color: '#fff', fontSize: 12, fontWeight: '700' },
  listContent: { padding: 14, gap: 12 },
  card: {
    backgroundColor: '#ffffff',
    borderRadius: 18,
    padding: 15,
    borderWidth: 1,
    borderColor: '#e2e8f0',
    shadowColor: '#0f172a',
    shadowOpacity: 0.04,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 4 },
    elevation: 2,
  },
  cardHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    marginBottom: 8,
    gap: 8,
  },
  instRow: { flexDirection: 'row', alignItems: 'center', gap: 10, flex: 1 },
  instLogo: { width: 42, height: 42, borderRadius: 12, backgroundColor: '#f8fafc' },
  instLogoFallback: {
    width: 42,
    height: 42,
    borderRadius: 12,
    backgroundColor: '#FFF3E8',
    alignItems: 'center',
    justifyContent: 'center',
  },
  badgeRow: { flexDirection: 'row', alignItems: 'center' },
  tag: {
    fontSize: 10,
    color: '#ea580c',
    fontWeight: '800',
    textTransform: 'uppercase',
    marginBottom: 2,
  },
  jobTitle: { fontSize: 14, fontWeight: '800', color: '#0f172a' },
  institutionName: { fontSize: 11, color: '#64748b', marginTop: 1 },
  salaryBadge: {
    backgroundColor: '#ecfdf5',
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#a7f3d0',
  },
  salary: { fontSize: 12, fontWeight: '800', color: '#059669' },
  description: { fontSize: 12, color: '#475569', lineHeight: 17, marginVertical: 4 },
  cardFooter: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginTop: 8,
    paddingTop: 10,
    borderTopWidth: 1,
    borderTopColor: '#f1f5f9',
  },
  metaRow: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  footerInfo: { fontSize: 11, color: '#64748b', fontWeight: '600' },
  applyBtn: {
    backgroundColor: '#ea580c',
    paddingHorizontal: 14,
    paddingVertical: 7,
    borderRadius: 10,
  },
  appliedBtn: { backgroundColor: '#dcfce7', borderWidth: 1, borderColor: '#86efac' },
  applyBtnText: { color: '#ffffff', fontSize: 11, fontWeight: '800' },
  appliedBtnText: { color: '#15803d' },
  modalContainer: { flex: 1, backgroundColor: '#ffffff' },
  modalHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 18,
    paddingVertical: 14,
    borderBottomWidth: 1,
    borderBottomColor: '#f1f5f9',
  },
  modalHeaderTitle: { fontSize: 16, fontWeight: '800', color: '#0f172a' },
  modalCloseBtn: { padding: 4 },
  modalBody: { padding: 18, gap: 12, paddingBottom: 36 },
  detailTitle: { fontSize: 20, fontWeight: '900', color: '#0f172a' },
  detailInst: { fontSize: 13, color: '#64748b', fontWeight: '600' },
  detailStatsGrid: { flexDirection: 'row', gap: 10, marginVertical: 6 },
  detailStatBox: {
    flex: 1,
    backgroundColor: '#f8fafc',
    borderRadius: 12,
    padding: 10,
    borderWidth: 1,
    borderColor: '#e2e8f0',
  },
  detailStatLabel: { fontSize: 10, color: '#64748b', fontWeight: '700' },
  detailStatVal: { fontSize: 13, color: '#0f172a', fontWeight: '800', marginTop: 2 },
  detailSectionTitle: { fontSize: 13, fontWeight: '800', color: '#0f172a', marginTop: 6 },
  detailText: { fontSize: 13, color: '#334155', lineHeight: 20 },
  benefitWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  benefitPill: {
    backgroundColor: '#FFF3E8',
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 8,
  },
  benefitText: { fontSize: 11, color: '#c2410c', fontWeight: '700' },
  modalFooter: {
    padding: 16,
    borderTopWidth: 1,
    borderTopColor: '#f1f5f9',
    backgroundColor: '#ffffff',
  },
  modalApplyBtn: {
    backgroundColor: '#ea580c',
    borderRadius: 14,
    height: 48,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 8,
  },
  modalApplyBtnText: { color: '#ffffff', fontSize: 14, fontWeight: '800' },
  cvNotice: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: '#f0f9ff',
    borderWidth: 1,
    borderColor: '#bae6fd',
    padding: 10,
    borderRadius: 12,
  },
  cvNoticeText: { fontSize: 12, color: '#0369a1', fontWeight: '600', flex: 1 },
  qBlock: { gap: 4 },
  qLabel: { fontSize: 12, fontWeight: '700', color: '#334155', marginTop: 4 },
  qInput: {
    backgroundColor: '#f8fafc',
    borderWidth: 1,
    borderColor: '#cbd5e1',
    borderRadius: 10,
    paddingHorizontal: 12,
    height: 42,
    fontSize: 13,
    color: '#0f172a',
  },
  coverInput: {
    backgroundColor: '#f8fafc',
    borderWidth: 1,
    borderColor: '#cbd5e1',
    borderRadius: 12,
    padding: 12,
    fontSize: 13,
    minHeight: 100,
    textAlignVertical: 'top',
    color: '#0f172a',
  },
  errorBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: '#fef2f2',
    borderWidth: 1,
    borderColor: '#fecaca',
    padding: 10,
    borderRadius: 10,
  },
  errorText: { fontSize: 12, color: '#b91c1c', fontWeight: '600', flex: 1 },
  successCard: { alignItems: 'center', paddingVertical: 24, gap: 10 },
  successIcon: {
    width: 72,
    height: 72,
    borderRadius: 36,
    backgroundColor: '#ecfdf5',
    alignItems: 'center',
    justifyContent: 'center',
  },
  successTitle: { fontSize: 20, fontWeight: '900', color: '#0f172a' },
  successSub: { fontSize: 13, color: '#64748b', textAlign: 'center' },
  matchPill: {
    backgroundColor: '#dcfce7',
    paddingHorizontal: 14,
    paddingVertical: 6,
    borderRadius: 999,
    marginVertical: 4,
  },
  matchPillText: { fontSize: 13, fontWeight: '800', color: '#15803d' },
});

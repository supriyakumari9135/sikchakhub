import React, { useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  ScrollView,
  Modal,
  TextInput,
  ActivityIndicator,
  Alert,
} from 'react-native';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useAuth } from '../../src/context/AuthContext';

export default function MobileProfileScreen() {
  const router = useRouter();
  const { user, profile, isAuthenticated, isLoading, updateProfile, logout } = useAuth();

  const [editOpen, setEditOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [headline, setHeadline] = useState('');
  const [currentCity, setCurrentCity] = useState('');
  const [expectedSalaryLPA, setExpectedSalaryLPA] = useState('');
  const [noticePeriodDays, setNoticePeriodDays] = useState('');

  if (isLoading) {
    return (
      <View style={styles.center}>
        <ActivityIndicator size="large" color="#ea580c" />
      </View>
    );
  }

  if (!isAuthenticated || !user) {
    return (
      <View style={styles.authGate}>
        <View style={styles.authIconWrap}>
          <Ionicons name="person-circle-outline" size={44} color="#ea580c" />
        </View>
        <Text style={styles.authTitle}>Job Seeker Account</Text>
        <Text style={styles.authSub}>
          Log in with the exact same SikchaKhub website Job Seeker email & password to sync your CV, saved profile, and applications.
        </Text>
        <TouchableOpacity style={styles.loginBtn} onPress={() => router.push('/login')}>
          <Text style={styles.loginBtnText}>Login / Sign Up as Job Seeker</Text>
        </TouchableOpacity>
      </View>
    );
  }

  const initials = user.fullName
    ? user.fullName
        .split(' ')
        .map((n) => n[0])
        .slice(0, 2)
        .join('')
        .toUpperCase()
    : 'JS';

  const openEditModal = () => {
    setHeadline(profile?.headline || '');
    setCurrentCity(profile?.currentCity || '');
    setExpectedSalaryLPA(profile?.expectedSalaryLPA != null ? String(profile.expectedSalaryLPA) : '');
    setNoticePeriodDays(profile?.noticePeriodDays != null ? String(profile.noticePeriodDays) : '30');
    setEditOpen(true);
  };

  const handleSaveProfile = async () => {
    setSaving(true);
    const res = await updateProfile({
      headline: headline.trim(),
      currentCity: currentCity.trim(),
      expectedSalaryLPA: expectedSalaryLPA ? Number(expectedSalaryLPA) : undefined,
      noticePeriodDays: noticePeriodDays ? Number(noticePeriodDays) : 30,
    });
    setSaving(false);
    if (res.success) {
      setEditOpen(false);
    } else {
      Alert.alert('Update Failed', res.message || 'Could not update profile.');
    }
  };

  const handleLogout = () => {
    Alert.alert('Logout', 'Sign out of your Job Seeker account on this device?', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Logout',
        style: 'destructive',
        onPress: async () => {
          await logout();
        },
      },
    ]);
  };

  return (
    <ScrollView style={styles.container} contentContainerStyle={styles.content}>
      {/* Profile Header */}
      <View style={styles.profileCard}>
        <View style={styles.avatar}>
          <Text style={styles.avatarText}>{initials}</Text>
        </View>
        <Text style={styles.name}>{user.fullName}</Text>
        <Text style={styles.headline}>
          {profile?.headline ||
            `${profile?.subjects?.[0] || 'Educator'} • ${profile?.teachingLevels?.[0] || 'Faculty'}`}
        </Text>
        <Text style={styles.city}>
          {profile?.currentCity || 'India'} • {profile?.highestQualification || 'Verified Educator'}
        </Text>

        <View style={styles.verifiedBadge}>
          <Ionicons
            name={user.isVerified ? 'checkmark-circle' : 'time-outline'}
            size={13}
            color={user.isVerified ? '#059669' : '#d97706'}
          />
          <Text
            style={[
              styles.verifiedText,
              { color: user.isVerified ? '#059669' : '#d97706' },
            ]}
          >
            {user.isVerified ? 'Verified Job Seeker' : 'Verification Pending'}
          </Text>
        </View>
      </View>

      {/* Stats */}
      <View style={styles.statsRow}>
        <View style={styles.statBox}>
          <Text style={styles.statValue}>{profile?.profileCompletionScore ?? 85}%</Text>
          <Text style={styles.statLabel}>Profile Score</Text>
        </View>
        <View style={styles.statBox}>
          <Text style={styles.statValue}>{profile?.experienceYears ?? 0} Yrs</Text>
          <Text style={styles.statLabel}>Teaching Exp</Text>
        </View>
        <View style={styles.statBox}>
          <Text style={styles.statValue}>
            {profile?.expectedSalaryLPA ? `₹${profile.expectedSalaryLPA}L` : 'Negotiable'}
          </Text>
          <Text style={styles.statLabel}>Expected CTC</Text>
        </View>
      </View>

      {/* Educator Credentials */}
      <View style={styles.card}>
        <View style={styles.cardTopRow}>
          <Text style={styles.sectionHeader}>Educator Credentials</Text>
          <TouchableOpacity onPress={openEditModal}>
            <Text style={styles.editLink}>Edit</Text>
          </TouchableOpacity>
        </View>

        <View style={styles.row}>
          <Text style={styles.label}>Email</Text>
          <Text style={styles.val}>{user.email}</Text>
        </View>
        <View style={styles.row}>
          <Text style={styles.label}>Primary Subjects</Text>
          <Text style={styles.val}>{profile?.subjects?.join(', ') || 'Not set'}</Text>
        </View>
        <View style={styles.row}>
          <Text style={styles.label}>Target Boards</Text>
          <Text style={styles.val}>{profile?.boards?.join(', ') || 'CBSE'}</Text>
        </View>
        <View style={styles.row}>
          <Text style={styles.label}>Notice Period</Text>
          <Text style={styles.val}>{profile?.noticePeriodDays ?? 30} Days</Text>
        </View>
        <View style={styles.row}>
          <Text style={styles.label}>Resume / CV</Text>
          <Text style={styles.val}>{profile?.resumeFileName || 'Synced on Web'}</Text>
        </View>
        <View style={[styles.row, { borderBottomWidth: 0 }]}>
          <Text style={styles.label}>Relocation</Text>
          <Text style={styles.val}>{profile?.isWillingToRelocate ? 'Open across India' : 'Local only'}</Text>
        </View>
      </View>

      <TouchableOpacity style={styles.logoutBtn} onPress={handleLogout}>
        <Ionicons name="log-out-outline" size={16} color="#dc2626" />
        <Text style={styles.logoutText}>Logout</Text>
      </TouchableOpacity>

      {/* Edit Profile Modal */}
      <Modal visible={editOpen} animationType="slide" presentationStyle="pageSheet">
        <View style={styles.modalWrap}>
          <View style={styles.modalHeader}>
            <Text style={styles.modalTitle}>Update Job Seeker Profile</Text>
            <TouchableOpacity onPress={() => setEditOpen(false)}>
              <Ionicons name="close" size={22} color="#0f172a" />
            </TouchableOpacity>
          </View>
          <ScrollView contentContainerStyle={styles.modalBody}>
            <Text style={styles.inputLabel}>Headline</Text>
            <TextInput
              style={styles.input}
              value={headline}
              onChangeText={setHeadline}
              placeholder="e.g. Senior Physics Faculty | JEE/NEET"
            />
            <Text style={styles.inputLabel}>Current City</Text>
            <TextInput
              style={styles.input}
              value={currentCity}
              onChangeText={setCurrentCity}
              placeholder="e.g. Kota"
            />
            <Text style={styles.inputLabel}>Expected Salary (LPA)</Text>
            <TextInput
              style={styles.input}
              value={expectedSalaryLPA}
              onChangeText={setExpectedSalaryLPA}
              keyboardType="numeric"
              placeholder="e.g. 12"
            />
            <Text style={styles.inputLabel}>Notice Period (Days)</Text>
            <TextInput
              style={styles.input}
              value={noticePeriodDays}
              onChangeText={setNoticePeriodDays}
              keyboardType="numeric"
              placeholder="e.g. 30"
            />
            <TouchableOpacity style={styles.saveBtn} onPress={handleSaveProfile} disabled={saving}>
              {saving ? (
                <ActivityIndicator color="#fff" />
              ) : (
                <Text style={styles.saveBtnText}>Save Changes</Text>
              )}
            </TouchableOpacity>
          </ScrollView>
        </View>
      </Modal>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#FFFDF9' },
  center: { flex: 1, justifyContent: 'center', alignItems: 'center', backgroundColor: '#FFFDF9' },
  content: { padding: 16, gap: 14, paddingBottom: 32 },
  profileCard: {
    backgroundColor: '#ffffff',
    borderRadius: 18,
    padding: 18,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: '#e2e8f0',
    gap: 5,
  },
  avatar: {
    width: 68,
    height: 68,
    borderRadius: 34,
    backgroundColor: '#ea580c',
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: 4,
  },
  avatarText: { color: '#ffffff', fontSize: 22, fontWeight: '900' },
  name: { fontSize: 18, fontWeight: '900', color: '#0f172a' },
  headline: { fontSize: 12, color: '#475569', textAlign: 'center', paddingHorizontal: 10 },
  city: { fontSize: 11, color: '#94a3b8' },
  verifiedBadge: {
    marginTop: 6,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: '#f8fafc',
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: '#e2e8f0',
  },
  verifiedText: { fontSize: 11, fontWeight: '700' },
  statsRow: { flexDirection: 'row', gap: 10 },
  statBox: {
    flex: 1,
    backgroundColor: '#ffffff',
    borderRadius: 14,
    padding: 12,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: '#e2e8f0',
  },
  statValue: { fontSize: 15, fontWeight: '900', color: '#ea580c' },
  statLabel: { fontSize: 10, color: '#64748b', marginTop: 2, fontWeight: '600' },
  card: {
    backgroundColor: '#ffffff',
    borderRadius: 16,
    padding: 15,
    borderWidth: 1,
    borderColor: '#e2e8f0',
    gap: 8,
  },
  cardTopRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 4 },
  sectionHeader: { fontSize: 12, fontWeight: '800', color: '#0f172a', textTransform: 'uppercase' },
  editLink: { fontSize: 12, fontWeight: '800', color: '#ea580c' },
  row: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingVertical: 6,
    borderBottomWidth: 1,
    borderBottomColor: '#f1f5f9',
    gap: 10,
  },
  label: { fontSize: 12, color: '#64748b' },
  val: { fontSize: 12, fontWeight: '700', color: '#1e293b', flex: 1, textAlign: 'right' },
  logoutBtn: {
    backgroundColor: '#fee2e2',
    borderRadius: 14,
    paddingVertical: 13,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    marginTop: 4,
  },
  logoutText: { color: '#dc2626', fontWeight: '800', fontSize: 13 },
  authGate: { flex: 1, justifyContent: 'center', alignItems: 'center', padding: 28, backgroundColor: '#FFFDF9', gap: 10 },
  authIconWrap: { width: 72, height: 72, borderRadius: 22, backgroundColor: '#FFF3E8', alignItems: 'center', justifyContent: 'center', marginBottom: 4 },
  authTitle: { fontSize: 20, fontWeight: '900', color: '#0f172a' },
  authSub: { fontSize: 12, color: '#64748b', textAlign: 'center', lineHeight: 18 },
  loginBtn: { marginTop: 8, backgroundColor: '#ea580c', paddingHorizontal: 22, paddingVertical: 13, borderRadius: 14 },
  loginBtnText: { color: '#ffffff', fontSize: 13, fontWeight: '800' },
  modalWrap: { flex: 1, backgroundColor: '#ffffff' },
  modalHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', padding: 16, borderBottomWidth: 1, borderBottomColor: '#f1f5f9' },
  modalTitle: { fontSize: 16, fontWeight: '800', color: '#0f172a' },
  modalBody: { padding: 16, gap: 10 },
  inputLabel: { fontSize: 12, fontWeight: '700', color: '#334155' },
  input: { backgroundColor: '#f8fafc', borderWidth: 1, borderColor: '#cbd5e1', borderRadius: 10, paddingHorizontal: 12, height: 44, fontSize: 13, color: '#0f172a' },
  saveBtn: { marginTop: 12, backgroundColor: '#ea580c', borderRadius: 12, height: 46, alignItems: 'center', justifyContent: 'center' },
  saveBtnText: { color: '#fff', fontSize: 14, fontWeight: '800' },
});

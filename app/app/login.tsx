import React, { useState } from 'react';
import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  ScrollView,
  StyleSheet,
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  Image,
} from 'react-native';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useAuth } from '../src/context/AuthContext';

const TEACHING_LEVELS = [
  { label: 'PRT (1-5)', value: 'PRT' },
  { label: 'TGT (6-10)', value: 'TGT' },
  { label: 'PGT (11-12)', value: 'PGT' },
  { label: 'JEE Faculty', value: 'COACHING_JEE' },
  { label: 'NEET Faculty', value: 'COACHING_NEET' },
  { label: 'JEE/NEET Faculty', value: 'COACHING_JEE_NEET' },
];

export default function JobSeekerLoginScreen() {
  const router = useRouter();
  const { login, register, verifyEmailOtp, resendEmailOtp } = useAuth();

  const [mode, setMode] = useState<'LOGIN' | 'REGISTER'>('LOGIN');
  const [step, setStep] = useState<'AUTH' | 'OTP'>('AUTH');

  // Login / Common fields
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);

  // Register-only fields (Job Seeker)
  const [fullName, setFullName] = useState('');
  const [phone, setPhone] = useState('');
  const [city, setCity] = useState('');
  const [subject, setSubject] = useState('Physics');
  const [teachingLevel, setTeachingLevel] = useState('PGT');
  const [experienceYears, setExperienceYears] = useState('2');

  // OTP state
  const [otpCode, setOtpCode] = useState('');

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const handleLogin = async () => {
    setError(null);
    setNotice(null);
    if (!email.trim() || !password) {
      setError('Please enter your email and password.');
      return;
    }

    setLoading(true);
    const res = await login(email, password);
    setLoading(false);

    if (!res.success) {
      setError(res.message || 'Sign in failed.');
      return;
    }

    if (res.needsVerification) {
      setStep('OTP');
      setNotice('Please verify your email OTP to unlock job applications.');
      return;
    }

    router.replace('/(tabs)');
  };

  const handleRegister = async () => {
    setError(null);
    setNotice(null);

    if (!fullName.trim() || !email.trim() || !phone.trim() || !city.trim() || password.length < 6) {
      setError('Please fill all required fields (password min 6 characters).');
      return;
    }

    setLoading(true);
    const res = await register({
      fullName,
      email,
      phone,
      password,
      city,
      subject,
      teachingLevel,
      experienceYears: Number(experienceYears) || 0,
    });
    setLoading(false);

    if (!res.success) {
      setError(res.message || 'Registration failed.');
      return;
    }

    if (res.needsVerification) {
      setStep('OTP');
      setNotice('Account created! Enter the 6-digit OTP sent to your email.');
      return;
    }

    router.replace('/(tabs)');
  };

  const handleVerifyOtp = async () => {
    setError(null);
    if (otpCode.trim().length < 4) {
      setError('Enter the verification code from your email.');
      return;
    }
    setLoading(true);
    const res = await verifyEmailOtp(otpCode);
    setLoading(false);
    if (res.success) {
      router.replace('/(tabs)');
    } else {
      setError(res.message || 'Invalid OTP code.');
    }
  };

  const handleResendOtp = async () => {
    setError(null);
    setLoading(true);
    const res = await resendEmailOtp();
    setLoading(false);
    if (res.success) {
      setNotice(res.message || 'Verification OTP resent to your email.');
    } else {
      setError(res.message || 'Could not resend OTP.');
    }
  };

  return (
    <SafeAreaView style={styles.safeArea}>
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        style={{ flex: 1 }}
      >
        <ScrollView
          contentContainerStyle={styles.scrollContent}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          {/* Top bar */}
          <View style={styles.topBar}>
            <TouchableOpacity onPress={() => router.back()} style={styles.closeBtn}>
              <Ionicons name="arrow-back" size={20} color="#0f172a" />
              <Text style={styles.closeText}>Explore Jobs</Text>
            </TouchableOpacity>
            <View style={styles.roleBadge}>
              <Ionicons name="school" size={13} color="#ea580c" />
              <Text style={styles.roleBadgeText}>Job Seeker Portal</Text>
            </View>
          </View>

          {/* Brand Header */}
          <View style={styles.brandHeader}>
            <Image source={require('../assets/logo.jpeg')} style={styles.logo} />
            <Text style={styles.brandTitle}>SikchaKhub.Ai</Text>
            <Text style={styles.brandSubtitle}>
              Use your same SikchaKhub website Job Seeker login to find & apply for teaching jobs
            </Text>
          </View>

          {/* Main Auth Card */}
          <View style={styles.card}>
            {step === 'OTP' ? (
              <View style={styles.formGap}>
                <View style={styles.otpIconWrap}>
                  <Ionicons name="mail-open-outline" size={28} color="#ea580c" />
                </View>
                <Text style={styles.cardTitle}>Verify Your Email</Text>
                <Text style={styles.cardSub}>
                  Enter the verification OTP sent to {email}
                </Text>

                {error && (
                  <View style={styles.errorBox}>
                    <Ionicons name="alert-circle" size={16} color="#dc2626" />
                    <Text style={styles.errorText}>{error}</Text>
                  </View>
                )}
                {notice && (
                  <View style={styles.noticeBox}>
                    <Ionicons name="checkmark-circle" size={16} color="#059669" />
                    <Text style={styles.noticeText}>{notice}</Text>
                  </View>
                )}

                <TextInput
                  style={styles.otpInput}
                  placeholder="Enter 6-digit OTP"
                  placeholderTextColor="#94a3b8"
                  keyboardType="number-pad"
                  maxLength={6}
                  value={otpCode}
                  onChangeText={setOtpCode}
                />

                <TouchableOpacity
                  style={styles.primaryBtn}
                  onPress={handleVerifyOtp}
                  disabled={loading}
                >
                  {loading ? (
                    <ActivityIndicator color="#fff" />
                  ) : (
                    <Text style={styles.primaryBtnText}>Verify & Continue</Text>
                  )}
                </TouchableOpacity>

                <View style={styles.otpFooterRow}>
                  <TouchableOpacity onPress={handleResendOtp} disabled={loading}>
                    <Text style={styles.linkText}>Resend OTP</Text>
                  </TouchableOpacity>
                  <TouchableOpacity onPress={() => router.replace('/(tabs)')}>
                    <Text style={styles.skipText}>Verify Later</Text>
                  </TouchableOpacity>
                </View>
              </View>
            ) : (
              <>
                {/* Login / Sign Up Switcher */}
                <View style={styles.tabRow}>
                  <TouchableOpacity
                    style={[styles.tabBtn, mode === 'LOGIN' && styles.tabBtnActive]}
                    onPress={() => {
                      setMode('LOGIN');
                      setError(null);
                    }}
                  >
                    <Text style={[styles.tabText, mode === 'LOGIN' && styles.tabTextActive]}>
                      Job Seeker Login
                    </Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    style={[styles.tabBtn, mode === 'REGISTER' && styles.tabBtnActive]}
                    onPress={() => {
                      setMode('REGISTER');
                      setError(null);
                    }}
                  >
                    <Text style={[styles.tabText, mode === 'REGISTER' && styles.tabTextActive]}>
                      Create Account
                    </Text>
                  </TouchableOpacity>
                </View>

                <Text style={styles.cardTitle}>
                  {mode === 'LOGIN' ? 'Welcome Back, Educator' : 'Join as a Job Seeker'}
                </Text>
                <Text style={styles.cardSub}>
                  {mode === 'LOGIN'
                    ? 'Sign in with your website Job Seeker credentials.'
                    : 'Create your educator profile to apply across India.'}
                </Text>

                {error && (
                  <View style={styles.errorBox}>
                    <Ionicons name="alert-circle" size={16} color="#dc2626" />
                    <Text style={styles.errorText}>{error}</Text>
                  </View>
                )}

                {mode === 'REGISTER' && (
                  <>
                    <Text style={styles.label}>Full Name *</Text>
                    <View style={styles.inputWrap}>
                      <Ionicons name="person-outline" size={17} color="#64748b" />
                      <TextInput
                        style={styles.input}
                        placeholder="e.g. Dr. Priya Sharma"
                        placeholderTextColor="#94a3b8"
                        value={fullName}
                        onChangeText={setFullName}
                      />
                    </View>
                  </>
                )}

                <Text style={styles.label}>Email Address *</Text>
                <View style={styles.inputWrap}>
                  <Ionicons name="mail-outline" size={17} color="#64748b" />
                  <TextInput
                    style={styles.input}
                    placeholder="educator@gmail.com"
                    placeholderTextColor="#94a3b8"
                    keyboardType="email-address"
                    autoCapitalize="none"
                    value={email}
                    onChangeText={setEmail}
                  />
                </View>

                {mode === 'REGISTER' && (
                  <>
                    <Text style={styles.label}>Mobile Number *</Text>
                    <View style={styles.inputWrap}>
                      <Ionicons name="call-outline" size={17} color="#64748b" />
                      <TextInput
                        style={styles.input}
                        placeholder="10-digit mobile number"
                        placeholderTextColor="#94a3b8"
                        keyboardType="phone-pad"
                        value={phone}
                        onChangeText={setPhone}
                      />
                    </View>

                    <View style={styles.rowTwo}>
                      <View style={{ flex: 1 }}>
                        <Text style={styles.label}>Current City *</Text>
                        <View style={styles.inputWrap}>
                          <Ionicons name="location-outline" size={16} color="#64748b" />
                          <TextInput
                            style={styles.input}
                            placeholder="e.g. Kota"
                            placeholderTextColor="#94a3b8"
                            value={city}
                            onChangeText={setCity}
                          />
                        </View>
                      </View>
                      <View style={{ flex: 1 }}>
                        <Text style={styles.label}>Exp (Years) *</Text>
                        <View style={styles.inputWrap}>
                          <Ionicons name="briefcase-outline" size={16} color="#64748b" />
                          <TextInput
                            style={styles.input}
                            placeholder="e.g. 3"
                            placeholderTextColor="#94a3b8"
                            keyboardType="number-pad"
                            value={experienceYears}
                            onChangeText={setExperienceYears}
                          />
                        </View>
                      </View>
                    </View>

                    <Text style={styles.label}>Primary Teaching Subject *</Text>
                    <View style={styles.inputWrap}>
                      <Ionicons name="book-outline" size={17} color="#64748b" />
                      <TextInput
                        style={styles.input}
                        placeholder="e.g. Physics, Zoology, Mathematics"
                        placeholderTextColor="#94a3b8"
                        value={subject}
                        onChangeText={setSubject}
                      />
                    </View>

                    <Text style={styles.label}>Teaching Level *</Text>
                    <View style={styles.chipGrid}>
                      {TEACHING_LEVELS.map((lvl) => {
                        const active = teachingLevel === lvl.value;
                        return (
                          <TouchableOpacity
                            key={lvl.value}
                            onPress={() => setTeachingLevel(lvl.value)}
                            style={[styles.levelChip, active && styles.levelChipActive]}
                          >
                            <Text style={[styles.levelChipText, active && styles.levelChipTextActive]}>
                              {lvl.label}
                            </Text>
                          </TouchableOpacity>
                        );
                      })}
                    </View>
                  </>
                )}

                <Text style={styles.label}>Password *</Text>
                <View style={styles.inputWrap}>
                  <Ionicons name="lock-closed-outline" size={17} color="#64748b" />
                  <TextInput
                    style={styles.input}
                    placeholder="Enter your password"
                    placeholderTextColor="#94a3b8"
                    secureTextEntry={!showPassword}
                    value={password}
                    onChangeText={setPassword}
                  />
                  <TouchableOpacity onPress={() => setShowPassword(!showPassword)}>
                    <Ionicons
                      name={showPassword ? 'eye-off-outline' : 'eye-outline'}
                      size={18}
                      color="#64748b"
                    />
                  </TouchableOpacity>
                </View>

                <TouchableOpacity
                  style={styles.primaryBtn}
                  onPress={mode === 'LOGIN' ? handleLogin : handleRegister}
                  disabled={loading}
                >
                  {loading ? (
                    <ActivityIndicator color="#fff" />
                  ) : (
                    <>
                      <Text style={styles.primaryBtnText}>
                        {mode === 'LOGIN' ? 'Login as Job Seeker' : 'Sign Up as Job Seeker'}
                      </Text>
                      <Ionicons name="arrow-forward" size={17} color="#fff" />
                    </>
                  )}
                </TouchableOpacity>

                <View style={styles.securityNote}>
                  <Ionicons name="shield-checkmark" size={14} color="#059669" />
                  <Text style={styles.securityText}>
                    Job Seeker Only App • Synced with SikchaKhub.Ai Web Account
                  </Text>
                </View>
              </>
            )}
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: '#FFFDF9' },
  scrollContent: { padding: 18, paddingBottom: 40 },
  topBar: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 14,
  },
  closeBtn: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingVertical: 6 },
  closeText: { fontSize: 13, fontWeight: '700', color: '#0f172a' },
  roleBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: '#FFF3E8',
    borderColor: '#fed7aa',
    borderWidth: 1,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
  },
  roleBadgeText: { fontSize: 11, fontWeight: '700', color: '#ea580c' },
  brandHeader: { alignItems: 'center', marginBottom: 18 },
  logo: { width: 58, height: 58, borderRadius: 16, marginBottom: 8 },
  brandTitle: { fontSize: 22, fontWeight: '900', color: '#0f172a' },
  brandSubtitle: {
    fontSize: 12,
    color: '#64748b',
    textAlign: 'center',
    marginTop: 4,
    paddingHorizontal: 14,
    lineHeight: 17,
  },
  card: {
    backgroundColor: '#ffffff',
    borderRadius: 22,
    padding: 18,
    borderWidth: 1,
    borderColor: '#f1f5f9',
    shadowColor: '#0f172a',
    shadowOpacity: 0.06,
    shadowRadius: 16,
    shadowOffset: { width: 0, height: 6 },
    elevation: 3,
  },
  tabRow: {
    flexDirection: 'row',
    backgroundColor: '#f1f5f9',
    borderRadius: 14,
    padding: 4,
    marginBottom: 16,
  },
  tabBtn: { flex: 1, paddingVertical: 9, borderRadius: 11, alignItems: 'center' },
  tabBtnActive: {
    backgroundColor: '#ea580c',
    shadowColor: '#ea580c',
    shadowOpacity: 0.25,
    shadowRadius: 6,
    elevation: 2,
  },
  tabText: { fontSize: 12, fontWeight: '700', color: '#64748b' },
  tabTextActive: { color: '#ffffff' },
  cardTitle: { fontSize: 18, fontWeight: '800', color: '#0f172a' },
  cardSub: { fontSize: 12, color: '#64748b', marginTop: 2, marginBottom: 14 },
  label: { fontSize: 12, fontWeight: '700', color: '#334155', marginBottom: 6, marginTop: 8 },
  inputWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#f8fafc',
    borderWidth: 1,
    borderColor: '#e2e8f0',
    borderRadius: 12,
    paddingHorizontal: 12,
    height: 46,
    gap: 8,
  },
  input: { flex: 1, fontSize: 13, color: '#0f172a' },
  rowTwo: { flexDirection: 'row', gap: 10 },
  chipGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 2, marginBottom: 4 },
  levelChip: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 10,
    backgroundColor: '#f8fafc',
    borderWidth: 1,
    borderColor: '#e2e8f0',
  },
  levelChipActive: { backgroundColor: '#FFF3E8', borderColor: '#ea580c' },
  levelChipText: { fontSize: 11, fontWeight: '600', color: '#475569' },
  levelChipTextActive: { color: '#ea580c', fontWeight: '700' },
  primaryBtn: {
    marginTop: 18,
    backgroundColor: '#ea580c',
    borderRadius: 14,
    height: 48,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    shadowColor: '#ea580c',
    shadowOpacity: 0.3,
    shadowRadius: 10,
    elevation: 3,
  },
  primaryBtnText: { color: '#ffffff', fontSize: 14, fontWeight: '800' },
  errorBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: '#fef2f2',
    borderWidth: 1,
    borderColor: '#fecaca',
    padding: 10,
    borderRadius: 12,
    marginBottom: 8,
  },
  errorText: { flex: 1, fontSize: 12, color: '#b91c1c', fontWeight: '600' },
  noticeBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: '#ecfdf5',
    borderWidth: 1,
    borderColor: '#a7f3d0',
    padding: 10,
    borderRadius: 12,
    marginBottom: 8,
  },
  noticeText: { flex: 1, fontSize: 12, color: '#047857', fontWeight: '600' },
  securityNote: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    marginTop: 14,
  },
  securityText: { fontSize: 11, color: '#64748b', fontWeight: '600' },
  formGap: { gap: 8 },
  otpIconWrap: {
    width: 54,
    height: 54,
    borderRadius: 16,
    backgroundColor: '#FFF3E8',
    alignItems: 'center',
    justifyContent: 'center',
    alignSelf: 'center',
    marginBottom: 6,
  },
  otpInput: {
    backgroundColor: '#f8fafc',
    borderWidth: 1,
    borderColor: '#cbd5e1',
    borderRadius: 12,
    height: 50,
    textAlign: 'center',
    fontSize: 20,
    fontWeight: '800',
    letterSpacing: 6,
    color: '#0f172a',
  },
  otpFooterRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginTop: 12,
    paddingHorizontal: 4,
  },
  linkText: { fontSize: 12, fontWeight: '700', color: '#ea580c' },
  skipText: { fontSize: 12, fontWeight: '600', color: '#64748b' },
});

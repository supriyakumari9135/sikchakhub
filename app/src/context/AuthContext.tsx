import React, { createContext, useContext, useEffect, useState } from 'react';
import { Platform } from 'react-native';
import * as SecureStore from 'expo-secure-store';
import { TeacherProfile, User } from '../types';
import { fetchFromApi, setApiAuthToken } from '../api/client';

const TOKEN_KEY = 'sikchakhub_jobseeker_token';
const USER_KEY = 'sikchakhub_jobseeker_user';
const PROFILE_KEY = 'sikchakhub_jobseeker_profile';

async function saveItem(key: string, value: string | null) {
  try {
    if (Platform.OS === 'web') {
      if (value === null) localStorage.removeItem(key);
      else localStorage.setItem(key, value);
      return;
    }
    if (value === null) await SecureStore.deleteItemAsync(key);
    else await SecureStore.setItemAsync(key, value);
  } catch (e) {
    console.warn('Storage error:', e);
  }
}

async function getItem(key: string): Promise<string | null> {
  try {
    if (Platform.OS === 'web') {
      return localStorage.getItem(key);
    }
    return await SecureStore.getItemAsync(key);
  } catch {
    return null;
  }
}

export interface JobSeekerRegisterPayload {
  fullName: string;
  email: string;
  phone: string;
  password: string;
  city: string;
  subject: string;
  teachingLevel: string;
  experienceYears: number;
  highestQualification?: string;
}

interface AuthContextValue {
  user: User | null;
  profile: TeacherProfile | null;
  token: string | null;
  isLoading: boolean;
  isAuthenticated: boolean;
  login: (email: string, password: string) => Promise<{ success: boolean; message?: string; needsVerification?: boolean }>;
  register: (payload: JobSeekerRegisterPayload) => Promise<{ success: boolean; message?: string; needsVerification?: boolean }>;
  verifyEmailOtp: (otp: string) => Promise<{ success: boolean; message?: string }>;
  resendEmailOtp: () => Promise<{ success: boolean; message?: string }>;
  refreshMe: () => Promise<void>;
  updateProfile: (data: Partial<TeacherProfile>) => Promise<{ success: boolean; message?: string }>;
  logout: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [token, setToken] = useState<string | null>(null);
  const [user, setUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<TeacherProfile | null>(null);
  const [isLoading, setIsLoading] = useState(true);

  const persistSession = async (
    newToken: string,
    newUser: User,
    newProfile?: TeacherProfile | null
  ) => {
    setApiAuthToken(newToken);
    setToken(newToken);
    setUser(newUser);
    setProfile(newProfile || null);
    await saveItem(TOKEN_KEY, newToken);
    await saveItem(USER_KEY, JSON.stringify(newUser));
    await saveItem(PROFILE_KEY, newProfile ? JSON.stringify(newProfile) : null);
  };

  const clearSession = async () => {
    setApiAuthToken(null);
    setToken(null);
    setUser(null);
    setProfile(null);
    await saveItem(TOKEN_KEY, null);
    await saveItem(USER_KEY, null);
    await saveItem(PROFILE_KEY, null);
  };

  useEffect(() => {
    (async () => {
      try {
        const storedToken = await getItem(TOKEN_KEY);
        const storedUser = await getItem(USER_KEY);
        const storedProfile = await getItem(PROFILE_KEY);

        if (storedToken) {
          setApiAuthToken(storedToken);
          setToken(storedToken);
          if (storedUser) {
            const parsedUser: User = JSON.parse(storedUser);
            if (parsedUser.role === 'TEACHER') {
              setUser(parsedUser);
            }
          }
          if (storedProfile) {
            setProfile(JSON.parse(storedProfile));
          }

          // Verify token with backend /auth/me
          const meRes = await fetchFromApi('/auth/me', {}, storedToken);
          if (meRes?.success && meRes?.user) {
            if (meRes.user.role !== 'TEACHER') {
              await clearSession();
            } else {
              await persistSession(storedToken, meRes.user, meRes.profile || null);
            }
          } else if (meRes?.message?.toLowerCase().includes('unauthorized') || meRes?.message?.toLowerCase().includes('token')) {
            await clearSession();
          }
        }
      } catch (err) {
        console.warn('Mobile session restore warning:', err);
      } finally {
        setIsLoading(false);
      }
    })();
  }, []);

  const refreshMe = async () => {
    if (!token) return;
    const meRes = await fetchFromApi('/auth/me', {}, token);
    if (meRes?.success && meRes?.user && meRes.user.role === 'TEACHER') {
      await persistSession(token, meRes.user, meRes.profile || null);
    }
  };

  const login = async (email: string, password: string) => {
    try {
      const data = await fetchFromApi('/auth/login', {
        method: 'POST',
        body: JSON.stringify({
          email: email.trim().toLowerCase(),
          password,
          expectedRole: 'TEACHER',
        }),
      });

      if (!data?.success || !data?.token || !data?.user) {
        return {
          success: false,
          message: data?.message || 'Invalid email or password.',
        };
      }

      // Strict Job Seeker (TEACHER) enforcement in the mobile app
      if (data.user.role !== 'TEACHER') {
        return {
          success: false,
          message:
            'This mobile app is exclusively for Job Seekers (Educators). Please use the SikchaKhub website for Institution or Admin portals.',
        };
      }

      await persistSession(data.token, data.user, data.profile || null);

      const needsVerification =
        data.user.isVerified === false ||
        (data.user.verificationStatus && data.user.verificationStatus !== 'FULLY_VERIFIED');

      return { success: true, needsVerification: Boolean(needsVerification) };
    } catch (err: any) {
      return { success: false, message: err?.message || 'Unable to connect to server.' };
    }
  };

  const register = async (payload: JobSeekerRegisterPayload) => {
    try {
      const data = await fetchFromApi('/auth/register', {
        method: 'POST',
        body: JSON.stringify({
          role: 'TEACHER',
          fullName: payload.fullName.trim(),
          email: payload.email.trim().toLowerCase(),
          phone: payload.phone.trim(),
          password: payload.password,
          city: payload.city.trim(),
          subject: payload.subject,
          teachingLevel: payload.teachingLevel,
          experienceYears: payload.experienceYears,
          highestQualification: payload.highestQualification || 'B.Ed / Post Graduate',
        }),
      });

      if (!data?.success || !data?.token || !data?.user) {
        return {
          success: false,
          message: data?.message || 'Registration failed. Please verify your details.',
        };
      }

      await persistSession(data.token, data.user, data.profile || null);
      return { success: true, needsVerification: !data.user.isVerified };
    } catch (err: any) {
      return { success: false, message: err?.message || 'Registration error.' };
    }
  };

  const verifyEmailOtp = async (otp: string) => {
    if (!token) return { success: false, message: 'Not authenticated.' };
    const data = await fetchFromApi(
      '/auth/otp/verify-email',
      { method: 'POST', body: JSON.stringify({ otp: otp.trim() }) },
      token
    );
    if (data?.success) {
      await refreshMe();
      return { success: true, message: data.message };
    }
    return { success: false, message: data?.message || 'Invalid OTP code.' };
  };

  const resendEmailOtp = async () => {
    if (!token) return { success: false, message: 'Not authenticated.' };
    const data = await fetchFromApi('/auth/otp/resend-email', { method: 'POST' }, token);
    return {
      success: Boolean(data?.success),
      message: data?.message || (data?.success ? 'OTP sent to your email.' : 'Could not resend OTP.'),
    };
  };

  const updateProfile = async (profileData: Partial<TeacherProfile>) => {
    if (!token) return { success: false, message: 'Please sign in first.' };
    const data = await fetchFromApi(
      '/auth/profile',
      { method: 'PUT', body: JSON.stringify(profileData) },
      token
    );
    if (data?.success && data?.profile) {
      if (user) {
        await persistSession(token, user, data.profile);
      }
      return { success: true, message: 'Profile updated!' };
    }
    return { success: false, message: data?.message || 'Failed to update profile.' };
  };

  const logout = async () => {
    await clearSession();
  };

  return (
    <AuthContext.Provider
      value={{
        user,
        profile,
        token,
        isLoading,
        isAuthenticated: Boolean(token && user && user.role === 'TEACHER'),
        login,
        register,
        verifyEmailOtp,
        resendEmailOtp,
        refreshMe,
        updateProfile,
        logout,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}

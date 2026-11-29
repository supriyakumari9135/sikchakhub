import React from 'react';
import { Tabs, useRouter } from 'expo-router';
import { Image, TouchableOpacity, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useAuth } from '../../src/context/AuthContext';

export default function TabLayout() {
  const router = useRouter();
  const { isAuthenticated, user } = useAuth();

  return (
    <Tabs
      screenOptions={{
        tabBarActiveTintColor: '#ea580c',
        tabBarInactiveTintColor: '#64748b',
        tabBarStyle: {
          backgroundColor: '#ffffff',
          borderTopColor: '#f1f5f9',
          height: 62,
          paddingBottom: 8,
          paddingTop: 6,
        },
        tabBarLabelStyle: {
          fontSize: 11,
          fontWeight: '700',
        },
        headerShown: true,
        headerStyle: {
          backgroundColor: '#ffffff',
        },
        headerTitleStyle: {
          fontWeight: '800',
          color: '#0f172a',
          fontSize: 16,
        },
        headerLeft: () => (
          <Image
            source={require('../../assets/logo.jpeg')}
            style={{ width: 32, height: 32, borderRadius: 8, marginLeft: 16 }}
          />
        ),
        headerRight: () => (
          <TouchableOpacity
            onPress={() => (isAuthenticated ? router.push('/(tabs)/profile') : router.push('/login'))}
            style={{
              marginRight: 16,
              flexDirection: 'row',
              alignItems: 'center',
              gap: 5,
              backgroundColor: isAuthenticated ? '#ecfdf5' : '#FFF3E8',
              borderColor: isAuthenticated ? '#a7f3d0' : '#fed7aa',
              borderWidth: 1,
              paddingHorizontal: 10,
              paddingVertical: 5,
              borderRadius: 999,
            }}
          >
            <View
              style={{
                width: 7,
                height: 7,
                borderRadius: 4,
                backgroundColor: isAuthenticated ? '#10b981' : '#ea580c',
              }}
            />
            <Text
              style={{
                fontSize: 11,
                fontWeight: '700',
                color: isAuthenticated ? '#047857' : '#ea580c',
              }}
            >
              {isAuthenticated ? user?.fullName?.split(' ')[0] || 'Educator' : 'Login'}
            </Text>
          </TouchableOpacity>
        ),
      }}
    >
      <Tabs.Screen
        name="index"
        options={{
          title: 'Explore Jobs',
          tabBarLabel: 'Jobs',
          tabBarIcon: ({ color, size }) => <Ionicons name="briefcase-outline" size={size} color={color as string} />,
        }}
      />
      <Tabs.Screen
        name="applications"
        options={{
          title: 'My Applications',
          tabBarLabel: 'Applied',
          tabBarIcon: ({ color, size }) => <Ionicons name="document-text-outline" size={size} color={color as string} />,
        }}
      />
      <Tabs.Screen
        name="ats"
        options={{
          title: 'ATS Resume Check',
          tabBarLabel: 'ATS Check',
          tabBarIcon: ({ color, size }) => <Ionicons name="sparkles-outline" size={size} color={color as string} />,
        }}
      />
      <Tabs.Screen
        name="profile"
        options={{
          title: 'Job Seeker Profile',
          tabBarLabel: 'Profile',
          tabBarIcon: ({ color, size }) => <Ionicons name="person-circle-outline" size={size} color={color as string} />,
        }}
      />
    </Tabs>
  );
}

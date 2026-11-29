import React from 'react';
import { View, Image, Text, StyleSheet } from 'react-native';

interface BrandLogoProps {
  size?: number;
  showText?: boolean;
  subtitle?: string;
}

export const BrandLogo: React.FC<BrandLogoProps> = ({
  size = 34,
  showText = false,
  subtitle,
}) => {
  return (
    <View style={styles.container}>
      <Image
        source={require('../../assets/logo.jpeg')}
        style={[
          styles.logo,
          {
            width: size,
            height: size,
            borderRadius: Math.round(size * 0.28),
          },
        ]}
        resizeMode="cover"
      />
      {showText && (
        <View>
          <Text style={styles.title}>
            SikchaKhub<Text style={styles.ai}>.Ai</Text>
          </Text>
          {subtitle ? <Text style={styles.subtitle}>{subtitle}</Text> : null}
        </View>
      )}
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  logo: {
    borderWidth: 1,
    borderColor: '#fed7aa',
    backgroundColor: '#ffffff',
  },
  title: {
    fontSize: 16,
    fontWeight: '900',
    color: '#0f172a',
    letterSpacing: -0.3,
  },
  ai: {
    color: '#ea580c',
  },
  subtitle: {
    fontSize: 10,
    color: '#64748b',
    fontWeight: '600',
  },
});

import React from 'react';
import { Image, StyleSheet, Text, View } from 'react-native';
import { Colors, Fonts } from '@/lib/theme';

const crestSource = require('@/assets/images/neelain-crest.png');

interface NelearnLogoProps {
  size?: 'lg' | 'sm';
  subtitle?: string;
}

export function NelearnLogo({ size = 'lg', subtitle }: NelearnLogoProps) {
  const isLarge = size === 'lg';
  const imgW = isLarge ? 56 : 24;
  const imgH = isLarge ? 68 : 29;

  return (
    <View style={styles.wrap}>
      <View style={styles.row}>
        <Image
          source={crestSource}
          style={{ width: imgW, height: imgH }}
          resizeMode="contain"
        />
        <View style={styles.textCol}>
          <Text style={[styles.wordmark, isLarge ? styles.wordmarkLg : styles.wordmarkSm]}>
            NELEARN
          </Text>
          {isLarge && <Text style={styles.arTag}>نيليرن · جامعة النيلين</Text>}
        </View>
      </View>
      {!!subtitle && <Text style={styles.subtitle}>{subtitle}</Text>}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { alignItems: 'center' },
  row: { flexDirection: 'row', alignItems: 'center', gap: 8, direction: 'ltr' },
  textCol: { justifyContent: 'center' },
  wordmark: {
    color: '#FFFFFF',
    fontFamily: Fonts.extraBold,
    letterSpacing: 1.8,
  },
  wordmarkLg: { fontSize: 30, lineHeight: 36 },
  wordmarkSm: { fontSize: 16, lineHeight: 20 },
  arTag: {
    color: Colors.goldLight,
    fontSize: 13,
    fontFamily: Fonts.bold,
    marginTop: 1,
  },
  subtitle: {
    fontSize: 13,
    fontFamily: Fonts.regular,
    color: 'rgba(255,255,255,0.85)',
    marginTop: 10,
    textAlign: 'center',
  },
});

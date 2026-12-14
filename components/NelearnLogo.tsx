import React, { useState } from 'react';
import { Image, StyleSheet, Text, View } from 'react-native';
import { Colors, Fonts } from '@/lib/theme';

const crestSource = require('@/assets/images/nelearn-book.png');
const logoMeasureCache: Record<'lg' | 'sm', { ar: number; en: number }> = {
  lg: { ar: 0, en: 0 },
  sm: { ar: 0, en: 0 },
};

interface NelearnLogoProps {
  size?: 'lg' | 'sm';
  subtitle?: string;
  variant?: 'dark' | 'light';
}

export const NelearnLogo = React.memo(function NelearnLogo({
  size = 'lg',
  subtitle,
  variant = 'dark',
}: NelearnLogoProps) {
  const isLarge = size === 'lg';
  const isLight = variant === 'light';
  const imgW = isLarge ? 52 : 26;
  const imgH = isLarge ? 45 : 22;

  const cached = logoMeasureCache[size];
  const [arWidth, setArWidth] = useState(cached.ar);
  const [enBaseWidth, setEnBaseWidth] = useState(cached.en);
  const computedSpacing =
    arWidth > 0 && enBaseWidth > 0
      ? Math.max(0, (arWidth - enBaseWidth) / 6)
      : 0;

  return (
    <View style={styles.wrap}>
      <View style={styles.row}>
        <Image
          source={crestSource}
          style={{ width: imgW, height: imgH }}
          resizeMode="contain"
        />
        <View style={styles.textCol}>
          {/* Hidden unspaced reference so Fast Refresh / size changes always re-measure */}
          <Text
            pointerEvents="none"
            onLayout={(e) => {
              const w = e.nativeEvent.layout.width;
              if (w > 0 && Math.abs(w - enBaseWidth) > 0.5) {
                logoMeasureCache[size].en = w;
                setEnBaseWidth(w);
              }
            }}
            style={[
              styles.wordmark,
              isLarge ? styles.wordmarkLg : styles.wordmarkSm,
              styles.measureHidden,
            ]}
          >
            NELEARN
          </Text>
          <Text
            style={[
              styles.wordmark,
              isLarge ? styles.wordmarkLg : styles.wordmarkSm,
              { letterSpacing: computedSpacing },
              isLight && { color: Colors.text },
            ]}
          >
            NELEARN
          </Text>
          <Text
            onLayout={(e) => {
              const w = e.nativeEvent.layout.width;
              if (w > 0 && Math.abs(w - arWidth) > 0.5) {
                logoMeasureCache[size].ar = w;
                setArWidth(w);
              }
            }}
            style={[
              styles.arTag,
              !isLarge && styles.arTagSm,
              isLight && { color: Colors.brand },
            ]}
          >
            نيـــــلـــــيرن
          </Text>
        </View>
      </View>
      {!!subtitle && (
        <Text style={[styles.subtitle, isLight && { color: Colors.textSecondary }]}>
          {subtitle}
        </Text>
      )}
    </View>
  );
});

const styles = StyleSheet.create({
  wrap: { alignItems: 'center' },
  row: { flexDirection: 'row', alignItems: 'center', gap: 8, direction: 'ltr' },
  textCol: { justifyContent: 'center', alignItems: 'center' },
  wordmark: {
    color: '#FFFFFF',
    fontFamily: Fonts.extraBold,
    letterSpacing: 0,
    includeFontPadding: false,
  },
  measureHidden: {
    position: 'absolute',
    opacity: 0,
    zIndex: -1,
  },
  wordmarkLg: { fontSize: 14.5, lineHeight: 19 },
  wordmarkSm: { fontSize: 9.5, lineHeight: 12 },
  arTag: {
    color: Colors.goldLight,
    fontSize: 14,
    lineHeight: 22,
    fontFamily: Fonts.bold,
    marginTop: 1,
    includeFontPadding: false,
  },
  arTagSm: {
    fontSize: 9.5,
    lineHeight: 16,
    marginTop: 0,
  },
  subtitle: {
    fontSize: 13,
    fontFamily: Fonts.regular,
    color: 'rgba(255,255,255,0.85)',
    marginTop: 10,
    textAlign: 'center',
  },
});

import React, { useEffect, useRef, useState } from 'react';
import { Animated, Image, StyleSheet, Text, View } from 'react-native';
import Constants from 'expo-constants';
import { Colors, Fonts } from '@/lib/theme';

interface SplashOverlayProps {
  ready: boolean;
}

/**
 * Customizable branded splash overlay shown during startup and faded out once ready.
 */
export function SplashOverlay({ ready }: SplashOverlayProps) {
  const [visible, setVisible] = useState(true);
  const opacity = useRef(new Animated.Value(1)).current;
  const version = Constants.expoConfig?.version ?? '0.1.0';

  useEffect(() => {
    if (!ready) return;
    const timer = setTimeout(() => {
      Animated.timing(opacity, {
        toValue: 0,
        duration: 400,
        useNativeDriver: true,
      }).start(() => setVisible(false));
    }, 1400);
    return () => clearTimeout(timer);
  }, [ready, opacity]);

  if (!visible) return null;

  return (
    <Animated.View style={[styles.container, { opacity }]} pointerEvents="none">
      <View style={styles.center}>
        <Image
          source={require('@/assets/images/nelearn-book.png')}
          style={styles.crest}
          resizeMode="contain"
        />
        <Text style={styles.appName}>NELEARN</Text>
        <Text style={styles.version}>v{version}</Text>
        <Text style={styles.author}>Faris Hamad</Text>
      </View>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  container: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    backgroundColor: Colors.primary,
    justifyContent: 'center',
    alignItems: 'center',
    zIndex: 999,
  },
  center: {
    alignItems: 'center',
  },
  crest: {
    width: 170,
    height: 146,
    marginBottom: 20,
  },
  appName: {
    fontSize: 34,
    fontFamily: Fonts.extraBold,
    color: '#FFFFFF',
    letterSpacing: 3.5,
  },
  version: {
    fontSize: 14,
    fontFamily: Fonts.semiBold,
    color: Colors.goldLight,
    marginTop: 6,
  },
  author: {
    fontSize: 13,
    fontFamily: Fonts.regular,
    color: 'rgba(255,255,255,0.68)',
    marginTop: 3,
  },
});

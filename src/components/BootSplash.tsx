/**
 * The startup screen shown after the native splash while the app loads
 * (fonts, saved sign-in). Android's native splash can only be one colour, so
 * this carries the look: the WA Starbuz night sky (drifting glows, twinkling
 * stars), the seal mark popping in and turning, the name, and a light-blue
 * progress line. Fades out when ready.
 */
import { LinearGradient } from 'expo-linear-gradient';

import { BrandMark, StarField } from '@/components/Brand';
import { useEffect, useState } from 'react';
import { Animated, Easing, StyleSheet, Text, View } from 'react-native';

export function BootSplash({ visible }: { visible: boolean }) {
  const [fade] = useState(() => new Animated.Value(1));
  const [pop] = useState(() => new Animated.Value(0.86));
  const [sweep] = useState(() => new Animated.Value(0));
  // Gone for good once faded: left mounted, its off-screen light blobs widen the web page.
  const [gone, setGone] = useState(false);

  useEffect(() => {
    Animated.spring(pop, { toValue: 1, friction: 6, tension: 60, useNativeDriver: true }).start();
    const loop = Animated.loop(Animated.timing(sweep, { toValue: 1, duration: 1300, easing: Easing.inOut(Easing.ease), useNativeDriver: true }));
    loop.start();
    return () => loop.stop();
  }, [pop, sweep]);

  useEffect(() => {
    if (visible) return;
    Animated.timing(fade, { toValue: 0, duration: 320, useNativeDriver: true }).start(({ finished }) => finished && setGone(true));
  }, [visible, fade]);

  if (gone) return null;
  return (
    <Animated.View pointerEvents={visible ? 'auto' : 'none'} style={[StyleSheet.absoluteFill, { opacity: fade, overflow: 'hidden' }]}>
      <LinearGradient colors={['#020B24', '#05205A', '#0A47B8']} start={{ x: 0.1, y: 0 }} end={{ x: 0.9, y: 1 }} style={StyleSheet.absoluteFill} />
      <StarField dense />
      <View style={styles.center}>
        <Animated.View style={[styles.iconWrap, { transform: [{ scale: pop }] }]}>
          <BrandMark size={112} animated />
        </Animated.View>
        <Text style={styles.name}>
          <Text style={{ color: '#9CC2FF', fontWeight: '300', letterSpacing: 2 }}>WA </Text>STARBUZ
        </Text>
        <Text style={styles.tag}>WhatsApp · CRM · Campaigns</Text>
        <View style={styles.track}>
          <Animated.View
            style={[styles.bar, { transform: [{ translateX: sweep.interpolate({ inputRange: [0, 1], outputRange: [-60, 120] }) }] }]}
          />
        </View>
      </View>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 10 },
  iconWrap: {
    width: 112,
    height: 112,
    borderRadius: 30,
    overflow: 'hidden',
    shadowColor: '#0B0640',
    shadowOpacity: 0.45,
    shadowRadius: 24,
    shadowOffset: { width: 0, height: 14 },
    elevation: 14,
    marginBottom: 10,
  },
  name: { color: '#fff', fontSize: 26, fontWeight: '800', letterSpacing: 0.3 },
  tag: { color: 'rgba(255,255,255,0.72)', fontSize: 14, fontWeight: '500' },
  track: { width: 120, height: 4, borderRadius: 2, backgroundColor: 'rgba(255,255,255,0.18)', overflow: 'hidden', marginTop: 22 },
  bar: { width: 60, height: 4, borderRadius: 2, backgroundColor: '#9CC2FF' },
});

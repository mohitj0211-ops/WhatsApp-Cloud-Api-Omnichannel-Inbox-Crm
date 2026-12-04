/**
 * WA Starbuz brand: the mark (a WhatsApp-style chat bubble holding the
 * Starbuz star, with an "online" dot and a small sparkle), the wordmark, and
 * the motion pieces used on the login and startup screens.
 *
 * Motion respects the system's "reduce motion" setting: everything still
 * renders, it just stays still.
 */
import { useEffect, useState } from 'react';
import { AccessibilityInfo, Animated, Easing, Platform, View, type StyleProp, type ViewStyle } from 'react-native';
import Svg, { Circle, Defs, LinearGradient, Path, RadialGradient, Rect, Stop } from 'react-native-svg';

import { Text } from '@/components/ui/Text';
import { useTheme } from '@/theme/ThemeProvider';

export const APP_NAME = 'WA Starbuz';
export const APP_TAGLINE = 'WHATSAPP · CRM · CAMPAIGNS';

/** Brand colours outside the theme (the mark and the gold of "Starbuz"). */
export const BRAND = {
  violet: '#4B2FE0',
  violetLight: '#7B5CFF',
  ink: '#0B0820',
  gold: '#FFC233',
  goldDeep: '#C98A00',
  green: '#25D366',
} as const;

const STAR = 'M512 300c16 104 52 148 160 192-108 44-144 88-160 192-16-104-52-148-160-192 108-44 144-88 160-192z';
const SPARKLE = 'M820 150c6 40 20 56 60 70-40 14-54 30-60 70-6-40-20-56-60-70 40-14 54-30 60-70z';
const BUBBLE =
  'M512 196c-174 0-316 132-316 296 0 64 22 124 60 172l-40 132c-4 13 9 24 21 18l140-62c42 22 89 36 135 36 174 0 316-132 316-296S686 196 512 196z';

/** True when the person asked the system for less motion. */
export function useReducedMotion() {
  const [reduced, setReduced] = useState(false);
  useEffect(() => {
    let live = true;
    void AccessibilityInfo.isReduceMotionEnabled()
      .then((v) => live && setReduced(v))
      .catch(() => undefined);
    const sub = AccessibilityInfo.addEventListener('reduceMotionChanged', setReduced);
    return () => {
      live = false;
      sub.remove();
    };
  }, []);
  return reduced;
}

/** A value that runs 0 → 1 → 0 forever (or stays at 0 with reduced motion). */
function useLoop(duration: number, delay = 0, enabled = true) {
  const [v] = useState(() => new Animated.Value(0));
  const reduced = useReducedMotion();
  useEffect(() => {
    if (!enabled || reduced) return;
    const loop = Animated.loop(
      Animated.sequence([
        Animated.delay(delay),
        Animated.timing(v, { toValue: 1, duration: duration / 2, easing: Easing.inOut(Easing.quad), useNativeDriver: true }),
        Animated.timing(v, { toValue: 0, duration: duration / 2, easing: Easing.inOut(Easing.quad), useNativeDriver: true }),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [v, duration, delay, enabled, reduced]);
  return v;
}

/** The background, bubble and online dot (everything that never moves). */
function MarkBase({ size, star = true, sparkle = true }: { size: number; star?: boolean; sparkle?: boolean }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 1024 1024">
      <Defs>
        <LinearGradient id="wasb-bg" x1="0" y1="0" x2="1" y2="1">
          <Stop offset="0" stopColor="#7B5CFF" />
          <Stop offset="0.55" stopColor="#4B2FE0" />
          <Stop offset="1" stopColor="#1E1170" />
        </LinearGradient>
        <RadialGradient id="wasb-glow" cx="0.3" cy="0.2" r="0.7">
          <Stop offset="0" stopColor="#FFFFFF" stopOpacity={0.28} />
          <Stop offset="1" stopColor="#FFFFFF" stopOpacity={0} />
        </RadialGradient>
        <LinearGradient id="wasb-gold" x1="0" y1="0" x2="1" y2="1">
          <Stop offset="0" stopColor="#FFE680" />
          <Stop offset="0.5" stopColor="#FFC233" />
          <Stop offset="1" stopColor="#FF9F1C" />
        </LinearGradient>
        <LinearGradient id="wasb-wa" x1="0" y1="0" x2="1" y2="1">
          <Stop offset="0" stopColor="#3BE38B" />
          <Stop offset="1" stopColor="#0FA968" />
        </LinearGradient>
      </Defs>
      <Rect width="1024" height="1024" rx="232" fill="url(#wasb-bg)" />
      <Rect width="1024" height="1024" rx="232" fill="url(#wasb-glow)" />
      <Path fill="#FFFFFF" d={BUBBLE} />
      {star ? <Path fill="url(#wasb-gold)" d={STAR} /> : null}
      {sparkle ? <Path fill="#FFFFFF" d={SPARKLE} opacity={0.95} /> : null}
      <Circle cx="770" cy="760" r="78" fill="url(#wasb-wa)" stroke="#FFFFFF" strokeWidth={26} />
    </Svg>
  );
}

/** Just the gold star, on a transparent square of the same 1024 grid. */
function StarLayer({ size }: { size: number }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 1024 1024">
      <Defs>
        <LinearGradient id="wasb-gold2" x1="0" y1="0" x2="1" y2="1">
          <Stop offset="0" stopColor="#FFE680" />
          <Stop offset="0.5" stopColor="#FFC233" />
          <Stop offset="1" stopColor="#FF9F1C" />
        </LinearGradient>
      </Defs>
      <Path fill="url(#wasb-gold2)" d={STAR} />
    </Svg>
  );
}

function SparkleLayer({ size }: { size: number }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 1024 1024">
      <Path fill="#FFFFFF" d={SPARKLE} />
    </Svg>
  );
}

/**
 * The app mark. `animated`: the star breathes and turns a little and the
 * sparkle twinkles; a gentle, endless loop.
 */
export function BrandMark({ size = 64, animated = false }: { size?: number; animated?: boolean }) {
  const breathe = useLoop(2800, 0, animated);
  const twinkle = useLoop(1900, 500, animated);
  if (!animated) return <MarkBase size={size} />;
  // The star sits at the centre of the 1024 grid (512, 492): scale and turn it about that point.
  const layer = { position: 'absolute' as const, top: 0, left: 0, width: size, height: size };
  return (
    <View style={{ width: size, height: size }}>
      <MarkBase size={size} star={false} sparkle={false} />
      <Animated.View
        style={[
          layer,
          {
            transform: [
              { translateY: (492 - 512) * (size / 1024) },
              { scale: breathe.interpolate({ inputRange: [0, 1], outputRange: [0.92, 1.08] }) },
              { rotate: breathe.interpolate({ inputRange: [0, 1], outputRange: ['-6deg', '6deg'] }) },
              { translateY: -(492 - 512) * (size / 1024) },
            ],
          },
        ]}
      >
        <StarLayer size={size} />
      </Animated.View>
      <Animated.View
        style={[
          layer,
          {
            opacity: twinkle.interpolate({ inputRange: [0, 1], outputRange: [0.35, 1] }),
            transform: [{ scale: twinkle.interpolate({ inputRange: [0, 1], outputRange: [0.96, 1.04] }) }],
          },
        ]}
      >
        <SparkleLayer size={size} />
      </Animated.View>
    </View>
  );
}

/** Mark + wordmark. `light` forces light text (for use on the dark hero). */
export function BrandLogo({ height = 44, light = false, animated = false }: { height?: number; light?: boolean; animated?: boolean }) {
  const { colors } = useTheme();
  const color = light ? '#FFFFFF' : colors.text;
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: height * 0.28 }}>
      <BrandMark size={height} animated={animated} />
      <View>
        <Text
          style={{
            color,
            fontSize: height * 0.52,
            lineHeight: height * 0.6,
            fontWeight: '800',
            letterSpacing: -0.5,
          }}
        >
          WA{' '}
          <Text
            style={{
              color: light ? BRAND.gold : colors.scheme === 'dark' ? BRAND.gold : BRAND.goldDeep,
              fontSize: height * 0.52,
              fontWeight: '800',
            }}
          >
            Starbuz
          </Text>
        </Text>
        <Text
          style={{
            color: light ? 'rgba(255,255,255,0.7)' : colors.textMuted,
            fontSize: height * 0.22,
            fontWeight: '600',
            letterSpacing: height * 0.04,
          }}
        >
          {APP_TAGLINE}
        </Text>
      </View>
    </View>
  );
}

/** Compact header lockup used inside the app. */
export function AppTitle({ subtitle }: { subtitle?: string }) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
      <BrandMark size={34} />
      <View>
        <Text variant="h2">{APP_NAME}</Text>
        {subtitle ? (
          <Text variant="micro" tone="faint">
            {subtitle}
          </Text>
        ) : null}
      </View>
    </View>
  );
}

/** One twinkling four-point star, for a backdrop. */
function Twinkle({ x, y, size, delay, duration }: { x: string; y: string; size: number; delay: number; duration: number }) {
  const v = useLoop(duration, delay);
  return (
    <Animated.View
      pointerEvents="none"
      style={{
        position: 'absolute',
        left: x as `${number}%`,
        top: y as `${number}%`,
        opacity: v.interpolate({ inputRange: [0, 1], outputRange: [0.15, 0.9] }),
        transform: [{ scale: v.interpolate({ inputRange: [0, 1], outputRange: [0.6, 1.1] }) }, { rotate: v.interpolate({ inputRange: [0, 1], outputRange: ['0deg', '45deg'] }) }],
      }}
    >
      <Svg width={size} height={size} viewBox="0 0 24 24">
        <Path fill="#FFFFFF" d="M12 0c.8 6.4 3.6 9.2 12 12-8.4 2.8-11.2 5.6-12 12-.8-6.4-3.6-9.2-12-12 8.4-2.8 11.2-5.6 12-12z" />
      </Svg>
    </Animated.View>
  );
}

/** A soft glow that drifts slowly. */
function Drift({ style, dx, dy, duration }: { style: StyleProp<ViewStyle>; dx: number; dy: number; duration: number }) {
  const v = useLoop(duration);
  return (
    <Animated.View
      pointerEvents="none"
      style={[
        { position: 'absolute', borderRadius: 999 },
        // A soft glow, not a disc: blurred on web; native keeps the faint disc.
        Platform.OS === 'web' ? ({ filter: 'blur(56px)' } as ViewStyle) : null,
        style,
        {
          transform: [
            { translateX: v.interpolate({ inputRange: [0, 1], outputRange: [0, dx] }) },
            { translateY: v.interpolate({ inputRange: [0, 1], outputRange: [0, dy] }) },
          ],
        },
      ]}
    />
  );
}

const STARS: { x: string; y: string; size: number; delay: number; duration: number }[] = [
  { x: '8%', y: '18%', size: 10, delay: 0, duration: 2600 },
  { x: '22%', y: '62%', size: 7, delay: 700, duration: 3200 },
  { x: '38%', y: '12%', size: 6, delay: 1300, duration: 2400 },
  { x: '55%', y: '48%', size: 9, delay: 400, duration: 3600 },
  { x: '68%', y: '20%', size: 12, delay: 1000, duration: 2900 },
  { x: '82%', y: '58%', size: 7, delay: 200, duration: 3400 },
  { x: '92%', y: '30%', size: 8, delay: 1600, duration: 2700 },
  { x: '46%', y: '80%', size: 6, delay: 900, duration: 3100 },
  { x: '14%', y: '88%', size: 8, delay: 1800, duration: 2500 },
  { x: '75%', y: '86%', size: 6, delay: 600, duration: 3300 },
];

/** The starry backdrop: drifting violet and green glows with twinkling stars. Fills its parent. */
export function StarField({ dense = false }: { dense?: boolean }) {
  const stars = dense ? STARS : STARS.filter((_, i) => i % 2 === 0);
  return (
    <View pointerEvents="none" style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, overflow: 'hidden' }}>
      <Drift style={{ width: 320, height: 320, top: -140, right: -90, backgroundColor: Platform.OS === 'web' ? 'rgba(123,92,255,0.55)' : 'rgba(123,92,255,0.22)' }} dx={-40} dy={30} duration={9000} />
      <Drift style={{ width: 220, height: 220, bottom: -90, left: -70, backgroundColor: Platform.OS === 'web' ? 'rgba(37,211,102,0.30)' : 'rgba(37,211,102,0.10)' }} dx={36} dy={-24} duration={11000} />
      <Drift style={{ width: 140, height: 140, top: '35%', left: '45%', backgroundColor: Platform.OS === 'web' ? 'rgba(255,194,51,0.22)' : 'rgba(255,194,51,0.07)' }} dx={-30} dy={-20} duration={13000} />
      {stars.map((s, i) => (
        <Twinkle key={i} {...s} />
      ))}
    </View>
  );
}

/** Fades and lifts its children in once, on mount. */
export function Reveal({ children, delay = 0, style }: { children: React.ReactNode; delay?: number; style?: StyleProp<ViewStyle> }) {
  const [v] = useState(() => new Animated.Value(0));
  const reduced = useReducedMotion();
  useEffect(() => {
    if (reduced) {
      v.setValue(1);
      return;
    }
    Animated.timing(v, { toValue: 1, duration: 520, delay, easing: Easing.out(Easing.cubic), useNativeDriver: true }).start();
  }, [v, delay, reduced]);
  return (
    <Animated.View style={[style, { opacity: v, transform: [{ translateY: v.interpolate({ inputRange: [0, 1], outputRange: [14, 0] }) }] }]}>{children}</Animated.View>
  );
}

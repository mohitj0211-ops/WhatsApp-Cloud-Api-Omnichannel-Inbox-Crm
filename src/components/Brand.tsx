/**
 * WA Starbuz brand, refined from the Starbuz logo: the star seal, a light "WA"
 * and a heavy "STARBUZ". The mark is the white seal with a pine star on a pine
 * tile, plus a marigold "something new" dot (see docs/design-direction.md).
 * App icons are drawn from the same source by scripts/brand-icons.py.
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

/** Brand colours outside the theme. */
export const BRAND = {
  /** Kept as `blue` for older call sites; it is the brand pine now. */
  blue: '#0B7A5E',
  blueLight: '#1FA884',
  blueDeep: '#053B2E',
  ink: '#04120E',
  sky: '#A7E8D2',
  green: '#25D366',
  marigold: '#E8920C',
} as const;

const SEAL = 'M512.0 212.0 L557.5 254.0 L614.6 230.1 L643.0 285.1 L704.8 282.2 L712.7 343.6 L771.8 362.0 L758.2 422.4 L807.4 459.9 L774.0 512.0 L807.4 564.1 L758.2 601.6 L771.8 662.0 L712.7 680.4 L704.8 741.8 L643.0 738.9 L614.6 793.9 L557.5 770.0 L512.0 812.0 L466.5 770.0 L409.4 793.9 L381.0 738.9 L319.2 741.8 L311.3 680.4 L252.2 662.0 L265.8 601.6 L216.6 564.1 L250.0 512.0 L216.6 459.9 L265.8 422.4 L252.2 362.0 L311.3 343.6 L319.2 282.2 L381.0 285.1 L409.4 230.1 L466.5 254.0Z';
const STAR = 'M512.0 358.0 L554.3 467.8 L671.8 474.1 L580.5 548.2 L610.7 661.9 L512.0 598.0 L413.3 661.9 L443.5 548.2 L352.2 474.1 L469.7 467.8Z';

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

const GRADIENTS = (
  <Defs>
    <LinearGradient id="wasb-bg" x1="0" y1="0" x2="1" y2="1">
      <Stop offset="0" stopColor="#1FA884" />
      <Stop offset="0.5" stopColor="#0B7A5E" />
      <Stop offset="1" stopColor="#053B2E" />
    </LinearGradient>
    <RadialGradient id="wasb-glow" cx="0.28" cy="0.18" r="0.75">
      <Stop offset="0" stopColor="#FFFFFF" stopOpacity={0.26} />
      <Stop offset="1" stopColor="#FFFFFF" stopOpacity={0} />
    </RadialGradient>
    <LinearGradient id="wasb-star" x1="0" y1="0" x2="0" y2="1">
      <Stop offset="0" stopColor="#13966F" />
      <Stop offset="1" stopColor="#064E3C" />
    </LinearGradient>
    <LinearGradient id="wasb-wa" x1="0" y1="0" x2="1" y2="1">
      <Stop offset="0" stopColor="#FFC94F" />
      <Stop offset="1" stopColor="#E8920C" />
    </LinearGradient>
  </Defs>
);

/** One layer of the mark on the shared 1024 grid. */
function MarkLayer({ size, tile, seal, star, dot }: { size: number; tile?: boolean; seal?: boolean; star?: boolean; dot?: boolean }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 1024 1024">
      {GRADIENTS}
      {tile ? <Rect width="1024" height="1024" rx="232" fill="url(#wasb-bg)" /> : null}
      {tile ? <Rect width="1024" height="1024" rx="232" fill="url(#wasb-glow)" /> : null}
      {seal ? <Path fill="#FFFFFF" d={SEAL} /> : null}
      {star ? <Path fill="url(#wasb-star)" d={STAR} /> : null}
      {dot ? <Circle cx="780" cy="780" r="74" fill="url(#wasb-wa)" stroke="#FFFFFF" strokeWidth={24} /> : null}
    </Svg>
  );
}

/** A value that runs 0 → 1 once per `duration`, forever (a steady turn). */
function useSpin(duration: number, enabled: boolean) {
  const [v] = useState(() => new Animated.Value(0));
  const reduced = useReducedMotion();
  useEffect(() => {
    if (!enabled || reduced) return;
    const loop = Animated.loop(Animated.timing(v, { toValue: 1, duration, easing: Easing.linear, useNativeDriver: true }));
    loop.start();
    return () => loop.stop();
  }, [v, duration, enabled, reduced]);
  return v;
}

/**
 * The app mark. `animated`: the seal turns slowly, like a stamp, and the star
 * breathes; a calm, endless loop.
 */
export function BrandMark({ size = 64, animated = false }: { size?: number; animated?: boolean }) {
  const spin = useSpin(24000, animated);
  const breathe = useLoop(2600, 0, animated);
  if (!animated) return <MarkLayer size={size} tile seal star dot />;
  const layer = { position: 'absolute' as const, top: 0, left: 0, width: size, height: size };
  // The star's centre sits a little below the tile's centre (512, 526): scale it about that point.
  const dy = (526 - 512) * (size / 1024);
  return (
    <View style={{ width: size, height: size }}>
      <MarkLayer size={size} tile />
      <Animated.View style={[layer, { transform: [{ rotate: spin.interpolate({ inputRange: [0, 1], outputRange: ['0deg', '360deg'] }) }] }]}>
        <MarkLayer size={size} seal />
      </Animated.View>
      <Animated.View
        style={[
          layer,
          {
            transform: [
              { translateY: dy },
              { scale: breathe.interpolate({ inputRange: [0, 1], outputRange: [0.9, 1.08] }) },
              { translateY: -dy },
            ],
          },
        ]}
      >
        <MarkLayer size={size} star />
      </Animated.View>
      <View style={layer}>
        <MarkLayer size={size} dot />
      </View>
    </View>
  );
}

/** Mark + wordmark: a light "WA" and a heavy "STARBUZ", as in the logo. `light` for dark backgrounds. */
export function BrandLogo({
  height = 44,
  light = false,
  animated = false,
  tagline = true,
}: {
  height?: number;
  light?: boolean;
  animated?: boolean;
  tagline?: boolean;
}) {
  const { colors } = useTheme();
  const dark = light || colors.scheme === 'dark';
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: height * 0.28 }}>
      <BrandMark size={height} animated={animated} />
      <View>
        <Text style={{ fontSize: height * 0.52, lineHeight: height * 0.6, letterSpacing: 0.2 }}>
          <Text style={{ color: dark ? BRAND.sky : BRAND.blue, fontSize: height * 0.52, fontWeight: '300', letterSpacing: height * 0.05 }}>WA </Text>
          <Text style={{ color: dark ? '#FFFFFF' : BRAND.blue, fontSize: height * 0.52, fontWeight: '900', letterSpacing: 0.5 }}>STARBUZ</Text>
        </Text>
        {tagline ? (
          <Text
            numberOfLines={1}
            style={{
              color: light ? 'rgba(255,255,255,0.9)' : colors.textMuted,
              fontSize: Math.max(9, height * 0.22),
              fontWeight: '700',
              letterSpacing: height * 0.03,
              marginTop: 2,
            }}
          >
            {APP_TAGLINE}
          </Text>
        ) : null}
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

/** Headers and the sidebar hold text on the left: their few stars stay small and off to the far right. */
const QUIET_STARS: typeof STARS = [
  { x: '93%', y: '12%', size: 6, delay: 0, duration: 3000 },
  { x: '80%', y: '8%', size: 5, delay: 900, duration: 3400 },
  { x: '95%', y: '78%', size: 5, delay: 1600, duration: 2800 },
];

/** The starry backdrop: drifting blue and green glows with twinkling stars. Fills its parent. */
export function StarField({ dense = false }: { dense?: boolean }) {
  const stars = dense ? STARS : QUIET_STARS;
  return (
    <View pointerEvents="none" style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, overflow: 'hidden' }}>
      <Drift style={{ width: 320, height: 320, top: -140, right: -90, backgroundColor: Platform.OS === 'web' ? 'rgba(255,255,255,0.16)' : 'rgba(255,255,255,0.08)' }} dx={-40} dy={30} duration={9000} />
      <Drift style={{ width: 220, height: 220, bottom: -90, left: -70, backgroundColor: Platform.OS === 'web' ? 'rgba(37,211,102,0.30)' : 'rgba(37,211,102,0.10)' }} dx={36} dy={-24} duration={11000} />
      <Drift style={{ width: 140, height: 140, top: '35%', left: '45%', backgroundColor: Platform.OS === 'web' ? 'rgba(255,255,255,0.10)' : 'rgba(255,255,255,0.05)' }} dx={-30} dy={-20} duration={13000} />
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

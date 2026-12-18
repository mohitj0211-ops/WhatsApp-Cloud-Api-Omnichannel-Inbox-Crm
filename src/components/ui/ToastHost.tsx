import { CheckCircle2, Info, X, XCircle } from 'lucide-react-native';
import { useEffect, useRef } from 'react';
import { Animated, Easing, Pressable, StyleSheet, View } from 'react-native';

import { dismissToast, useToast } from '@/lib/toast';
import { useTheme } from '@/theme/ThemeProvider';

import { Text } from './Text';

/** Shows the current toast, centred near the bottom. Mounted once per layout. */
export function ToastHost() {
  const { colors, shadow } = useTheme();
  const text = useToast((s) => s.text);
  const detail = useToast((s) => s.detail);
  const tone = useToast((s) => s.tone);
  const seq = useToast((s) => s.seq);
  const rise = useRef(new Animated.Value(0)).current;

  // Register, so alerts know a toast will actually be seen here.
  useEffect(() => {
    useToast.setState((s) => ({ hosts: s.hosts + 1 }));
    return () => useToast.setState((s) => ({ hosts: Math.max(0, s.hosts - 1) }));
  }, []);

  useEffect(() => {
    if (!text) return;
    rise.setValue(0);
    Animated.timing(rise, { toValue: 1, duration: 180, easing: Easing.out(Easing.cubic), useNativeDriver: true }).start();
  }, [seq, text, rise]);

  if (!text) return null;
  const Icon = tone === 'success' ? CheckCircle2 : tone === 'danger' ? XCircle : Info;
  // The toast is an inverted surface; its icon sits on a small page-coloured disc so status colours keep their contrast in both themes.
  const iconColor = tone === 'success' ? colors.success : tone === 'danger' ? colors.danger : colors.onToast;
  return (
    <View pointerEvents="box-none" style={styles.wrap}>
      <Animated.View
        style={{ opacity: rise, transform: [{ translateY: rise.interpolate({ inputRange: [0, 1], outputRange: [12, 0] }) }] }}
      >
        <Pressable
          onPress={dismissToast}
          accessibilityLiveRegion="polite"
          accessibilityRole="alert"
          accessibilityHint="Tap to close"
          style={[styles.toast, shadow.floating, { backgroundColor: colors.toast }]}
        >
          <View style={[styles.icon, { backgroundColor: tone === 'info' ? 'transparent' : colors.surface }]}>
            <Icon size={18} color={tone === 'info' ? colors.onToast : iconColor} strokeWidth={2.25} />
          </View>
          <View style={{ flexShrink: 1 }}>
            <Text variant="bodyStrong" style={{ color: colors.onToast }} numberOfLines={2}>
              {text}
            </Text>
            {detail ? (
              <Text variant="caption" style={{ color: colors.onToast, opacity: 0.75 }} numberOfLines={3}>
                {detail}
              </Text>
            ) : null}
          </View>
          <X size={16} color={colors.onToast} style={{ opacity: 0.6, marginStart: 4 }} />
        </Pressable>
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { position: 'absolute', left: 16, right: 16, bottom: 96, alignItems: 'center', zIndex: 1000 },
  toast: { flexDirection: 'row', alignItems: 'center', gap: 10, maxWidth: 460, paddingStart: 12, paddingEnd: 12, paddingVertical: 11, borderRadius: 16 },
  icon: { width: 22, height: 22, borderRadius: 11, alignItems: 'center', justifyContent: 'center' },
});

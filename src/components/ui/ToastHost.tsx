import { StyleSheet, View } from 'react-native';

import { useToast } from '@/lib/toast';

import { Text } from './Text';

/** Shows the current toast, centred near the bottom. Mounted once per layout. */
export function ToastHost() {
  const text = useToast((s) => s.text);
  if (!text) return null;
  return (
    <View pointerEvents="none" style={styles.wrap}>
      <View style={styles.toast} accessibilityLiveRegion="polite">
        <Text variant="caption" style={{ color: '#fff', fontWeight: '700' }}>
          {text}
        </Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { position: 'absolute', left: 0, right: 0, bottom: 96, alignItems: 'center', zIndex: 1000 },
  toast: { backgroundColor: 'rgba(17,24,39,0.92)', paddingHorizontal: 16, paddingVertical: 10, borderRadius: 999 },
});

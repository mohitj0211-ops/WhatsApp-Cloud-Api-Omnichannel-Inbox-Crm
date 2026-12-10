/**
 * Shows one image whole, at its own proportions, over a dark backdrop. Tap the
 * backdrop or the close button to leave; an optional action sits underneath.
 */
import { X } from 'lucide-react-native';
import { Image, Modal, Pressable, StyleSheet, useWindowDimensions, View } from 'react-native';

import { Button } from './Button';
import { Text } from './Text';

export function ImageViewer({ uri, title, onClose, action }: { uri: string; title?: string; onClose: () => void; action?: { label: string; onPress: () => void } }) {
  const { width, height } = useWindowDimensions();
  const maxW = Math.min(width - 32, 1100);
  const maxH = height - (action ? 170 : 110);
  return (
    <Modal visible transparent animationType="fade" onRequestClose={onClose} statusBarTranslucent>
      <View style={styles.root}>
        <Pressable style={[StyleSheet.absoluteFill, styles.backdrop]} onPress={onClose} accessibilityLabel="Close" />
        <View style={[styles.top, { width: maxW }]} pointerEvents="box-none">
          <Text variant="bodyStrong" numberOfLines={1} style={{ flex: 1, color: '#fff' }}>
            {title ?? ''}
          </Text>
          <Pressable onPress={onClose} hitSlop={10} style={styles.close} accessibilityLabel="Close">
            <X size={20} color="#fff" />
          </Pressable>
        </View>
        <Image source={{ uri }} resizeMode="contain" style={{ width: maxW, height: maxH }} />
        {action ? (
          <View style={{ marginTop: 14 }}>
            <Button title={action.label} onPress={action.onPress} />
          </View>
        ) : null}
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 16 },
  backdrop: { backgroundColor: 'rgba(8,10,24,0.88)' },
  top: { flexDirection: 'row', alignItems: 'center', gap: 12, marginBottom: 12 },
  close: { width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(255,255,255,0.14)' },
});

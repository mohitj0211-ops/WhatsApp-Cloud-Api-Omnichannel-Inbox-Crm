/** Phone: one broadcast as a chat (its message, numbers, follow-ups, and Send another template). */
import { Stack, useLocalSearchParams } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';

import { BroadcastThread } from '@/components/inbox/BroadcastThread';
import { useTheme } from '@/theme/ThemeProvider';

export default function BroadcastScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { colors } = useTheme();
  return (
    <SafeAreaView edges={['top', 'bottom']} style={{ flex: 1, backgroundColor: colors.surface }}>
      <Stack.Screen options={{ headerShown: false }} />
      <BroadcastThread id={String(id)} />
    </SafeAreaView>
  );
}

/**
 * Any address that is not a page of the app: a plain "Page not found" in the app's own look,
 * with one button back to the Inbox (signed-out visitors are taken to sign in from there).
 */
import { router } from 'expo-router';
import { useEffect } from 'react';
import { View } from 'react-native';

import { BrandMark } from '@/components/Brand';
import { Button, Text } from '@/components/ui';
import { HOME } from '@/lib/nav';
import { useAuthStore } from '@/stores/auth';
import { useTheme } from '@/theme/ThemeProvider';

export default function NotFound() {
  const { colors } = useTheme();
  const signedIn = useAuthStore((s) => s.status === 'signedIn');
  useEffect(() => {
    if (typeof document !== 'undefined') document.title = 'Page not found · WA Starbuz';
  }, []);
  return (
    <View style={{ flex: 1, backgroundColor: colors.background, alignItems: 'center', justifyContent: 'center', padding: 24 }}>
      <View style={{ alignItems: 'center', gap: 12, maxWidth: 420 }}>
        <BrandMark size={56} />
        <Text variant="h1" center accessibilityRole="header">
          Page not found
        </Text>
        <Text tone="muted" center>
          This address does not lead anywhere in WA Starbuz. It may have been mistyped, or the page may have moved.
        </Text>
        <Button title={signedIn ? 'Go to Inbox' : 'Go to sign in'} onPress={() => router.replace(HOME)} style={{ marginTop: 8 }} />
      </View>
    </View>
  );
}

/**
 * Shown at the top of feature screens when a channel's plan is locked (off, expired or
 * not yet started): explains that bots/AI are paused while data stays readable.
 */
import { View } from 'react-native';

import { Text } from '@/components/ui';
import { useFeatures } from '@/services/entitlement';
import { useTheme } from '@/theme/ThemeProvider';

export function PlanBanner({ channelId }: { channelId?: string | null }) {
  const { colors, radius } = useTheme();
  const e = useFeatures(channelId);
  if (!e.locked) return null;
  const msg = e.expired
    ? 'This account’s plan has ended — bots and AI are paused until it’s renewed. Your inbox and contacts still work.'
    : e.off
      ? 'This account is switched off — bots and AI are paused. Your inbox and contacts still work.'
      : e.notStarted
        ? 'This account’s plan hasn’t started yet.'
        : 'Some features are paused on this plan.';
  return (
    <View style={{ backgroundColor: colors.surfaceAlt, borderRadius: radius.md, padding: 12, marginBottom: 12, borderWidth: 1, borderColor: colors.warning }}>
      <Text variant="caption" style={{ color: colors.warning }}>{msg}</Text>
    </View>
  );
}

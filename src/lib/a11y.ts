/**
 * Props for an icon-only button: a name screen readers announce and, on a computer, the same words
 * as a hover tip. Spread onto a Pressable: <Pressable {...iconButton(t('common.delete'))} />.
 */
import { Platform } from 'react-native';

export const iconButton = (label: string) =>
  ({
    accessibilityRole: 'button' as const,
    accessibilityLabel: label,
    ...(Platform.OS === 'web' ? ({ title: label } as object) : {}),
  }) as { accessibilityRole: 'button'; accessibilityLabel: string };

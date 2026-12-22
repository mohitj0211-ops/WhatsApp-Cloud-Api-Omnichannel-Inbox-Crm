/**
 * Props for an icon-only button: a name screen readers announce and, on a computer, the same words
 * as a hover tip. Spread onto a Pressable: <Pressable {...iconButton(t('common.delete'))} />.
 */
import { hoverTitle } from '@/lib/hoverTitle';

export const iconButton = (label: string) =>
  ({
    accessibilityRole: 'button' as const,
    accessibilityLabel: label,
    // A plain `title` prop never reaches the page; hoverTitle sets it on the element itself.
    ...hoverTitle(label),
  }) as { accessibilityRole: 'button'; accessibilityLabel: string };

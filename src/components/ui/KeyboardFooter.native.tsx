/**
 * Phones: keeps a page's pinned footer (wizard Back / Next, Save / Submit) just above
 * the keyboard while typing, instead of hidden behind it. When the keyboard is open the
 * home-indicator space is not needed, so the footer drops by that much.
 */
import type { PropsWithChildren } from 'react';
import { KeyboardStickyView } from 'react-native-keyboard-controller';

export function KeyboardFooter({ children, bottomInset = 0 }: PropsWithChildren<{ bottomInset?: number }>) {
  return <KeyboardStickyView offset={{ closed: 0, opened: bottomInset }}>{children}</KeyboardStickyView>;
}

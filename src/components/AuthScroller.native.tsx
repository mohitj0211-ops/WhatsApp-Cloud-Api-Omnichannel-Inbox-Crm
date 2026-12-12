/**
 * Phones: keeps the focused field (email, password, code) above the keyboard. The Android
 * app draws edge to edge, so the window no longer shrinks for the keyboard by itself.
 */
import type { ComponentProps } from 'react';
import { KeyboardAwareScrollView } from 'react-native-keyboard-controller';

export function AuthScroller(props: ComponentProps<typeof KeyboardAwareScrollView>) {
  return <KeyboardAwareScrollView {...props} />;
}

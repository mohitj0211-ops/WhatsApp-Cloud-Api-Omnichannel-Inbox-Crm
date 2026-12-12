/** Web: a plain scroll view (the browser keeps the focused field in view itself). */
import type { ComponentProps } from 'react';
import { ScrollView } from 'react-native';

export function AuthScroller({ bottomOffset: _bottomOffset, ...props }: ComponentProps<typeof ScrollView> & { bottomOffset?: number }) {
  return <ScrollView {...props} />;
}

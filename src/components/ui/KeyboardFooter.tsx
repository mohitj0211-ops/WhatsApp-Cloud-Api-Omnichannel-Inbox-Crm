/** Web: a page footer needs no keyboard handling (the browser moves the page itself). */
import type { PropsWithChildren } from 'react';

export function KeyboardFooter({ children }: PropsWithChildren<{ bottomInset?: number }>) {
  return <>{children}</>;
}

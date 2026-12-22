/**
 * A hover hint for the web: spread it on a View, Pressable or Text, e.g. `<Pressable {...hoverTitle('Undo')}>`.
 * A plain `title` prop never reaches the page (the web renderer drops it), so this sets it on the element itself.
 * On phones it does nothing. Don't use it on a component that already has its own `ref`.
 */
import { Platform } from 'react-native';

export function hoverTitle(text: string | null | undefined): object {
  if (Platform.OS !== 'web') return {};
  return {
    ref: (el: unknown) => {
      const node = el as { setAttribute?: (k: string, v: string) => void; removeAttribute?: (k: string) => void } | null;
      if (!node?.setAttribute) return;
      if (text) node.setAttribute('title', text);
      else node.removeAttribute?.('title');
    },
  };
}

/**
 * A photo in a chat that stays put. An open chat is re-read every few seconds, and
 * the server can hand back a new (signed) link for the same picture each time.
 * A plain <Image> reloads, and fades in again, on every new link, so photos blinked.
 *
 * Here, once a picture has loaded, the same message keeps showing it whatever link
 * comes later, and the disk cache is keyed by the message, so scrolling away and back
 * (or reopening the chat) shows it straight from cache too.
 */
import { Image, type ImageProps } from 'expo-image';
import { useState } from 'react';

type Props = Omit<ImageProps, 'source'> & {
  uri: string;
  /** The message's id: the picture never changes for one message. */
  messageId?: string;
};

const isLocal = (id?: string) => !id || id.startsWith('local-');

export function ChatImage({ uri, messageId, transition, ...rest }: Props) {
  const [shown, setShown] = useState<{ id?: string; uri: string } | null>(null);
  // A different message in this spot (list recycling) starts fresh.
  const held = shown && shown.id === messageId ? shown.uri : null;
  const src = held ?? uri;
  const stable = !isLocal(messageId);
  return (
    <Image
      {...rest}
      source={src ? { uri: src, cacheKey: stable ? `msg:${messageId}` : undefined } : undefined}
      cachePolicy="memory-disk"
      recyclingKey={messageId}
      // Fade only the first time; a picture already on screen never fades again.
      transition={held ? 0 : transition}
      onLoad={(e) => {
        if (!held && src && stable) setShown({ id: messageId, uri: src });
        rest.onLoad?.(e);
      }}
    />
  );
}

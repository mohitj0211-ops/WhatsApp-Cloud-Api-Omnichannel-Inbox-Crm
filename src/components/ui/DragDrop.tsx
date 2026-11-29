/**
 * Web drag and drop, as thin wrappers: `DragSource` makes its children
 * draggable with a text payload, `DropTarget` accepts drops of that payload.
 * On Android and iOS both render their children untouched (no dragging there;
 * screens offer a selection mode and a "Move to" action instead).
 */
import { createElement, useState, type ReactNode } from 'react';
import { Platform } from 'react-native';

const MIME = 'application/x-wapp-drag';

type DragEventLike = {
  dataTransfer: { setData: (t: string, v: string) => void; getData: (t: string) => string; types: readonly string[]; effectAllowed: string; dropEffect: string };
  preventDefault: () => void;
};

export function DragSource({ payload, children, onDragStart }: { payload: string; children: ReactNode; onDragStart?: () => void }) {
  if (Platform.OS !== 'web') return <>{children}</>;
  return createElement(
    'div',
    {
      draggable: true,
      style: { display: 'contents' },
      onDragStart: (e: DragEventLike) => {
        e.dataTransfer.setData(MIME, payload);
        e.dataTransfer.setData('text/plain', payload);
        e.dataTransfer.effectAllowed = 'move';
        onDragStart?.();
      },
    },
    children,
  );
}

/** `children` gets `over` (a drag is hovering it) so it can highlight itself. */
export function DropTarget({ onDrop, children }: { onDrop: (payload: string) => void; children: (over: boolean) => ReactNode }) {
  const [over, setOver] = useState(false);
  if (Platform.OS !== 'web') return <>{children(false)}</>;
  const accepts = (e: DragEventLike) => Array.from(e.dataTransfer.types ?? []).includes(MIME);
  return createElement(
    'div',
    {
      onDragOver: (e: DragEventLike) => {
        if (!accepts(e)) return;
        e.preventDefault();
        e.dataTransfer.dropEffect = 'move';
        if (!over) setOver(true);
      },
      onDragLeave: () => setOver(false),
      onDrop: (e: DragEventLike) => {
        if (!accepts(e)) return;
        e.preventDefault();
        setOver(false);
        onDrop(e.dataTransfer.getData(MIME));
      },
    },
    children(over),
  );
}

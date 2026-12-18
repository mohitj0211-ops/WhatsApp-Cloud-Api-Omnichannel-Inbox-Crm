/**
 * App dialogs: one themed card (see components/ui/DialogHost) instead of the
 * platform's native alert, on Android, iOS and web alike. `showAlert` and
 * `confirmAction` can be called from anywhere, React or not; the host mounted
 * in the root layout draws whatever is queued.
 */
import { create } from 'zustand';

import { toast, useToast } from './toast';

export type DialogButton = { text: string; style?: 'default' | 'cancel' | 'destructive'; onPress?: () => void };
export type DialogTone = 'info' | 'success' | 'warning' | 'danger';
export type DialogRequest = { id: number; title: string; message?: string; buttons: DialogButton[]; tone: DialogTone; onDismiss?: () => void };

type DialogState = { queue: DialogRequest[]; push: (d: Omit<DialogRequest, 'id'>) => void; close: (id: number) => void };

let nextId = 1;

export const useDialogStore = create<DialogState>()((set) => ({
  queue: [],
  push: (d) => set((s) => ({ queue: [...s.queue, { ...d, id: nextId++ }] })),
  close: (id) => set((s) => ({ queue: s.queue.filter((d) => d.id !== id) })),
}));

/** A tone from the title's wording, so plain calls still get a fitting icon. */
const guessTone = (title: string): DialogTone =>
  /fail|error|could ?n.t|couldn|not |unable|invalid|denied|refused/i.test(title)
    ? 'danger'
    : /sent|saved|done|added|scheduled|synced|success|cancelled|deleted|created|transferred|assigned|copied|updated|published|removed|archived|restored|connected/i.test(title)
      ? 'success'
      : 'info';

/**
 * A note for the person. Good news and short information ("Transferred to
 * Pooja") become a toast that does not block the screen; problems, warnings and
 * long explanations stay a card that needs an OK.
 */
export const showAlert = (title: string, message?: string, tone?: DialogTone): void => {
  const t = tone ?? guessTone(title);
  const short = !message || message.length <= 140;
  const quiet = t === 'success' || (t === 'info' && !message);
  if (quiet && short && useToast.getState().hosts > 0) {
    toast(title, { tone: t === 'success' ? 'success' : 'info', detail: message });
    return;
  }
  useDialogStore.getState().push({ title, message, tone: t, buttons: [{ text: 'OK' }] });
};

export type ConfirmOptions = {
  title: string;
  message?: string;
  confirmText: string;
  cancelText: string;
  destructive?: boolean;
};

/** Resolves true when the user confirms. */
export const confirmAction = ({ title, message, confirmText, cancelText, destructive }: ConfirmOptions): Promise<boolean> =>
  new Promise((resolve) => {
    useDialogStore.getState().push({
      title,
      message,
      tone: destructive ? 'danger' : 'warning',
      buttons: [
        { text: cancelText, style: 'cancel', onPress: () => resolve(false) },
        { text: confirmText, style: destructive ? 'destructive' : 'default', onPress: () => resolve(true) },
      ],
      onDismiss: () => resolve(false),
    });
  });

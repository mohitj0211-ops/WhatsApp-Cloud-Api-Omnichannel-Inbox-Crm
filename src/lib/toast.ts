/**
 * A short note at the bottom of the screen ("Number copied", "Chat transferred
 * to Pooja"), gone after a moment. Success and plain information use toasts;
 * blocking dialogs are kept for problems and for questions.
 */
import { create } from 'zustand';

import { useDialogStore } from './dialog';

export type ToastTone = 'info' | 'success' | 'danger';

type ToastState = {
  text: string | null;
  detail: string | null;
  tone: ToastTone;
  seq: number;
  /** How many toast hosts are on screen; dialogs fall back to a card when none is. */
  hosts: number;
};

export const useToast = create<ToastState>()(() => ({ text: null, detail: null, tone: 'info', seq: 0, hosts: 0 }));

let timer: ReturnType<typeof setTimeout> | undefined;

/** A failure or a request to act must not slip away in a toast: it gets a card with an OK. */
const FAILED = /fail|error|could ?n.t|couldn|unable|invalid|denied|refused|not (sent|saved|found|allowed|connected)|too (big|large|long)|went wrong/i;
const ASKS = /please|first|try again|check the|fix /i;

export const toast = (text: string, opts?: { tone?: ToastTone; detail?: string }) => {
  const detail = opts?.detail ?? null;
  const failed = opts?.tone === 'danger' || (!opts?.tone && FAILED.test(text));
  if (failed || (!opts?.tone && ASKS.test(text))) {
    useDialogStore.getState().push({ title: text, message: detail ?? undefined, tone: failed ? 'danger' : 'warning', buttons: [{ text: 'OK' }] });
    return;
  }
  useToast.setState((s) => ({ text, detail, tone: opts?.tone ?? 'info', seq: s.seq + 1 }));
  if (timer) clearTimeout(timer);
  // At least 3.5 s so it can be read; longer notes stay a little longer (up to 6 s). A tap closes it.
  const ms = Math.min(6000, Math.max(3500, 1800 + (text.length + (detail?.length ?? 0)) * 35));
  timer = setTimeout(() => useToast.setState({ text: null, detail: null }), ms);
};

export const dismissToast = () => {
  if (timer) clearTimeout(timer);
  useToast.setState({ text: null, detail: null });
};

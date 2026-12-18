/**
 * A short note at the bottom of the screen ("Number copied", "Chat transferred
 * to Pooja"), gone after a moment. Success and plain information use toasts;
 * blocking dialogs are kept for problems and for questions.
 */
import { create } from 'zustand';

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

export const toast = (text: string, opts?: { tone?: ToastTone; detail?: string }) => {
  const detail = opts?.detail ?? null;
  useToast.setState((s) => ({ text, detail, tone: opts?.tone ?? 'info', seq: s.seq + 1 }));
  if (timer) clearTimeout(timer);
  // Longer notes stay a little longer, so they can be read.
  const ms = Math.min(5000, 1800 + ((text.length + (detail?.length ?? 0)) * 35));
  timer = setTimeout(() => useToast.setState({ text: null, detail: null }), ms);
};

export const dismissToast = () => {
  if (timer) clearTimeout(timer);
  useToast.setState({ text: null, detail: null });
};

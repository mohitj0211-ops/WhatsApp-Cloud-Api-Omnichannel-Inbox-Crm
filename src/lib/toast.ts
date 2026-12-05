/** A short note at the bottom of the screen ("Number copied"), gone after a moment. */
import { create } from 'zustand';

export const useToast = create<{ text: string | null; seq: number }>()(() => ({ text: null, seq: 0 }));

let timer: ReturnType<typeof setTimeout> | undefined;
export const toast = (text: string) => {
  useToast.setState((s) => ({ text, seq: s.seq + 1 }));
  if (timer) clearTimeout(timer);
  timer = setTimeout(() => useToast.setState({ text: null }), 1800);
};

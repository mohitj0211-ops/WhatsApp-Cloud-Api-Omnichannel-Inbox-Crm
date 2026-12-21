/** Tapping one action on a canvas card opens that same action in the editor on the right. */
let wanted: string | null = null;
const subs = new Set<(id: string) => void>();
export const focusAction = (id: string) => { wanted = id; subs.forEach((f) => f(id)); };
export const wantedAction = () => wanted;
export const onActionFocus = (f: (id: string) => void) => { subs.add(f); return () => { subs.delete(f); }; };

/** Whether a broadcast thread has every search word (lower-case) somewhere in its names. A template's name matches with spaces or underscores. */
export const matchesBroadcast = (items: { name?: string; template?: string; audience?: string }[], words: string[]) => {
  const hay = items
    .flatMap((b) => [b.name, b.template, (b.template ?? '').replace(/_/g, ' '), b.audience])
    .filter(Boolean)
    .join(' \n ')
    .toLowerCase();
  return words.every((w) => hay.includes(w));
};

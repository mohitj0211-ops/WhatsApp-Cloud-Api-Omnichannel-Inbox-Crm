/** Download a bot as a file and pick one to upload (web only). */
import { Platform } from 'react-native';

export const canUseFiles = Platform.OS === 'web' && typeof document !== 'undefined';

export function downloadJson(name: string, data: unknown) {
  if (!canUseFiles) return;
  const blob = new Blob([JSON.stringify(data, null, 1)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `${(name || 'bot').replace(/[^\p{L}\p{N} _-]+/gu, '').trim().slice(0, 60) || 'bot'}.starbuz-bot.json`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

/** Opens the file picker; resolves with the file's content read as JSON, or null if nothing was picked. Throws a plain error for a wrong file. */
export function pickJson(): Promise<unknown | null> {
  return new Promise((resolve, reject) => {
    if (!canUseFiles) return resolve(null);
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = '.json,application/json';
    input.onchange = () => {
      const f = input.files?.[0];
      if (!f) return resolve(null);
      if (f.size > 1_000_000) return reject(new Error('That file is too big to be a bot file.'));
      f.text().then((t) => { try { resolve(JSON.parse(t)); } catch { reject(new Error('That file can’t be read. Use a file made with “Download as a file”.')); } }, () => reject(new Error('That file can’t be read.')));
    };
    input.click();
  });
}

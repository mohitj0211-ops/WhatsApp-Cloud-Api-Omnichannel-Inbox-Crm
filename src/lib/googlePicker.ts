/**
 * Google's own "choose a file" window (web). Only the spreadsheets picked here
 * become readable by WA Starbuz (drive.file access), which is why Google treats
 * it as a light permission.
 */
import { Platform } from 'react-native';

type PickerDoc = { id: string; name: string };
type G = {
  picker: {
    PickerBuilder: new () => unknown;
    DocsView: new (id: unknown) => { setMode: (m: unknown) => unknown; setIncludeFolders: (b: boolean) => unknown };
    ViewId: { SPREADSHEETS: unknown };
    DocsViewMode: { LIST: unknown };
    Action: { PICKED: string; CANCEL: string };
    Response: { ACTION: string; DOCUMENTS: string };
    Document: { ID: string; NAME: string };
  };
};

let loading: Promise<void> | null = null;
const loadPicker = () =>
  (loading ??= new Promise<void>((resolve, reject) => {
    const w = window as unknown as { gapi?: { load: (n: string, cb: () => void) => void } };
    const done = () => w.gapi!.load('picker', () => resolve());
    if (w.gapi) return done();
    const s = document.createElement('script');
    s.src = 'https://apis.google.com/js/api.js';
    s.onload = done;
    s.onerror = () => { loading = null; reject(new Error('Could not load the Google file picker')); };
    document.head.appendChild(s);
  }));

/** Opens the picker for spreadsheets; resolves with the picked file, or null when cancelled. */
export async function pickSpreadsheet(token: string, apiKey: string, appId: string): Promise<PickerDoc | null> {
  if (Platform.OS !== 'web' || typeof window === 'undefined') throw new Error('Open WA Starbuz on the website to choose a sheet.');
  await loadPicker();
  const g = (window as unknown as { google: G }).google;
  return new Promise((resolve) => {
    const view = new g.picker.DocsView(g.picker.ViewId.SPREADSHEETS);
    view.setMode(g.picker.DocsViewMode.LIST);
    view.setIncludeFolders(false);
    const b = new g.picker.PickerBuilder() as unknown as Record<string, (...a: unknown[]) => unknown>;
    let pb = b.addView(view) as typeof b;
    pb = pb.setOAuthToken(token) as typeof b;
    pb = pb.setDeveloperKey(apiKey) as typeof b;
    if (appId) pb = pb.setAppId(appId) as typeof b;
    pb = pb.setTitle('Choose the Google Sheet for this bot') as typeof b;
    pb = pb.setCallback((data: Record<string, unknown>) => {
      const action = data[g.picker.Response.ACTION];
      if (action === g.picker.Action.PICKED) {
        const doc = (data[g.picker.Response.DOCUMENTS] as Record<string, string>[])[0];
        resolve({ id: doc[g.picker.Document.ID], name: doc[g.picker.Document.NAME] });
      } else if (action === g.picker.Action.CANCEL) resolve(null);
    }) as typeof b;
    (pb.build() as { setVisible: (v: boolean) => void }).setVisible(true);
  });
}

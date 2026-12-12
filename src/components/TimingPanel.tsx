/**
 * Test aid: a small panel listing how long chat messages take to reach the screen.
 * Turned on with `?timings=1` (remembered on this browser), off with `?timings=0`.
 */
import { useEffect, useState } from 'react';
import { Platform, Pressable, ScrollView, Text, View } from 'react-native';

import { chatTimings, onChatTiming } from '@/services/inbox/manager';

const enabled = () => {
  if (Platform.OS !== 'web' || typeof window === 'undefined') return false;
  try {
    const q = new URLSearchParams(window.location.search).get('timings');
    if (q === '1') window.localStorage.setItem('chatTimings', '1');
    if (q === '0') window.localStorage.removeItem('chatTimings');
    return window.localStorage.getItem('chatTimings') === '1';
  } catch {
    return false;
  }
};

export function TimingPanel() {
  const [on] = useState(enabled);
  const [open, setOpen] = useState(true);
  const [, tick] = useState(0);
  useEffect(() => (on ? onChatTiming(() => tick((n) => n + 1)) : undefined), [on]);
  if (!on) return null;
  const rows = chatTimings().slice(-14).reverse();
  return (
    <View style={{ position: 'absolute', left: 12, bottom: 12, width: 360, backgroundColor: 'rgba(10,20,40,0.92)', borderRadius: 10, padding: 10, zIndex: 9999 }}>
      <Pressable onPress={() => setOpen((o) => !o)}>
        <Text style={{ color: '#9CC2FF', fontWeight: '800', fontSize: 12 }}>Chat timings {open ? '▾' : '▸'} (lag = seconds after the WhatsApp time)</Text>
      </Pressable>
      {open ? (
        <ScrollView style={{ maxHeight: 260, marginTop: 6 }}>
          {rows.length ? (
            rows.map((r, i) => (
              <Text key={i} style={{ color: '#fff', fontSize: 11.5, fontFamily: 'monospace', lineHeight: 17 }}>
                {r.at} {r.what}
                {r.via ? ` · ${r.via}` : ''}
                {r.lag != null ? ` · ${r.lag}s` : ''}
                {r.status ? ` · ${r.status}` : ''}
                {r.text ? ` · ${r.text}` : ''}
              </Text>
            ))
          ) : (
            <Text style={{ color: '#ccc', fontSize: 11.5 }}>Open a chat and send or receive a message.</Text>
          )}
        </ScrollView>
      ) : null}
    </View>
  );
}

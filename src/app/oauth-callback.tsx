/**
 * Where Facebook and Google send the browser back after "Continue with…".
 * It hands the one-time code to the WA Starbuz window that opened the popup,
 * then closes itself. The code is exchanged on the server, never kept here.
 */
import { useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { View } from 'react-native';

import { Text } from '@/components/ui';

export default function OAuthCallback() {
  const p = useLocalSearchParams<{ code?: string; state?: string; error?: string; error_description?: string; error_reason?: string }>();
  const [msg, setMsg] = useState('Finishing the connection…');
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const payload = { type: 'wa-oauth', code: p.code ?? '', state: p.state ?? '', error: p.error_description || p.error_reason || p.error || '' };
    const t = setTimeout(() => {
      if (window.opener) {
        window.opener.postMessage(payload, window.location.origin);
        window.close();
        setMsg('Connected. You can close this window.');
      } else setMsg(payload.error ? `Not connected: ${payload.error}` : 'Done. Go back to the WA Starbuz tab.');
    }, 0);
    return () => clearTimeout(t);
  }, [p.code, p.state, p.error, p.error_description, p.error_reason]);
  return (
    <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24 }}>
      <Text>{msg}</Text>
    </View>
  );
}

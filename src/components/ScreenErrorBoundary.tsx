/**
 * The friendly error screen used by Expo Router error boundaries (root layout, bots and AI agents screens).
 * Never a blank page and never raw error text: a short message and a Try again button.
 * If the error only means "this page is older than the website", the page reloads once and shows
 * "Updating… one moment" instead.
 */
import { useEffect, useState } from 'react';
import { Pressable, Text as RNText, View } from 'react-native';

import { reportCrash, reportPage } from '@/services/errorReport';
import { reportScreenCrash } from '@/services/productFeedback';
import { canReloadForUpdate, isChunkError, reloadOnceForUpdate } from '@/services/staleBundle';

export function ScreenErrorBoundary({ error, retry }: { error: Error; retry: () => Promise<void> }) {
  const [details, setDetails] = useState(false);
  // Decided once per error: a reload is started (or not) on the first render.
  const [updating] = useState(() => isChunkError(error) && canReloadForUpdate());
  useEffect(() => {
    if (updating) {
      reloadOnceForUpdate(false);
      return;
    }
    reportCrash(error, 'screen');
    // Bots and AI agents screens also go to Product feedback (channel only, no personal details).
    reportScreenCrash(error, reportPage());
  }, [error, updating]);

  if (updating) {
    return (
      <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: '#FFFFFF' }}>
        <RNText accessibilityRole="text" style={{ fontSize: 18, fontWeight: '600', color: '#0E0E11' }}>
          Updating… one moment
        </RNText>
      </View>
    );
  }
  return (
    <View style={{ flex: 1, padding: 24, paddingTop: 80, gap: 12, backgroundColor: '#FFFFFF' }}>
      <RNText style={{ fontSize: 20, fontWeight: '700', color: '#0E0E11' }}>Something went wrong</RNText>
      <RNText style={{ fontSize: 15, color: '#3F3F46', lineHeight: 21 }}>
        We have been told about it automatically. Tap Try again. If it happens again, go back and open this screen once more.
      </RNText>
      <Pressable
        accessibilityRole="button"
        onPress={() => void retry()}
        style={{ alignSelf: 'flex-start', marginTop: 12, backgroundColor: '#4F46E5', paddingHorizontal: 20, paddingVertical: 10, borderRadius: 10 }}>
        <RNText style={{ fontSize: 16, fontWeight: '600', color: '#FFFFFF' }}>Try again</RNText>
      </Pressable>
      <RNText onPress={() => setDetails((d) => !d)} style={{ fontSize: 13, color: '#71717A', marginTop: 8 }}>
        {details ? 'Hide details for support' : 'Details for support'}
      </RNText>
      {details ? (
        <RNText selectable style={{ fontSize: 12, color: '#71717A' }}>
          {`${error?.name ?? 'Error'}: ${error?.message ?? ''}`}
        </RNText>
      ) : null}
    </View>
  );
}

/**
 * Public, signed-out pages (About, Privacy, Terms, Data deletion) that Google and
 * Meta reviewers open. Plain text blocks, readable on phone and desktop.
 */
import { Link } from 'expo-router';
import type { ReactNode } from 'react';
import { ScrollView, View } from 'react-native';

import { Text } from '@/components/ui';
import { useTheme } from '@/theme/ThemeProvider';

export const COMPANY = 'Starbuzz Digimark';
export const CONTACT = 'connect@starbuzzdigimark.com';
export const PLACE = 'Chhatrapati Sambhajinagar, Maharashtra, India';

export type Block = { h?: string; p?: string; list?: string[] };

export function LegalPage({ title, updated, intro, blocks, footer }: { title: string; updated?: string; intro?: string; blocks: Block[]; footer?: ReactNode }) {
  const { colors } = useTheme();
  return (
    <ScrollView style={{ flex: 1, backgroundColor: colors.background }} contentContainerStyle={{ alignItems: 'center', padding: 20, paddingBottom: 60 }}>
      <View style={{ width: '100%', maxWidth: 760, gap: 14 }}>
        <View style={{ flexDirection: 'row', gap: 16, flexWrap: 'wrap', paddingVertical: 8 }}>
          <Link href="/about"><Text tone="primary" weight="600">WA Starbuz</Text></Link>
          <Link href="/privacy"><Text tone="muted">Privacy</Text></Link>
          <Link href="/terms"><Text tone="muted">Terms</Text></Link>
          <Link href="/data-deletion"><Text tone="muted">Data deletion</Text></Link>
          <Link href="/login"><Text tone="muted">Sign in</Text></Link>
        </View>
        <Text variant="h1">{title}</Text>
        {updated ? <Text tone="faint" variant="caption">Last updated: {updated}</Text> : null}
        {intro ? <Text>{intro}</Text> : null}
        {blocks.map((b, i) => (
          <View key={i} style={{ gap: 6 }}>
            {b.h ? <Text variant="h3" style={{ marginTop: 8 }}>{b.h}</Text> : null}
            {b.p ? <Text>{b.p}</Text> : null}
            {b.list?.map((l, j) => (
              <Text key={j} style={{ paddingLeft: 12 }}>• {l}</Text>
            ))}
          </View>
        ))}
        {footer}
        <Text tone="faint" variant="caption" style={{ marginTop: 24 }}>
          WA Starbuz is a product of {COMPANY}, {PLACE}. Contact: {CONTACT}
        </Text>
      </View>
    </ScrollView>
  );
}

/** Placeholder rows shaped like a list (avatar or icon, two lines), shown while a list loads. */
import { View } from 'react-native';

import { Skeleton } from '@/components/ui';

export function ListSkeleton({ rows = 4, icon = true, padding = 16 }: { rows?: number; icon?: boolean; padding?: number }) {
  return (
    <View style={{ padding, gap: 16 }} accessibilityLabel="Loading">
      {Array.from({ length: rows }, (_, i) => (
        <View key={i} style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
          {icon ? <Skeleton h={36} w={36} r={12} /> : null}
          <View style={{ flex: 1, gap: 7 }}>
            <Skeleton h={14} w={i % 2 ? '55%' : '70%'} />
            <Skeleton h={11} w={i % 2 ? '35%' : '45%'} />
          </View>
        </View>
      ))}
    </View>
  );
}

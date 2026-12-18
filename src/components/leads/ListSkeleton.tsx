/** Placeholder card rows while a list of tags, fields, segments, boards or trashed contacts loads. */
import { View } from 'react-native';

import { Row, Skeleton } from '@/components/ui';
import { useTheme } from '@/theme/ThemeProvider';

export function ListSkeleton({ rows = 5, avatar = false, label = 'Loading' }: { rows?: number; avatar?: boolean; label?: string }) {
  const { colors, radius } = useTheme();
  return (
    <View
      accessibilityLabel={label}
      style={{ backgroundColor: colors.surface, borderColor: colors.border, borderWidth: 1, borderRadius: radius.lg, overflow: 'hidden' }}
    >
      {Array.from({ length: rows }, (_, i) => (
        <Row key={i} gap={12} style={{ paddingHorizontal: 16, paddingVertical: 14, borderTopWidth: i ? 1 : 0, borderTopColor: colors.border }}>
          {avatar ? <Skeleton w={36} h={36} r={18} /> : null}
          <View style={{ flex: 1, gap: 7 }}>
            <Skeleton w={`${35 + ((i * 17) % 40)}%` as `${number}%`} h={13} />
            <Skeleton w={`${20 + ((i * 29) % 30)}%` as `${number}%`} h={10} />
          </View>
          <Skeleton w={24} h={24} r={12} />
        </Row>
      ))}
    </View>
  );
}

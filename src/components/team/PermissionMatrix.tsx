/**
 * Permission editor for a role. The catalogue comes from the server
 * (`getPermissions`): groups → features → actions, with the verb columns a
 * feature actually supports. Rendered mobile-first as toggle chips grouped by
 * feature rather than a wide grid, so it reads on a phone.
 *
 * Only action keys are tracked here (e.g. `CRM.CONTACT.LIST`). The role API is
 * sent the expanded effective set (`expandPermissions`) at save time, by the
 * caller — this component only tracks what the owner ticks.
 */
import type { PermissionCatalogue } from '@ab-ecosystem/sso';
import { Check, Lock } from 'lucide-react-native';
import { memo, useMemo, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { Row, SearchField, Text } from '@/components/ui';
import { useTheme } from '@/theme/ThemeProvider';

type Props = {
  catalogue?: PermissionCatalogue;
  selected: Set<string>;
  onToggle: (key: string, next: boolean) => void;
  disabled?: boolean;
};

function PermissionMatrixInner({ catalogue, selected, onToggle, disabled }: Props) {
  const { colors, radius } = useTheme();
  const [q, setQ] = useState('');
  const query = q.trim().toLowerCase();

  const groups = useMemo(() => catalogue?.groups ?? [], [catalogue]);
  const total = useMemo(() => {
    let n = 0;
    for (const g of groups) for (const f of g.features ?? []) n += (f.actions ?? []).length;
    return n;
  }, [groups]);

  if (!catalogue) return null;

  const matches = (label: string, key: string) => !query || label.toLowerCase().includes(query) || key.toLowerCase().includes(query);

  return (
    <View style={{ gap: 14 }}>
      {total >= 12 ? <SearchField value={q} onChangeText={setQ} placeholder="Find a permission" /> : null}
      {groups.map((g) => {
        const features = (g.features ?? [])
          .map((f) => ({ ...f, actions: (f.actions ?? []).filter((a) => matches(a.label, a.key) || matches(f.label, f.key)) }))
          .filter((f) => f.actions.length);
        if (!features.length) return null;
        return (
          <View key={g.name} style={{ gap: 10 }}>
            <Text variant="caption" weight="700" tone="muted" style={{ paddingHorizontal: 2 }}>
              {g.name.toUpperCase()}
            </Text>
            {features.map((f) => (
              <View key={f.key} style={[styles.feature, { borderColor: colors.border, borderRadius: radius.md, backgroundColor: colors.surface }]}>
                <Row style={{ alignItems: 'center', gap: 6 }}>
                  <Text variant="bodyStrong" style={{ flex: 1 }} numberOfLines={2}>
                    {f.label}
                  </Text>
                  {!f.entitled ? <Lock size={13} color={colors.textFaint} /> : null}
                </Row>
                <Row gap={8} style={{ flexWrap: 'wrap', marginTop: 8 }}>
                  {f.actions.map((a) => {
                    const on = selected.has(a.key);
                    return (
                      <Pressable
                        key={a.key}
                        disabled={disabled}
                        onPress={() => onToggle(a.key, !on)}
                        accessibilityRole="checkbox"
                        accessibilityState={{ checked: on, disabled }}
                        accessibilityLabel={`${f.label} — ${a.label}`}
                        style={[
                          styles.chip,
                          {
                            borderRadius: radius.sm,
                            borderColor: on ? colors.primary : colors.border,
                            backgroundColor: on ? colors.primarySoft : 'transparent',
                            opacity: disabled ? 0.6 : 1,
                          },
                        ]}
                      >
                        {on ? <Check size={13} color={colors.primary} /> : null}
                        <Text variant="caption" weight={on ? '700' : '500'} style={{ color: on ? colors.primary : colors.textMuted }}>
                          {a.label}
                        </Text>
                      </Pressable>
                    );
                  })}
                </Row>
              </View>
            ))}
          </View>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  feature: { borderWidth: StyleSheet.hairlineWidth, padding: 12 },
  chip: { flexDirection: 'row', alignItems: 'center', gap: 5, borderWidth: 1, paddingVertical: 6, paddingHorizontal: 10 },
});

export const PermissionMatrix = memo(PermissionMatrixInner);

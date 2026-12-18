/**
 * One way to put actions in a page's header, everywhere: at most one main
 * action (a solid button with a word on it) and a few quiet secondary actions
 * (icon buttons that say what they do on hover and to screen readers).
 *
 * `Screen` and `Hero` take `action` / `actions` and place them here, so pages
 * don't each invent their own header buttons. See docs/design-direction.md.
 */
import type { ReactNode } from 'react';
import { Platform, Pressable, StyleSheet, View } from 'react-native';

import { useDesktop } from '@/hooks/useDesktop';
import { useTheme } from '@/theme/ThemeProvider';
import { Button } from './Button';
import { Text } from './Text';

export type PageAction = {
  /** What happens, as a verb: "New campaign", "Import", "Export". */
  label: string;
  onPress: () => void;
  icon?: ReactNode;
  disabled?: boolean;
  loading?: boolean;
};

type Props = {
  /** The one main action of the page. */
  action?: PageAction;
  /** Quieter actions, shown as icon buttons (with the label when there is no icon). */
  actions?: PageAction[];
  /** On the dark gradient header (phones): light buttons. */
  onHero?: boolean;
};

export function PageActions({ action, actions, onHero }: Props) {
  const { colors, radius } = useTheme();
  const desktop = useDesktop();
  if (!action && !actions?.length) return null;
  return (
    <View style={styles.row}>
      {actions?.map((a) => (
        <Pressable
          key={a.label}
          onPress={a.onPress}
          disabled={a.disabled}
          accessibilityRole="button"
          accessibilityLabel={a.label}
          {...(Platform.OS === 'web' ? ({ title: a.label } as object) : {})}
          style={({ pressed, hovered }: { pressed: boolean; hovered?: boolean }) => [
            styles.secondary,
            a.icon ? styles.iconOnly : styles.withLabel,
            {
              borderRadius: radius.md,
              backgroundColor: onHero
                ? colors.heroGlass
                : pressed
                  ? colors.surfacePressed
                  : hovered
                    ? colors.surfaceAlt
                    : 'transparent',
              borderColor: onHero ? 'transparent' : colors.border,
              opacity: a.disabled ? 0.5 : 1,
            },
          ]}
        >
          {a.icon ?? (
            <Text variant="caption" weight="600" style={{ color: onHero ? colors.onHero : colors.text }}>
              {a.label}
            </Text>
          )}
        </Pressable>
      ))}
      {action ? (
        <Button
          title={desktop || !action.icon ? action.label : undefined}
          icon={action.icon}
          size="sm"
          variant={onHero ? 'light' : 'primary'}
          onPress={action.onPress}
          disabled={action.disabled}
          loading={action.loading}
          accessibilityLabel={action.label}
          style={{ alignSelf: 'center', height: 38 }}
        />
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  secondary: { height: 38, alignItems: 'center', justifyContent: 'center', borderWidth: StyleSheet.hairlineWidth },
  iconOnly: { width: 38 },
  withLabel: { paddingHorizontal: 12 },
});

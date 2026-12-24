import { Stack } from 'expo-router';

import { useTheme } from '@/theme/ThemeProvider';

/** Team-member area (people invited to client profiles). Separate from the owner app. */
export default function TeamLayout() {
  const { colors } = useTheme();
  return (
    <Stack
      screenOptions={{
        headerShown: false,
        contentStyle: { backgroundColor: colors.background },
        animation: 'fade_from_bottom',
      }}
    />
  );
}

import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ChevronDown } from 'lucide-react-native';
import { Pressable, StyleSheet, View } from 'react-native';

import { Avatar, Button, Card, Chip, Row, Screen, SectionHeader, Text } from '@/components/ui';
import { toast } from '@/lib/toast';
import { CountryPicker } from '@/components/ui/CountryPicker';
import { countryByCode } from '@/lib/countries';
import { useTheme } from '@/theme/ThemeProvider';
import { useAuthStore, useMyName } from '@/stores/auth';
import { useAccountCountry, useSettingsStore } from '@/stores/settings';
import { useAccountsStore } from '@/stores/accounts';
import type { CountryCode } from 'libphonenumber-js';

export default function ProfileScreen() {
  const { t } = useTranslation();
  const profile = useAuthStore((s) => s.profile);
  const context = useAuthStore((s) => s.context);
  const signOut = useAuthStore((s) => s.signOut);
  const name = useMyName();
  // Per account: each workspace can be in its own country.
  const activeId = useAccountsStore((s) => s.activeId);
  const country = useAccountCountry(activeId);
  const setAccountCountry = useSettingsStore((s) => s.setAccountCountry);
  const setCountry = (c: CountryCode) => (activeId ? setAccountCountry(activeId, c) : useSettingsStore.getState().setCountry(c));
  const [busy, setBusy] = useState(false);
  const [picking, setPicking] = useState(false);
  const { colors, radius } = useTheme();
  const current = countryByCode(country);
  const owner = context?.isOwner !== false;
  const roleTitle = owner ? t('profile.owner', { defaultValue: 'Owner' }) : context?.role?.title || t('profile.member', { defaultValue: 'Team member' });
  const roleHint = owner
    ? t('profile.ownerHint', { defaultValue: 'You can see and change everything in this workspace.' })
    : t('profile.memberHint', { defaultValue: 'You see the chats and pages your owner has given you. Ask them if something is missing.' });

  return (
    <Screen title={t('settings.profile')} back scroll maxWidth={640}>
      <View style={{ gap: 10, marginTop: 8 }}>
        <SectionHeader title={t('profile.you', { defaultValue: 'You' })} />
        <Card style={{ alignItems: 'center', gap: 8 }}>
          <Avatar name={name} uri={profile?.avatarUrl} size={72} />
          <Text variant="h2" numberOfLines={1}>{name}</Text>
          {profile?.email ? <Text tone="muted" numberOfLines={1}>{profile.email}</Text> : null}
          <Row gap={6} style={{ flexWrap: 'wrap', justifyContent: 'center' }}>
            <Chip label={context?.accountName || t('profile.myWorkspace', { defaultValue: 'My workspace' })} tone="primary" small />
            <Chip label={roleTitle} small />
          </Row>
          <Text variant="caption" tone="muted" style={{ textAlign: 'center' }}>{roleHint}</Text>
          <Text variant="micro" tone="faint" style={{ textAlign: 'center' }}>
            {t('profile.editElsewhere', { defaultValue: 'To change your name, password or two-step sign-in, ask your WA Starbuz team.' })}
          </Text>
        </Card>

        <SectionHeader title={t('profile.numbers', { defaultValue: 'Phone numbers' })} style={{ marginTop: 6 }} />
        <Card style={{ gap: 8 }}>
          <Text variant="h3">{t('profile.countryTitle', { defaultValue: 'Your country' })}</Text>
          <Text variant="caption" tone="muted">
            {t('profile.countryHint', { defaultValue: 'When someone types a number without +91 or another country code, we read it as a number from this country.' })}
          </Text>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t('profile.changeCountry', { defaultValue: 'Change country' })}
            onPress={() => setPicking(true)}
            style={({ pressed }) => [styles.select, { backgroundColor: colors.surfaceAlt, borderRadius: radius.md, opacity: pressed ? 0.8 : 1 }]}
          >
            <Text style={{ fontSize: 24 }}>{current?.flag ?? '🌐'}</Text>
            <Text variant="bodyStrong" style={{ flex: 1 }} numberOfLines={1}>
              {current ? current.name : country}
            </Text>
            <Text variant="bodyStrong" tone="muted">
              {current ? `+${current.dial}` : ''}
            </Text>
            <ChevronDown size={18} color={colors.textMuted} />
          </Pressable>
          <CountryPicker
            open={picking}
            value={current}
            title={t('auth.countryCode')}
            onClose={() => setPicking(false)}
            onSelect={(c) => {
              setCountry(c.code);
              setPicking(false);
              toast(t('profile.countrySaved', { defaultValue: 'Saved. Numbers now default to {{name}}.', name: c.name }), { tone: 'success' });
            }}
          />
        </Card>

        <SectionHeader title={t('profile.session', { defaultValue: 'This device' })} style={{ marginTop: 6 }} />
        <Card style={{ gap: 8 }}>
          <Text variant="caption" tone="muted">
            {t('profile.signOutHint', { defaultValue: 'Signing out removes your login from this device only. Your chats and contacts stay safe.' })}
          </Text>
          <Button
            title={t('profile.signOut', { defaultValue: 'Sign out' })}
            variant="danger"
            loading={busy}
            onPress={() => {
              setBusy(true);
              void signOut();
            }}
          />
        </Card>
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  select: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 14, height: 54 },
});

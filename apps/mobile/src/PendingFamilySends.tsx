import React, { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { useRouter } from 'expo-router';
import { loadPendingFamilySends } from './db/localapi';
import { colors, font, radius, space, tap, medium } from './theme';
import { useQuery } from './useData';

export function PendingFamilySends() {
  const { t } = useTranslation();
  const router = useRouter();
  const [attempt, setAttempt] = useState(0);
  const { data, error } = useQuery(loadPendingFamilySends, [attempt]);
  const deliveries = data?.deliveries ?? [];
  if (!deliveries.length && !error) return null;
  return (
    <View testID="pending-family-sends" style={s.card}>
      <Text accessibilityRole="header" style={font.h2}>{t('handoffs.pendingTitle')}</Text>
      {error ? (
        <View>
          <Text accessibilityRole="alert" style={font.muted}>{t('handoffs.outputsError')}</Text>
          <Pressable accessibilityRole="button" onPress={() => setAttempt((n) => n + 1)} style={s.row}>
            <Text style={s.link}>{t('common.retry')}</Text>
          </Pressable>
        </View>
      ) : null}
      {deliveries.map(({ requestId, tvdbId, title, action, orderRef, format, status, reservationKey }) => (
        <Pressable key={requestId} accessibilityRole="link" style={s.row} onPress={() =>
          router.push({ pathname: '/show/[id]', params: {
            id: String(tvdbId), section: 'plan', delivery: requestId, ...(reservationKey ? { reservation: reservationKey } : {}),
          } })}>
          <Text style={s.link}>{title} · {t('handoffs.' + action)}</Text>
          <Text style={font.muted}>{[orderRef ?? format, t('handoffs.state_' + status)].filter(Boolean).join(' · ')}</Text>
        </Pressable>
      ))}
    </View>
  );
}

const s = StyleSheet.create({
  card: { marginHorizontal: space(4), marginTop: space(4), padding: space(3), borderWidth: 1, borderColor: colors.border, borderRadius: radius.md, backgroundColor: colors.surface, gap: space(2) },
  row: { minHeight: tap, paddingVertical: space(2), borderTopWidth: 1, borderTopColor: colors.border, justifyContent: 'center' },
  link: { ...font.body, color: colors.link, fontWeight: medium },
});

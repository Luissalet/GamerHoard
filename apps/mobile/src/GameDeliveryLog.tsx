import React, { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import type { GameDelivery } from './db/localapi';
import { openFamilyItem } from './familyOpen';
import { colors, font, space } from './theme';

export function GameDeliveryLog({ deliveries }: { deliveries: GameDelivery[] }) {
  const { t } = useTranslation();
  if (!deliveries.length) return null;
  return (
    <View testID="game-delivery-log" style={s.log}>
      <Text accessibilityRole="header" style={font.h2}>{t('handoffs.log')}</Text>
      {deliveries.map((entry) => <DeliveryRow key={entry.requestId} entry={entry} />)}
    </View>
  );
}

function DeliveryRow({ entry }: { entry: GameDelivery }) {
  const { t, i18n } = useTranslation();
  const [openError, setOpenError] = useState(false);
  const date = new Intl.DateTimeFormat(i18n.language, { dateStyle: 'medium', timeStyle: 'short' });
  const result = entry.result;
  return (
    <View style={s.row} testID="family-delivery">
      <Text style={font.body}>{t('handoffs.' + entry.action)} · {entry.orderRef ?? entry.format ?? date.format(new Date(entry.start ?? entry.updatedAt))}</Text>
      <Text style={font.muted}>{t('handoffs.state_' + entry.status)}</Text>
      {result ? (
        <Pressable accessibilityRole="link" style={s.action} onPress={async () => {
          setOpenError(!await openFamilyItem(result.uri, result.locator));
        }}>
          <Text style={s.link}>{t('handoffs.openResult')}</Text>
        </Pressable>
      ) : null}
      {openError ? <Text accessibilityRole="alert" style={font.muted}>{t('handoffs.openError')}</Text> : null}
    </View>
  );
}

const s = StyleSheet.create({
  log: { gap: space(2), marginTop: space(2) },
  row: { borderTopWidth: 1, borderTopColor: colors.border, paddingVertical: space(2), gap: space(1) },
  action: { minHeight: 44, alignSelf: 'flex-start', justifyContent: 'center' },
  link: { ...font.body, color: colors.accent, fontWeight: '700' },
});

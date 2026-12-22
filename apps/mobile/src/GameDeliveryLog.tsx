import React, { useEffect, useRef, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { resumeGameAction, type GameDelivery } from './db/localapi';
import { focusSection } from './FamilyRelated';
import { openFamilyItem } from './familyOpen';
import { colors, font, space, tap, medium } from './theme';

export function GameDeliveryLog({ gameId, deliveries, deliveryId, onResume }: {
  gameId: number; deliveries: GameDelivery[]; deliveryId?: string; onResume: () => void;
}) {
  const { t } = useTranslation();
  if (!deliveries.length) return null;
  return (
    <View testID="game-delivery-log" style={s.log}>
      <Text accessibilityRole="header" style={font.h2}>{t('handoffs.log')}</Text>
      {deliveries.map((entry) => <DeliveryRow key={entry.requestId} gameId={gameId} entry={entry} focused={entry.requestId === deliveryId} onResume={onResume} />)}
    </View>
  );
}

function DeliveryRow({ gameId, entry, focused, onResume }: {
  gameId: number; entry: GameDelivery; focused: boolean; onResume: () => void;
}) {
  const { t, i18n } = useTranslation();
  const [openError, setOpenError] = useState(false);
  const [checking, setChecking] = useState(false);
  const [lookupError, setLookupError] = useState(false);
  const resume = async () => {
    setChecking(true);
    setLookupError(false);
    try {
      const result = await resumeGameAction(gameId, entry.requestId);
      setLookupError(result.code === 'lookup_unavailable');
    } catch { setLookupError(true); }
    finally {
      onResume();
      setChecking(false);
    }
  };
  const date = new Intl.DateTimeFormat(i18n.language, { dateStyle: 'medium', timeStyle: 'short' });
  const result = entry.result;
  const target = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (focused && target.current) focusSection(target.current);
  }, [focused, entry.status]);
  return React.createElement('div', { tabIndex: -1, ref: target, 'data-testid': 'family-delivery' },
    <View style={s.row}>
      <Text style={font.body}>{t('handoffs.' + entry.action)} · {entry.orderRef ?? entry.format ?? date.format(new Date(entry.start ?? entry.updatedAt))}</Text>
      {entry.quantity !== undefined ? <Text style={font.muted}>{t('handoffs.ordered', { quantity: entry.quantity })}</Text> : null}
      <Text accessibilityLiveRegion="polite" style={font.muted}>{t(entry.code === 'superseded' ? 'handoffs.superseded' : 'handoffs.state_' + entry.status)}</Text>
      {entry.status === 'pending' || (entry.status === 'failed' && entry.retryable) ? (
        <Pressable accessibilityRole="button" disabled={checking} style={s.action} onPress={() => void resume()}>
          <Text style={s.link}>{t(checking ? 'handoffs.checking' : 'handoffs.checkDelivery')}</Text>
        </Pressable>
      ) : null}
      {lookupError ? <Text accessibilityRole="alert" style={font.muted}>{t('handoffs.lookup_unavailable')}</Text> : null}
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
  action: { minHeight: tap, alignSelf: 'flex-start', justifyContent: 'center' },
  link: { ...font.body, color: colors.link, fontWeight: medium },
});

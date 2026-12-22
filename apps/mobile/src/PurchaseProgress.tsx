import React, { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { loadOrderReceipt, loadPurchaseProgress, type OrderReceipt, type PurchaseQuantity } from './db/localapi';
import type { FamilyRef } from './db/types';
import { openFamilyItem } from './familyOpen';
import { colors, font, space, tap, medium } from './theme';

type ReceiptTarget = { gameId: number; shipment: string }
  | { orderKey: string; showGameNames?: boolean; receipt?: OrderReceipt; onReceipt: () => void };

export function PurchaseProgress(props: ReceiptTarget & { destination?: FamilyRef }) {
  const { t, i18n } = useTranslation();
  const { destination } = props;
  const showTitles = 'orderKey' in props && props.showGameNames;
  const saved = 'orderKey' in props ? props.receipt : undefined;
  const [fetched, setFetched] = useState<{ lines: (PurchaseQuantity & { title?: string })[]; checkedAt?: string }>();
  const receipt = !saved || (fetched?.checkedAt ?? '') > saved.checkedAt ? fetched : saved;
  const lines = receipt?.lines;
  const [checking, setChecking] = useState(false);
  const [error, setError] = useState(false);
  const [openError, setOpenError] = useState(false);
  const refresh = async () => {
    setChecking(true);
    setError(false);
    try {
      const result = 'orderKey' in props ? await loadOrderReceipt(props.orderKey)
        : await loadPurchaseProgress(props.gameId, props.shipment);
      if (result.ok) {
        setFetched(result);
        if ('orderKey' in props) props.onReceipt();
      }
      else setError(true);
    } catch { setError(true); }
    finally { setChecking(false); }
  };
  const format = new Intl.NumberFormat(i18n.language);
  return (
    <View testID="purchase-progress" style={s.progress}>
      <View style={s.counts}>
        <Pressable accessibilityRole="button" disabled={checking} onPress={() => void refresh()} style={s.action}>
          <Text style={s.link}>{t(checking ? 'handoffs.checkingPurchase' : lines ? 'handoffs.refreshPurchase' : 'handoffs.checkPurchase')}</Text>
        </Pressable>
        {destination ? (
          <Pressable accessibilityRole="link" style={s.action} onPress={async () => {
            setOpenError(!await openFamilyItem(destination.uri, destination.locator));
          }}>
            <Text style={s.link}>{t('handoffs.open_purchase')}</Text>
          </Pressable>
        ) : null}
      </View>
      {receipt?.checkedAt ? (
        <Text style={font.muted}>{t('handoffs.receiptCheckedAt', {
          time: new Intl.DateTimeFormat(i18n.language, { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(receipt.checkedAt)),
        })}</Text>
      ) : null}
      {lines?.length === 0 ? <Text style={font.muted}>{t('handoffs.noPurchaseLines')}</Text> : null}
      {lines?.map((line) => (
        <View key={line.lineId} accessibilityLiveRegion="polite" testID="purchase-receipt-line">
          {showTitles && line.title ? <Text style={font.muted}>{line.title}</Text> : null}
          <View style={s.counts}>
            <Text style={font.body}>{t('handoffs.ordered', { quantity: format.format(line.quantity) })}</Text>
            <Text style={font.body}>{t('handoffs.receivedUnits', { quantity: format.format(line.received) })}</Text>
            <Text style={font.body}>{t('handoffs.pendingUnits', { quantity: format.format(line.pending) })}</Text>
          </View>
        </View>
      ))}
      {error ? <Text accessibilityRole="alert" style={font.muted}>{t('handoffs.purchaseError')}</Text> : null}
      {openError ? <Text accessibilityRole="alert" style={font.muted}>{t('handoffs.openError')}</Text> : null}
    </View>
  );
}

const s = StyleSheet.create({
  progress: { paddingBottom: space(2), gap: space(1) },
  counts: { flexDirection: 'row', flexWrap: 'wrap', gap: space(2) },
  action: { minHeight: tap, justifyContent: 'center', alignSelf: 'flex-start' },
  link: { ...font.body, color: colors.link, fontWeight: medium },
});

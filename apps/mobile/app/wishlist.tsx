import React, { useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { Ionicons } from '@expo/vector-icons';
import { familyWeb } from '../src/FamilyRelated';
import { loadTrackedPurchases, loadWishlist, refreshOrderReceipts, type TrackedPurchaseOrder } from '../src/db/localapi';
import { PurchaseProgress } from '../src/PurchaseProgress';
import { colors, font, radius, space } from '../src/theme';
import { useQuery } from '../src/useData';

export default function WishlistScreen() {
  const router = useRouter();
  const { t } = useTranslation();
  const { view } = useLocalSearchParams<{ view?: string }>();
  const showPurchases = familyWeb && view === 'purchases';
  return (
    <SafeAreaView style={s.screen} edges={['top']}>
      <View style={s.header}>
        <Pressable accessibilityRole="button" accessibilityLabel={t('journal.back')} style={s.action}
          onPress={() => router.canGoBack() ? router.back() : router.replace('/')}>
          <Ionicons name="chevron-back" size={24} color={colors.text} />
        </Pressable>
        <Text accessibilityRole="header" style={font.h1}>{t(showPurchases ? 'wish.trackedPurchases' : 'wish.title')}</Text>
      </View>
      <ScrollView contentContainerStyle={s.body} testID="wishlist">
        {familyWeb ? (
          <>
            <Pressable accessibilityRole="link" style={s.action}
              onPress={() => router.setParams({ view: showPurchases ? '' : 'purchases' })}>
              <Text style={s.link}>{t(showPurchases ? 'wish.title' : 'wish.trackedPurchases')}</Text>
            </Pressable>
            {showPurchases ? <TrackedPurchases /> : <Wishes />}
          </>
        ) : <Text style={font.muted}>{t('wish.webOnly')}</Text>}
      </ScrollView>
    </SafeAreaView>
  );
}

function Wishes() {
  const router = useRouter();
  const { t, i18n } = useTranslation();
  const [attempt, setAttempt] = useState(0);
  const { data, loading, error } = useQuery(loadWishlist, [attempt]);
  return (
    <>
      {loading ? <ActivityIndicator accessibilityLabel={t('wish.loading')} color={colors.accent} /> : null}
      {error ? (
        <View style={s.error}>
          <Text accessibilityRole="alert" style={font.body}>{t('wish.loadError')}</Text>
          <Pressable accessibilityRole="button" style={s.action} onPress={() => setAttempt((n) => n + 1)}>
            <Text style={s.link}>{t('common.retry')}</Text>
          </Pressable>
        </View>
      ) : null}
      {data?.items.length === 0 ? <Text style={font.muted}>{t('wish.empty')}</Text> : null}
      {data?.items.map(({ gameId, title, tvdbId, wish }) => (
        <Pressable key={gameId} accessibilityRole="link" onPress={() =>
          router.push({ pathname: '/show/[id]', params: { id: String(tvdbId), section: 'wishlist' } })} style={s.item}>
          <View style={s.content}>
            <Text style={font.h2}>{title}</Text>
            {wish.targetPrice !== null ? (
              <Text style={font.muted}>{t('wish.priceLine', {
                amount: new Intl.NumberFormat(i18n.language).format(wish.targetPrice) + ' ' + wish.currency,
              })}</Text>
            ) : null}
            {wish.url ? <Text style={font.muted} numberOfLines={1}>{wish.url}</Text> : null}
          </View>
          <Ionicons name="chevron-forward" size={18} color={colors.accent} />
        </Pressable>
      ))}
    </>
  );
}

const receiptFilters = ['all', 'pending', 'received', 'unchecked'] as const;
type ReceiptFilter = typeof receiptFilters[number];

function receiptStatus(order: TrackedPurchaseOrder): Exclude<ReceiptFilter, 'all'> {
  const received = order.receipt?.lines ?? [];
  const matched = order.lines.map((line) => received.find((receipt) =>
    receipt.gameId === line.gameId && (line.quantity === undefined || receipt.quantity === line.quantity)));
  if (matched.some((line) => line && line.pending > 0)) return 'pending';
  return matched.every((line) => line?.pending === 0) ? 'received' : 'unchecked';
}

function TrackedPurchases() {
  const router = useRouter();
  const { t, i18n } = useTranslation();
  const [attempt, setAttempt] = useState(0);
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<ReceiptFilter>('all');
  const [refreshing, setRefreshing] = useState(false);
  const [refreshError, setRefreshError] = useState(false);
  const [refreshSummary, setRefreshSummary] = useState<{ updated: number; failed: number }>();
  const [failedOrders, setFailedOrders] = useState<string[]>([]);
  const { data, loading, error } = useQuery(loadTrackedPurchases, [attempt]);
  const format = new Intl.NumberFormat(i18n.language);
  const normalize = (value: string) => value.normalize('NFD').replace(/\p{M}/gu, '').toLocaleLowerCase();
  const term = normalize(query.trim());
  const orders = data?.orders ?? [];
  const visible = orders.filter((order) => (filter === 'all' || receiptStatus(order) === filter) &&
    (!term || normalize(order.orderRef ?? order.result.locator ?? order.result.uri).includes(term)
      || order.lines.some((line) => normalize(line.title).includes(term))));
  const refreshVisible = async () => {
    setRefreshing(true);
    setRefreshError(false);
    setRefreshSummary(undefined);
    try {
      const { receipts } = await refreshOrderReceipts(visible.map((order) => order.key));
      const failed = receipts.filter((entry) => !entry.ok).map((entry) => entry.key);
      setFailedOrders(failed);
      setRefreshSummary({ failed: failed.length, updated: receipts.length - failed.length });
      setAttempt((n) => n + 1);
    } catch { setRefreshError(true); }
    finally { setRefreshing(false); }
  };
  return (
    <View testID="tracked-purchases" style={s.purchases}>
      {loading ? <ActivityIndicator accessibilityLabel={t('wish.loadingPurchases')} color={colors.accent} /> : null}
      {error ? (
        <View style={s.error}>
          <Text accessibilityRole="alert" style={font.body}>{t('wish.purchasesError')}</Text>
          <Pressable accessibilityRole="button" style={s.action} onPress={() => setAttempt((n) => n + 1)}>
            <Text style={s.link}>{t('common.retry')}</Text>
          </Pressable>
        </View>
      ) : null}
      {orders.length ? (
        <View style={s.purchases}>
          <View style={s.searchRow}>
            <TextInput value={query} onChangeText={setQuery} accessibilityLabel={t('wish.searchPurchases')}
              placeholder={t('wish.searchPurchases')} placeholderTextColor={colors.textMuted} style={s.search} />
            {query ? (
              <Pressable accessibilityRole="button" accessibilityLabel={t('wish.clearPurchaseSearch')} style={s.clearSearch}
                onPress={() => setQuery('')}>
                <Ionicons name="close" size={21} color={colors.accent} />
              </Pressable>
            ) : null}
          </View>
          <View style={s.filters}>
            {receiptFilters.map((option) => (
              <Pressable key={option} accessibilityRole="button" aria-pressed={filter === option} onPress={() => setFilter(option)}
                style={[s.filter, filter === option && s.activeFilter]}>
                <Text style={filter === option ? s.activeFilterText : font.body}>{t('wish.receiptFilter_' + option)}</Text>
              </Pressable>
            ))}
          </View>
        </View>
      ) : null}
      {data?.orders.length === 0 ? <Text style={font.muted}>{t('wish.noPurchases')}</Text> : null}
      {orders.length > 0 && visible.length === 0 ? (
        <Text accessibilityLiveRegion="polite" style={font.muted}>
          {t(filter === 'all' ? 'wish.noMatchingPurchases' : 'wish.noPurchasesWithStatus')}
        </Text>
      ) : null}
      {visible.length ? (
        <Pressable accessibilityRole="button" disabled={refreshing} style={s.action} onPress={() => void refreshVisible()}>
          <Text style={s.link}>{t(refreshing ? 'wish.refreshingReceipts' : 'wish.refreshReceipts')}</Text>
        </Pressable>
      ) : null}
      {refreshSummary ? <Text style={font.muted} accessibilityLiveRegion="polite">{t('wish.receiptRefreshSummary', refreshSummary)}</Text> : null}
      {refreshError ? <Text style={font.muted} accessibilityRole="alert">{t('wish.receiptRefreshError')}</Text> : null}
      {visible.map((order) => (
        <View key={order.key} testID="tracked-purchase" style={[s.item, s.purchase]}>
          <Text style={font.muted}>{t('wish.receiptStatus_' + receiptStatus(order))}</Text>
          {order.lines.length > 1 ? (
            <Text accessibilityRole="header" style={font.h2}>
              {order.orderRef ?? order.result.locator ?? order.result.uri}{order.currency ? ' · ' + order.currency : ''}
            </Text>
          ) : null}
          {order.lines.map(({ key, gameId, title, tvdbId, orderRef, quantity, result }) => (
            <View key={JSON.stringify([gameId, key])} testID="tracked-purchase-line">
              <Pressable accessibilityRole="link" style={s.purchaseTitle}
                onPress={() => router.push({ pathname: '/show/[id]', params: {
                  id: String(tvdbId), section: 'purchase', purchase: key,
                } })}>
                <View style={s.content}>
                  <Text style={order.lines.length > 1 ? font.body : font.h2}>{title}</Text>
                  {order.lines.length === 1 ? <Text style={font.body}>{orderRef ?? result.locator ?? key}</Text> : null}
                  {quantity !== undefined ? <Text style={font.muted}>{t('handoffs.ordered', { quantity: format.format(quantity) })}</Text> : null}
                </View>
                <Ionicons name="chevron-forward" size={18} color={colors.accent} />
              </Pressable>
            </View>
          ))}
          {failedOrders.includes(order.key) ? <Text accessibilityRole="alert" style={font.muted}>{t('handoffs.purchaseError')}</Text> : null}
          <PurchaseProgress orderKey={order.key} showGameNames={order.lines.length > 1} destination={order.result}
            receipt={order.receipt} onReceipt={() => {
              setFailedOrders((keys) => keys.filter((key) => key !== order.key));
              setAttempt((n) => n + 1);
            }} />
        </View>
      ))}
    </View>
  );
}
const s = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  header: { flexDirection: 'row', alignItems: 'center', gap: space(3), paddingHorizontal: space(4), borderBottomWidth: 1, borderColor: colors.border },
  action: { minHeight: 46, justifyContent: 'center', alignSelf: 'flex-start' },
  link: { ...font.body, color: colors.accent, fontWeight: '700' },
  error: { gap: space(2) },
  body: { padding: space(4), paddingBottom: space(10), gap: space(3) },
  purchases: { gap: space(3) },
  searchRow: { flexDirection: 'row', alignItems: 'center', gap: space(2) },
  search: { ...font.body, flex: 1, minWidth: 0, minHeight: 44, paddingHorizontal: space(3),
    borderWidth: 1, borderColor: colors.border, borderRadius: radius.md, backgroundColor: colors.surface },
  clearSearch: { width: 44, minHeight: 44, justifyContent: 'center', alignItems: 'center' },
  filters: { flexDirection: 'row', flexWrap: 'wrap', gap: space(2) },
  filter: { minHeight: 44, justifyContent: 'center', borderRadius: radius.md, paddingHorizontal: space(2),
    borderWidth: 1, borderColor: colors.border },
  activeFilter: { backgroundColor: colors.accent, borderColor: colors.accent },
  activeFilterText: { ...font.body, color: colors.accentInk, fontWeight: '700' },
  item: { flexDirection: 'row', alignItems: 'center', gap: space(3), padding: space(3), borderRadius: radius.md, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface },
  purchase: { flexDirection: 'column', alignItems: 'stretch', gap: space(1) },
  purchaseTitle: { flexDirection: 'row', alignItems: 'center', gap: space(3), minHeight: 44 },
  content: { flex: 1, minWidth: 0, gap: space(1) },
});

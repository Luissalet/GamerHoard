import React, { useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { Ionicons } from '@expo/vector-icons';
import { familyWeb } from '../src/FamilyRelated';
import { loadWishlist } from '../src/db/localapi';
import { colors, font, radius, space } from '../src/theme';
import { useQuery } from '../src/useData';

export default function WishlistScreen() {
  const router = useRouter();
  const { t, i18n } = useTranslation();
  const [attempt, setAttempt] = useState(0);
  const { data, loading, error } = useQuery(async () => familyWeb ? loadWishlist() : { items: [] }, [attempt]);
  return (
    <SafeAreaView style={s.screen} edges={['top']}>
      <View style={s.header}>
        <Pressable accessibilityRole="button" accessibilityLabel={t('journal.back')} style={s.action}
          onPress={() => router.canGoBack() ? router.back() : router.replace('/')}>
          <Ionicons name="chevron-back" size={24} color={colors.text} />
        </Pressable>
        <Text accessibilityRole="header" style={font.h1}>{t('wish.title')}</Text>
      </View>
      <ScrollView contentContainerStyle={s.body} testID="wishlist">
        {!familyWeb ? <Text style={font.muted}>{t('wish.webOnly')}</Text> : null}
        {familyWeb && loading ? <ActivityIndicator accessibilityLabel={t('wish.loading')} color={colors.accent} /> : null}
        {error ? (
          <View style={s.error}>
            <Text accessibilityRole="alert" style={font.body}>{t('wish.loadError')}</Text>
            <Pressable accessibilityRole="button" style={s.action} onPress={() => setAttempt((n) => n + 1)}>
              <Text style={s.link}>{t('common.retry')}</Text>
            </Pressable>
          </View>
        ) : null}
        {familyWeb && data?.items.length === 0 ? <Text style={font.muted}>{t('wish.empty')}</Text> : null}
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
      </ScrollView>
    </SafeAreaView>
  );
}
const s = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  header: { flexDirection: 'row', alignItems: 'center', gap: space(3), paddingHorizontal: space(4), borderBottomWidth: 1, borderColor: colors.border },
  action: { minHeight: 46, justifyContent: 'center', alignSelf: 'flex-start' },
  link: { ...font.body, color: colors.accent, fontWeight: '700' },
  error: { gap: space(2) },
  body: { padding: space(4), paddingBottom: space(10), gap: space(3) },
  item: { flexDirection: 'row', alignItems: 'center', gap: space(3), padding: space(3), borderRadius: radius.md, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface },
  content: { flex: 1, minWidth: 0, gap: space(1) },
});

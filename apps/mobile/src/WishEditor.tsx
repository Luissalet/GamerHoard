import React, { useEffect, useRef, useState } from 'react';
import { Linking, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { useRouter } from 'expo-router';
import { changeGameWish, loadGameWish, loadWishNews, watchGameWish, type GameWish } from './db/localapi';
import { openFamilyItem } from './familyOpen';
import { bold, colors, font, radius, space, tap, medium, web } from './theme';
import { useQuery } from './useData';

export function WishEditor({ gameId }: { gameId: number }) {
  const { t } = useTranslation();
  const router = useRouter();
  const [attempt, setAttempt] = useState(0);
  const { data, loading, error } = useQuery(() => loadGameWish(gameId), [gameId, attempt]);
  const [latest, setLatest] = useState<GameWish | null>();
  const wish = latest === undefined ? data?.wish : latest;
  const [target, setTarget] = useState('');
  const [currency, setCurrency] = useState('');
  const [url, setUrl] = useState('');
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState<'done' | 'saveError' | 'openError'>();
  const pending = useRef(false);

  useEffect(() => { setLatest(undefined); }, [data]);
  useEffect(() => {
    setTarget(wish?.targetPrice == null ? '' : String(wish.targetPrice));
    setCurrency(wish?.currency ?? 'EUR');
    setUrl(wish?.url ?? '');
  }, [wish?.targetPrice, wish?.currency, wish?.url]);

  const save = async (input: Omit<GameWish, 'watchId'> | null) => {
    if (pending.current) return;
    pending.current = true;
    setBusy(true);
    setStatus(undefined);
    try {
      const result = await changeGameWish(gameId, input);
      setLatest(result.wish);
      setStatus('done');
    } catch { setStatus('saveError'); }
    finally {
      pending.current = false;
      setBusy(false);
    }
  };

  const amount = target.trim() ? Number(target.trim().replace(',', '.')) : null;
  const valid = amount === null || (Number.isFinite(amount) && amount >= 0);
  return (
    <View style={s.card} testID="wish-editor">
      <Text accessibilityRole="header" style={font.h2}>{t('wish.title')}</Text>
      {loading ? <Text style={font.muted}>{t('wish.loading')}</Text> : null}
      {error && !data ? (
        <View style={s.row}>
          <Text accessibilityRole="alert" style={s.error}>{t('wish.loadError')}</Text>
          <Pressable accessibilityRole="button" onPress={() => setAttempt((n) => n + 1)} style={s.action}>
            <Text style={s.link}>{t('common.retry')}</Text>
          </Pressable>
        </View>
      ) : null}
      {!loading && !error && !wish ? (
        <Pressable accessibilityRole="button" onPress={() => save({ targetPrice: null, currency: 'EUR', url: '' })} disabled={busy} style={s.action}>
          <Text style={s.link}>{t('wish.add')}</Text>
        </Pressable>
      ) : null}
      {wish ? (
        <>
          <View style={s.row}>
            <TextInput value={target} onChangeText={setTarget} style={[s.input, s.target]} accessibilityLabel={t('wish.target')}
              placeholder={t('wish.target')} placeholderTextColor={colors.textMuted} inputMode="decimal" />
            <TextInput value={currency} onChangeText={setCurrency} style={[s.input, s.currency]} accessibilityLabel={t('wish.currency')}
              placeholder={t('wish.currency')} placeholderTextColor={colors.textMuted} autoCapitalize="characters" />
          </View>
          <TextInput value={url} onChangeText={setUrl} style={s.input} accessibilityLabel={t('wish.store')}
            placeholder={t('wish.store')} placeholderTextColor={colors.textMuted} autoCapitalize="none" inputMode="url" />
          <View style={s.row}>
            <Pressable accessibilityRole="button" disabled={busy || !valid} onPress={() => save({ targetPrice: amount, currency, url })} style={web ? s.save : s.action}>
              <Text style={web ? s.saveText : s.link}>{t('wish.save')}</Text>
            </Pressable>
            {wish.url ? (
              <Pressable accessibilityRole="link" onPress={() => void Linking.openURL(wish.url).catch(() => setStatus('openError'))} style={s.action}>
                <Text style={s.link}>{t('wish.open')}</Text>
              </Pressable>
            ) : null}
            <Pressable accessibilityRole="link" style={s.action}
              onPress={() => router.setParams({ section: 'purchase', reservation: '', delivery: '', purchase: '' })}>
              <Text style={s.link}>{t('handoffs.fromWish')}</Text>
            </Pressable>
            <Pressable accessibilityRole="button" onPress={() => save(null)} disabled={busy} style={s.action}>
              <Text style={font.muted}>{t('wish.remove')}</Text>
            </Pressable>
          </View>
          {wish.url ? <WishWatch key={gameId + ':' + wish.url} gameId={gameId} wish={wish} onWatch={setLatest} /> : null}
        </>
      ) : null}
      {status ? <Text accessibilityLiveRegion="polite" style={status === 'done' ? font.muted : s.error}>{t('wish.' + status)}</Text> : null}
    </View>
  );
}

function WishWatch({ gameId, wish, onWatch }: { gameId: number; wish: GameWish; onWatch: (wish: GameWish) => void }) {
  const { t } = useTranslation();
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState<'watchError' | 'initialCheckFailed' | 'newsOpenError'>();
  const [attempt, setAttempt] = useState(0);
  const { data, loading, error } = useQuery(() => wish.watchId ? loadWishNews(gameId) : Promise.resolve(null),
    [gameId, wish.watchId, attempt]);

  const start = async () => {
    setBusy(true);
    setStatus(undefined);
    try {
      const result = await watchGameWish(gameId);
      if (result.ok) {
        onWatch(result.wish);
        if (result.initialCheckFailed) setStatus('initialCheckFailed');
      } else setStatus('watchError');
    } catch { setStatus('watchError'); }
    finally { setBusy(false); }
  };

  return (
    <View style={s.watch}>
      {wish.watchId ? (
        <>
          <Text style={font.h2}>{t('wish.news')}</Text>
          <Pressable accessibilityRole="button" onPress={() => setAttempt((n) => n + 1)} style={s.action}>
            <Text style={s.link}>{t('wish.refreshNews')}</Text>
          </Pressable>
          {loading || (!data && !error) ? <Text style={font.muted}>{t('wish.loadingNews')}</Text> : null}
          {error || data?.ok === false ? <Text accessibilityRole="alert" style={s.error}>{t('wish.newsError')}</Text> : null}
          {!error && data?.ok && !data.items.length ? <Text style={font.muted}>{t('wish.noNews')}</Text> : null}
          {!error && data?.ok ? data.items.map((item) => (
            <Pressable key={item.id} accessibilityRole="link" style={s.action} onPress={async () => {
              setStatus(undefined);
              const opened = item.familyUri ? await openFamilyItem(item.familyUri)
                : await Linking.openURL(item.url).then(() => true, () => false);
              if (!opened) setStatus('newsOpenError');
            }}>
              <Text style={s.link}>{item.title}</Text>
            </Pressable>
          )) : null}
        </>
      ) : (
        <Pressable accessibilityRole="button" disabled={busy} onPress={start} style={s.action}>
          <Text style={s.link}>{t(busy ? 'wish.startingWatch' : 'wish.watch')}</Text>
        </Pressable>
      )}
      {status ? <Text accessibilityLiveRegion="polite" style={s.error}>{t('wish.' + status)}</Text> : null}
    </View>
  );
}

const s = StyleSheet.create({
  watch: { borderTopWidth: 1, borderTopColor: colors.border, paddingTop: space(2), gap: space(1) },
  card: { marginHorizontal: space(4), marginTop: space(4), padding: space(3), borderWidth: 1, borderColor: colors.border, borderRadius: radius.md, backgroundColor: colors.surface, gap: space(2) },
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: space(3), alignItems: 'center' },
  input: { ...font.body, minHeight: tap, minWidth: 0, paddingHorizontal: space(3), borderWidth: 1, borderColor: colors.border, borderRadius: radius.sm, backgroundColor: colors.surfaceAlt },
  target: { flex: 1 },
  currency: { width: 90 },
  action: { minHeight: tap, justifyContent: 'center', alignSelf: 'flex-start' },
  save: { minHeight: tap, justifyContent: 'center', alignSelf: 'flex-start', paddingHorizontal: space(3), borderRadius: radius.md, backgroundColor: colors.accent },
  saveText: { ...font.body, color: colors.accentInk, fontWeight: bold },
  link: { ...font.body, color: colors.link, fontWeight: medium },
  error: { ...font.body, color: colors.danger },
});

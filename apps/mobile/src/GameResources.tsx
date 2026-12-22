import React, { useEffect, useRef, useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { colors, font, radius, space, tap, medium } from './theme';
import { attachGameResource, detachGameResource, loadGameResources, searchFamilyResources, type FamilyResource } from './db/localapi';
import { openFamilyItem } from './familyOpen';
import { useQuery } from './useData';

export function GameResources({ gameId }: { gameId: number }) {
  const { t } = useTranslation();
  const [attempt, setAttempt] = useState(0);
  const { data, loading, error: loadError } = useQuery(async () => {
    const response = await loadGameResources(gameId);
    if (!response.ok) throw new Error('References unavailable');
    return response.references;
  }, [gameId, attempt]);
  const [saved, setSaved] = useState<FamilyResource[]>();
  const references = saved ?? data ?? [];
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<FamilyResource[]>();
  const [busy, setBusy] = useState<string>();
  const [error, setError] = useState<'searchError' | 'openError' | 'saveError'>();
  const pending = useRef(false);
  useEffect(() => { setSaved(undefined); }, [data]);

  const perform = async (operation: () => Promise<boolean>, failure: NonNullable<typeof error>) => {
    if (pending.current) return;
    pending.current = true;
    setBusy(failure);
    setError(undefined);
    try { if (!await operation()) setError(failure); }
    catch { setError(failure); }
    finally {
      pending.current = false;
      setBusy(undefined);
    }
  };

  const search = () => {
    if (!query.trim()) return;
    return perform(async () => {
      setResults(undefined);
      const response = await searchFamilyResources(query.trim());
      if (response.ok) setResults(response.results);
      return response.ok;
    }, 'searchError');
  };

  const link = (entry: FamilyResource) => perform(async () => {
    const response = await attachGameResource(gameId, entry);
    if (response.ok) setSaved([...references.filter((ref) => ref.uri !== entry.uri), response.reference]);
    return response.ok;
  }, 'saveError');

  const unlink = (entry: FamilyResource) => perform(async () => {
    const response = await detachGameResource(gameId, entry.uri);
    if (response.ok) setSaved(references.filter((ref) => ref.uri !== entry.uri));
    return response.ok;
  }, 'saveError');

  const open = (entry: FamilyResource) => perform(() => openFamilyItem(entry.uri, entry.locator ?? undefined), 'openError');

  return (
    <View style={s.card} testID="game-resources">
      <Text accessibilityRole="header" style={font.h2}>{t('resources.title')}</Text>
      {loading ? <Text style={font.muted}>{t('resources.loading')}</Text> : null}
      {loadError ? (
        <View style={s.controls}>
          <Text accessibilityRole="alert" style={s.error}>{t('resources.loadError')}</Text>
          <Pressable accessibilityRole="button" onPress={() => setAttempt((n) => n + 1)} style={s.action}>
            <Text style={s.link}>{t('common.retry')}</Text>
          </Pressable>
        </View>
      ) : !loading && references.length === 0 ? <Text style={font.muted}>{t('resources.empty')}</Text> : null}
      {references.map((entry) => (
        <View key={entry.uri} style={s.row}>
          <View style={s.summary}>
            <Pressable accessibilityRole="link" disabled={!!busy} onPress={() => open(entry)} style={s.action}>
              <Text style={s.link}>{entry.title}</Text>
            </Pressable>
            <Text style={font.muted}>{entry.app}</Text>
          </View>
          <Pressable accessibilityRole="button" accessibilityLabel={t('resources.unlinkNamed', { title: entry.title })}
            disabled={!!busy} onPress={() => unlink(entry)} style={s.action}>
            <Text style={font.muted}>{t('resources.unlink')}</Text>
          </Pressable>
        </View>
      ))}
      <View style={s.controls}>
        <TextInput value={query} onChangeText={setQuery} onSubmitEditing={search} accessibilityLabel={t('resources.query')}
          placeholder={t('resources.query')} placeholderTextColor={colors.textMuted} style={s.input} returnKeyType="search" autoCorrect={false} />
        <Pressable accessibilityRole="button" disabled={!!busy || !query.trim()} onPress={search} style={s.action}>
          <Text style={s.link}>{t('resources.search')}</Text>
        </Pressable>
      </View>
      {busy === 'searchError' ? <Text accessibilityLiveRegion="polite" style={font.muted}>{t('resources.working')}</Text> : null}
      {results?.length === 0 ? <Text accessibilityLiveRegion="polite" style={font.muted}>{t('resources.noMatches')}</Text> : null}
      {results?.map((entry) => (
        <View key={entry.uri} style={s.row}>
          <View style={s.summary}>
            <Text style={font.body}>{entry.title}</Text>
            <Text style={font.muted}>{entry.app}</Text>
            {entry.snippet ? <Text style={font.muted} numberOfLines={2}>{entry.snippet}</Text> : null}
            <View style={s.controls}>
              <Pressable accessibilityRole="button" accessibilityLabel={t('resources.openNamed', { title: entry.title })}
                disabled={!!busy} onPress={() => open(entry)} style={s.action}><Text style={s.link}>{t('resources.open')}</Text></Pressable>
              {references.some((ref) => ref.uri === entry.uri) ? <Text style={font.muted}>{t('resources.linked')}</Text> : (
                <Pressable accessibilityRole="button" accessibilityLabel={t('resources.linkNamed', { title: entry.title })}
                  disabled={!!busy} onPress={() => link(entry)} style={s.action}><Text style={s.link}>{t('resources.link')}</Text></Pressable>
              )}
            </View>
          </View>
        </View>
      ))}
      {error ? <Text accessibilityRole="alert" style={s.error}>{t('resources.' + error)}</Text> : null}
    </View>
  );
}

const s = StyleSheet.create({
  card: { marginHorizontal: space(4), marginTop: space(4), padding: space(3), borderWidth: 1, borderColor: colors.border, borderRadius: radius.md, backgroundColor: colors.surface, gap: space(2) },
  controls: { flexDirection: 'row', flexWrap: 'wrap', gap: space(3), alignItems: 'center' },
  input: { ...font.body, flex: 1, minWidth: 140, minHeight: tap, paddingHorizontal: space(3), backgroundColor: colors.surfaceAlt, borderRadius: radius.sm },
  action: { minHeight: tap, justifyContent: 'center', alignSelf: 'flex-start' },
  row: { flexDirection: 'row', alignItems: 'center', gap: space(3), borderTopWidth: 1, borderColor: colors.border, paddingVertical: space(2) },
  summary: { flex: 1, minWidth: 0 },
  link: { ...font.body, color: colors.link, fontWeight: medium },
  error: { ...font.body, color: colors.danger },
});

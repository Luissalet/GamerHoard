import React, { useEffect, useRef, useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { colors, font, radius, space, tap, medium } from './theme';
import { attachSavedGuide, gameGuides, saveGuide, searchSavedGuides, type GameGuide, type SavedGuide } from './db/localapi';
import { openFamilyItem } from './familyOpen';

const copy = {
  en: {
    title: 'Game guides', input: 'Guide URL', add: 'Save guide in Links', adding: 'Saving guide…',
    loading: 'Loading guides…', empty: 'No guides linked to this game.', retry: 'Retry',
    listError: 'Could not load the guides.', saveError: 'Links could not save the guide. Try again.',
    linkError: 'The guide was saved in Links, but could not be linked to this game. Save it again to retry.',
    openError: 'Could not open the guide. Try again.',
    findSaved: 'Use a saved link', closeSearch: 'Close saved link search', query: 'Find saved links', search: 'Search',
    searching: 'Looking in saved links…', noneFound: 'No saved links match your search.',
    searchError: 'Could not search saved links. Try again.', attachError: 'Could not link the guide. Try again.',
    attach: 'Link {{title}}', linked: 'Linked',
  },
  es: {
    title: 'Guías del juego', input: 'URL de la guía', add: 'Guardar guía en Links', adding: 'Guardando guía…',
    loading: 'Cargando guías…', empty: 'Este juego aún no tiene guías vinculadas.', retry: 'Reintentar',
    listError: 'No se han podido cargar las guías.', saveError: 'Links no ha podido guardar la guía. Inténtalo de nuevo.',
    linkError: 'La guía se ha guardado en Links, pero no se ha podido vincular al juego. Vuelve a guardarla para reintentar.',
    openError: 'No se ha podido abrir la guía. Inténtalo de nuevo.',
    findSaved: 'Usar un enlace guardado', closeSearch: 'Cerrar búsqueda de enlaces guardados', query: 'Buscar en enlaces guardados', search: 'Buscar',
    searching: 'Buscando en los enlaces guardados…', noneFound: 'Ningún enlace guardado coincide con la búsqueda.',
    searchError: 'No se ha podido buscar en los enlaces guardados. Inténtalo de nuevo.', attachError: 'No se ha podido vincular la guía. Inténtalo de nuevo.',
    attach: 'Vincular {{title}}', linked: 'Vinculada',
  },
};

export function GameGuides({ gameId }: { gameId: number }) {
  const { t, i18n } = useTranslation();
  const labels = copy[i18n.language.startsWith('es') ? 'es' : 'en'];
  const [guides, setGuides] = useState<GameGuide[]>();
  const [loadError, setLoadError] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [url, setUrl] = useState('');
  const [saving, setSaving] = useState(false);
  const [opening, setOpening] = useState<string>();
  const [error, setError] = useState<'saveError' | 'linkError' | 'openError' | 'attachError'>();
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchTerm, setSearchTerm] = useState('');
  const [searchResults, setSearchResults] = useState<SavedGuide[]>();
  const [searching, setSearching] = useState(false);
  const [searchError, setSearchError] = useState(false);
  const pending = useRef(false);

  useEffect(() => {
    let active = true;
    setLoadError(false);
    gameGuides(gameId).then((result) => {
      if (!active) return;
      if (result.ok) setGuides(result.guides);
      else setLoadError(true);
    }).catch(() => { if (active) setLoadError(true); });
    return () => { active = false; };
  }, [gameId, attempt]);

  const remember = (guide: GameGuide) => {
    setGuides((current) => [...(current ?? []).filter((item) => item.uri !== guide.uri), guide]);
    setAttempt((n) => n + 1);
  };

  const findSaved = async (term: string) => {
    if (searching) return;
    setSearching(true);
    setSearchError(false);
    setSearchResults(undefined);
    try {
      const result = await searchSavedGuides(term.trim());
      if (result.ok) setSearchResults(result.results);
      else setSearchError(true);
    } catch { setSearchError(true); }
    finally { setSearching(false); }
  };

  const attach = async (link: SavedGuide) => {
    if (pending.current) return;
    pending.current = true;
    setSaving(true);
    setError(undefined);
    try {
      const result = await attachSavedGuide(gameId, link);
      if (result.ok) remember(result.guide);
      else setError('attachError');
    } catch { setError('attachError'); }
    finally {
      pending.current = false;
      setSaving(false);
    }
  };

  const add = async () => {
    if (!url.trim() || pending.current) return;
    pending.current = true;
    setSaving(true);
    setError(undefined);
    try {
      const result = await saveGuide(gameId, url.trim());
      if (result.ok) {
        remember(result.guide);
        setUrl('');
      } else setError(result.stage === 'link' ? 'linkError' : 'saveError');
    } catch { setError('saveError'); }
    finally {
      pending.current = false;
      setSaving(false);
    }
  };

  const open = async (uri: string) => {
    setOpening(uri);
    setError(undefined);
    if (!await openFamilyItem(uri)) setError('openError');
    setOpening(undefined);
  };

  return (
    <View style={s.card} testID="game-guides">
      <Text accessibilityRole="header" style={font.h2}>{labels.title}</Text>
      {loadError ? (
        <View style={s.row}>
          <Text accessibilityRole="alert" style={s.error}>{labels.listError}</Text>
          <Pressable accessibilityRole="button" onPress={() => setAttempt((n) => n + 1)} style={s.action}>
            <Text style={s.link}>{labels.retry}</Text>
          </Pressable>
        </View>
      ) : !guides ? <Text accessibilityLiveRegion="polite" style={font.muted}>{labels.loading}</Text> : null}
      {!loadError && guides?.length === 0 ? <Text style={font.muted}>{labels.empty}</Text> : null}
      {guides?.map((guide) => (
        <Pressable key={guide.uri} accessibilityRole="link" accessibilityState={{ busy: opening === guide.uri }}
          disabled={!!opening} onPress={() => open(guide.uri)} style={s.action}>
          <Text style={s.link}>{guide.title}</Text>
        </Pressable>
      ))}
      <TextInput value={url} onChangeText={setUrl} accessibilityLabel={labels.input} placeholder={labels.input} style={s.input}
        autoCapitalize="none" autoCorrect={false} keyboardType="url" placeholderTextColor={colors.textMuted} />
      <Pressable accessibilityRole="button" disabled={!url.trim() || saving} onPress={add} style={[s.action, !url.trim() && s.disabled]}>
        <Text style={s.link}>{saving ? labels.adding : labels.add}</Text>
      </Pressable>
      <Pressable accessibilityRole="button" accessibilityState={{ expanded: searchOpen }} style={s.action} onPress={() => {
        setSearchOpen(!searchOpen);
        if (!searchOpen && !searchResults) void findSaved(searchTerm);
      }}>
        <Text style={s.link}>{searchOpen ? labels.closeSearch : labels.findSaved}</Text>
      </Pressable>
      {searchOpen ? (
        <View style={s.results}>
          <View style={s.row}>
            <TextInput value={searchTerm} onChangeText={setSearchTerm} accessibilityLabel={labels.query} placeholder={labels.query}
              style={[s.input, s.searchInput]} placeholderTextColor={colors.textMuted} returnKeyType="search"
              onSubmitEditing={() => findSaved(searchTerm)} />
            <Pressable accessibilityRole="button" disabled={searching} onPress={() => findSaved(searchTerm)} style={s.action}>
              <Text style={s.link}>{labels.search}</Text>
            </Pressable>
          </View>
          {searching ? <Text accessibilityLiveRegion="polite" style={font.muted}>{labels.searching}</Text> : null}
          {searchError ? <Text accessibilityRole="alert" style={s.error}>{labels.searchError}</Text> : null}
          {searchResults?.length === 0 ? <Text style={font.muted}>{labels.noneFound}</Text> : null}
          {searchResults?.map((link) => {
            const linked = guides?.some(({ uri }) => uri === 'hoard://links/link/' + encodeURIComponent(link.id));
            return (
              <View key={link.id} style={[s.row, s.result]}>
                <View style={s.resultTitle}>
                  <Text style={font.body} numberOfLines={2}>{link.title}</Text>
                  {link.site ? <Text style={font.muted} numberOfLines={1}>{link.site}</Text> : null}
                </View>
                {linked ? <Text style={font.muted}>{labels.linked}</Text> : (
                  <Pressable accessibilityRole="button" accessibilityLabel={labels.attach.replace('{{title}}', link.title)} disabled={saving}
                    onPress={() => attach(link)} style={s.action}><Text style={s.link}>{t('guides.attach')}</Text></Pressable>
                )}
              </View>
            );
          })}
        </View>
      ) : null}
      {error ? <Text accessibilityRole="alert" style={s.error}>{labels[error]}</Text> : null}
    </View>
  );
}

const s = StyleSheet.create({
  card: { marginHorizontal: space(4), marginTop: space(4), padding: space(3), borderRadius: radius.md, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface, gap: space(2) },
  row: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: space(2) },
  input: { ...font.body, minHeight: tap, paddingHorizontal: space(3), backgroundColor: colors.surfaceAlt, borderColor: colors.border, borderWidth: 1, borderRadius: radius.sm },
  action: { minHeight: tap, justifyContent: 'center', alignSelf: 'flex-start' },
  link: { ...font.body, color: colors.link, fontWeight: medium },
  error: { ...font.body, color: colors.danger },
  disabled: { opacity: 0.6 },
  searchInput: { flex: 1, minWidth: 140 },
  results: { gap: space(2) },
  result: { borderBottomWidth: 1, borderColor: colors.border, paddingVertical: space(1) },
  resultTitle: { flex: 1, minWidth: 0 },
});

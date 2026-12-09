import React, { useEffect, useRef, useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { colors, font, radius, space } from './theme';
import { gameGuides, saveGuide, type GameGuide } from './db/localapi';
import { openFamilyItem } from './familyOpen';

const copy = {
  en: {
    title: 'Game guides', input: 'Guide URL', add: 'Save guide in Links', adding: 'Saving guide…',
    loading: 'Loading guides…', empty: 'No guides linked to this game.', retry: 'Retry',
    listError: 'Could not load the guides.', saveError: 'Links could not save the guide. Try again.',
    linkError: 'The guide was saved in Links, but could not be linked to this game. Save it again to retry.',
    openError: 'Could not open the guide. Try again.',
  },
  es: {
    title: 'Guías del juego', input: 'URL de la guía', add: 'Guardar guía en Links', adding: 'Guardando guía…',
    loading: 'Cargando guías…', empty: 'Este juego aún no tiene guías vinculadas.', retry: 'Reintentar',
    listError: 'No se han podido cargar las guías.', saveError: 'Links no ha podido guardar la guía. Inténtalo de nuevo.',
    linkError: 'La guía se ha guardado en Links, pero no se ha podido vincular al juego. Vuelve a guardarla para reintentar.',
    openError: 'No se ha podido abrir la guía. Inténtalo de nuevo.',
  },
};

export function GameGuides({ gameId }: { gameId: number }) {
  const { i18n } = useTranslation();
  const labels = copy[i18n.language.startsWith('es') ? 'es' : 'en'];
  const [guides, setGuides] = useState<GameGuide[]>();
  const [loadError, setLoadError] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [url, setUrl] = useState('');
  const [saving, setSaving] = useState(false);
  const [opening, setOpening] = useState<string>();
  const [error, setError] = useState<'saveError' | 'linkError' | 'openError'>();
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

  const add = async () => {
    if (!url.trim() || pending.current) return;
    pending.current = true;
    setSaving(true);
    setError(undefined);
    try {
      const result = await saveGuide(gameId, url.trim());
      if (result.ok) {
        setGuides((current) => [...(current ?? []).filter((guide) => guide.uri !== result.guide.uri), result.guide]);
        setUrl('');
        setAttempt((n) => n + 1);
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
      {error ? <Text accessibilityRole="alert" style={s.error}>{labels[error]}</Text> : null}
    </View>
  );
}

const s = StyleSheet.create({
  card: { marginHorizontal: space(4), marginTop: space(4), padding: space(3), borderRadius: radius.md, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface, gap: space(2) },
  row: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: space(2) },
  input: { ...font.body, minHeight: 44, paddingHorizontal: space(3), backgroundColor: colors.surfaceAlt, borderColor: colors.border, borderWidth: 1, borderRadius: radius.sm },
  action: { minHeight: 44, justifyContent: 'center', alignSelf: 'flex-start' },
  link: { ...font.body, color: colors.accent, fontWeight: '700' },
  error: { ...font.body, color: colors.danger },
  disabled: { opacity: 0.6 },
});

import React, { useRef, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { gameMemory, publishMemory, type GameMemoryEntry } from './db/localapi';
import { colors, font, space, tap, medium } from './theme';

const copy = {
  en: {
    title: 'Central memory', fields: 'Shares the title, studio, release date, genres and platforms.',
    read: 'Check memory', publish: 'Publish game', update: 'Update publication',
    reading: 'Checking memory…', publishing: 'Publishing game…', empty: 'This game has not been published.',
    saved: 'Published', stale: 'Last known publication', pending: 'Publication pending. Publish again to retry.',
    readError: 'The central memory could not answer. Try checking again.',
    writeError: 'Could not publish the game. Try publishing again.',
    copy: 'Copy address', copied: 'Address copied.', copyError: 'Could not copy the address.',
  },
  es: {
    title: 'Memoria central', fields: 'Comparte el título, el estudio, la fecha de lanzamiento, los géneros y las plataformas.',
    read: 'Consultar memoria', publish: 'Publicar juego', update: 'Actualizar publicación',
    reading: 'Consultando la memoria…', publishing: 'Publicando juego…', empty: 'Este juego aún no está publicado.',
    saved: 'Publicado', stale: 'Última publicación conocida', pending: 'Publicación pendiente. Vuelve a publicar para reintentar.',
    readError: 'La memoria central no ha podido contestar. Prueba a consultar de nuevo.',
    writeError: 'No se ha podido publicar el juego. Prueba a publicarlo de nuevo.',
    copy: 'Copiar dirección', copied: 'Dirección copiada.', copyError: 'No se ha podido copiar la dirección.',
  },
};

export function GameMemory({ gameId, uri }: { gameId: number; uri?: string | null }) {
  const { i18n } = useTranslation();
  const labels = copy[i18n.language.startsWith('es') ? 'es' : 'en'];
  const [entry, setEntry] = useState<GameMemoryEntry | null>();
  const [cached, setCached] = useState(false);
  const [busy, setBusy] = useState<'read' | 'publish'>();
  const [status, setStatus] = useState<'pending' | 'readError' | 'writeError' | 'copied' | 'copyError'>();
  const pending = useRef(false);

  const update = async (action: 'read' | 'publish') => {
    if (pending.current) return;
    pending.current = true;
    setBusy(action);
    setStatus(undefined);
    try {
      if (action === 'read') {
        const result = await gameMemory(gameId);
        if (!result.ok) { setStatus('readError'); return; }
        setEntry(result.entry);
        setCached(result.cached);
      } else {
        const result = await publishMemory(gameId);
        if (!result.ok) { setStatus(result.queued ? 'pending' : 'writeError'); return; }
        setEntry(result.entry);
        setCached(false);
      }
    } catch { setStatus(action === 'read' ? 'readError' : 'writeError'); }
    finally {
      pending.current = false;
      setBusy(undefined);
    }
  };

  const address = entry?.uri ?? uri;
  const copyAddress = async () => {
    if (!address) return;
    try {
      await navigator.clipboard.writeText(address);
      setStatus('copied');
    } catch { setStatus('copyError'); }
  };

  return (
    <View style={s.section} testID="game-memory">
      <Text accessibilityRole="header" style={font.h2}>{labels.title}</Text>
      <Text style={font.muted}>{labels.fields}</Text>
      {(entry || entry === null) ? (
        <Text accessibilityLiveRegion="polite" style={font.body}>{entry ? (cached ? labels.stale : labels.saved) + ' · ' + entry.title : labels.empty}</Text>
      ) : null}
      <View style={s.controls}>
        <Pressable accessibilityRole="button" disabled={!!busy} onPress={() => update('read')} style={s.action}>
          <Text style={s.link}>{busy === 'read' ? labels.reading : labels.read}</Text>
        </Pressable>
        <Pressable accessibilityRole="button" disabled={!!busy} onPress={() => update('publish')} style={s.action}>
          <Text style={s.link}>{busy === 'publish' ? labels.publishing : entry ? labels.update : labels.publish}</Text>
        </Pressable>
        {address ? (
          <Pressable accessibilityRole="button" onPress={copyAddress} style={s.action}><Text style={s.link}>{labels.copy}</Text></Pressable>
        ) : null}
      </View>
      {status ? <Text accessibilityLiveRegion="polite" style={font.body}>{labels[status]}</Text> : null}
      {status === 'copyError' && address ? <Text selectable style={font.body}>{address}</Text> : null}
    </View>
  );
}

const s = StyleSheet.create({
  section: { marginHorizontal: space(4), marginTop: space(4), padding: space(3), borderTopWidth: 1, borderColor: colors.border, gap: space(2) },
  controls: { flexDirection: 'row', flexWrap: 'wrap', gap: space(3) },
  action: { minHeight: tap, justifyContent: 'center' },
  link: { ...font.body, color: colors.link, fontWeight: medium },
});

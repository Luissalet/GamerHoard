import React, { useId, useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { colors, font, radius, space } from './theme';
import { useQuery } from './useData';

/** Adds a game that is already in the library to the list or the wishlist on screen, by its title. Local web client. */
export function AddLibraryGame({ taken, onAdd }: { taken: (id: number) => boolean; onAdd: (id: number) => Promise<unknown> }) {
  const { i18n } = useTranslation();
  const es = i18n.language.startsWith('es');
  const label = es ? 'Añadir un juego de la biblioteca' : 'Add a game from the library';
  const options = useId();
  const [title, setTitle] = useState('');
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const { data: games } = useQuery((d) => d.getShows(), []);
  const rest = useMemo(() => (games ?? []).filter((g) => !taken(g.tvdb_id)).sort((a, b) => a.title.localeCompare(b.title)), [games, taken]);
  const found = rest.find((g) => g.title.toLowerCase() === title.trim().toLowerCase());
  const add = async () => {
    if (!found || busy) return;
    setBusy(true); setFailed(false);
    try { await onAdd(found.tvdb_id); setTitle(''); } catch { setFailed(true); } finally { setBusy(false); }
  };
  return (
    <View style={{ gap: space(1) }}>
      <View style={s.row}>
        {React.createElement('input', { value: title, list: options, placeholder: label, 'aria-label': label, disabled: busy,
          onChange: (event: React.ChangeEvent<HTMLInputElement>) => setTitle(event.target.value),
          onKeyDown: (event: React.KeyboardEvent) => { if (event.key === 'Enter') void add(); },
          style: { flex: '1 1 0', minWidth: 0, minHeight: 44, padding: '0 8px', fontSize: 14, fontFamily: 'system-ui, -apple-system, "Segoe UI", Roboto, Helvetica, Arial, sans-serif', color: colors.text, colorScheme: 'dark', backgroundColor: colors.surfaceAlt, border: 0, borderRadius: radius.sm } })}
        {React.createElement('datalist', { id: options }, rest.map((g) => <option key={g.tvdb_id} value={g.title} />))}
        <Pressable accessibilityRole="button" style={[s.action, !found && { opacity: 0.5 }]} disabled={!found || busy} onPress={() => void add()}>
          <Text style={s.link}>{es ? 'Añadir' : 'Add'}</Text>
        </Pressable>
      </View>
      {failed ? <Text accessibilityRole="alert" style={font.body}>{es ? 'No se ha podido añadir.' : 'It could not be added.'}</Text> : null}
    </View>
  );
}

const s = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: space(3) },
  action: { minHeight: 44, justifyContent: 'center' },
  link: { ...font.body, color: colors.accent, fontWeight: '700' },
});

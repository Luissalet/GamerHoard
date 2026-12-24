import React, { useEffect, useRef, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { localDay } from './dates';
import { colors, font, radius, space } from './theme';

/** What an assistant left proposed for this game or list, to keep or discard one by one. Only the local web client has it: the
 *  element comes from the library server. Nothing while there is nothing waiting. */
export function Proposals({ uri, onApplied }: { uri?: string | null; onApplied: () => void }) {
  const { i18n } = useTranslation();
  const es = i18n.language.startsWith('es');
  const [waiting, setWaiting] = useState('');
  const apply = useRef(onApplied);
  apply.current = onApplied;
  useEffect(() => {
    if (!uri) return;
    let live = true;
    const read = () => fetch('/api/family/proposals').then((r) => r.json()).then(({ proposals = [] }) => {
      if (!live || !proposals.some((p: { uri: string; counts?: { pending: number } }) => p.uri === uri && p.counts?.pending)) return;
      // eslint-disable-next-line no-new-func
      void (new Function('u', 'return import(u)') as (u: string) => Promise<unknown>)(window.location.origin + '/api/family/proposals.js').then(() => {
        const known = (window as any).hoardProposals;
        if (known) known.describe = (value: unknown) => typeof value === 'boolean' ? (value ? (es ? 'Sí' : 'Yes') : 'No')
          : typeof value === 'string' && /^\d{4}-\d{2}-\d{2}T/.test(value) ? localDay(value) : null;
      }).catch(() => {});
      setWaiting(uri); // once shown it stays, so that the last decision can still be undone
    }).catch(() => {});
    void read();
    const timer = setInterval(() => { if (!document.hidden) void read(); }, 20_000);
    const applied = (event: any) => { if (event.detail?.uri === uri) apply.current(); };
    document.addEventListener('hoard-proposal-applied', applied);
    return () => { live = false; clearInterval(timer); document.removeEventListener('hoard-proposal-applied', applied); };
  }, [uri, es]);
  if (!uri || waiting !== uri) return null;
  return (
    <View style={s.card} testID="proposals">
      <Text accessibilityRole="header" style={font.h2}>{es ? 'Propuestas' : 'Proposals'}</Text>
      {React.createElement('hoard-proposal', { uri, lang: es ? 'es' : 'en', style: { '--hoard-sans': 'system-ui, -apple-system, "Segoe UI", Roboto, Helvetica, Arial, sans-serif' } as React.CSSProperties })}
    </View>
  );
}

const s = StyleSheet.create({
  card: { margin: space(4), marginBottom: 0, padding: space(3), gap: space(2), borderRadius: radius.md, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface },
});

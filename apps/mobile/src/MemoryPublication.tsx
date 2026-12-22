import React, { useRef, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { colors, font, space, tap, medium } from './theme';

export function MemoryPublication({ kind, publish, address }: {
  kind: 'activity' | 'journal' | 'collections' | 'orderMemory' | 'reservationMemory';
  address?: string;
  publish?: (language: string, requestId: string) => Promise<{ ok: true; uri: string } | { ok: false; queued?: boolean }>;
}) {
  const { t, i18n } = useTranslation();
  const [publishing, setPublishing] = useState(false);
  const [uri, setUri] = useState<string>();
  const [status, setStatus] = useState<'published' | 'pending' | 'publishError' | 'copied' | 'copyError'>();
  const pending = useRef(false);
  const key = useRef<string>(undefined);
  const submit = async () => {
    if (!publish || pending.current) return;
    pending.current = true;
    setPublishing(true);
    setStatus(undefined);
    key.current ??= kind + '-' + (globalThis.crypto?.randomUUID?.() ?? Date.now().toString(36) + Math.random().toString(36).slice(2));
    try {
      const result = await publish(i18n.language, key.current);
      if (result.ok) {
        setUri(result.uri);
        setStatus('published');
      } else setStatus(result.queued ? 'pending' : 'publishError');
      if (result.ok || !result.queued) key.current = undefined;
    } catch { setStatus('publishError'); }
    finally {
      pending.current = false;
      setPublishing(false);
    }
  };

  const copyAddress = uri ?? address;
  const copy = async () => {
    if (!copyAddress) return;
    try {
      await navigator.clipboard.writeText(copyAddress);
      setStatus('copied');
    } catch { setStatus('copyError'); }
  };

  return (
    <View style={s.publication} testID={kind + '-publication'}>
      <View style={s.controls}>
        {publish ? <Pressable accessibilityRole="button" disabled={publishing} onPress={submit} style={s.action}>
          <Text style={s.link}>{t(kind + (publishing ? '.publishing' : uri ? '.republish' : '.publish'))}</Text>
        </Pressable> : null}
        {copyAddress && <Pressable accessibilityRole="button" onPress={copy} style={s.action}><Text style={s.link}>{t(kind + '.copy')}</Text></Pressable>}
      </View>
      {status ? <Text accessibilityLiveRegion="polite" style={font.muted}>{t(kind + '.' + status)}</Text> : null}
      {status === 'copyError' && copyAddress ? <Text selectable style={font.body}>{copyAddress}</Text> : null}
    </View>
  );
}

const s = StyleSheet.create({
  publication: { borderTopWidth: 1, borderColor: colors.border, gap: space(1) },
  controls: { flexDirection: 'row', flexWrap: 'wrap', gap: space(3) },
  action: { minHeight: tap, alignSelf: 'flex-start', justifyContent: 'center' },
  link: { ...font.body, color: colors.link, fontWeight: medium },
});

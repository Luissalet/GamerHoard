import React, { useEffect, useRef, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { changePlayQueue, loadPlayQueue, type QueueAction } from './db/localapi';
import type { ApiGame } from './db/localapiMap';
import { colors, font, radius, space, tap, medium } from './theme';
import { refreshAllQueries, useQuery } from './useData';

function usePlayQueue() {
  const [attempt, setAttempt] = useState(0);
  const { data, loading, error } = useQuery(loadPlayQueue, [attempt]);
  const [updated, setUpdated] = useState<ApiGame[]>();
  const [saving, setSaving] = useState(false);
  const [failed, setFailed] = useState(false);
  const pending = useRef(false);
  useEffect(() => { setUpdated(undefined); }, [data]);
  const change = async (id: number, action: QueueAction) => {
    if (pending.current) return false;
    pending.current = true;
    setSaving(true);
    setFailed(false);
    try {
      const result = await changePlayQueue(id, action);
      setUpdated(result.queue);
      refreshAllQueries();
      return true;
    } catch { setFailed(true); return false; }
    finally {
      pending.current = false;
      setSaving(false);
    }
  };
  return { queue: updated ?? data?.queue ?? [], loading, error, saving, failed, change, retry: () => setAttempt((n) => n + 1) };
}

export function PlayQueueToggle({ id }: { id: number }) {
  const { t } = useTranslation();
  const { queue, loading, error, saving, failed, change, retry } = usePlayQueue();
  const inQueue = queue.some((game) => game.tvdbId === id);
  return (
    <View>
      <Pressable accessibilityRole="button" disabled={saving || loading} style={s.control}
        onPress={error ? retry : () => change(id, inQueue ? 'remove' : 'add')}>
        <Text style={s.link}>{t(error ? 'queue.retry' : inQueue ? 'queue.remove' : 'queue.add')}</Text>
      </Pressable>
      {failed ? <Text accessibilityRole="alert" style={s.error}>{t('queue.saveError')}</Text> : null}
    </View>
  );
}

export function PlayQueue() {
  const router = useRouter();
  const { t } = useTranslation();
  const { queue, loading, error, saving, failed, change, retry } = usePlayQueue();
  const open = (id: number, section?: string) => router.push({ pathname: '/show/[id]', params: { id: String(id), section } });
  return (
    <View style={s.section} testID="play-queue">
      <Text accessibilityRole="header" style={font.h2}>{t('queue.title')}</Text>
      {loading ? <Text accessibilityLiveRegion="polite" style={font.muted}>{t('queue.loading')}</Text> : null}
      {error ? (
        <View style={s.controls}>
          <Text accessibilityRole="alert" style={s.error}>{t('queue.loadError')}</Text>
          <Pressable accessibilityRole="button" onPress={retry} style={s.control}><Text style={s.link}>{t('common.retry')}</Text></Pressable>
        </View>
      ) : !loading && queue.length === 0 ? <Text style={font.muted}>{t('queue.empty')}</Text> : null}
      {failed ? <Text accessibilityRole="alert" style={s.error}>{t('queue.saveError')}</Text> : null}
      {queue.length > 0 ? (
        <View style={s.entries}>
          {queue.map((game, index) => (
            <View key={game.id} style={s.entry}>
              <Pressable accessibilityRole="link" onPress={() => open(game.tvdbId)} style={s.game}>
                <Text numberOfLines={2} style={font.body}>{game.title}</Text>
              </Pressable>
              <View style={s.controls}>
                {([{ action: 'up', icon: 'chevron-up', disabled: index === 0 },
                    { action: 'down', icon: 'chevron-down', disabled: index === queue.length - 1 },
                    { action: 'remove', icon: 'close', disabled: false }] as const).map(({ action, icon, disabled }) => (
                  <Pressable key={action} accessibilityRole="button" accessibilityLabel={t('queue.' + action + 'Named', { title: game.title })}
                    disabled={saving || disabled} onPress={() => change(game.tvdbId, action)} style={[s.icon, disabled && s.unavailable]}>
                    <Ionicons name={icon} color={colors.text} size={19} />
                  </Pressable>
                ))}
              </View>
            </View>
          ))}
          <Pressable accessibilityRole="button" disabled={saving} style={s.control} onPress={async () => {
            const id = queue[0].tvdbId;
            if (await change(id, 'start')) open(id, 'sessions');
          }}>
            <Text style={s.link}>{t('queue.start')}</Text>
          </Pressable>
        </View>
      ) : null}
    </View>
  );
}

const s = StyleSheet.create({
  section: { marginHorizontal: space(4), marginTop: space(4), padding: space(3), borderWidth: 1, borderColor: colors.border, borderRadius: radius.md, backgroundColor: colors.surface, gap: space(2) },
  entries: { gap: space(1) },
  entry: { flexDirection: 'row', alignItems: 'center', borderBottomWidth: 1, borderColor: colors.border, gap: space(2) },
  game: { flex: 1, minWidth: 0, minHeight: tap, justifyContent: 'center' },
  controls: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap' },
  icon: { width: 44, height: 44, justifyContent: 'center', alignItems: 'center' },
  unavailable: { opacity: 0.35 },
  control: { minHeight: tap, justifyContent: 'center', alignSelf: 'flex-start' },
  link: { ...font.body, color: colors.link, fontWeight: medium },
  error: { ...font.body, color: colors.danger },
});

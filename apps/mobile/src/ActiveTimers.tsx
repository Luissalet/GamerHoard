import React, { useCallback, useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useFocusEffect, useRouter } from 'expo-router';
import { useTranslation } from 'react-i18next';
import type { ShowRow } from './db';
import { elapsedMs, formatElapsed, readTimerEntries, TIMER_STORAGE_PREFIX, type SessionTimer } from './sessionTimer';
import { colors, font, radius, space, tap, linkWeight } from './theme';

type ActiveTimer = { id: number; title: string; timer: SessionTimer };

export function ActiveTimers({ games }: { games: ShowRow[] }) {
  const { t } = useTranslation();
  const router = useRouter();
  const [active, setActive] = useState<ActiveTimer[]>([]);
  const [now, setNow] = useState(Date.now);
  const hasRunningTimer = active.some(({ timer }) => timer.runningSince !== null);

  useFocusEffect(useCallback(() => {
    let focused = true;
    const library = new Map(games.map((game) => [game.tvdb_id, game.title]));
    const refresh = async () => {
      try {
        const keys = (await AsyncStorage.getAllKeys()).filter((key) => key.startsWith(TIMER_STORAGE_PREFIX));
        const entries = keys.length ? readTimerEntries(await AsyncStorage.multiGet(keys)) : [];
        if (!focused) return;
        setActive(entries.filter(({ id }) => library.has(id)).map(({ id, timer }) => ({
          id, timer, title: library.get(id)!,
        })).sort((a, b) => Number(a.timer.runningSince === null) - Number(b.timer.runningSince === null)
          || b.timer.startedAt - a.timer.startedAt));
        setNow(Date.now());
      } catch {
        if (focused) setActive([]);
      }
    };
    void refresh();
    const onStorage = (event: StorageEvent) => {
      if (!event.key || event.key.startsWith(TIMER_STORAGE_PREFIX)) void refresh();
    };
    if (typeof window !== 'undefined') window.addEventListener('storage', onStorage);
    return () => {
      focused = false;
      if (typeof window !== 'undefined') window.removeEventListener('storage', onStorage);
    };
  }, [games]));

  useEffect(() => {
    if (!hasRunningTimer) return;
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [hasRunningTimer]);

  if (!active.length) return null;
  return (
    <View style={s.card} testID="active-timers">
      <Text accessibilityRole="header" style={font.h2}>{t('activeTimers.title')}</Text>
      {active.map(({ id, title, timer }) => (
        <Pressable key={id} accessibilityRole="link" accessibilityLabel={t('activeTimers.open', { title })}
          onPress={() => router.push({ pathname: '/show/[id]', params: {
            id: String(id), section: 'sessions',
            ...(timer.planKey ? { plan: timer.planKey, reservation: timer.planKey } : {}),
          } })} style={s.row}>
          <View style={s.name}>
            <Text style={font.body}>{title}</Text>
            <Text style={font.muted}>{t(timer.runningSince === null ? 'activeTimers.paused' : 'activeTimers.running')}</Text>
          </View>
          <Text style={s.clock}>{formatElapsed(elapsedMs(timer, now))}</Text>
        </Pressable>
      ))}
    </View>
  );
}

const s = StyleSheet.create({
  card: { marginHorizontal: space(4), marginTop: space(4), padding: space(3), borderWidth: 1, borderColor: colors.border, borderRadius: radius.md, backgroundColor: colors.surface, gap: space(2) },
  row: { minHeight: tap, flexDirection: 'row', alignItems: 'center', gap: space(3), borderTopWidth: 1, borderColor: colors.border, paddingVertical: space(2) },
  name: { flex: 1, minWidth: 0 },
  clock: { ...font.h2, color: colors.link, fontWeight: linkWeight, fontVariant: ['tabular-nums'] },
});

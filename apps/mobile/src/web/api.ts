// The shared library as the local web client reads it: whole games, not the rows the native screens use.
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useCallback, useEffect, useState } from 'react';
import { data } from '../db';
import { request } from '../db/localapi';
import type { ApiGame } from '../db/localapiMap';
import { createSessionTimer, pauseTimer, readTimerEntries, timerSession, timerStorageKey, TIMER_CHANGED as CHANGED, TIMER_STORAGE_PREFIX, type SessionTimer } from '../sessionTimer';
import { refreshAllQueries } from '../useData';

export type Game = ApiGame & { sessionCount?: number; wish?: unknown };
export type Session = { gameId: string; tvdbId: number | null; title: string; coverUrl?: string | null; sessionId: string; minutes: number; playedAt: string; notes?: string; planned?: { key: string } };

export async function loadGames(): Promise<Game[]> {
  const out: Game[] = [];
  for (;;) {
    const page = await request<{ total: number; games: Game[] }>('GET', `/api/games?limit=500&offset=${out.length}`);
    out.push(...page.games);
    if (!page.games.length || out.length >= page.total) return out;
  }
}
export const loadSessions = async (limit = 500) => (await request<{ sessions: Session[] }>('GET', `/api/sessions?limit=${limit}`)).sessions;
export const patchGame = (tvdbId: number, patch: Partial<Game>) => request<Game>('PATCH', `/api/games/${tvdbId}`, patch).then((game) => { refreshAllQueries(); return game; });

export type Running = { id: number; timer: SessionTimer };
/** The timers of every game, kept in this browser, with the ways to move them. */
export function useTimers() {
  const [timers, setTimers] = useState<Running[]>([]);
  const read = useCallback(async () => {
    const keys = (await AsyncStorage.getAllKeys()).filter((key) => key.startsWith(TIMER_STORAGE_PREFIX));
    setTimers(keys.length ? readTimerEntries(await AsyncStorage.multiGet(keys)) : []);
  }, []);
  useEffect(() => {
    void read();
    const again = () => void read();
    window.addEventListener('storage', again); window.addEventListener(CHANGED, again); window.addEventListener('focus', again);
    return () => { window.removeEventListener('storage', again); window.removeEventListener(CHANGED, again); window.removeEventListener('focus', again); };
  }, [read]);
  const store = async (id: number, timer: SessionTimer | null) => {
    if (timer) await AsyncStorage.setItem(timerStorageKey(id), JSON.stringify(timer)); else await AsyncStorage.removeItem(timerStorageKey(id));
    window.dispatchEvent(new Event(CHANGED));
  };
  return {
    timers,
    start: async (id: number, planKey?: string) => { if (!timers.some((row) => row.id === id)) await store(id, createSessionTimer(Date.now(), planKey)); },
    toggle: ({ id, timer }: Running) => store(id, timer.runningSince === null ? { ...timer, runningSince: Date.now() } : pauseTimer(timer, Date.now())),
    drop: ({ id }: Running) => store(id, null),
    save: async ({ id, timer }: Running, notes = '') => {
      const stopped = pauseTimer(timer, Date.now());
      await store(id, stopped);
      await data.logSession!(id, timerSession(stopped, notes));
      await store(id, null);
      refreshAllQueries();
      return stopped.sessionId;
    },
  };
}

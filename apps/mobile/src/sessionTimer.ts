export const TIMER_STORAGE_PREFIX = 'gamerhoard:session-timer:';
/** Heard on the window of the web client when a timer moves. */
export const TIMER_CHANGED = 'gamer-timer';
export const timerStorageKey = (gameId: number) => TIMER_STORAGE_PREFIX + gameId;

export type SessionTimer = {
  sessionId: string;
  startedAt: number;
  elapsedMs: number;
  runningSince: number | null;
  planKey?: string;
};

export function createSessionTimer(start: number, planKey?: string): SessionTimer {
  return {
    sessionId: 'timer-' + start.toString(36) + '-' + Math.random().toString(36).slice(2),
    startedAt: start, elapsedMs: 0, runningSince: start, ...(planKey ? { planKey } : {}),
  };
}

export function elapsedMs(timer: SessionTimer, now: number): number {
  return timer.elapsedMs + (timer.runningSince === null ? 0 : Math.max(0, now - timer.runningSince));
}

export function pauseTimer(timer: SessionTimer, now: number): SessionTimer {
  return { ...timer, elapsedMs: elapsedMs(timer, now), runningSince: null };
}

export function timerSession(timer: SessionTimer, notes: string) {
  return {
    sessionId: timer.sessionId,
    minutes: Math.max(1, Math.round(timer.elapsedMs / 60_000)),
    playedAt: new Date(timer.startedAt).toISOString(),
    notes: notes.trim(),
    ...(timer.planKey ? { planKey: timer.planKey } : {}),
  };
}

export function formatElapsed(ms: number): string {
  const seconds = Math.floor(ms / 1000);
  return [Math.floor(seconds / 3600), Math.floor(seconds / 60) % 60, seconds % 60]
    .map((part) => String(part).padStart(2, '0')).join(':');
}

export function readTimerEntries(entries: ReadonlyArray<readonly [string, string | null]>) {
  return entries.flatMap(([key, raw]) => {
    if (!key.startsWith(TIMER_STORAGE_PREFIX) || !raw) return [];
    try {
      const timer = JSON.parse(raw) as SessionTimer;
      const id = Number(key.slice(TIMER_STORAGE_PREFIX.length));
      return Number.isFinite(id) && timer?.sessionId ? [{ id, timer }] : [];
    } catch { return []; }
  });
}

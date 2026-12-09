export type SessionTimer = {
  sessionId: string;
  startedAt: number;
  elapsedMs: number;
  runningSince: number | null;
};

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
  };
}

export function formatElapsed(ms: number): string {
  const seconds = Math.floor(ms / 1000);
  return [Math.floor(seconds / 3600), Math.floor(seconds / 60) % 60, seconds % 60]
    .map((part) => String(part).padStart(2, '0')).join(':');
}

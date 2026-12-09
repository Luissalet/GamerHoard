import test from 'node:test';
import assert from 'node:assert/strict';
import { createSessionTimer, elapsedMs, pauseTimer, timerSession, formatElapsed } from './sessionTimer.ts';

test('a reloaded timer retains its id and excludes paused time when saved', () => {
  const start = Date.UTC(2026, 0, 1, 12);
  const running = { sessionId: 'timer-fiction', startedAt: start, elapsedMs: 0, runningSince: start };
  const paused = JSON.parse(JSON.stringify(pauseTimer(running, start + 70_000)));
  assert.equal(formatElapsed(elapsedMs(paused, start + 180_000)), '00:01:10');
  const resumed = { ...paused, runningSince: start + 180_000 };
  const finished = pauseTimer(resumed, start + 240_000);
  assert.deepEqual(timerSession(finished, '  Invented note  '), {
    sessionId: 'timer-fiction', minutes: 2, playedAt: new Date(start).toISOString(), notes: 'Invented note',
  });
});

test('a saved timer keeps the reservation selected at the start', () => {
  const startedAt = Date.UTC(2035, 0, 1, 12);
  const started = createSessionTimer(startedAt, 'fictional-plan');
  const recovered = JSON.parse(JSON.stringify(pauseTimer(started, startedAt + 5 * 60_000)));
  const played = timerSession(recovered, 'Synthetic note');
  assert.equal(played.planKey, 'fictional-plan');
  assert.equal(played.sessionId, started.sessionId);
  assert.equal(played.minutes, 5);
});

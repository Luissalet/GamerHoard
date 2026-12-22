import test from 'node:test';
import assert from 'node:assert/strict';
import { provider } from './hoard-commons/milestones.js';
import { gameMilestones } from './game-milestones.mjs';

test('a game is told by its hours, and no day of completion is made up', async () => {
  const session = (sessionId, playedAt, minutes, notes) => ({ sessionId, playedAt, minutes, ...(notes ? { notes } : {}) });
  const games = [
    { id: 'marea', title: 'El archivo de la marea', state: 'completed', addedAt: '2025-12-01T10:00:00Z', sessions: [session('a', '2026-01-03T20:00:00Z', 120), session('b', '2026-02-10T20:00:00Z', 90, 'El final, de madrugada')] },
    { id: 'bosque', title: 'Bosque en miniatura', state: 'backlog', addedAt: '2026-12-08T10:00:00Z', sessions: [] },
    { id: 'deseo', title: 'Un deseo', state: 'backlog', wish: { targetPrice: 10 }, addedAt: '2026-12-08T10:00:00Z', sessions: [] },
  ];
  const [, body] = await provider({ app: 'gamerhoard', milestones: (q) => gameMilestones(q, { games }) }).answer({ from: '2026-01-01', to: '2026-12-31' });
  const [thread] = body.threads;
  assert.deepEqual([thread.months, thread.state, thread.ended, thread.total], [{ '2026-01': 2, '2026-02': 1.5 }, 'finished', null, 3.5]);
  assert.deepEqual(body.milestones.map((m) => [m.what, m.title]), [['started', 'El archivo de la marea'], ['played', 'El archivo de la marea'], ['arrived', 'Bosque en miniatura']]);
  assert.match(body.milestones[1].uri, /^hoard:\/\/gamerhoard\/session\//);
  assert.equal(body.milestones[1].quote, 'El final, de madrugada');
});

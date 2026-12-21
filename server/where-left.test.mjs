// «Where you left off»: a session followed live, what is kept when it ends and what is said when somebody comes back.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createApp } from './app.mjs';
import { whereLeft } from './where-left.mjs';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'gamer-left-'));
const { app, library } = createApp({ libraryPath: path.join(dir, 'library.json'), dataDir: dir, serveStatic: false, env: {} });
const server = app.listen(0, '127.0.0.1');
await new Promise((resolve) => server.once('listening', resolve));
const base = 'http://127.0.0.1:' + server.address().port;
const token = fs.readFileSync(path.join(dir, 'mcp-token'), 'utf8').trim();
const get = async (url) => (await fetch(base + url)).json();
const tool = async (name, args) => (await fetch(base + '/api/agent/call', { method: 'POST', headers: { 'content-type': 'application/json', authorization: 'Bearer ' + token }, body: JSON.stringify({ name, arguments: args }) })).json();
test.after(() => { server.close(); fs.rmSync(dir, { recursive: true, force: true }); });

const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');
const { game } = await library.add({ title: 'Minas de Sal', state: 'playing', playtimeMinutes: 600 });
const play = { id: game.id, sessionId: 'play-1', startedAt: '2030-03-02T20:00:00Z', source: 'hoard://baird/play/play-1' };

test('a live session grows under one id and closes with its minutes', async () => {
  assert.equal((await get(`/api/games/${game.id}/where-left`)).known, false);
  await tool('gamer_play_now', { ...play, minutes: 1 });
  const now = await tool('gamer_play_now', { ...play, minutes: 34 });
  assert.deepEqual([now.playtimeMinutes, now.live.sessionId], [634, 'play-1']);
  assert.equal((await get(`/api/games/${game.id}/where-left`)).live.startedAt, '2030-03-02T20:00:00.000Z');
  assert.equal(whereLeft(library, await library.find(game.id), Date.now() + 3_600_000).live, null, 'a session nobody updates is not going on');
  await tool('gamer_play_now', { ...play, minutes: 52, ended: true });
  const closed = await library.find(game.id);
  assert.deepEqual([closed.playtimeMinutes, closed.live, closed.sessions.length], [652, undefined, 1]);
});

test('where it was left comes with its picture and its last minute, and survives an edited session', async () => {
  const picture = path.join(dir, 'hero.png'), clip = path.join(dir, 'last.mp4');
  fs.writeFileSync(picture, PNG);
  fs.writeFileSync(clip, 'mp4');
  await tool('gamer_save_recap', { id: game.id, sessionId: 'play-1', text: { es: 'Estabas en el pozo norte.', en: 'You were in the north shaft.' }, zone: 'Pozo norte', quest: 'La lámpara',
    steps: ['Busca aceite'], things: ['Lámpara vacía'], savedAt: '2030-03-02T20:50:00Z', picture, clip });
  await tool('gamer_log_session', { id: game.id, sessionId: 'play-1', minutes: 55, playedAt: play.startedAt, notes: 'Me falta aceite' });
  const left = await tool('gamer_where_left', { id: game.id });
  assert.deepEqual([left.recap.quest, left.recap.things, left.session.notes, left.session.minutes], ['La lámpara', ['Lámpara vacía'], 'Me falta aceite', 55]);
  assert.deepEqual(Buffer.from(await (await fetch(base + left.recap.picture)).arrayBuffer()), PNG);
  assert.equal(await (await fetch(base + left.recap.clip)).text(), 'mp4');
  assert.deepEqual((await get('/api/where-left')).games.map((g) => g.title), ['Minas de Sal']);
  const session = (await get('/api/family/things?kind=session')).things[0];
  const blocks = (await get('/api/family/things/preview?uri=' + encodeURIComponent(session.uri))).blocks;
  assert.deepEqual(blocks.slice(0, 3).map((b) => b.as), ['image', 'text', 'video']);
  fs.rmSync(clip);
  assert.equal((await get(`/api/games/${game.id}/where-left`)).recap.clip, null);
});

test('a game nobody followed still has its last note and open goals', async () => {
  const { game: other } = await library.add({ title: 'Otro', state: 'paused' });
  await library.logSession(other.id, { sessionId: 's', minutes: 20, playedAt: '2030-01-01T10:00:00Z', notes: 'Al llegar al faro' });
  await library.saveGoal(other.id, { goalId: 'g', title: 'Abrir el faro' });
  const left = await tool('gamer_where_left', { id: other.id });
  assert.deepEqual([left.recap, left.session.notes, left.goals, left.known], [null, 'Al llegar al faro', ['Abrir el faro'], true]);
  assert.ok(left.days >= 0);
});

test('a hint says so when nobody can think of it', async () => {
  const res = await fetch(`${base}/api/games/${game.id}/hint`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{"level":1}' });
  assert.equal(res.status, 503);
});

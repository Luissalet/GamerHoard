// What the family finds, previews and takes from the library, and the changes an agent leaves apart.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createApp } from './app.mjs';
import { gamesFromTable } from '../mcp/table-import.mjs';
import { checkTools, readDeclaration } from './hoard-commons/materials.js';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'gamer-materials-'));
const { app, library, proposals } = createApp({ libraryPath: path.join(dir, 'library.json'), dataDir: dir, serveStatic: false, env: {} });
const server = app.listen(0, '127.0.0.1');
await new Promise((resolve) => server.once('listening', resolve));
const base = 'http://127.0.0.1:' + server.address().port;
const token = fs.readFileSync(path.join(dir, 'mcp-token'), 'utf8').trim();
const get = async (url) => (await fetch(base + url)).json();
const post = async (url, body, headers = {}) => (await fetch(base + url, { method: 'POST', headers: { 'content-type': 'application/json', ...headers }, body: JSON.stringify(body) })).json();
const tool = (name, args, headers = {}) => post('/api/agent/call', { name, arguments: args }, { authorization: 'Bearer ' + token, ...headers });
const at = (uri) => encodeURIComponent(uri);
test.after(() => { server.close(); proposals.close(); fs.rmSync(dir, { recursive: true, force: true }); });

const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');
const { game } = await library.add({ title: 'Valle de Cobre', state: 'playing', ownedPlatforms: ['PC'], genres: ['Estrategia'], playtimeMinutes: 120 });

test('the declaration matches the live catalogue', async () => {
  const declared = readDeclaration(JSON.parse(fs.readFileSync(new URL('../faustus-plugin.json', import.meta.url), 'utf8')));
  assert.deepEqual([...declared.errors, ...declared.warnings], []);
  assert.deepEqual(checkTools(declared, (await get('/api/agent/tools')).tools), []);
});

test('a game is found, seen and taken with its own cover', async () => {
  const picture = path.join(dir, 'portada.png');
  fs.writeFileSync(picture, PNG);
  assert.match((await tool('gamer_set_cover', { id: game.id, path: picture })).coverUrl, /^\/api\/covers\/[0-9a-f]{24}\.png$/);
  await tool('gamer_add_note', { id: game.id, text: 'La mina del norte da **estaño**.' });
  assert.equal((await tool('gamer_add_note', { id: game.id, text: 'La mina del norte da **estaño**.' })).existing, true);
  await tool('gamer_log_session', { id: game.id, sessionId: 's1', minutes: 90, playedAt: '2030-03-02T20:00:00Z', notes: 'Abro la mina' });
  const { things } = await get('/api/family/things?q=estano');
  assert.deepEqual(things.map((t) => t.kind), ['game']);
  assert.equal(things[0].summary, 'Jugando, 3,5 h, PC');
  const preview = await get('/api/family/things/preview?uri=' + at(things[0].uri));
  assert.deepEqual(preview.blocks.map((b) => b.as), ['image', 'facts', 'text', 'table']);
  assert.deepEqual(Buffer.from(await (await fetch(base + preview.blocks[0].src)).arrayBuffer()), PNG);
  assert.match((await get(`/api/family/material?uri=${at(things[0].uri)}&type=text%2Fmarkdown`)).text, /- 2\/03\/2030|02\/03\/2030/);
  const month = (await get('/api/family/things?kind=activity')).things[0];
  assert.equal(month.summary, '1,5 h, 1 partida, 1 juego');
  assert.match((await get(`/api/family/material?uri=${at(month.uri)}&type=table%2Fcsv`)).text, /Valle de Cobre,90,1/);
  const session = (await get('/api/family/things?kind=session')).things[0];
  assert.equal((await get('/api/family/things/preview?uri=' + at(session.uri))).blocks[0].text, 'Abro la mina');
});

test('a sheet becomes games gathered in a collection', async () => {
  const sheet = path.join(dir, 'juegos.csv');
  fs.writeFileSync(sheet, '\ufeffJuego;Estado;Horas;Nota;Plataforma;Tienda\n"Faro; edición completa";Terminado;12,5;85;Switch;x\nValle de Cobre;Jugando;3;90;PC;x\n;;;;;\n');
  const out = await tool('gamer_import_table', { path: sheet, collection: 'Mi lista' });
  assert.deepEqual([out.added, out.skipped, out.unreadColumns, out.collection.gameIds.length], [1, 1, ['Tienda'], 2]);
  const added = (await library.games()).find((g) => g.title.startsWith('Faro'));
  assert.deepEqual([added.state, added.playtimeMinutes, added.rating, added.ownedPlatforms], ['completed', 750, 9, ['Switch']]);
  assert.match((await get(`/api/family/material?uri=hoard%3A%2F%2Fgamerhoard%2Flist%2F${out.collection.id}`)).text, /"?Faro; edición completa"?,Terminado,12.5,9,Switch/);
  assert.throws(() => gamesFromTable('a,b\n1,2'), /columna con el nombre/);
});

test('an agent leaves changes apart and each one is kept, discarded or taken back', async () => {
  const headers = { 'x-hoard-mode': 'propose', 'x-agent-session': 'x1', 'x-agent-id': 'faustus' };
  const before = structuredClone(await library.find(game.id));
  const first = await tool('gamer_update', { id: game.id, state: 'completed', rating: 9 }, headers);
  await tool('gamer_save_goal', { id: game.id, title: 'Todas las minas' }, headers);
  await tool('gamer_log_session', { id: game.id, sessionId: 's2', minutes: 45, playedAt: '2030-03-05T20:00:00Z', notes: 'Final' }, headers);
  await tool('gamer_log_session', { id: game.id, sessionId: 's1', minutes: 100, playedAt: '2030-03-02T20:00:00Z' }, headers);
  assert.deepEqual(await library.find(game.id), before);
  const pid = first.proposal.id;
  const { changes } = await get('/api/family/proposals/' + pid);
  const by = Object.fromEntries(changes.map((c) => [c.path.split('/').filter((_, i) => i !== 1 || c.path.startsWith('sessions')).join('/'), c.id]));
  assert.deepEqual(Object.keys(by).sort(), ['goals', 'rating', 'sessions/s1/minutes', 'sessions/s2', 'state']);
  await post(`/api/family/proposals/${pid}/ready`, { summary: 'Cierro el juego' });
  const out = await post(`/api/family/proposals/${pid}/decide`, { keep: [by.state, by['sessions/s2'], by['sessions/s1/minutes']], discard: [by.rating, by.goals] });
  assert.deepEqual([out.kept.length, out.discarded.length, out.failed, out.proposal.status], [3, 2, [], 'closed'], JSON.stringify(out));
  let now = await library.find(game.id);
  assert.deepEqual([now.state, now.rating, now.goals ?? [], now.playtimeMinutes], ['completed', null, [], 120 + 100 + 45]);
  assert.equal((await post(`/api/family/proposals/${pid}/undo`, { changes: [by['sessions/s2']] })).ok, true);
  now = await library.find(game.id);
  assert.deepEqual([now.sessions.map((s) => s.sessionId), now.playtimeMinutes], [['s1'], 220]);
});

test('a collection changes game by game', async () => {
  const list = (await library.collections())[0], faro = list.gameIds.find((id) => id !== game.id);
  const out = await tool('gamer_save_collection', { id: list.id, title: 'Favoritos', removeGameIds: [faro] }, { 'x-hoard-mode': 'propose' });
  assert.equal((await library.collection(list.id)).title, 'Mi lista');
  await post(`/api/family/proposals/${out.proposal.id}/decide`, { keep: 'all' });
  const now = await library.collection(list.id);
  assert.deepEqual([now.title, now.gameIds], ['Favoritos', [game.id]]);
});

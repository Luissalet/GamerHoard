import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const { createApp } = await import('../server/app.mjs');

/** The app of the test keeps its proposals open until this process ends, and Windows does not delete an open file. */
const clear = (dir) => rm(dir, { recursive: true, force: true }).catch((error) => { if (error.code !== 'EBUSY') throw error; });

/** The stdio server as an agent opens it: one process, many conversations. */
function connect(env) {
  const child = spawn(process.execPath, [fileURLToPath(new URL('./server.mjs', import.meta.url))], { env: { ...process.env, HOARD_AGENT_SESSION: '', HOARD_AGENT_ID: '', ...env }, stdio: ['pipe', 'pipe', 'inherit'] });
  const waiting = new Map(); let buffer = '', n = 0;
  child.stdout.on('data', (chunk) => {
    buffer += chunk;
    for (let at; (at = buffer.indexOf('\n')) >= 0;) { const line = JSON.parse(buffer.slice(0, at)); buffer = buffer.slice(at + 1); waiting.get(line.id)?.(line.result); }
  });
  const ask = (method, params) => new Promise((done) => { n += 1; waiting.set(n, done); child.stdin.write(JSON.stringify({ jsonrpc: '2.0', id: n, method, params }) + '\n'); });
  const call = async (name, args = {}, talk = '') => {
    const { content, isError } = await ask('tools/call', { name, arguments: args, ...(talk ? { _meta: { 'hoard/agent': 'faustus', 'hoard/session': talk } } : {}) });
    const text = content[0].text; let body; try { body = JSON.parse(text); } catch { body = { error: text }; }
    return isError ? { ...body, isError } : body;
  };
  return { call, ask, close: () => new Promise((done) => { child.on('exit', done); child.stdin.end(); }) };
}

test('changes asked for as proposals wait in the app, each conversation has its own, and none is written round it', async (t) => {
  const dir = await mkdtemp(join(tmpdir(), 'gamerhoard-through-')), data = join(dir, 'library.json');
  const app = createApp({ libraryPath: data, dataDir: dir, serveStatic: false, allowedHosts: undefined, env: {} });
  const server = await new Promise((ready) => { const s = (app.app ?? app).listen(0, '127.0.0.1', () => ready(s)); });
  const mcp = connect({ GAMERHOARD_DATA_FILE: data, GAMERHOARD_URL: `http://127.0.0.1:${server.address().port}` });
  let open = true;
  const stop = () => { open = false; server.closeAllConnections?.(); return new Promise((done) => server.close(done)); };
  t.after(async () => { await mcp.close(); if (open) await stop(); await clear(dir); });

  const { tools } = await mcp.ask('tools/list');
  assert.match(tools.find((tool) => tool.name === 'proposal_open').description, /hoard:\/\/gamerhoard\/game\/<id>/);
  const added = await mcp.call('gamer_add', { title: 'Hades' });
  const id = added.id ?? added.game?.id;
  assert.ok(id, JSON.stringify(added));
  await mcp.call('gamer_update', { id, rating: 7 });
  const rating = async () => JSON.parse(await readFile(data, 'utf8')).games.find((game) => game.id === id).rating;
  assert.equal(await rating(), 7);

  const opened = await mcp.call('proposal_open', { uri: `hoard://gamerhoard/game/${encodeURIComponent(id)}`, request: 'Subir la nota' }, 'talk-1');
  assert.equal(opened.session, 'talk-1', JSON.stringify(opened));
  const left = await mcp.call('gamer_update', { id, rating: 9 }, 'talk-1');
  assert.equal(left.proposal?.id, opened.id, JSON.stringify(left));
  assert.equal(await rating(), 7, 'the original waits for the person');
  await mcp.call('gamer_update', { id, rating: 8 }, 'talk-2');
  assert.equal(await rating(), 8, 'another conversation writes as always');

  const lost = await mcp.call('gamer_update', { id: 'no-such-game', rating: 9 }, 'talk-2');
  assert.equal(lost.isError, true);
  assert.match(lost.error, /no encontrado/i);

  await stop();
  const stopped = await mcp.call('gamer_update', { id, rating: 10 }, 'talk-1');
  assert.equal(stopped.code, 'not_running');
  assert.equal((await mcp.call('proposal_list')).code, 'not_running');
  assert.equal((await mcp.call('gamer_get', { id }, 'talk-1')).isError, undefined, 'reading goes on with the app closed');
  await mcp.call('gamer_update', { id, rating: 6 }, 'talk-2');
  assert.equal(await rating(), 6, 'and so does whoever has no proposal open');
});

test('an app that works on another library is not used', async (t) => {
  const dir = await mkdtemp(join(tmpdir(), 'gamerhoard-other-'));
  const app = createApp({ libraryPath: join(dir, 'theirs.json'), dataDir: dir, serveStatic: false, env: {} });
  const server = await new Promise((ready) => { const s = (app.app ?? app).listen(0, '127.0.0.1', () => ready(s)); });
  const mcp = connect({ GAMERHOARD_DATA_FILE: join(dir, 'mine.json'), GAMERHOARD_URL: `http://127.0.0.1:${server.address().port}` });
  t.after(async () => { await mcp.close(); server.closeAllConnections?.(); server.close(); await clear(dir); });
  await mcp.call('gamer_add', { title: 'Celeste' });
  assert.equal(JSON.parse(await readFile(join(dir, 'mine.json'), 'utf8')).games.length, 1);
  assert.equal((await mcp.call('proposal_open', { uri: 'hoard://gamerhoard/game/x', request: 'x' }, 'talk-1')).code, 'not_running');
});

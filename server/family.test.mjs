// The family pieces of the local web server: the open-by-URI pattern checked with the Hub's own resolver, the redirect
// to the game page, and «Related across the family» (title only, imposed scope, guard). The family memory is a
// stand-in hub; every game, note and number here is invented.
import { test, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { spawn, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const HUB = process.env.HOARD_HUB_DIR || path.resolve(ROOT, '..', 'Hoard Hub');
const manifest = JSON.parse(fs.readFileSync(path.join(ROOT, 'faustus-plugin.json'), 'utf8'));

// A stand-in hub: only the proxied tool calls; everything else is 404 (no app list, no /api/open).
const hub = { calls: [], tools: {}, target: null, edges: [] };
const hubServer = http.createServer((req, res) => {
  let raw = '';
  req.on('data', (c) => { raw += c; });
  req.on('end', () => {
    const send = (status, payload) => { res.writeHead(status, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(payload)); };
    if (req.url.startsWith('/api/open?') && hub.target) return send(200, hub.target);
    if (req.url === '/api/refs/remove') {
      const match = JSON.parse(raw);
      hub.edges = hub.edges.filter((edge) => edge.from !== match.from || edge.to !== match.to || edge.rel !== match.rel);
      return send(200, { ok: true });
    }
    if (new URL(req.url, 'http://hub').pathname === '/api/refs') {
      if (req.method === 'POST') {
        const edge = JSON.parse(raw);
        if (!hub.edges.some(({ from, to, rel }) => from === edge.from && to === edge.to && rel === edge.rel)) hub.edges.push(edge);
        return send(200, { ok: true, edge });
      }
      return send(200, { ok: true, edges: hub.edges, nodes: hub.edges.map((edge) => ({ uri: edge.to, label: edge.to_label })) });
    }
    const proxy = new URL(req.url, 'http://hub').pathname.match(/^\/api\/apps\/([^/]+)\/call$/);
    if (req.method !== 'POST' || !proxy) return send(404, { error: 'not found' });
    let body = {}; try { body = JSON.parse(raw || '{}'); } catch { body = {}; }
    const fn = hub.tools[body.tool];
    if (!fn) return send(404, { ok: false, app: proxy[1], tool: body.tool, status: 404, error: 'unknown tool' });
    hub.calls.push({ app: proxy[1], tool: body.tool, arguments: body.arguments });
    const result = fn(body.arguments);
    if (result && result.__error) return send(200, { ok: false, app: proxy[1], tool: body.tool, status: result.__error.status, error: result.__error.error });
    return send(200, { ok: true, app: proxy[1], tool: body.tool, status: 200, result });
  });
});
await new Promise((resolve) => hubServer.listen(0, '127.0.0.1', resolve));
process.env.HOARD_HUB_URL = `http://127.0.0.1:${hubServer.address().port}`;
process.env.HOARD_EVENTS = '0';

const { createApp } = await import('./app.mjs');
const { tvdbIdOf } = await import('./mapping.mjs');
const { gameUri, gameIdOf, relatedQuery, relatedReader, RELATED_SCOPE } = await import('./family.mjs');
const famRelated = await import('./hoard-commons/fam-related.js');
const { forget } = famRelated;

const root = fs.mkdtempSync(path.join(os.tmpdir(), 'gamerhoard-family-'));
const dist = path.join(root, 'dist');
fs.mkdirSync(dist);
fs.writeFileSync(path.join(dist, 'index.html'), '<!doctype html><html><body><div id="root"></div></body></html>');
const made = createApp({ libraryPath: path.join(root, 'data', 'library.json'), dataDir: path.join(root, 'data'), distDir: dist, env: {} });
const agentToken = () => fs.readFileSync(path.join(root, 'data', 'mcp-token'), 'utf8').trim();
const allScopes = Object.hasOwn(famRelated, 'ALL_SCOPE');
const SECRETS = ['Nota reservada', 'Sesion reservada', '321'];
const hit = (uri, title, extra = {}) => ({ uri, title, kind: 'note', snippet: `${title} sobre Zebraquark`, scope: { sphere: 'personal' }, ...extra });
const recalls = () => hub.calls.filter((c) => c.tool === 'mopple_recall');
let server, base, game;

// A fresh connection also works just after the blocking resolver subprocess.
const call = (method, url, body) => new Promise((resolve, reject) => {
  const payload = body === undefined ? undefined : JSON.stringify(body);
  const req = http.request(base + url, {
    method, agent: false, headers: { ...(payload === undefined ? {} : { 'Content-Type': 'application/json' }), ...(url === '/api/agent/call' || url === '/api/family/agenda/change' ? { Authorization: 'Bearer ' + agentToken() } : {}) },
  }, (res) => {
    res.setEncoding('utf8');
    let text = '';
    res.on('data', (chunk) => { text += chunk; });
    res.on('error', reject);
    res.on('end', () => {
      let json = null;
      try { json = JSON.parse(text); } catch { /* HTML or a redirect */ }
      resolve({ status: res.statusCode, json, text, location: res.headers.location });
    });
  });
  req.on('error', reject);
  req.end(payload);
});

before(async () => {
  server = await new Promise((resolve) => { const s = made.app.listen(0, '127.0.0.1', () => resolve(s)); });
  base = `http://127.0.0.1:${server.address().port}`;
  const added = await call('POST', '/api/games', { title: 'Zebraquark  Odyssey', platform: 'PC', notes: 'Nota reservada', rating: 4 });
  assert.ok(added.status < 300, added.text);
  game = added.json.game;
  const logged = await call('POST', `/api/games/${encodeURIComponent(game.id)}/sessions`, { minutes: 321, notes: 'Sesion reservada' });
  assert.equal(logged.status, 201, logged.text);
});
after(() => { server.closeAllConnections?.(); server.close(); hubServer.closeAllConnections?.(); hubServer.close(); fs.rmSync(root, { recursive: true, force: true }); });
beforeEach(() => { forget(); hub.calls.length = 0; hub.tools = {}; hub.target = null; hub.edges = []; });

const RESOLVER = `
import json, sys
sys.path.insert(0, sys.argv[1])
from hoard_link.hub.open_uri import declared_patterns, resolve
data = json.loads(sys.stdin.read())
family = data["manifest"].get("x-family") or {}
patterns, errors = declared_patterns(family)
apps = [{"id": data["manifest"]["id"], "name": data["manifest"]["name"], "url": "http://app.test", "state": "running",
         "launchable": True, "family": family}]
print(json.dumps({"patterns": len(patterns), "errors": errors, "results": [resolve(c[0], c[1], apps) for c in data["cases"]]}))
`;

function hubResolve(t, cases) {
  const python = ['.venv/Scripts/python.exe', '.venv/bin/python', 'venv/Scripts/python.exe', 'venv/bin/python']
    .map((rel) => path.join(HUB, rel)).find((p) => fs.existsSync(p));
  if (!python || !fs.existsSync(path.join(HUB, 'hoard_link', 'hub', 'open_uri.py'))) {
    t.skip('the Hub repository (with its venv) is not next to this one; set HOARD_HUB_DIR');
    return null;
  }
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'gamerhoard-open-uri-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  fs.writeFileSync(path.join(dir, 'resolve_with_hub.py'), RESOLVER);
  const out = spawnSync(python, [path.join(dir, 'resolve_with_hub.py'), HUB], { input: JSON.stringify({ manifest, cases }), encoding: 'utf8', cwd: dir, timeout: 120000 });
  assert.equal(out.status, 0, out.stderr);
  return JSON.parse(out.stdout);
}

test('the declared pattern is valid for the Hub and a game URI resolves to the open route', (t) => {
  const kinds = ['game', 'catalog-game', 'studio', 'list', 'activity', 'session', 'purchase', 'plan', 'reservation'];
  const open = manifest['x-family'].open;
  assert.deepEqual(open.filter((item) => !item.path.includes('{locator}')), kinds.map((kind) => ({
    uri: 'hoard://gamerhoard/' + kind + '/{id}', path: '/open/' + kind + '/{id}',
  })));
  const cases = [
    ['hoard://gamerhoard/game/g_1a2b', '/open/game/g_1a2b'],
    ['hoard://gamerhoard/game/steam%3A620', '/open/game/steam%3A620'],
    ['hoard://gamerhoard/activity/2026-04-04--2026-04-10', '/open/activity/2026-04-04--2026-04-10'],
    ['hoard://gamerhoard/session/fiction', '/open/session/fiction'],
    ['hoard://gamerhoard/purchase/fiction', '/open/purchase/fiction'],
    ['hoard://gamerhoard/plan/g_1a2b', '/open/plan/g_1a2b'],
    ['hoard://gamerhoard/plan/g_1a2b#closed-slot', '/open/plan/g_1a2b?locator=closed-slot'],
    ['hoard://gamerhoard/reservation/fiction', '/open/reservation/fiction'],
    ...kinds.slice(1, 4).map((kind) => ['hoard://gamerhoard/' + kind + '/1', '/open/' + kind + '/1']),
  ];
  const answer = hubResolve(t, [...cases.map(([uri]) => [uri, null]), ['hoard://gamerhoard/dlc/s1', null]]);
  if (!answer) return;
  assert.deepEqual(answer.errors, []);
  assert.equal(answer.patterns, kinds.length + 1);
  cases.forEach(([uri, expected], i) => {
    assert.ok(answer.results[i].ok && answer.results[i].exact, uri);
    assert.equal(answer.results[i].url, `http://app.test${expected}`, uri);
  });
  assert.equal(answer.results[cases.length].exact, false);
});

test('/open/game/<id> redirects to the game page, by library id or by the page number; a missing game opens the library with a notice', async () => {
  assert.equal(game.familyUri, gameUri(game.id));
  const page = `/show/${tvdbIdOf(game)}`;
  for (const id of [game.id, String(tvdbIdOf(game))]) {
    const r = await call('GET', `/open/game/${encodeURIComponent(id)}`);
    assert.deepEqual([r.status, r.location], [302, page + '?family=game'], id);
  }
  const gone = await call('GET', '/open/game/nobody');
  assert.deepEqual([gone.status, gone.location], [302, '/?family=missing']);
  // the page the redirect lands on is served by the app, and its route file exists
  assert.equal((await call('GET', page)).status, 200);
  assert.ok(fs.existsSync(path.join(ROOT, 'apps', 'mobile', 'app', 'show', '[id].tsx')));
});

test('the question about a game is only its URI, its title and the server scope', () => {
  const q = relatedQuery({ id: 'g 1', title: ' Zebraquark  Odyssey ', notes: 'Nota reservada', sessions: [{ notes: 'Sesion reservada', minutes: 321 }], rating: 4 });
  assert.deepEqual(q, { uri: 'hoard://gamerhoard/game/g%201', title: 'Zebraquark Odyssey', text: null, scope: RELATED_SCOPE });
  assert.deepEqual(RELATED_SCOPE, allScopes ? 'all' : { sphere: 'personal' });
  assert.equal(gameIdOf(gameUri("a b/c'd")), null);
  for (const other of ['hoard://links/link/7', 'hoard://gamerhoard/game/', 'hoard://gamerhoard/game/a/b', 'hoard://gamerhoard/session/1', '']) assert.equal(gameIdOf(other), null, other);
});

test('GET /api/family/related asks the memory with the title only, in the imposed scope, and groups by app', async () => {
  hub.tools.mopple_recall = () => ({ hits: [
    hit(gameUri(game.id), 'Zebraquark Odyssey', { kind: 'game' }),                          // the game itself
    hit('hoard://gamerhoard/game/otro', 'Otro juego de esta app'),                           // this app
    hit('hoard://links/link/7', 'Guia guardada de Zebraquark Odyssey'),
    hit('hoard://darwin/source/3', 'Descubrimiento sobre Zebraquark'),
    hit('hoard://links/link/8', 'Otro enlace'),
    hit('hoard://kafka/document/5', 'Documento de trabajo', { scope: { sphere: 'work' } }),  // another scope
  ] });
  // the page asks by its number and tries to send more: a title, an excerpt and another scope; all of it is ignored
  const qs = new URLSearchParams({ uri: gameUri(tvdbIdOf(game)), title: 'Nota reservada', text: 'Sesion reservada 321', scope: 'work', limit: '6' });
  const r = await call('GET', `/api/family/related?${qs}`);
  assert.equal(r.status, 200);
  assert.equal(r.json.ok, true, r.text);
  assert.equal(recalls().length, 1);
  const args = recalls()[0].arguments;
  assert.equal(args.query, 'Zebraquark Odyssey');
  if (allScopes) {
    assert.equal(args.scope_mode, 'all');
    assert.equal(args.scope, undefined);
  } else {
    assert.deepEqual(args.scope, { sphere: 'personal' });
  }
  const sent = JSON.stringify(hub.calls);
  for (const secret of SECRETS) assert.ok(!sent.includes(secret), `sent ${secret}`);
  assert.ok(!/reservad|PC\b/i.test(sent), 'a note, a session or the platform left the app');
  assert.deepEqual(r.json.items.map((i) => i.uri), ['hoard://links/link/7', 'hoard://links/link/8', 'hoard://darwin/source/3', ...(allScopes ? ['hoard://kafka/document/5'] : [])]);
  if (allScopes) assert.equal(r.json.items.at(-1).scope.sphere, 'work');
  assert.deepEqual(r.json.apps.map((a) => [a.app, a.count]), [['links', 2], ['darwin', 1], ...(allScopes ? [['kafka', 1]] : [])]);
});

test('no game, an unknown game or a URI of another app asks nothing; a failing memory answers ok:false', async () => {
  hub.tools.mopple_recall = () => ({ hits: [] });
  for (const qs of ['title=Zebraquark', 'uri=hoard%3A%2F%2Fgamerhoard%2Fgame%2Fnobody', 'uri=hoard%3A%2F%2Flinks%2Flink%2F7&title=Zebraquark', 'uri=hoard%3A%2F%2Fgamerhoard%2Fsession%2F1']) {
    const r = await call('GET', `/api/family/related?${qs}`);
    assert.equal(r.status, 404, qs);
    assert.equal(r.json.reason, 'unknown_game');
  }
  assert.equal(recalls().length, 0);
  hub.tools.mopple_recall = () => ({ __error: { status: 503, error: 'memory is restarting' } });
  const started = Date.now();
  const failed = await call('GET', `/api/family/related?game=${encodeURIComponent(game.id)}&limit=2`);
  assert.equal(failed.status, 200);
  assert.equal(failed.json.ok, false);
  assert.ok(['memory_error', 'memory_unavailable', 'timeout', 'error'].includes(failed.json.reason), failed.json.reason);
  assert.ok(Date.now() - started < 2500);
});

test('the element is served, the open route answers, and the routes sit behind the request guard', async () => {
  const js = await fetch(`${base}/api/family/related.js`);
  assert.equal(js.status, 200);
  assert.match(js.headers.get('content-type'), /javascript/);
  assert.equal(await js.text(), fs.readFileSync(new URL('./hoard-commons/related.js', import.meta.url), 'utf8'));
  const open = await call('GET', '/api/family/related/open?uri=hoard%3A%2F%2Flinks%2Flink%2F7');
  assert.equal(open.status, 200);
  assert.equal(typeof open.json.ok, 'boolean');
  hub.tools.mopple_recall = () => ({ hits: [] });
  const status = await new Promise((resolve, reject) => {
    const req = http.request({ host: '127.0.0.1', port: server.address().port, path: `/api/family/related?game=${encodeURIComponent(game.id)}`,
      headers: { host: 'evil.example', 'sec-fetch-site': 'cross-site', 'sec-fetch-mode': 'cors', 'sec-fetch-dest': 'empty' } },
    (res) => { res.resume(); res.on('end', () => resolve(res.statusCode)); });
    req.on('error', reject);
    req.end();
  });
  assert.ok(status >= 400, String(status));
  assert.equal(recalls().length, 0);
});

test('family list, catalogue and studio addresses open only the requested local views', async () => {
  for (const [kind, page] of Object.entries({ 'catalog-game': 'show', studio: 'company', list: 'list' })) {
    const found = await call('GET', '/open/' + kind + '/42');
    assert.deepEqual([found.status, found.location], [302, '/' + page + '/42?family=' + kind]);
    const invalid = await call('GET', '/open/' + kind + '/%2Fexample.invalid');
    assert.deepEqual([invalid.status, invalid.location], [302, '/?family=missing']);
  }
  assert.equal((await call('GET', '/open/catalog-game/1000000000')).location, '/?family=missing');
  const script = await call('GET', '/api/family/uri-links.js');
  assert.equal(script.status, 200);
  assert.match(script.text, /customElements.define/);
  const bad = await call('GET', '/api/family/open?uri=invalid');
  assert.equal(bad.status, 400);
});

test('related and family open retain a remote destination resolved by the Hub', async () => {
  hub.target = { url: 'https://links.example.test/item', app: 'links', exact: true };
  const query = '?uri=hoard%3A%2F%2Flinks%2Flink%2F7';
  assert.equal((await call('GET', '/api/family/related/open' + query)).json.url, hub.target.url);
  assert.equal((await call('GET', '/api/family/open' + query)).json.url, hub.target.url);
});

test('related comparisons collapse concurrent reads and keep a good reply during refresh and errors', async () => {
  let clock = 0;
  let calls = 0;
  let settle;
  const read = relatedReader(() => { calls++; return new Promise((resolve) => { settle = resolve; }); }, () => clock);
  const first = read('game-title', {});
  assert.equal(read('game-title', {}), first);
  await Promise.resolve();
  const good = { ok: true, items: [] };
  settle(good);
  assert.equal(await first, good);
  assert.equal(read('game-title', {}), good);
  assert.equal(calls, 1);
  clock += 21_000;
  assert.equal(read('game-title', {}), good);
  await Promise.resolve();
  const failed = { ok: false, reason: 'memory_unavailable' };
  settle(failed);
  await new Promise(setImmediate);
  assert.equal(calls, 2);
  clock += 600_000;
  const expired = read('game-title', {});
  await Promise.resolve();
  settle(failed);
  assert.equal(await expired, failed);
});

async function callMcp(name, args) {
  const script = fileURLToPath(new URL('../mcp/server.mjs', import.meta.url));
  const child = spawn(process.execPath, [script], { env: { ...process.env, GAMERHOARD_DATA_FILE: made.libraryPath } });
  let output = '';
  child.stdout.setEncoding('utf8');
  child.stdout.on('data', (chunk) => { output += chunk; });
  child.stdin.end(JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name, arguments: args } }) + '\n');
  await new Promise((resolve, reject) => {
    child.on('close', (code) => code === 0 ? resolve() : reject(new Error('MCP exited with ' + code)));
    child.on('error', reject);
  });
  const reply = JSON.parse(output.trim()).result;
  assert.equal(reply.isError, undefined, output);
  return JSON.parse(reply.content[0].text);
}

test('saving a guide through REST or MCP preserves one shared reference', async () => {
  const guide = { uri: 'hoard://links/link/fiction', title: 'Invented guide' };
  const url = 'https://guide.example.test/first';
  hub.tools.save_link = () => ({ id: 'fiction', title: guide.title, url });
  const endpoint = '/api/games/' + game.tvdbId + '/guides';
  assert.deepEqual((await call('POST', endpoint, { url })).json, { ok: true, guide });
  assert.deepEqual(await callMcp('gamer_save_guide', { id: game.id, url }), { ok: true, guide });
  assert.equal(hub.edges.length, 1);
  assert.equal(hub.edges[0].from, gameUri(game.id));
  assert.deepEqual(await callMcp('gamer_guides', { id: game.id }), { ok: true, guides: [guide] });
  assert.deepEqual((await call('GET', endpoint)).json, { ok: true, guides: [guide] });
});

test('publish and read a game through REST and MCP with catalogue metadata only', async () => {
  const key = gameUri(game.id);
  const endpoint = '/api/games/' + game.tvdbId + '/memory';
  let item;
  hub.tools.mopple_get = ({ uris }) => ({ items: item && uris.includes(key) ? [item] : [], missing: item ? [] : uris });
  hub.tools.mopple_remember = (input) => { item = input.item; return { uri: item.uri }; };
  assert.deepEqual((await call('GET', endpoint)).json, { ok: true, entry: null, cached: false });
  const expected = { ok: true, entry: { uri: key, title: game.title } };
  assert.deepEqual((await call('POST', endpoint, {})).json, expected);
  assert.deepEqual(await callMcp('gamer_publish_game', { id: game.id }), expected);
  assert.deepEqual(await callMcp('gamer_memory', { id: game.id }), { ...expected, cached: false });
  const writes = hub.calls.filter((entry) => entry.tool === 'mopple_remember');
  assert.equal(writes[0].arguments.idempotency_key, writes[1].arguments.idempotency_key);
  assert.deepEqual(item, { uri: key, kind: 'game', title: game.title, scope: { sphere: 'personal' }, meta: {} });
});

test('the play queue preserves order through REST, MCP and a library backup', async () => {
  const second = (await call('POST', '/api/games', { title: 'Fictional Queue Game' })).json.game;
  const endpoint = '/api/play-queue';
  await call('POST', endpoint + '/' + game.tvdbId, { action: 'add' });
  await callMcp('gamer_change_queue', { id: second.id, action: 'add' });
  await call('POST', endpoint + '/' + second.tvdbId, { action: 'up' });
  const queued = await callMcp('gamer_play_queue', {});
  assert.deepEqual(queued.queue.map((item) => item.id), [second.id, game.id]);
  const { Library } = await import('../mcp/library.mjs');
  const backup = new Library(path.join(root, 'restored', 'library.json'));
  await backup.importData((await call('GET', '/api/export')).json);
  assert.deepEqual((await backup.playQueue()).map((item) => item.id), [second.id, game.id]);
  const started = (await call('POST', endpoint + '/' + second.tvdbId, { action: 'start' })).json;
  assert.equal(started.game.state, 'playing');
  assert.deepEqual(started.queue.map((item) => item.id), [game.id]);
});

test('a saved link found in the other app can be attached without saving it again', async () => {
  hub.tools.search_links = () => ({ items: [{ id: 'existing', title: 'Saved walkthrough', site: 'guide.example.test' }] });
  const result = await callMcp('gamer_search_saved_guides', { query: 'walkthrough' });
  assert.deepEqual(result.results, [{ id: 'existing', title: 'Saved walkthrough', site: 'guide.example.test' }]);
  assert.equal(hub.calls[0].arguments.q, 'walkthrough');
  const { id, title } = result.results[0];
  const endpoint = '/api/games/' + game.tvdbId + '/guides';
  const attached = (await call('PUT', endpoint + '/' + id, { title })).json;
  assert.equal(attached.guide.uri, 'hoard://links/link/existing');
  assert.deepEqual((await call('GET', endpoint)).json.guides, [attached.guide]);
  assert.deepEqual(hub.calls.map((entry) => entry.tool), ['search_links']);
});

test('game goals retain distinct ids and completion across REST, MCP and a backup', async () => {
  const endpoint = '/api/games/' + game.tvdbId + '/goals';
  const first = { id: 'target-one', title: 'Find the crystal', completed: false };
  await call('PUT', endpoint + '/' + first.id, { title: first.title });
  await call('PUT', endpoint + '/' + first.id, { title: first.title });
  await callMcp('gamer_save_goal', { id: game.id, goalId: 'target-two', title: first.title, completed: true });
  const result = await callMcp('gamer_goals', { id: game.id });
  assert.deepEqual(result.goals, [first, { ...first, id: 'target-two', completed: true }]);
  const { Library } = await import('../mcp/library.mjs');
  const backup = new Library(path.join(root, 'goals-backup', 'library.json'));
  await backup.importData((await call('GET', '/api/export')).json);
  assert.deepEqual(await backup.goals(game.id), result.goals);
  await call('PUT', endpoint + '/target-two', { completed: false });
  await callMcp('gamer_remove_goal', { id: game.id, goalId: first.id });
  assert.deepEqual((await call('GET', endpoint)).json.goals, [{ ...first, id: 'target-two' }]);
});

test('family search returns a reusable reference and preserves its site in the document', async () => {
  const uri = 'hoard://kafka/document/fiction';
  hub.tools.mopple_recall = () => ({ hits: [
    { ...hit(uri, 'Invented exploration notes'), locator: 'page:2' }, hit(uri, 'Repeated entry'), hit(gameUri(game.id), game.title),
  ] });
  hub.tools.mopple_get = () => ({ items: [{ uri, title: 'Invented exploration notes' }] });
  const result = await callMcp('gamer_search_resources', { query: 'exploration' });
  assert.equal(result.results.length, 1);
  assert.equal(result.results[0].locator, 'page:2');
  const lookup = (await call('GET', '/api/family-resources?q=' + encodeURIComponent(uri + '#page:2'))).json;
  assert.equal(lookup.results[0].title, 'Invented exploration notes');
  const endpoint = '/api/games/' + game.tvdbId + '/resources';
  await call('PUT', endpoint, result.results[0]);
  const refs = await callMcp('gamer_resources', { id: game.id });
  assert.deepEqual(refs.references, [{ uri, title: 'Invented exploration notes', app: 'kafka', locator: 'page:2' }]);
  assert.deepEqual(await callMcp('gamer_detach_resource', { id: game.id, uri }), { ok: true });
  assert.deepEqual((await call('GET', endpoint)).json, { ok: true, references: [] });
});

test('a published play report opens the same dates and sends aggregate data through REST and MCP', async () => {
  const { from, to } = { from: '2026-04-04', to: '2026-04-10' };
  await call('POST', '/api/games/' + game.tvdbId + '/sessions', {
    sessionId: 'report-fiction', minutes: 25, playedAt: '2026-04-05T10:00:00Z', notes: 'Invented private line',
  });
  hub.tools.mopple_remember = ({ item }) => ({ uri: item.uri });
  const first = (await call('POST', '/api/activity/memory', { from, to, language: 'es', requestId: 'fixture-report' })).json;
  assert.equal(first.uri, 'hoard://gamerhoard/activity/' + from + '--' + to);
  const reopened = await call('GET', '/open/activity/' + from + '--' + to);
  assert.deepEqual([reopened.status, reopened.location], [302, '/stats?from=' + from + '&to=' + to]);
  const second = await callMcp('gamer_publish_activity', { from, to, language: 'es' });
  assert.equal(second.uri, first.uri);
  assert.equal(hub.calls[0].arguments.idempotency_key, 'fixture-report');
  for (const { arguments: { item } } of hub.calls) {
    assert.equal(item.meta.minutes, 25);
    assert.equal(item.kind, 'activity');
    assert.doesNotMatch(item.text, /Invented private line/);
  }
});

test('the journal searches all session notes and pages filtered results consistently in REST and MCP', async () => {
  const endpoint = '/api/games/' + game.tvdbId + '/sessions';
  for (const [sessionId, playedAt, notes] of [
    ['journal-one', '2026-03-03T10:00:00Z', 'Fictional brújula'],
    ['journal-two', '2026-03-04T10:00:00Z', 'Brújula in the cave'],
    ['journal-outside', '2026-03-01T10:00:00Z', 'Another brújula'],
    ['journal-unmatched', '2026-03-05T10:00:00Z', 'Unrelated entry'],
  ]) await call('POST', endpoint, { sessionId, playedAt, notes, minutes: 20 });
  const result = await callMcp('gamer_sessions', { id: game.id, from: '2026-03-02', to: '2026-03-05', query: 'brujula', limit: 1, offset: 0 });
  assert.equal(result.total, 2);
  assert.equal(result.minutes, 40);
  assert.equal(result.nextOffset, 1);
  assert.deepEqual(result.sessions.map((session) => session.sessionId), ['journal-two']);
  const next = (await call('GET', '/api/sessions?game=' + game.tvdbId + '&q=brujula&from=2026-03-02&to=2026-03-05&limit=1&offset=1')).json;
  assert.equal(next.nextOffset, null);
  assert.deepEqual(next.sessions.map((session) => session.sessionId), ['journal-one']);
});

test('a session published by REST or MCP opens the exact journal entry', async () => {
  const sessionId = 'crate / ledger #fiction';
  await call('POST', '/api/games/' + game.tvdbId + '/sessions', {
    sessionId, minutes: 43, playedAt: '2021-08-03T13:15:00Z', notes: 'Invented private line',
  });
  hub.tools.mopple_remember = ({ item }) => ({ uri: item.uri });
  const result = (await call('POST', '/api/sessions/memory', { id: game.id, sessionId, language: 'es' })).json;
  assert.equal(result.ok, true);
  const opened = await call('GET', '/open/session/' + result.uri.split('/').at(-1));
  assert.equal(opened.status, 302);
  assert.equal(opened.location, '/journal?' + new URLSearchParams({ game: game.id, session: sessionId }));
  const entry = (await call('GET', opened.location.replace('/journal?', '/api/sessions/entry?'))).json;
  assert.equal(entry.sessionId, sessionId);
  assert.equal(entry.familyUri, result.uri);
  assert.deepEqual(await callMcp('gamer_publish_session', { id: game.id, sessionId, language: 'es' }), result);
  const exact = await callMcp('gamer_session', { id: game.id, sessionId });
  assert.equal(exact.familyUri, result.uri);
  for (const { arguments: { item } } of hub.calls) {
    assert.equal(item.meta.minutes, 43);
    assert.equal(item.kind, 'session');
    assert.doesNotMatch(item.text, /Invented private line/);
  }
});

test('the wishlist preserves status, budget and store through REST, MCP and a library backup', async () => {
  const endpoint = '/api/games/' + game.tvdbId + '/wish';
  const wish = { targetPrice: 40.5, currency: 'EUR', url: 'https://store.example.test/game' };
  const stateBefore = (await call('GET', '/api/games/' + game.tvdbId)).json.state;
  await call('PUT', endpoint, { wish });
  const result = await callMcp('gamer_wishlist', {});
  assert.deepEqual(result.items[0].wish, wish);
  assert.equal(result.items[0].state, stateBefore);
  assert.equal((await call('GET', '/api/wishlist')).json.items[0].tvdbId, game.tvdbId);
  const { Library } = await import('../mcp/library.mjs');
  const backup = new Library(path.join(root, 'wishlist-backup', 'library.json'));
  await backup.importData((await call('GET', '/api/export')).json);
  assert.deepEqual((await backup.wishlist())[0].wish, wish);
  await callMcp('gamer_change_wish', { id: game.id, remove: true });
  assert.deepEqual((await call('GET', endpoint)).json, { wish: null });
});

test('a store wish starts a family watch and receives saved changes through MCP', async () => {
  const endpoint = '/api/games/' + game.tvdbId + '/wish';
  const url = 'https://store.example.test/game';
  hub.tools.watch_add = () => ({ id: 'store-watch' });
  hub.tools.watch_items = () => ({ items: [{ id: 'change-1', title: 'Store page updated', url, link_id: 17 }] });
  await call('PUT', endpoint, { wish: { url } });
  assert.equal((await call('POST', endpoint + '/watch', {})).json.wish.watchId, 'store-watch');
  assert.deepEqual(await callMcp('gamer_wish_news', { id: game.id }), {
    ok: true, items: [{ id: 'change-1', title: 'Store page updated', url, familyUri: 'hoard://links/link/17' }],
  });
  assert.deepEqual(hub.calls.map(({ app, tool, arguments: args }) => [app, tool, args]), [
    ['links', 'watch_add', { url, kind: 'page', name: game.title, tags: ['game-wishlist'] }],
    ['links', 'watch_items', { watch_id: 'store-watch', limit: 10, unread: false }],
  ]);
  assert.equal((await call('PUT', endpoint, { wish: { url: 'https://store.example.test/other' } })).json.wish.watchId, undefined);
});

test('a play plan can be scheduled, moved, backed up and removed without logging playtime', async () => {
  const { id, tvdbId } = game;
  const endpoint = '/api/games/' + tvdbId + '/play-plan';
  const before = (await call('GET', '/api/games/' + tvdbId)).json;
  const start = '2030-04-04T20:30:00.000Z';
  const plan = { start, minutes: 45 };
  assert.deepEqual((await call('PUT', endpoint, { plan })).json, { plan });
  assert.deepEqual(await callMcp('gamer_play_plan', { id }), { plan });
  const moved = { start: '2030-04-05T20:30:00.000Z', minutes: 90 };
  assert.deepEqual(await callMcp('gamer_change_play_plan', { id, ...moved }), { plan: moved });
  const { Library } = await import('../mcp/library.mjs');
  const backup = new Library(path.join(root, 'play-plan-backup', 'library.json'));
  await backup.importData((await call('GET', '/api/export')).json);
  assert.deepEqual((await backup.find(id)).playPlan, moved);
  assert.deepEqual((await call('PUT', endpoint, { plan: null })).json, { plan: null });
  const after = (await call('GET', '/api/games/' + tvdbId)).json;
  assert.equal(after.state, before.state);
  assert.equal(after.playtimeMinutes, before.playtimeMinutes);
});

test('family agenda shows time ranges and opens the corresponding game plan', async () => {
  const { id, tvdbId } = game;
  const endpoint = '/api/games/' + tvdbId + '/play-plan';
  const date = '2030-04-04';
  const query = '/api/family/agenda?from=' + date + '&to=' + date;
  const start = new Date(date + 'T18:00:00');
  const end = new Date(start.getTime() + 45 * 60_000);
  await call('PUT', endpoint, { plan: { start: start.toISOString(), minutes: 45 } });
  const result = await call('GET', query + '&sphere=personal');
  const { key } = (await call('GET', '/api/games/' + tvdbId + '/reservation')).json.reservation;
  assert.equal(result.json.ok, true);
  assert.deepEqual(result.json.items.map((item) => ({
    title: item.title, start: Date.parse(item.start), end: Date.parse(item.end), url: item.url,
  })), [{
    title: game.title.replace(/\s+/g, ' '), start: start.getTime(), end: end.getTime(),
    url: base + '/open/plan/' + encodeURIComponent(id) + '?locator=' + key,
  }]);
  assert.equal((await call('GET', '/open/plan/' + encodeURIComponent(id))).location, '/show/' + tvdbId + '?family=game&section=plan');
  await call('PUT', endpoint, { plan: { start: new Date('2030-04-05T18:00:00').toISOString(), minutes: 45 } });
  assert.deepEqual((await call('GET', query)).json.items, []);
  await call('PUT', endpoint, { plan: null });
  assert.deepEqual((await call('GET', '/api/family/agenda?from=2030-04-05&to=2030-04-05')).json.items, []);
});

test('a reserved session moves, lasts longer and goes from the family calendar, and each can be put back', async () => {
  const start = new Date('2031-04-04T18:00:00').toISOString(), plus = (minutes, from = start) => new Date(Date.parse(from) + minutes * 60_000).toISOString();
  const items = async () => (await call('GET', '/api/family/agenda?from=2031-04-01&to=2031-04-20')).json.items;
  const change = async (body) => (await call('POST', '/api/family/agenda/change', body)).json;
  await call('PUT', '/api/games/' + game.tvdbId + '/play-plan', { plan: { start, minutes: 45 }, create: true });
  const [item] = await items();
  assert.deepEqual([item.kind, item.can], ['play', ['move', 'resize', 'remove']]);
  const later = plus(24 * 60);
  const moved = await change({ id: item.id, action: 'move', start: later, end: plus(90, later) });
  const after = (await items())[0];
  assert.deepEqual([Date.parse(after.start), Date.parse(after.end) - Date.parse(after.start)], [Date.parse(later), 90 * 60_000]);
  await change(moved.undo);
  const back = (await items())[0];
  assert.deepEqual([Date.parse(back.start), Date.parse(back.end) - Date.parse(back.start)], [Date.parse(start), 45 * 60_000]);
  const gone = await change({ id: item.id, action: 'remove' });
  assert.deepEqual(await items(), []);
  const again = await change(gone.undo);
  assert.equal((await items())[0].id, again.id);
  assert.equal((await change({ id: 'gamerhoard:plan:nobody:x', action: 'remove' })).code, 'gone');
  await change({ id: again.id, action: 'remove' });
});

test('shared game collections keep their address and members in REST, MCP and a backup', async () => {
  const title = 'Fictional cloud games';
  const created = await call('POST', '/api/collections', { title, games: [game.tvdbId, game.tvdbId] });
  assert.equal(created.status, 201);
  const { id } = created.json;
  const endpoint = '/api/collections/' + id;
  assert.equal((await call('GET', '/open/list/' + id)).location, '/list/' + id + '?family=list');
  assert.deepEqual((await callMcp('gamer_collection', { id })).gameIds, [game.id]);
  const renamed = title + ' revised';
  await call('PATCH', endpoint, { title: renamed });
  const { Library } = await import('../mcp/library.mjs');
  const backup = new Library(path.join(root, 'shared-collection-backup', 'library.json'));
  await backup.importData((await call('GET', '/api/export')).json);
  const restored = await backup.collection(id);
  assert.equal(restored.title, renamed);
  assert.deepEqual(restored.gameIds, [game.id]);
  await callMcp('gamer_save_collection', { id, removeGameIds: [game.id] });
  assert.deepEqual((await call('GET', endpoint)).json.games, []);
  await call('DELETE', endpoint);
  assert.equal((await call('GET', endpoint)).status, 404);
});

test('a collection publication preserves its family address when its contents are updated', async () => {
  const title = 'Invented couch co-op collection';
  const { id } = (await call('POST', '/api/collections', { title, games: [game.tvdbId] })).json;
  const uri = 'hoard://gamerhoard/list/' + id;
  const endpoint = '/api/collections/' + id;
  const payloads = [];
  hub.tools.mopple_remember = ({ item }) => {
    payloads.push(item);
    return { uri: item.uri };
  };
  assert.deepEqual((await call('POST', endpoint + '/memory', { requestId: 'collection-first' })).json, { ok: true, uri, title });
  assert.deepEqual(payloads[0].meta.games, [{ title: game.title, uri: game.familyUri }]);
  assert.equal(payloads[0].scope.sphere, 'personal');
  assert.equal(payloads[0].text, title + '\n' + game.title);
  await call('PATCH', endpoint, { remove: [game.tvdbId] });
  assert.deepEqual(await callMcp('gamer_publish_collection', { id }), { ok: true, uri, title });
  assert.deepEqual(payloads[1].meta.games, []);
  assert.equal(payloads[1].uri, payloads[0].uri);
  await call('DELETE', endpoint);
});

test('a moved reservation links to one played session and keeps its planned time', async () => {
  const { id, tvdbId } = game;
  const endpoint = '/api/games/' + tvdbId;
  await call('PUT', endpoint + '/play-plan', { plan: { start: '2030-04-04T20:00:00Z', minutes: 45 } });
  const first = (await call('GET', endpoint + '/reservation')).json.reservation;
  const start = '2030-04-05T20:00:00.000Z';
  await call('PUT', endpoint + '/play-plan', { plan: { start, minutes: 45 } });
  const playedAt = '2030-04-05T20:12:00.000Z';
  const input = { id, planKey: first.key, sessionId: 'planned-play-test', minutes: 37, playedAt };
  for (let attempt = 0; attempt < 2; attempt++) {
    await callMcp('gamer_log_session', input);
  }
  const view = (await call('GET', endpoint + '/reservation')).json;
  assert.equal(view.plan, null);
  assert.equal(view.reservation.key, first.key);
  assert.equal(view.reservation.start, start);
  assert.equal(view.played.playedAt, playedAt);
  assert.equal(view.played.minutes, 37);
  const sessions = (await call('GET', endpoint + '/sessions')).json.sessions;
  assert.equal(sessions.filter((row) => row.sessionId === input.sessionId).length, 1);
});

test('family corrections and replays return durable references to the original reservation and session', async () => {
  const { id, tvdbId } = game;
  const endpoint = '/api/games/' + tvdbId;
  await call('PUT', endpoint + '/play-plan', { plan: { start: '2031-04-04T20:00:00Z', minutes: 45 } });
  const first = (await call('GET', endpoint + '/reservation')).json.reservation;
  const original = { uri: 'hoard://gamerhoard/plan/' + id, locator: first.key, revision: first.revision };
  const origin = { uri: 'hoard://people/reminder/fictional', locator: 'start', revision: '2' };
  const project = { uri: 'hoard://atlas/project/fictional', revision: '1' };
  const args = { v: 1, request_id: 'incoming-plan', flow_id: 'fictional-game', origin, scope: { sphere: 'personal' }, project,
    payload: { start: '2031-04-05T20:00:00Z', state: 'planned', key: first.key, original } };
  const invoke = async (name, args) => (await call('POST', '/api/agent/call', { name, arguments: args })).json;
  const changed = await invoke('agenda_apply_change', args);
  assert.equal(changed.status, 'done');
  assert.equal(changed.result.uri, original.uri);
  assert.equal(changed.result.locator, original.locator);
  assert.notEqual(changed.result.revision, original.revision);
  assert.deepEqual(await callMcp('agenda_apply_change', args), changed);
  assert.deepEqual(await invoke('family_delivery_get', { request_id: args.request_id }), changed);
  assert.equal((await invoke('agenda_apply_change', { ...args, payload: { ...args.payload, state: 'cancelled' } })).code, 'request_mismatch');
  await call('POST', endpoint + '/sessions', { sessionId: 'replay-plan-test', planKey: first.key, minutes: 40, playedAt: '2031-04-05T20:10:00Z' });
  const played = (await call('GET', endpoint + '/reservation')).json.played;
  const session = { uri: played.uri, locator: 'turns', revision: 'before' };
  const replay = { uri: 'hoard://silver/battle/fictional', locator: 'replay', revision: '1' };
  const turns = [{ index: 3, at_ms: 4200, source: { ...replay, locator: 'turn:3' } }];
  const attached = await callMcp('attach_game_replay', { ...args, request_id: 'incoming-replay', origin: replay, payload: { session, replay, turns } });
  assert.equal(attached.status, 'done');
  assert.equal(attached.result.uri, session.uri);
  assert.equal(attached.result.locator, session.locator);
  assert.notEqual(attached.result.revision, session.revision);
  assert.deepEqual((await call('GET', endpoint + '/reservation')).json.played.replay.turns, turns);
  assert.deepEqual(await invoke('family_delivery_get', { request_id: 'incoming-replay' }), attached);
});

test('recording play after an incoming appointment closure keeps the reservation without echoing the closure', async () => {
  const added = await call('POST', '/api/games', { title: 'Fictional Early Closing Game' });
  const { id, tvdbId } = added.json.game;
  const endpoint = '/api/games/' + tvdbId;
  const start = '2031-07-04T20:00:00Z';
  const end = '2031-07-04T20:45:00Z';
  const origin = { uri: 'hoard://people/reminder/fictional-first', locator: 'start', revision: '1' };
  const project = { uri: 'hoard://atlas/project/fictional', revision: '1' };
  const scope = { sphere: 'personal' };
  hub.tools.agenda_put_milestone = (args) => ({ status: 'done', request_id: args.request_id, result: origin });
  await call('PUT', endpoint + '/play-plan', { plan: { start, minutes: 45 } });
  const first = (await call('GET', endpoint + '/reservation')).json.reservation;
  const linked = await callMcp('gamer_send_family_action', { id, action: 'agenda', project, scope });
  assert.equal(linked.status, 'done');
  await call('PUT', endpoint + '/play-plan', { create: true, plan: { start: '2031-07-06T19:00:00Z', minutes: 70 } });
  const other = (await call('GET', endpoint + '/reservation')).json.scheduled.find((row) => row.key !== first.key);
  assert.ok(other);
  const closed = await callMcp('agenda_apply_change', {
    v: 1, request_id: 'incoming-close-before-play', flow_id: 'fictional-first', origin: { ...origin, revision: '2' }, project, scope,
    payload: { start, end, state: 'done', key: first.key,
      original: { uri: 'hoard://gamerhoard/plan/' + id, locator: first.key, revision: first.revision } },
  });
  assert.equal(closed.status, 'done');
  const url = endpoint + '/reservation?key=' + first.key;
  assert.equal((await call('GET', url)).json.played, null);
  const input = { sessionId: 'agenda-closed-before-play', planKey: first.key, minutes: 38, playedAt: '2031-07-04T20:06:00Z' };
  const result = await call('POST', endpoint + '/sessions', input);
  assert.equal(result.status, 201);
  assert.deepEqual(result.json.session.planned, { key: first.key, start: '2031-07-04T20:00:00.000Z', minutes: 45 });
  assert.equal(result.json.agendaQueued, undefined);
  assert.equal((await callMcp('gamer_log_session', { id, ...input })).created, false);
  const saved = (await call('GET', url)).json;
  assert.equal(saved.reservation.sessionId, input.sessionId);
  assert.equal(saved.played.minutes, 38);
  assert.deepEqual((await call('GET', endpoint + '/reservation?key=' + other.key)).json.reservation, other);
  assert.equal(hub.calls.filter((entry) => entry.tool === 'agenda_put_milestone').length, 1);
});

test('a session keeps distinct replays and updates the same replay in place', async () => {
  const { id, tvdbId } = game;
  const endpoint = '/api/games/' + tvdbId;
  await call('PUT', endpoint + '/play-plan', { plan: { start: '2031-06-02T18:00:00Z', minutes: 45 } });
  const { key } = (await call('GET', endpoint + '/reservation')).json.reservation;
  const sessionId = 'multiple-replays';
  await call('POST', endpoint + '/sessions', { sessionId, planKey: key, minutes: 37, playedAt: '2031-06-02T18:03:00Z' });
  const played = (await call('GET', endpoint + '/reservation?key=' + key)).json.played;
  const session = { uri: played.uri, locator: 'turns', revision: 'before' };
  const first = { uri: 'hoard://silver/battle/fictional-battle', locator: 'opening', revision: '1' };
  const second = { ...first, locator: 'finale' };
  const deliver = (request_id, replay, turns) => callMcp('attach_game_replay', {
    v: 1, request_id, flow_id: sessionId, origin: replay, scope: { sphere: 'personal' },
    project: { uri: 'hoard://atlas/project/fictional', revision: '1' }, payload: { session, replay, turns },
  });
  await deliver('replay-first', first, []);
  await deliver('replay-second', second, []);
  const updated = { ...first, revision: '2' };
  const turns = [{ index: 4, source: { ...updated, locator: 'turn:4' } }];
  const done = await deliver('replay-updated', updated, turns);
  assert.equal(done.status, 'done');
  assert.equal(done.result.uri, session.uri);
  assert.equal(done.result.locator, session.locator);
  assert.deepEqual(await deliver('replay-updated', updated, turns), done);
  const expected = [{ ref: updated, turns, origin: updated }, { ref: second, turns: [], origin: second }];
  const view = (await call('GET', endpoint + '/reservation?key=' + key)).json.played;
  assert.deepEqual(view.replays, expected);
  assert.deepEqual(view.replay, expected[0]);
  const params = new URLSearchParams({ game: id, session: sessionId });
  assert.deepEqual((await call('GET', '/api/sessions/entry?' + params)).json.replays, expected);
  assert.deepEqual((await callMcp('gamer_session', { id, sessionId })).replays, expected);
  const { Library } = await import('../mcp/library.mjs');
  const backup = path.join(root, 'multiple-replays.json');
  const restored = new Library(path.join(root, 'replay-restore.json'));
  await made.library.exportTo(backup);
  await restored.importFrom(backup);
  const archived = (await restored.games()).flatMap((row) => row.sessions ?? []).find((row) => row.sessionId === sessionId);
  assert.deepEqual(archived.replays, expected);
});

test('family sends use the shared envelope and preserve each confirmed destination', async () => {
  const { id, tvdbId } = game;
  const endpoint = '/api/games/' + tvdbId;
  const agendaRef = { uri: 'hoard://people/reminder/fictional', locator: 'start', revision: '1' };
  const playable = { uri: 'hoard://silver/battle/fictional', locator: 'play', revision: '1' };
  const shipment = { uri: 'hoard://hermes/shipment/fictional', revision: '3' };
  const reply = (result) => (args) => ({ status: 'done', request_id: args.request_id, result, outputs: [], details: {} });
  hub.tools.atlas_projects = () => ({ projects: [{ id: 'fictional', name: 'Fictional project', sphere: 'personal', revision: '1' }] });
  hub.tools.agenda_put_milestone = reply(agendaRef);
  hub.tools.prepare_game_session = reply(playable);
  hub.tools.track_purchase_lines = reply(shipment);
  const projects = (await call('GET', '/api/play-projects')).json.projects;
  const context = { project: projects[0].ref, scope: projects[0].scope };
  await call('PUT', endpoint + '/play-plan', { plan: { start: '2032-04-04T20:00:00Z', minutes: 45 } });
  const first = await call('POST', endpoint + '/family-actions', { action: 'agenda', ...context });
  assert.deepEqual(first.json.result, agendaRef);
  const replayed = await callMcp('gamer_send_family_action', { id, action: 'agenda', ...context });
  assert.equal(first.json.request_id, replayed.request_id);
  await call('PUT', endpoint + '/play-plan', { plan: { start: '2032-04-05T20:00:00Z', minutes: 45 } });
  const moved = await call('POST', endpoint + '/family-actions', { action: 'agenda', ...context });
  assert.notEqual(moved.json.request_id, first.json.request_id);
  assert.deepEqual(moved.json.result, agendaRef);
  assert.deepEqual((await call('POST', endpoint + '/family-actions', { action: 'prepare', ...context, format: 'singles' })).json.result, playable);
  assert.deepEqual((await callMcp('gamer_send_family_action', { id, action: 'purchase', ...context, orderRef: 'fictional-order', currency: 'EUR' })).result, shipment);
  const agenda = hub.calls.filter((row) => row.tool === 'agenda_put_milestone');
  assert.equal(agenda[0].arguments.payload.key, agenda.at(-1).arguments.payload.key);
  assert.equal(agenda[0].arguments.origin.uri, agenda.at(-1).arguments.origin.uri);
  assert.equal(agenda.at(-1).arguments.payload.start, '2032-04-05T20:00:00.000Z');
  const line = hub.calls.find((row) => row.tool === 'track_purchase_lines').arguments.payload.lines[0];
  assert.deepEqual(line, { line_id: id, item: { uri: game.familyUri, revision: line.item.revision }, quantity: 1, unit: 'unit' });
  assert.deepEqual((await call('GET', endpoint + '/family-actions')).json.outputs.map((entry) => entry.result), [agendaRef, playable, shipment]);
});

test('closing a reservation preserves it with its own session after planning another', async () => {
  const { id, tvdbId } = game;
  const endpoint = '/api/games/' + tvdbId;
  const change = async (plan) => (await call('PUT', endpoint + '/play-plan', { plan })).json;
  const read = async () => (await call('GET', endpoint + '/reservation')).json;
  await change(null);
  await change({ start: '2033-06-02T18:00:00Z', minutes: 45 });
  const first = (await read()).reservation;
  await call('POST', endpoint + '/sessions', {
    sessionId: 'historical-play-test', planKey: first.key, minutes: 39, playedAt: '2033-06-02T18:05:00Z',
  });
  await change({ start: '2033-06-03T19:00:00Z', minutes: 30 });
  const cancelled = (await read()).reservation;
  await change(null);
  await change({ start: '2033-06-04T20:00:00Z', minutes: 60 });
  const current = await read();
  const prior = await callMcp('gamer_reservation', { id, key: first.key });
  assert.equal(prior.reservation.start, first.start);
  assert.equal(prior.reservation.state, 'done');
  assert.equal(prior.played.sessionId, 'historical-play-test');
  assert.deepEqual(current.history.filter((row) => [cancelled.key, first.key].includes(row.key)).map((row) => row.state), ['cancelled', 'done']);
  assert.equal((await call('GET', endpoint + '/reservation?key=unknown')).json.reservation, null);
  const { Library, reservationView } = await import('../mcp/library.mjs');
  const backup = new Library(path.join(root, 'reservation-history-backup', 'library.json'));
  await backup.importData((await call('GET', '/api/export')).json);
  const restored = await backup.find(id);
  assert.equal(reservationView(restored, cancelled.key).reservation.state, 'cancelled');
  delete restored.reservationHistory;
  assert.equal(reservationView(restored, first.key).played.sessionId, 'historical-play-test');
});

test('a late family edit and an exact link target the archived reservation', async () => {
  const { id, tvdbId } = game;
  const endpoint = '/api/games/' + tvdbId;
  const change = (plan) => call('PUT', endpoint + '/play-plan', { plan });
  await change(null);
  await change({ start: '2034-05-01T18:00:00Z', minutes: 45 });
  const first = (await call('GET', endpoint + '/reservation')).json.reservation;
  await change(null);
  await change({ start: '2034-05-03T19:00:00Z', minutes: 55 });
  const next = (await call('GET', endpoint + '/reservation')).json.reservation;
  const original = { uri: 'hoard://gamerhoard/plan/' + encodeURIComponent(id), locator: first.key, revision: first.revision };
  const origin = { uri: 'hoard://people/reminder/archived-test', revision: '2' };
  const args = { v: 1, request_id: 'incoming-archived-plan', flow_id: 'archived-game', origin, scope: { sphere: 'personal' },
    project: { uri: 'hoard://atlas/project/fictional', revision: '1' },
    payload: { start: '2034-05-02T18:00:00Z', key: first.key, original, state: 'planned' } };
  const result = await callMcp('agenda_apply_change', args);
  assert.equal(result.status, 'done');
  assert.equal(result.result.uri, original.uri);
  assert.equal(result.result.locator, original.locator);
  assert.notEqual(result.result.revision, original.revision);
  assert.deepEqual((await call('GET', endpoint + '/reservation')).json.reservation, next);
  const old = (await call('GET', endpoint + '/reservation?key=' + first.key)).json;
  assert.equal(old.familyUri, original.uri + '#' + first.key);
  assert.equal(old.reservation.start, '2034-05-02T18:00:00.000Z');
  const agenda = (await call('GET', '/api/family/agenda?from=2034-05-02&to=2034-05-03')).json.items;
  assert.equal(agenda.length, 2);
  assert.equal((await call('GET', new URL(agenda[0].url).pathname + new URL(agenda[0].url).search)).location,
    '/show/' + tvdbId + '?family=game&section=plan&reservation=' + first.key);
  const logged = await call('POST', endpoint + '/sessions', {
    sessionId: 'historical-reopened-test', planKey: first.key, minutes: 22, playedAt: '2034-05-02T18:05:00Z',
  });
  assert.equal(logged.status, 201);
  assert.equal((await call('GET', endpoint + '/reservation?key=' + first.key)).json.played.sessionId, 'historical-reopened-test');
  assert.deepEqual((await call('GET', endpoint + '/reservation')).json.reservation, next);
});

test('a pending family send keeps its request and state in the game and library backup', async () => {
  const { id, tvdbId } = game;
  const endpoint = '/api/games/' + tvdbId;
  await call('PUT', endpoint + '/play-plan', { plan: { start: '2034-05-04T20:00:00Z', minutes: 45 } });
  hub.tools.prepare_game_session = (args) => ({ status: 'pending', request_id: args.request_id, job_id: 'invented-game' });
  const input = {
    action: 'prepare', format: 'fictional-two-player',
    project: { uri: 'hoard://atlas/project/fictional', revision: '1' }, scope: { sphere: 'personal' },
  };
  const sent = (await call('POST', endpoint + '/family-actions', input)).json;
  assert.equal(sent.status, 'pending');
  const output = (await callMcp('gamer_family_sends', { id })).deliveries.find((row) => row.requestId === sent.request_id);
  assert.equal(output.status, 'pending');
  assert.equal(output.format, input.format);
  assert.equal(output.jobId, 'invented-game');
  assert.deepEqual((await call('GET', endpoint + '/family-actions')).json.deliveries.find((row) => row.requestId === sent.request_id), output);
  const { Library } = await import('../mcp/library.mjs');
  const backup = new Library(path.join(root, 'family-delivery-backup', 'library.json'));
  await backup.importData((await call('GET', '/api/export')).json);
  const restored = (await backup.find(id)).familySends.find((entry) => entry.args.request_id === sent.request_id);
  assert.deepEqual(restored.args, hub.calls[0].arguments);
  assert.deepEqual(restored.response, sent);
});

test('delivery recovery reads the destination before resending an unchanged request', async () => {
  const { id, tvdbId } = game;
  const endpoint = '/api/games/' + tvdbId + '/family-actions';
  const baseArgs = { action: 'purchase', currency: 'EUR',
    project: { uri: 'hoard://atlas/project/fictional', revision: '1' }, scope: { sphere: 'personal' } };
  const received = new Map();
  const writes = new Map();
  hub.tools.track_purchase_lines = (args) => {
    const { request_id, payload } = args;
    const attempts = (writes.get(request_id) ?? 0) + 1;
    writes.set(request_id, attempts);
    const failure = { __error: { status: 502, error: 'invented lost reply' } };
    if (payload.order_ref === 'fictional-missing-order' && attempts === 1) return failure;
    const saved = { status: 'done', request_id, result: { uri: 'hoard://hermes/shipment/' + payload.order_ref, locator: 'lines', revision: '4' },
      outputs: [], details: {} };
    received.set(request_id, saved);
    return attempts === 1 ? failure : saved;
  };
  hub.tools.family_delivery_get = ({ request_id }) => received.get(request_id) ?? { status: 'missing', request_id };
  const lost = (await call('POST', endpoint, { ...baseArgs, orderRef: 'fictional-lost-order' })).json;
  assert.equal(lost.status, 'failed');
  const recovered = await callMcp('gamer_resume_family_action', { id, requestId: lost.request_id });
  assert.deepEqual(recovered, received.get(lost.request_id));
  assert.equal(writes.get(lost.request_id), 1);
  assert.deepEqual((await call('POST', endpoint + '/' + lost.request_id + '/resume', {})).json, recovered);
  const missing = (await call('POST', endpoint, { ...baseArgs, orderRef: 'fictional-missing-order' })).json;
  const retried = (await call('POST', endpoint + '/' + missing.request_id + '/resume', {})).json;
  assert.equal(retried.request_id, missing.request_id);
  assert.equal(retried.result.locator, 'lines');
  const calls = hub.calls.filter((row) => row.arguments.request_id === missing.request_id);
  assert.deepEqual(calls.map((row) => row.tool), ['track_purchase_lines', 'family_delivery_get', 'track_purchase_lines']);
  assert.deepEqual(calls[0].arguments, calls[2].arguments);
  const deliveries = (await call('GET', endpoint)).json.deliveries;
  assert.deepEqual(deliveries.find((row) => row.requestId === lost.request_id).result, recovered.result);
});

test('changing order quantity keeps the purchase line and destination identity', async () => {
  const { id, tvdbId } = game;
  const endpoint = '/api/games/' + tvdbId + '/family-actions';
  const ref = { uri: 'hoard://hermes/shipment/quantity-fiction', locator: 'purchase-lines', revision: '1' };
  hub.tools.track_purchase_lines = (args) => ({ status: 'done', request_id: args.request_id, result: ref, outputs: [], details: {} });
  const input = {
    action: 'purchase', currency: 'EUR', orderRef: 'fictional-quantity-order',
    project: { uri: 'hoard://atlas/project/fictional', revision: '1' }, scope: { sphere: 'personal' },
  };
  const first = (await call('POST', endpoint, { ...input, quantity: 3 })).json;
  const second = await callMcp('gamer_send_family_action', { id, ...input, quantity: 5 });
  assert.deepEqual(first.result, second.result);
  assert.notEqual(first.request_id, second.request_id);
  const calls = hub.calls.filter((row) => row.tool === 'track_purchase_lines');
  assert.deepEqual(calls.map((row) => row.arguments.payload.lines[0].line_id), [id, id]);
  assert.deepEqual(calls.map((row) => row.arguments.payload.lines[0].quantity), [3, 5]);
  const { deliveries } = (await call('GET', endpoint)).json;
  assert.equal(deliveries.find((row) => row.requestId === second.request_id).quantity, 5);
});

test('one multi-game dispatch keeps the same result and each quantity when recovered from another game', async () => {
  const { json: { game: first } } = await call('POST', '/api/games', { title: 'Fictional Bulk First' });
  const { json: { game: second } } = await call('POST', '/api/games', { title: 'Fictional Bulk Second' });
  const { json: { game: third } } = await call('POST', '/api/games', { title: 'Fictional Bulk Third' });
  const ref = { uri: 'hoard://hermes/shipment/fictional-bulk', locator: 'lines', revision: '2' };
  hub.tools.track_purchase_lines = (args) => ({ status: 'pending', request_id: args.request_id, job_id: 'invented-bulk-order' });
  hub.tools.family_delivery_get = ({ request_id }) => ({ status: 'done', request_id, result: ref });
  const input = {
    action: 'purchase', orderRef: 'fictional-bulk', currency: 'EUR', quantity: 3,
    project: { uri: 'hoard://atlas/project/fictional', revision: '1' }, scope: { sphere: 'personal' },
    additionalLines: [{ gameId: third.id, quantity: 2 }, { gameId: second.id, quantity: 5 }],
  };
  const pending = (await call('POST', '/api/games/' + first.tvdbId + '/family-actions', input)).json;
  assert.equal(pending.status, 'pending');
  const queue = (await call('GET', '/api/family-actions/pending')).json.deliveries;
  assert.equal(queue.filter((entry) => entry.requestId === pending.request_id).length, 1);
  const confirmed = await callMcp('gamer_resume_family_action', { id: second.id, requestId: pending.request_id });
  assert.deepEqual(confirmed.result, ref);
  const retry = await callMcp('gamer_send_family_action', { id: first.id, ...input, additionalLines: [...input.additionalLines].reverse() });
  assert.deepEqual(retry, confirmed);
  const writes = hub.calls.filter((entry) => entry.tool === 'track_purchase_lines');
  assert.equal(writes.length, 1);
  assert.deepEqual(Object.fromEntries(writes[0].arguments.payload.lines.map((line) => [line.line_id, line.quantity])),
    { [first.id]: 3, [second.id]: 5, [third.id]: 2 });
  const { orders } = await callMcp('gamer_tracked_purchases');
  const order = orders.find((row) => row.result.uri === ref.uri);
  assert.deepEqual(Object.fromEntries(order.lines.map((line) => [line.gameId, line.quantity])), { [first.id]: 3, [second.id]: 5, [third.id]: 2 });
  const { json: { deliveries } } = await call('GET', '/api/games/' + second.tvdbId + '/family-actions');
  assert.equal(deliveries.find((row) => row.requestId === pending.request_id).quantity, 5);
});

test('preparing another reservation reuses the saved format and project with the new reservation key', async () => {
  const { json: { game: chosen } } = await call('POST', '/api/games', { title: 'Fictional Rematch Game' });
  const endpoint = '/api/games/' + chosen.tvdbId;
  for (const [index, day] of [2, 3].entries()) {
    await call('PUT', endpoint + '/play-plan', {
      create: Boolean(index), plan: { start: '2039-10-0' + day + 'T20:00:00Z', minutes: 45 },
    });
  }
  const [first, second] = (await call('GET', endpoint + '/reservation')).json.scheduled;
  hub.tools.prepare_game_session = (args) => ({ status: 'done', request_id: args.request_id, result: {
    uri: 'hoard://silver/battle/fictional-' + args.payload.session_key, locator: args.payload.format, revision: '1',
  } });
  const project = { uri: 'hoard://atlas/project/fictional-rematch', revision: '2' };
  const scope = { sphere: 'personal', project: 'fictional-rematch' };
  const initial = (await call('POST', endpoint + '/family-actions', {
    action: 'prepare', reservationKey: first.key, format: 'invented-singles', project, scope,
  })).json;
  const input = { action: 'prepare', reservationKey: second.key, reusePreparation: true };
  const repeated = await callMcp('gamer_send_family_action', { id: chosen.id, ...input });
  assert.equal(repeated.status, 'done');
  assert.notEqual(repeated.result.uri, initial.result.uri);
  assert.deepEqual((await call('POST', endpoint + '/family-actions', input)).json, repeated);
  const sent = hub.calls.filter((entry) => entry.tool === 'prepare_game_session').map((entry) => entry.arguments);
  assert.deepEqual(sent.map((entry) => entry.payload.session_key), [first.key, second.key]);
  assert.equal(sent[1].payload.format, 'invented-singles');
  assert.deepEqual(sent[1].project, project);
  assert.deepEqual(sent[1].scope, scope);
  assert.deepEqual((await call('GET', endpoint + '/family-actions')).json.lastPreparation, { format: 'invented-singles' });
});

test('adding several play dates preserves existing reservations and is safe to repeat', async () => {
  const { json: { game: chosen } } = await call('POST', '/api/games', { title: 'Fictional Weekly Game' });
  const endpoint = '/api/games/' + chosen.tvdbId;
  const first = { start: '2039-10-02T20:00:00.000Z', minutes: 25 };
  const second = { start: '2039-10-09T20:00:00.000Z', minutes: 45 };
  await call('PUT', endpoint + '/play-plan', { plan: first });
  const { key } = (await call('GET', endpoint + '/reservation')).json.reservation;
  const plans = [{ ...first, minutes: 45 }, second];
  assert.deepEqual(await callMcp('gamer_add_play_plans', { id: chosen.id, plans }), { created: 1 });
  assert.deepEqual((await call('POST', endpoint + '/play-plan/series', { plans })).json, { created: 0 });
  const { scheduled } = (await call('GET', endpoint + '/reservation')).json;
  assert.equal(scheduled.length, 2);
  assert.equal(scheduled[0].key, key);
  assert.equal(scheduled[0].minutes, first.minutes);
  assert.equal(scheduled[1].start, second.start);
  assert.equal(scheduled[1].minutes, second.minutes);
});

test('sending upcoming reservations returns one appointment per date and preserves confirmations on retry', async () => {
  const { json: { game: chosen } } = await call('POST', '/api/games', { title: 'Fictional Agenda Series Game' });
  const endpoint = '/api/games/' + chosen.tvdbId;
  await call('POST', endpoint + '/play-plan/series', {
    plans: [2, 9].map((day) => ({ start: '2039-10-0' + day + 'T20:00:00Z', minutes: 45 })),
  });
  const [first, second] = (await call('GET', endpoint + '/reservation')).json.scheduled;
  const deliveries = new Map();
  hub.tools.agenda_put_milestone = (args) => {
    const response = { status: 'done', request_id: args.request_id, result: {
      uri: 'hoard://people/reminder/fictional-' + args.payload.key, locator: 'start', revision: '1',
    } };
    deliveries.set(args.request_id, response);
    return args.payload.key === second.key ? { status: 'pending', request_id: args.request_id } : response;
  };
  hub.tools.family_delivery_get = ({ request_id }) => deliveries.get(request_id);
  const input = { project: { uri: 'hoard://atlas/project/fictional', revision: '1' }, scope: { sphere: 'personal' } };
  const path = endpoint + '/family-actions/scheduled-agenda';
  const sent = (await call('POST', path, input)).json.deliveries;
  assert.deepEqual(sent.map((row) => [row.reservationKey, row.status]), [[first.key, 'done'], [second.key, 'pending']]);
  const resumed = (await callMcp('gamer_send_scheduled_agenda', { id: chosen.id, ...input })).deliveries;
  assert.deepEqual(resumed.map((row) => row.status), ['done', 'done']);
  assert.deepEqual(resumed[0].result, sent[0].result);
  assert.notEqual(resumed[0].result.uri, resumed[1].result.uri);
  assert.equal(hub.calls.filter((row) => row.tool === 'agenda_put_milestone').length, 2);
});

test('the home game list associates the saved appointment with its scheduled reservation', async () => {
  const title = 'Fictional Home Appointment Game';
  const { json: { game: chosen } } = await call('POST', '/api/games', { title });
  const endpoint = '/api/games/' + chosen.tvdbId;
  await call('POST', endpoint + '/play-plan/series', {
    plans: [2, 9].map((day) => ({ start: '2039-10-0' + day + 'T20:00:00Z', minutes: 45 })),
  });
  const [, second] = (await call('GET', endpoint + '/reservation')).json.scheduled;
  const ref = { uri: 'hoard://people/reminder/fictional-home', locator: 'start', revision: '2' };
  hub.tools.agenda_put_milestone = (args) => ({ status: 'done', request_id: args.request_id, result: ref });
  const sent = await call('POST', endpoint + '/family-actions', {
    action: 'agenda', reservationKey: second.key,
    project: { uri: 'hoard://atlas/project/fictional', revision: '1' }, scope: { sphere: 'personal' },
  });
  assert.equal(sent.json.status, 'done');
  const { json: { games } } = await call('GET', '/api/games?query=' + encodeURIComponent(title));
  assert.deepEqual(games[0].agendaPlans, { [second.key]: ref });
});

test('the game list exposes confirmed preparations by scheduled reservation', async () => {
  const title = 'Fictional Schedule Game';
  const { json: { game: chosen } } = await call('POST', '/api/games', { title });
  const endpoint = '/api/games/' + chosen.tvdbId;
  for (const [index, day] of [2, 3].entries()) {
    await call('PUT', endpoint + '/play-plan', {
      create: Boolean(index), plan: { start: '2039-10-0' + day + 'T20:00:00Z', minutes: 45 },
    });
  }
  const [first, second] = (await call('GET', endpoint + '/reservation')).json.scheduled;
  const ref = { uri: 'hoard://silver/battle/fictional-schedule', locator: 'singles', revision: '1' };
  hub.tools.prepare_game_session = (args) => ({ status: 'done', request_id: args.request_id, result: ref });
  const { json: sent } = await call('POST', endpoint + '/family-actions', {
    action: 'prepare', reservationKey: second.key, format: 'singles',
    project: { uri: 'hoard://atlas/project/fictional', revision: '1' }, scope: { sphere: 'personal' },
  });
  assert.equal(sent.status, 'done');

  const { json: { games } } = await call('GET', '/api/games?query=' + encodeURIComponent(title));
  assert.equal(games[0].reservation.key, first.key);
  assert.deepEqual(games[0].preparedPlans, { [second.key]: ref });
});

test('the diary links to the logged reservation preparation after a later preparation', async () => {
  const { json: { game: chosen } } = await call('POST', '/api/games', { title: 'Fictional Prepared Journal Game' });
  const endpoint = '/api/games/' + chosen.tvdbId;
  const project = { uri: 'hoard://atlas/project/fictional', revision: '1' };
  const scope = { sphere: 'personal' };
  hub.tools.prepare_game_session = (args) => ({ status: 'done', request_id: args.request_id, result: {
    uri: 'hoard://silver/battle/fictional-' + args.payload.session_key, locator: args.payload.format, revision: '1',
  } });
  let original;
  for (const [index, day] of [2, 3].entries()) {
    const start = '2039-10-0' + day + 'T20:00:00.000Z';
    await call('PUT', endpoint + '/play-plan', { create: Boolean(index), plan: { start, minutes: 45 } });
    const plan = (await call('GET', endpoint + '/reservation')).json.scheduled.find((row) => row.start === start);
    const { json: sent } = await call('POST', endpoint + '/family-actions', {
      action: 'prepare', reservationKey: plan.key, format: 'fictional-' + day, project, scope,
    });
    assert.equal(sent.status, 'done');
    if (index === 0) {
      original = sent.result;
      const logged = await call('POST', endpoint + '/sessions', {
        sessionId: 'original-prepared-game', planKey: plan.key, minutes: 30, playedAt: start,
      });
      assert.equal(logged.status, 201);
    }
  }

  const query = new URLSearchParams({ game: chosen.id, session: 'original-prepared-game' });
  assert.deepEqual((await call('GET', '/api/sessions/entry?' + query)).json.prepared, original);
  assert.deepEqual((await call('GET', '/api/sessions?' + query)).json.sessions[0].prepared, original);
  assert.deepEqual((await callMcp('gamer_sessions', { id: chosen.id })).sessions[0].prepared, original);
});

test('a tracked order opens with its own stable family address', async () => {
  const { json: { game: bought } } = await call('POST', '/api/games', { title: 'Fictional Linked Parcel' });
  const ref = { uri: 'hoard://hermes/shipment/fictional-linked-parcel', locator: 'lines', revision: '1' };
  hub.tools.track_purchase_lines = (args) => ({ status: 'done', request_id: args.request_id, result: ref });
  const input = {
    action: 'purchase', orderRef: 'fictional-linked-parcel', currency: 'EUR', quantity: 2,
    project: { uri: 'hoard://atlas/project/fictional', revision: '1' }, scope: { sphere: 'personal' },
  };
  await call('POST', '/api/games/' + bought.tvdbId + '/family-actions', input);
  const { orders } = await callMcp('gamer_tracked_purchases');
  const { id, familyUri } = orders.find((order) => order.result.uri === ref.uri);
  assert.equal(familyUri, 'hoard://gamerhoard/purchase/' + id);
  await call('POST', '/api/games/' + bought.tvdbId + '/family-actions', { ...input, quantity: 5 });
  const exact = (await call('GET', '/api/purchases/tracked/' + id)).json.order;
  assert.equal(exact.familyUri, familyUri);
  assert.equal(exact.lines[0].quantity, 5);
  assert.deepEqual((await callMcp('gamer_tracked_order', { id })).order, exact);
  const opened = await call('GET', '/open/purchase/' + id);
  assert.equal(opened.status, 302);
  assert.equal(opened.location, '/wishlist?view=purchases&order=' + id);
});

test('publishing a tracked order uses its exact address and the last checked receipt', async () => {
  const { json: { game: bought } } = await call('POST', '/api/games', { title: 'Fictional Published Parcel' });
  const result = { uri: 'hoard://hermes/shipment/fictional-published-parcel', locator: 'lines', revision: '1' };
  hub.tools.track_purchase_lines = (args) => ({ status: 'done', request_id: args.request_id, result });
  await call('POST', '/api/games/' + bought.tvdbId + '/family-actions', {
    action: 'purchase', orderRef: 'fictional-published-parcel', currency: 'EUR', quantity: 3,
    project: { uri: 'hoard://atlas/project/fictional', revision: '1' }, scope: { sphere: 'personal' },
  });
  const { orders } = await callMcp('gamer_tracked_purchases');
  const order = orders.find((row) => row.result.uri === result.uri);
  hub.tools.shipment_purchase_lines = () => ({ order: { lines: [{ line_id: bought.id, quantity: 3, received: 1, pending: 2 }] } });
  const receipt = await callMcp('gamer_order_receipt', { orderKey: order.key });
  const items = [];
  hub.tools.mopple_remember = ({ item }) => {
    items.push(item);
    return { uri: item.uri };
  };
  const fromRest = await call('POST', '/api/purchases/tracked/' + order.id + '/memory', { language: 'es', requestId: 'published-rest' });
  const fromMcp = await callMcp('gamer_publish_order', { id: order.id, language: 'en', requestId: 'published-mcp' });
  assert.deepEqual(fromRest.json, { ok: true, uri: order.familyUri });
  assert.deepEqual(fromMcp, fromRest.json);
  assert.deepEqual(items.map((item) => item.title), ['Pedido · fictional-published-parcel', 'Order · fictional-published-parcel']);
  const { kind, meta } = items[0];
  assert.equal(kind, 'purchase');
  assert.deepEqual(meta, {
    order_ref: 'fictional-published-parcel', currency: 'EUR', shipment: result, checked_at: receipt.checkedAt,
    games: [{ uri: gameUri(bought.id), title: bought.title, quantity: 3, received: 1, pending: 2 }],
  });
  assert.equal(hub.calls.filter((entry) => entry.tool === 'shipment_purchase_lines').length, 1);
});

test('tracked purchases lists the latest confirmed quantity for each order regardless of wishes', async () => {
  const { json: { game: bought } } = await call('POST', '/api/games', { title: 'Fictional Parcel Game' });
  const { json: { game: another } } = await call('POST', '/api/games', { title: 'Fictional Second Parcel' });
  const project = { uri: 'hoard://atlas/project/fictional', revision: '1' };
  const scope = { sphere: 'personal' };
  hub.tools.track_purchase_lines = (args) => args.payload.order_ref === 'unconfirmed-parcel'
    ? { status: 'pending', request_id: args.request_id, job_id: 'invented-parcel' }
    : { status: 'done', request_id: args.request_id,
      result: { uri: 'hoard://hermes/shipment/' + args.payload.order_ref, locator: 'lines', revision: '2' } };
  const send = async (target, orderRef, quantity) => (await call('POST', '/api/games/' + target.tvdbId + '/family-actions', {
    action: 'purchase', orderRef, currency: 'EUR', quantity, project, scope,
  })).json;
  await call('PUT', '/api/games/' + bought.tvdbId + '/wish', { wish: { targetPrice: 18, currency: 'EUR' } });
  await send(bought, 'unit-parcel', 2);
  const updated = await send(bought, 'unit-parcel', 5);
  await send(another, 'other-parcel', 3);
  await send(another, 'unconfirmed-parcel', 8);
  await call('PUT', '/api/games/' + bought.tvdbId + '/wish', { wish: null });
  const { json: { purchases } } = await call('GET', '/api/purchases/tracked');
  const self = purchases.filter((row) => row.gameId === bought.id);
  assert.equal(self.length, 1);
  assert.equal(self[0].quantity, 5);
  assert.equal(self[0].orderRef, 'unit-parcel');
  assert.equal(self[0].requestId, updated.request_id);
  assert.deepEqual(self[0].result, updated.result);
  assert.deepEqual(purchases.filter((row) => row.gameId === another.id).map((row) => row.orderRef), ['other-parcel']);
  const { purchases: agent } = await callMcp('gamer_tracked_purchases');
  const { tvdbId, ...withoutWebId } = self[0];
  assert.equal(tvdbId, bought.tvdbId);
  assert.deepEqual(agent.find((row) => row.gameId === bought.id), withoutWebId);
});

test('tracked purchases groups lines only when the confirmed shipment and currency match', async () => {
  const uri = 'hoard://hermes/shipment/fictional-combined';
  const orderRef = 'fictional-combined-reference';
  const output = (currency, destination = uri) => ({
    key: 'purchase:' + currency + ':' + orderRef, action: 'purchase', orderRef,
    result: { uri: destination, revision: '1', locator: 'lines' },
  });
  const imported = await call('POST', '/api/import', { format: 'gamerhoard-library', version: 1, games: [
    { title: 'Fictional Combined First', rawgId: 584991, familyOutputs: [output('EUR'), output('USD')] },
    { title: 'Fictional Combined Second', rawgId: 584992, familyOutputs: [output('EUR')] },
    { title: 'Fictional Separate Parcel', rawgId: 584993, familyOutputs: [output('EUR', uri + '-separate')] },
  ] });
  assert.equal(imported.status, 200);
  const checkGroups = ({ orders }) => {
    const matches = orders.filter((order) => order.orderRef === orderRef);
    assert.equal(matches.length, 3);
    const eur = matches.find((order) => order.currency === 'EUR' && order.result.uri === uri);
    assert.deepEqual(eur.lines.map((line) => line.title).sort(), ['Fictional Combined First', 'Fictional Combined Second']);
    assert.equal(matches.find((order) => order.currency === 'USD').lines.length, 1);
    assert.equal(matches.find((order) => order.result.uri === uri + '-separate').lines.length, 1);
  };
  checkGroups((await call('GET', '/api/purchases/tracked')).json);
  checkGroups(await callMcp('gamer_tracked_purchases'));
});

test('a grouped receipt reads one shipment and returns only its tracked game lines', async () => {
  const uri = 'hoard://hermes/shipment/fictional-grouped-receipt';
  const result = { uri, revision: '1', locator: 'lines' };
  const output = { action: 'purchase', key: 'purchase:EUR:grouped-receipt', orderRef: 'grouped-receipt', result };
  const imported = await call('POST', '/api/import', { format: 'gamerhoard-library', version: 1, games: [
    { title: 'Fictional Receipt First', rawgId: 585001, familyOutputs: [output] },
    { title: 'Fictional Receipt Second', rawgId: 585002, familyOutputs: [output] },
  ] });
  assert.equal(imported.status, 200);
  const { json: { orders } } = await call('GET', '/api/purchases/tracked');
  const order = orders.find((row) => row.result.uri === uri);
  const first = order.lines.find((line) => line.tvdbId === 585001);
  const second = order.lines.find((line) => line.tvdbId === 585002);
  hub.tools.shipment_purchase_lines = ({ shipment }) => {
    assert.equal(shipment, 'fictional-grouped-receipt');
    return { order: { lines: [
      { line_id: first.gameId, quantity: 3, received: 2, pending: 1 },
      { line_id: 'invented-second-line', item: { uri: gameUri(second.gameId) }, quantity: 5, received: 1, pending: 4 },
      { line_id: 'unrelated-item', quantity: 90, received: 12, pending: 78 },
    ] } };
  };
  const { json: { checkedAt, ...found } } = await call('GET', '/api/purchases/receipt?' + new URLSearchParams({ order: order.key }));
  assert.ok(Number.isFinite(Date.parse(checkedAt)));
  assert.deepEqual(found, { ok: true, result, lines: [
    { lineId: first.gameId, gameId: first.gameId, title: first.title, quantity: 3, received: 2, pending: 1 },
    { lineId: 'invented-second-line', gameId: second.gameId, title: second.title, quantity: 5, received: 1, pending: 4 },
  ] });
  assert.equal(hub.calls.filter((entry) => entry.tool === 'shipment_purchase_lines').length, 1);
  const { checkedAt: agentCheckedAt, ...agent } = await callMcp('gamer_order_receipt', { orderKey: order.key });
  assert.ok(agentCheckedAt >= checkedAt);
  assert.deepEqual(agent, found);
  assert.equal(hub.calls.filter((entry) => entry.tool === 'shipment_purchase_lines').length, 2);
});

test('the tracked list keeps the last receipt through a failed provider check', async () => {
  const result = { uri: 'hoard://hermes/shipment/fictional-stored-receipt', revision: '1' };
  await call('POST', '/api/import', { format: 'gamerhoard-library', version: 1, games: [{
    title: 'Fictional Stored Receipt', rawgId: 585005, familyOutputs: [{
      action: 'purchase', key: 'purchase:EUR:stored-receipt', orderRef: 'stored-receipt', result,
    }],
  }] });
  const findOrder = ({ orders }) => orders.find((row) => row.result.uri === result.uri);
  const order = findOrder((await call('GET', '/api/purchases/tracked')).json);
  assert.equal(order.receipt, undefined);
  const gameId = order.lines[0].gameId;
  hub.tools.shipment_purchase_lines = () => ({ order: { lines: [{ line_id: gameId, quantity: 3, received: 1, pending: 2 }] } });
  const checked = await callMcp('gamer_order_receipt', { orderKey: order.key });
  assert.equal(checked.ok, true);
  const stored = { checkedAt: checked.checkedAt, lines: checked.lines };
  hub.tools.shipment_purchase_lines = () => ({ __error: { status: 503, error: 'invented provider unavailable' } });
  const failed = (await call('GET', '/api/purchases/receipt?' + new URLSearchParams({ order: order.key }))).json;
  assert.deepEqual(failed, { ok: false });
  assert.deepEqual(findOrder((await call('GET', '/api/purchases/tracked')).json).receipt, stored);
  assert.deepEqual(findOrder(await callMcp('gamer_tracked_purchases')).receipt, stored);
  assert.equal(hub.calls.filter((entry) => entry.tool === 'shipment_purchase_lines').length, 2);
});

test('refreshing visible receipts checks each shipment once and keeps successful results when one fails', async () => {
  const uri = (name) => 'hoard://hermes/shipment/' + name;
  const result = (name) => ({ uri: uri(name), revision: '1' });
  const output = (name, currency) => ({
    action: 'purchase', key: 'purchase:' + currency + ':' + name, orderRef: name, result: result(name),
  });
  await call('POST', '/api/import', { format: 'gamerhoard-library', version: 1, games: [
    { title: 'Fictional Batch First', rawgId: 585011, familyOutputs: [output('batch-multi', 'EUR'), output('batch-failed', 'EUR')] },
    { title: 'Fictional Batch Second', rawgId: 585012, familyOutputs: [output('batch-multi', 'USD'), output('batch-unselected', 'EUR')] },
  ] });
  const { json: { orders } } = await call('GET', '/api/purchases/tracked');
  const shared = orders.filter((order) => order.result.uri === uri('batch-multi'));
  const failed = orders.find((order) => order.result.uri === uri('batch-failed'));
  const untouched = orders.find((order) => order.result.uri === uri('batch-unselected'));
  const lines = shared.map((order) => ({ line_id: order.lines[0].gameId, quantity: 3, received: 2, pending: 1 }));
  hub.tools.shipment_purchase_lines = ({ shipment }) => shipment === 'batch-failed'
    ? { __error: { status: 503, error: 'invented provider unavailable' } }
    : { order: { lines } };
  const { json: { receipts } } = await call('POST', '/api/purchases/receipts', {
    orderKeys: [...shared.map((order) => order.key), failed.key, shared[0].key],
  });
  assert.equal(receipts.filter((entry) => entry.ok).length, 2);
  assert.deepEqual(receipts.find((entry) => entry.key === failed.key), { key: failed.key, ok: false });
  assert.equal(receipts.find((entry) => entry.key === shared[0].key).lines.length, 1);
  const queried = () => hub.calls.filter((entry) => entry.tool === 'shipment_purchase_lines').map((entry) => entry.arguments.shipment);
  assert.deepEqual(queried().sort(), ['batch-failed', 'batch-multi']);
  const { orders: stored } = await callMcp('gamer_tracked_purchases');
  assert.equal(stored.find((entry) => entry.key === shared[0].key).receipt.lines[0].pending, 1);
  assert.equal(stored.find((entry) => entry.key === untouched.key).receipt, undefined);
  const agent = await callMcp('gamer_refresh_order_receipts', { orderKeys: [shared[1].key] });
  assert.equal(agent.receipts[0].ok, true);
  assert.equal(agent.receipts[0].key, shared[1].key);
  assert.equal(queried().length, 3);
});

test('purchase progress reads partial receipts for the original game line', async () => {
  const { id, tvdbId } = game;
  const endpoint = '/api/games/' + tvdbId;
  const ref = { uri: 'hoard://hermes/shipment/fictional%3Aparcel', locator: 'purchase-lines', revision: '1' };
  hub.tools.track_purchase_lines = (args) => ({ status: 'done', request_id: args.request_id, result: ref, outputs: [], details: {} });
  await call('POST', endpoint + '/family-actions', {
    action: 'purchase', currency: 'EUR', orderRef: 'fictional-progress-order', quantity: 3,
    project: { uri: 'hoard://atlas/project/fictional', revision: '1' }, scope: { sphere: 'personal' },
  });
  let received = 1;
  hub.tools.shipment_purchase_lines = ({ shipment }) => {
    assert.equal(shipment, 'fictional:parcel');
    return { order: { lines: [
      { line_id: id, quantity: 3, received, pending: 3 - received },
      { line_id: 'another-game', quantity: 5, received: 5, pending: 0 },
    ] } };
  };
  const partial = (await call('GET', endpoint + '/purchase-progress?shipment=' + encodeURIComponent(ref.uri))).json;
  assert.deepEqual(partial, { ok: true, lines: [{ lineId: id, quantity: 3, received: 1, pending: 2 }], result: ref });
  received = 3;
  const complete = await callMcp('gamer_purchase_progress', { id, shipment: ref.uri });
  assert.deepEqual(complete.lines, [{ lineId: id, quantity: 3, received: 3, pending: 0 }]);
});

test('additional reservations can be moved and cancelled independently', async () => {
  const { id, tvdbId } = game;
  const endpoint = '/api/games/' + tvdbId;
  await call('PUT', endpoint + '/play-plan', { plan: null });
  await call('PUT', endpoint + '/play-plan', { plan: { start: '2037-09-01T18:00:00Z', minutes: 45 } });
  const primary = (await call('GET', endpoint + '/reservation')).json.reservation;
  await callMcp('gamer_change_play_plan', { id, start: '2037-09-03T18:00:00Z', minutes: 60, create: true });
  const scheduled = (await call('GET', endpoint + '/reservation')).json.scheduled;
  const extra = scheduled.find((row) => row.start === '2037-09-03T18:00:00.000Z');
  assert.ok(extra.key && extra.key !== primary.key);
  await call('PUT', endpoint + '/play-plan', { key: extra.key, plan: { start: '2037-09-04T19:00:00Z', minutes: 50 } });
  const read = async () => (await call('GET', endpoint + '/reservation?key=' + extra.key)).json;
  assert.equal((await read()).plan.start, '2037-09-04T19:00:00.000Z');
  await callMcp('gamer_change_play_plan', { id, key: extra.key, remove: true });
  assert.equal((await read()).reservation.state, 'cancelled');
  assert.deepEqual((await call('GET', endpoint + '/reservation')).json.reservation, primary);
  const items = (await call('GET', '/api/family/agenda?from=2037-09-01&to=2037-09-05')).json.items;
  assert.equal(items.length, 1);
  assert.match(items[0].url, new RegExp(primary.key + '$'));
});

test('linked agenda updates queue alongside plan edits and reuse the confirmed appointment', async () => {
  const { id, tvdbId } = game;
  const endpoint = '/api/games/' + tvdbId;
  await call('PUT', endpoint + '/play-plan', { plan: { start: '2038-10-01T18:00:00Z', minutes: 45 } });
  const primary = (await call('GET', endpoint + '/reservation')).json.reservation;
  const ref = { uri: 'hoard://people/reminder/fictional-linked-slot', locator: 'start', revision: '1' };
  const writes = [];
  hub.tools.agenda_put_milestone = (args) => {
    writes.push(args);
    return args.payload.state === 'cancelled'
      ? { __error: { status: 503, error: 'invented outage' } }
      : { status: 'done', request_id: args.request_id, result: ref, outputs: [], details: {} };
  };
  const project = { uri: 'hoard://atlas/project/fictional', revision: '2' };
  const scope = { sphere: 'personal', project: 'fictional' };
  await call('POST', endpoint + '/family-actions', { action: 'agenda', project, scope });
  const rescheduled = (await call('PUT', endpoint + '/play-plan', {
    key: primary.key, plan: { start: '2038-10-03T19:00:00Z', minutes: 65 },
  })).json;
  assert.equal(rescheduled.agendaQueued, true);
  const cancelled = (await call('PUT', endpoint + '/play-plan', { key: primary.key, plan: null })).json;
  assert.deepEqual(cancelled, { plan: null, agendaQueued: true });
  const deliveries = (await call('GET', endpoint + '/family-actions')).json.deliveries.filter((row) => row.reservationKey === primary.key);
  assert.equal(deliveries.length, 3);
  assert.equal((await call('GET', endpoint + '/reservation')).json.reservation.state, 'cancelled');
  for (let attempt = 0; attempt < 30 && writes.length < 3; attempt++) {
    await new Promise((resolve) => setTimeout(resolve, 25));
  }
  assert.deepEqual(writes.map((row) => row.payload.state), ['planned', 'planned', 'cancelled']);
  assert.ok(writes.every((row) => row.origin.uri === writes[0].origin.uri && row.payload.key === primary.key));
  assert.deepEqual(writes[1].project, project);
  assert.deepEqual(writes[1].scope, scope);
  assert.equal(writes[1].payload.start, '2038-10-03T19:00:00.000Z');
  assert.equal(new Set(writes.map((row) => row.request_id)).size, 3);
  const stale = writes.at(-1);
  const change = await callMcp('agenda_apply_change', {
    v: 1, request_id: 'invented-agenda-reopen', flow_id: stale.flow_id, scope, project, origin: ref,
    payload: { original: stale.origin, key: primary.key, state: 'planned', start: '2038-10-04T20:00:00Z' },
  });
  assert.equal(change.status, 'done');
  hub.tools.family_delivery_get = ({ request_id }) => ({ status: 'missing', request_id });
  const result = await callMcp('gamer_resume_family_action', { id, requestId: stale.request_id });
  assert.equal(result.code, 'superseded');
  assert.equal(result.retryable, false);
  assert.equal(writes.length, 3);
});

test('linking a previously recorded session preserves the playtime and completes its reservation once', async () => {
  const added = await call('POST', '/api/games', { title: 'Fictional Linked Session' });
  const { id, tvdbId } = added.json.game;
  const endpoint = '/api/games/' + tvdbId;
  const original = { sessionId: 'logged-before-linking', minutes: 32, notes: 'Invented finishing notes', playedAt: '2039-10-25T18:12:00.000Z' };
  await call('POST', endpoint + '/sessions', original);
  const start = '2039-10-25T18:00:00.000Z';
  await call('PUT', endpoint + '/play-plan', { plan: { start, minutes: 50 } });
  const { key } = (await call('GET', endpoint + '/reservation')).json.reservation;
  const ref = { uri: 'hoard://people/reminder/fictional-linked-session', locator: 'start', revision: '1' };
  const writes = [];
  hub.tools.agenda_put_milestone = (args) => {
    writes.push(args);
    return { status: 'done', request_id: args.request_id, result: ref };
  };
  await call('POST', endpoint + '/family-actions', {
    action: 'agenda', reservationKey: key,
    project: { uri: 'hoard://atlas/project/fictional', revision: '1' }, scope: { sphere: 'personal' },
  });
  const input = { sessionId: original.sessionId, planKey: key };
  const res = await call('POST', endpoint + '/sessions', input);
  assert.equal(res.status, 201, res.text);
  const linked = res.json;
  assert.equal(linked.created, false);
  assert.equal(linked.agendaQueued, true);
  assert.equal(linked.playtimeMinutes, 32);
  assert.deepEqual(linked.session, { ...original, planned: { key, start, minutes: 50 } });
  const retried = await callMcp('gamer_log_session', { id, ...input });
  assert.deepEqual(retried.session, linked.session);
  assert.equal(retried.agendaQueued, undefined);
  const saved = (await call('GET', endpoint + '/reservation?key=' + key)).json;
  assert.equal(saved.reservation.sessionId, original.sessionId);
  assert.equal(saved.played.minutes, 32);
  assert.equal((await call('GET', endpoint + '/sessions')).json.total, 1);
  for (let attempt = 0; attempt < 30 && writes.length < 2; attempt++) {
    await new Promise((resolve) => setTimeout(resolve, 25));
  }
  assert.deepEqual(writes.map((row) => row.payload.state), ['planned', 'done']);
  assert.ok(writes.every((row) => row.payload.key === key && row.origin.uri === writes[0].origin.uri));
});

test('unlinking a played session reopens its appointment and preserves the recorded session', async () => {
  const { json: { game: chosen } } = await call('POST', '/api/games', { title: 'Fictional Released Reservation' });
  const endpoint = '/api/games/' + chosen.tvdbId;
  const start = '2039-10-25T18:00:00.000Z';
  await call('PUT', endpoint + '/play-plan', { plan: { start, minutes: 45 } });
  const { key } = (await call('GET', endpoint + '/reservation')).json.reservation;
  const project = { uri: 'hoard://atlas/project/fictional', revision: '1' };
  const scope = { sphere: 'personal' };
  const appointment = { uri: 'hoard://people/reminder/fictional-unlink', locator: 'start', revision: '1' };
  const writes = [];
  hub.tools.agenda_put_milestone = (args) => {
    writes.push(args.payload);
    return { status: 'done', request_id: args.request_id, result: appointment };
  };
  await call('POST', endpoint + '/family-actions', { action: 'agenda', reservationKey: key, project, scope });
  const played = { sessionId: 'fictional-unlinked-session', planKey: key, minutes: 27, playedAt: start, notes: 'Invented finishing notes' };
  assert.equal((await call('POST', endpoint + '/sessions', played)).status, 201);
  const query = new URLSearchParams({ game: chosen.id, session: played.sessionId });
  const path = '/api/sessions/entry?' + query;
  const entry = (await call('GET', path)).json;
  const replay = { uri: 'hoard://silver/battle/fictional-unlink', locator: 'replay', revision: '1' };
  const attached = await callMcp('attach_game_replay', {
    v: 1, request_id: 'invented-unlink-replay', flow_id: 'invented-unlink-replay', origin: replay, scope, project,
    payload: { session: { uri: entry.familyUri, revision: 'before' }, replay, turns: [] },
  });
  assert.equal(attached.status, 'done');

  const result = await call('DELETE', endpoint + '/reservation/' + key + '/session/' + played.sessionId);
  assert.equal(result.json.changed, true);
  assert.equal(result.json.agendaQueued, true);
  const retry = await callMcp('gamer_unlink_session_reservation', { id: chosen.id, key, sessionId: played.sessionId });
  assert.equal(retry.changed, false);
  const restored = (await call('GET', endpoint + '/reservation?key=' + key)).json;
  assert.equal(restored.reservation.state, 'planned');
  assert.equal(restored.reservation.sessionId, undefined);
  assert.deepEqual(restored.plan, { start, minutes: 45 });
  const { json: saved } = await call('GET', path);
  assert.equal(saved.familyUri, entry.familyUri);
  assert.equal(saved.notes, played.notes);
  assert.equal(saved.minutes, played.minutes);
  assert.equal(saved.playedAt, played.playedAt);
  assert.equal(saved.planned, undefined);
  assert.deepEqual(saved.replays[0].ref, replay);
  for (let attempt = 0; attempt < 30 && writes.length < 3; attempt++) {
    await new Promise((resolve) => setTimeout(resolve, 25));
  }
  assert.deepEqual(writes.map((row) => row.state), ['planned', 'done', 'planned']);
  assert.ok(writes.every((row) => row.key === key));
});

test('publishing a reservation keeps its exact address and refreshes the session and family links', async () => {
  const { json: { game: chosen } } = await call('POST', '/api/games', { title: 'Fictional Published Reservation' });
  const endpoint = '/api/games/' + chosen.tvdbId;
  await call('POST', endpoint + '/play-plan/series', {
    plans: [2, 9].map((day) => ({ start: '2039-10-0' + day + 'T20:00:00Z', minutes: 45 })),
  });
  const [, selected] = (await call('GET', endpoint + '/reservation')).json.scheduled;
  const path = endpoint + '/reservation/' + selected.key + '/memory';
  const captured = [];
  hub.tools.mopple_remember = ({ item }) => {
    captured.push(item);
    return { ok: true, item: { uri: item.uri } };
  };
  const initial = (await call('POST', path, { language: 'es' })).json;
  assert.equal(initial.ok, true);
  assert.match(initial.uri, /^hoard:\/\/gamerhoard\/reservation\/[\w-]+$/);
  assert.equal(captured[0].meta.state, 'planned');
  const open = await call('GET', new URL(initial.uri).pathname.replace('/reservation/', '/open/reservation/'));
  assert.equal(new URL(open.location, 'http://fixture').searchParams.get('reservation'), selected.key);

  const project = { uri: 'hoard://atlas/project/fictional', revision: '1' };
  const scope = { sphere: 'personal' };
  const prepared = { uri: 'hoard://silver/battle/fictional-published', locator: 'singles', revision: '1' };
  hub.tools.prepare_game_session = (args) => ({ status: 'done', request_id: args.request_id, result: prepared });
  await call('POST', endpoint + '/family-actions', { action: 'prepare', reservationKey: selected.key, format: 'singles', project, scope });
  const sessionId = 'fictional-published-session';
  await call('POST', endpoint + '/sessions', { sessionId, planKey: selected.key, minutes: 30, playedAt: selected.start });
  const { json: played } = await call('GET', '/api/sessions/entry?' + new URLSearchParams({ game: chosen.id, session: sessionId }));
  assert.deepEqual(await callMcp('gamer_publish_reservation', { id: chosen.id, key: selected.key, language: 'en' }), initial);
  assert.equal(captured.length, 2);
  assert.equal(captured[1].meta.state, 'done');
  assert.equal(captured[1].meta.session, played.familyUri);
  assert.deepEqual(captured[1].meta.prepared, prepared);
  assert.match(captured[1].text, /fictional-published#singles/);
});

test('filtering by replays counts matching sessions before paginating the diary', async () => {
  const added = await call('POST', '/api/games', { title: 'Fictional Replay Filter Game' });
  const { id, tvdbId } = added.json.game;
  for (const [index, day] of [1, 2, 3].entries()) {
    const sessionId = 'filter-replay-' + day;
    await call('POST', '/api/games/' + tvdbId + '/sessions', {
      sessionId, minutes: day * 10, notes: 'Invented derby session', playedAt: '2039-10-0' + day + 'T20:00:00Z',
    });
    if (index === 2) continue;
    const { json: session } = await call('GET', '/api/sessions/entry?' + new URLSearchParams({ game: id, session: sessionId }));
    const replay = { uri: 'hoard://silver/battle/invented-derby-' + day, locator: 'replay', revision: '1' };
    const response = await call('POST', '/api/agent/call', { name: 'attach_game_replay', arguments: {
      v: 1, request_id: sessionId, flow_id: sessionId, origin: replay, scope: { sphere: 'personal' },
      project: { uri: 'hoard://atlas/project/fictional', revision: '1' },
      payload: { session: { uri: session.familyUri, revision: 'before' }, replay, turns: [] },
    } });
    assert.equal(response.json.status, 'done');
  }
  const params = new URLSearchParams({ game: id, q: 'derby', withReplay: '1', offset: '0', limit: '1' });
  const { json: filtered } = await call('GET', '/api/sessions?' + params);
  assert.equal(filtered.total, 2);
  assert.equal(filtered.minutes, 30);
  assert.equal(filtered.nextOffset, 1);
  assert.deepEqual(filtered.sessions.map((session) => session.sessionId), ['filter-replay-2']);
  const recent = await callMcp('gamer_sessions', { id, query: 'derby', withReplay: true, from: '2039-10-02' });
  assert.equal(recent.total, 1);
  assert.equal(recent.sessions[0].sessionId, 'filter-replay-2');
});

test('recording a reserved session completes its confirmed family appointment once', async () => {
  const { id, tvdbId } = game;
  const endpoint = '/api/games/' + tvdbId;
  const start = '2039-10-25T18:00:00.000Z';
  await call('PUT', endpoint + '/play-plan', { create: true, plan: { start, minutes: 45 } });
  const plan = (await call('GET', endpoint + '/reservation')).json.scheduled.find((row) => row.start === start);
  const ref = { uri: 'hoard://people/reminder/fictional-played', locator: 'start', revision: '1' };
  const writes = [];
  hub.tools.agenda_put_milestone = (args) => {
    writes.push(args);
    return { status: 'done', request_id: args.request_id, result: ref, outputs: [], details: {} };
  };
  await call('POST', endpoint + '/family-actions', {
    action: 'agenda', reservationKey: plan.key,
    project: { uri: 'hoard://atlas/project/fictional', revision: '1' }, scope: { sphere: 'personal' },
  });
  const input = { id, sessionId: 'fictional-completed-agenda', planKey: plan.key, minutes: 39, playedAt: '2039-10-25T18:12:00Z' };
  const logged = (await call('POST', endpoint + '/sessions', input)).json;
  assert.equal(logged.agendaQueued, true);
  const retried = await callMcp('gamer_log_session', input);
  assert.equal(retried.created, false);
  assert.equal(retried.agendaQueued, undefined);
  for (let attempt = 0; attempt < 30 && writes.length < 2; attempt++) {
    await new Promise((resolve) => setTimeout(resolve, 25));
  }
  assert.deepEqual(writes.map((row) => row.payload.state), ['planned', 'done']);
  assert.ok(writes.every((row) => row.payload.key === plan.key && row.payload.start === start && row.origin.uri === writes[0].origin.uri));
  const result = (await call('GET', endpoint + '/reservation?key=' + plan.key)).json;
  assert.equal(result.reservation.state, 'done');
  assert.equal(result.played.minutes, 39);
});

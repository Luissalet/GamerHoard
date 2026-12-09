// The family pieces of the local web server: the open-by-URI pattern checked with the Hub's own resolver, the redirect
// to the game page, and «Related across the family» (title only, imposed scope, guard). The family memory is a
// stand-in hub; every game, note and number here is invented.
import { test, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const HUB = process.env.HOARD_HUB_DIR || path.resolve(ROOT, '..', 'Hoard Hub');
const manifest = JSON.parse(fs.readFileSync(path.join(ROOT, 'faustus-plugin.json'), 'utf8'));

// A stand-in hub: only the proxied tool calls; everything else is 404 (no app list, no /api/open).
const hub = { calls: [], tools: {} };
const hubServer = http.createServer((req, res) => {
  let raw = '';
  req.on('data', (c) => { raw += c; });
  req.on('end', () => {
    const send = (status, payload) => { res.writeHead(status, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(payload)); };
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
const { gameUri, gameIdOf, relatedQuery, RELATED_SCOPE } = await import('./family.mjs');
const { forget } = await import('./hoard-commons/fam-related.js');

const root = fs.mkdtempSync(path.join(os.tmpdir(), 'gamerhoard-family-'));
const dist = path.join(root, 'dist');
fs.mkdirSync(dist);
fs.writeFileSync(path.join(dist, 'index.html'), '<!doctype html><html><body><div id="root"></div></body></html>');
const made = createApp({ libraryPath: path.join(root, 'data', 'library.json'), dataDir: path.join(root, 'data'), distDir: dist, env: {} });
const SECRETS = ['Nota reservada', 'Sesion reservada', '321'];
const hit = (uri, title, extra = {}) => ({ uri, title, kind: 'note', snippet: `${title} sobre Zebraquark`, scope: { sphere: 'personal' }, ...extra });
const recalls = () => hub.calls.filter((c) => c.tool === 'mopple_recall');
let server, base, game;

const call = async (method, url, body) => {
  const res = await fetch(base + url, { method, redirect: 'manual', headers: body === undefined ? {} : { 'Content-Type': 'application/json' }, body: body === undefined ? undefined : JSON.stringify(body) });
  const text = await res.text();
  let json = null; try { json = JSON.parse(text); } catch { /* not json */ }
  return { status: res.status, json, text, location: res.headers.get('location') };
};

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
beforeEach(() => { forget(); hub.calls.length = 0; hub.tools = {}; });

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
  assert.deepEqual(manifest['x-family'].open, [{ uri: 'hoard://gamerhoard/game/{id}', path: '/open/game/{id}' }]);
  const cases = [['hoard://gamerhoard/game/g_1a2b', '/open/game/g_1a2b'], ['hoard://gamerhoard/game/steam%3A620', '/open/game/steam%3A620']];
  const answer = hubResolve(t, [...cases.map(([uri]) => [uri, null]), ['hoard://gamerhoard/session/s1', null]]);
  if (!answer) return;
  assert.deepEqual(answer.errors, []);
  assert.equal(answer.patterns, 1);
  cases.forEach(([uri, expected], i) => {
    assert.ok(answer.results[i].ok && answer.results[i].exact, uri);
    assert.equal(answer.results[i].url, `http://app.test${expected}`, uri);
  });
  assert.equal(answer.results[cases.length].exact, false);
});

test('/open/game/<id> redirects to the game page, by library id or by the page number; an unknown game opens the library', async () => {
  const page = `/show/${tvdbIdOf(game)}`;
  for (const id of [game.id, String(tvdbIdOf(game))]) {
    const r = await call('GET', `/open/game/${encodeURIComponent(id)}`);
    assert.deepEqual([r.status, r.location], [302, page], id);
  }
  const gone = await call('GET', '/open/game/nobody');
  assert.deepEqual([gone.status, gone.location], [302, '/']);
  // the page the redirect lands on is served by the app, and its route file exists
  assert.equal((await call('GET', page)).status, 200);
  assert.ok(fs.existsSync(path.join(ROOT, 'apps', 'mobile', 'app', 'show', '[id].tsx')));
});

test('the question about a game is only its URI, its title and the personal sphere', () => {
  const q = relatedQuery({ id: 'g 1', title: ' Zebraquark  Odyssey ', notes: 'Nota reservada', sessions: [{ notes: 'Sesion reservada', minutes: 321 }], rating: 4 });
  assert.deepEqual(q, { uri: 'hoard://gamerhoard/game/g%201', title: 'Zebraquark Odyssey', text: null, scope: { sphere: 'personal' } });
  assert.deepEqual({ ...RELATED_SCOPE }, { sphere: 'personal' });
  assert.equal(gameIdOf(gameUri("a b/c'd")), "a b/c'd");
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
  assert.deepEqual(args.scope, { sphere: 'personal' });
  const sent = JSON.stringify(hub.calls);
  for (const secret of SECRETS) assert.ok(!sent.includes(secret), `sent ${secret}`);
  assert.ok(!/reservad|PC\b/i.test(sent), 'a note, a session or the platform left the app');
  assert.deepEqual(r.json.items.map((i) => i.uri), ['hoard://links/link/7', 'hoard://links/link/8', 'hoard://darwin/source/3']);
  assert.deepEqual(r.json.apps.map((a) => [a.app, a.count]), [['links', 2], ['darwin', 1]]);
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
  const failed = await call('GET', `/api/family/related?game=${encodeURIComponent(game.id)}`);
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

test('the game page mounts <hoard-related> with the URI only, on the web with the local library', () => {
  const piece = fs.readFileSync(path.join(ROOT, 'apps', 'mobile', 'src', 'FamilyRelated.tsx'), 'utf8');
  assert.ok(piece.includes("const on = Platform.OS === 'web' && BACKEND === 'localapi';"));
  assert.ok(piece.includes("React.createElement(RELATED_TAG, { uri: gameUri(gameId), lang: String(lang || '').startsWith('es') ? 'es' : 'en', limit: '6' })"));
  assert.ok(!/title|notes|text-from/.test(piece.split('export function FamilyRelated')[1]), 'the element gets nothing but the URI');
  const page = fs.readFileSync(path.join(ROOT, 'apps', 'mobile', 'app', 'show', '[id].tsx'), 'utf8');
  assert.ok(page.includes("import { FamilyRelated } from '../../src/FamilyRelated';"));
  assert.ok(page.includes('{inLibrary ? <FamilyRelated gameId={game.tvdb_id} lang={i18n.language} /> : null}'));
});

// The family pieces of the local web server.
//
//  - Open by URI: hoard://gamerhoard/game/<id> resolves to /open/game/<id>, which redirects to the game page. The page
//    identifies a game with a derived number (see mapping.mjs) while the URI carries the library id, so the hop is here.
//  - «Related across the family» on a game: what the other apps keep about it (saved links, discoveries). The question
//    is built here from the stored game; whatever the page sends besides the game's URI is ignored. Only the title
//    leaves the app: never the notes, the sessions, the playtime, the rating, the state or the achievements. The scope
//    spans all spheres with the current shared client, whatever `scope` the request carries.
import * as famRelated from './hoard-commons/fam-related.js';
import { reservationAddress, sessionAddress } from '../mcp/session-ref.mjs';
import { activityDates } from './activity-memory.mjs';
import { installKnown } from './hoard-commons/fam-known.js';
import { installOpen } from './hoard-commons/fam-open.js';
import { AGENDA_PATH, agendaAnswer, agendaError, installAgenda } from './hoard-link.js';
import { gameUri } from '../mcp/library.mjs';
import { findGame, tvdbIdOf } from './mapping.mjs';

const { related, openTarget, relatedScript, RELATED_PATH, OPEN_SUFFIX, SCRIPT_PATH, DEFAULT_LIMIT, MAX_LIMIT } = famRelated;
export { gameUri, RELATED_PATH, OPEN_SUFFIX, SCRIPT_PATH };
const AGENDA_SPHERE = 'personal';
export const RELATED_SCOPE = famRelated.ALL_SCOPE ?? Object.freeze({ sphere: AGENDA_SPHERE });
export const OPEN_GAME_PATH = '/open/game/:id';
export const FAMILY_ITEMS = Object.freeze({ 'catalog-game': '/show', studio: '/company', list: '/list' });
const FRESH_MS = 20_000;
const STALE_MS = 600_000;
const MAX_CACHED = 128;
const PREFIX = 'hoard://gamerhoard/game/';

const empty = (reason) => ({ ok: true, items: [], apps: [], terms: [], took_ms: 0, reason });
const one = (v) => (Array.isArray(v) ? v[0] : v);

/** The id of a hoard://gamerhoard/game/<id> URI (a library id or the page's number), else null. */
export function gameIdOf(uri) {
  const text = String(uri ?? '').trim();
  if (!text.startsWith(PREFIX)) return null;
  const rest = text.slice(PREFIX.length);
  try {
    const id = decodeURIComponent(rest);
    return id && !/[\x00-\x1f\x7f/\\#?]/.test(id) && id !== '.' && id !== '..' ? id : null;
  } catch { return null; }
}

/** The whole question about `game` sent to the family memory: its URI and the title. No text at all. */
export function relatedQuery(game) {
  return { uri: gameUri(game.id), title: String(game.title || '').replace(/\s+/g, ' ').trim(), text: null, scope: RELATED_SCOPE };
}

async function upcomingAgenda(library, from, to, sphere, origin) {
  if (sphere && sphere !== AGENDA_SPHERE) return [];
  const first = new Date(from + 'T00:00:00');
  const last = new Date(to + 'T00:00:00');
  last.setDate(last.getDate() + 1);
  const items = [];
  for (const { game, plan } of await library.scheduledReservations()) {
    const { start, minutes, key } = plan;
    const beginsAt = new Date(start);
    const endsAt = new Date(beginsAt.getTime() + minutes * 60_000);
    if (beginsAt >= last || endsAt <= first) continue;
    const url = new URL('/open/plan/' + encodeURIComponent(game.id), origin);
    url.searchParams.set('locator', key);
    items.push({
      id: 'gamerhoard:plan:' + game.id + ':' + key,
      title: game.title,
      start: beginsAt,
      end: endsAt,
      kind: 'play',
      sphere: AGENDA_SPHERE,
      url: url.href,
      uri: gameUri(game.id),
      can: ['move', 'resize', 'remove'],
    });
  }
  return items;
}

/** A reserved session moved, stretched or dropped from the family calendar, as on the page of its game. */
async function changeReservation(library, change, c) {
  const cut = c.ref.lastIndexOf(':');
  const [id, key] = [c.ref.slice(0, cut), c.ref.slice(cut + 1)];
  const { game, plan } = (await library.scheduledReservations()).find((row) => String(row.game.id) === id && row.plan.key === key) ?? {};
  if (!game && !c.raw.plan) throw agendaError('gone', 'Esa partida ya no está reservada', 'That session is no longer reserved');
  if (c.action === 'remove') {
    await change(library, game.id, null, { key });
    return { undo: { action: 'move', start: plan.start, plan: { start: plan.start, minutes: plan.minutes } } };
  }
  if (c.action !== 'move') throw agendaError('fixed', 'Eso se cambia en Gamer', 'That is changed in Gamer');
  if (!game) {
    await change(library, id, c.raw.plan, { create: true });
    const again = (await library.scheduledReservations()).find((row) => String(row.game.id) === id && row.plan.start === c.raw.plan.start);
    return { id: `gamerhoard:plan:${id}:${again?.plan.key ?? key}` };
  }
  const starts = new Date(c.allDay ? `${String(c.start).slice(0, 10)}T${new Date(plan.start).toTimeString().slice(0, 5)}` : c.start);
  const minutes = c.end && !c.allDay ? Math.max(5, Math.round((new Date(c.end) - starts) / 60_000)) : plan.minutes;
  await change(library, game.id, { start: starts.toISOString(), minutes }, { key });
  return { undo: { action: 'move', start: plan.start, end: new Date(Date.parse(plan.start) + plan.minutes * 60_000).toISOString() } };
}

/** The address of the page that shows `game`. */
export const gamePage = (game) => '/show/' + tvdbIdOf(game) + '?family=game';

/** Cache good answers independently of the shared client's short cache. The full title is part of the key. */
export function relatedReader(ask, now = Date.now) {
  const cache = new Map();
  const active = new Map();
  return (key, question) => {
    const saved = cache.get(key);
    const age = saved ? now() - saved.at : Infinity;
    if (age < FRESH_MS) return saved.answer;
    if (!active.has(key)) {
      const job = Promise.resolve().then(() => ask(question)).then((answer) => {
        if (answer.ok) {
          cache.delete(key);
          cache.set(key, { answer, at: now() });
          if (cache.size > MAX_CACHED) cache.delete(cache.keys().next().value);
        } else if (age >= STALE_MS) cache.delete(key);
        return answer;
      }, () => ({ ...empty('memory_error'), ok: false })).finally(() => active.delete(key));
      active.set(key, job);
    }
    return age < STALE_MS ? saved.answer : active.get(key);
  };
}

/**
 * GET /open/game/:id, /api/family/related, /api/family/related/open and /api/family/related.js. Call it before installSpa.
 * `ask` / `open` default to the shared package's related() / openTarget() (tests pass fakes only when they must).
 */
export function installGameFamily(app, { library, ask = related, open = openTarget, timeoutS = 3.5, changePlan = null } = {}) {
  const read = relatedReader(ask);
  const panelScript = relatedScript();
  installKnown(app, { scope: RELATED_SCOPE });   // related.js loads known.js from next to itself
  installOpen(app, { timeoutS: 3 });
  const gameOf = async (id) => (id ? findGame(await library.games(), id) : null);
  app.get(OPEN_GAME_PATH, async (req, res, next) => {
    try {
      res.set('Cache-Control', 'no-store');
      const game = await gameOf(req.params.id);
      return res.redirect(302, game ? gamePage(game) : '/?family=missing');
    } catch (error) { return next(error); }
  });
  for (const [kind, page] of Object.entries(FAMILY_ITEMS)) {
    app.get('/open/' + kind + '/:id', (req, res) => {
      const id = Number(req.params.id);
      const valid = /^[1-9]\d*$/.test(req.params.id) && Number.isSafeInteger(id) &&
        (kind !== 'catalog-game' || id < 1_000_000_000);
      res.set('Cache-Control', 'no-store').redirect(302, valid ? page + '/' + id + '?family=' + kind : '/?family=missing');
    });
  }
  const openReservation = async (id, key, res, next) => {
    try {
      const game = await gameOf(id);
      const selection = typeof key === 'string' && key ? '&' + new URLSearchParams({ reservation: key }) : '';
      res.set('Cache-Control', 'no-store').redirect(302, game ? gamePage(game) + '&section=plan' + selection : '/?family=missing');
    } catch (error) { next(error); }
  };
  app.get('/open/plan/:id', (req, res, next) => openReservation(req.params.id, one(req.query.locator), res, next));
  app.get('/open/reservation/:id', (req, res, next) => {
    const address = reservationAddress(req.params.id);
    return openReservation(address?.game, address?.key, res, next);
  });
  app.get(AGENDA_PATH, async (req, res) => {
    const origin = req.protocol + '://' + req.get('host');
    res.json(await agendaAnswer((from, to, sphere) => upcomingAgenda(library, from, to, sphere, origin),
      one(req.query.from), one(req.query.to), one(req.query.sphere) || ''));
  });
  if (changePlan) installAgenda(app, () => [], { change: (c) => changeReservation(library, changePlan, c) });       // the route above answers the reading
  app.get('/open/session/:id', (req, res) => {
    const address = sessionAddress(req.params.id);
    res.set('Cache-Control', 'no-store').redirect(302, address ? '/journal?' + new URLSearchParams(address) : '/?family=missing');
  });
  app.get('/open/purchase/:id', (req, res) => {
    res.set('Cache-Control', 'no-store').redirect(302, '/wishlist?' + new URLSearchParams({ view: 'purchases', order: req.params.id }));
  });
  app.get('/open/activity/:id', (req, res) => {
    const dates = activityDates(req.params.id);
    res.set('Cache-Control', 'no-store').redirect(302, dates ? '/stats?' + new URLSearchParams(dates) : '/?family=missing');
  });
  app.get(RELATED_PATH, async (req, res, next) => {
    try {
      res.set('Cache-Control', 'no-store');
      const uri = String(one(req.query.uri) || '').trim();
      const id = uri ? gameIdOf(uri) : String(one(req.query.game) || '').trim() || null;
      const game = await gameOf(id);
      if (!game) return res.status(404).json({ ...empty('unknown_game'), ok: false });
      const question = relatedQuery(game);
      if (!question.title) return res.json(empty('no_query'));
      const wanted = Number(one(req.query.limit));
      const limit = Number.isFinite(wanted) && wanted > 0 ? Math.max(1, Math.min(MAX_LIMIT, Math.trunc(wanted))) : DEFAULT_LIMIT;
      const key = JSON.stringify([question.uri, question.title, limit]);
      const answer = await read(key, { ...question, excludeApp: 'gamerhoard', limit, timeoutS });
      return res.json(answer);
    } catch (error) { return next(error); }
  });
  app.get(RELATED_PATH + OPEN_SUFFIX, async (req, res) => {
    res.set('Cache-Control', 'no-store');
    const result = await open(one(req.query.uri), one(req.query.locator) || null, { timeoutS });
    res.json(result);
  });
  app.get(SCRIPT_PATH, (req, res) => {
    res.set('Cache-Control', 'no-cache').type('application/javascript').send(panelScript);
  });
  return { installed: true, path: RELATED_PATH, script: SCRIPT_PATH, open: OPEN_GAME_PATH };
}

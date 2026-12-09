// The family pieces of the local web server.
//
//  - Open by URI: hoard://gamerhoard/game/<id> resolves to /open/game/<id>, which redirects to the game page. The page
//    identifies a game with a derived number (see mapping.mjs) while the URI carries the library id, so the hop is here.
//  - «Related across the family» on a game: what the other apps keep about it (saved links, discoveries). The question
//    is built here from the stored game; whatever the page sends besides the game's URI is ignored. Only the title
//    leaves the app: never the notes, the sessions, the playtime, the rating, the state or the achievements. The scope
//    is imposed: always the personal sphere, whatever `scope` the request carries.
import {
  related, openTarget, relatedScript, RELATED_PATH, OPEN_SUFFIX, SCRIPT_PATH, DEFAULT_LIMIT, MAX_LIMIT,
} from './hoard-commons/fam-related.js';
import { findGame, tvdbIdOf } from './mapping.mjs';

export { RELATED_PATH, OPEN_SUFFIX, SCRIPT_PATH };
export const RELATED_SCOPE = Object.freeze({ sphere: 'personal' });
export const OPEN_GAME_PATH = '/open/game/:id';
const PREFIX = 'hoard://gamerhoard/game/';

const empty = (reason) => ({ ok: true, items: [], apps: [], terms: [], took_ms: 0, reason });
const one = (v) => (Array.isArray(v) ? v[0] : v);

/** The URI of a library game in the family: hoard://gamerhoard/game/<library id>. */
export const gameUri = (id) => PREFIX + encodeURIComponent(String(id)).replace(/[!'()*]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`);

/** The id of a hoard://gamerhoard/game/<id> URI (a library id or the page's number), else null. */
export function gameIdOf(uri) {
  const text = String(uri ?? '').trim();
  if (!text.startsWith(PREFIX)) return null;
  const rest = text.slice(PREFIX.length);
  if (!rest || /[/#?]/.test(rest)) return null;
  try { return decodeURIComponent(rest); } catch { return null; }
}

/** The whole question about `game` sent to the family memory: its URI and the title. No text at all. */
export function relatedQuery(game) {
  return { uri: gameUri(game.id), title: String(game.title || '').replace(/\s+/g, ' ').trim(), text: null, scope: { ...RELATED_SCOPE } };
}

/** The address of the page that shows `game`. */
export const gamePage = (game) => `/show/${tvdbIdOf(game)}`;

/**
 * GET /open/game/:id, /api/family/related, /api/family/related/open and /api/family/related.js. Call it before installSpa.
 * `ask` / `open` default to the shared package's related() / openTarget() (tests pass fakes only when they must).
 */
export function installGameFamily(app, { library, ask = related, open = openTarget, timeoutS = 1.5 } = {}) {
  const gameOf = async (id) => (id ? findGame(await library.games(), id) : null);
  app.get(OPEN_GAME_PATH, async (req, res, next) => {
    try {
      res.set('Cache-Control', 'no-store');
      const game = await gameOf(req.params.id);
      // A game that is no longer in the library opens the library itself.
      return res.redirect(302, game ? gamePage(game) : '/');
    } catch (error) { return next(error); }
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
      const limit = Number.isFinite(wanted) && wanted > 0 ? Math.min(MAX_LIMIT, Math.trunc(wanted)) : DEFAULT_LIMIT;
      return res.json(await ask({ ...question, excludeApp: 'gamerhoard', limit, timeoutS }));
    } catch (error) { return next(error); }
  });
  app.get(RELATED_PATH + OPEN_SUFFIX, async (req, res) => {
    res.set('Cache-Control', 'no-store');
    res.json(await open(one(req.query.uri), one(req.query.locator) || null, { timeoutS }));
  });
  app.get(SCRIPT_PATH, (req, res) => {
    res.set('Cache-Control', 'no-cache').type('application/javascript').send(relatedScript());
  });
  return { installed: true, path: RELATED_PATH, script: SCRIPT_PATH, open: OPEN_GAME_PATH };
}

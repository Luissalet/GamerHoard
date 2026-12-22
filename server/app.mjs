// Express app for the local GamerHoard web app. Every route reads and writes the same
// library file as the MCP tools (mcp/library.mjs); no storage logic lives here.
import express from 'express';
import fs from 'node:fs';
import { randomUUID } from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Library, DATA_PATH, MAX_IMPORT_BYTES, reservationView } from '../mcp/library.mjs';
import { createToolCaller, tools as agentTools } from '../mcp/tools.mjs';
import { searchCatalog, addFromCatalog, steamImport, steamAchievements, resolveSteamId } from '../mcp/integrations.mjs';
import * as family from './hoard-link.js';
import { readOrCreateToken } from './hoard-commons/server.js';
import { createGuard, installSpa, installErrorHandlers, makeAgentRoutes } from './hoard-commons/express.js';
import { findGame, view, tvdbIdOf } from './mapping.mjs';
import { publishGameReservation, publishGameSession, readGameSession } from './session-memory.mjs';
import { publishTrackedOrder } from './order-memory.mjs';
import { publishPlayActivity } from './activity-memory.mjs';
import { installGameFamily } from './family.mjs';
import { attachGameGuide, listGameGuides, saveGameGuide, searchSavedGuides } from './game-guides.mjs';
import { attachGameResource, detachGameResource, listGameResources, searchFamilyResources } from './game-resources.mjs';
import { readGameMemory, publishGameMemory } from './game-memory.mjs';
import { watchWish, wishNews } from './wish-watch.mjs';
import { publishCollection } from './collection-memory.mjs';
import { installProposals } from './hoard-commons/fam-proposals.js';
import { createGameProposals } from './game-proposals.mjs';
import { installGameMaterials } from './game-materials.mjs';
import { installGameMilestones } from './game-milestones.mjs';
import { installCovers } from './game-covers.mjs';
import { installWhereLeft } from './where-left.mjs';
import { changePlanWithAgenda, findTrackedOrder, gameDeliveries, gameFamilyOutputs, groupTrackedPurchases, lastPreparation, logSessionWithAgenda, pendingGameDeliveries, playProjects, readPurchaseProgress, readTrackedOrderProgress, refreshTrackedOrderReceipts, resumeGameHandoff, sendGameHandoff, sendUpcomingAgenda, trackedGamePurchases, trackedOrderCounts, unlinkSessionWithAgenda } from './game-handoffs.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
export const ROOT = path.join(HERE, '..');
export const DEFAULT_PORT = 5207;
const VERSION = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8')).version;
const RAWG_PATHS = /^\/(games|genres|platforms|developers|publishers)(\/[A-Za-z0-9_.:-]+)*$/;

/** Port, data directory, library file and dist folder from the environment. */
export function resolveConfig(env = process.env) {
  const libraryPath = env.GAMERHOARD_DATA_FILE
    || (env.GAMERHOARD_DATA_DIR ? path.join(env.GAMERHOARD_DATA_DIR, 'library.json') : DATA_PATH);
  const dataDir = env.GAMERHOARD_DATA_DIR || path.dirname(libraryPath);
  const port = Number(env.GAMERHOARD_PORT) || DEFAULT_PORT;
  return { port, dataDir, libraryPath, distDir: env.GAMERHOARD_DIST || path.join(ROOT, 'apps', 'mobile', 'dist'), allowedHosts: env.GAMERHOARD_ALLOWED_HOSTS };
}

const httpError = (status, message) => Object.assign(new Error(message), { status, expose: true });

/** Library errors are Spanish sentences; translate them into HTTP statuses. */
function toHttp(error) {
  const message = String(error?.message ?? error);
  if (error?.status) return error;
  if (/no encontrad[oa]/i.test(message)) return httpError(404, message);
  if (/^Configura RAWG_API_KEY/.test(message)) return httpError(503, 'RAWG is not configured. Set RAWG_API_KEY and restart the server.');
  if (/^(RAWG|Steam) respondi|^No se pudo consultar|^Steam no devolvi/.test(message)) return httpError(502, message);
  return httpError(400, message);
}

export function createApp({ libraryPath, dataDir, distDir, port = null, allowedHosts, env = process.env, fetchImpl = globalThis.fetch, serveStatic = true } = {}) {
  const config = resolveConfig(env);
  libraryPath = libraryPath || config.libraryPath;
  dataDir = dataDir || (libraryPath === config.libraryPath ? config.dataDir : path.dirname(libraryPath));
  distDir = distDir || config.distDir;
  const library = new Library(libraryPath);
  family.configure({ app: 'gamerhoard', dataDir });

  // Keep API requests ordered, including catalogue calls that set a request-specific key.
  let tail = Promise.resolve();
  const serial = (fn) => {
    const run = tail.then(fn, fn);
    tail = run.then(() => undefined, () => undefined);
    return run;
  };
  const route = (fn) => (req, res, next) => serial(async () => fn(req, res)).catch((error) => next(toHttp(error)));
  const rawgKey = () => String(env.RAWG_API_KEY || env.EXPO_PUBLIC_RAWG_KEY || '').trim();
  // The shared catalogue helpers read RAWG_API_KEY from process.env.
  const withRawgKey = async (fn) => {
    if (!rawgKey()) throw httpError(503, 'RAWG is not configured. Set RAWG_API_KEY and restart the server.');
    const previous = process.env.RAWG_API_KEY;
    process.env.RAWG_API_KEY = rawgKey();
    try { return await fn(); } finally { if (previous === undefined) delete process.env.RAWG_API_KEY; else process.env.RAWG_API_KEY = previous; }
  };
  const gameById = async (id) => {
    const game = findGame(await library.games(), id);
    if (!game) throw httpError(404, `Juego no encontrado: ${id}`);
    return game;
  };
  const bool = (value) => (value === undefined ? undefined : value === 'true' || value === '1' || value === true);

  const app = express();
  app.disable('x-powered-by');
  app.use(createGuard({ port, allowedHosts: allowedHosts ?? config.allowedHosts }));
  app.use(express.json({ limit: MAX_IMPORT_BYTES }));
  const probe = {
    name: 'gamerhoard_link_health',
    description: 'Check the HTTP tool connection. Comprobar la conexión HTTP de herramientas.',
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
    run(args) {
      if (Array.isArray(args) || typeof args !== 'object' || Object.keys(args).length) {
        throw httpError(400, 'Link health takes no arguments. La sonda de enlace no acepta argumentos.');
      }
      return { ok: true, app: 'gamerhoard', version: VERSION };
    },
  };
  const api = express.Router();
  const callTool = createToolCaller(library);
  const needsCatalogue = new Set(['gamer_search_catalog', 'gamer_add_from_catalog']);
  const run = async (name, args) => {
    const operation = () => callTool(name, args ?? {});
    try { return await (needsCatalogue.has(name) ? serial(() => withRawgKey(operation)) : operation()); }
    catch (error) { throw toHttp(error); }
  };
  // An agent's changes to a game or a collection can wait apart until somebody keeps or discards each one.
  const proposals = createGameProposals({ library, dataDir, tools: agentTools, callTool: run });
  makeAgentRoutes({
    app: 'gamerhoard', tools: [...agentTools, probe], token: readOrCreateToken(path.join(dataDir, 'mcp-token')), proposals, capLimit: Infinity,
    callTool: (name, args) => (name === probe.name ? probe.run(args) : agentTools.some((tool) => tool.name === name) ? run(name, args)
      : Promise.reject(Object.assign(httpError(404, 'Unknown tool: ' + name), { code: 'unknown_tool' }))),
  }).install(app);
  installProposals(app, proposals);
  installGameMaterials(app, { library });
  installGameMilestones(app, { library });
  installCovers(app, library);

  api.get('/health', route(async (req, res) => {
    res.json({ ok: true, service: 'gamerhoard', app: 'gamerhoard', version: VERSION, games: (await library.games()).length, dataFile: libraryPath, rawg: Boolean(rawgKey()) });
  }));
  api.get('/config', route(async (req, res) => {
    res.json({ backend: 'localapi', version: VERSION, dataFile: libraryPath, rawg: Boolean(rawgKey()), steam: 'per-call-key' });
  }));

  api.get('/play-queue', route(async (req, res) => {
    res.json({ queue: (await library.playQueue()).map((game) => view(game, { withSessions: false })) });
  }));
  api.post('/play-queue/:id', route(async (req, res) => {
    const { id } = await gameById(req.params.id);
    const { queue, game } = await library.changeQueue(id, req.body?.action);
    res.json({ queue: queue.map((item) => view(item, { withSessions: false })), game: view(game) });
  }));

  const collectionGames = async (ids) => {
    const games = await library.games();
    return (Array.isArray(ids) ? ids : []).map((id) => findGame(games, id)?.id).filter(Boolean);
  };
  api.get('/collections', route(async (req, res) => res.json({ collections: await library.collections() })));
  api.post('/collections', route(async (req, res) => {
    const { title, games } = req.body ?? {};
    res.status(201).json(await library.saveCollection({ title, gameIds: await collectionGames(games) }));
  }));
  api.get('/collections/:id', route(async (req, res) => {
    const collection = await library.collection(req.params.id);
    res.json({ ...collection, games: collection.games.map((game) => view(game, { withSessions: false })) });
  }));
  api.post('/collections/:id/memory', async (req, res, next) => {
    try { res.json(await publishCollection(await library.collection(req.params.id), req.body?.requestId)); }
    catch (error) { next(toHttp(error)); }
  });
  api.patch('/collections/:id', route(async (req, res) => {
    const { title, add, remove } = req.body ?? {};
    res.json(await library.saveCollection({
      id: Number(req.params.id), title, gameIds: await collectionGames(add), removeGameIds: await collectionGames(remove),
    }));
  }));
  api.delete('/collections/:id', route(async (req, res) => {
    await library.saveCollection({ id: Number(req.params.id), remove: true });
    res.json({ removed: true });
  }));

  api.get('/wishlist', route(async (req, res) => {
    res.json({ items: (await library.wishlist()).map(({ id, title, coverUrl, wish, ...game }) => ({
      gameId: id, title, coverUrl, wish, tvdbId: tvdbIdOf({ ...game, id }),
    })) });
  }));
  api.get('/purchases/tracked', route(async (req, res) => {
    const { games, orderReceipts } = await library.load();
    const ids = new Map(games.map((game) => [game.id, tvdbIdOf(game)]));
    const purchases = trackedGamePurchases(games).map((purchase) => ({ ...purchase, tvdbId: ids.get(purchase.gameId) }));
    res.json({ purchases, orders: groupTrackedPurchases(purchases, orderReceipts) });
  }));
  api.get('/purchases/attention', route(async (req, res) => {
    res.json(await trackedOrderCounts(library));
  }));
  api.get('/purchases/tracked/:id', route(async (req, res) => {
    const order = await findTrackedOrder(library, req.params.id);
    if (!order) return res.status(404).json({ error: 'Pedido no encontrado.' });
    res.json({ order });
  }));
  api.post('/purchases/tracked/:id/memory', route(async (req, res) => {
    res.json(await publishTrackedOrder(library, { ...req.body, id: req.params.id }));
  }));
  api.get('/purchases/receipt', route(async (req, res) => {
    res.json(await readTrackedOrderProgress(library, req.query.order));
  }));
  api.post('/purchases/receipts', route(async (req, res) => {
    res.json(await refreshTrackedOrderReceipts(library, req.body?.orderKeys));
  }));
  api.get('/play-projects', async (req, res, next) => {
    try { res.json(await playProjects()); }
    catch (error) { next(toHttp(error)); }
  });
  api.get('/family-actions/pending', route(async (req, res) => {
    const games = await library.games();
    const ids = new Map(games.map((game) => [game.id, tvdbIdOf(game)]));
    res.json({ deliveries: pendingGameDeliveries(games)
      .map((entry) => ({ ...entry, tvdbId: ids.get(entry.gameId) })) });
  }));
  api.get('/games/:id/family-actions', route(async (req, res) => {
    const game = await gameById(req.params.id);
    res.json({
      outputs: gameFamilyOutputs(game), deliveries: gameDeliveries(game), currency: game.wish?.currency ?? 'EUR',
      lastPreparation: lastPreparation(game),
    });
  }));
  api.get('/games/:id/purchase-progress', async (req, res, next) => {
    try { res.json(await readPurchaseProgress(await gameById(req.params.id), req.query.shipment)); }
    catch (error) { next(toHttp(error)); }
  });
  api.post('/games/:id/family-actions', async (req, res, next) => {
    try { res.json(await sendGameHandoff(library, await gameById(req.params.id), req.body)); }
    catch (error) { next(toHttp(error)); }
  });
  api.post('/games/:id/family-actions/scheduled-agenda', route(async (req, res) => {
    res.json(await sendUpcomingAgenda(library, await gameById(req.params.id), req.body));
  }));
  api.post('/games/:id/family-actions/:requestId/resume', async (req, res, next) => {
    try { res.json(await resumeGameHandoff(library, await gameById(req.params.id), req.params.requestId)); }
    catch (error) { next(toHttp(error)); }
  });
  api.get('/games/:id/reservation', route(async (req, res) => res.json(reservationView(await gameById(req.params.id), typeof req.query.key === 'string' ? req.query.key : undefined))));
  api.post('/games/:id/reservation/:key/memory', route(async (req, res) => {
    const game = await gameById(req.params.id);
    res.json(await publishGameReservation(library, { ...req.body, id: game.id, key: req.params.key }));
  }));
  api.delete('/games/:id/reservation/:key/session/:sessionId', route(async (req, res) => {
    const game = await gameById(req.params.id);
    res.json(await unlinkSessionWithAgenda(library, game.id, req.params.key, req.params.sessionId));
  }));
  api.get('/games/:id/play-plan', route(async (req, res) => {
    res.json({ plan: (await gameById(req.params.id)).playPlan ?? null });
  }));
  api.put('/games/:id/play-plan', route(async (req, res) => {
    const game = await gameById(req.params.id);
    const { plan, key, create } = req.body ?? {};
    res.json(await changePlanWithAgenda(library, game.id, plan ?? null, { key, create }));
  }));

  api.post('/games/:id/play-plan/series', route(async (req, res) => {
    const game = await gameById(req.params.id);
    res.json(await library.addPlayPlans(game.id, req.body?.plans ?? []));
  }));

  api.get('/games/:id/wish', route(async (req, res) => {
    res.json({ wish: (await gameById(req.params.id)).wish ?? null });
  }));
  api.put('/games/:id/wish', route(async (req, res) => {
    const game = await gameById(req.params.id);
    res.json({ wish: await library.changeWish(game.id, req.body?.wish ?? null) });
  }));

  api.post('/games/:id/wish/watch', async (req, res, next) => {
    try { res.json(await watchWish(library, await gameById(req.params.id))); }
    catch (error) { next(toHttp(error)); }
  });
  api.get('/games/:id/wish/news', async (req, res, next) => {
    try { res.json(await wishNews(await gameById(req.params.id))); }
    catch (error) { next(toHttp(error)); }
  });

  api.get('/games', route(async (req, res) => {
    const { query, state, favorite, platform, limit, offset } = req.query;
    const found = await library.list({ query, state, favorite: bool(favorite), platform, limit: limit ?? 500, offset });
    res.json({ total: found.total, games: found.games.map((g) => view(g, { withSessions: false })) });
  }));
  api.post('/games', route(async (req, res) => {
    const body = req.body || {};
    const out = await library.add(body);
    res.status(out.added ? 201 : 200).json({ added: out.added, game: view(out.game) });
  }));
  api.get('/games/:id', route(async (req, res) => res.json(view(await gameById(req.params.id)))));
  api.patch('/games/:id', route(async (req, res) => {
    const game = await gameById(req.params.id);
    res.json(view(await library.update(game.id, req.body || {})));
  }));
  api.delete('/games/:id', route(async (req, res) => {
    const game = await gameById(req.params.id);
    res.json(await library.remove(game.id));
  }));
  api.put('/games/:id/dlc', route(async (req, res) => {
    const game = await gameById(req.params.id);
    res.json(await library.dlc(game.id, req.body || {}));
  }));
  api.get('/games/:id/sessions', route(async (req, res) => {
    const game = await gameById(req.params.id);
    const { from, to, limit, offset, q, withReplay } = req.query;
    res.json(await library.sessions(game.id, { from, to, limit, offset, query: q, withReplay: withReplay === '1' }));
  }));
  api.post('/games/:id/sessions', route(async (req, res) => {
    const game = await gameById(req.params.id);
    const body = { ...(req.body || {}) };
    if (!body.sessionId) body.sessionId = `web-${randomUUID()}`;
    if (!body.playedAt && (!body.planKey || body.minutes !== undefined)) body.playedAt = new Date().toISOString();
    res.status(201).json(await logSessionWithAgenda(library, game.id, body));
  }));
  api.get('/games/:id/guides', async (req, res, next) => {
    try { res.json(await listGameGuides(await gameById(req.params.id))); }
    catch (error) { next(toHttp(error)); }
  });
  api.get('/saved-guides', async (req, res, next) => {
    try { res.json(await searchSavedGuides(String(req.query.q ?? '').trim())); }
    catch (error) { next(toHttp(error)); }
  });
  api.put('/games/:id/guides/:linkId', async (req, res, next) => {
    try { res.json(await attachGameGuide(await gameById(req.params.id), req.params.linkId, req.body?.title)); }
    catch (error) { next(toHttp(error)); }
  });
  api.post('/games/:id/guides', async (req, res, next) => {
    try { res.json(await saveGameGuide(await gameById(req.params.id), req.body?.url)); }
    catch (error) { next(toHttp(error)); }
  });
  api.get('/family-resources', async (req, res, next) => {
    try { res.json(await searchFamilyResources(String(req.query.q ?? '').trim())); }
    catch (error) { next(toHttp(error)); }
  });
  api.get('/games/:id/resources', async (req, res, next) => {
    try { res.json(await listGameResources(await gameById(req.params.id))); }
    catch (error) { next(toHttp(error)); }
  });
  api.put('/games/:id/resources', async (req, res, next) => {
    try { res.json(await attachGameResource(await gameById(req.params.id), req.body ?? {})); }
    catch (error) { next(toHttp(error)); }
  });
  api.delete('/games/:id/resources', async (req, res, next) => {
    try { res.json(await detachGameResource(await gameById(req.params.id), req.body?.uri)); }
    catch (error) { next(toHttp(error)); }
  });
  api.get('/games/:id/memory', async (req, res, next) => {
    try { res.json(await readGameMemory(await gameById(req.params.id))); }
    catch (error) { next(toHttp(error)); }
  });
  api.post('/games/:id/memory', async (req, res, next) => {
    try { res.json(await publishGameMemory(await gameById(req.params.id))); }
    catch (error) { next(toHttp(error)); }
  });
  api.get('/games/:id/goals', route(async (req, res) => {
    const { id } = await gameById(req.params.id);
    res.json({ goals: await library.goals(id) });
  }));
  api.put('/games/:id/goals/:goalId', route(async (req, res) => {
    const { id } = await gameById(req.params.id);
    res.json(await library.saveGoal(id, { ...req.body, goalId: req.params.goalId }));
  }));
  api.delete('/games/:id/goals/:goalId', route(async (req, res) => {
    const { id } = await gameById(req.params.id);
    res.json(await library.removeGoal(id, req.params.goalId));
  }));
  api.get('/games/:id/achievements', route(async (req, res) => {
    const game = await gameById(req.params.id);
    const { unlocked, query, offset, limit } = req.query;
    res.json(await library.achievements(game.id, { unlocked: bool(unlocked), query, offset, limit }));
  }));
  api.post('/games/:id/steam-achievements', route(async (req, res) => {
    const game = await gameById(req.params.id);
    const { steamId, apiKey } = req.body || {};
    res.json(await steamAchievements(library, { id: game.id, steamId: await resolveSteamId(steamId, apiKey), apiKey }));
  }));

  installWhereLeft(api, { library, route, gameById });
  api.get('/sessions/entry', route(async (req, res) => {
    const game = await gameById(req.query.game);
    const entry = await readGameSession(library, game.id, String(req.query.session ?? ''));
    res.json({ ...entry, tvdbId: tvdbIdOf(game) });
  }));
  api.post('/sessions/memory', async (req, res, next) => {
    try { res.json(await publishGameSession(library, req.body)); }
    catch (error) { next(toHttp(error)); }
  });
  api.get('/sessions', route(async (req, res) => {
    const { from, to, limit, offset, q, game, withReplay } = req.query;
    const id = game === undefined ? undefined : (await gameById(game)).id;
    const found = await library.sessions(id, { from, to, limit, offset, query: q, withReplay: withReplay === '1' });
    const games = new Map((await library.games()).map((g) => [g.id, g]));
    res.json({ ...found, sessions: found.sessions.map((s) => ({ ...s, tvdbId: games.has(s.gameId) ? tvdbIdOf(games.get(s.gameId)) : null, coverUrl: games.get(s.gameId)?.coverUrl ?? null })) });
  }));
  api.get('/stats', route(async (req, res) => res.json(await library.stats())));
  api.post('/activity/memory', async (req, res, next) => {
    try { res.json(await publishPlayActivity(library, req.body)); }
    catch (error) { next(toHttp(error)); }
  });
  api.get('/activity', route(async (req, res) => {
    const { from, to, limit } = req.query;
    res.json(await library.activity({ from, to, ...(limit === undefined ? {} : { limit: Number(limit) }) }));
  }));
  api.get('/backlog', route(async (req, res) => {
    const { genre, platform, includePaused, limit } = req.query;
    res.json((await library.recommend({ genre, platform, includePaused: bool(includePaused), limit })).map((g) => view(g, { withSessions: false })));
  }));

  api.post('/steam/import', route(async (req, res) => {
    const { steamId, apiKey, syncExistingPlaytime } = req.body || {};
    res.json(await steamImport(library, { steamId: await resolveSteamId(steamId, apiKey), apiKey, syncExistingPlaytime: syncExistingPlaytime === true }));
  }));

  api.get('/catalog/search', route(async (req, res) => {
    res.json(await withRawgKey(() => searchCatalog({ query: String(req.query.q || req.query.query || ''), limit: req.query.limit })));
  }));
  api.post('/catalog/add', route(async (req, res) => {
    const out = await withRawgKey(() => addFromCatalog(library, req.body || {}));
    res.status(out.added ? 201 : 200).json({ added: out.added, game: view(out.game) });
  }));
  // RAWG passthrough for the screens (discovery, details, DLCs). The key stays on the server.
  api.get(/^\/rawg(\/.*)$/, async (req, res, next) => {
    try {
      const rest = req.params[0];
      if (rest.includes('..') || !RAWG_PATHS.test(rest)) throw httpError(400, 'Path not allowed');
      if (!rawgKey()) throw httpError(503, 'RAWG is not configured. Set RAWG_API_KEY and restart the server.');
      const url = new URL(`https://api.rawg.io/api${rest}`);
      for (const [name, value] of Object.entries(req.query)) if (name !== 'key' && typeof value === 'string') url.searchParams.set(name, value);
      url.searchParams.set('key', rawgKey());
      let upstream;
      try { upstream = await fetchImpl(url, { signal: AbortSignal.timeout(12000) }); }
      catch { throw httpError(502, 'RAWG could not be reached'); }
      res.status(upstream.status).type('application/json').send(await upstream.text());
    } catch (error) { next(toHttp(error)); }
  });

  api.get('/export', route(async (req, res) => {
    const db = await library.load();
    res.setHeader('Content-Disposition', `attachment; filename="gamerhoard-library-${new Date().toISOString().slice(0, 10)}.json"`);
    res.json({ ...db, exportedAt: new Date().toISOString() });
  }));
  api.post('/import', route(async (req, res) => {
    res.json(await library.importData(req.body ?? {}));
  }));

  app.use('/api', api);
  // Open by URI (/open/game/<id> -> the game page) and «Related across the family» on a game (title only). Before the SPA.
  installGameFamily(app, { library, changePlan: changePlanWithAgenda });
  if (serveStatic && fs.existsSync(distDir)) installSpa(app, distDir, { express });
  else app.all(/^\/api(\/.*)?$/, (req, res) => res.status(404).json({ error: 'Not found.', code: 'not_found' }));
  // Expected failures (a missing key, a bad request) carry expose=true and are not logged as crashes.
  installErrorHandlers(app, { log: { error: (message, error) => { if (!error?.expose) console.error(message, error); } } });
  return { app, library, libraryPath, dataDir, distDir, proposals };
}

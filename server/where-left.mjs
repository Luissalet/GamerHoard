// «Where you left off»: what the app that sees the screen saved of the last session of a game, or what the library itself knows.
import { existsSync } from 'node:fs';
import path from 'node:path';
import { gameUri } from '../mcp/library.mjs';
import { sessionUri } from '../mcp/session-ref.mjs';
import { keepPicture } from './game-covers.mjs';
import { tvdbIdOf } from './mapping.mjs';
import { callTool } from './hoard-commons/fam-services.js';

const LIVE_MS = 15 * 60_000;            // a session nobody has updated for this long is not going on any more
const text = (value, most) => String(value ?? '').trim().slice(0, most);
const list = (value, count, most) => (Array.isArray(value) ? value : []).map((item) => text(item, most)).filter(Boolean).slice(0, count);

export async function saveRecap(library, input) {
  const words = { es: text(input.text?.es ?? input.text?.en, 1200), en: text(input.text?.en ?? input.text?.es, 1200) };
  if (!words.es) throw new Error('Falta el texto de dónde se dejó');
  const clip = text(input.clip, 1000);
  const recap = {
    text: words, zone: text(input.zone, 160), quest: text(input.quest, 200), steps: list(input.steps, 6, 400), things: list(input.things, 12, 80),
    savedAt: input.savedAt && !Number.isNaN(Date.parse(input.savedAt)) ? new Date(input.savedAt).toISOString() : null,
    picture: input.picture ? await keepPicture(library, input.picture) : null,
    clip: clip && path.isAbsolute(clip) && path.extname(clip).toLowerCase() === '.mp4' ? clip : null,
    source: text(input.source, 300) || null,
  };
  return library.saveRecap(input.id, input.sessionId, recap);
}

const latest = (rows) => [...rows].sort((a, b) => b.playedAt.localeCompare(a.playedAt))[0] ?? null;

/** The last session that says something, how long ago it was and what is still open. */
export function whereLeft(_library, game, at = Date.now()) {
  const sessions = game.sessions ?? [];
  const last = latest(sessions);
  const told = latest(sessions.filter((row) => row.recap)) ?? latest(sessions.filter((row) => row.notes));
  const live = game.live && at - Date.parse(game.live.seenAt) < LIVE_MS ? game.live : null;
  const goals = (game.goals ?? []).filter((goal) => !goal.completed).map((goal) => goal.title);
  const recap = told?.recap ?? null;
  return {
    gameId: game.id, tvdbId: tvdbIdOf(game), uri: gameUri(game.id), title: game.title, live,
    days: last ? Math.max(0, Math.floor((at - Date.parse(last.playedAt)) / 86_400_000)) : null,
    session: told && { sessionId: told.sessionId, uri: sessionUri(game.id, told.sessionId), playedAt: told.playedAt, minutes: told.minutes, notes: told.notes || null },
    recap: recap && { ...recap, clip: recap.clip && existsSync(recap.clip) ? `/api/games/${tvdbIdOf(game)}/where-left/clip` : null },
    goals, known: Boolean(recap || told?.notes || goals.length),
  };
}

export function installWhereLeft(api, { library, route, gameById }) {
  api.get('/where-left', route(async (req, res) => {
    const limit = Math.min(12, Math.max(1, Number(req.query.limit) || 4));
    const rows = (await library.games()).filter((game) => (game.sessions ?? []).some((row) => row.recap)).map((game) => whereLeft(library, game));
    res.json({ games: rows.sort((a, b) => b.session.playedAt.localeCompare(a.session.playedAt)).slice(0, limit) });
  }));
  api.get('/games/:id/where-left', route(async (req, res) => res.json(whereLeft(library, await gameById(req.params.id)))));
  api.get('/games/:id/where-left/clip', route(async (req, res) => {
    const clip = latest(((await gameById(req.params.id)).sessions ?? []).filter((row) => row.recap))?.recap.clip;
    if (!clip || !existsSync(clip)) return res.status(404).json({ error: 'Not found.', code: 'not_found' });
    return res.type('video/mp4').sendFile(clip);
  }));
  // The app that saw the screen thinks of the hint: it has what was on it and the guides saved for the game.
  api.post('/games/:id/hint', async (req, res, next) => {
    try {
      const game = await gameById(req.params.id), { question, level, language } = req.body ?? {};
      const got = await callTool('baird', 'play_hint', { game: game.id, question: text(question, 300), level: Math.min(3, Math.max(0, Number(level) || 0)), language: language === 'en' ? 'en' : 'es' }, { timeoutS: 60 });
      if (got.ok) return res.json(got.data);
      return res.status(503).json({ error: text(got.error, 200) || 'Baird no contesta', code: got.kind ?? 'unavailable' });
    } catch (error) { return next(error); }
  });
}

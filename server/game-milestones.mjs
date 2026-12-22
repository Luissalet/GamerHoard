// What was played between two dates, for the Hub's yearbook (hoard-commons/milestones.js): each game with its hours month by
// month, the first session it had, the sessions with a note, and what joined the shelf. The library keeps no date for the day a
// game was completed, so none is given: a completed game is a finished thread with the date of its last session.
import { byMonth, installMilestones, milestone, thread } from './hoard-commons/milestones.js';
import { sessionUri } from '../mcp/session-ref.mjs';
import { coverFile } from './game-covers.mjs';

const STATES = { completed: 'finished', dropped: 'dropped' };
const WHERE = { playing: null, paused: ['en pausa', 'paused'], backlog: null };

export function gameMilestones(q, { games }, cover = () => null) {
  const out = [];
  for (const game of games) {
    const sessions = [...(game.sessions ?? [])].filter((s) => s.playedAt && s.minutes > 0).sort((a, b) => a.playedAt.localeCompare(b.playedAt)), picture = cover(game);
    const minutes = sessions.reduce((sum, s) => sum + s.minutes, 0), started = sessions[0]?.playedAt, last = sessions.at(-1)?.playedAt;
    if (sessions.length) {
      const percent = game.progressPercent > 0 && game.progressPercent < 100 ? [`va por el ${game.progressPercent} %`, `${game.progressPercent}% done`] : WHERE[game.state];
      out.push(thread('game', game.id, game.title, { unit: 'hours', months: byMonth(sessions.map((s) => [s.playedAt, s.minutes / 60])), started, last, state: STATES[game.state] ?? 'open', total: Math.round(minutes / 6) / 10, where: percent, picture }));
      out.push(milestone('started', 'game', game.id, game.title, { at: started, rank: minutes >= 600 ? 3 : 2, of: ['game', game.id], picture }));
      for (const s of sessions) if (s.notes?.trim() && s.sessionId && q.has(s.playedAt)) out.push(milestone('played', 'session', s.sessionId, game.title,
        { at: s.playedAt, uri: sessionUri(game.id, s.sessionId), of: ['game', game.id], rank: 2, quote: s.notes.trim().length <= 240 ? s.notes.trim() : null, picture }));
    } else if (!game.wish) out.push(milestone('arrived', 'game', game.id, game.title, { at: game.addedAt, rank: 1, picture }));
  }
  return out;
}

export function installGameMilestones(app, { library }) {
  return installMilestones(app, { app: 'gamerhoard', milestones: async (q) => gameMilestones(q, await library.load(), (game) => coverFile(library, game.coverUrl)) });
}

import { gameUri, reservationDestination } from '../mcp/library.mjs';
import { knowRemember } from './hoard-commons/fam-services.js';

import { sessionUri } from '../mcp/session-ref.mjs';
export { sessionAddress } from '../mcp/session-ref.mjs';

export async function readGameSession(library, id, sessionId) {
  const game = await library.find(id);
  const session = (game.sessions ?? []).find((entry) => entry.sessionId === sessionId);
  if (!session) throw new Error('Partida no encontrada');
  const prepared = reservationDestination(game, session.planned?.key, 'prepare');
  return { ...session, gameId: game.id, title: game.title, familyUri: sessionUri(game.id, sessionId), ...(prepared ? { prepared } : {}) };
}

export async function publishGameSession(library, { id, sessionId, language, requestId } = {}) {
  const session = await readGameSession(library, id, sessionId);
  const spanish = !language || String(language).startsWith('es');
  const label = spanish ? 'Partida' : 'Play session';
  const date = session.playedAt.slice(0, 10);
  const title = label + ' · ' + session.title + ' · ' + date;
  const gameAddress = gameUri(session.gameId);
  const item = {
    uri: session.familyUri, title, kind: 'session', scope: { sphere: 'personal' },
    text: [title, session.minutes + ' min', gameAddress].join('\n'),
    meta: { game: gameAddress, played_at: session.playedAt, minutes: session.minutes },
  };
  const result = await knowRemember(item, { timeoutS: 6, idempotencyKey: requestId || undefined });
  return result.ok ? { ok: true, uri: item.uri } : { ok: false, queued: !!result.queued };
}

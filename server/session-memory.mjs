import { gameUri, reservationDestination, reservationView } from '../mcp/library.mjs';
import { sessionUri } from '../mcp/session-ref.mjs';
import { knowRemember } from './hoard-commons/fam-services.js';

export async function readGameSession(library, id, sessionId) {
  const game = await library.find(id);
  const session = (game.sessions ?? []).find((entry) => entry.sessionId === sessionId);
  if (!session) throw new Error('Partida no encontrada');
  const prepared = reservationDestination(game, session.planned?.key, 'prepare');
  return { ...session, gameId: game.id, title: game.title, familyUri: sessionUri(game.id, sessionId), ...(prepared ? { prepared } : {}) };
}

export async function publishGameReservation(library, { id, key, language, requestId } = {}) {
  const game = await library.find(id);
  const { reservation, played, publicationUri } = reservationView(game, key);
  if (!reservation) throw new Error('Reserva no encontrada');
  const spanish = !language || String(language).startsWith('es');
  const labels = spanish
    ? { title: 'Reserva', game: 'Juego', session: 'Partida jugada', agenda: 'Cita', prepared: 'Partida jugable',
      planned: 'Programada', done: 'Jugada', cancelled: 'Cancelada', unlogged: 'Cita cerrada, partida por registrar' }
    : { title: 'Reservation', game: 'Game', session: 'Played session', agenda: 'Appointment', prepared: 'Playable session',
      planned: 'Scheduled', done: 'Played', cancelled: 'Cancelled', unlogged: 'Appointment closed, session to log' };
  const date = new Intl.DateTimeFormat(spanish ? 'es-ES' : 'en', {
    dateStyle: 'medium', timeStyle: 'short', timeZone: 'UTC',
  }).format(new Date(reservation.start));
  const state = reservation.state === 'done' && !played ? 'unlogged' : reservation.state;
  const title = labels.title + ' · ' + game.title + ' · ' + date + ' UTC';
  const gameAddress = gameUri(game.id);
  const agenda = reservationDestination(game, reservation.key, 'agenda');
  const prepared = reservationDestination(game, reservation.key, 'prepare');
  const link = (label, ref) => {
    if (!ref) return null;
    const address = ref.locator ? ref.uri.split('#', 1)[0] + '#' + encodeURIComponent(ref.locator) : ref.uri;
    return label + ' · ' + address;
  };
  const item = {
    uri: publicationUri, title, kind: 'reservation', scope: { sphere: 'personal' },
    text: [
      labels[state] + ' · ' + reservation.minutes + ' min',
      link(labels.game, { uri: gameAddress }),
      link(labels.session, played && { uri: played.uri }),
      link(labels.agenda, agenda),
      link(labels.prepared, prepared),
    ].filter(Boolean).join('\n'),
    meta: {
      game: gameAddress, reservation_key: reservation.key, start: reservation.start, minutes: reservation.minutes,
      state, session: played?.uri, appointment: agenda, prepared,
    },
  };
  const result = await knowRemember(item, { timeoutS: 6, idempotencyKey: requestId || undefined });
  return result.ok ? { ok: true, uri: item.uri } : { ok: false, queued: !!result.queued };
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

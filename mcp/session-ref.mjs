const SESSION_URI = 'hoard://gamerhoard/session/';
const RESERVATION_URI = 'hoard://gamerhoard/reservation/';

const pairId = (game, key) => Buffer.from(JSON.stringify([game, key])).toString('base64url');

function decodePair(id) {
  try {
    const pair = JSON.parse(Buffer.from(id, 'base64url').toString('utf8'));
    if (!Array.isArray(pair) || pair.length !== 2 || !pair.every((part) => typeof part === 'string' && part)) return null;
    return pair;
  } catch { return null; }
}

export const sessionUri = (game, session) => SESSION_URI + pairId(game, session);
export const reservationUri = (game, key) => RESERVATION_URI + pairId(game, key);

export function sessionAddress(id) {
  const pair = decodePair(id);
  return pair ? { game: pair[0], session: pair[1] } : null;
}

export function reservationAddress(id) {
  const pair = decodePair(id);
  return pair ? { game: pair[0], key: pair[1] } : null;
}

export function sessionTarget(uri) {
  return typeof uri === 'string' && uri.startsWith(SESSION_URI) ? sessionAddress(uri.slice(SESSION_URI.length)) : null;
}

const PLAN_URI = 'hoard://gamerhoard/plan/';
export const planUri = (game) => PLAN_URI + encodeURIComponent(game);
export function planGame(uri) {
  if (typeof uri !== 'string' || !uri.startsWith(PLAN_URI)) return null;
  try { return decodeURIComponent(uri.slice(PLAN_URI.length)); }
  catch { return null; }
}

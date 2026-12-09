const SESSION_URI = 'hoard://gamerhoard/session/';

export const sessionUri = (game, session) => SESSION_URI + Buffer.from(JSON.stringify([game, session])).toString('base64url');

export function sessionAddress(id) {
  try {
    const pair = JSON.parse(Buffer.from(id, 'base64url').toString('utf8'));
    if (!Array.isArray(pair) || pair.length !== 2 || !pair.every((part) => typeof part === 'string' && part)) return null;
    return { game: pair[0], session: pair[1] };
  } catch { return null; }
}

import { createHash } from 'node:crypto';
import { gameUri } from '../mcp/library.mjs';
import { knowGet, knowRemember } from './hoard-commons/fam-services.js';

const scope = { sphere: 'personal' };

export async function readGameMemory(game) {
  const uri = gameUri(game.id);
  const known = await knowGet(uri, { scope, timeoutS: 4 });
  if (!known.ok) return { ok: false };
  const entry = known.result?.items?.[0];
  return { ok: true, entry: entry ? { uri, title: entry.title } : null, cached: !!known.cached };
}

export async function publishGameMemory(game) {
  const uri = gameUri(game.id);
  const meta = {
    studio: game.studio || undefined,
    released: game.released || undefined,
    genres: game.genres?.length ? game.genres : undefined,
    platforms: game.platforms?.length ? game.platforms : undefined,
  };
  const item = { uri, kind: 'game', title: game.title, scope, meta };
  const version = createHash('sha256').update(JSON.stringify([item, game.updatedAt])).digest('hex');
  const result = await knowRemember(item, { idempotencyKey: 'game-' + version, timeoutS: 5 });
  if (!result.ok) return { ok: false, queued: !!result.queued };
  return { ok: true, entry: { uri, title: item.title } };
}

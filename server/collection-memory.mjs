import { gameUri } from '../mcp/library.mjs';
import { knowRemember } from './hoard-commons/fam-services.js';

export async function publishCollection(collection, requestId) {
  const games = collection.games.map((game) => ({ title: game.title, uri: gameUri(game.id) }));
  const { id, title } = collection;
  const uri = 'hoard://gamerhoard/list/' + id;
  const result = await knowRemember({
    uri, title, kind: 'list', scope: { sphere: 'personal' },
    text: [title, ...games.map((game) => game.title)].join('\n'),
    meta: { games },
  }, { timeoutS: 6, idempotencyKey: requestId || undefined });
  return result.ok ? { ok: true, uri, title } : { ok: false, queued: !!result.queued };
}

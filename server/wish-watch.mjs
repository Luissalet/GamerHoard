import { callTool } from './hoard-commons/fam-services.js';

export async function watchWish(library, game) {
  const url = game.wish?.url;
  if (!url) return { ok: false, stage: 'missing' };
  const saved = await callTool('links', 'watch_add', { url, kind: 'page', name: game.title, tags: ['game-wishlist'] }, { timeoutS: 25 });
  if (!saved.ok || !saved.data?.id) return { ok: false, stage: 'save' };
  const wish = await library.attachWishWatch(game.id, url, String(saved.data.id));
  if (!wish) return { ok: false, stage: 'changed' };
  return { ok: true, wish, initialCheckFailed: Boolean(saved.data.first_check_error) };
}

export async function wishNews(game) {
  if (!game.wish?.watchId) return { ok: true, items: [] };
  const found = await callTool('links', 'watch_items',
    { watch_id: game.wish.watchId, limit: 10, unread: false }, { timeoutS: 6 });
  if (!found.ok) return { ok: false };
  return {
    ok: true,
    items: (found.data?.items ?? []).map((item) => ({
      id: String(item.id),
      title: item.title || item.url,
      url: item.url,
      familyUri: item.link_id == null ? null : 'hoard://links/link/' + encodeURIComponent(String(item.link_id)),
    })),
  };
}

import { gameUri } from '../mcp/library.mjs';
import { refsAround, refsLink } from './hoard-link.js';
import { callTool } from './hoard-commons/fam-services.js';

const LINK_PREFIX = 'hoard://links/link/';
const RELATION = 'guide';

export async function listGameGuides(game) {
  const uri = gameUri(game.id);
  const graph = await refsAround(uri);
  if (!graph.ok) return { ok: false };
  const root = graph.uri ?? uri;
  const linked = new Set((graph.edges ?? []).filter((edge) => edge.rel === RELATION).map((edge) =>
    edge.from === root ? edge.to : edge.to === root ? edge.from : null));
  return {
    ok: true,
    guides: (graph.nodes ?? []).filter((node) => linked.has(node.uri) && node.uri.startsWith(LINK_PREFIX))
      .map((node) => ({ uri: node.uri, title: node.label || node.uri.split('/').at(-1) })),
  };
}

export async function saveGameGuide(game, url) {
  const saved = await callTool('links', 'save_link', { url, tags: ['game-guide'] }, { timeoutS: 20 });
  if (!saved.ok) return { ok: false, stage: 'save' };
  const link = saved.data;
  if (link?.id == null) return { ok: false, stage: 'save' };
  const uri = LINK_PREFIX + encodeURIComponent(String(link.id));
  const title = link.title || link.url || url;
  const guide = { uri, title };
  const relation = await refsLink(gameUri(game.id), uri, RELATION, { fromLabel: game.title, toLabel: title });
  if (!relation.ok) return { ok: false, stage: 'link' };
  return { ok: true, guide };
}

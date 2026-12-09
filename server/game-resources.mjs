import { gameUri } from '../mcp/library.mjs';
import { refsAround, refsLink, refsUnlink } from './hoard-link.js';
import { parse } from './hoard-commons/fam-open.js';
import { knowGet, knowRecall } from './hoard-commons/fam-services.js';

const RELATION = 'resource';
const SCOPE = { sphere: 'personal' };

export async function referencesByRelation(game, relation) {
  const uri = gameUri(game.id);
  const graph = await refsAround(uri);
  if (!graph.ok) return null;
  const root = graph.uri ?? uri;
  const links = new Map((graph.edges ?? []).filter((edge) => edge.rel === relation).flatMap((edge) => {
    const target = edge.from === root ? edge.to : edge.to === root ? edge.from : null;
    return target ? [[target, edge]] : [];
  }));
  return (graph.nodes ?? []).filter((node) => links.has(node.uri)).map((node) => ({
    uri: node.uri, title: node.label || node.uri.split('/').at(-1),
    app: node.app || parse(node.uri)?.app, locator: links.get(node.uri).note || null,
  }));
}

export async function listGameResources(game) {
  const references = await referencesByRelation(game, RELATION);
  return references ? { ok: true, references } : { ok: false };
}

export async function searchFamilyResources(query) {
  const address = parse(query);
  if (address?.id) {
    const known = await knowGet(address.uri, { scope: SCOPE, timeoutS: 3 });
    return { ok: true, results: [{
      uri: address.uri, title: known.result?.items?.[0]?.title || address.id, app: address.app, locator: address.locator,
    }] };
  }
  if (!query) return { ok: true, results: [] };
  const found = await knowRecall(query, { scope: SCOPE, granularity: 'document', limit: 12, timeoutS: 5 });
  if (!found.ok) return { ok: false };
  const results = new Map();
  for (const hit of found.result?.hits ?? []) {
    const target = parse(hit.uri);
    if (!target?.id || target.app === 'gamerhoard' || results.has(target.uri)) continue;
    results.set(target.uri, {
      uri: target.uri, title: hit.title || target.id, app: target.app, locator: hit.locator || target.locator,
      snippet: typeof hit.snippet === 'string' ? hit.snippet.slice(0, 200) : undefined,
    });
  }
  return { ok: true, results: [...results.values()] };
}

export async function attachGameResource(game, { uri, title, locator }) {
  const address = parse(uri);
  if (!address?.id) return { ok: false };
  const reference = { uri: address.uri, title: title || address.id, app: address.app, locator: locator || address.locator };
  const reply = await refsLink(gameUri(game.id), reference.uri, RELATION,
    { fromLabel: game.title, toLabel: reference.title, note: reference.locator ?? '' });
  return reply.ok ? { ok: true, reference } : { ok: false };
}

export async function detachGameResource(game, uri) {
  const address = parse(uri);
  if (!address?.id) return { ok: false };
  const reply = await refsUnlink(gameUri(game.id), address.uri, RELATION);
  return { ok: reply.ok };
}

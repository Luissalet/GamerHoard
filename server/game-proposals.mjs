// Changes to a game or a collection kept apart until the person keeps or discards each one (hoard-commons/fam-proposals.js).
import { createProposals } from './hoard-commons/fam-proposals.js';
import { gameUri } from '../mcp/library.mjs';
import { tvdbIdOf } from './mapping.mjs';

const FIELDS = ['state', 'rating', 'favorite', 'notes', 'progressPercent', 'ownedPlatforms', 'platforms', 'genres', 'tags', 'studio', 'released', 'coverUrl', 'dlcTotal', 'playtimeMinutes'];
const LABEL = {
  state: 'Estado', rating: 'Nota', favorite: 'Favorito', notes: 'Notas', progressPercent: 'Progreso', ownedPlatforms: 'Plataformas', platforms: 'Plataformas del juego', genres: 'Géneros',
  tags: 'Etiquetas', studio: 'Estudio', released: 'Lanzamiento', coverUrl: 'Portada', dlcTotal: 'Contenido extra', playtimeMinutes: 'Tiempo jugado', wish: 'Lista de deseos', title: 'Nombre',
};
const dlcId = (title) => String(title).trim().toLocaleLowerCase();
const missing = (message) => Object.assign(new Error(message), { code: 'not_found', status: 404, expose: true });

export function gameDocument(game) {
  return {
    ...Object.fromEntries(FIELDS.map((name) => [name, game[name] ?? null])),
    notes: game.notes ?? '', wish: game.wish ? { targetPrice: game.wish.targetPrice, currency: game.wish.currency, url: game.wish.url } : null,
    dlcs: (game.dlcs ?? []).map((d) => ({ id: dlcId(d.title), title: d.title, completed: d.completed, notes: d.notes ?? '' })),
    goals: (game.goals ?? []).map((g) => ({ id: g.id, title: g.title, completed: g.completed })),
    sessions: (game.sessions ?? []).map((s) => ({ id: s.sessionId, playedAt: s.playedAt, minutes: s.minutes, notes: s.notes ?? '' })),
  };
}

export function createGameProposals({ library, dataDir, tools, callTool }) {
  const proposals = createProposals({ app: 'gamerhoard', dataDir });
  const names = new Map();
  const find = async (id) => { try { const game = await library.find(id); names.set(game.id, game); return game; } catch { throw missing('Juego no encontrado'); } };

  proposals.kind('game', {
    load: async (id) => gameDocument(await find(id)),
    title: (id) => names.get(id)?.title ?? id,
    url: (id) => (names.has(id) ? '/show/' + tvdbIdOf(names.get(id)) + '?family=game' : '/open/game/' + encodeURIComponent(id)),
    label: (doc, path) => {
      const [part, key, field] = path.split('/');
      if (LABEL[part]) return LABEL[part];
      const row = doc?.[part]?.find?.((x) => encodeURIComponent(x.id) === key || x.id === decodeURIComponent(key ?? ''));
      if (part === 'sessions') return 'Partida' + (field === 'minutes' ? ', tiempo' : field === 'notes' ? ', nota' : '');
      return (part === 'goals' ? 'Objetivo' : 'Contenido extra') + (row ? ': ' + row.title : '');
    },
    apply: async (ref, value) => {
      const [part, key, field] = ref.parts, game = await find(ref.id);
      if (part === 'wish') return void await library.changeWish(game.id, value ?? null);
      if (FIELDS.includes(part)) return void await library.update(game.id, { [part]: value === undefined ? null : value });
      if (part === 'goals') {
        if (value === undefined) return void await library.removeGoal(game.id, key);
        return void await library.saveGoal(game.id, { goalId: key, ...(field ? { [field]: value } : { title: value.title, completed: value.completed }) });
      }
      if (part === 'dlcs') {
        if (value === undefined) return void await library.removeDlc(game.id, key);
        const now = (game.dlcs ?? []).find((d) => dlcId(d.title) === key);
        const next = field ? { ...now, [field]: value } : value;
        return void await library.dlc(game.id, { title: next.title, completed: next.completed === true, notes: next.notes ?? '' });
      }
      if (part === 'sessions') {
        if (value === undefined) return void await library.removeSession(game.id, key);
        const now = (game.sessions ?? []).find((s) => s.sessionId === key);
        const next = field ? { ...now, [field]: value } : value;
        return void await library.logSession(game.id, { sessionId: key, minutes: next.minutes, playedAt: next.playedAt, notes: next.notes ?? '' });
      }
      throw Object.assign(new Error('Un juego no tiene «' + ref.path + '»'), { status: 400, code: 'invalid_arguments', expose: true });
    },
  });

  proposals.kind('list', {
    load: async (id) => { const list = await library.collection(id).catch(() => null); return list && { title: list.title, games: list.games.map((g) => ({ id: g.id, title: g.title })) }; },
    url: (id) => '/collection/' + id,
    label: (doc, path) => (path === 'title' ? 'Nombre' : 'Juego de la colección'),
    apply: async (ref, value) => {
      const [part, key] = ref.parts, id = Number(ref.id);
      if (part === 'title') await library.saveCollection({ id, title: value });
      else await library.saveCollection(value === undefined ? { id, removeGameIds: [key] } : { id, gameIds: [value.id] });
    },
  });

  // Each write tool, said as the changes it means; the ones not here are kept as a whole call that runs when it is accepted.
  const means = {
    gamer_update: (game, { id: _id, ...patch }) => Object.entries(patch).filter(([name]) => FIELDS.includes(name)).map(([path, after]) => ({ path, after })),
    gamer_add_note: (game, { text }) => [{ path: 'notes', after: [game.notes, String(text ?? '').trim()].filter(Boolean).join('\n\n') }],
    gamer_change_wish: (game, a) => [{ path: 'wish', after: a.remove ? null : { targetPrice: a.targetPrice ?? game.wish?.targetPrice ?? null, currency: a.currency ?? game.wish?.currency ?? 'EUR', url: a.url ?? game.wish?.url ?? '' } }],
    gamer_dlc: (game, { title, completed, notes }) => row(game.dlcs?.find((d) => dlcId(d.title) === dlcId(title)), 'dlcs', dlcId(title), { title, completed, notes }, { title, completed, notes: notes ?? '' }),
    gamer_save_goal: (game, { goalId, title, completed }) => {
      const id = goalId || 'goal-' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
      return row(game.goals?.find((g) => g.id === id), 'goals', id, { title, completed }, { title, completed: completed === true });
    },
    gamer_remove_goal: (_game, { goalId }) => [{ path: 'goals/' + encodeURIComponent(goalId), op: 'delete' }],
    gamer_log_session: (game, { sessionId, minutes, playedAt, notes, planKey }) => planKey ? null
      : row(game.sessions?.find((s) => s.sessionId === sessionId), 'sessions', sessionId, { minutes, playedAt: playedAt && new Date(playedAt).toISOString(), notes }, { playedAt, minutes, notes: notes ?? '' }),
  };
  const row = (now, list, id, fields, whole) => {
    const path = list + '/' + encodeURIComponent(id);
    if (!now) return [{ path, op: 'insert', after: { id, ...whole } }];
    return Object.entries(fields).filter(([name, value]) => value !== undefined && name !== 'title' && value !== now[name]).map(([name, after]) => ({ path: path + '/' + name, after }));
  };

  proposals.tools(tools, {
    call: callTool,
    things: (name, args) => (args.id !== undefined ? [name.endsWith('_collection') ? proposals.uri('list', args.id) : gameUri(names.get(args.id)?.id ?? args.id)] : []),
    propose: async (name, args) => {
      if (name === 'gamer_save_collection' && args.id !== undefined && !args.remove) {
        const games = new Map((await library.games()).map((g) => [g.id, g.title]));
        return { uri: proposals.uri('list', args.id), changes: [...(args.title ? [{ path: 'title', after: args.title }] : []),
          ...(args.gameIds ?? []).map((id) => ({ path: 'games/' + encodeURIComponent(id), op: 'insert', after: { id, title: games.get(id) ?? id } })),
          ...(args.removeGameIds ?? []).map((id) => ({ path: 'games/' + encodeURIComponent(id), op: 'delete' }))] };
      }
      if (args.id === undefined) return null;
      if (!means[name]) { if (!name.endsWith('_collection')) await find(args.id); return null; }
      const game = await find(args.id), changes = means[name](game, args);
      return changes && { uri: gameUri(game.id), changes };
    },
  });
  return proposals;
}

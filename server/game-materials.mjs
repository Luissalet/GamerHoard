// What the library holds, shows and hands to the other apps of the family (x-family.materials in faustus-plugin.json):
// games, collections, play sessions worth telling, reservations, orders and the months somebody played.
import { createHash } from 'node:crypto';
import { existsSync } from 'node:fs';
import { content, data, facts, gallery, image, installMaterials, table, text, thing, video } from './hoard-commons/materials.js';
import { buildIcs } from './hoard-commons/ics.js';
import { gameUri, reservationView } from '../mcp/library.mjs';
import { reservationAddress, reservationUri, sessionAddress, sessionUri } from '../mcp/session-ref.mjs';
import { groupTrackedPurchases, trackedGamePurchases } from './game-handoffs.mjs';
import { activityDates } from './activity-memory.mjs';
import { coverFile } from './game-covers.mjs';

export const STATE = { backlog: 'Pendiente', playing: 'Jugando', paused: 'En pausa', completed: 'Terminado', dropped: 'Abandonado' };
const DAY = new Intl.DateTimeFormat('es-ES', { day: 'numeric', month: 'long', year: 'numeric' });
const MOMENT = new Intl.DateTimeFormat('es-ES', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' });
const MONTH = new Intl.DateTimeFormat('es-ES', { month: 'long', year: 'numeric' });
const rev = (...parts) => 'r-' + createHash('sha1').update(JSON.stringify(parts)).digest('hex').slice(0, 16);
const latest = (...dates) => dates.filter(Boolean).sort().at(-1) ?? null;
const count = (n, one, many) => `${n} ${n === 1 ? one : many}`;
const joined = (...parts) => parts.filter(Boolean).join(', ');
const sessionsOf = (game) => [...(game.sessions ?? [])].sort((a, b) => b.playedAt.localeCompare(a.playedAt));

export function hours(minutes) {
  if (!minutes) return '';
  if (minutes < 60) return `${Math.round(minutes)} min`;
  return `${(minutes / 60).toLocaleString('es-ES', { maximumFractionDigits: minutes < 600 ? 1 : 0 })} h`;
}
const csvCell = (value) => { const s = String(value ?? ''); return /[",\n;]/.test(s) ? `"${s.replaceAll('"', '""')}"` : s; };
const csv = (columns, rows) => '\ufeff' + [columns, ...rows].map((row) => row.map(csvCell).join(',')).join('\n') + '\n';

// ---- games ----
const gameThing = (game) => thing('game', game.id, game.title, {
  created: game.addedAt, updated: latest(game.updatedAt, game.addedAt, sessionsOf(game)[0]?.playedAt),
  revision: rev(game.title, game.state, game.rating, game.notes, game.favorite, game.ownedPlatforms, game.playtimeMinutes, game.progressPercent, game.dlcs, game.goals, game.wish, game.coverUrl),
  summary: joined(STATE[game.state], hours(game.playtimeMinutes), game.rating ? `nota ${game.rating}` : '', game.wish ? 'en la lista de deseos' : '', (game.ownedPlatforms ?? [])[0]),
});

const picture = (library, game) => {
  const local = coverFile(library, game.coverUrl);
  return local ?? (/^https?:/.test(game.coverUrl ?? '') ? game.coverUrl : null);
};

function gamePreview(library, game) {
  const sessions = sessionsOf(game), goals = game.goals ?? [], dlcs = game.dlcs ?? [], cover = picture(library, game);
  const next = reservationView(game).scheduled[0], left = sessions.find((s) => s.recap);
  return [
    ...(cover ? [image(cover, game.title)] : []),
    facts([
      [['Estado', 'Status'], STATE[game.state]], [['Jugado', 'Played'], hours(game.playtimeMinutes)], [['Nota', 'Rating'], game.rating ? `${game.rating} de 10` : ''],
      [['Progreso', 'Progress'], game.progressPercent ? `${game.progressPercent} %` : ''], [['Plataformas', 'Platforms'], (game.ownedPlatforms ?? []).join(', ')],
      [['Estudio', 'Studio'], game.studio], [['Próxima partida', 'Next session'], next ? MOMENT.format(new Date(next.start)) : ''],
      [['Logros', 'Achievements'], game.steamAchievements ? `${game.steamAchievements.unlocked} de ${game.steamAchievements.total}` : ''],
      [['Contenido extra', 'Extra content'], dlcs.length ? `${dlcs.filter((d) => d.completed).length} de ${dlcs.length}` : ''],
      [['Precio que quiero', 'Target price'], game.wish?.targetPrice != null ? `${game.wish.targetPrice} ${game.wish.currency}` : ''],
    ]),
    ...(left ? [text('**Dónde lo dejaste.** ' + left.recap.text.es, { format: 'markdown' })] : []),
    ...(game.notes ? [text(game.notes, { format: 'markdown' })] : []),
    ...(goals.length ? [table(['Objetivo', 'Hecho'], goals.map((g) => [g.title, g.completed ? 'Sí' : '']))] : []),
    ...(sessions.length ? [table(['Cuándo', 'Tiempo', 'Nota'], sessions.map((s) => [MOMENT.format(new Date(s.playedAt)), hours(s.minutes), s.notes ?? '']))] : []),
    ...(!game.notes && game.description ? [text(game.description)] : []),
  ];
}

export function gameMarkdown(game) {
  const list = (title, rows) => (rows.length ? ['', `## ${title}`, '', ...rows] : []);
  return [
    `# ${game.title}`, '',
    ...[['Estado', STATE[game.state]], ['Jugado', hours(game.playtimeMinutes)], ['Nota', game.rating ? `${game.rating} de 10` : ''], ['Plataformas', (game.ownedPlatforms ?? []).join(', ')],
      ['Estudio', game.studio], ['Géneros', (game.genres ?? []).join(', ')]].filter(([, v]) => v).map(([k, v]) => `- ${k}: ${v}`),
    ...(game.notes ? ['', '## Notas', '', game.notes] : []),
    ...list('Objetivos', (game.goals ?? []).map((g) => `- [${g.completed ? 'x' : ' '}] ${g.title}`)),
    ...list('Contenido extra', (game.dlcs ?? []).map((d) => `- [${d.completed ? 'x' : ' '}] ${d.title}`)),
    ...list('Partidas', sessionsOf(game).map((s) => `- ${MOMENT.format(new Date(s.playedAt))}, ${hours(s.minutes)}${s.notes ? `: ${s.notes}` : ''}`)),
  ].join('\n') + '\n';
}

function gameJson(game) {
  const { familySends: _sends, familyOutputs: _outputs, reservationHistory: _history, steamAchievements: _achievements, ...rest } = game;
  return { ...rest, uri: gameUri(game.id) };
}
const gameTable = (games) => csv(['Juego', 'Estado', 'Horas', 'Nota', 'Plataformas', 'Géneros', 'Estudio'],
  games.map((g) => [g.title, STATE[g.state], g.playtimeMinutes ? Math.round(g.playtimeMinutes / 6) / 10 : '', g.rating ?? '', (g.ownedPlatforms ?? []).join('; '), (g.genres ?? []).join('; '), g.studio ?? '']));

const plansIcs = (rows) => buildIcs(rows.map(({ game, plan }) => ({
  uid: `${plan.key}@gamerhoard`, start: plan.start, end: new Date(Date.parse(plan.start) + plan.minutes * 60_000).toISOString(), title: game.title,
  url: reservationUri(game.id, plan.key),
})), { name: rows.length === 1 ? rows[0].game.title : 'Partidas' });

// ---- the months somebody played ----
function months(games) {
  const found = new Map();
  for (const game of games) for (const session of game.sessions ?? []) {
    const key = session.playedAt.slice(0, 7);
    const month = found.get(key) ?? { key, minutes: 0, sessions: 0, last: '', games: new Set() };
    month.minutes += session.minutes; month.sessions += 1; month.games.add(game.id);
    if (session.playedAt > month.last) month.last = session.playedAt;
    found.set(key, month);
  }
  return [...found.values()].sort((a, b) => b.key.localeCompare(a.key));
}
const monthId = (key) => { const [y, m] = key.split('-').map(Number); return `${key}-01--${key}-${String(new Date(Date.UTC(y, m, 0)).getUTCDate()).padStart(2, '0')}`; };
const monthName = (from) => MONTH.format(new Date(from + 'T12:00:00Z'));

export function installGameMaterials(app, { library }) {
  const load = () => library.load();
  const find = (games, id) => games.find((game) => game.id === id) ?? null;
  const kinds = {
    game: {
      list: ({ games }) => games.map(gameThing),
      get: ({ games }, id) => find(games, id),
      preview: (game) => gamePreview(library, game),
      material: (game, type) => type === 'text/markdown' ? content(gameMarkdown(game))
        : type === 'table/csv' ? content(csv(['Cuándo', 'Minutos', 'Nota'], sessionsOf(game).map((s) => [s.playedAt, s.minutes, s.notes ?? ''])))
        : type === 'deadline/ics' ? content(plansIcs(reservationView(game).scheduled.map((plan) => ({ game, plan }))))
        : data(gameJson(game)),
    },
    list: {
      list: ({ collections = [] }) => collections.map((c) => thing('list', c.id, c.title, { revision: rev(c), summary: count(c.gameIds.length, 'juego', 'juegos'), updated: new Date(0).toISOString() })),
      get: ({ games, collections = [] }, id) => {
        const found = collections.find((c) => String(c.id) === id);
        return found && { ...found, games: found.gameIds.map((g) => find(games, g)).filter(Boolean) };
      },
      preview: (list) => [
        ...(list.games.some((g) => picture(library, g)) ? [gallery(list.games.map((g) => ({ g, cover: picture(library, g) })).filter((x) => x.cover).map(({ g, cover }) => image(cover, g.title)), { total: list.games.length })] : []),
        table(['Juego', 'Estado', 'Jugado', 'Nota'], list.games.map((g) => [g.title, STATE[g.state], hours(g.playtimeMinutes), g.rating ?? ''])),
      ],
      material: (list, type) => type === 'table/csv' ? content(gameTable(list.games))
        : type === 'text/markdown' ? content([`# ${list.title}`, '', ...list.games.map((g) => `- ${g.title} (${joined(STATE[g.state], hours(g.playtimeMinutes))})`)].join('\n') + '\n')
        : data({ title: list.title, games: list.games.map(gameJson) }),
    },
    session: {
      // A session with nothing written is already in its game; the ones with a note or a replay are worth finding by themselves.
      list: ({ games }) => games.flatMap((game) => (game.sessions ?? []).filter((s) => s.notes || s.recap || s.replays?.length || s.replay).map((s) => sessionThing(game, s))),
      get: ({ games }, id) => {
        const at = sessionAddress(id), game = at && find(games, at.game), session = game?.sessions?.find((s) => s.sessionId === at.session);
        return session ? { game, session } : null;
      },
      thing: ({ game, session }) => sessionThing(game, session),
      preview: ({ game, session }) => [
        ...(session.recap?.picture ? [image(coverFile(library, session.recap.picture), 'Dónde lo dejaste')] : []),
        text([session.notes, session.recap?.text.es].filter(Boolean).join('\n\n') || 'Sin nota.', { format: 'markdown' }),
        ...(session.recap?.clip && existsSync(session.recap.clip) ? [video(session.recap.clip)] : []),
        facts([[['Juego', 'Game'], game.title], [['Cuándo', 'When'], MOMENT.format(new Date(session.playedAt))], [['Tiempo', 'Time'], hours(session.minutes)],
          [['Repeticiones', 'Replays'], session.replays?.length || (session.replay ? 1 : '')]]),
        ...(picture(library, game) ? [image(picture(library, game), game.title)] : []),
      ],
      material: ({ game, session }) => content(`# ${game.title}, ${DAY.format(new Date(session.playedAt))}\n\n- Tiempo: ${hours(session.minutes)}\n${session.notes ? `\n${session.notes}\n` : ''}${session.recap ? `\n## Dónde lo dejé\n\n${session.recap.text.es}\n` : ''}`),
    },
    reservation: {
      list: ({ games }) => games.flatMap((game) => reservationView(game).scheduled.map((plan) => planThing(game, plan))),
      get: ({ games }, id) => {
        const at = reservationAddress(id), game = at && find(games, at.game), plan = game && reservationView(game, at.key).reservation;
        return plan ? { game, plan } : null;
      },
      thing: ({ game, plan }) => planThing(game, plan),
      preview: ({ game, plan }) => [
        facts([[['Juego', 'Game'], game.title], [['Cuándo', 'When'], MOMENT.format(new Date(plan.start))], [['Duración', 'Length'], hours(plan.minutes)],
          [['Estado', 'Status'], { planned: 'Reservada', done: 'Jugada', cancelled: 'Cancelada' }[plan.state]]]),
        ...(picture(library, game) ? [image(picture(library, game), game.title)] : []),
        ...((game.goals ?? []).some((g) => !g.completed) ? [table(['Objetivos por hacer'], game.goals.filter((g) => !g.completed).map((g) => [g.title]))] : []),
      ],
      material: ({ game, plan }, type) => type === 'deadline/ics' ? content(plansIcs([{ game, plan }]))
        : data({ title: game.title, start: plan.start, end: new Date(Date.parse(plan.start) + plan.minutes * 60_000).toISOString(), minutes: plan.minutes, state: plan.state,
          uri: reservationUri(game.id, plan.key), game: gameUri(game.id) }),
    },
    purchase: {
      list: (db) => orders(db).map((order) => thing('purchase', order.id, order.orderRef ? `Pedido ${order.orderRef}` : `Pedido de ${order.lines[0].title}`, {
        updated: latest(order.receipt?.checkedAt, ...order.lines.map((l) => l.updatedAt)), revision: rev(order.lines, order.receipt),
        summary: joined({ pending: 'por llegar', received: 'recibido', unchecked: 'sin comprobar' }[order.status], order.lines.map((l) => l.title).join(', ')),
      })),
      get: (db, id) => orders(db).find((order) => order.id === id) ?? null,
      preview: (order) => [table(['Juego', 'Pedidos', 'Recibidos'], orderRows(order)), facts([[['Pedido', 'Order'], order.orderRef], [['Moneda', 'Currency'], order.currency],
        [['Última consulta', 'Last checked'], order.receipt ? MOMENT.format(new Date(order.receipt.checkedAt)) : '']])],
      material: (order, type) => type === 'table/csv' ? content(csv(['Juego', 'Pedidos', 'Recibidos'], orderRows(order)))
        : data({ orderRef: order.orderRef, currency: order.currency, status: order.status, shipment: order.result, lines: order.lines.map(({ gameId, title, quantity }) => ({ uri: gameUri(gameId), title, quantity })) }),
    },
    activity: {
      list: ({ games }) => months(games).map((m) => thing('activity', monthId(m.key), `Partidas de ${monthName(m.key + '-01')}`, {
        updated: m.last, revision: rev(m.minutes, m.sessions, m.games.size), summary: joined(hours(m.minutes), count(m.sessions, 'partida', 'partidas'), count(m.games.size, 'juego', 'juegos')),
      })),
      get: async (_db, id) => { const dates = activityDates(id); return dates ? { ...dates, report: await library.activity({ ...dates, limit: 100 }) } : null; },
      preview: ({ report }) => [
        table(['Juego', 'Tiempo', 'Partidas'], report.games.map((g) => [g.title, hours(g.minutes), g.sessions])),
        facts([[['Tiempo', 'Time'], hours(report.totals.minutes)], [['Partidas', 'Sessions'], report.totals.sessions], [['Días jugados', 'Days played'], report.totals.days]]),
      ],
      material: ({ from, to, report }, type) => type === 'table/csv' ? content(csv(['Juego', 'Minutos', 'Partidas'], report.games.map((g) => [g.title, g.minutes, g.sessions])))
        : content([`# Partidas del ${DAY.format(new Date(from + 'T12:00:00Z'))} al ${DAY.format(new Date(to + 'T12:00:00Z'))}`, '',
          `${hours(report.totals.minutes) || '0 min'} en ${count(report.totals.sessions, 'partida', 'partidas')} y ${count(report.totals.days, 'día', 'días')}.`, '',
          ...report.games.map((g) => `- ${g.title}: ${hours(g.minutes)}, ${count(g.sessions, 'partida', 'partidas')}`)].join('\n') + '\n'),
    },
  };
  const orders = ({ games, orderReceipts }) => groupTrackedPurchases(trackedGamePurchases(games), orderReceipts);
  const orderRows = (order) => order.lines.map((line) => [line.title, line.quantity ?? '', order.receipt?.lines.find((r) => r.gameId === line.gameId)?.received ?? '']);
  const sessionThing = (game, s) => thing('session', sessionAddressId(sessionUri(game.id, s.sessionId)), `${game.title}, ${DAY.format(new Date(s.playedAt))}`,
    { created: s.playedAt, updated: s.playedAt, revision: rev(s.minutes, s.notes, s.playedAt, s.replays?.length, s.recap?.text.es), summary: joined(hours(s.minutes), s.notes || s.recap?.text.es) });
  const planThing = (game, plan) => thing('reservation', sessionAddressId(reservationUri(game.id, plan.key)), `Partida a ${game.title}`,
    { updated: latest(game.updatedAt), revision: plan.revision, summary: joined(MOMENT.format(new Date(plan.start)), hours(plan.minutes)) });

  installMaterials(app, {
    app: 'gamerhoard',
    things: async (q) => {
      const db = await load();
      const wanted = Object.entries(kinds).filter(([name]) => !q.kinds || q.kinds.includes(name));
      if (q.id !== undefined && q.id !== null) {
        const out = [];
        for (const [name, kind] of wanted) {
          const got = await kind.get(db, q.id);
          if (got) out.push(...(kind.thing ? [kind.thing(got)] : kind.list(db).filter((row) => row.id === String(q.id))));
        }
        return out;
      }
      const needle = fold(q.text);
      return wanted.flatMap(([, kind]) => kind.list(db)).map((row) => {
        const game = needle && row.kind === 'game' ? find(db.games, row.id) : null;
        return game && fold([game.notes, game.studio, ...(game.genres ?? []), ...(game.tags ?? [])].join(' ')).includes(needle) ? { ...row, matched: true } : row;
      });
    },
    preview: async (ref) => { const got = await kinds[ref.kind]?.get(await load(), ref.id); return got ? kinds[ref.kind].preview(got) : null; },
    material: async (ref, type) => { const got = await kinds[ref.kind]?.get(await load(), ref.id); return got ? kinds[ref.kind].material(got, type) : null; },
  });
}

const fold = (value) => String(value ?? '').normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().trim();
const sessionAddressId = (uri) => uri.slice(uri.lastIndexOf('/') + 1);

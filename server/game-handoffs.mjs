import { familyFingerprint, gameUri, reservationDestination, reservationOf, reservationView } from '../mcp/library.mjs';
import { planGame, planUri } from '../mcp/session-ref.mjs';
import { callTool } from './hoard-commons/fam-services.js';

const tools = {
  agenda: ['people', 'agenda_put_milestone'],
  prepare: ['silver', 'prepare_game_session'],
  purchase: ['hermes', 'track_purchase_lines'],
};

function deliveryView(entry, gameId) {
  const { key, action, orderRef, start, args, response, updatedAt } = entry;
  return {
    key, action, orderRef, start, updatedAt, requestId: args.request_id, reservationKey: action === 'purchase' ? undefined : args.origin.locator,
    status: response?.status ?? 'pending', retryable: response?.retryable,
    code: response?.code, jobId: response?.job_id, result: response?.result, format: args.payload.format,
    quantity: action === 'purchase' ? args.payload.lines.find((line) => line.line_id === gameId)?.quantity : undefined,
  };
}

async function shipmentLines(uri) {
  const target = uri.match(/^hoard:\/\/(?:hermes|phileas)\/shipment\/(.+)$/);
  if (!target) return null;
  let shipment;
  try { shipment = decodeURIComponent(target[1]); }
  catch { return null; }
  const found = await callTool('hermes', 'shipment_purchase_lines', { shipment }, { timeoutS: 6 });
  return found.ok ? found.data?.order?.lines ?? [] : null;
}

function purchaseQuantities({ line_id, quantity, received, pending }) {
  return { lineId: line_id, quantity, received, pending };
}

export async function readPurchaseProgress(game, uri) {
  const purchase = (game.familyOutputs ?? []).find((row) => row.action === 'purchase' && row.result.uri === uri);
  if (!purchase) return { ok: false };
  const lines = await shipmentLines(purchase.result.uri);
  if (!lines) return { ok: false };
  const matches = lines.filter((line) => line.line_id === game.id || line.item?.uri === gameUri(game.id));
  return { ok: true, lines: matches.map(purchaseQuantities), result: purchase.result };
}

export function gameDeliveries(game) {
  return (game.familySends ?? []).map((entry) => deliveryView(entry, game.id)).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
}

function confirmedPreparation(game) {
  return game.familySends?.findLast((entry) => entry.action === 'prepare' && entry.response?.status === 'done');
}

export function lastPreparation(game) {
  const format = confirmedPreparation(game)?.args.payload.format;
  return format ? { format } : null;
}

export function gameFamilyOutputs(game) {
  return (game.familyOutputs ?? []).map((output) => {
    if (output.action !== 'purchase') return output;
    const confirmed = game.familySends?.findLast((entry) => entry.key === output.key && entry.response?.status === 'done');
    if (!confirmed) return output;
    const { project, scope, payload } = confirmed.args;
    return {
      ...output, purchaseContext: {
        project, scope, currency: payload.currency, quantity: payload.lines.find((line) => line.line_id === game.id)?.quantity,
      },
    };
  });
}

export function trackedGamePurchases(games) {
  return games.flatMap((game) => {
    const confirmed = new Map((game.familySends ?? [])
      .filter((entry) => entry.action === 'purchase' && entry.response?.status === 'done')
      .map((entry) => [entry.key, deliveryView(entry, game.id)]));
    return (game.familyOutputs ?? []).filter((output) => output.action === 'purchase').map((output) => {
      const delivery = confirmed.get(output.key);
      return {
        key: output.key, gameId: game.id, title: game.title, orderRef: output.orderRef, result: output.result,
        currency: /^purchase:([^:]+):/.exec(output.key)?.[1],
        requestId: delivery?.requestId, quantity: delivery?.quantity, updatedAt: delivery?.updatedAt,
      };
    });
  }).sort((a, b) => (b.updatedAt ?? '').localeCompare(a.updatedAt ?? ''));
}

export function groupTrackedPurchases(purchases, receipts = {}) {
  const orders = new Map();
  for (const purchase of purchases) {
    const { result, currency, orderRef } = purchase;
    const key = JSON.stringify([result.uri, currency ?? '']);
    if (!orders.has(key)) {
      const id = familyFingerprint(key);
      orders.set(key, { key, id, familyUri: 'hoard://gamerhoard/purchase/' + id, result, currency, orderRef, lines: [], receipt: receipts[key] });
    }
    orders.get(key).lines.push(purchase);
  }
  return [...orders.values()].map((order) => ({ ...order, status: trackedOrderStatus(order) }));
}

function trackedOrderStatus(order) {
  const received = order.receipt?.lines ?? [];
  const matched = order.lines.map((line) => received.find((receipt) =>
    receipt.gameId === line.gameId && (line.quantity === undefined || receipt.quantity === line.quantity)));
  if (matched.some((line) => line && line.pending > 0)) return 'pending';
  return matched.every((line) => line?.pending === 0) ? 'received' : 'unchecked';
}

export async function trackedOrderCounts(library) {
  const { games, orderReceipts } = await library.load();
  const counts = { pending: 0, received: 0, unchecked: 0 };
  for (const { status } of groupTrackedPurchases(trackedGamePurchases(games), orderReceipts)) counts[status]++;
  return counts;
}

export async function findTrackedOrder(library, id) {
  const { games, orderReceipts } = await library.load();
  return groupTrackedPurchases(trackedGamePurchases(games), orderReceipts).find((order) => order.id === id);
}

function orderReceipt(order, lines, checkedAt) {
  const byId = new Map(order.lines.map((line) => [line.gameId, line]));
  const byUri = new Map(order.lines.map((line) => [gameUri(line.gameId), line]));
  const received = lines.flatMap((line) => {
    const purchase = byId.get(line.line_id) ?? byUri.get(line.item?.uri);
    return purchase ? [{ ...purchaseQuantities(line), gameId: purchase.gameId, title: purchase.title }] : [];
  });
  return { ok: true, lines: received, result: order.result, checkedAt };
}

export async function readTrackedOrderProgress(library, orderKey) {
  const { receipts: [found] } = await refreshTrackedOrderReceipts(library, [orderKey]);
  if (!found) return { ok: false };
  const { key, ...receipt } = found;
  return receipt;
}

export async function refreshTrackedOrderReceipts(library, orderKeys) {
  const selected = orderKeys == null ? null : new Set(orderKeys);
  const orders = groupTrackedPurchases(trackedGamePurchases(await library.games()));
  const byShipment = new Map();
  for (const order of orders) {
    if (selected && !selected.has(order.key)) continue;
    const uri = order.result.uri;
    if (!byShipment.has(uri)) byShipment.set(uri, []);
    byShipment.get(uri).push(order);
  }
  const receipts = [];
  const shipments = [...byShipment];
  const concurrentLookups = 4;
  for (let index = 0; index < shipments.length; index += concurrentLookups) {
    const checked = await Promise.all(shipments.slice(index, index + concurrentLookups).map(async ([uri, related]) => {
      const checkedAt = new Date().toISOString();
      const lines = await shipmentLines(uri).catch(() => null);
      return related.map((order) => ({ key: order.key, ...(lines ? orderReceipt(order, lines, checkedAt) : { ok: false }) }));
    }));
    receipts.push(...checked.flat());
  }
  await library.saveOrderReceipts(receipts.filter((receipt) => receipt.ok));
  return { receipts };
}

export function pendingGameDeliveries(games) {
  const pending = games.flatMap((game) => gameDeliveries(game)
    .filter((entry) => entry.status === 'pending' || (entry.status === 'failed' && entry.retryable))
    .map((entry) => ({ ...entry, gameId: game.id, title: game.title })));
  const unique = new Map(pending.map((entry) => [entry.requestId, entry]));
  return [...unique.values()].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
}

/** What a reservation or an order belongs to when nobody names a project: the library itself. Nothing has to exist elsewhere to send it. */
export const LIBRARY_PROJECT = { name: 'GamerHoard', ref: { uri: 'hoard://gamerhoard/library', revision: '1' }, scope: { sphere: 'personal' } };

export async function playProjects() {
  const found = await callTool('atlas', 'atlas_projects', { state: 'active' }, { timeoutS: 6 });
  return {
    ok: true,
    projects: [LIBRARY_PROJECT, ...(found.ok ? found.data?.projects ?? [] : []).map((row) => ({
      name: row.name,
      ref: { uri: 'hoard://atlas/project/' + encodeURIComponent(row.id),
        revision: String(row.revision ?? familyFingerprint([row.id, row.name, row.sphere, row.state, row.created])) },
      scope: { sphere: row.sphere, project: row.id },
    }))],
  };
}

function makeDispatch(key, action, origin, scope, project, payload, start) {
  const body = { v: 1, flow_id: 'gamer-' + familyFingerprint([origin.uri, key]), origin, scope, project, payload };
  const args = { ...body, request_id: 'gamer-' + familyFingerprint(body) };
  return { key, action, args, orderRef: payload.order_ref, start };
}

function agendaDispatch(game, reservation, scope, project) {
  const origin = { uri: planUri(game.id), locator: reservation.key, revision: reservation.revision };
  const payload = {
    key: reservation.key, caption: game.title, start: reservation.start, state: reservation.state,
    end: new Date(Date.parse(reservation.start) + reservation.minutes * 60_000).toISOString(),
  };
  return makeDispatch('agenda:' + reservation.key, 'agenda', origin, scope, project, payload, reservation.start);
}

function linkedAgendaDispatch(game, reservation) {
  const last = (game.familySends ?? []).findLast((row) =>
    row.key === 'agenda:' + reservation.key && row.response?.status === 'done');
  return last ? agendaDispatch(game, reservation, last.args.scope, last.args.project) : null;
}

/** What the app that prepares the game needs to know of a reservation: what to play, what it is called and when. */
function prepareDispatch(game, reservation, scope, project, format) {
  const origin = { uri: planUri(game.id), locator: reservation.key, revision: reservation.revision };
  const payload = {
    game: { uri: gameUri(game.id), revision: game.updatedAt }, session_key: reservation.key, format, caption: game.title,
    start: reservation.start, end: new Date(Date.parse(reservation.start) + reservation.minutes * 60_000).toISOString(),
    ...(reservation.state === 'cancelled' ? { state: 'cancelled' } : {}),
  };
  return makeDispatch('prepare:' + reservation.key, 'prepare', origin, scope, project, payload, reservation.start);
}

/** A prepared game follows its reservation: the same battle learns the new time, or that it was cancelled. */
async function refreshPreparation(library, id, key) {
  const game = await library.find(id);
  const reservation = reservationOf(game, key);
  const last = (game.familySends ?? []).findLast((row) => row.key === 'prepare:' + key && row.response?.status === 'done');
  if (!reservation || !last || !['planned', 'cancelled'].includes(reservation.state)) return;
  const sent = last.args.payload;
  if (sent.start === reservation.start && (sent.state ?? 'planned') === reservation.state
    && Date.parse(sent.end) === Date.parse(reservation.start) + reservation.minutes * 60_000) return;
  const dispatch = prepareDispatch(game, reservation, last.args.scope, last.args.project, sent.format);
  await runHandoff(library, id, await library.beginFamilySend(id, dispatch));
}

export async function receiveFamilyDelivery(library, name, args) {
  const response = await library.receiveFamilyChange(name, args);
  const original = args?.payload?.original;
  const game = name === 'agenda_apply_change' && response.status === 'done' ? planGame(original?.uri) : null;
  if (game) void refreshPreparation(library, game, args.payload.key).catch(() => undefined);
  return response;
}

const agendaQueue = new Map();
const liveSends = new Map();

export async function changePlanWithAgenda(library, id, input, options) {
  const result = await library.changePlayPlanWithFamily(id, input, options, linkedAgendaDispatch);
  if (options?.key) void refreshPreparation(library, id, options.key).catch(() => undefined);
  return dispatchLinkedUpdate(library, id, result);
}

export async function logSessionWithAgenda(library, id, input) {
  return dispatchLinkedUpdate(library, id, await library.logSessionWithFamily(id, input, linkedAgendaDispatch));
}

export async function unlinkSessionWithAgenda(library, id, key, sessionId) {
  const result = await library.unlinkReservedSession(id, key, sessionId, linkedAgendaDispatch);
  void refreshPreparation(library, id, key).catch(() => undefined);
  return dispatchLinkedUpdate(library, id, result);
}

function dispatchLinkedUpdate(library, id, { queued, ...result }) {
  if (!queued) return result;
  void runHandoff(library, id, queued).catch(() => undefined);
  return { ...result, agendaQueued: true };
}

function runHandoff(library, id, { entry, created = false }) {
  const key = JSON.stringify([library.path, entry.args.request_id]);
  const live = liveSends.get(key);
  if (live) return live;
  const slot = entry.action === 'agenda' ? JSON.stringify([library.path, id, entry.key]) : null;
  const previous = slot ? agendaQueue.get(slot) : undefined;
  const submit = () => created ? submitHandoff(library, id, entry) : recoverHandoff(library, id, entry);
  const task = Promise.resolve(previous).then(submit, submit).finally(() => {
    liveSends.delete(key);
    if (slot && agendaQueue.get(slot) === task) agendaQueue.delete(slot);
  });
  liveSends.set(key, task);
  if (slot) agendaQueue.set(slot, task);
  return task;
}

export async function sendGameHandoff(library, game, input = {}) {
  const { action } = input;
  const fail = (code) => ({ status: 'failed', code, retryable: false });
  if (action === 'prepare' && input.reusePreparation === true) {
    const saved = confirmedPreparation(game);
    if (!saved) return fail('preparation_missing');
    input = { ...input, format: saved.args.payload.format, project: saved.args.project, scope: saved.args.scope };
  }
  const project = input.project ?? LIBRARY_PROJECT.ref;
  const scope = input.scope ?? LIBRARY_PROJECT.scope;
  if (!Object.hasOwn(tools, action) || !project?.uri || !project.revision || !scope?.sphere) return fail('invalid_arguments');
  const reservation = reservationOf(game, input.reservationKey);
  const gameRef = { uri: gameUri(game.id), revision: game.updatedAt };
  let dispatch;
  if (action === 'purchase') {
    const order_ref = String(input.orderRef ?? '').trim();
    const currency = String(input.currency ?? '').trim().toUpperCase();
    if (!order_ref || !currency) return fail('missing_order');
    const quantity = Number(input.quantity ?? 1);
    if (!Number.isFinite(quantity) || quantity <= 0) return fail('invalid_quantity');
    const lines = [{ line_id: game.id, item: gameRef, quantity, unit: 'unit' }];
    const others = Array.isArray(input.additionalLines)
      ? new Map(input.additionalLines.map((line) => [line?.gameId, Number(line?.quantity ?? 1)]))
      : new Map();
    others.delete(game.id);
    if (others.size) {
      const games = new Map((await library.games()).map((row) => [row.id, row]));
      for (const [id, units] of [...others].sort(([a], [b]) => String(a).localeCompare(String(b)))) {
        const item = games.get(id);
        if (!item) return fail('game_missing');
        if (!Number.isFinite(units) || units <= 0) return fail('invalid_quantity');
        lines.push({ line_id: id, item: { uri: gameUri(id), revision: item.updatedAt }, quantity: units, unit: 'unit' });
      }
    }
    const payload = { order_ref, currency, lines };
    dispatch = makeDispatch('purchase:' + currency + ':' + order_ref, action, gameRef, scope, project, payload);
  } else {
    if (!reservation || (action === 'prepare' && reservation.state !== 'planned')) return fail('reservation_missing');
    if (action === 'agenda') dispatch = agendaDispatch(game, reservation, scope, project);
    else {
      const format = String(input.format ?? '').trim() || 'libre';
      dispatch = prepareDispatch(game, reservation, scope, project, format);
    }
  }
  return runHandoff(library, game.id, await library.beginFamilySend(game.id, dispatch));
}

export async function sendUpcomingAgenda(library, game, input) {
  const now = Date.now();
  const upcoming = reservationView(game).scheduled.filter((plan) => Date.parse(plan.start) + plan.minutes * 60_000 > now);
  const deliveries = [];
  const concurrentSends = 4;
  for (let index = 0; index < upcoming.length; index += concurrentSends) {
    const current = await library.find(game.id);
    const group = await Promise.all(upcoming.slice(index, index + concurrentSends).map(async ({ key }) => {
      if (reservationOf(current, key)?.state !== 'planned') return null;
      const saved = reservationDestination(current, key, 'agenda');
      const delivery = saved ? { status: 'done', result: saved }
        : await sendGameHandoff(library, current, { ...input, action: 'agenda', reservationKey: key });
      return { reservationKey: key, ...delivery };
    }));
    deliveries.push(...group.filter(Boolean));
  }
  return { deliveries };
}

export async function resumeGameHandoff(library, game, requestId) {
  const entry = (game.familySends ?? []).find((row) => row.args.request_id === requestId);
  if (!entry) return { status: 'failed', request_id: requestId, code: 'delivery_missing', retryable: false };
  return runHandoff(library, game.id, { entry });
}

async function recoverHandoff(library, id, entry) {
  if (entry.response?.status === 'done') return entry.response;
  const requestId = entry.args.request_id;
  const [app] = tools[entry.action];
  const found = await callTool(app, 'family_delivery_get', { request_id: requestId }, { timeoutS: 6 });
  if (found.ok && found.data?.request_id === requestId && found.data.status === 'missing') {
    if (entry.action === 'agenda') {
      const current = reservationOf(await library.find(id), entry.args.origin.locator);
      if (current?.revision !== entry.args.origin.revision) {
        return library.finishFamilySend(id, requestId, {
          status: 'failed', request_id: requestId, code: 'superseded', retryable: false,
        });
      }
    }
    return submitHandoff(library, id, entry);
  }
  const response = asResponse(found, requestId);
  if (!found.ok || response.code === 'invalid_response') {
    return { status: 'failed', request_id: requestId, code: 'lookup_unavailable', retryable: true };
  }
  return library.finishFamilySend(id, requestId, response);
}

function asResponse(sent, requestId) {
  const response = sent.data;
  if (!sent.ok) return { status: 'failed', request_id: requestId, code: sent.kind, retryable: true };
  if (response?.request_id === requestId && (
    ['pending', 'failed'].includes(response.status)
      || (response.status === 'done' && response.result?.uri && response.result.revision)
  )) return response;
  return { status: 'failed', request_id: requestId, code: 'invalid_response', retryable: true };
}

async function submitHandoff(library, id, entry) {
  const [app, operation] = tools[entry.action];
  const sent = await callTool(app, operation, entry.args, { timeoutS: 12 });
  return library.finishFamilySend(id, entry.args.request_id, asResponse(sent, entry.args.request_id));
}

import { familyFingerprint, gameUri, reservationOf } from '../mcp/library.mjs';
import { planUri } from '../mcp/session-ref.mjs';
import { callTool } from './hoard-commons/fam-services.js';

const tools = {
  agenda: ['people', 'agenda_put_milestone'],
  prepare: ['silver', 'prepare_game_session'],
  purchase: ['hermes', 'track_purchase_lines'],
};

function deliveryView(entry) {
  const { action, orderRef, start, args, response, updatedAt } = entry;
  return {
    action, orderRef, start, updatedAt, requestId: args.request_id, reservationKey: action === 'purchase' ? undefined : args.origin.locator,
    status: response?.status ?? 'pending', retryable: response?.retryable,
    code: response?.code, jobId: response?.job_id, result: response?.result, format: args.payload.format,
    quantity: action === 'purchase' ? args.payload.lines[0]?.quantity : undefined,
  };
}

export async function readPurchaseProgress(game, uri) {
  const purchase = (game.familyOutputs ?? []).find((row) => row.action === 'purchase' && row.result.uri === uri);
  const target = purchase?.result.uri.match(/^hoard:\/\/(?:hermes|phileas)\/shipment\/(.+)$/);
  if (!target) return { ok: false };
  let shipment;
  try { shipment = decodeURIComponent(target[1]); }
  catch { return { ok: false }; }
  const found = await callTool('hermes', 'shipment_purchase_lines', { shipment }, { timeoutS: 6 });
  if (!found.ok) return { ok: false };
  const order = found.data?.order;
  const lines = (order?.lines ?? []).filter((line) => line.line_id === game.id || line.item?.uri === gameUri(game.id));
  return {
    ok: true, lines: lines.map(({ line_id, quantity, received, pending }) => ({ lineId: line_id, quantity, received, pending })),
    result: purchase.result,
  };
}

export function gameDeliveries(game) {
  return (game.familySends ?? []).map(deliveryView).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
}

export function pendingGameDeliveries(games) {
  return games.flatMap((game) => gameDeliveries(game)
    .filter((entry) => entry.status === 'pending' || (entry.status === 'failed' && entry.retryable))
    .map((entry) => ({ ...entry, gameId: game.id, title: game.title })))
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
}

export async function playProjects() {
  const found = await callTool('atlas', 'atlas_projects', { state: 'active' }, { timeoutS: 6 });
  if (!found.ok) return { ok: false };
  return {
    ok: true,
    projects: (found.data?.projects ?? []).map((row) => ({
      name: row.name,
      ref: { uri: 'hoard://atlas/project/' + encodeURIComponent(row.id),
        revision: String(row.revision ?? familyFingerprint([row.id, row.name, row.sphere, row.state, row.created])) },
      scope: { sphere: row.sphere, project: row.id },
    })),
  };
}

export async function sendGameHandoff(library, game, input = {}) {
  const { action, project, scope } = input;
  const fail = (code) => ({ status: 'failed', code, retryable: false });
  if (!Object.hasOwn(tools, action) || !project?.uri || !project.revision || !scope?.sphere) return fail('invalid_arguments');
  const reservation = reservationOf(game, input.reservationKey);
  const title = game.title;
  const gameRef = { uri: gameUri(game.id), revision: game.updatedAt };
  let origin = gameRef;
  let key;
  let payload;

  if (action === 'purchase') {
    const order_ref = String(input.orderRef ?? '').trim();
    const currency = String(input.currency ?? '').trim().toUpperCase();
    if (!order_ref || !currency) return fail('missing_order');
    const quantity = Number(input.quantity ?? 1);
    if (!Number.isFinite(quantity) || quantity <= 0) return fail('invalid_quantity');
    key = 'purchase:' + currency + ':' + order_ref;
    payload = { order_ref, currency, lines: [{ line_id: game.id, item: gameRef, quantity, unit: 'unit' }] };
  } else {
    if (!reservation || (action === 'prepare' && reservation.state !== 'planned')) return fail('reservation_missing');
    origin = { uri: planUri(game.id), locator: reservation.key, revision: reservation.revision };
    key = action + ':' + reservation.key;
    if (action === 'agenda') {
      payload = {
        key: reservation.key, caption: title, start: reservation.start, state: reservation.state,
        end: new Date(Date.parse(reservation.start) + reservation.minutes * 60_000).toISOString(),
      };
    } else {
      const format = String(input.format ?? '').trim();
      if (!format) return fail('missing_format');
      payload = { game: gameRef, session_key: reservation.key, format };
    }
  }

  const body = { v: 1, flow_id: 'gamer-' + familyFingerprint([origin.uri, key]), origin, scope, project, payload };
  const args = { ...body, request_id: 'gamer-' + familyFingerprint(body) };
  const { entry, created } = await library.beginFamilySend(game.id, {
    key, action, args, orderRef: payload.order_ref, start: action === 'purchase' ? undefined : reservation.start,
  });
  return created ? submitHandoff(library, game.id, entry) : recoverHandoff(library, game.id, entry);
}

export async function resumeGameHandoff(library, game, requestId) {
  const entry = (game.familySends ?? []).find((row) => row.args.request_id === requestId);
  if (!entry) return { status: 'failed', request_id: requestId, code: 'delivery_missing', retryable: false };
  return recoverHandoff(library, game.id, entry);
}

async function recoverHandoff(library, id, entry) {
  if (entry.response?.status === 'done') return entry.response;
  const requestId = entry.args.request_id;
  const [app] = tools[entry.action];
  const found = await callTool(app, 'family_delivery_get', { request_id: requestId }, { timeoutS: 6 });
  if (found.ok && found.data?.request_id === requestId && found.data.status === 'missing') {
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

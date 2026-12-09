import { familyFingerprint, gameUri, reservationOf } from '../mcp/library.mjs';
import { planUri } from '../mcp/session-ref.mjs';
import { callTool } from './hoard-commons/fam-services.js';

const tools = {
  agenda: ['people', 'agenda_put_milestone'],
  prepare: ['silver', 'prepare_game_session'],
  purchase: ['hermes', 'track_purchase_lines'],
};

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
    key = 'purchase:' + currency + ':' + order_ref;
    payload = { order_ref, currency, lines: [{ line_id: game.id, item: gameRef, quantity: 1, unit: 'unit' }] };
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
  const [app, operation] = tools[action];
  const sent = await callTool(app, operation, args, { timeoutS: 12 });
  if (!sent.ok) return { status: 'failed', request_id: args.request_id, code: sent.kind, retryable: true };
  const response = sent.data;
  if (response?.status === 'pending' || response?.status === 'failed') return response;
  if (response?.status !== 'done' || response.request_id !== args.request_id || !response.result?.uri || !response.result.revision) {
    return { status: 'failed', request_id: args.request_id, code: 'invalid_response', retryable: true };
  }
  await library.saveFamilyOutput(game.id, { key, action, result: response.result, orderRef: payload.order_ref, start: action === 'purchase' ? undefined : reservation.start });
  return response;
}

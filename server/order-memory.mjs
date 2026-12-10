import { gameUri } from '../mcp/library.mjs';
import { findTrackedOrder } from './game-handoffs.mjs';
import { knowRemember } from './hoard-commons/fam-services.js';

export async function publishTrackedOrder(library, { id, language, requestId } = {}) {
  const order = await findTrackedOrder(library, id);
  if (!order) throw new Error('Pedido no encontrado');
  const spanish = !language || String(language).startsWith('es');
  const title = (spanish ? 'Pedido' : 'Order') + ' · ' + (order.orderRef ?? order.lines[0].title);
  const games = order.lines.map(({ gameId, title: gameTitle, quantity }) => {
    const receipt = order.receipt?.lines.find((entry) => entry.gameId === gameId &&
      (quantity === undefined || entry.quantity === quantity));
    return {
      uri: gameUri(gameId), title: gameTitle, quantity: quantity ?? receipt?.quantity,
      ...(receipt ? { received: receipt.received, pending: receipt.pending } : {}),
    };
  });
  const checkedAt = order.receipt?.checkedAt;
  const text = [
    title + (order.currency ? ' · ' + order.currency : ''),
    ...games.map((game) => [
      game.title,
      game.quantity === undefined ? null : game.quantity + (spanish ? ' pedidas' : ' ordered'),
      game.received === undefined ? null : game.received + (spanish ? ' recibidas' : ' received'),
      game.pending === undefined ? null : game.pending + (spanish ? ' pendientes' : ' pending'),
      game.uri,
    ].filter(Boolean).join(' · ')),
    checkedAt ? (spanish ? 'Última consulta' : 'Last checked') + ' · ' + checkedAt : null,
  ].filter(Boolean).join('\n');
  const item = {
    uri: order.familyUri, title, kind: 'purchase', scope: { sphere: 'personal' }, text,
    meta: { order_ref: order.orderRef, currency: order.currency, shipment: order.result, checked_at: checkedAt, games },
  };
  const result = await knowRemember(item, { timeoutS: 6, idempotencyKey: requestId || undefined });
  return result.ok ? { ok: true, uri: item.uri } : { ok: false, queued: !!result.queued };
}

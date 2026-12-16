import { receiveFamilyDelivery } from '../server/game-handoffs.mjs';

const text = { type: 'string' };
const ref = {
  type: 'object', properties: { uri: text, locator: text, revision: text }, required: ['uri', 'revision'],
};
const envelope = (payload) => ({
  type: 'object',
  properties: {
    v: { type: 'number', const: 1 }, request_id: text, flow_id: text, origin: ref, project: ref,
    scope: { type: 'object', properties: { sphere: text, project: text, world: text }, required: ['sphere'] },
    payload,
  },
  required: ['v', 'request_id', 'flow_id', 'origin', 'scope', 'project', 'payload'],
});

export const deliveryTools = [
  {
    name: 'agenda_apply_change',
    description: 'Aplicar un cambio de fecha o estado de la agenda a una reserva de juego.',
    inputSchema: envelope({
      type: 'object', properties: { original: ref, key: text, start: text, end: text, state: { enum: ['planned', 'done', 'cancelled'] } },
      required: ['original', 'key', 'start', 'state'],
    }),
  },
  {
    name: 'attach_game_replay',
    description: 'Adjuntar o actualizar una repetición y sus turnos destacados en una partida jugada. Conserva las otras repeticiones de la sesión.',
    inputSchema: envelope({
      type: 'object', properties: { session: ref, replay: ref, turns: {
        type: 'array', items: {
          type: 'object', properties: { index: { type: 'integer' }, source: ref, at_ms: { type: 'integer' } },
          required: ['index', 'source'],
        },
      } },
      required: ['session', 'replay', 'turns'],
    }),
  },
  {
    name: 'family_delivery_get',
    description: 'Recuperar el resultado confirmado de una entrega de la familia.',
    inputSchema: { type: 'object', properties: { request_id: text }, required: ['request_id'] },
    annotations: { readOnlyHint: true },
  },
];

export const isDeliveryTool = (name) => deliveryTools.some((tool) => tool.name === name);
export const runDeliveryTool = (library, name, args) => name === 'family_delivery_get'
  ? library.familyDelivery(args?.request_id) : receiveFamilyDelivery(library, name, args);

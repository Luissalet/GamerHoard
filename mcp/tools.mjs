// The tools of the library: one catalogue for the stdio MCP server (server.mjs) and for the other apps of the family, which call them
// through the web server (POST /api/agent/call).
import { gameUri, reservationView } from './library.mjs';
import { searchCatalog, addFromCatalog, steamImport, steamAchievements } from './integrations.mjs';

import { attachGameGuide, listGameGuides, saveGameGuide, searchSavedGuides } from '../server/game-guides.mjs';
import { attachGameResource, detachGameResource, listGameResources, searchFamilyResources } from '../server/game-resources.mjs';
import { readGameMemory, publishGameMemory } from '../server/game-memory.mjs';
import { watchWish, wishNews } from '../server/wish-watch.mjs';
import { publishCollection } from '../server/collection-memory.mjs';
import { changePlanWithAgenda, findTrackedOrder, gameDeliveries, gameFamilyOutputs, groupTrackedPurchases, lastPreparation, logSessionWithAgenda, pendingGameDeliveries, playProjects, readPurchaseProgress, readTrackedOrderProgress, refreshTrackedOrderReceipts, resumeGameHandoff, sendGameHandoff, sendUpcomingAgenda, trackedGamePurchases, unlinkSessionWithAgenda } from '../server/game-handoffs.mjs';
import { publishGameReservation, publishGameSession, readGameSession } from '../server/session-memory.mjs';
import { publishTrackedOrder } from '../server/order-memory.mjs';
import { publishPlayActivity } from '../server/activity-memory.mjs';
import { setCover } from '../server/game-covers.mjs';
import { saveRecap, whereLeft } from '../server/where-left.mjs';
import { importTable } from './table-import.mjs';
import { deliveryTools, isDeliveryTool, runDeliveryTool } from './family-delivery.mjs';

export const object = (properties, required = []) => ({ type: 'object', properties, required, additionalProperties: false });
const S = { type: 'string' }, N = { type: 'number' }, B = { type: 'boolean' }, A = { type: 'array', items: S };
export const tools = [
  ['gamer_list', 'Buscar y filtrar juegos de tu biblioteca local.', object({ query: S, state: { type: 'string', enum: ['backlog','playing','paused','completed','dropped'] }, favorite: B, platform: S, limit: N, offset: N })],
  ['gamer_get', 'Ver una ficha con notas, progreso y DLC.', object({ id: S }, ['id'])],
  ['gamer_achievements', 'Consultar logros individuales de Steam guardados localmente; filtrar por desbloqueados o texto y paginar.', object({ id: S, unlocked: B, query: S, offset: N, limit: N }, ['id'])],
  ['gamer_add', 'Añadir un juego manualmente sin Internet.', object({ title: S, state: S, rawgId: N, steamAppId: N, platforms: A, ownedPlatforms: A, genres: A, playtimeMinutes: N, released: S, coverUrl: S, description: S }, ['title'])],
  ['gamer_search_catalog', 'Buscar metadatos de videojuegos en RAWG. Requiere RAWG_API_KEY y conexión.', object({ query: S, limit: N }, ['query'])],
  ['gamer_add_from_catalog', 'Añadir por ID de RAWG con metadatos. Requiere RAWG_API_KEY y conexión.', object({ rawgId: N, state: S, ownedPlatforms: A }, ['rawgId'])],
  ['gamer_update', 'Actualizar estado, nota de 1 a 10, notas, favorito, plataformas, progreso, portada, estudio o total de DLC conocidos.', object({ id: S, state: S, rating: { type: ['number','null'] }, notes: S, favorite: B, progressPercent: N, playtimeMinutes: N, ownedPlatforms: A, platforms: A, genres: A, tags: A, coverUrl: S, studio: S, dlcTotal: { type: ['number','null'] } }, ['id'])],
  ['gamer_add_note', 'Añadir un texto al final de las notas de un juego. Sinónimos: apunta en el juego, nota, truco, consejo.', object({ id: S, text: S }, ['id', 'text'])],
  ['gamer_set_cover', 'Usar una imagen de este ordenador como portada de un juego (ruta completa). Se copia junto a la biblioteca. Sinónimos: portada, carátula, cover.', object({ id: S, path: S }, ['id', 'path'])],
  ['gamer_add_wish', 'Añadir un juego a la lista de deseos por su nombre, aunque no esté en la biblioteca, con su tienda y el precio que se quiere pagar. Sinónimos: quiero este juego, lista de deseos, comprar, oferta.', object({ title: S, url: S, targetPrice: { type: ['number', 'null'] }, currency: S, platforms: A }, ['title'])],
  ['gamer_import_table', 'Importar juegos de una hoja CSV o TSV (ruta completa) con columnas como Juego, Estado, Horas, Nota y Plataforma, en español o inglés. Conserva los que ya están. Con collection los reúne en una colección con ese nombre. Sinónimos: importar excel, hoja de cálculo, lista de juegos.', object({ path: S, collection: S }, ['path'])],
  ['gamer_dlc', 'Crear o marcar un DLC o expansión.', object({ id: S, title: S, completed: B, notes: S }, ['id','title','completed'])],
  ['gamer_log_session', 'Crear o corregir una sesión con minutos y fecha. Para vincular una sesión existente y conservar sus datos, envía id, sessionId y planKey. Repetir sessionId no suma tiempo dos veces.', object({ id: S, sessionId: { type: 'string', description: 'Identificador estable y único de esta sesión dentro del juego.' }, minutes: { type: 'number', description: 'Duración absoluta de la sesión en minutos; al corregir, indica el nuevo total.' }, playedAt: { type: 'string', description: 'Fecha y hora ISO 8601 con zona horaria, por ejemplo 2026-09-28T12:00:00Z.' }, notes: S, planKey: S }, ['id','sessionId'])],
  ['gamer_where_left', '«¿Dónde lo dejé?» Al volver a un juego: el sitio, la misión con su siguiente paso, qué llevabas, la imagen y cuánto hace, de lo que se vio en la pantalla en la última partida; si nadie la siguió, la última nota y los objetivos abiertos. No cuentes nada que no venga aquí: podría destriparle el juego. Sinónimos: retomar, por dónde iba, qué estaba haciendo, where was I.', object({ id: S }, ['id'])],
  ['gamer_play_now', 'Seguir una partida en marcha: abre la sesión, actualiza sus minutos con el mismo sessionId y la cierra con ended=true. Lo usa la aplicación que ve la pantalla.', object({
    id: S, sessionId: S, startedAt: { type: 'string', description: 'Comienzo en ISO 8601 con zona horaria.' }, minutes: { type: 'number', description: 'Minutos jugados hasta ahora, en total.' }, ended: B, source: { type: 'string', description: 'Dirección de familia de donde se sigue.' },
  }, ['id', 'sessionId', 'startedAt', 'minutes'])],
  ['gamer_save_recap', 'Guardar dónde se dejó una partida ya registrada: texto en español e inglés, zona, misión, pasos, lo que se llevaba y la imagen y el vídeo del último minuto (rutas completas).', object({
    id: S, sessionId: S, text: object({ es: S, en: S }), zone: S, quest: S, steps: A, things: A, savedAt: S, picture: S, clip: S, source: S,
  }, ['id', 'sessionId', 'text'])],
  ['gamer_remove_session', 'Quitar una partida del diario con sus minutos. La reserva que cerraba vuelve a quedar libre. Sinónimos: borrar partida, sesión equivocada.', object({ id: S, sessionId: S }, ['id', 'sessionId'])],
  ['gamer_sessions', 'Buscar por título o notas, filtrar por fechas y repeticiones y paginar sesiones de un juego o de toda la biblioteca si se omite id.', object({ id: S, from: { type: 'string', description: 'Inicio inclusivo: día UTC YYYY-MM-DD o fecha/hora ISO 8601 con zona horaria.' }, to: { type: 'string', description: 'Fin inclusivo: día UTC YYYY-MM-DD completo o fecha/hora ISO 8601 con zona horaria.' }, limit: N, offset: N, query: S, withReplay: B })],
  ['gamer_session', 'Abrir una sesión concreta del diario con su dirección de familia.', object({ id: S, sessionId: S }, ['id', 'sessionId'])],
  ['gamer_unlink_session_reservation', 'Desvincular una partida de una reserva. Conserva la partida, vuelve a programar la misma reserva y reabre su cita si estaba confirmada.', object({
    id: S, key: S, sessionId: S,
  }, ['id', 'key', 'sessionId'])],
  ['gamer_publish_session', 'Publicar una sesión concreta en la memoria central con la fecha, la duración y el juego.', object({ id: S, sessionId: S, language: S, requestId: S }, ['id', 'sessionId'])],
  ['gamer_guides', 'Ver las guías vinculadas al juego en la familia.', object({ id: S }, ['id'])],
  ['gamer_save_guide', 'Guardar la URL de una guía en el gestor de enlaces y vincularla al juego.', object({ id: S, url: S }, ['id', 'url'])],
  ['gamer_search_saved_guides', 'Buscar enlaces guardados para vincularlos como guías. Si omites la consulta, devuelve los más recientes.', object({ query: S })],
  ['gamer_attach_guide', 'Vincular al juego un enlace ya guardado. Usa el identificador de gamer_search_saved_guides.', object({ id: S, linkId: S, title: S }, ['id', 'linkId'])],
  ['gamer_search_resources', 'Buscar documentos y recursos de otras aplicaciones en la memoria central, o resolver una dirección de familia.', object({ query: S }, ['query'])],
  ['gamer_resources', 'Consultar los recursos de la familia vinculados al juego.', object({ id: S }, ['id'])],
  ['gamer_attach_resource', 'Vincular al juego un recurso de otra aplicación.', object({ id: S, uri: S, title: S, locator: S }, ['id', 'uri'])],
  ['gamer_detach_resource', 'Quitar el vínculo de un recurso del juego.', object({ id: S, uri: S }, ['id', 'uri'])],
  ['gamer_memory', 'Consultar la ficha de este juego en la memoria central.', object({ id: S }, ['id'])],
  ['gamer_publish_game', 'Publicar el título y los metadatos de catálogo de un juego en la memoria central.', object({ id: S }, ['id'])],
  ['gamer_publish_activity', 'Publicar en la memoria central un resumen de actividad entre dos fechas UTC, con dirección para abrir ese periodo.', object({ from: S, to: S, language: S, requestId: S }, ['from', 'to'])],
  ['gamer_play_queue', 'Consultar la cola ordenada de próximas partidas.', object({})],
  ['gamer_change_queue', 'Añadir, quitar, mover o iniciar un juego de la cola de próximas partidas.',
    object({ id: S, action: { type: 'string', enum: ['add', 'remove', 'up', 'down', 'start'] } }, ['id', 'action'])],
  ['gamer_goals', 'Consultar los objetivos personales de un juego.', object({ id: S }, ['id'])],
  ['gamer_save_goal', 'Añadir, renombrar, completar o reabrir un objetivo. Usa goalId para editar o repetir un guardado.', object({ id: S, goalId: S, title: S, completed: B }, ['id'])],
  ['gamer_remove_goal', 'Quitar un objetivo de un juego.', object({ id: S, goalId: S }, ['id', 'goalId'])],
  ['gamer_resume_family_action', 'Recuperar el estado de un envío con su identificador y reanudarlo si el destino no lo recibió.', object({
    id: S, requestId: S,
  }, ['id', 'requestId'])],
  ['gamer_pending_family_sends', 'Consultar los envíos pendientes y reintentables de toda la biblioteca.', object({})],
  ['gamer_tracked_purchases', 'Listar las líneas confirmadas de la biblioteca y los pedidos agrupados por envío y moneda.', object({})],
  ['gamer_tracked_order', 'Leer el pedido exacto por su identificador de familia, con los juegos y su última recepción.', object({ id: S }, ['id'])],
  ['gamer_publish_order', 'Publicar el pedido exacto en la memoria común con sus juegos, cantidades y última recepción.', object({
    id: S, language: S, requestId: S,
  }, ['id'])],
  ['gamer_order_receipt', 'Consultar en una sola llamada las cantidades recibidas de las líneas de un pedido agrupado.', object({
    orderKey: { type: 'string', description: 'Clave orders[].key devuelta por gamer_tracked_purchases.' },
  }, ['orderKey'])],
  ['gamer_refresh_order_receipts', 'Consultar y guardar las recepciones de varios pedidos. Si se omiten las claves, consulta todos los pedidos confirmados.', object({
    orderKeys: { type: 'array', items: S, description: 'Claves orders[].key devueltas por gamer_tracked_purchases.' },
  })],
  ['gamer_purchase_progress', 'Consultar las unidades pedidas, recibidas y pendientes de un envío de un juego.', object({
    id: S, shipment: S,
  }, ['id', 'shipment'])],
  ['gamer_family_sends', 'Consultar los envíos de familia de un juego, sus estados y enlaces.', object({ id: S }, ['id'])],
  ['gamer_play_projects', 'Consultar los proyectos para enviar una reserva, una partida o un pedido.', object({})],
  ['gamer_send_family_action', 'Enviar una reserva a la agenda, preparar una partida o seguir un pedido. Indica project y scope al enviar con datos propios. Para usar la última preparación confirmada, indica action=prepare y reusePreparation=true.', object({
    id: S, action: { enum: ['agenda', 'prepare', 'purchase'] },
    project: object({ uri: S, revision: S, locator: S }, ['uri', 'revision']),
    scope: object({ sphere: S, project: S, world: S }, ['sphere']),
    format: S, orderRef: S, currency: S, quantity: N, reservationKey: S, reusePreparation: B,
    additionalLines: { type: 'array', items: object({ gameId: S, quantity: N }, ['gameId', 'quantity']) },
  }, ['id', 'action'])],
  ['gamer_send_scheduled_agenda', 'Enviar las próximas reservas de un juego a la agenda con el mismo proyecto. Conserva las citas confirmadas y devuelve el resultado por reserva.', object({
    id: S, project: object({ uri: S, revision: S, locator: S }, ['uri', 'revision']),
    scope: object({ sphere: S, project: S, world: S }, ['sphere']),
  }, ['id', 'project', 'scope'])],
  ['gamer_publish_reservation', 'Publicar una reserva concreta con su horario, estado y enlaces en la memoria central.', object({
    id: S, key: S, language: S, requestId: S,
  }, ['id', 'key'])],
  ['gamer_reservation', 'Consultar la reserva actual o una anterior por su clave, con su horario y la sesión jugada vinculada.', object({ id: S, key: S }, ['id'])],
  ['gamer_play_plan', 'Consultar la próxima partida reservada para un juego.', object({ id: S }, ['id'])],
  ['gamer_change_play_plan', 'Reservar, cambiar o cancelar una partida. create añade otra reserva y key selecciona una concreta. start es una fecha ISO 8601 con zona horaria. La duración prevista se indica en minutos.', object({
    id: S, start: S, minutes: N, remove: B, key: S, create: B,
  }, ['id'])],
  ['gamer_add_play_plans', 'Añadir varias reservas de un juego en una sola operación. Cada fecha ISO con zona horaria y duración en minutos crea una reserva independiente. Conserva las reservas programadas a esa misma hora.', object({
    id: S, plans: { type: 'array', items: object({ start: S, minutes: N }, ['start', 'minutes']) },
  }, ['id', 'plans'])],
  ['gamer_collections', 'Consultar las colecciones de juegos de la biblioteca compartida.', object({})],
  ['gamer_collection', 'Abrir una colección con los juegos que contiene.', object({ id: N }, ['id'])],
  ['gamer_save_collection', 'Crear, renombrar o eliminar una colección, y añadir o quitar juegos por su identificador de biblioteca.', object({
    id: N, title: S, gameIds: A, removeGameIds: A, remove: B,
  })],
  ['gamer_publish_collection', 'Publicar una colección, con su dirección de familia y los juegos que contiene.', object({
    id: N, requestId: S,
  }, ['id'])],
  ['gamer_wishlist', 'Consultar los juegos de la lista de deseos, con su presupuesto y tienda.', object({})],
  ['gamer_change_wish', 'Añadir, editar o quitar un juego de la lista de deseos. Los campos que omitas conservan su valor.', object({
    id: S, remove: B, targetPrice: { type: ['number', 'null'] }, currency: S, url: S,
  }, ['id'])],
  ['gamer_watch_wish', 'Vigilar la página de tienda guardada en un deseo mediante el gestor de enlaces.', object({ id: S }, ['id'])],
  ['gamer_wish_news', 'Consultar los últimos cambios de la página de tienda vigilada.', object({ id: S }, ['id'])],
  ['gamer_stats', 'Estadísticas de la biblioteca local.', object({})],
  ['gamer_activity', 'Resumen de actividad o replay por período: minutos y sesiones por juego y día UTC. Solo sesiones fechadas; excluye horas históricas importadas. limit recorta juegos, nunca totales ni días.', object({ from: { type: 'string', description: 'Inicio inclusivo: día UTC YYYY-MM-DD o ISO 8601 con zona horaria.' }, to: { type: 'string', description: 'Fin inclusivo: día UTC completo o ISO 8601 con zona horaria.' }, limit: { type: 'integer', minimum: 1, maximum: 100, description: 'Máximo de juegos en el ranking; por defecto 10.' } })],
  ['gamer_backlog', 'Sugerir juegos pendientes o pausados de la propia biblioteca.', object({ genre: S, platform: S, includePaused: B, limit: N })],
  ['gamer_import_steam', 'Importar juegos y horas de Steam con una clave Web API de usuario. Con syncExistingPlaytime=true actualiza las horas de juegos Steam existentes sin duplicar sesiones; conserva notas, estado y progreso. La clave no se guarda.', object({ steamId: S, apiKey: S, syncExistingPlaytime: B }, ['steamId','apiKey'])],
  ['gamer_sync_steam_achievements', 'Actualizar logros individuales y resumen de Steam para un juego. Pasa SteamID64 y Web API key en esta llamada; no se guardan. Sinónimos: logros, achievements, progreso Steam', object({ id: S, steamId: S, apiKey: S }, ['id','steamId','apiKey'])],
  ['gamer_remove', 'Eliminar un juego de la biblioteca local. Irreversible: exige confirm=true.', object({ id: S, confirm: B }, ['id','confirm'])],
  ['gamer_import_json', 'Importar una exportación GamerHoard o una exportación web antigua (hasta 25 MiB). Conserva los juegos existentes y aplica el fichero entero si es válido.', object({ path: S }, ['path'])],
  ['gamer_export_json', 'Crear una copia JSON completa en una ruta nueva. Nunca sobrescribe.', object({ path: S }, ['path'])],
].map(([name, description, inputSchema]) => ({ name, description, inputSchema,
  annotations: { readOnlyHint: ['gamer_list', 'gamer_get', 'gamer_achievements', 'gamer_search_catalog', 'gamer_session', 'gamer_sessions', 'gamer_where_left', 'gamer_stats', 'gamer_activity', 'gamer_collections', 'gamer_collection', 'gamer_family_sends', 'gamer_purchase_progress', 'gamer_pending_family_sends', 'gamer_tracked_purchases', 'gamer_tracked_order', 'gamer_order_receipt', 'gamer_refresh_order_receipts', 'gamer_play_projects', 'gamer_reservation', 'gamer_play_plan', 'gamer_wishlist', 'gamer_wish_news', 'gamer_search_resources', 'gamer_resources', 'gamer_goals', 'gamer_search_saved_guides', 'gamer_play_queue', 'gamer_memory', 'gamer_guides', 'gamer_backlog'].includes(name) } }));

tools.push(...deliveryTools);

function compactGame(game) {
  if (!game) return game;
  const familyUri = gameUri(game.id);
  if (!game.steamAchievements?.items) return { ...game, familyUri };
  const { items: _items, ...summary } = game.steamAchievements;
  return { ...game, familyUri, steamAchievements: summary };
}
export const createToolCaller = (db) => async function call(name, a = {}) {
  if (isDeliveryTool(name)) return runDeliveryTool(db, name, a);
  switch (name) {
    case 'gamer_list': { const result = await db.list(a); return { ...result, games: result.games.map(compactGame) }; }
    case 'gamer_get': return compactGame(await db.find(a.id));
    case 'gamer_achievements': { const { id, ...filters } = a; return db.achievements(id, filters); }
    case 'gamer_add': return db.add(a);
    case 'gamer_search_catalog': return searchCatalog(a);
    case 'gamer_add_from_catalog': return addFromCatalog(db, a);
    case 'gamer_update': { const { id, ...patch } = a; return db.update(id, patch); }
    case 'gamer_add_note': {
      const game = await db.find(a.id), extra = String(a.text ?? '').trim();
      if (!extra) throw new Error('Falta el texto de la nota');
      if ((game.notes ?? '').split('\n\n').includes(extra)) return { ...compactGame(game), existing: true };
      return compactGame(await db.update(game.id, { notes: [game.notes, extra].filter(Boolean).join('\n\n') }));
    }
    case 'gamer_set_cover': return compactGame(await setCover(db, a.id, a.path));
    case 'gamer_add_wish': {
      const { game, added } = await db.add({ title: a.title, platforms: a.platforms });
      await db.changeWish(game.id, { url: a.url, targetPrice: a.targetPrice, currency: a.currency });
      return { added, game: compactGame(await db.find(game.id)) };
    }
    case 'gamer_import_table': return importTable(db, a.path, a.collection);
    case 'gamer_dlc': { const { id, ...patch } = a; return db.dlc(id, patch); }
    case 'gamer_log_session': { const { id, ...session } = a; return logSessionWithAgenda(db, id, session); }
    case 'gamer_where_left': return whereLeft(db, await db.find(a.id));
    case 'gamer_play_now': { const { id, ...session } = a; return db.playNow(id, session); }
    case 'gamer_save_recap': return saveRecap(db, a);
    case 'gamer_remove_session': return db.removeSession(a.id, a.sessionId);
    case 'gamer_sessions': { const { id, ...filters } = a; return db.sessions(id, filters); }
    case 'gamer_session': return readGameSession(db, a.id, a.sessionId);
    case 'gamer_unlink_session_reservation': return unlinkSessionWithAgenda(db, a.id, a.key, a.sessionId);
    case 'gamer_publish_session': return publishGameSession(db, a);
    case 'gamer_guides': return listGameGuides(await db.find(a.id));
    case 'gamer_save_guide': return saveGameGuide(await db.find(a.id), a.url);
    case 'gamer_search_saved_guides': return searchSavedGuides(String(a.query ?? '').trim());
    case 'gamer_attach_guide': return attachGameGuide(await db.find(a.id), a.linkId, a.title);
    case 'gamer_search_resources': return searchFamilyResources(String(a.query ?? '').trim());
    case 'gamer_resources': return listGameResources(await db.find(a.id));
    case 'gamer_attach_resource': return attachGameResource(await db.find(a.id), a);
    case 'gamer_detach_resource': return detachGameResource(await db.find(a.id), a.uri);
    case 'gamer_memory': return readGameMemory(await db.find(a.id));
    case 'gamer_publish_game': return publishGameMemory(await db.find(a.id));
    case 'gamer_play_queue': return { queue: (await db.playQueue()).map(compactGame) };
    case 'gamer_change_queue': {
      const { queue, game } = await db.changeQueue(a.id, a.action);
      return { queue: queue.map(compactGame), game: compactGame(game) };
    }
    case 'gamer_goals': return { goals: await db.goals(a.id) };
    case 'gamer_save_goal': return db.saveGoal(a.id, a);
    case 'gamer_remove_goal': return db.removeGoal(a.id, a.goalId);
    case 'gamer_resume_family_action': return resumeGameHandoff(db, await db.find(a.id), a.requestId);
    case 'gamer_pending_family_sends': return { deliveries: pendingGameDeliveries(await db.games()) };
    case 'gamer_tracked_purchases': {
      const { games, orderReceipts } = await db.load();
      const purchases = trackedGamePurchases(games);
      return { purchases, orders: groupTrackedPurchases(purchases, orderReceipts) };
    }
    case 'gamer_tracked_order': return { order: await findTrackedOrder(db, a.id) ?? null };
    case 'gamer_publish_order': return publishTrackedOrder(db, a);
    case 'gamer_purchase_progress': return readPurchaseProgress(await db.find(a.id), a.shipment);
    case 'gamer_order_receipt': return readTrackedOrderProgress(db, a.orderKey);
    case 'gamer_refresh_order_receipts': return refreshTrackedOrderReceipts(db, a.orderKeys);
    case 'gamer_family_sends': {
      const game = await db.find(a.id);
      return { deliveries: gameDeliveries(game), outputs: gameFamilyOutputs(game), lastPreparation: lastPreparation(game) };
    }
    case 'gamer_play_projects': return playProjects();
    case 'gamer_send_scheduled_agenda': return sendUpcomingAgenda(db, await db.find(a.id), a);
    case 'gamer_send_family_action': return sendGameHandoff(db, await db.find(a.id), a);
    case 'gamer_publish_reservation': return publishGameReservation(db, a);
    case 'gamer_reservation': return reservationView(await db.find(a.id), a.key);
    case 'gamer_play_plan': return { plan: (await db.find(a.id)).playPlan ?? null };
    case 'gamer_change_play_plan': return changePlanWithAgenda(db, a.id, a.remove ? null : a, { key: a.key, create: a.create });
    case 'gamer_add_play_plans': return db.addPlayPlans(a.id, a.plans);
    case 'gamer_collections': return { collections: await db.collections() };
    case 'gamer_collection': {
      const collection = await db.collection(a.id);
      return { ...collection, games: collection.games.map(compactGame) };
    }
    case 'gamer_save_collection': return db.saveCollection(a);
    case 'gamer_publish_collection': return publishCollection(await db.collection(a.id), a.requestId);
    case 'gamer_wishlist': return { items: (await db.wishlist()).map(compactGame) };
    case 'gamer_change_wish': return { wish: await db.changeWish(a.id, a.remove ? null : a) };
    case 'gamer_watch_wish': return watchWish(db, await db.find(a.id));
    case 'gamer_wish_news': return wishNews(await db.find(a.id));
    case 'gamer_stats': return db.stats();
    case 'gamer_publish_activity': return publishPlayActivity(db, a);
    case 'gamer_activity': return db.activity(a);
    case 'gamer_backlog': return (await db.recommend(a)).map(compactGame);
    case 'gamer_import_steam': return steamImport(db, a);
    case 'gamer_sync_steam_achievements': return steamAchievements(db, a);
    case 'gamer_remove': if (a.confirm !== true) throw new Error('Indica confirm=true para eliminar el juego'); return db.remove(a.id);
    case 'gamer_import_json': return db.importFrom(a.path);
    case 'gamer_export_json': return db.exportTo(a.path);
    default: throw new Error(`Herramienta desconocida: ${name}`);
  }
};

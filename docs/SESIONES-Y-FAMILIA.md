# Sesiones de juego y conexiones con la familia

En la ficha de un juego, **Sesiones de juego** permite anotar los minutos o usar el cronómetro. Al registrar a mano, puedes indicar la fecha y hora a la que jugaste. Dejar el campo vacío usa la hora actual. El cronómetro de cada juego se conserva en el navegador. Al pausar, el intervalo de pausa queda fuera del total. Al guardar, se registra la fecha de inicio y se usan las notas del formulario.

En **Inicio**, **Cronómetros activos** muestra los cronómetros en marcha o en pausa de ese navegador. Al pulsar un juego se abre directamente su sección de sesiones. El acceso desaparece cuando guardas o descartas el cronómetro.

**Editar sesión** cambia la duración y las notas de un registro reciente, conserva su fecha y actualiza el total de la ficha. En **Historial**, el buscador filtra por título entre las 200 entradas más recientes. Puedes ver las notas y saltar a las sesiones del juego.

En **Guías del juego**, pega la URL de una guía y guárdala en el gestor de enlaces. La guía queda vinculada al juego y se puede abrir desde la ficha. También puedes buscar en los enlaces guardados por título o contenido y vincular el resultado desde la misma ficha.

En **Memoria central**, **Publicar juego** comparte el título, el estudio, la fecha de lanzamiento, los géneros y las plataformas que contiene la ficha. Las notas y sesiones se quedan en la biblioteca. **Consultar memoria** recupera la ficha publicada. Si queda pendiente, vuelve a pulsar **Publicar juego** para reintentar. **Copiar dirección** obtiene la dirección que abre el juego desde otra aplicación.

Las direcciones de familia llevan directamente al juego, al juego del catálogo, al estudio o a la lista. **Relacionado en la familia** muestra resultados de la memoria central y abre su destino a través del Hub.

## Dónde lo dejaste

Baird puede seguir una partida mirando la pantalla. Se enciende en Baird, en **Partidas**, y solo para la fuente en la que juegas. Al empezar, abre aquí la sesión (`gamer_play_now`), la actualiza cada cinco minutos con el mismo identificador y la cierra al acabar. Si deja de avisar durante quince minutos, el juego deja de figurar como en marcha y los minutos se quedan.

Después guarda en la sesión dónde se dejó (`gamer_save_recap`): el texto, la zona, la misión con sus pasos, lo que se llevaba, la imagen (copiada junto a la biblioteca) y la ruta del último minuto, que sigue en Baird. La línea de diario llega como propuesta sobre `sessions/<id>/notes`: al conservarla se escribe en la nota de la sesión.

`GET /api/games/<id>/where-left` devuelve ese resumen, cuántos días hace y los objetivos abiertos; `GET /api/where-left`, los juegos que se pueden retomar; `POST /api/games/<id>/hint` pide a Baird el siguiente paso de una pista.

## Recursos de otras aplicaciones

Desde **Recursos de la familia**, busca un tema en la memoria central o pega una dirección de familia. Puedes abrir el resultado, vincularlo al juego y encontrarlo de nuevo en su ficha. Si la dirección identifica una parte del documento, el vínculo conserva esa posición.

## Objetivos por juego

En **Objetivos del juego**, añade tus propias metas. Puedes marcarlas como completadas, reabrirlas, cambiar su título y quitarlas desde la ficha. Las metas se incluyen en la exportación de la biblioteca.

## Buscar y preparar próximas partidas

Usa **Añadir juego por título** desde **Inicio** para crear un pendiente sin consultar el catálogo. Al guardar se abre su ficha. Si la biblioteca ya contiene ese título, se abre directamente la ficha existente.

Busca por título desde **Inicio**. Los resultados aparecen en la misma pantalla. Al limpiar el campo recuperas Inicio. En los resultados, **Copiar enlace de búsqueda** conserva el texto, el estado, el género, los favoritos y el orden para que puedas recuperar la búsqueda al abrir la dirección.

Añade juegos con **Añadir a próximas partidas** en sus fichas. En **Inicio** puedes reordenarlos, abrirlos, quitarlos e iniciar el primero. Al iniciarlo, el juego pasa a «Jugando», sale de la cola y la ficha abre las sesiones. Las exportaciones incluyen la cola de la biblioteca.

## Colecciones de juegos

En la ficha de un juego, **Guardar en lista** permite incluirlo en una colección nueva o existente. Las colecciones de juegos se guardan en la biblioteca compartida y se incluyen en su copia. Puedes abrirlas desde Perfil, cambiar su nombre, quitar juegos y eliminar la colección. Las listas antiguas siguen en el navegador. **Copiar juegos a la biblioteca compartida** crea una colección con los juegos que figuran en la biblioteca.

Abre **Colecciones** desde Inicio para ver las colecciones compartidas o crear una vacía. Al crearla se abre su ficha. Puedes añadirle juegos desde sus fichas.

**Publicar colección en la memoria central** comparte su nombre, los juegos que contiene y sus direcciones. Si cambias la colección, vuelve a publicar para actualizar la misma entrada. **Copiar dirección de familia** permite abrir directamente la colección incluso si todavía no has publicado.

## Programar una partida

En la ficha, **Programar partida** reserva la próxima sesión del juego. Indica la fecha, la hora local y la duración prevista. Puedes cambiar la reserva o cancelarla en la misma ficha. **Posponer un día** guarda la reserva a la misma hora local del día siguiente con la duración del formulario y actualiza la cita enlazada. **Añadir otra reserva** programa una fecha independiente. Elige la que quieres editar en **Partidas programadas**. La reserva se incluye en la copia de la biblioteca. Las horas jugadas se registran desde **Sesiones de juego**.

**Reservar las próximas 4 semanas** añade cuatro fechas con el mismo día, hora local y duración que la reserva abierta. Cada fecha se puede editar por separado. Si ya hay una reserva para el juego a esa hora, se conserva.

En **Sesiones de juego**, pulsa **Abrir reserva** junto a una sesión reciente para volver a la fecha en la que se registró.

**Partidas programadas** en Inicio muestra las reservas por orden de fecha. El título abre la reserva. **Abrir cronómetro** lleva a **Sesiones de juego** con la reserva seleccionada. Registra el tiempo y podrás volver a esa reserva desde el diario con **Abrir reserva**.

La agenda de la familia recoge las reservas de Gamer Hoard mientras la aplicación está en marcha. Cada entrada incluye el juego, la hora y la duración prevista. Al abrir la entrada llegas a **Programar partida** en su ficha.

**Historial de reservas** conserva las reservas jugadas y canceladas cuando programas otra partida. Pulsa una fecha para abrir esa reserva y, si se jugó, ver su sesión y repetición. **Repetir reserva** propone la misma duración y el próximo día de la semana a la misma hora. Puedes editar la propuesta antes de guardar una reserva independiente. Las reservas se incluyen en la copia de la biblioteca.

**Jugar ahora** inicia el cronómetro de la reserva. Si ya hay un cronómetro para el juego, abre ese cronómetro con su tiempo y reserva. **Abrir reserva cronometrada** vuelve a la reserva asociada. **Registrar esta partida reservada** abre el registro de sesiones. Guarda los minutos manualmente o con el cronómetro. El cronómetro conserva la reserva con la que se inició al recargar o abrir otra reserva. Si la reserva se cancela durante el cronometraje, puedes guardar la partida que llegaste a jugar. La ficha muestra la hora prevista, la real y el enlace a la partida del diario.

Si has vinculado una partida a la fecha equivocada, abre esa reserva y pulsa **Desvincular partida y reabrir reserva**. La partida conserva su fecha, minutos, notas y repeticiones. La misma reserva vuelve a estar programada con su horario y reabre su cita si ya la tenía. Puedes vincular la partida a la reserva que corresponda.

Si la partida ya está registrada, abre **Registrar esta partida reservada** y pulsa **Vincular a esta reserva** en la sesión reciente correspondiente. La sesión mantiene su hora real, su duración y sus notas. Si la reserva tiene una cita confirmada, el vínculo cierra esa misma cita.

Los cambios de agenda del gestor de personas se aplican por clave a su reserva, aunque ya haya otra programada. Si la agenda cierra la cita antes de que registres la partida, la reserva indica que falta registrar la sesión. Puedes guardarla desde **Registrar esta partida reservada** y se vincula a la misma reserva. **Copiar enlace de la reserva** incluye la identidad que abre precisamente esa entrada. La reserva jugada y el diario muestran las repeticiones de la sesión con sus turnos. Si hay muchos, se ven los destacados y **Todos los turnos** abre el resto. Una sesión puede reunir varias repeticiones. Volver a enviar una repetición con la misma dirección y localizador actualiza sus turnos. Las repeticiones se incluyen en la copia de la biblioteca. Si la reserva tenía una preparación confirmada, el diario también ofrece **Abrir partida jugable** y recupera el destino de esa reserva.

**Publicar reserva** comparte su hora prevista, duración y estado en la memoria central con la dirección de esa reserva. Incluye la partida registrada, la cita y la preparación cuando existen. Tras un cambio puedes pulsar **Actualizar publicación** para actualizar la misma entrada. **Copiar enlace de la reserva** funciona también antes de publicar.

En **Acciones de familia** puedes enviar directamente o elegir antes un proyecto de Atlas. El formato de la partida es opcional. **Enviar a la agenda** envía la reserva al gestor de personas. Al guardar, cancelar o registrar la partida de una reserva con un envío confirmado, se actualiza la misma cita en segundo plano. El historial conserva el envío y permite consultarlo si el destino no responde. **Preparar partida jugable** envía la reserva y el formato al juego de la familia. Si después mueves o cancelas la reserva, también desde la agenda, la partida preparada recibe el cambio y conserva su dirección. Al jugarla, el juego registra aquí los minutos y la repetición. La reserva muestra **Abrir cita** y **Abrir partida jugable** cuando los destinos están confirmados, incluso con las acciones plegadas. **Seguir pedido** envía la referencia, la moneda y las unidades del juego en un pedido existente al gestor de envíos. En un pedido confirmado, **Consultar unidades recibidas** muestra las unidades pedidas, recibidas y pendientes sin salir de la ficha. Puedes actualizar las cifras al recibir otro paquete.

Con varias fechas próximas, **Enviar próximas reservas a la agenda** usa el proyecto seleccionado y crea una cita por reserva. Las citas ya confirmadas se conservan. El resultado indica cuántas se han confirmado. Las demás se pueden consultar en **Historial de envíos**.

El **Historial de envíos** de la ficha conserva las peticiones y sus estados aunque cierres la página. Pulsa **Consultar envío** para recuperar el estado desde el destino. Si el destino indica que todavía no lo recibió, Gamer Hoard reanuda el envío con los datos guardados. Los resultados confirmados se abren desde su fila. La copia de biblioteca conserva el historial.

En Inicio, **Partidas programadas** muestra **Abrir cita** cuando la agenda ha confirmado la reserva y **Abrir partida jugable** cuando el destino ha confirmado su preparación.

Si el juego ya tiene una preparación confirmada, una nueva reserva ofrece **Preparar con** el último formato usado. Se aplica el proyecto guardado a esa reserva. Puedes seguir utilizando **Acciones de familia** para elegir otro formato o proyecto. La opción de reutilización equivale a `action=prepare` y `reusePreparation=true` en `gamer_send_family_action`.

**Envíos de familia pendientes** en Inicio lleva a la fila exacta del juego. Cuando el destino confirma el envío, deja de aparecer en Inicio y se puede seguir abriendo desde el historial.

## Lista de deseos

Desde la ficha, añade un juego a **Lista de deseos**. Puedes guardar un precio objetivo, su moneda y la URL de la tienda. **Inicio** da acceso a la lista y cada entrada lleva a su ficha. La lista se guarda con la biblioteca y se incluye en su exportación. **Ir al seguimiento del pedido** abre el formulario con la moneda del deseo y el cursor en la referencia del pedido.

**Pedidos en seguimiento** abre desde Inicio o desde la lista de deseos los pedidos confirmados de toda la biblioteca. Los juegos del mismo envío y moneda aparecen juntos. Busca por la referencia del pedido o por el título de cualquiera de sus juegos. Cada línea muestra el juego y las unidades confirmadas y permite abrir su seguimiento en la ficha. El pedido sigue disponible aunque quites el deseo. **Consultar unidades recibidas** trae en una sola consulta la recepción de todos los juegos del pedido. La lista muestra las últimas cantidades consultadas y la fecha de consulta al volver a abrirla. También puedes abrir directamente el envío en su aplicación. Desde la ficha puedes volver a **Pedidos en seguimiento**.

**Actualizar recepciones** consulta los pedidos que están visibles en la lista. Muestra cuántos se actualizaron y señala los que no han respondido. Cada pedido conserva su última consulta si falla la actualización. Los filtros **Pendientes de recibir**, **Recibidos** y **Por consultar** se combinan con el buscador. Un pedido figura como recibido cuando la última consulta incluye todas sus líneas confirmadas y no quedan unidades pendientes.

**Ver pedido** abre la ficha del pedido agrupado. **Copiar dirección de familia** permite volver a esa ficha desde otra aplicación. La ficha reúne las líneas de juego, la última recepción y el enlace al gestor de envíos. **Publicar pedido** comparte en la memoria central la referencia, la moneda, las líneas de juego y las cantidades disponibles con la fecha de consulta. La publicación abre la misma ficha.

Los contadores de **Inicio** llevan directamente a los pedidos pendientes de recibir y a los que están por consultar. Se calculan con la última recepción guardada de cada pedido.

Al seguir un pedido desde la ficha, **Añadir otros juegos** permite incluir más juegos de la biblioteca con sus propias cantidades. **Seguir pedido** envía todas las líneas juntas y conserva el seguimiento en cada ficha. **Ver pedido confirmado** lleva al seguimiento exacto tras enviar. Si queda pendiente, **Ver envío pendiente** abre su entrada en el historial. En un pedido confirmado, **Editar seguimiento** recupera su referencia, moneda, cantidad y proyecto guardados. Desde ahí se puede actualizar la cantidad del juego abierto o incluir más juegos. Por MCP, `gamer_send_family_action` acepta `additionalLines` con `gameId` y `quantity` para cada juego adicional.

Una vez guardada la URL de la tienda, pulsa **Vigilar página de tienda** para activar el seguimiento en el gestor de enlaces. La ficha muestra los últimos cambios detectados y abre las entradas guardadas con el Hub. El seguimiento detecta cambios en el texto de la página. El precio objetivo es una referencia de la lista. Puedes gestionar el seguimiento en el gestor de enlaces aunque quites el deseo.

## Diario de partidas

Abre **Diario** desde el historial o **Diario del juego** desde la ficha. En **Sesiones de juego**, pulsa **Abrir en el diario** junto a una sesión reciente para ir directamente a su entrada. Si esa sesión tiene repeticiones, puedes abrirlas o saltar a sus turnos desde la misma ficha. Busca por título o nota, elige fechas y pasa de página para encontrar sesiones antiguas. **Solo con repetición** filtra al pulsarlo y se combina con el juego, la búsqueda y las fechas aplicadas. Los filtros de fecha del diario siguen la hora local del navegador.

**Copiar dirección de familia** está disponible en la reserva jugada y en la entrada exacta del diario. La dirección abre esa partida y permite referirse a ella desde el resto de la familia. **Publicar partida** envía el título del juego, la fecha y la duración a la memoria central. Las notas siguen en el diario.

## Actividad reciente

En **Estadísticas**, elige los últimos 7, 30 o 90 días para ver las sesiones registradas, el tiempo por día y los juegos con más tiempo en ese periodo. Las fechas se agrupan en UTC. Pulsa un juego para ir directamente a sus sesiones.

**Publicar actividad** guarda en memoria central un resumen del periodo. Incluye las cifras agregadas y los juegos con más tiempo. Su dirección abre **Estadísticas** con las mismas fechas. Puedes actualizar la publicación desde el resumen.

## REST y MCP

| Operación | REST | MCP |
| --- | --- | --- |
| Buscar recursos | `GET /api/family-resources?q={consulta}` | `gamer_search_resources` |
| Consultar vínculos | `GET /api/games/{id}/resources` | `gamer_resources` |
| Vincular un recurso | `PUT /api/games/{id}/resources` | `gamer_attach_resource` |
| Quitar un vínculo | `DELETE /api/games/{id}/resources` | `gamer_detach_resource` |
| Consultar objetivos | `GET /api/games/{id}/goals` | `gamer_goals` |
| Cambiar un objetivo | `PUT /api/games/{id}/goals/{goalId}` | `gamer_save_goal` |
| Quitar un objetivo | `DELETE /api/games/{id}/goals/{goalId}` | `gamer_remove_goal` |
| Publicar el resumen de actividad | `POST /api/activity/memory` | `gamer_publish_activity` |
| Consultar actividad por periodo | `GET /api/activity?from={inicio}&to={fin}` | `gamer_activity` |
| Consultar las colecciones | `GET /api/collections` | `gamer_collections` |
| Abrir una colección | `GET /api/collections/{id}` | `gamer_collection` |
| Publicar una colección | `POST /api/collections/{id}/memory` | `gamer_publish_collection` |
| Cambiar una colección | `POST /api/collections`, `PATCH /api/collections/{id}` y `DELETE /api/collections/{id}` | `gamer_save_collection` |
| Consultar el proyecto de envío | `GET /api/play-projects` | `gamer_play_projects` |
| Enviar a la familia y recuperar enlaces | `POST /api/games/{id}/family-actions` y `GET /api/games/{id}/family-actions` | `gamer_send_family_action` y `gamer_get` |
| Consultar las unidades de un pedido | `GET /api/games/{id}/purchase-progress?shipment={uri}` | `gamer_purchase_progress` |
| Listar pedidos confirmados | `GET /api/purchases/tracked` | `gamer_tracked_purchases` |
| Leer un pedido por su identificador de familia | `GET /api/purchases/tracked/{id}` | `gamer_tracked_order` |
| Publicar un pedido en la memoria central | `POST /api/purchases/tracked/{id}/memory` | `gamer_publish_order` |
| Consultar la recepción de todos los juegos de un pedido | `GET /api/purchases/receipt?order={clave}` | `gamer_order_receipt` |
| Actualizar las recepciones de varios pedidos | `POST /api/purchases/receipts` con `orderKeys` | `gamer_refresh_order_receipts` |
| Consultar los envíos pendientes | `GET /api/family-actions/pending` | `gamer_pending_family_sends` |
| Consultar o reanudar un envío | `POST /api/games/{id}/family-actions/{requestId}/resume` | `gamer_resume_family_action` |
| Recibir cambios de agenda y repeticiones | `POST /api/agent/call` | `agenda_apply_change`, `attach_game_replay`, `family_delivery_get` |
| Consultar una reserva | `GET /api/games/{id}/play-plan` | `gamer_play_plan` |
| Consultar la agenda de la familia | `GET /api/family/agenda` | — |
| Cambiar una reserva | `PUT /api/games/{id}/play-plan` | `gamer_change_play_plan` |
| Añadir varias fechas | `POST /api/games/{id}/play-plan/series` | `gamer_add_play_plans` |
| Desvincular la partida y reabrir la reserva | `DELETE /api/games/{id}/reservation/{key}/session/{sessionId}` | `gamer_unlink_session_reservation` |
| Publicar una reserva | `POST /api/games/{id}/reservation/{key}/memory` | `gamer_publish_reservation` |
| Enviar las próximas reservas a la agenda | `POST /api/games/{id}/family-actions/scheduled-agenda` | `gamer_send_scheduled_agenda` |
| Consultar la lista de deseos | `GET /api/wishlist` | `gamer_wishlist` |
| Cambiar un deseo | `PUT /api/games/{id}/wish` | `gamer_change_wish` |
| Vigilar una página de tienda | `POST /api/games/{id}/wish/watch` | `gamer_watch_wish` |
| Leer novedades de la tienda | `GET /api/games/{id}/wish/news` | `gamer_wish_news` |
| Consultar la cola | `GET /api/play-queue` | `gamer_play_queue` |
| Cambiar la cola | `POST /api/play-queue/{id}` con `action` | `gamer_change_queue` |
| Abrir una partida concreta | `GET /api/sessions/entry` con `game` y `session` | `gamer_session` |
| Publicar una partida | `POST /api/sessions/memory` | `gamer_publish_session` |
| Buscar y paginar el diario | `GET /api/sessions` con `q`, `game`, `from`, `to`, `offset`, `limit` y `withReplay=1` | `gamer_sessions` con `withReplay: true` para filtrar repeticiones |
| Consultar sesiones | `GET /api/games/{id}/sessions` | `gamer_sessions` |
| Guardar o editar una sesión | `POST /api/games/{id}/sessions` | `gamer_log_session` |
| Consultar guías | `GET /api/games/{id}/guides` | `gamer_guides` |
| Buscar enlaces guardados | `GET /api/saved-guides?q={consulta}` | `gamer_search_saved_guides` |
| Vincular un enlace guardado | `PUT /api/games/{id}/guides/{linkId}` | `gamer_attach_guide` |
| Guardar una guía | `POST /api/games/{id}/guides` con `url` | `gamer_save_guide` |
| Consultar la memoria central | `GET /api/games/{id}/memory` | `gamer_memory` |
| Publicar en memoria central | `POST /api/games/{id}/memory` | `gamer_publish_game` |

Para corregir una sesión, conserva `sessionId` y `playedAt` e indica los nuevos `minutes` y `notes`.

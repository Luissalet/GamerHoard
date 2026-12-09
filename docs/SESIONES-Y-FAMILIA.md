# Sesiones de juego y conexiones con la familia

En la ficha de un juego, **Sesiones de juego** permite anotar los minutos o usar el cronómetro. El cronómetro de cada juego se conserva en el navegador. Al pausar, el intervalo de pausa queda fuera del total. Al guardar, se registra la fecha de inicio y se usan las notas del formulario.

**Editar sesión** cambia la duración y las notas de un registro reciente, conserva su fecha y actualiza el total de la ficha. En **Historial**, el buscador filtra por título entre las 200 entradas más recientes. Puedes ver las notas y saltar a las sesiones del juego.

En **Guías del juego**, pega la URL de una guía y guárdala en el gestor de enlaces. La guía queda vinculada al juego y se puede abrir desde la ficha. También puedes buscar en los enlaces guardados por título o contenido y vincular el resultado desde la misma ficha.

En **Memoria central**, **Publicar juego** comparte el título, el estudio, la fecha de lanzamiento, los géneros y las plataformas que contiene la ficha. Las notas y sesiones se quedan en la biblioteca. **Consultar memoria** recupera la ficha publicada. Si queda pendiente, vuelve a pulsar **Publicar juego** para reintentar. **Copiar dirección** obtiene la dirección que abre el juego desde otra aplicación.

Las direcciones de familia llevan directamente al juego, al juego del catálogo, al estudio o a la lista. **Relacionado en la familia** muestra resultados de la memoria central y abre su destino a través del Hub.

## Objetivos por juego

En **Objetivos del juego**, añade tus propias metas. Puedes marcarlas como completadas, reabrirlas, cambiar su título y quitarlas desde la ficha. Las metas se incluyen en la exportación de la biblioteca.

## Buscar y preparar próximas partidas

Busca por título desde **Inicio**. Los resultados aparecen en la misma pantalla. Al limpiar el campo recuperas Inicio.

Añade juegos con **Añadir a próximas partidas** en sus fichas. En **Inicio** puedes reordenarlos, abrirlos, quitarlos e iniciar el primero. Al iniciarlo, el juego pasa a «Jugando», sale de la cola y la ficha abre las sesiones. Las exportaciones incluyen la cola de la biblioteca.

## REST y MCP

| Operación | REST | MCP |
| --- | --- | --- |
| Consultar objetivos | `GET /api/games/{id}/goals` | `gamer_goals` |
| Cambiar un objetivo | `PUT /api/games/{id}/goals/{goalId}` | `gamer_save_goal` |
| Quitar un objetivo | `DELETE /api/games/{id}/goals/{goalId}` | `gamer_remove_goal` |
| Consultar la cola | `GET /api/play-queue` | `gamer_play_queue` |
| Cambiar la cola | `POST /api/play-queue/{id}` con `action` | `gamer_change_queue` |
| Consultar sesiones | `GET /api/games/{id}/sessions` | `gamer_sessions` |
| Guardar o editar una sesión | `POST /api/games/{id}/sessions` | `gamer_log_session` |
| Consultar guías | `GET /api/games/{id}/guides` | `gamer_guides` |
| Buscar enlaces guardados | `GET /api/saved-guides?q={consulta}` | `gamer_search_saved_guides` |
| Vincular un enlace guardado | `PUT /api/games/{id}/guides/{linkId}` | `gamer_attach_guide` |
| Guardar una guía | `POST /api/games/{id}/guides` con `url` | `gamer_save_guide` |
| Consultar la memoria central | `GET /api/games/{id}/memory` | `gamer_memory` |
| Publicar en memoria central | `POST /api/games/{id}/memory` | `gamer_publish_game` |

Para corregir una sesión, conserva `sessionId` y `playedAt` e indica los nuevos `minutes` y `notes`.

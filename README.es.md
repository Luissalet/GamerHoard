# GamerHoard

[English](README.md)

Una **biblioteca de videojuegos con app web y nativa**. En el modo compartido, la web y las herramientas MCP usan el mismo JSON (`~/.gamerhoard/library.json`). Se conservan también los modos originales de navegador, dispositivo y nube:

- una **app web** servida en tu propio ordenador (`http://127.0.0.1:5207`),
- las **herramientas MCP** que usa Faustus (o cualquier cliente MCP) desde un chat,
- una **app nativa** opcional (Expo, SQLite en el dispositivo).

El modo local compartido se abre sin iniciar sesión. El modo opcional de Supabase conserva las cuentas y funciones de comunidad. La app nativa usa por defecto su propia biblioteca SQLite. Faustus declara Node.js 22.13 o superior para este plugin.

## Puesta en marcha

```sh
git clone https://github.com/Luissalet/GamerHoard.git
cd GamerHoard
npm run setup       # una vez: dependencia del servidor (Express)
npm install         # una vez: herramientas del cliente web
npm run build:web   # una vez, y tras cambiar el cliente
npm run server      # http://127.0.0.1:5207
```

En Windows, `GamerHoard.bat` instala las dependencias del servidor si no existe `server/node_modules`. Si falta `apps/mobile/dist/index.html`, instala las dependencias de la raíz cuando no existe `node_modules` y compila el cliente web. Abre `http://127.0.0.1:5207`. Para usar otro puerto, define `GAMERHOARD_PORT`, ejecuta `npm run server` y abre ese puerto. Define `RAWG_API_KEY` antes de arrancar el servidor para activar la búsqueda en el catálogo y sus metadatos (portadas, listas de DLC y dónde jugar). La biblioteca compartida, las notas, las sesiones y la importación de Steam funcionan sin clave de RAWG.

Por defecto, la app web en modo compartido y el servidor MCP leen y escriben el mismo archivo y se enteran de los cambios del otro: un juego que marcas como completado en el navegador queda completado para Faustus, y una sesión que registra Faustus aparece en el navegador al refrescar.

## Qué hace la app web

- **Inicio**: los juegos en marcha y dónde los dejaste, los cronómetros abiertos, las partidas programadas, la cola de próximas, los pedidos por recibir y lo último añadido. «¿A qué juego ahora?» elige entre los pendientes.
- **Todos**: la biblioteca con portadas o como tabla, por estado, con búsqueda por título o estudio (**/**), filtros de estado, plataforma, género y favoritos, orden por lo último, título, horas, nota o lanzamiento, y el enlace de la búsqueda. Mantén pulsado un juego para las acciones rápidas.
- **Ficha del juego**: estado con un toque, nota (1 a 10), cronómetro, **sesiones de juego** con minutos, fecha y nota, notas personales, objetivos, reservas, plataformas que tienes, listas, deseo, guías, lista de DLC cuando RAWG ofrece las expansiones y, según disponibilidad, Metacritic, enlaces a tiendas, tráileres, capturas y juegos similares.
- **Logros guardados de Steam**: en el modo compartido, el apartado Logros de un juego de la biblioteca vinculado a Steam muestra la fecha de la instantánea cuando está disponible, el progreso global (desbloqueados/total), los nombres, las descripciones y las fechas de desbloqueo conocidas. La búsqueda y los filtros de desbloqueados o pendientes tienen su propio recuento y páginas de 20. El progreso global se conserva. El apartado distingue una instantánea ausente de otra con solo el resumen y consulta los datos locales.
- **Explora**: busca en RAWG, tendencias, novedades, populares y mejor valorados, por género y plataforma; añade juegos directamente a la lista de pendientes.
- **Estadísticas y perfil**: tiempo por día, por juego y por hora de un periodo, totales, terminados, nota media y lo más frecuente en géneros, plataformas y estudios. Cada fila abre lo que cuenta: el día en el calendario, el juego o esa parte de la biblioteca.
- **Calendario** (desde Historial, Diario o un día de Estadísticas): lo jugado, lo programado y los lanzamientos de cada mes, y el día elegido con sus partidas.
- **Propuestas**: lo que un asistente propone para un juego o una colección aparece en su página, para conservarlo o descartarlo cambio a cambio.
- **Historial**: actividad reciente por días, incluidas las sesiones registradas con sus minutos en el modo compartido.
- **Importar de Steam**: escribe un perfil (nombre personalizado, URL o SteamID64) y una clave de la API web de Steam. El cliente los recuerda localmente tras una importación correcta. En el modo compartido, volver a importar actualiza las horas de Steam de los juegos vinculados y conserva las sesiones locales, las notas y el progreso.
- **Ajustes**: cambiar de idioma (la web local empieza en el del navegador; la app nativa, en inglés), elegir la fuente de datos, instalar la app web en navegadores compatibles y exportar datos en JSON.

- **Dónde lo dejaste**: si Baird sigue tu partida, la ficha se abre con el sitio, la misión y su siguiente paso, qué intentabas y qué llevabas, la imagen que lo recuerda y el último minuto antes de guardar. **Dame una pista** va de paso en paso: una pregunta, una dirección y la solución, con lo que hay en tu pantalla y las guías guardadas de ese juego. Inicio reúne los juegos que puedes retomar. Sin Baird enseña tu última nota y los objetivos abiertos. La sesión se registra sola con sus minutos y una línea de diario espera a que la conserves o la descartes en el Hub, en «Cambios propuestos».
- **Sesiones y reservas**: temporizador de sesión (también desde el inicio), registro manual con fecha, diario completo con búsqueda, donde también se corrigen los minutos y la nota de cada sesión, notas y varias repeticiones por sesión, objetivos por juego e informes por periodo. Las reservas de juego se programan (también cuatro semanas seguidas), se aplazan, se repiten, se enlazan a la sesión registrada y se envían a la agenda de la familia, que actualiza o completa la cita.
- **Deseos y pedidos**: lista de deseos con precio objetivo a la que se añaden juegos de la biblioteca, vigilancia de páginas de tienda, pedidos seguidos por envío y moneda con recepciones parciales y avisos en el inicio de lo que necesita atención.
- **Inicio y colecciones**: próximas partidas, temporizadores activos, cola de juegos, colecciones en la biblioteca compartida y alta de juegos por título. Las guías, colecciones, sesiones, reservas y pedidos tienen dirección de familia y se publican en la memoria central. Detalle en [docs/SESIONES-Y-FAMILIA.md](docs/SESIONES-Y-FAMILIA.md).

## Conectar con Faustus

Faustus carga [`faustus-plugin.json`](faustus-plugin.json) con `GAMERHOARD_DIR` apuntando a este repositorio. Declara el servidor MCP por stdio (`mcp/server.mjs`), la app web (puerto 5207, salud en `GET /api/health`, arranque con `node server/index.mjs`) y el copiloto. Para configurar un cliente MCP manualmente, usa `node` con la ruta absoluta a `mcp/server.mjs` como argumento. Desde el repositorio, `npm start` inicia el mismo servidor por stdio. El campo `APP_URL` del manifiesto indica la URL que usa Faustus para la web.

### Familia

La web compartida abre direcciones de familia para juegos guardados (`hoard://gamerhoard/game/<id>`), juegos de catálogo (`catalog-game`), estudios (`studio`) y listas del navegador (`list`). Al llegar desde la familia, el elemento recibe el foco y queda resaltado. Si falta un juego guardado o una lista, la app avisa y permite volver. Las listas están disponibles en el navegador que las creó. Las lecturas de juegos por REST y MCP incluyen la dirección `familyUri`.

**Relacionado en la familia** aparece al final de la información del juego guardado. El servidor consulta la memoria central en todos los ámbitos con la dirección y el título del juego. Las notas, las sesiones, el tiempo jugado, las valoraciones, el estado y los logros se quedan en la app. El acceso junto al título lleva al panel, que distingue una respuesta vacía de una memoria lenta o inaccesible. Las direcciones de familia de las descripciones de solo lectura usan la misma apertura que los relacionados. El bloque `x-knowledge` del manifiesto declara conjuntos vacíos de escrituras y eventos.

### Copiloto de Faustus

El servidor añade por defecto el botón de Faustus al HTML de la app web. El botón abre un panel lateral. Con cada mensaje, `window.hoardCopilot.context` incluye la fuente de datos seleccionada en `view.backend` y el contexto de la vista actual.

| Vista | Qué recibe Faustus |
|-------|--------------------|
| Ficha de juego (`/show/<id>`) | el juego abierto en `active_objects` con su id, título, estado y los datos disponibles de plataformas, nota, horas, favorito, DLC, estudio y géneros. Las notas personales, los minutos y las notas de sesión sin guardar van en `view.editor`. |
| Hoy (`/`) y Biblioteca (`/library`) | hasta ocho juegos de los resultados mostrados, o de los que están en marcha y los últimos añadidos en Hoy. Los filtros, el orden y el juego elegido van en `view`. El texto de búsqueda va en `view.editor`. |
| Estadísticas y perfil | un resumen en `view.summary` (juegos por estado, horas, favoritos y más jugados). La vista de perfil también incluye el perfil de la fuente seleccionada en `view.profile` cuando está disponible. |
| Lista personalizada (`/list/<id>`) | una lista guardada de la fuente seleccionada con su id, nombre, número de elementos y visibilidad en `active_objects` |
| Explora | el texto de búsqueda en `view.editor` |
| Importar de Steam | el perfil que has escrito (nunca la API key) |
| Otras vistas, o un juego o lista ausente de la fuente seleccionada | `active_objects: []` |

Tras cada turno de Faustus se refrescan una vez las listas abiertas sin perder lo que estás escribiendo. Define `HOARD_COPILOT=0` antes de arrancar el servidor para desactivar el botón y las rutas del copiloto. Consulta las [rutas REST y del copiloto](docs/API.md).

Cada petición de contexto captura la pantalla y los campos pendientes antes de que terminen las lecturas nativas, para no mezclar dos vistas si navegas durante la petición. Una biblioteca filtrada sin coincidencias envía cero juegos. Las notas personales que estás editando siguen pendientes cuando un turno actualiza la nota guardada; el siguiente Guardar escribe el borrador local conservado.

## Herramientas MCP

- `gamer_list` busca y filtra juegos por estado, favorito y plataforma, con paginación (`offset`). `gamer_get` consulta un juego por su id en la biblioteca, su id de RAWG o `steam:<appid>`.
- `gamer_add`, `gamer_update`: añadir juegos y actualizar estado, nota de 1 a 10, notas, favoritos, plataformas, etiquetas, horas, progreso, portada, estudio y total de DLC.
- `gamer_remove`: borra un juego de la biblioteca. Exige `confirm: true`.
- `gamer_dlc`: registra expansiones por título y las marca como completadas. La [ruta REST de DLC](docs/API.md#library) también admite la posición opcional en el catálogo (`number`) que usa la lista web.
- `gamer_log_session`, `gamer_sessions`: registran sesiones locales y consultan el historial de un juego o de toda la biblioteca. Para corregir una sesión, reutiliza su `sessionId` obligatorio en el mismo juego y envía el nuevo total de minutos y `playedAt` en ISO 8601 con zona horaria. Los filtros aceptan fechas UTC o marcas ISO con extremos inclusivos. `limit` afecta a las filas devueltas, mientras que `total` y `minutes` cubren todas las sesiones que encajan.
- `gamer_stats` resume la biblioteca. `gamer_backlog` da sugerencias deterministas de juegos pendientes y pausados por defecto. Con `includePaused: false`, excluye los pausados.
- `gamer_activity`: resumen de actividad de un rango de fechas inclusivo, ordenado por minutos y agrupado por día UTC. Solo cuentan las sesiones con fecha. Ver [Resúmenes de actividad](docs/ACTIVITY.md).
- `gamer_search_catalog`, `gamer_add_from_catalog`: metadatos opcionales de RAWG (necesitan `RAWG_API_KEY` en el proceso MCP).
- `gamer_import_steam`: pasa un SteamID64 y la Web API key **en la llamada** para importar una biblioteca pública y las horas. `syncExistingPlaytime: true` refresca las horas de juegos ya enlazados sin contar dos veces las sesiones registradas. La key no se guarda en el JSON ni en logs.
- `gamer_sync_steam_achievements`, `gamer_achievements`: actualizan la instantánea de un juego vinculado a Steam con un SteamID64 y una clave en la llamada, o consultan los logros guardados con búsqueda, filtro de desbloqueo y paginación.
- `gamer_import_json`, `gamer_export_json`: añaden juegos desde un archivo de GamerHoard o del formato antiguo `watchhoard-export` (hasta 25 MiB), o exportan toda la biblioteca compartida. Al importar una exportación de GamerHoard se añaden a los juegos existentes las sesiones que falten; una importación rechazada deja la biblioteca intacta. La exportación crea un archivo nuevo sin sobrescribir otro.

Los estados son `backlog`, `playing`, `paused`, `completed` y `dropped`. La app web los muestra como Pendiente, Jugando, Pausado, Completado y Abandonado.

- `gamer_where_left` dice dónde se dejó un juego y hace cuánto. Con `gamer_play_now` y `gamer_save_recap`, la app que ve la pantalla sigue una sesión y deja su resumen.
- `gamer_add_note` añade a las notas, `gamer_set_cover` usa como portada una imagen de este ordenador (se guarda en `covers/`, junto a la biblioteca), `gamer_add_wish` pone un juego en la lista de deseos por su nombre, `gamer_import_table` lee un CSV o TSV (Juego, Estado, Horas, Nota, Plataforma, en español o en inglés) y puede reunir esos juegos en una colección, y `gamer_remove_session` quita del diario una sesión y sus minutos.
- `proposal_open`, `proposal_add`, `proposal_ready`, `proposal_list`, `proposal_get`, `proposal_decide` y `proposal_undo`: los cambios de un agente en un juego o una colección (estado, nota, notas, objetivos, sesiones, deseo, juegos que la forman) esperan aparte hasta que conservas, descartas o deshaces cada uno; se deciden en el Hub, en «Cambios propuestos». Cualquier herramienta de escritura se puede llamar también como propuesta con `X-Hoard-Mode: propose`.

## Qué pueden usar las demás apps

`x-family.materials` declara los juegos, las colecciones, las sesiones con nota o repetición, las reservas, los pedidos y los meses de juego. `GET /api/family/things`, `/api/family/things/preview` y `/api/family/material` los listan, los enseñan (portada, datos, notas, sesiones, objetivos) y los entregan en JSON, Markdown, tabla o calendario. La biblioteca recibe productos y direcciones web (lista de deseos), hojas de juegos, imágenes (portada), texto (notas) y cualquier cosa con dirección de la familia, que queda enlazada en la ficha del juego.

## Configuración

| Variable | Por defecto | Significado |
|----------|-------------|-------------|
| `GAMERHOARD_PORT` | `5207` | puerto de la app web |
| `GAMERHOARD_DATA_FILE` | `~/.gamerhoard/library.json` | archivo de la biblioteca (lo comparten servidor y MCP; defínela en ambos) |
| `GAMERHOARD_URL` | `http://127.0.0.1:5207` | app web por la que pasa el servidor MCP mientras esté abierta con la misma biblioteca: ahí cada conversación tiene sus propuestas y su historial. Con la app cerrada usa la biblioteca directamente, salvo para las propuestas |
| `GAMERHOARD_DATA_DIR` | carpeta de la biblioteca | carpeta de estado del servidor para el copiloto. Si `GAMERHOARD_DATA_FILE` no está definida, el servidor web usa `library.json` en esta carpeta. Define `GAMERHOARD_DATA_FILE` en ambos procesos para compartir la biblioteca de esta carpeta. |
| `GAMERHOARD_DIST` | `apps/mobile/dist` | cliente web compilado |
| `GAMERHOARD_ALLOWED_HOSTS` | solo nombres locales | nombres de host HTTP adicionales separados por comas. El servidor escucha en `127.0.0.1`. |
| `RAWG_API_KEY` | ninguna | clave del catálogo para el servidor y MCP. El servidor web local también admite `EXPO_PUBLIC_RAWG_KEY` como alternativa en el entorno de su proceso. |
| `GAMERHOARD_FAUSTUS_URL`, `HOARD_FAUSTUS_URL` | `http://127.0.0.1:7000` y después `http://127.0.0.1:7001` | dirección alternativa del copiloto. La variable específica de GamerHoard tiene prioridad. El copiloto también puede localizar Faustus a través del Hub. |
| `HOARD_FAUSTUS_TOKEN` | ninguno | autenticación opcional del enlace entre el copiloto y Faustus |
| `HOARD_COPILOT` | activo | `0` desactiva el botón y las rutas del copiloto |

Para hacer una copia de la biblioteca compartida, copia el archivo de la biblioteca o usa Ajustes > Exportar datos o `gamer_export_json`. Las colecciones del navegador se guardan por separado.

## App nativa

`apps/mobile` es un proyecto Expo. En su modo local por defecto, la app nativa guarda su biblioteca en SQLite en el dispositivo. Consulta RAWG directamente cuando se configura `EXPO_PUBLIC_RAWG_KEY`. Usa `apps/mobile/.env.example` como plantilla. La misma clave pública de compilación permite consultar RAWG en los modos de navegador y nube de la web.

## Verificar

```sh
npm test             # biblioteca MCP, servidor REST, contexto del copiloto, manifiesto
npm run typecheck    # el cliente Expo
```

## Límites

- Las herramientas MCP y la API REST compartida operan sobre la biblioteca local compartida de juegos. Las colecciones del navegador y las cuentas en la nube tienen sus propias fuentes de datos.
- El panel de logros usa la biblioteca local compartida. Actualizar la instantánea es la operación explícita MCP/API de Steam.
- En el modo compartido, Borrar datos vacía el almacenamiento de las colecciones históricas del navegador, incluida la biblioteca del navegador, y conserva los juegos compartidos. En los modos de navegador y nube, Borrar datos elimina los datos de la biblioteca de la fuente activa. Ajustes ofrece una exportación específica de las colecciones del navegador. Esta también puede incluir juegos y entradas de historial de la biblioteca compartida.
- Las consultas al catálogo en el modo compartido usan la clave de RAWG del servidor. Las URL de portadas guardadas, incluidas las de las importaciones de Steam, se pueden mostrar sin esa clave.
- El funcionamiento en iOS/Android y la conexión a una nube real requieren su entorno configurado; la comprobación de tipos y los fixtures de contrato son aparte.

## Fuentes de datos

En Ajustes puedes elegir la biblioteca compartida con Faustus, la biblioteca del navegador o tu cuenta en la nube. `EXPO_PUBLIC_BACKEND=localapi` es el modo web por defecto; `memory` y `local` usan el almacenamiento del navegador en web, `local` usa SQLite en nativo y `supabase` selecciona la fuente en la nube en ambas plataformas. La nube lee `EXPO_PUBLIC_SUPABASE_URL` y `EXPO_PUBLIC_SUPABASE_ANON_KEY` de la configuración y usa el inicio de sesión original, con la importación por cuenta de Steam junto a la importación manual por perfil. Los modos compartido y navegador no requieren inicio de sesión ni renuevan una sesión de nube; la entrada de la nube ofrece volver a la biblioteca compartida.

Los juegos y las sesiones compartidos pasan por la biblioteca REST/MCP. Las listas personalizadas y otras colecciones históricas de los modos compartido y de navegador utilizan el almacenamiento del navegador y se conservan al recargar la página. Añade un juego a una lista desde su ficha. El modo nube usa su propia cuenta, biblioteca y funciones de comunidad. Las colecciones del navegador se quedan en ese navegador.

`packages/` y `supabase/` contienen el código compartido y el esquema de la nube; aquí no se ejecutan migraciones, despliegues ni cuentas de proveedores.

## Estructura del proyecto

| Ruta | Contenido |
|---|---|
| `server/` | servidor web (Express) y relevo del copiloto |
| `mcp/` | servidor MCP y código de la biblioteca |
| `apps/mobile/` | cliente Expo: compilación web y app nativa |
| `packages/`, `supabase/` | código compartido y esquema de la nube |
| `docs/` | `API.md`, `ACTIVITY.md` |
| `faustus-plugin.json` | manifiesto del plugin |

## Skills

El bloque `skills` de `faustus-plugin.json` selecciona `game-library-tracking` de la biblioteca de la familia. Cuando hay skills disponibles para MCP, `skills_list` las enumera y `skill_read` abre una. Define `GAMERHOARD_SKILLS_DIR` para cambiar la carpeta o `HOARD_SKILLS=0` para desactivar las herramientas. Si no defines otra carpeta, MCP busca `skills/` junto a `GAMERHOARD_DATA_FILE` cuando está definida, o `data/skills/` en el repositorio.

## Licencia

Véase `LICENSE`.

La herramienta de solo lectura `gamerhoard_link_health` acepta una llamada HTTP autenticada sin argumentos. Devuelve el ID y la versión de la app sin consultar la biblioteca ni contactar con servicios.

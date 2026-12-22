# GamerHoard

Biblioteca de **videojuegos** local y de un solo usuario. La app web y las herramientas MCP de Faustus comparten **un único archivo** (`~/.gamerhoard/library.json`); una app nativa opcional tiene además su propio SQLite. Los datos de catálogo vienen de **RAWG** (https://rawg.io) y la importación estrella es la de **Steam**. El modo compartido se abre sin cuenta; se conservan los modos originales de navegador, SQLite y Supabase, incluidas las pantallas de cuentas y comunidad. La web pública no se modifica.

Guía de uso y herramientas: `README.es.md`. Rutas REST y del copiloto: `docs/API.md`.

Estados: **Pendiente · Jugando · Pausado · Completado · Abandonado**.

## Puesta en marcha

1. (Opcional) **RAWG key gratis**: https://rawg.io/apidocs → `RAWG_API_KEY` en el entorno del servidor.
2. `npm run setup`, `npm install`, `npm run build:web`, `npm run server` (o `GamerHoard.bat` en Windows) → http://127.0.0.1:5207.

Detalles, variables de entorno y límites en `README.es.md`.

## Importar tu cuenta de Steam

Ajustes → **Importar de Steam** (o el botón de la biblioteca/perfil vacíos):

1. Consigue tu **Steam Web API key** (gratis): https://steamcommunity.com/dev/apikey
2. Escribe tu **perfil** (nombre, URL o SteamID64) y la **API key**. La key se recuerda solo en el navegador y nunca va al archivo de la biblioteca.
3. «Detalles del juego» de tu perfil debe estar en **Público**.

Carga todos tus juegos con sus **horas jugadas**, marca la plataforma **PC** y calcula el estado: jugado en los últimos 90 días → **Jugando**, jugado antes → **Pausado**, sin jugar → **Pendiente**. Las llamadas a Steam las hace el servidor local (el navegador no puede por CORS); en la app nativa van directas.

## Qué incluye

- **Hoy**: los juegos en marcha y dónde lo dejaste, el cronómetro, las últimas semanas, lo programado, la cola y el selector **«Elegir a qué jugar»** (aleatorio ponderado de lo pendiente; favoritos x3, pausados x2).
- **Acciones rápidas**: mantén pulsado un juego para cambiar estado, marcar favorito o quitarlo.
- **Ficha de juego**: estados de un toque, nota 1-10 con estrellas, notas personales, descripción, géneros, dónde jugar, plataformas con propiedad, DLC marcables, **sesiones de juego**, Metacritic y enlaces, saga, estudio, capturas, tráiler, similares y tus horas.
- **Biblioteca**: portadas o tabla, buscador (en web, **/**), estado, plataforma, género, favoritos y orden.
- **Diario, Calendario, Deseos y pedidos, Colecciones**: en el móvil, desde la barra de abajo y Más.
- **Explora**: buscar, tendencias, novedades, populares, mejor valorados, por género y plataforma; **+** añade al backlog (mantén pulsado para elegir estado).
- **Perfil, Stats, Historial, Ajustes** (idioma, instalar, importar Steam, exportar).
- **Copiloto de Faustus**: botón en todas las páginas con el contexto de la vista (juego abierto, juegos listados, campos sin guardar).

## Qué no hace

En el modo compartido no hay cuentas ni sincronización entre equipos. No sigue películas ni series, y «Borrar datos» conserva los juegos compartidos. Los logros de Steam se ven en la web, pero se actualizan con las herramientas MCP. Los metadatos de internet necesitan `RAWG_API_KEY`. «Dónde lo dejaste» necesita que Baird siga la partida.

## Nota técnica (nombres internos)

Para minimizar cambios sobre la base original se conservan nombres internos con otra semántica: `shows` / `tvdb_id` = **juego** (id de RAWG; juegos de Steam `2_000_000_000 + appid`; manuales `1_000_000_000 + hash`), `episode` / `ep_state` = **DLC**, `network` = **estudio**. Datos en `apps/mobile/src/rawg.ts` y `apps/mobile/src/steam.ts`; `src/tmdb.ts` reexporta de `rawg.ts`. El cliente web habla con `server/app.mjs` mediante `apps/mobile/src/db/localapi.ts`; el servidor y el MCP comparten `mcp/library.mjs`.

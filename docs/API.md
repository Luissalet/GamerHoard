# GamerHoard local API

`node server/index.mjs` (default `http://127.0.0.1:5207`) serves the built web client and a REST API. By default, REST and MCP use `~/.gamerhoard/library.json`. To share a different file, set `GAMERHOARD_DATA_FILE` to the same path in both processes. Setting `GAMERHOARD_DATA_DIR` on its own can change the web server's library path to `library.json` in that directory. MCP still uses its default path. The server listens on `127.0.0.1`. `GAMERHOARD_ALLOWED_HOSTS` adds accepted HTTP host names. Errors are `{ "error": "..." }` with the HTTP status.

Games include `tvdbId`, the numeric ID used by the web client. It is the RAWG ID when available, `2000000000 + appid` for a Steam game without a RAWG ID, or a stable hash-based ID for a manual game. Pass either the library ID or `tvdbId` as `:id`.

## Library

| Route | Purpose |
|-------|---------|
| `GET /api/health` | `{ ok, service: "gamerhoard", app: "gamerhoard", version, games, dataFile, rawg }` |
| `GET /api/config` | `{ backend: "localapi", version, dataFile, rawg, steam: "per-call-key" }` |
| `GET /api/games?query&state&favorite&platform&limit&offset` | `{ total, games }` |
| `POST /api/games` | add a game (`title` required; `state`, `rawgId`, `steamAppId`, `platforms`, `genres`, `coverUrl`, `studio`, `dlcTotal`, ...). 201 when added, 200 when it already existed |
| `GET /api/games/:id` | one game with its DLC list |
| `PATCH /api/games/:id` | change `state`, `favorite`, `rating`, `notes`, `ownedPlatforms`, `platforms`, `genres`, `tags`, `progressPercent`, `coverUrl`, `studio`, `released`, `dlcTotal`, ... Only the fields sent change |
| `DELETE /api/games/:id` | remove the game |
| `PUT /api/games/:id/dlc` | `{ title, completed, number? }` mark a DLC |
| `GET /api/games/:id/sessions?from&to&limit` | play sessions of a game |
| `POST /api/games/:id/sessions` | `{ minutes, playedAt?, notes?, sessionId? }` log a session (a unique ID and the current time are filled in when missing) |
| `GET /api/games/:id/achievements?unlocked&query&offset&limit` | saved Steam achievements; `summary` contains the global snapshot `{ unlocked, total }` or null, while `total` counts filtered results independently of paging. `available` distinguishes an individual list from a summary-only or absent snapshot; `syncedAt` is its saved timestamp. Also returned by `gamer_achievements`. |
| `POST /api/games/:id/steam-achievements` | refresh a game linked to Steam with `{ steamId, apiKey }`. As with the import route, `steamId` accepts a SteamID64, profile URL or vanity name. The key is used for the call. |
| `GET /api/sessions?from&to&limit` | sessions of every game |
| `GET /api/stats` | library statistics |
| `GET /api/activity?from&to&limit` | activity recap |
| `GET /api/backlog?genre&platform&includePaused&limit` | backlog suggestions |
| `GET /api/export` | the whole library as JSON |
| `POST /api/import` | atomic additive import of a library JSON up to 25 MiB (413 above the limit). A GamerHoard export can add missing sessions to existing games. It keeps existing session edits and game metadata. When a session is added, the library derives the base playtime if needed, recalculates total minutes and updates the game's modification timestamp. |

## Catalogue and Steam

| Route | Purpose |
|-------|---------|
| `POST /api/steam/import` | `{ steamId, apiKey, syncExistingPlaytime? }`; `steamId` can be a SteamID64, a profile URL or a vanity name |
| `GET /api/catalog/search?q&limit` | RAWG search (`query` also works in place of `q`). Returns 503 if the server has neither `RAWG_API_KEY` nor the fallback `EXPO_PUBLIC_RAWG_KEY`. |
| `POST /api/catalog/add` | add a RAWG game by id |
| `GET /api/rawg/<games\|genres\|platforms\|developers\|publishers>/...` | proxy to RAWG; the key is added by the server and any `key` sent by the client is dropped |

## Faustus copilot

When the built web client is present, the shared server helpers install these routes unless `HOARD_COPILOT=0`.

| Route | Purpose |
|-------|---------|
| `GET /api/copilot/info` | local app and data-space metadata, panel URL, and a local settings URL. No upstream lookup. |
| `GET /api/copilot/panel.js` | the `faustus-chat` element, relayed from Faustus |
| `GET /api/copilot/settings` | redirects to the settings page on the selected Faustus endpoint |
| `POST /api/copilot/proxy` | relay of the chat requests, including streaming |
| `GET /api/copilot/launcher.js` | the floating button and side panel, injected as `<script type="module">` into every HTML page |

Discovery checks the configured endpoints first, followed by the address reported by the Hub when the copilot has been moved. `HOARD_HUB_URL` can set the Hub address used for this discovery. The launcher is served locally even when discovery fails. The panel, settings and proxy return 503 with `copilot_unavailable` when no candidate responds with copilot capabilities.

The client side is `window.hoardCopilot` (`apps/mobile/src/copilot.ts`, context builders in `apps/mobile/src/copilotContext.ts`):

- `context(base)` returns `{ active_objects, view }`; see the table in the README. It never throws.
- `onTurnEnd(detail)` and the `hoard:copilot-turn-end` event refresh the mounted lists once (debounced) and keep unsaved form input.

`HOARD_COPILOT=0` disables the injection. `faustus-plugin.json` lists the context keys under `x-family.copilot`.

## Data sources

Settings lets the web user choose the shared Faustus library, the historical browser library or the cloud account. `EXPO_PUBLIC_BACKEND=localapi` is the web default. `memory` and historical `local` use browser storage on web. Native builds use SQLite by default, or Supabase when `EXPO_PUBLIC_BACKEND=supabase`. Cloud mode uses `EXPO_PUBLIC_SUPABASE_URL` and `EXPO_PUBLIC_SUPABASE_ANON_KEY`. The cloud landing page provides a way back to the shared library.

Shared games and sessions use the REST/MCP library. Lists and other historical browser collections persist in browser storage. A game can be added to a custom list from its detail page. Cloud mode uses its own account and community features. Its Steam account flow is available alongside manual profile import. The shared REST client reports an error for historical episode-counter operations such as setting air dates or recording rewatches.

The repository includes the shared packages and the cloud schema in `supabase/`. Cloud mode requires a configured backend.

The shared data source's REST client reads `EXPO_PUBLIC_GAMERHOARD_URL` when present at runtime and otherwise uses relative URLs. In shared web mode, Steam profile import, RAWG catalogue requests, shared export and copilot use same-origin URLs. In browser and cloud modes, the client can query RAWG directly with the public build key.

## Direcciones de familia

| Tipo | Dirección | Llegada |
| --- | --- | --- |
| Juego de biblioteca | `hoard://gamerhoard/game/<id>` | `GET /open/game/:id`, que admite el identificador de biblioteca y el número de la ficha |
| Juego de catálogo | `hoard://gamerhoard/catalog-game/<id>` | `GET /open/catalog-game/:id`, con identificador de catálogo |
| Estudio | `hoard://gamerhoard/studio/<id>` | `GET /open/studio/:id`, con identificador de catálogo |
| Lista | `hoard://gamerhoard/list/<id>` | `GET /open/list/:id`, con identificador de la lista del navegador |

Las lecturas de juegos por REST y MCP incluyen `familyUri`. `GET /api/family/related?uri=<URI>` construye la consulta con el título guardado, consulta todos los ámbitos y devuelve el resultado o el motivo de indisponibilidad. `GET /api/family/open` resuelve la dirección y `POST /api/family/open` la abre a través del servicio de la familia. `GET /api/family/related.js` y `GET /api/family/uri-links.js` sirven los elementos de la interfaz web.

## Tools for the family

`GET /api/agent/tools` lists the same tools as the MCP server and `POST /api/agent/call` with `{name, arguments}` runs one over the shared library, so any app of the family can use them through the Hub while the web server is running.

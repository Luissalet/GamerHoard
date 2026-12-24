# GamerHoard

[Español](README.es.md)

A **video game library with web and native apps**. In shared local mode, the web app and MCP tools use the same JSON file (`~/.gamerhoard/library.json`). The historical browser, device and optional cloud data sources remain selectable:

- a **web app** served on your own computer (`http://127.0.0.1:5207`),
- the **MCP tools** that Faustus (or any MCP client) uses from a chat,
- an optional **native app** (Expo, SQLite on the device).

Shared local mode opens without login. Optional Supabase mode retains accounts and community features. The native app uses its own SQLite library by default. Faustus declares Node.js 22.13 or newer for this plugin.

## Quick start

```sh
git clone https://github.com/Luissalet/GamerHoard.git
cd GamerHoard
npm run setup       # once: server dependency (Express)
npm install         # once: web client toolchain
npm run build:web   # once, and after changing the client
npm run server      # http://127.0.0.1:5207
```

On Windows, `GamerHoard.bat` installs the server dependencies if `server/node_modules` is absent. If `apps/mobile/dist/index.html` is missing, it installs the root dependencies when `node_modules` is absent and runs the web build. It opens `http://127.0.0.1:5207`. For a custom port, set `GAMERHOARD_PORT`, run `npm run server` and open that port. Set `RAWG_API_KEY` before starting the server to enable catalogue search and metadata (covers, DLC lists and where to play). The shared library, notes, sessions and Steam import work without a RAWG key.

By default, the web app in shared mode and the MCP server read and write the same file and notice each other's changes: a game you mark as completed in the browser is completed for Faustus, and a session Faustus logs shows up in the browser after a refresh.

## What the web app does

- **Home**: the games in progress and where you left them, running timers, booked sessions, the up next queue, orders to receive and the last games added. "What to play now?" picks from the backlog.
- **All**: the library as covers or as a table, by state, with search by title or studio (**/**), filters for state, platform, genre and favourites, order by latest, title, hours, rating or release, and the link to a search. Long-press a game for quick actions.
- **Game page**: one-tap state, rating (1 to 10), timer, **play sessions** with minutes, date and a note, personal notes, goals, reservations, owned platforms, lists, wish, guides, a DLC checklist when RAWG lists the expansions, and Metacritic, store links, trailers, screenshots and similar games when available.
- **Saved Steam achievements**: in shared mode, the Achievements part of a library game linked to Steam shows the snapshot date when available, overall unlocked/total progress, names, descriptions and known unlock dates. Search and unlocked/locked filters have their own result count and pages of 20. The overall progress stays the same. It distinguishes a missing snapshot from one with a summary only and reads local data.
- **Explore**: search RAWG, trends, new releases, popular and top rated, by genre and platform; add straight to the backlog.
- **Statistics and profile**: time by day, by game and by hour of a period, totals, completion, average rating and the most frequent genres, platforms and studios. Every row opens what it counts: the day in the calendar, the game or that part of the library.
- **Calendar** (from History, the journal or a day in Statistics): what was played, what is booked and what comes out each month, and the chosen day with its sessions.
- **Proposals**: what an assistant proposes for a game or a collection shows on its page, to keep or discard change by change.
- **History**: recent activity by day, including logged sessions with minutes in shared mode.
- **Import from Steam**: enter a profile (vanity name, URL or SteamID64) and a Steam Web API key. After a successful import the client remembers them locally. In shared mode, importing again refreshes the Steam playtime of linked games while preserving local sessions, notes and progress.
- **Settings**: change language (the local web starts in the one of the browser, the native app in English), select a data source, install the web app where supported and export data as JSON.

- **Where you left off**: when Baird follows your game, its page opens with the place, the quest and its next step, what you were trying and what you carried, the picture that brings it back and the last minute before saving. **Give me a hint** goes one step at a time: a question, a direction, then the solution, from your screen and the guides saved for that game. Home lists the games to pick up again. Without Baird it shows your last note and open goals. The session is logged by itself with its minutes, and a diary line waits to be kept or discarded in the Hub, under “Proposed changes”.
- **Sessions and reservations**: session timer (also from home), manual logging with a date, a searchable play journal, where the minutes and note of each session can also be corrected, notes and several replays per session, per-game goals and reports by period. Play reservations can be scheduled (including four weekly slots), postponed, repeated, linked to the recorded session and sent to the family agenda, which updates or completes the appointment.
- **Wishes and orders**: wishlist with target prices, where library games can be added, store page watching, tracked orders grouped by shipment and currency with partial receipts, and home alerts for orders that need attention.
- **Home and collections**: upcoming play, active timers, a play queue, collections in the shared library and adding games by title. Guides, collections, sessions, reservations and orders have family addresses and are published to central memory. Details in [docs/SESIONES-Y-FAMILIA.md](docs/SESIONES-Y-FAMILIA.md).

## Connect to Faustus

Faustus loads [`faustus-plugin.json`](faustus-plugin.json) with `GAMERHOARD_DIR` pointing to this repository. It declares the stdio MCP server (`mcp/server.mjs`), the web app (port 5207, health at `GET /api/health`, launched with `node server/index.mjs`) and the copilot. To configure a manual MCP client, use `node` with the absolute path to `mcp/server.mjs` as its argument. From the repository, `npm start` starts the same stdio server. The manifest's `APP_URL` sets the web URL Faustus uses.

### Family

The shared web app opens family addresses for saved games (`hoard://gamerhoard/game/<id>`), catalogue games (`catalog-game`), studios (`studio`) and browser lists (`list`). A family arrival focuses and highlights the item. Missing library entries and browser lists show a way back. Browser lists are available in the browser that created them. The REST API and MCP game reads include the saved game's `familyUri`.

**Related across the family** sits at the end of the saved game's information. The server asks central memory across all spheres using the game's address and title. Notes, sessions, playtime, ratings, state and achievements stay in the app. A shortcut at the title reaches the panel, which distinguishes an empty answer from a slow or unavailable memory. Family addresses in read-only game descriptions use the same opener as related results. The manifest's `x-knowledge` block declares an empty set of writes and events.

### Faustus copilot

The server adds the Faustus button to the web app's HTML by default. The button opens a side panel. With each message, `window.hoardCopilot.context` includes the selected data source in `view.backend` and the context of the current view.

| View | What Faustus receives |
|------|----------------------|
| Game page (`/show/<id>`) | the open game in `active_objects` with its ID, title, state and available platform, rating, hours, favourite, DLC, studio and genre details. Unsaved notes and session minutes or notes go in `view.editor`. |
| Today (`/`) and Library (`/library`) | up to eight games from the displayed results, or from the ones in progress and the last added in Today. The filters, the order and the chosen game go in `view`. The search text goes in `view.editor`. |
| Stats and profile | a summary in `view.summary` (games by status, hours, favourites, most played). The profile view also includes the profile from the selected source in `view.profile` when available. |
| Custom list (`/list/<id>`) | a saved list from the selected source with its ID, name, item count and visibility in `active_objects` |
| Explore | the search text in `view.editor` |
| Steam import | the profile you typed (never the API key) |
| Other views, or a game or list missing from the selected source | `active_objects: []` |

After each Faustus turn the open lists refresh once while keeping what you are typing. Set `HOARD_COPILOT=0` before starting the server to disable the button and copilot routes. See the [REST and copilot routes](docs/API.md).

Each context request captures the screen and pending fields before its native reads finish, so navigating during a request does not mix two views. A filtered library with no matches sends no game objects. Personal notes being edited remain dirty when a turn refresh changes the saved note; the next Save writes the retained local draft.

## MCP tools

- `gamer_list` searches and filters games by status, favourite and platform, with paging (`offset`). `gamer_get` inspects a single game by library ID, RAWG ID or `steam:<appid>`.
- `gamer_add`, `gamer_update`: add games and update status, rating from 1 to 10, notes, favourites, owned platforms, tags, hours, progress, cover, studio and DLC total.
- `gamer_remove`: delete a game from the library. Requires `confirm: true`.
- `gamer_dlc`: record expansions by title and mark them complete. The [REST DLC endpoint](docs/API.md#library) also exposes the optional catalogue position (`number`) used by the web checklist.
- `gamer_log_session`, `gamer_sessions`: record local play sessions and query their history for one game or the whole library. To correct a session, reuse its required `sessionId` for the same game and send the new total minutes and `playedAt` in ISO 8601 with a timezone. Filters accept UTC dates or ISO timestamps with inclusive endpoints. `limit` affects returned rows while `total` and `minutes` cover every matching session.
- `gamer_stats` summarises the library. `gamer_backlog` gives deterministic suggestions from backlog and paused games by default. Set `includePaused: false` to exclude paused games.
- `gamer_activity`: a local activity recap for an inclusive date range, ranked by minutes per game and grouped by UTC day. Only dated sessions count. See [Activity recaps](docs/ACTIVITY.md).
- `gamer_search_catalog`, `gamer_add_from_catalog`: optional RAWG metadata (needs `RAWG_API_KEY` in the MCP process).
- `gamer_import_steam`: pass a SteamID64 and Steam Web API key **in the call** to import a public library and playtime. `syncExistingPlaytime: true` refreshes playtime of existing Steam-linked games without counting logged sessions twice. The key is not stored in JSON or logs.
- `gamer_sync_steam_achievements`, `gamer_achievements`: refresh the saved snapshot for a game linked to Steam using a SteamID64 and a key passed in the call, or browse the saved achievements with text search, an unlock filter and paging.
- `gamer_import_json`, `gamer_export_json`: add games from a GamerHoard or legacy `watchhoard-export` file (up to 25 MiB), or export the whole shared library. Import adds missing sessions to existing games when the file is a GamerHoard export; a rejected import leaves the library unchanged. Export creates a new file without overwriting an existing one.

Statuses are `backlog`, `playing`, `paused`, `completed` and `dropped`. The web app shows them as Backlog, Playing, Paused, Completed and Dropped.

- `gamer_where_left` says where a game was left and how long ago. `gamer_play_now` and `gamer_save_recap` are how the app that sees the screen follows a session and leaves its summary.
- `gamer_add_note` appends to the notes, `gamer_set_cover` uses a picture of this computer as the cover (kept in `covers/` next to the library), `gamer_add_wish` puts a game on the wishlist by its name, `gamer_import_table` reads a CSV or TSV (Game, Status, Hours, Rating, Platform… in Spanish or English) and can gather those games in a collection, and `gamer_remove_session` takes a session and its minutes out of the diary.
- `proposal_open`, `proposal_add`, `proposal_ready`, `proposal_list`, `proposal_get`, `proposal_decide` and `proposal_undo`: an agent's changes to a game or a collection (status, rating, notes, goals, sessions, wish, members) wait apart until each one is kept, discarded or taken back; the person decides them in the Hub, under “Proposed changes”. Any write tool can also be called as a proposal with `X-Hoard-Mode: propose`.

## What other apps can use

`x-family.materials` declares games, collections, play sessions with a note or a replay, reservations, orders and months of play. `GET /api/family/things`, `/api/family/things/preview` and `/api/family/material` list them, show them (cover, facts, notes, sessions, goals) and hand them over as JSON, Markdown, table or calendar. The library takes product and web addresses (wishlist), sheets of games, pictures (cover), text (notes) and anything with a family address (linked on the game's page).

## Configuration

| Variable | Default | Meaning |
|----------|---------|---------|
| `GAMERHOARD_PORT` | `5207` | port of the web app |
| `GAMERHOARD_DATA_FILE` | `~/.gamerhoard/library.json` | library file (shared by server and MCP; set it in both) |
| `GAMERHOARD_URL` | `http://127.0.0.1:5207` | web app the MCP server goes through while it is open with the same library: proposals and history are kept per conversation there. With the app closed the library is used directly, except for proposals |
| `GAMERHOARD_DATA_DIR` | folder of the library | server state folder for the copilot. If `GAMERHOARD_DATA_FILE` is unset, the web server uses `library.json` in this folder. Set `GAMERHOARD_DATA_FILE` explicitly in both processes to share a library here. |
| `GAMERHOARD_DIST` | `apps/mobile/dist` | built web client |
| `GAMERHOARD_ALLOWED_HOSTS` | local names only | comma-separated extra HTTP host names. The server binds to `127.0.0.1`. |
| `RAWG_API_KEY` | none | catalogue key for the server and MCP. The local web server also accepts `EXPO_PUBLIC_RAWG_KEY` as a fallback in its process environment. |
| `GAMERHOARD_FAUSTUS_URL`, `HOARD_FAUSTUS_URL` | `http://127.0.0.1:7000`, then `http://127.0.0.1:7001` | copilot endpoint override, with the GamerHoard-specific variable taking precedence. The copilot can also discover the address through the Hub. |
| `HOARD_FAUSTUS_TOKEN` | none | optional authentication for the copilot relay to Faustus |
| `HOARD_COPILOT` | on | `0` disables the button and copilot routes |

For a backup of the shared library, copy the library file or use Settings > Export data or `gamer_export_json`. Browser collections are stored separately.

## Native app

`apps/mobile` is an Expo project. In its default local mode, the native app keeps its library in SQLite on the device. It calls RAWG directly when `EXPO_PUBLIC_RAWG_KEY` is configured. Use `apps/mobile/.env.example` as a template. The same public build key enables RAWG catalogue requests if you use the browser or cloud data source on the web.

## Verify

```sh
npm test             # MCP library, REST server, copilot context, plugin manifest
npm run typecheck    # the Expo client
```

## Limits

- The MCP tools and shared REST API operate on the shared local game library. Browser collections and cloud accounts use their own data sources.
- The achievement panel uses the shared local library. Updating a snapshot is the explicit Steam MCP/API operation.
- In shared mode, Clear data resets browser storage for historical collections, including the browser library, and keeps the shared games. In browser and cloud modes, Clear data removes library data from the active source. Settings has a separate export for browser collections. That export may also contain shared game and history rows.
- Online catalogue requests in shared mode use the server's RAWG key. Saved cover URLs, including those from Steam imports, can still be displayed without it.
- The iOS/Android runtime and real cloud connectivity need their configured environment; typechecking and the contract fixtures are separate from that.

## Data sources

Settings lets the web user choose the shared Faustus library, the browser library or the cloud account. `EXPO_PUBLIC_BACKEND=localapi` is the web default; `memory` and `local` use browser storage on web, `local` uses SQLite on native, and `supabase` selects the cloud source on either platform. Cloud mode reads `EXPO_PUBLIC_SUPABASE_URL` and `EXPO_PUBLIC_SUPABASE_ANON_KEY` from configuration and uses the original login flow, including the Steam account import alongside the manual profile import. Shared and browser modes need no login and never refresh a cloud session; the cloud landing page offers a way back to the shared library.

Shared games and sessions go through the REST/MCP library. Custom lists and other historical collections in the shared and browser modes use browser storage and survive reloads. Add a game to a list from its detail page. Cloud mode uses its own account, library and community features. The browser collections stay on that browser.

`packages/` and `supabase/` hold the shared source and the cloud schema; nothing here runs migrations, deployments or provider accounts.

## Project layout

| Path | Contents |
|---|---|
| `server/` | web server (Express) and copilot relay |
| `mcp/` | MCP server and library code |
| `apps/mobile/` | Expo client: web build and native app |
| `packages/`, `supabase/` | shared source and cloud schema |
| `docs/` | `API.md`, `ACTIVITY.md` |
| `faustus-plugin.json` | plugin manifest |

## Skills

The `skills` block of `faustus-plugin.json` selects `game-library-tracking` from the family's skill library. When skills are available to MCP, `skills_list` lists them and `skill_read` opens one. Set `GAMERHOARD_SKILLS_DIR` to override the directory or `HOARD_SKILLS=0` to disable the tools. Without an override, MCP looks for `skills/` beside `GAMERHOARD_DATA_FILE` if set, or `data/skills/` in the repository.

## Licence

See `LICENSE`.

The read-only `gamerhoard_link_health` tool takes no arguments. It returns the app ID and version through the authenticated HTTP tool call without reading the game library or contacting services.

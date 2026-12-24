// Local web data source: the browser talks to server/index.mjs, which reads and writes the
// same library file as the Faustus MCP tools (~/.gamerhoard/library.json). There is no
// shared game library. Historical collections reuse the original browser storage adapter.
import type {
  DataSource, FamilyRef, PlayPlan, SessionReplays, Profile, ShowRow, RecentRow, ListRow, ListItemRow, MovieRow, ReviewRow, BadgeRow, AddShow, AddMovie, SteamGame, GameSession, SteamAchievements,
} from './types';
import { STEAM_OFFSET, apiGameToRow, genreIdsToNames, type ApiGame } from './localapiMap';
import { MemorySource } from './memory';

const BASE = (typeof process !== 'undefined' && (process.env as any)?.EXPO_PUBLIC_GAMERHOARD_URL) || '';

export class LocalApiError extends Error {
  constructor(public status: number, message: string) { super(message); }
}

async function request<T>(method: string, path: string, body?: unknown): Promise<T> {
  let res: Response;
  try {
    res = await fetch(BASE + path, {
      method,
      headers: body === undefined ? undefined : { 'Content-Type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  } catch {
    throw new LocalApiError(0, 'The local GamerHoard server is not reachable.');
  }
  const text = await res.text();
  let json: any = null;
  try { json = text ? JSON.parse(text) : null; } catch { /* not json */ }
  if (!res.ok) throw new LocalApiError(res.status, json?.error || `Request failed (${res.status})`);
  return json as T;
}

export const addGameByTitle = (title: string) => request<{ game: ApiGame }>('POST', '/api/games', { title });

const planPath = (gameId: number) => '/api/games/' + gameId + '/play-plan';
export type Reservation = PlayPlan & { key: string; revision: string; state: 'planned' | 'done' | 'cancelled'; sessionId?: string };
export type ReservationView = {
  plan: PlayPlan | null;
  reservation: Reservation | null;
  history: Reservation[];
  scheduled: Reservation[];
  currentKey: string | null;
  familyUri: string | null;
  publicationUri: string | null;
  played: (SessionReplays & { gameId: string; sessionId: string; playedAt: string; minutes: number; uri: string; planned?: PlayPlan & { key: string } }) | null;
};
export const loadReservation = (gameId: number, key?: string) =>
  request<ReservationView>('GET', '/api/games/' + gameId + '/reservation' + (key ? '?' + new URLSearchParams({ key }) : ''));
export const changePlayPlan = (gameId: number, plan: PlayPlan | null, options?: { key?: string; create?: boolean }) =>
  request<{ plan: PlayPlan | null; agendaQueued?: boolean }>('PUT', planPath(gameId), { plan, ...options });
export const addPlayPlans = (gameId: number, plans: PlayPlan[]) =>
  request<{ created: number }>('POST', planPath(gameId) + '/series', { plans });
export const linkSessionToReservation = (gameId: number, session: { sessionId: string; planKey: string }) =>
  request<{ agendaQueued?: boolean }>('POST', '/api/games/' + gameId + '/sessions', session);

export const unlinkReservedSession = (gameId: number, key: string, sessionId: string) =>
  request<{ changed: boolean; agendaQueued?: boolean }>('DELETE',
    '/api/games/' + gameId + '/reservation/' + encodeURIComponent(key) + '/session/' + encodeURIComponent(sessionId),
  );

export const publishReservation = (gameId: number, key: string, language: string, requestId: string) =>
  request<{ ok: true; uri: string } | { ok: false; queued?: boolean }>(
    'POST', '/api/games/' + gameId + '/reservation/' + encodeURIComponent(key) + '/memory', { language, requestId },
  );

export type WhereLeftInfo = {
  gameId: string; tvdbId: number; uri: string; title: string; days: number | null; known: boolean; goals: string[];
  live: { sessionId: string; startedAt: string; seenAt: string } | null;
  session: { sessionId: string; uri: string; playedAt: string; minutes: number; notes: string | null } | null;
  recap: { text: { es: string; en: string }; zone: string; quest: string; steps: string[]; things: string[]; savedAt: string | null; picture: string | null; clip: string | null } | null;
};
export type GameHint = { level: number; text: string; more: boolean; guide: { title: string; uri: string } | null };
export const loadWhereLeft = (gameId: number) => request<WhereLeftInfo>('GET', '/api/games/' + gameId + '/where-left');
export const loadWhereLeftGames = () => request<{ games: WhereLeftInfo[] }>('GET', '/api/where-left');
export const askForHint = (gameId: number, body: { question: string; level: number; language: string }) =>
  request<GameHint>('POST', '/api/games/' + gameId + '/hint', body);

type CollectionRow = { id: number; title: string; gameIds: string[] };
export const isSharedCollection = (id: number) => id >= 1_000_000_000;
export const loadCollections = () => request<{ collections: CollectionRow[] }>('GET', '/api/collections');
export const createCollection = (title: string, games: number[] = []) =>
  request<CollectionRow>('POST', '/api/collections', { title, games });
const patchCollection = (id: number, patch: { title?: string; add?: number[]; remove?: number[] }) =>
  request<CollectionRow>('PATCH', '/api/collections/' + id, patch);
const collectionPath = (id: number) => '/api/collections/' + id;
export const publishCollection = (id: number, requestId: string) =>
  request<{ ok: true; uri: string } | { ok: false; queued?: boolean }>(
    'POST', collectionPath(id) + '/memory', { requestId },
  );
const collectionListRow = (row: CollectionRow): ListRow => ({ id: row.id, name: row.title, is_public: 0, item_count: row.gameIds.length });
export async function loadSharedList(id: number): Promise<{ list: ListRow | null; items: ListItemRow[] }> {
  try {
    const row = await request<CollectionRow & { games: ApiGame[] }>('GET', collectionPath(id));
    return {
      list: collectionListRow(row),
      items: row.games.map((game) => ({
        kind: 'series', tvdb_id: game.tvdbId, uuid: null, title: game.title, poster: game.coverUrl,
        year: null, watched_at: null, last_watched_at: game.lastPlayedAt ?? null,
      })),
    };
  } catch (error) {
    if (error instanceof LocalApiError && error.status === 404) return { list: null, items: [] };
    throw error;
  }
}

export type GameHandoff = 'agenda' | 'prepare' | 'purchase';
export type PlayProject = { name: string; ref: FamilyRef; scope: { sphere: string; project?: string } };
export type GameDelivery = {
  key: string; action: GameHandoff; requestId: string; updatedAt: string; status: 'pending' | 'done' | 'failed';
  reservationKey?: string; start?: string; orderRef?: string; format?: string; retryable?: boolean;
  code?: string; jobId?: string; result?: FamilyRef; quantity?: number;
};
export type PurchaseQuantity = { lineId: string; quantity: number; received: number; pending: number };
export type TrackedPurchase = {
  key: string; gameId: string; tvdbId: number; title: string; orderRef?: string; quantity?: number; requestId?: string;
  result: FamilyRef;
};
export type OrderReceiptLine = PurchaseQuantity & { gameId: string; title: string };
export type OrderReceipt = { checkedAt: string; lines: OrderReceiptLine[] };
export type TrackedPurchaseOrder = {
  key: string; id: string; familyUri: string; result: FamilyRef; currency?: string; orderRef?: string;
  lines: TrackedPurchase[]; receipt?: OrderReceipt; status: 'pending' | 'received' | 'unchecked';
};
export const loadTrackedPurchases = () => request<{ orders: TrackedPurchaseOrder[] }>('GET', '/api/purchases/tracked');
export const loadPurchaseAttention = () =>
  request<{ pending: number; received: number; unchecked: number }>('GET', '/api/purchases/attention');
export const publishOrder = (id: string, language: string, requestId: string) =>
  request<{ ok: true; uri: string } | { ok: false; queued?: boolean }>(
    'POST', '/api/purchases/tracked/' + encodeURIComponent(id) + '/memory', { language, requestId },
  );
export const loadPurchaseProgress = (gameId: number, shipment: string) =>
  request<{ ok: true; lines: PurchaseQuantity[] } | { ok: false }>(
    'GET', '/api/games/' + gameId + '/purchase-progress?' + new URLSearchParams({ shipment }),
  );
export const loadOrderReceipt = (order: string) =>
  request<({ ok: true } & OrderReceipt) | { ok: false }>(
    'GET', '/api/purchases/receipt?' + new URLSearchParams({ order }),
  );
export const refreshOrderReceipts = (orderKeys: string[]) =>
  request<{ receipts: { key: string; ok: boolean }[] }>('POST', '/api/purchases/receipts', { orderKeys });
export const loadPendingFamilySends = () =>
  request<{ deliveries: (GameDelivery & { gameId: string; title: string; tvdbId: number })[] }>('GET', '/api/family-actions/pending');
export type GameOutput = {
  key: string; action: GameHandoff; result: FamilyRef; orderRef?: string; start?: string;
  purchaseContext?: { currency: string; quantity?: number; project: FamilyRef; scope: PlayProject['scope'] };
};
export const loadPlayProjects = () => request<{ ok: true; projects: PlayProject[] } | { ok: false }>('GET', '/api/play-projects');
export const loadGameOutputs = (gameId: number) =>
  request<{ outputs: GameOutput[]; deliveries: GameDelivery[]; currency: string; lastPreparation: { format: string } | null }>(
    'GET', '/api/games/' + gameId + '/family-actions',
  );
export const resumeGameAction = (gameId: number, requestId: string) =>
  request<{ status: GameDelivery['status']; code?: string }>(
    'POST', '/api/games/' + gameId + '/family-actions/' + encodeURIComponent(requestId) + '/resume', {},
  );
export const sendScheduledAgenda = (gameId: number, project: PlayProject) =>
  request<{ deliveries: { reservationKey: string; status: 'done' | 'pending' | 'failed'; result?: FamilyRef }[] }>(
    'POST', '/api/games/' + gameId + '/family-actions/scheduled-agenda', { project: project.ref, scope: project.scope },
  );
export const loadPurchaseGames = (query: string) =>
  request<{ games: Pick<ApiGame, 'id' | 'tvdbId' | 'title'>[] }>('GET', '/api/games?' + new URLSearchParams({ query, limit: '100' }));
export const sendGameAction = (gameId: number, action: GameHandoff, project: PlayProject | undefined, fields: {
  format: string; orderRef: string; currency: string; quantity?: number; reservationKey?: string;
  reusePreparation?: boolean;
  additionalLines?: { gameId: string; quantity: number }[];
}) =>
  request<{ status: 'done' | 'pending' | 'failed'; code?: string; request_id?: string }>('POST', '/api/games/' + gameId + '/family-actions',
    { action, project: project?.ref, scope: project?.scope, ...fields });

export type GameWish = { targetPrice: number | null; currency: string; url: string; watchId?: string };
export type WishItem = { gameId: string; tvdbId: number; title: string; coverUrl: string | null; wish: GameWish };
export const loadWishlist = () => request<{ items: WishItem[] }>('GET', '/api/wishlist');
export const loadGameWish = (gameId: number) => request<{ wish: GameWish | null }>('GET', '/api/games/' + gameId + '/wish');
export const changeGameWish = (gameId: number, wish: Omit<GameWish, 'watchId'> | null) =>
  request<{ wish: GameWish | null }>('PUT', '/api/games/' + gameId + '/wish', { wish });

export type WishNewsItem = { id: string; title: string; url: string; familyUri: string | null };
export const watchGameWish = (gameId: number) =>
  request<{ ok: true; wish: GameWish; initialCheckFailed: boolean } | { ok: false; stage: string }>(
    'POST', '/api/games/' + gameId + '/wish/watch', {},
  );
export const loadWishNews = (gameId: number) =>
  request<{ ok: true; items: WishNewsItem[] } | { ok: false }>('GET', '/api/games/' + gameId + '/wish/news');

export type JournalSession = GameSession & {
  gameId: string; title: string; tvdbId: number | null; familyUri?: string; prepared?: FamilyRef;
};
export type JournalFilters = { q?: string; game?: string; from?: string; to?: string; withReplay?: boolean; offset: number; limit: number };
export const loadJournal = ({ q, from, to, game, withReplay, offset, limit }: JournalFilters) => {
  const params = new URLSearchParams({ offset: String(offset), limit: String(limit) });
  if (q) params.set('q', q);
  if (from) params.set('from', from);
  if (to) params.set('to', to);
  if (game) params.set('game', game);
  if (withReplay) params.set('withReplay', '1');
  return request<{ sessions: JournalSession[]; total: number; minutes: number; nextOffset: number | null }>('GET', '/api/sessions?' + params);
};

/** Every session of a stretch of time, newest first. */
export async function loadSessionsBetween(from: string, to: string): Promise<JournalSession[]> {
  const out: JournalSession[] = [];
  for (let offset: number | null = 0; offset !== null && out.length < 5000;) {
    const page: { sessions: JournalSession[]; nextOffset: number | null } = await loadJournal({ from, to, offset, limit: 100 });
    out.push(...page.sessions);
    offset = page.nextOffset;
  }
  return out;
}
export const loadJournalEntry = (game: string, session: string) =>
  request<JournalSession>('GET', '/api/sessions/entry?' + new URLSearchParams({ game, session }));
export const publishJournalEntry = (id: string, sessionId: string, language: string, requestId: string) =>
  request<{ ok: true; uri: string } | { ok: false; queued?: boolean }>(
    'POST', '/api/sessions/memory', { id, sessionId, language, requestId },
  );

export type ActivityPeriod = { from: string; to: string };
export type PlayActivityReport = {
  totals: { minutes: number; sessions: number; games: number; days: number };
  games: { gameId: string; title: string; minutes: number; sessions: number }[];
  days: { date: string; minutes: number; sessions: number }[];
};
export const loadPlayActivity = ({ from, to }: ActivityPeriod) =>
  request<PlayActivityReport>('GET', '/api/activity?' + new URLSearchParams({ from, to, limit: '5' }));

export const publishPlayActivity = (period: ActivityPeriod, language: string, requestId: string) =>
  request<{ ok: true; uri: string; title: string } | { ok: false; queued?: boolean }>(
    'POST', '/api/activity/memory', { ...period, language, requestId },
  );

export type GameGoal = { id: string; title: string; completed: boolean };
const goalPath = (gameId: number) => '/api/games/' + gameId + '/goals';
export const loadGameGoals = (gameId: number) => request<{ goals: GameGoal[] }>('GET', goalPath(gameId));
export const saveGameGoal = (gameId: number, id: string, patch: { title?: string; completed?: boolean }) =>
  request<{ goals: GameGoal[] }>('PUT', goalPath(gameId) + '/' + encodeURIComponent(id), patch);
export const removeGameGoal = (gameId: number, id: string) =>
  request<{ goals: GameGoal[] }>('DELETE', goalPath(gameId) + '/' + encodeURIComponent(id));

export type QueueAction = 'add' | 'remove' | 'up' | 'down' | 'start';
export const loadPlayQueue = () => request<{ queue: ApiGame[] }>('GET', '/api/play-queue');
export const changePlayQueue = (id: number, action: QueueAction) =>
  request<{ queue: ApiGame[]; game: ApiGame }>('POST', '/api/play-queue/' + id, { action });

export type GameGuide = { uri: string; title: string };
export type SavedGuide = { id: string; title: string; site: string };
export const searchSavedGuides = (query: string) => request<{ ok: true; results: SavedGuide[] } | { ok: false }>(
  'GET', '/api/saved-guides?' + new URLSearchParams({ q: query }),
);
export const attachSavedGuide = (gameId: number, guide: SavedGuide) =>
  request<{ ok: true; guide: GameGuide } | { ok: false }>('PUT',
    '/api/games/' + gameId + '/guides/' + encodeURIComponent(guide.id), { title: guide.title });
export function gameGuides(gameId: number) {
  return request<{ ok: true; guides: GameGuide[] } | { ok: false }>('GET', '/api/games/' + gameId + '/guides');
}
export function saveGuide(gameId: number, url: string) {
  return request<{ ok: true; guide: GameGuide } | { ok: false; stage: 'save' | 'link' }>('POST', '/api/games/' + gameId + '/guides', { url });
}

export type FamilyResource = { uri: string; title: string; app: string; locator?: string | null; snippet?: string };
export const searchFamilyResources = (query: string) => request<{ ok: true; results: FamilyResource[] } | { ok: false }>(
  'GET', '/api/family-resources?' + new URLSearchParams({ q: query }),
);
const resourcePath = (gameId: number) => '/api/games/' + gameId + '/resources';
export const loadGameResources = (gameId: number) =>
  request<{ ok: true; references: FamilyResource[] } | { ok: false }>('GET', resourcePath(gameId));
export const attachGameResource = (gameId: number, resource: FamilyResource) =>
  request<{ ok: true; reference: FamilyResource } | { ok: false }>('PUT', resourcePath(gameId),
    { uri: resource.uri, title: resource.title, locator: resource.locator ?? undefined });
export const detachGameResource = (gameId: number, uri: string) =>
  request<{ ok: boolean }>('DELETE', resourcePath(gameId), { uri });

export type GameMemoryEntry = { uri: string; title: string };
export function gameMemory(gameId: number) {
  return request<{ ok: true; entry: GameMemoryEntry | null; cached: boolean } | { ok: false }>('GET', '/api/games/' + gameId + '/memory');
}
export function publishMemory(gameId: number) {
  return request<{ ok: true; entry: GameMemoryEntry } | { ok: false; queued: boolean }>('POST', '/api/games/' + gameId + '/memory', {});
}

export class LocalApiSource extends MemorySource implements DataSource {
  private rows = new Map<number, ShowRow>();
  private okPromise: Promise<void> | null = null;

  /** Pull-through cache of the last rows read, so unchanged metadata writes can be skipped. */
  private remember(rows: ShowRow[]) { for (const r of rows) this.rows.set(r.tvdb_id, r); return rows; }
  private patch(tvdbId: number, body: Record<string, unknown>) {
    return request('PATCH', `/api/games/${tvdbId}`, body).then((g: any) => { if (g?.tvdbId) this.rows.set(g.tvdbId, apiGameToRow(g as ApiGame)); });
  }

  ready() {
    if (!this.okPromise) this.okPromise = super.ready().then(() => request<unknown>('GET', '/api/health')).then(() => undefined, (e) => { this.okPromise = null; throw e; });
    return this.okPromise;
  }
  async importData(seed: unknown): Promise<void> {
    if (Array.isArray((seed as any)?.games)) await request('POST', '/api/import', seed);
    else await super.importData(seed);
  }
  private async all(): Promise<ShowRow[]> {
    const out: ShowRow[] = [];
    for (let offset = 0; ; offset += 500) {
      const page = await request<{ total: number; games: ApiGame[] }>('GET', `/api/games?limit=500&offset=${offset}`);
      out.push(...page.games.map(apiGameToRow));
      if (out.length >= page.total || page.games.length === 0) break;
    }
    return this.remember(out);
  }
  async getShows() { return (await this.all()).sort((a, b) => (b.last_watched_at ?? '').localeCompare(a.last_watched_at ?? '')); }
  async getContinueWatching(limit = 20) {
    return (await this.getShows()).filter((s) => s.state === 'watching').slice(0, limit);
  }
  async getFavorites(limit = 60) { return (await this.getShows()).filter((s) => s.is_favorite).slice(0, limit); }
  async getShowById(tvdbId: number) {
    try {
      const row = apiGameToRow(await request<ApiGame>('GET', `/api/games/${tvdbId}`));
      this.rows.set(row.tvdb_id, row);
      return row;
    } catch (e) {
      if (e instanceof LocalApiError && e.status === 404) return null;
      throw e;
    }
  }
  async isShowInLibrary(tvdbId: number) { return (await this.getShowById(tvdbId)) != null; }

  async getRecent(limit = 30): Promise<RecentRow[]> {
    const res = await request<{ sessions: any[] }>('GET', `/api/sessions?limit=${Math.min(500, limit)}`);
    const shared: RecentRow[] = res.sessions.map((s, i) => ({
      id: i + 1, kind: 'game', title: s.title, season: null, episode: null, watched_at: s.playedAt,
      poster: s.coverUrl ?? null, show_tvdb: s.tvdbId ?? null, movie_uuid: null, minutes: s.minutes, notes: s.notes || null,
    }));
    return [...shared, ...await super.getRecent(limit)].sort((a, b) => (b.watched_at || '').localeCompare(a.watched_at || '')).slice(0, limit);
  }
  async getSessions(tvdbId: number): Promise<GameSession[]> {
    const res = await request<{ sessions: GameSession[] }>('GET', `/api/games/${tvdbId}/sessions?limit=50`);
    return res.sessions;
  }
  async getAchievements(tvdbId: number, filters: { unlocked?: boolean; query?: string; offset?: number; limit?: number } = {}): Promise<SteamAchievements> {
    const params = new URLSearchParams();
    for (const [key, value] of Object.entries(filters)) if (value !== undefined) params.set(key, String(value));
    return request('GET', `/api/games/${tvdbId}/achievements?${params}`);
  }
  async logSession(tvdbId: number, s: { minutes: number; playedAt?: string; notes?: string; sessionId?: string; planKey?: string }) {
    return request<{ agendaQueued?: boolean }>('POST', `/api/games/${tvdbId}/sessions`, s);
    await this.getShowById(tvdbId);
  }

  async setShowState(tvdbId: number, state: 'backlog' | 'watching' | 'stopped' | 'archived' | 'dropped') {
    const LIB = { backlog: 'backlog', watching: 'playing', stopped: 'paused', archived: 'completed', dropped: 'dropped' } as const;
    await this.patch(tvdbId, { state: LIB[state] });
  }
  async setShowFavorite(tvdbId: number, favorite: boolean) { await this.patch(tvdbId, { favorite }); }
  async setShowRating(tvdbId: number, rating: number | null) { await this.patch(tvdbId, { rating }); }
  async setShowNotes(tvdbId: number, notes: string | null) { await this.patch(tvdbId, { notes: notes ?? '' }); }
  async setShowPoster(tvdbId: number, poster: string | null) { if (poster) await this.patch(tvdbId, { coverUrl: poster }); }
  async setShowGenres(tvdbId: number, genres: string | null) {
    const names = genreIdsToNames(genres);
    const known = this.rows.get(tvdbId);
    if (known && (known.genres ?? '') === (genres ?? '')) return;
    if (names.length) await this.patch(tvdbId, { genres: names });
  }
  async setOwnedPlatforms(tvdbId: number, ownedJson: string | null) {
    let list: unknown = [];
    try { list = ownedJson ? JSON.parse(ownedJson) : []; } catch { /* keep empty */ }
    await this.patch(tvdbId, { ownedPlatforms: Array.isArray(list) ? list : [] });
  }
  async setPlatforms(tvdbId: number, platformsJson: string | null) {
    let list: unknown = [];
    try { list = platformsJson ? JSON.parse(platformsJson) : []; } catch { /* keep empty */ }
    const known = this.rows.get(tvdbId);
    if (known && (known.platforms ?? '') === (platformsJson ?? '')) return;
    await this.patch(tvdbId, { platforms: Array.isArray(list) ? list : [] });
  }
  async setShowMeta(tvdbId: number, m: { tmdb_status: string | null; total_episodes: number | null; network: string | null; last_aired_season: number | null; last_aired_episode: number | null }) {
    const known = this.rows.get(tvdbId);
    if (known && known.total_episodes === m.total_episodes && (known.network ?? null) === (m.network ?? null)) return;
    const body: Record<string, unknown> = { dlcTotal: m.total_episodes };
    if (m.network) body.studio = m.network;
    await this.patch(tvdbId, body);
  }
  async addShow(p: AddShow) {
    const steam = p.tvdb_id >= STEAM_OFFSET;
    const out = await request<{ game: ApiGame }>('POST', '/api/games', {
      title: p.title, state: ({ backlog: 'backlog', watching: 'playing', stopped: 'paused', archived: 'completed', dropped: 'dropped' } as Record<string, string>)[p.state ?? 'backlog'] ?? 'backlog',
      ...(steam ? { steamAppId: p.tvdb_id - STEAM_OFFSET } : p.tvdb_id > 0 && p.tvdb_id < 1_000_000_000 ? { rawgId: p.tvdb_id } : {}),
      coverUrl: p.poster ?? undefined, studio: p.network ?? undefined, dlcTotal: p.total_episodes ?? undefined,
    });
    this.rows.set(out.game.tvdbId, apiGameToRow(out.game));
  }
  async addSteamGame(p: SteamGame) {
    await request('POST', '/api/games', {
      title: p.title, steamAppId: p.steam_appid, playtimeMinutes: p.playtime_minutes, ownedPlatforms: ['PC'], coverUrl: p.poster ?? undefined,
      state: ({ backlog: 'backlog', watching: 'playing', stopped: 'paused' } as Record<string, string>)[p.state] ?? 'backlog',
    });
  }
  async removeShow(tvdbId: number) { await request('DELETE', `/api/games/${tvdbId}`); this.rows.delete(tvdbId); }

  async getWatchedEpisodes(tvdbShow: number) {
    const g = await request<ApiGame>('GET', `/api/games/${tvdbShow}`).catch(() => null);
    return (g?.dlcs ?? []).filter((d) => d.completed && d.number).map((d) => ({ season: 1, episode: d.number as number }));
  }
  async getDlcStates(tvdbShow: number) {
    const g = await request<ApiGame>('GET', `/api/games/${tvdbShow}`).catch(() => null);
    return (g?.dlcs ?? []).map((d) => ({ title: d.title, completed: d.completed, number: d.number }));
  }
  async setEpisodeWatched(tvdbShow: number, _season: number, episode: number, watched: boolean, title?: string) {
    let name = title;
    if (!name) name = (await this.getDlcStates(tvdbShow)).find((d) => d.number === episode)?.title;
    if (!name) throw new LocalApiError(400, 'DLC title is required');
    await request('PUT', `/api/games/${tvdbShow}/dlc`, { title: name, completed: watched, number: episode });
    await this.getShowById(tvdbShow);
  }
  async seedEpState() { /* DLC state lives in the library */ }
  async setProgress() { throw new LocalApiError(400, 'Shared game progress comes from DLC completion and play sessions. Use the browser library for historical episode counters.'); }
  async markWatched(tvdbId: number) { await this.setShowState(tvdbId, 'archived'); }
  async setShowNextAir() { throw new LocalApiError(400, 'Episode air dates belong to the browser or cloud library, not shared games.'); }
  async rewatchEpisode() { throw new LocalApiError(400, 'Log another play session for a shared game. Episode rewatches belong to the browser or cloud library.'); }
  async getEpisodeRewatches() { return []; }

  async getLists() {
    const [legacy, { collections }] = await Promise.all([super.getLists(), loadCollections()]);
    return [...collections.map(collectionListRow), ...legacy];
  }
  async getListById(id: number) {
    return isSharedCollection(id) ? (await loadSharedList(id)).list : super.getListById(id);
  }
  async getListItems(id: number): Promise<ListItemRow[]> {
    return isSharedCollection(id) ? (await loadSharedList(id)).items : super.getListItems(id);
  }
  async renameList(id: number, name: string) {
    if (isSharedCollection(id)) await patchCollection(id, { title: name });
    else await super.renameList(id, name);
  }
  async deleteList(id: number) {
    if (isSharedCollection(id)) await request('DELETE', collectionPath(id));
    else await super.deleteList(id);
  }
  async addToList(id: number, item: Parameters<MemorySource['addToList']>[1]) {
    if (!isSharedCollection(id)) return super.addToList(id, item);
    if (item.kind === 'series' && item.tvdb != null) await patchCollection(id, { add: [item.tvdb] });
  }
  async removeFromList(id: number, item: Parameters<MemorySource['removeFromList']>[1]) {
    if (!isSharedCollection(id)) return super.removeFromList(id, item);
    if (item.kind === 'series' && item.tvdb != null) await patchCollection(id, { remove: [item.tvdb] });
  }

  // Historical browser lists and their movie entries still use MemorySource.
}

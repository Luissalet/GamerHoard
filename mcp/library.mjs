import { mkdir, open, readdir, rename, rm, rmdir, writeFile } from 'node:fs/promises';
import { setTimeout as delay } from 'node:timers/promises';
import { dirname, join } from 'node:path';
import { homedir } from 'node:os';
import { createHash, randomInt, randomUUID } from 'node:crypto';
import { planGame, planUri, reservationUri, sessionTarget, sessionUri } from './session-ref.mjs';

export const DATA_PATH = process.env.GAMERHOARD_DATA_FILE || join(homedir(), '.gamerhoard', 'library.json');
export const MAX_IMPORT_BYTES = 25 * 1024 * 1024;
export const STATES = ['backlog', 'playing', 'paused', 'completed', 'dropped'];
const FORMAT = 'gamerhoard-library';
const now = () => new Date().toISOString();
const blank = () => ({ format: FORMAT, version: 1, games: [] });
const str = (v) => typeof v === 'string' ? v.trim() : '';
const unique = (v) => [...new Set((Array.isArray(v) ? v : []).map(str).filter(Boolean))];
const finite = (v, name, min = 0, max = Number.MAX_SAFE_INTEGER) => {
  if (v === undefined || v === null || v === '') return undefined;
  const n = Number(v);
  if (!Number.isFinite(n) || n < min || n > max) throw new Error(`${name} debe estar entre ${min} y ${max}`);
  return n;
};
function sessionDate(value, name) {
  const match = typeof value === 'string' && /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::(\d{2})(?:\.\d{1,3})?)?(Z|([+-])(\d{2}):(\d{2}))$/.exec(value);
  const calendarValid = match && Number(match[2]) >= 1 && Number(match[2]) <= 12 && Number(match[3]) >= 1 && Number(match[3]) <= new Date(Date.UTC(Number(match[1]), Number(match[2]), 0)).getUTCDate();
  const clockValid = match && Number(match[4]) <= 23 && Number(match[5]) <= 59 && Number(match[6] || 0) <= 59 && (!match[8] || (Number(match[9]) <= 23 && Number(match[10]) <= 59));
  if (!match || !calendarValid || !clockValid || !Number.isFinite(Date.parse(value))) {
    throw new Error(`${name} debe ser una fecha ISO 8601 con zona horaria`);
  }
  return new Date(value).toISOString();
}
function filterDate(value, name, endOfDay = false) {
  if (typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value)) {
    const date = new Date(`${value}T00:00:00.000Z`);
    if (!Number.isFinite(date.getTime()) || date.toISOString().slice(0, 10) !== value) throw new Error(`${name} debe ser una fecha válida`);
    if (endOfDay) date.setUTCHours(23, 59, 59, 999);
    return date.toISOString();
  }
  return sessionDate(value, name);
}
function currentReservation(game) {
  if (game.reservation) return { ...game.playPlan, ...game.reservation };
  if (!game.playPlan) return null;
  return { ...game.playPlan, key: 'legacy', state: 'planned', revision: game.playPlan.start + '/' + game.playPlan.minutes };
}

function reservationHistory(game, current) {
  const history = new Map((game.reservationHistory ?? []).map((row) => [row.key, row]));
  for (const { planned, sessionId } of game.sessions ?? []) {
    if (planned?.key && !history.has(planned.key)) {
      history.set(planned.key, { ...planned, sessionId, state: 'done', revision: familyFingerprint([planned, sessionId]) });
    }
  }
  history.delete(current?.key);
  return [...history.values()].sort((a, b) => b.start.localeCompare(a.start));
}

export function reservationOf(game, key) {
  const current = currentReservation(game);
  if (!key || current?.key === key) return current;
  return reservationHistory(game, current).find((row) => row.key === key) ?? null;
}

export function reservationDestination(game, reservationKey, action) {
  if (!reservationKey) return undefined;
  return game.familyOutputs?.find((row) => row.action === action && row.key === action + ':' + reservationKey)?.result;
}

export function reservationView(game, key) {
  const current = currentReservation(game);
  const history = reservationHistory(game, current);
  const reservation = !key || current?.key === key ? current : history.find((row) => row.key === key) ?? null;
  const sessions = game.sessions ?? [];
  const played = sessions.find((row) => row.sessionId === reservation?.sessionId)
    ?? (key ? null : sessions.reduce((latest, row) => row.planned && (!latest || row.playedAt > latest.playedAt) ? row : latest, null));
  return {
    plan: reservation?.state === 'planned' ? { start: reservation.start, minutes: reservation.minutes } : null,
    scheduled: [current, ...history].filter((row) => row?.state === 'planned').sort((a, b) => a.start.localeCompare(b.start)),
    reservation, history, currentKey: current?.key ?? null,
    familyUri: reservation ? planUri(game.id) + '#' + encodeURIComponent(reservation.key) : null,
    publicationUri: reservation ? reservationUri(game.id, reservation.key) : null,
    played: played ? { gameId: game.id, sessionId: played.sessionId, playedAt: played.playedAt,
      minutes: played.minutes, planned: played.planned, uri: sessionUri(game.id, played.sessionId),
      replay: played.replay, replays: played.replays } : null,
  };
}

export function familyFingerprint(value) {
  const canonical = (item) => {
    if (Array.isArray(item)) return item.map(canonical);
    if (!item || typeof item !== 'object') return item;
    return Object.fromEntries(Object.keys(item).sort().map((key) => [key, canonical(item[key])]));
  };
  return createHash('sha256').update(JSON.stringify(canonical(value))).digest('hex');
}
const deliveryFailed = (request_id, code, retryable = false) => ({ status: 'failed', request_id, code, retryable });
const refValid = (ref) => Boolean(str(ref?.uri) && str(ref?.revision));

function sessionTotal(game) { return (Array.isArray(game.sessions) ? game.sessions : []).reduce((sum, s) => sum + s.minutes, 0); }


function findGame(games, id) {
  const game = games.find(g => g.id === id || (g.rawgId && String(g.rawgId) === String(id)) || (g.steamAppId && 'steam:' + g.steamAppId === id));
  if (!game) throw new Error('Juego no encontrado: ' + id);
  return game;
}

async function releaseLock(dir, owner) {
  if (owner) {
    await rm(join(dir, owner + '.tmp'), { force: true });
    await rm(join(dir, owner), { force: true });
  }
  try { await rmdir(dir); }
  catch (error) {
    if (!['ENOENT', 'ENOTEMPTY', 'EEXIST'].includes(error.code)) throw error;
  }
}

async function clearStaleLock(dir) {
  let entries;
  try { entries = await readdir(dir); }
  catch (error) { if (error.code === 'ENOENT') return; throw error; }
  const owner = entries.find(name => /^[1-9]\d*-[0-9a-f-]{36}$/.test(name));
  if (!owner) {
    // A previous release may have removed the marker just before rmdir.
    if (!entries.length) await releaseLock(dir);
    return;
  }
  try { process.kill(Number(owner.split('-')[0]), 0); }
  catch (error) { if (error.code === 'ESRCH') await releaseLock(dir, owner); }
}

async function acquireLock(file) {
  const dir = file + '.lock';
  const owner = process.pid + '-' + randomUUID();
  const candidate = dir + '.' + owner;
  await mkdir(dirname(file), { recursive: true });
  await mkdir(candidate);
  try {
    // Publish a populated directory in one step. A stale cleaner can remove
    // only its observed owner and can never remove a populated newer lock.
    await writeFile(join(candidate, owner), '');
    const deadline = performance.now() + 15000;
    for (;;) {
      try { await rename(candidate, dir); return { dir, owner }; }
      catch (error) {
        if (!['EEXIST', 'ENOTEMPTY', 'EACCES', 'EPERM'].includes(error.code)) throw error;
      }
      await clearStaleLock(dir);
      if (performance.now() >= deadline) {
        throw Object.assign(new Error('La biblioteca está ocupada'), { status: 503, expose: true });
      }
      await delay(25);
    }
  } catch (error) {
    await releaseLock(candidate, owner);
    throw error;
  }
}

async function retrySharingError(operation) {
  const deadline = performance.now() + 2000;
  for (;;) {
    try { return await operation(); }
    catch (error) {
      if (!['EACCES', 'EBUSY', 'EPERM'].includes(error.code) || performance.now() >= deadline) throw error;
      await delay(25);
    }
  }
}

async function finishLock(dir, owner) {
  let cleanupDir = dir;
  try {
    // Release the active name before deleting its marker. A failed cleanup
    // of the retired directory then cannot block the next writer.
    const retired = dir + '.' + owner;
    await retrySharingError(() => rename(dir, retired));
    cleanupDir = retired;
  } catch {
    // If the directory cannot be moved, retry removal in place.
  }
  try {
    await retrySharingError(() => releaseLock(cleanupDir, owner));
  } catch (error) {
    // Cleanup must not change the result of a write that already committed.
    console.warn('Could not clean up the library lock:', error.code);
  }
}

function queuedGames(db) {
  const games = new Map(db.games.map((game) => [game.id, game]));
  return unique(db.playQueue).map((id) => games.get(id)).filter(Boolean);
}

export class Library {
  #snapshot = null;
  constructor(path = DATA_PATH) { this.path = path; }

  async #read(cache = false) {
    let file;
    try {
      file = await open(this.path, 'r');
      // Key the cache to the opened file, even if a writer replaces its path
      // between the stat and the read.
      let stamp;
      if (cache) {
        const { dev, ino, mtimeNs, size } = await file.stat({ bigint: true });
        stamp = [dev, ino, mtimeNs, size].join(':');
        if (this.#snapshot?.stamp === stamp) return this.#snapshot.db;
      }
      const db = JSON.parse(await file.readFile('utf8'));
      if (db.format !== FORMAT || db.version !== 1 || !Array.isArray(db.games)) throw new Error('formato no reconocido');
      if (cache) this.#snapshot = { stamp, db };
      return db;
    } catch (error) {
      if (error.code === 'ENOENT' && !file) return blank();
      throw new Error('No se puede abrir ' + this.path + ': ' + error.message, { cause: error });
    } finally { await file?.close(); }
  }

  async #write(edit) {
    const { dir, owner } = await acquireLock(this.path);
    try {
      const draft = { db: await this.#read(), changed: false };
      const result = edit(draft);
      if (draft.changed) {
        const temp = join(dir, owner + '.tmp');
        await writeFile(temp, JSON.stringify(draft.db, null, 2) + '\n', { mode: 0o600 });
        // Windows can deny the replacement while a reader has the old snapshot open.
        await retrySharingError(() => rename(temp, this.path));
      }
      return result;
    } finally { await finishLock(dir, owner); }
  }

  async load() { return this.#read(true); }
  async games() { return (await this.load()).games; }
  async find(id) { return findGame(await this.games(), id); }
  async collections() {
    return (await this.load()).collections ?? [];
  }

  async collection(id) {
    const db = await this.load();
    const collection = (db.collections ?? []).find((row) => row.id === Number(id));
    if (!collection) throw new Error('Colección no encontrada');
    const games = new Map(db.games.map((game) => [game.id, game]));
    return { ...collection, games: collection.gameIds.map((id) => games.get(id)).filter(Boolean) };
  }

  async saveCollection(input) {
    return this.#write((draft) => this.#saveCollection(draft, input));
  }

  #saveCollection(draft, { id, title, gameIds, removeGameIds, remove }, importing = false) {
    const collections = draft.db.collections ?? (draft.db.collections = []);
    const current = collections.find((row) => row.id === id);
    if (!current && (remove || (id != null && !importing))) throw new Error('Colección no encontrada');
    if (remove) {
      collections.splice(collections.indexOf(current), 1);
      draft.changed = true;
      return null;
    }
    const name = title === undefined ? current?.title : str(title);
    if (!name) throw new Error('Falta el nombre de la colección');
    const known = new Set(draft.db.games.map((game) => game.id));
    const removed = new Set(removeGameIds);
    const members = [...new Set([...(current?.gameIds ?? []), ...(gameIds ?? [])])]
      .filter((gameId) => known.has(gameId) && !removed.has(gameId));
    let nextId = id;
    if (nextId == null) {
      do { nextId = randomInt(1_000_000_000, 2 ** 48); } while (collections.some((row) => row.id === nextId));
    }
    const saved = { id: nextId, title: name, gameIds: members };
    if (current) collections[collections.indexOf(current)] = saved;
    else collections.push(saved);
    draft.changed = true;
    return saved;
  }

  async beginFamilySend(id, dispatch) {
    return this.#write((draft) => {
      const game = findGame(draft.db.games, id);
      const result = this.#beginFamilySend(draft, game, dispatch);
      if (result.created && dispatch.action === 'purchase') {
        for (const { line_id } of dispatch.args.payload.lines) {
          if (line_id !== game.id) this.#beginFamilySend(draft, findGame(draft.db.games, line_id), dispatch);
        }
      }
      return result;
    });
  }

  #beginFamilySend(draft, game, dispatch) {
    const sends = game.familySends ?? (game.familySends = []);
    const existing = sends.find((row) => row.args.request_id === dispatch.args.request_id);
    if (existing) return { entry: existing, created: false };
    const entry = { ...dispatch, response: null, updatedAt: now() };
    sends.push(entry);
    draft.changed = true;
    return { entry, created: true };
  }

  async finishFamilySend(id, requestId, response) {
    return this.#write((draft) => {
      const game = findGame(draft.db.games, id);
      const entry = game.familySends?.find((row) => row.args.request_id === requestId);
      if (!entry) throw new Error('Envío no encontrado');
      if (entry.response?.status === 'done') return entry.response;
      const targets = entry.action === 'purchase'
        ? draft.db.games.filter((target) => target.familySends?.some((row) => row.args.request_id === requestId))
        : [game];
      const updatedAt = now();
      for (const target of targets) {
        const sends = target.familySends;
        const index = sends.findIndex((row) => row.args.request_id === requestId);
        const delivery = sends[index];
        delivery.response = response;
        delivery.updatedAt = updatedAt;
        if (response.status === 'done' && !sends.slice(index + 1).some((row) => row.key === delivery.key && row.response?.status === 'done')) {
          const { key, action, orderRef, start } = delivery;
          target.familyOutputs = (target.familyOutputs ?? []).filter((row) => row.key !== key)
            .concat({ key, action, result: response.result, orderRef, start });
        }
      }
      draft.changed = true;
      return response;
    });
  }

  async familyDelivery(requestId) {
    if (!str(requestId)) return { status: 'missing', request_id: requestId };
    const db = await this.load();
    return db.familyDeliveries?.[familyFingerprint(requestId)]?.response ?? { status: 'missing', request_id: requestId };
  }

  async saveOrderReceipts(receipts) {
    if (!receipts.length) return;
    await this.#write((draft) => {
      const saved = draft.db.orderReceipts ?? (draft.db.orderReceipts = {});
      for (const { key, checkedAt, lines } of receipts) {
        if (saved[key]?.checkedAt > checkedAt) continue;
        saved[key] = { checkedAt, lines };
        draft.changed = true;
      }
    });
  }

  async receiveFamilyChange(operation, input) {
    const { v, request_id, flow_id, origin, project, scope, payload } = input ?? {};
    if (v !== 1 || !str(request_id) || !str(flow_id) || !refValid(origin) || !refValid(project) || !str(scope?.sphere) || !payload) {
      return deliveryFailed(request_id, 'invalid_arguments');
    }
    const key = familyFingerprint(request_id);
    const signature = familyFingerprint([operation, input]);
    return this.#write((draft) => {
      const deliveries = draft.db.familyDeliveries ?? (draft.db.familyDeliveries = {});
      const prior = deliveries[key];
      if (prior) return signature === prior.signature ? prior.response : deliveryFailed(request_id, 'request_mismatch');
      const result = operation === 'agenda_apply_change'
        ? this.#applyAgendaChange(draft, payload) : this.#attachReplay(draft, payload, origin);
      const response = typeof result === 'string'
        ? deliveryFailed(request_id, result)
        : { status: 'done', request_id, result, outputs: [], details: {} };
      deliveries[key] = { signature, response, origin, project, scope, flow_id };
      draft.changed = true;
      return response;
    });
  }

  #applyAgendaChange(draft, payload) {
    const { original, key, start, end, state } = payload;
    const gameId = planGame(original?.uri);
    if (!gameId || !refValid(original) || !['planned', 'done', 'cancelled'].includes(state)) return 'invalid_arguments';
    const game = draft.db.games.find((row) => row.id === gameId);
    const previous = game && key ? reservationOf(game, key) : null;
    if (!previous) return 'reservation_missing';
    let schedule;
    try {
      const from = sessionDate(start, 'start');
      const minutes = end == null ? previous.minutes : (Date.parse(sessionDate(end, 'end')) - Date.parse(from)) / 60_000;
      if (minutes <= 0) return 'invalid_arguments';
      schedule = { start: from, minutes };
    } catch { return 'invalid_arguments'; }
    let saved;
    if (currentReservation(game)?.key === key) {
      saved = this.#setReservation(draft, game, schedule, state, key, previous.sessionId);
    } else {
      saved = { ...previous, ...schedule, state, revision: randomUUID() };
      this.#storeArchivedReservation(draft, game, saved);
    }
    return { uri: planUri(game.id), locator: key, revision: saved.revision };
  }

  #attachReplay(draft, payload, origin) {
    const { session, replay, turns } = payload;
    const target = sessionTarget(session?.uri);
    if (!target || !refValid(session) || !refValid(replay) || !Array.isArray(turns)
      || !turns.every((turn) => Number.isSafeInteger(turn?.index) && turn.index >= 0 && refValid(turn.source))) return 'invalid_arguments';
    const game = draft.db.games.find((row) => row.id === target.game);
    const played = game?.sessions?.find((row) => row.sessionId === target.session);
    if (!played) return 'session_missing';
    const attached = { ref: replay, turns, origin };
    const replays = played.replays?.length ? played.replays : played.replay ? [played.replay] : [];
    const index = replays.findIndex(({ ref }) => ref.uri === replay.uri && (ref.locator ?? '') === (replay.locator ?? ''));
    if (index < 0) replays.push(attached);
    else replays[index] = attached;
    played.replays = replays;
    played.replay = attached;
    return { uri: sessionUri(game.id, played.sessionId), ...(session.locator ? { locator: session.locator } : {}), revision: familyFingerprint(played) };
  }

  async scheduledReservations() {
    return (await this.games()).flatMap((game) => {
      const current = currentReservation(game);
      return [current, ...reservationHistory(game, current)].filter((plan) => plan?.state === 'planned')
        .map((plan) => ({ game, plan }));
    }).sort((a, b) => a.plan.start.localeCompare(b.plan.start));
  }

  async changePlayPlan(id, input, options) {
    return this.#write((draft) => this.#changePlayPlan(draft, id, input, options));
  }

  async addPlayPlans(id, plans) {
    return this.#write((draft) => {
      const game = findGame(draft.db.games, id);
      const starts = new Set(reservationView(game).scheduled.map((plan) => plan.start));
      let created = 0;
      for (const plan of plans) {
        const start = sessionDate(plan.start, 'start');
        if (starts.has(start)) continue;
        this.#changePlayPlan(draft, game.id, { ...plan, start }, { create: true });
        starts.add(start);
        created++;
      }
      return { created };
    });
  }

  async changePlayPlanWithFamily(id, input, options, prepare) {
    return this.#editReservationWithFamily(id, options.create ? null : options.key, prepare,
      (draft) => ({ plan: this.#changePlayPlan(draft, id, input, options) }));
  }

  #editReservationWithFamily(id, key, prepare, edit) {
    return this.#write((draft) => {
      const game = findGame(draft.db.games, id);
      const before = key === null ? null : reservationOf(game, key);
      const result = edit(draft);
      const after = before ? reservationOf(game, before.key) : null;
      const dispatch = after && before.revision !== after.revision ? prepare(game, after, before) : null;
      return { ...result, queued: dispatch ? this.#beginFamilySend(draft, game, dispatch) : null };
    });
  }

  #storeArchivedReservation(draft, game, row) {
    game.reservationHistory = (game.reservationHistory ?? []).filter((item) => item.key !== row.key).concat(row);
    draft.changed = true;
  }

  #setReservation(draft, game, schedule, state, key, sessionId) {
    const previous = currentReservation(game);
    if (previous && previous.key !== key) this.#storeArchivedReservation(draft, game, previous);
    game.reservation = { key, revision: randomUUID(), state, ...(sessionId ? { sessionId } : {}) };
    if (state === 'planned') game.playPlan = schedule;
    else {
      delete game.playPlan;
      Object.assign(game.reservation, schedule);
    }
    draft.changed = true;
    return reservationOf(game);
  }

  #changePlayPlan(draft, id, input, { key, create } = {}) {
    const game = findGame(draft.db.games, id);
    const current = currentReservation(game);
    const previous = create && input ? null : reservationOf(game, key);
    if (key && !previous && !create) throw new Error('Reserva no encontrada');
    if (input === null && previous?.state !== 'planned') return null;
    const start = input ? sessionDate(input.start, 'start') : previous.start;
    const minutes = input ? finite(input.minutes, 'minutes', Number.EPSILON) ?? 60 : previous.minutes;
    if (!Number.isFinite(new Date(Date.parse(start) + minutes * 60_000).getTime())) throw new Error('La duración no corresponde a una fecha válida');
    if (input && previous?.state === 'planned' && previous.start === start && previous.minutes === minutes) return { start, minutes };
    const state = input ? 'planned' : 'cancelled';
    const targetKey = previous?.state === 'planned' ? previous.key : randomUUID();
    const sessionId = previous?.state === 'planned' ? previous.sessionId : undefined;
    if (!current || current.key === previous?.key || (!previous && current.state !== 'planned')) {
      this.#setReservation(draft, game, { start, minutes }, state, targetKey, sessionId);
    } else {
      this.#storeArchivedReservation(draft, game, {
        key: targetKey, revision: randomUUID(), start, minutes, state, ...(sessionId ? { sessionId } : {}),
      });
    }
    return input ? { start, minutes } : null;
  }

  async wishlist() {
    return (await this.games()).filter((game) => game.wish).sort((a, b) => a.title.localeCompare(b.title));
  }

  async changeWish(id, input) { return this.#write((draft) => this.#changeWish(draft, id, input)); }

  async attachWishWatch(id, url, watchId) {
    return this.#write((draft) => {
      const game = findGame(draft.db.games, id);
      if (game.wish?.url !== url) return null;
      if (game.wish.watchId !== watchId) {
        game.wish.watchId = watchId;
        draft.changed = true;
      }
      return game.wish;
    });
  }

  #changeWish(draft, id, input) {
    const game = findGame(draft.db.games, id);
    if (input === null) {
      if (game.wish) {
        delete game.wish;
        draft.changed = true;
      }
    } else {
      const current = game.wish ?? {};
      const url = input.url === undefined ? current.url ?? '' : str(input.url);
      const targetPrice = input.targetPrice === undefined ? current.targetPrice ?? null : finite(input.targetPrice, 'targetPrice') ?? null;
      const currency = input.currency === undefined ? current.currency ?? 'EUR' : str(input.currency).toUpperCase() || 'EUR';
      const next = { targetPrice, currency, url };
      if (current.watchId && current.url === url) next.watchId = current.watchId;
      if (JSON.stringify(game.wish) !== JSON.stringify(next)) {
        game.wish = next;
        draft.changed = true;
      }
    }
    return game.wish ?? null;
  }

  async goals(id) { return (await this.find(id)).goals ?? []; }

  async saveGoal(id, input) { return this.#write((draft) => this.#saveGoal(draft, id, input)); }

  #saveGoal(draft, id, { goalId, title, completed }) {
    const game = findGame(draft.db.games, id);
    const goals = game.goals ?? [];
    const key = str(goalId) || randomUUID();
    const previous = goals.find((item) => item.id === key);
    const label = title === undefined ? previous?.title : str(title);
    if (!label) throw new Error('Falta el título del objetivo');
    const goal = { id: key, title: label, completed: completed === undefined ? previous?.completed ?? false : completed === true };
    if (!previous || previous.title !== goal.title || previous.completed !== goal.completed) {
      game.goals = previous ? goals.map((item) => item.id === key ? goal : item) : [...goals, goal];
      draft.changed = true;
    }
    return { goal, goals: game.goals };
  }

  async removeGoal(id, goalId) {
    return this.#write((draft) => {
      const game = findGame(draft.db.games, id);
      const old = game.goals ?? [];
      const goals = old.filter((item) => item.id !== goalId);
      if (goals.length !== old.length) {
        game.goals = goals;
        draft.changed = true;
      }
      return { goals };
    });
  }

  async playQueue() { return queuedGames(await this.load()); }
  async changeQueue(id, action) {
    return this.#write((draft) => {
      const game = findGame(draft.db.games, id);
      const queue = queuedGames(draft.db);
      const position = queue.indexOf(game);
      if (action === 'add' && position === -1) queue.push(game);
      else if (action === 'remove' && position !== -1) queue.splice(position, 1);
      else if (action === 'start') {
        if (position !== -1) queue.splice(position, 1);
        if (game.state !== 'playing') this.#update(draft, game.id, { state: 'playing' });
      } else if (action === 'up' || action === 'down') {
        const next = position + (action === 'up' ? -1 : 1);
        if (position !== -1 && next >= 0 && next < queue.length) {
          queue.splice(position, 1);
          queue.splice(next, 0, game);
        }
      } else if (action !== 'add' && action !== 'remove') {
        throw new Error('Acción de cola desconocida');
      }
      const ids = queue.map((item) => item.id);
      if (JSON.stringify(ids) !== JSON.stringify(draft.db.playQueue ?? [])) {
        draft.db.playQueue = ids;
        draft.changed = true;
      }
      return { queue, game };
    });
  }
  async remove(id) {
    return this.#write(draft => {
      const { games } = draft.db;
      const game = findGame(games, id);
      games.splice(games.indexOf(game), 1);
      if (Array.isArray(draft.db.playQueue)) draft.db.playQueue = draft.db.playQueue.filter((queued) => queued !== game.id);
      for (const collection of draft.db.collections ?? []) collection.gameIds = collection.gameIds.filter((id) => id !== game.id);
      draft.changed = true;
      return { removed: true, gameId: game.id, title: game.title };
    });
  }
  async list({ query = '', state, favorite, platform, limit = 100, offset = 0 } = {}) {
    if (state && !STATES.includes(state)) throw new Error('Estado no válido');
    const q = str(query).toLocaleLowerCase();
    const items = (await this.games()).filter(g =>
      (!q || [g.title, g.notes, ...g.genres, ...g.tags].some(v => v.toLocaleLowerCase().includes(q))) &&
      (!state || g.state === state) && (favorite === undefined || g.favorite === favorite) &&
      (!platform || g.ownedPlatforms.some(v => v.toLocaleLowerCase() === platform.toLocaleLowerCase())));
    const start = Math.max(0, Math.floor(Number(offset) || 0));
    return { total: items.length, games: items.slice(start, start + Math.min(500, Math.max(1, Number(limit) || 100))) };
  }
  async add(input) { return this.#write(draft => this.#add(draft, input)); }
  #add(draft, input) {
    const title = str(input.title);
    if (!title) throw new Error('Falta el título');
    const { games } = draft.db;
    const rawgId = finite(input.rawgId, 'rawgId', 1);
    const steamAppId = finite(input.steamAppId, 'steamAppId', 1);
    const id = str(input.id) || (steamAppId ? `steam:${steamAppId}` : rawgId ? `rawg:${rawgId}` : randomUUID());
    const existing = games.find(g => g.id === id || g.title.toLocaleLowerCase() === title.toLocaleLowerCase());
    if (existing) return { game: existing, added: false };
    const state = input.state || 'backlog';
    if (!STATES.includes(state)) throw new Error('Estado no válido');
    const date = now();
    const playtimeBaseMinutes = finite(input.playtimeBaseMinutes, 'playtimeBaseMinutes') ?? (finite(input.playtimeMinutes, 'playtimeMinutes') || 0);
    const game = { id, title, state, favorite: false, rating: null, notes: '', ownedPlatforms: unique(input.ownedPlatforms), platforms: unique(input.platforms), genres: unique(input.genres), tags: [], dlcs: [], sessions: [], playtimeBaseMinutes, playtimeMinutes: playtimeBaseMinutes, progressPercent: 0, rawgId: rawgId || null, steamAppId: steamAppId || null, steamAchievements: null, released: str(input.released) || null, coverUrl: str(input.coverUrl) || null, description: str(input.description), studio: str(input.studio) || null, dlcTotal: finite(input.dlcTotal, 'dlcTotal') ?? null, addedAt: date, updatedAt: date };
    games.push(game);
    draft.changed = true;
    return { game, added: true };
  }
  async update(id, patch) { return this.#write(draft => this.#update(draft, id, patch)); }
  #update(draft, id, patch) {
    const g = findGame(draft.db.games, id);
    const next = { ...g };
    if (patch.state !== undefined) { if (!STATES.includes(patch.state)) throw new Error('Estado no válido'); next.state = patch.state; }
    if (patch.rating !== undefined) next.rating = patch.rating === null ? null : finite(patch.rating, 'rating', 1, 10);
    if (patch.notes !== undefined) next.notes = str(patch.notes);
    if (patch.favorite !== undefined) { if (typeof patch.favorite !== 'boolean') throw new Error('favorite debe ser booleano'); next.favorite = patch.favorite; }
    if (patch.progressPercent !== undefined) next.progressPercent = finite(patch.progressPercent, 'progressPercent', 0, 100);
    if (patch.playtimeMinutes !== undefined) {
      const target = finite(patch.playtimeMinutes, 'playtimeMinutes');
      if (target === undefined) throw new Error('Falta playtimeMinutes');
      const recorded = sessionTotal(next);
      if (target < recorded) throw new Error(`playtimeMinutes no puede ser menor que los ${recorded} minutos de sesiones registradas`);
      next.playtimeBaseMinutes = target - recorded;
      next.playtimeMinutes = target;
    }
    if (patch.coverUrl !== undefined) next.coverUrl = str(patch.coverUrl) || null;
    if (patch.studio !== undefined) next.studio = str(patch.studio) || null;
    if (patch.released !== undefined) next.released = str(patch.released) || null;
    if (patch.dlcTotal !== undefined) next.dlcTotal = patch.dlcTotal === null ? null : finite(patch.dlcTotal, 'dlcTotal');
    for (const field of ['ownedPlatforms', 'platforms', 'genres', 'tags']) if (patch[field] !== undefined) next[field] = unique(patch[field]);
    next.updatedAt = now();
    Object.assign(g, next);
    draft.changed = true;
    return g;
  }
  async syncSteamPlaytime(id, steamAppId, minutes) {
    return this.#write(draft => {
      const game = findGame(draft.db.games, id);
      if (game.steamAppId !== steamAppId) throw new Error('El Steam App ID no coincide con el juego');
      const steamMinutes = finite(minutes, 'Steam playtimeMinutes');
      if (steamMinutes === undefined) throw new Error('Faltan minutos de Steam');
      const base = Math.max(0, steamMinutes - sessionTotal(game));
      const total = base + sessionTotal(game);
      if (game.playtimeBaseMinutes === base && game.playtimeMinutes === total && game.steamPlaytimeMinutes === steamMinutes) return { game, updated: false };
      game.playtimeBaseMinutes = base;
      game.playtimeMinutes = total;
      game.steamPlaytimeMinutes = steamMinutes;
      game.updatedAt = now();
      draft.changed = true;
      return { game, updated: true };
    });
  }
  async setSteamAchievements(id, unlocked, total, items = null) {
    return this.#write(draft => {
      const game = findGame(draft.db.games, id);
      if (!game.steamAppId) throw new Error('Este juego no tiene Steam App ID');
      if (!Number.isInteger(unlocked) || !Number.isInteger(total) || total <= 0 || unlocked < 0 || unlocked > total) {
        throw new Error('Resumen de logros de Steam no válido');
      }
      if (items !== null && (!Array.isArray(items) || items.length !== total || items.some(item => !item.apiName || typeof item.unlocked !== 'boolean'))) {
        throw new Error('Lista de logros de Steam no válida');
      }
      game.steamAchievements = { unlocked, total, syncedAt: now(), ...(items === null ? {} : { items }) };
      game.updatedAt = now();
      draft.changed = true;
      const { items: _items, ...summary } = game.steamAchievements;
      return { gameId: game.id, title: game.title, steamAppId: game.steamAppId, ...summary };
    });
  }
  async achievements(id, { unlocked, query = '', offset = 0, limit = 20 } = {}) {
    const game = await this.find(id);
    const start = finite(offset, 'offset', 0, 1000000) ?? 0;
    const size = finite(limit, 'limit', 1, 100) ?? 20;
    if (!Number.isInteger(start) || !Number.isInteger(size)) throw new Error('offset y limit deben ser enteros');
    const snapshot = game.steamAchievements;
    const q = str(query).toLocaleLowerCase();
    const all = Array.isArray(snapshot?.items) ? snapshot.items : [];
    const matches = all.filter(item => (unlocked === undefined || item.unlocked === unlocked) &&
      (!q || [item.apiName, item.name, item.description].some(value => str(value).toLocaleLowerCase().includes(q))));
    return { gameId: game.id, title: game.title, syncedAt: snapshot?.syncedAt || null,
      summary: snapshot ? { unlocked: snapshot.unlocked, total: snapshot.total } : null,
      available: Array.isArray(snapshot?.items), total: matches.length, offset: start,
      achievements: matches.slice(start, start + size) };
  }
  async dlc(id, input) { return this.#write(draft => this.#dlc(draft, id, input)); }
  #dlc(draft, id, { title, completed, notes = '', number }) {
    const g = findGame(draft.db.games, id);
    title = str(title);
    if (!title || typeof completed !== 'boolean') throw new Error('Indica título y completed booleano');
    let item = g.dlcs.find(d => d.title.toLocaleLowerCase() === title.toLocaleLowerCase());
    const position = Number.isInteger(number) && number > 0 ? number : undefined;
    if (item) { item.completed = completed; item.notes = str(notes); if (position) item.number = position; }
    else { item = { title, completed, notes: str(notes), ...(position ? { number: position } : {}) }; g.dlcs.push(item); }
    g.updatedAt = now();
    draft.changed = true;
    return { gameId: g.id, dlc: item };
  }
  async removeDlc(id, title) {
    return this.#write((draft) => {
      const game = findGame(draft.db.games, id), kept = game.dlcs.filter((d) => d.title.toLocaleLowerCase() !== str(title).toLocaleLowerCase());
      if (kept.length === game.dlcs.length) throw new Error('Contenido extra no encontrado');
      Object.assign(game, { dlcs: kept, updatedAt: now() });
      draft.changed = true;
      return { gameId: game.id, dlcs: kept };
    });
  }
  /** Take a session out of the diary: its minutes go with it and the reservation it closed is free again. */
  async removeSession(id, sessionId) {
    return this.#write((draft) => {
      const game = findGame(draft.db.games, id), sessions = game.sessions ?? [];
      const session = sessions.find((row) => row.sessionId === sessionId);
      if (!session) throw new Error('Partida no encontrada');
      const base = Number.isFinite(game.playtimeBaseMinutes) ? game.playtimeBaseMinutes : Math.max(0, (Number(game.playtimeMinutes) || 0) - sessionTotal(game));
      const reservation = session.planned?.key ? reservationOf(game, session.planned.key) : null;
      if (reservation?.sessionId === sessionId) {
        const { key, start, minutes } = reservation;
        if (currentReservation(game)?.key === key) this.#setReservation(draft, game, { start, minutes }, 'planned', key);
        else this.#storeArchivedReservation(draft, game, { key, start, minutes, state: 'planned', revision: randomUUID() });
      }
      game.sessions = sessions.filter((row) => row !== session);
      game.playtimeBaseMinutes = base;
      game.playtimeMinutes = base + sessionTotal(game);
      game.updatedAt = now();
      draft.changed = true;
      return { gameId: game.id, session, playtimeMinutes: game.playtimeMinutes };
    });
  }
  async logSessionWithFamily(id, input, prepare) {
    return this.#editReservationWithFamily(id, input.planKey || null,
      (game, after, before) => before.state === 'done' ? null : prepare(game, after),
      (draft) => this.#logSession(draft, id, input));
  }

  async unlinkReservedSession(id, key, sessionId, prepare) {
    return this.#editReservationWithFamily(id, key, prepare, (draft) => {
      const game = findGame(draft.db.games, id);
      const session = game.sessions?.find((row) => row.sessionId === sessionId);
      if (!session) throw new Error('Partida no encontrada');
      if (session.planned?.key !== key) return { changed: false, session };

      const reservation = reservationOf(game, key);
      delete session.planned;
      if (reservation && (!reservation.sessionId || reservation.sessionId === sessionId)) {
        const { start, minutes } = reservation;
        if (currentReservation(game)?.key === key) {
          this.#setReservation(draft, game, { start, minutes }, 'planned', key);
        } else {
          this.#storeArchivedReservation(draft, game, { key, start, minutes, state: 'planned', revision: randomUUID() });
        }
      }
      game.updatedAt = now();
      draft.changed = true;
      return { changed: true, session };
    });
  }

  async logSession(id, input) { return this.#write(draft => this.#logSession(draft, id, input)); }

  /** A session followed live: its minutes grow under one id, and the game says it is being played until it ends. */
  async playNow(id, { sessionId, startedAt, minutes, ended = false, source } = {}) {
    return this.#write((draft) => {
      const { gameId, session, playtimeMinutes } = this.#logSession(draft, id, { sessionId, minutes, playedAt: startedAt });
      const game = findGame(draft.db.games, gameId);
      if (str(source)) game.sessions.find((row) => row.sessionId === session.sessionId).source = str(source);
      if (ended) { if (game.live?.sessionId === session.sessionId) delete game.live; }
      else game.live = { sessionId: session.sessionId, startedAt: session.playedAt, seenAt: now(), ...(str(source) ? { source: str(source) } : {}) };
      return { gameId, sessionId: session.sessionId, minutes: session.minutes, playtimeMinutes, live: game.live ?? null };
    });
  }

  /** Where a session was left. It belongs to the session, next to its note. */
  async saveRecap(id, sessionId, recap) {
    return this.#write((draft) => {
      const game = findGame(draft.db.games, id);
      const session = game.sessions?.find((row) => row.sessionId === str(sessionId));
      if (!session) throw new Error('Partida no encontrada');
      if (recap) session.recap = recap; else delete session.recap;
      game.updatedAt = now();
      draft.changed = true;
      return { gameId: game.id, sessionId: session.sessionId, recap: session.recap ?? null };
    });
  }
  #logSession(draft, id, { sessionId, minutes, playedAt, notes, planKey } = {}) {
    sessionId = str(sessionId);
    if (!sessionId) throw new Error('Falta sessionId estable');
    const game = findGame(draft.db.games, id);
    const sessions = Array.isArray(game.sessions) ? game.sessions : [];
    const previous = sessions.find(s => s.sessionId === sessionId);
    if (planKey && minutes === undefined && playedAt === undefined) {
      if (!previous) throw new Error('Partida no encontrada');
      if (previous.planned?.key && previous.planned.key !== planKey) throw new Error('La partida ya tiene una reserva');
      ({ minutes, playedAt } = previous);
    }
    minutes = finite(minutes, 'minutes');
    if (minutes === undefined) throw new Error('Falta minutes');
    playedAt = sessionDate(playedAt, 'playedAt');
    const base = Number.isFinite(game.playtimeBaseMinutes) ? game.playtimeBaseMinutes : Math.max(0, (Number(game.playtimeMinutes) || 0) - sessionTotal(game));
    const updated = { ...previous, sessionId, minutes, playedAt, notes: notes === undefined ? (previous?.notes || '') : str(notes) };
    if (planKey && previous?.planned?.key !== planKey) {
      const plan = reservationOf(game, planKey);
      if (!plan || plan.sessionId) throw new Error('Reserva no encontrada');
      updated.planned = { key: planKey, start: plan.start, minutes: plan.minutes };
      if (currentReservation(game)?.key === planKey) {
        this.#setReservation(draft, game, { start: plan.start, minutes: plan.minutes }, 'done', planKey, sessionId);
      } else {
        this.#storeArchivedReservation(draft, game, { ...plan, state: 'done', revision: randomUUID(), sessionId });
      }
    }
    const nextSessions = previous ? sessions.map(s => s.sessionId === sessionId ? updated : s) : [...sessions, updated];
    // Apply the difference to the preserved imported/manual baseline, so upserts never double-count.
    game.sessions = nextSessions;
    game.playtimeBaseMinutes = base;
    game.playtimeMinutes = base + nextSessions.reduce((sum, s) => sum + s.minutes, 0);
    game.updatedAt = now();
    draft.changed = true;
    return { gameId: game.id, session: updated, created: !previous, playtimeMinutes: game.playtimeMinutes };
  }
  async sessions(id, { from, to, query, withReplay = false, offset, limit = 50 } = {}) {
    const fromDate = from === undefined ? undefined : filterDate(from, 'from');
    const toDate = to === undefined ? undefined : filterDate(to, 'to', true);
    if (fromDate && toDate && fromDate > toDate) throw new Error('from no puede ser posterior a to');
    const pageSize = Math.floor(finite(limit, 'limit', 1, 500) ?? 50);
    const start = Math.max(0, Math.floor(Number(offset) || 0));
    const normalize = (value) => str(value).normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
    const term = normalize(query);
    const games = id === undefined ? await this.games() : [await this.find(id)];
    const items = games.flatMap(game => (Array.isArray(game.sessions) ? game.sessions : []).map(session => {
      const prepared = reservationDestination(game, session.planned?.key, 'prepare');
      return { ...session, gameId: game.id, title: game.title, ...(prepared ? { prepared } : {}) };
    }))
      .filter(s => (!withReplay || s.replays?.length || s.replay?.ref) &&
        (!fromDate || s.playedAt >= fromDate) && (!toDate || s.playedAt <= toDate) &&
        (!term || normalize(s.title).includes(term) || normalize(s.notes).includes(term)))
      .sort((a, b) => b.playedAt.localeCompare(a.playedAt));
    return {
      ...(id === undefined ? {} : { gameId: games[0].id, playtimeMinutes: games[0].playtimeMinutes, state: games[0].state }),
      total: items.length, minutes: items.reduce((sum, s) => sum + s.minutes, 0), sessions: items.slice(start, start + pageSize),
      ...(offset === undefined ? {} : { nextOffset: start + pageSize < items.length ? start + pageSize : null }),
    };
  }
  async stats() {
    const games = await this.games();
    const byState = Object.fromEntries(STATES.map(s => [s, games.filter(g => g.state === s).length]));
    const rated = games.filter(g => g.rating !== null);
    const tally = field => Object.entries(games.flatMap(g => g[field]).reduce((a, x) => (a[x] = (a[x] || 0) + 1, a), {})).sort((a,b) => b[1]-a[1]);
    return { total: games.length, byState, favorites: games.filter(g => g.favorite).length, playtimeHours: Math.round(games.reduce((n,g) => n + g.playtimeMinutes, 0) / 60 * 10) / 10, averageRating: rated.length ? Math.round(rated.reduce((n,g) => n + g.rating, 0) / rated.length * 10) / 10 : null, dlcs: { total: games.reduce((n,g) => n + g.dlcs.length, 0), completed: games.reduce((n,g) => n + g.dlcs.filter(d => d.completed).length, 0) }, genres: tally('genres'), ownedPlatforms: tally('ownedPlatforms') };
  }
  async activity({ from, to, limit = 10 } = {}) {
    const fromDate = from === undefined ? null : filterDate(from, 'from');
    const toDate = to === undefined ? null : filterDate(to, 'to', true);
    if (fromDate && toDate && fromDate > toDate) throw new Error('from no puede ser posterior a to');
    if (!Number.isInteger(limit) || limit < 1 || limit > 100) throw new Error('limit debe ser un entero entre 1 y 100');
    const byGame = [], byDay = new Map();
    let minutes = 0, sessions = 0;
    for (const game of await this.games()) {
      const matches = (Array.isArray(game.sessions) ? game.sessions : [])
        .filter(s => (!fromDate || s.playedAt >= fromDate) && (!toDate || s.playedAt <= toDate));
      if (!matches.length) continue;
      const gameMinutes = matches.reduce((sum, s) => sum + s.minutes, 0);
      byGame.push({ gameId: game.id, title: game.title, minutes: gameMinutes, sessions: matches.length });
      minutes += gameMinutes;
      sessions += matches.length;
      for (const session of matches) {
        const date = session.playedAt.slice(0, 10);
        const day = byDay.get(date) || { date, minutes: 0, sessions: 0 };
        day.minutes += session.minutes;
        day.sessions++;
        byDay.set(date, day);
      }
    }
    byGame.sort((a, b) => b.minutes - a.minutes || a.title.localeCompare(b.title, 'en') || a.gameId.localeCompare(b.gameId, 'en'));
    return { source: 'logged_sessions', period: { from: fromDate, to: toDate, timezone: 'UTC' },
      totals: { minutes, sessions, games: byGame.length, days: byDay.size },
      games: byGame.slice(0, limit), gamesTruncated: byGame.length > limit,
      days: [...byDay.values()].sort((a, b) => a.date.localeCompare(b.date)) };
  }
  async recommend({ genre, platform, includePaused = true, limit = 5 } = {}) {
    const games = (await this.games()).filter(g => (g.state === 'backlog' || (includePaused && g.state === 'paused')) && (!genre || g.genres.some(x => x.toLocaleLowerCase() === genre.toLocaleLowerCase())) && (!platform || g.ownedPlatforms.some(x => x.toLocaleLowerCase() === platform.toLocaleLowerCase())));
    return games.sort((a,b) => (Number(b.favorite)*3 + (b.rating || 0)/10 + Number(b.state === 'paused')) - (Number(a.favorite)*3 + (a.rating || 0)/10 + Number(a.state === 'paused'))).slice(0, Math.min(20, Math.max(1, Number(limit) || 5)));
  }
  async exportTo(path) {
    const db = await this.load();
    if (!path || path === this.path) throw new Error('Indica una ruta de exportación distinta del archivo activo');
    await mkdir(dirname(path), { recursive: true });
    await writeFile(path, JSON.stringify({ ...db, exportedAt: now() }, null, 2) + '\n', { flag: 'wx', mode: 0o600 });
    return { path, games: db.games.length };
  }
  async importFrom(path) {
    const file = await open(path, 'r');
    let imported;
    try {
      const tooLarge = () => Object.assign(new Error('El archivo de importación supera 25 MiB'), { status: 413, expose: true });
      const stat = await file.stat();
      if (!stat.isFile()) throw new Error('La importación requiere un archivo de datos');
      if (stat.size > MAX_IMPORT_BYTES) throw tooLarge();
      // The file may grow after stat. Read at most the limit plus one byte.
      const chunks = [];
      let size = 0;
      for await (const chunk of file.createReadStream({ start: 0, end: MAX_IMPORT_BYTES, autoClose: false })) {
        size += chunk.length;
        if (size > MAX_IMPORT_BYTES) throw tooLarge();
        chunks.push(chunk);
      }
      imported = JSON.parse(Buffer.concat(chunks, size).toString('utf8'));
    } finally { await file.close(); }
    return this.importData(imported);
  }

  async importData(imported) {
    return this.#write(draft => this.#import(draft, imported));
  }

  #import(draft, imported) {
    let rows;
    if (imported.format === FORMAT && imported.version === 1 && Array.isArray(imported.games)) rows = imported.games;
    else if (imported.format === 'watchhoard-export' && Array.isArray(imported.shows)) rows = imported.shows.map(s => ({ title: s.title, state: ({ watching: 'playing', stopped: 'paused', archived: 'completed' })[s.state] || 'backlog', rawgId: Number(s.tvdb_id) > 0 && Number(s.tvdb_id) < 2000000000 ? Number(s.tvdb_id) : null, steamAppId: Number(s.steam_appid) || (Number(s.tvdb_id) >= 2000000000 ? Number(s.tvdb_id) - 2000000000 : null), favorite: !!s.is_favorite, rating: s.user_rating, notes: s.notes, playtimeMinutes: s.playtime_minutes, ownedPlatforms: s.owned_platforms, platforms: s.platforms, genres: s.genres, coverUrl: s.poster, progressPercent: s.total_episodes > 0 ? Math.min(100, Math.round((s.watched_episodes || 0) / s.total_episodes * 100)) : 0 }));
    else throw new Error('Formato de importación desconocido');
    // Validate session shape and duplicates, including sessions already present.
    for (const row of rows) {
      if (!Array.isArray(row.sessions)) continue;
      const seenSessionIds = new Set();
      for (const session of row.sessions) {
        const sessionId = str(session?.sessionId);
        if (!sessionId) throw new Error('Cada sesión importada necesita sessionId estable');
        if (seenSessionIds.has(sessionId)) throw new Error(`sessionId duplicado en la exportación: ${sessionId}`);
        seenSessionIds.add(sessionId);
        const minutes = finite(session.minutes, 'minutes');
        if (minutes === undefined) throw new Error('Falta minutes');
        sessionDate(session.playedAt, 'playedAt');
      }
    }
    let added = 0, skipped = 0;
    const importedIds = new Map();
    for (const row of rows) {
      if (!str(row.title)) { skipped++; continue; }
      const sessions = Array.isArray(row.sessions) ? row.sessions : [];
      const sessionMinutes = sessions.reduce((sum, session) => sum + Number(session.minutes), 0);
      const importedPlaytime = finite(row.playtimeMinutes, 'playtimeMinutes') || 0;
      if (sessionMinutes > importedPlaytime) throw new Error('El tiempo total importado no puede ser menor que la suma de sus sesiones');
      const outcome = this.#add(draft, { ...row, playtimeBaseMinutes: importedPlaytime - sessionMinutes, ownedPlatforms: typeof row.ownedPlatforms === 'string' ? parseArray(row.ownedPlatforms) : row.ownedPlatforms, platforms: typeof row.platforms === 'string' ? parseArray(row.platforms) : row.platforms, genres: typeof row.genres === 'string' ? parseArray(row.genres) : row.genres });
      if (typeof row.id === 'string') importedIds.set(row.id, outcome.game.id);
      if (!outcome.added) skipped++;
      const patch = { favorite: !!row.favorite, rating: row.rating == null ? null : Number(row.rating), notes: row.notes || '', progressPercent: row.progressPercent || 0, tags: row.tags || [] };
      if (outcome.added) {
        this.#update(draft, outcome.game.id, patch);
        for (const d of Array.isArray(row.dlcs) ? row.dlcs : []) if (d.title) this.#dlc(draft, outcome.game.id, d);
        added++;
      }
      if (!outcome.game.wish && row.wish && typeof row.wish === 'object') this.#changeWish(draft, outcome.game.id, row.wish);
      if (!outcome.game.playPlan && row.playPlan?.start) this.#changePlayPlan(draft, outcome.game.id, row.playPlan);
      if (outcome.added && row.reservation?.key && row.reservation?.revision) {
        (findGame(draft.db.games, outcome.game.id)).reservation = row.reservation;
      }
      if (Array.isArray(row.reservationHistory)) {
        const game = findGame(draft.db.games, outcome.game.id);
        const existing = new Set([game.reservation?.key, ...(game.reservationHistory ?? []).map((item) => item.key)]);
        for (const reservation of row.reservationHistory) {
          if (!reservation?.key || !reservation.start || existing.has(reservation.key)) continue;
          this.#storeArchivedReservation(draft, game, reservation);
          existing.add(reservation.key);
        }
      }
      if (Array.isArray(row.familySends)) {
        const game = findGame(draft.db.games, outcome.game.id);
        const sends = game.familySends ?? (game.familySends = []);
        const currentIds = new Set(sends.map((entry) => entry.args.request_id));
        for (const entry of row.familySends) {
          const requestId = entry?.args?.request_id;
          if (!requestId || currentIds.has(requestId)) continue;
          sends.push(entry);
          currentIds.add(requestId);
          draft.changed = true;
        }
      }
      if (outcome.added && Array.isArray(row.familyOutputs)) {
        findGame(draft.db.games, outcome.game.id).familyOutputs = row.familyOutputs;
      }
      const existingGoalIds = new Set((outcome.game.goals ?? []).map((goal) => goal.id));
      for (const goal of Array.isArray(row.goals) ? row.goals : []) {
        const goalId = str(goal?.id);
        if (!goalId || !str(goal.title) || existingGoalIds.has(goalId)) continue;
        this.#saveGoal(draft, outcome.game.id, { goalId, title: goal.title, completed: goal.completed === true });
        existingGoalIds.add(goalId);
      }
      const existingSessionIds = new Set((Array.isArray(outcome.game.sessions) ? outcome.game.sessions : []).map(session => session.sessionId));
      for (const session of sessions) {
        const sessionId = str(session.sessionId);
        if (existingSessionIds.has(sessionId)) continue;
        const importedSession = this.#logSession(draft, outcome.game.id, session).session;
        if (session.planned?.key) importedSession.planned = session.planned;
        if (session.replay?.ref?.uri) importedSession.replay = session.replay;
        if (session.recap?.text) importedSession.recap = session.recap;
        if (Array.isArray(session.replays)) importedSession.replays = session.replays.filter((replay) => replay?.ref?.uri);
        existingSessionIds.add(sessionId);
      }
    }
    if (Array.isArray(imported.playQueue)) {
      const existing = queuedGames(draft.db).map((game) => game.id);
      const ids = [...new Set([...existing, ...imported.playQueue.map((id) => importedIds.get(id)).filter(Boolean)])];
      if (ids.length > existing.length) {
        draft.db.playQueue = ids;
        draft.changed = true;
      }
    }
    for (const row of Array.isArray(imported.collections) ? imported.collections : []) {
      if (!Number.isSafeInteger(row?.id) || row.id < 1_000_000_000 || !str(row.title) || !Array.isArray(row.gameIds)) continue;
      const current = (draft.db.collections ?? []).find((item) => item.id === row.id);
      this.#saveCollection(draft, { id: row.id, title: current?.title ?? row.title, gameIds: row.gameIds.map((id) => importedIds.get(id)).filter(Boolean) }, true);
    }
    return { added, skipped, total: rows.length };
  }
}
function parseArray(value) { try { const v = JSON.parse(value); return Array.isArray(v) ? v : []; } catch { return []; } }

/** The URI of a library game in the family: hoard://gamerhoard/game/<library id>. */
export const gameUri = (id) => 'hoard://gamerhoard/game/' + encodeURIComponent(String(id)).replace(/[!'()*]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`);

// A list of games kept in a spreadsheet, or exported by another tracker, read into the library.
import { readFile, stat } from 'node:fs/promises';
import { MAX_IMPORT_BYTES } from './library.mjs';

const fold = (value) => String(value ?? '').normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
const COLUMNS = {
  title: ['juego', 'titulo', 'nombre', 'title', 'name', 'game', 'videojuego'], state: ['estado', 'status', 'state', 'completion status', 'shelf', 'lista'],
  hours: ['horas', 'hours', 'horas jugadas', 'hours played', 'playtime hours', 'tiempo', 'playtime'], minutes: ['minutos', 'minutes', 'playtime minutes'],
  rating: ['nota', 'rating', 'score', 'puntuacion', 'user score', 'valoracion', 'mi nota'], platform: ['plataforma', 'plataformas', 'platform', 'platforms', 'sistema', 'console', 'consola'],
  notes: ['notas', 'notes', 'comentario', 'comentarios', 'review', 'resena'], genres: ['genero', 'generos', 'genre', 'genres'], studio: ['estudio', 'studio', 'developer', 'desarrollador', 'developers'],
  released: ['lanzamiento', 'released', 'release date', 'fecha de salida', 'year', 'ano'], favorite: ['favorito', 'favorite', 'favourite'],
};
const STATES = {
  completed: ['terminado', 'completado', 'completed', 'beaten', 'finished', 'done', 'jugado', 'played', 'mastered', 'pasado', 'acabado'],
  playing: ['jugando', 'playing', 'currently playing', 'en curso', 'in progress', 'empezado'], paused: ['en pausa', 'pausado', 'paused', 'on hold', 'shelved', 'aparcado'],
  dropped: ['abandonado', 'dropped', 'abandoned', 'dejado', 'retired'],
  backlog: ['pendiente', 'backlog', 'plan to play', 'not played', 'unplayed', 'sin jugar', 'por jugar', 'wishlist', 'want to play'],
};
const YES = new Set(['si', 'yes', 'true', '1', 'x', 'verdadero']);

/** Rows of a CSV or TSV: quotes, doubled quotes, line breaks inside a cell and `,`, `;` or tab as separator. */
export function parseTable(raw) {
  const source = String(raw).replace(/^\ufeff/, '');
  const head = source.split(/\r?\n/, 1)[0];
  const mark = [',', ';', '\t'].map((s) => [s, head.split(s).length]).sort((a, b) => b[1] - a[1])[0][0];
  const rows = [];
  let row = [], cell = '', quoted = false;
  for (let i = 0; i < source.length; i++) {
    const c = source[i];
    if (quoted) {
      if (c === '"' && source[i + 1] === '"') { cell += '"'; i++; } else if (c === '"') quoted = false; else cell += c;
    } else if (c === '"' && !cell) quoted = true;
    else if (c === mark) { row.push(cell); cell = ''; }
    else if (c === '\n') { row.push(cell.replace(/\r$/, '')); rows.push(row); row = []; cell = ''; }
    else cell += c;
  }
  if (cell || row.length) { row.push(cell.replace(/\r$/, '')); rows.push(row); }
  return rows.filter((r) => r.some((x) => x.trim()));
}

const number = (value) => {
  const clean = String(value ?? '').trim();
  const clock = /^(\d+)[:h]\s*(\d{1,2})/.exec(clean);
  if (clock) return Number(clock[1]) + Number(clock[2]) / 60;
  const n = Number.parseFloat(clean.replace(/\.(?=\d{3}(\D|$))/g, '').replace(',', '.'));
  return Number.isFinite(n) && n >= 0 ? n : null;
};

/** The games of a table: `{ games, skipped, unknown }`; `unknown` are the columns nobody read. */
export function gamesFromTable(raw) {
  const [head, ...rows] = parseTable(raw);
  if (!head) throw new Error('La tabla está vacía');
  const at = {};
  head.forEach((name, i) => {
    const key = Object.keys(COLUMNS).find((k) => COLUMNS[k].includes(fold(name)) && at[k] === undefined);
    if (key) at[key] = i;
  });
  if (at.title === undefined) throw new Error('La tabla necesita una columna con el nombre del juego (Juego, Título, Title o Name)');
  const marks = rows.map((r) => number(r[at.rating])).filter((n) => n !== null);
  const scale = marks.some((n) => n > 10) ? 10 : marks.length && marks.every((n) => n <= 5) && marks.some((n) => n % 1) ? 0.5 : 1;
  const games = [];
  let skipped = 0;
  for (const r of rows) {
    const get = (key) => (at[key] === undefined ? '' : String(r[at[key]] ?? '').trim());
    const title = get('title');
    if (!title) { skipped++; continue; }
    const state = Object.keys(STATES).find((s) => STATES[s].includes(fold(get('state')))) ?? 'backlog';
    const played = number(get('minutes')) ?? (number(get('hours')) ?? 0) * 60;
    const rating = number(get('rating'));
    const split = (key) => get(key).split(/[;,|]/).map((v) => v.trim()).filter(Boolean);
    games.push({ title, state, playtimeMinutes: Math.round(played), rating: rating ? Math.min(10, Math.max(1, Math.round(rating / scale))) : null, ownedPlatforms: split('platform'), genres: split('genres'),
      notes: get('notes'), studio: get('studio'), released: /^\d{4}/.exec(get('released'))?.[0] ? get('released').slice(0, 10) : '', favorite: YES.has(fold(get('favorite'))) });
  }
  return { games, skipped, unknown: head.filter((_, i) => !Object.values(at).includes(i)) };
}

/** With `collection`, the games of the table (also those already in the library) are gathered under that name. */
export async function importTable(library, path, collection) {
  const info = await stat(path).catch(() => null);
  if (!info?.isFile()) throw new Error('Tabla no encontrada: ' + path);
  if (info.size > MAX_IMPORT_BYTES) throw new Error('El archivo de importación supera 25 MiB');
  const { games, skipped, unknown } = gamesFromTable(await readFile(path, 'utf8'));
  const out = await library.importData({ format: 'gamerhoard-library', version: 1, games });
  const named = String(collection ?? '').trim();
  const titles = new Set(games.map((g) => g.title.toLocaleLowerCase()));
  const gathered = named ? await library.saveCollection({ title: named, gameIds: (await library.games()).filter((g) => titles.has(g.title.toLocaleLowerCase())).map((g) => g.id) }) : null;
  return { ...out, skipped: out.skipped + skipped, unreadColumns: unknown, ...(gathered ? { collection: gathered } : {}) };
}

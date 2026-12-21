// Covers kept with the library: a picture of this computer copied next to library.json and served by the app.
import { createHash } from 'node:crypto';
import { existsSync } from 'node:fs';
import { copyFile, mkdir, readFile, stat } from 'node:fs/promises';
import path from 'node:path';

export const COVERS_PATH = '/api/covers/';
const KINDS = new Set(['.png', '.jpg', '.jpeg', '.webp', '.avif', '.gif']);
const MAX_BYTES = 20 * 1024 * 1024;
const folder = (library) => path.join(path.dirname(library.path), 'covers');

/** The local file behind a cover address of this app, or null. */
export function coverFile(library, coverUrl) {
  if (typeof coverUrl !== 'string' || !coverUrl.startsWith(COVERS_PATH)) return null;
  const name = coverUrl.slice(COVERS_PATH.length);
  if (!/^[0-9a-f]{24}\.[a-z]{3,4}$/.test(name)) return null;
  const file = path.join(folder(library), name);
  return existsSync(file) ? file : null;
}

/** Copy a picture of this computer next to the library and return its address in this app. */
export async function keepPicture(library, source, what = 'La imagen') {
  const file = String(source ?? '').trim();
  const kind = path.extname(file).toLowerCase();
  if (!path.isAbsolute(file) || !KINDS.has(kind)) throw new Error(`${what} tiene que ser una imagen de este ordenador (PNG, JPG, WebP, AVIF o GIF), con su ruta completa`);
  const info = await stat(file).catch(() => null);
  if (!info?.isFile()) throw new Error('Imagen no encontrada: ' + file);
  if (info.size > MAX_BYTES) throw new Error('La imagen supera 20 MB');
  const name = createHash('sha256').update(await readFile(file)).digest('hex').slice(0, 24) + (kind === '.jpeg' ? '.jpg' : kind);
  await mkdir(folder(library), { recursive: true });
  await copyFile(file, path.join(folder(library), name));
  return COVERS_PATH + name;
}

/** Use a picture of this computer as the cover of a game. */
export async function setCover(library, id, source) {
  const game = await library.find(id);
  return library.update(game.id, { coverUrl: await keepPicture(library, source, 'La portada') });
}

export function installCovers(app, library) {
  app.get(COVERS_PATH + ':name', (req, res) => {
    const file = coverFile(library, COVERS_PATH + req.params.name);
    if (!file) return res.status(404).json({ error: 'Not found.', code: 'not_found' });
    return res.set('Cache-Control', 'private, max-age=31536000, immutable').sendFile(file);
  });
}

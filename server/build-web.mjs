// Builds the web page the local server serves. It always opens the shared library, whatever backend apps/mobile/.env sets for the
// native or cloud builds; GAMERHOARD_WEB_BACKEND picks another one.
// The bundler keeps the old value in its cache, so every build starts without it.
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
const env = { ...process.env, EXPO_PUBLIC_BACKEND: process.env.GAMERHOARD_WEB_BACKEND || 'localapi' };
const { status } = spawnSync('npm run build:web --workspace @gamerhoard/mobile -- --clear', { cwd: root, env, stdio: 'inherit', shell: true, windowsHide: true });
process.exit(status ?? 1);

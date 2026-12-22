// Builds the web page the local server serves. It always opens the shared library, whatever backend apps/mobile/.env sets for the
// native or cloud builds; GAMERHOARD_WEB_BACKEND picks another one.
// The bundler keeps the old value in its cache, so every build starts without it.
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
const env = { ...process.env, EXPO_PUBLIC_BACKEND: process.env.GAMERHOARD_WEB_BACKEND || 'localapi' };
const { status } = spawnSync('npm run build:web --workspace @gamerhoard/mobile -- --clear', { cwd: root, env, stdio: 'inherit', shell: true, windowsHide: true });
if (status === 0 && env.EXPO_PUBLIC_BACKEND === 'localapi') dress(new URL('../apps/mobile/dist/index.html', import.meta.url));
process.exit(status ?? 1);

/** The family theme and the chosen light or dark go in the page itself, so it is painted right from the start. */
function dress(page) {
  const html = fs.readFileSync(page, 'utf8');
  if (html.includes('/api/family/theme.css')) return;
  const head = `<link rel="stylesheet" href="/api/family/theme.css">
    <script>(function(r){var t='';try{t=localStorage.getItem('gamerhoard-theme')||''}catch(e){}r.dataset.hoardApp='gamerhoard';if(!r.dataset.theme)r.dataset.theme=t==='light'?'light':'dark'})(document.documentElement)</script>
    <style>html{background:var(--hoard-base,#212120)}</style>
    `;
  fs.writeFileSync(page, html.replace('<title>', head + '<title>').replace('shrink-to-fit=no"', 'viewport-fit=cover"'));
}

// The frame of the local web client: one bar with the places of the app, the same theme and gestures as the rest of the family.
import React, { useEffect, useRef, useState } from 'react';
import { Ionicons } from '@expo/vector-icons';
import { usePathname, useRouter } from 'expo-router';
import { addGameByTitle } from '../db/localapi';
import { refreshAllQueries } from '../useData';
import { familyWeb } from '../FamilyRelated';
import { setLanguage } from '../i18n';
import { unseenCount } from '../notifications';
import { useSay, type Say } from './say';
import './gamer.css';

type Place = { path: string; also?: string[]; icon: keyof typeof Ionicons.glyphMap; name: string };
const places = (T: Say): Place[] => [
  { path: '/', icon: 'today-outline', name: T('Hoy', 'Today') },
  { path: '/library', also: ['/show'], icon: 'albums-outline', name: T('Biblioteca', 'Library') },
  { path: '/journal', also: ['/history'], icon: 'book-outline', name: T('Diario', 'Journal') },
  { path: '/calendar', icon: 'calendar-outline', name: T('Calendario', 'Calendar') },
  { path: '/wishlist', icon: 'pricetag-outline', name: T('Deseos', 'Wishlist') },
  { path: '/collections', also: ['/list'], icon: 'file-tray-stacked-outline', name: T('Colecciones', 'Collections') },
  { path: '/stats', icon: 'stats-chart-outline', name: T('Estadísticas', 'Statistics') },
  { path: '/explore', also: ['/discover', '/person', '/company'], icon: 'search-outline', name: T('Explorar', 'Explore') },
];
const KEY = 'gamerhoard-theme';
if (typeof document !== 'undefined' && familyWeb) {   // server/build-web.mjs writes this in the page too, so it is there before the first paint
  const root = document.documentElement;
  root.dataset.hoardApp = 'gamerhoard';
  if (!root.dataset.theme) { let saved = ''; try { saved = localStorage.getItem(KEY) || ''; } catch { /* private window */ } root.dataset.theme = saved === 'light' ? 'light' : 'dark'; }
  if (!document.querySelector('link[href="/api/family/theme.css"]')) document.head.prepend(Object.assign(document.createElement('link'), { rel: 'stylesheet', href: '/api/family/theme.css' }));
}
export function setTheme(theme: 'dark' | 'light') {
  document.documentElement.dataset.theme = theme;
  document.documentElement.style.colorScheme = theme;
  try { localStorage.setItem(KEY, theme); } catch { /* private window */ }
}

function AddGame({ T, onClose }: { T: Say; onClose: () => void }) {
  const router = useRouter();
  const [title, setTitle] = useState('');
  const [state, setState] = useState<'idle' | 'busy' | 'error'>('idle');
  const add = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim() || state === 'busy') return;
    setState('busy');
    try { const { game } = await addGameByTitle(title.trim()); refreshAllQueries(); onClose(); router.push(`/show/${game.tvdbId}` as any); }
    catch { setState('error'); }
  };
  return (
    <form className="h-suelto g-anadir" role="dialog" aria-label={T('Añadir un juego', 'Add a game')} onSubmit={add} onKeyDown={(e) => { if (e.key === 'Escape') onClose(); }}>
      <input className="h-campo" autoFocus value={title} onChange={(e) => setTitle(e.target.value)} placeholder={T('Título del juego', 'Title of the game')} aria-label={T('Título del juego', 'Title of the game')} />
      <button className="h-btn h-btn-1" disabled={!title.trim() || state === 'busy'}>{T('Añadir', 'Add')}</button>
      <div className="g-anadir-mas">
        <button type="button" className="h-btn h-btn-0" onClick={() => { onClose(); router.push('/import' as any); }}>{T('Importar de Steam', 'Import from Steam')}</button>
        <button type="button" className="h-btn h-btn-0" onClick={() => { onClose(); router.push('/explore' as any); }}>{T('Buscar en el catálogo', 'Search the catalogue')}</button>
      </div>
      {state === 'error' ? <div className="h-error" role="alert">{T('No se ha podido añadir. Prueba otra vez.', 'It could not be added. Try again.')}</div> : null}
    </form>
  );
}

export function Shell({ children }: { children: React.ReactNode }) {
  const { T, es } = useSay(), router = useRouter(), path = usePathname();
  const [adding, setAdding] = useState(false), [more, setMore] = useState(false), [news, setNews] = useState(0);
  const all = places(T), here = all.find((p) => p.path === path) ?? all.find((p) => p.also?.some((a) => path.startsWith(a)));
  // One place at a time over Today: a place already open is gone back to as it was left, and Back always ends in Today.
  const go = (to: string) => { setMore(false); if (to === path) return; if (path === '/') router.navigate(to as any); else router.dismissTo(to as any); };
  const live = useRef({ go, T }); live.current = { go, T };

  useEffect(() => { setMore(false); setAdding(false); unseenCount().then(setNews).catch(() => {}); }, [path]);
  // Faustus's button stands over the bar at the bottom, never on it.
  useEffect(() => {
    const root = document.documentElement, narrow = window.matchMedia('(max-width:760px)');
    const lift = () => { root.removeAttribute('data-hoard-copilot-lifted'); if (narrow.matches) root.style.setProperty('--hoard-copilot-bottom', 'calc(64px + env(safe-area-inset-bottom, 0px))'); else root.style.removeProperty('--hoard-copilot-bottom'); };
    lift(); narrow.addEventListener('change', lift);
    return () => narrow.removeEventListener('change', lift);
  }, []);
  useEffect(() => { document.title = (here && here.path !== '/' ? here.name + ' - ' : '') + 'GamerHoard'; }, [here?.name]);
  useEffect(() => {
    const words = (es2: string, en2: string) => ({ es: es2, en: en2 });
    const mine = [
      { id: 'gamer-add', title: words('Añadir un juego', 'Add a game'), keywords: 'nuevo new', weight: 2, run: () => setAdding(true) },
      { id: 'gamer-theme', title: words('Cambiar entre claro y oscuro', 'Switch light and dark'), keywords: 'tema theme', weight: 1, run: () => setTheme(document.documentElement.dataset.theme === 'light' ? 'dark' : 'light') },
      { id: 'gamer-lang', title: words('Switch to English', 'Cambiar a español'), keywords: 'idioma language', weight: 1, run: () => void setLanguage(document.documentElement.lang === 'es' ? 'en' : 'es') },
      ...places((a) => a).map((p, i) => ({ id: 'gamer-go' + p.path, title: words('Ir a ' + p.name, 'Go to ' + places((_, b) => b)[i].name), keywords: p.path, weight: 1, run: () => live.current.go(p.path) })),
      { id: 'gamer-settings', title: words('Ajustes', 'Settings'), weight: 1, run: () => live.current.go('/settings') },
    ];
    const known: any = ((window as any).hoardGestures = (window as any).hoardGestures || {});
    known.actions = [...(known.actions || []), ...mine];
    return () => { known.actions = known.actions.filter((a: unknown) => !mine.includes(a as any)); };
  }, []);

  const menu = (
    <div className="h-menu h-suelto g-mas" role="menu" onClick={() => setMore(false)}>
      {all.slice(3).map((p) => <button key={p.path} role="menuitem" className="h-fila g-solo-movil" onClick={() => go(p.path)}><Ionicons name={p.icon} size={16} color="inherit" /><span className="h-crece">{p.name}</span></button>)}
      <button role="menuitem" className="h-fila" onClick={() => go('/profile')}><Ionicons name="person-outline" size={16} color="inherit" /><span className="h-crece">{T('Perfil', 'Profile')}</span></button>
      <button role="menuitem" className="h-fila" onClick={() => go('/history')}><Ionicons name="time-outline" size={16} color="inherit" /><span className="h-crece">{T('Historial', 'History')}</span></button>
      <button role="menuitem" className="h-fila" onClick={() => go('/import')}><Ionicons name="logo-steam" size={16} color="inherit" /><span className="h-crece">{T('Importar de Steam', 'Import from Steam')}</span></button>
      <button role="menuitem" className="h-fila" onClick={() => setTheme(document.documentElement.dataset.theme === 'light' ? 'dark' : 'light')}><Ionicons name="contrast-outline" size={16} color="inherit" /><span className="h-crece">{T('Claro u oscuro', 'Light or dark')}</span></button>
      <button role="menuitem" className="h-fila" onClick={() => void setLanguage(es ? 'en' : 'es')}><Ionicons name="language-outline" size={16} color="inherit" /><span className="h-crece">{es ? 'English' : 'Español'}</span></button>
      <button role="menuitem" className="h-fila" onClick={() => go('/settings')}><Ionicons name="settings-outline" size={16} color="inherit" /><span className="h-crece">{T('Ajustes', 'Settings')}</span></button>
    </div>
  );
  return (
    <div className="h g-app">
      <header className="h-barra h-arriba g-barra">
        <button className="g-marca" onClick={() => go('/')}><i className="h-canal" />GamerHoard</button>
        <nav className="g-sitios" aria-label={T('Secciones', 'Sections')}>
          {all.map((p) => <button key={p.path} aria-current={p === here ? 'page' : undefined} onClick={() => go(p.path)}>{p.name}</button>)}
        </nav>
        <span className="h-crece" />
        <button className="h-btn" aria-expanded={adding} onClick={() => setAdding((v) => !v)}><Ionicons name="add" size={15} color="inherit" />{T('Añadir juego', 'Add game')}</button>
        <button className="h-btn h-btn-0 g-ico" aria-label={T('Notificaciones', 'Notifications')} title={T('Notificaciones', 'Notifications')} onClick={() => go('/notifications')}><Ionicons name="notifications-outline" size={16} color="inherit" />{news ? <b>{news}</b> : null}</button>
        <button className="h-btn h-btn-0 g-ico" aria-label={T('Más', 'More')} title={T('Más', 'More')} aria-expanded={more} onClick={() => setMore((v) => !v)}><Ionicons name="ellipsis-horizontal" size={16} color="inherit" /></button>
      </header>
      {adding ? <AddGame T={T} onClose={() => setAdding(false)} /> : null}
      {more ? <><div className="g-fuera" onClick={() => setMore(false)} />{menu}</> : null}
      <div className="g-cuerpo">{children}</div>
      <nav className="h-barra h-abajo g-abajo" aria-label={T('Secciones', 'Sections')}>
        {all.slice(0, 3).map((p) => <button key={p.path} aria-current={p === here ? 'page' : undefined} onClick={() => go(p.path)}><Ionicons name={p.icon} size={19} color="inherit" />{p.name}</button>)}
        <button aria-expanded={more} aria-current={here && all.indexOf(here) > 2 ? 'page' : undefined} onClick={() => setMore((v) => !v)}><Ionicons name="ellipsis-horizontal" size={19} color="inherit" />{here && all.indexOf(here) > 2 ? here.name : T('Más', 'More')}</button>
      </nav>
    </div>
  );
}

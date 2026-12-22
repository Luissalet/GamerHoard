// The library: what to show at the left, the games in the middle as covers or as a table, the chosen one at the right.
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Ionicons } from '@expo/vector-icons';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useCopilotView } from '../copilotRegistry';
import { FamilyNotice } from '../FamilyRelated';
import { GameActionsModal } from '../GameActionsModal';
import { NextGameModal } from '../NextGameModal';
import { apiGameToRow, GENRES } from '../db/localapiMap';
import { refreshAllQueries, useQuery } from '../useData';
import { loadGames, loadSessions, type Game } from './api';
import { GameSide } from './GameSide';
import { Cover, STATES, arrows, asGame, dayWord, phone, span, stateWord, statesWord, useActions, useSay, type State } from './say';

type Sort = 'recent' | 'az' | 'hours' | 'rating' | 'released';
const plain = (text: string) => text.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').trim();
const OLD: Record<string, State> = { watching: 'playing', not_started: 'backlog', paused: 'paused', finished: 'completed', dropped: 'dropped' };
const NEW = Object.fromEntries(Object.entries(OLD).map(([a, b]) => [b, a]));
const played = (g: Game) => g.lastPlayedAt ?? '';
const SORTS: Record<Sort, (a: Game, b: Game) => number> = {
  recent: (a, b) => (b.lastPlayedAt ?? b.updatedAt).localeCompare(a.lastPlayedAt ?? a.updatedAt),
  az: (a, b) => a.title.localeCompare(b.title), hours: (a, b) => b.playtimeMinutes - a.playtimeMinutes,
  rating: (a, b) => (b.rating ?? 0) - (a.rating ?? 0), released: (a, b) => (b.released ?? '').localeCompare(a.released ?? ''),
};

export function Library() {
  const { T, locale } = useSay(), router = useRouter();
  const params = useLocalSearchParams<{ q?: string; status?: string; genre?: string; fav?: string; sort?: string; family?: string; platform?: string }>();
  const { data: games, error, loading } = useQuery(loadGames, []);
  const { data: sessions } = useQuery(() => loadSessions(500), []);
  const [q, setQ] = useState(''), [state, setState] = useState<State | 'all'>('all'), [genre, setGenre] = useState(''), [platform, setPlatform] = useState(''), [fav, setFav] = useState(false);
  const [sort, setSort] = useState<Sort>('recent');
  const [view, setView] = useState<'covers' | 'table'>(() => { try { return localStorage.getItem('gamer-view') === 'table' ? 'table' : 'covers'; } catch { return 'covers'; } });
  const [picked, setPicked] = useState<string>(), [menu, setMenu] = useState<Game | null>(null), [dice, setDice] = useState(false), [filters, setFilters] = useState(false), [copied, setCopied] = useState('');
  const search = useRef<HTMLInputElement>(null), grid = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (params.q !== undefined) setQ(String(params.q));
    if (params.status) setState(OLD[params.status] ?? (STATES.includes(params.status as State) ? params.status as State : 'all'));
    if (params.genre) setGenre(GENRES[Number(params.genre)] ?? String(params.genre));
    if (params.platform) setPlatform(String(params.platform));
    if (params.fav !== undefined) setFav(params.fav === '1');
    if (params.sort && params.sort in SORTS) setSort(params.sort as Sort);
  }, [params.q, params.status, params.genre, params.fav, params.sort, params.platform]);
  useEffect(() => { try { localStorage.setItem('gamer-view', view); } catch { /* private window */ } }, [view]);
  useEffect(() => {
    const slash = (e: KeyboardEvent) => { if (e.key === '/' && !(e.target as HTMLElement).matches?.('input,textarea,select,[contenteditable]') && search.current?.offsetParent) { e.preventDefault(); search.current.focus(); } };
    document.addEventListener('keydown', slash);
    return () => document.removeEventListener('keydown', slash);
  }, []);

  const all = games ?? [];
  const term = plain(q);
  const match = (g: Game, skip = '') => (!term || plain([g.title, g.studio ?? '', ...g.tags].join(' ')).includes(term)) && (skip === 'state' || state === 'all' || g.state === state)
    && (skip === 'genre' || !genre || g.genres.includes(genre)) && (skip === 'platform' || !platform || g.ownedPlatforms.includes(platform)) && (!fav || g.favorite);
  const rows = useMemo(() => all.filter((g) => match(g)).sort(SORTS[sort]), [games, term, state, genre, platform, fav, sort]); // eslint-disable-line react-hooks/exhaustive-deps
  const groups = useMemo(() => (state === 'all' && view === 'covers' && sort === 'recent' ? STATES.map((s) => ({ state: s as string, games: rows.filter((g) => g.state === s) })).filter((g) => g.games.length) : [{ state: '', games: rows }]), [rows, state, view, sort]);
  const flat = useMemo(() => groups.flatMap((g) => g.games), [groups]);
  const count = (of: (g: Game) => boolean, skip: string) => all.filter((g) => match(g, skip) && of(g)).length;
  const tally = (list: (g: Game) => string[], skip: string) => {
    const seen = new Map<string, number>();
    for (const g of all) if (match(g, skip)) for (const name of list(g)) seen.set(name, (seen.get(name) ?? 0) + 1);
    return [...seen].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
  };
  const chosen = flat.find((g) => g.id === picked) ?? (phone() ? undefined : flat[0]);
  const open = (g: Game) => router.push(`/show/${g.tvdbId}` as any);
  const press = (g: Game) => (phone() ? open(g) : setPicked(g.id));
  const columns = () => (view === 'table' ? 1 : getComputedStyle(grid.current?.querySelector('.g-rejilla') ?? document.body).gridTemplateColumns.split(' ').length);
  const clean = () => { setQ(''); setState('all'); setGenre(''); setPlatform(''); setFav(false); };
  const filtered = !!(q || state !== 'all' || genre || platform || fav);

  const copyLink = async () => {
    const at = new URLSearchParams();
    if (q.trim()) at.set('q', q.trim());
    if (state !== 'all') at.set('status', NEW[state]);
    if (genre) at.set('genre', genre);
    if (platform) at.set('platform', platform);
    if (fav) at.set('fav', '1');
    if (sort !== 'recent') at.set('sort', sort);
    const url = window.location.origin + '/library' + (at.size ? '?' + at : '');
    try { await navigator.clipboard.writeText(url); setCopied('ok'); } catch { setCopied(url); }
    setTimeout(() => setCopied((now) => (now === 'ok' ? '' : now)), 3000);
  };
  useActions([
    { id: 'pick', title: T('Elegir a qué jugar', 'Pick what to play'), keywords: 'azar random dado', when: all.some((g) => ['backlog', 'paused'].includes(g.state)), run: () => setDice(true) },
    { id: 'open', title: T('Abrir la ficha de ', 'Open ') + (chosen?.title ?? ''), when: !!chosen, run: () => chosen && open(chosen) },
    { id: 'more', title: T('Estado, favorito o quitar: ', 'State, favourite or remove: ') + (chosen?.title ?? ''), when: !!chosen, run: () => chosen && setMenu(chosen) },
    { id: 'view', title: view === 'covers' ? T('Ver la biblioteca como tabla', 'Show the library as a table') : T('Ver la biblioteca con portadas', 'Show the library as covers'), run: () => setView(view === 'covers' ? 'table' : 'covers') },
    { id: 'link', title: T('Copiar el enlace de esta búsqueda', 'Copy the link to this search'), run: () => void copyLink() },
  ]);
  useCopilotView('library', {
    view: { tab: 'all', filter: state === 'all' ? 'all' : NEW[state], genre: genre || undefined, platform: platform || undefined, favorites_only: fav || undefined, sort, selected: chosen?.title },
    editor: q.trim() ? { kind: 'search', fields: { query: q } } : undefined, visibleIds: flat.slice(0, 200).map((g) => g.tvdbId),
  }, [flat, state, genre, platform, fav, sort, q, chosen?.id]);

  const Filter = ({ on, name, n, pick }: { on: boolean; name: string; n: number; pick: () => void }) =>
    <button className="h-fila" aria-pressed={on} onClick={() => { pick(); }}><span className="h-crece">{name}</span><small>{n}</small></button>;
  const card = (g: Game) => (
    <button key={g.id} className="g-juego" {...asGame(g)} data-elegida={g === chosen ? '' : undefined} aria-pressed={g === chosen} tabIndex={g === chosen ? 0 : -1} title={g.title}
      onClick={() => press(g)} onDoubleClick={() => open(g)} onContextMenu={(e) => { e.preventDefault(); setMenu(g); }}>
      <Cover game={g} />
      <span className="g-juego-n">{g.title}</span>
      <span className="g-juego-d">{g.playtimeMinutes ? span(g.playtimeMinutes) : stateWord(T, g.state)}{g.rating ? <b>{g.rating}/10</b> : null}{g.favorite ? <Ionicons name="heart" size={11} color="inherit" /> : null}</span>
    </button>
  );
  const Head = ({ id, name, num }: { id: Sort; name: string; num?: boolean }) => <th className={num ? 'h-num' : undefined} aria-sort={sort === id ? (id === 'az' ? 'ascending' : 'descending') : undefined}><button onClick={() => setSort(id)}>{name}</button></th>;

  return (
    <div className="g-tres" data-filtros={filters ? '' : undefined}>
      <aside className="h-lateral h-panel g-filtros">
        <div className="h-rueda">
          <Filter on={state === 'all' && !fav} name={T('Todos', 'All')} n={count(() => true, 'state')} pick={() => { setState('all'); setFav(false); }} />
          {STATES.map((s) => <Filter key={s} on={state === s} name={statesWord(T, s)} n={count((g) => g.state === s, 'state')} pick={() => setState(state === s ? 'all' : s)} />)}
          <Filter on={fav} name={T('Favoritos', 'Favourites')} n={all.filter((g) => g.favorite).length} pick={() => setFav((v) => !v)} />
          {tally((g) => g.ownedPlatforms, 'platform').length ? <h3>{T('Plataforma', 'Platform')}</h3> : null}
          {tally((g) => g.ownedPlatforms, 'platform').map(([name, n]) => <Filter key={name} on={platform === name} name={name} n={n} pick={() => setPlatform(platform === name ? '' : name)} />)}
          {tally((g) => g.genres, 'genre').length ? <h3>{T('Género', 'Genre')}</h3> : null}
          {tally((g) => g.genres, 'genre').map(([name, n]) => <Filter key={name} on={genre === name} name={name} n={n} pick={() => setGenre(genre === name ? '' : name)} />)}
        </div>
        <button className="h-btn h-btn-1 g-solo-movil g-ver" onClick={() => setFilters(false)}>{flat.length === 1 ? T('Ver 1 juego', 'Show 1 game') : T(`Ver ${flat.length} juegos`, `Show ${flat.length} games`)}</button>
      </aside>
      <main className="h-centro">
        <div className="h-herr">
          <button className="h-btn g-solo-movil" aria-expanded={filters} onClick={() => setFilters((v) => !v)}>{T('Filtros', 'Filters')}</button>
          <input ref={search} className="h-campo g-busca" type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder={T('Buscar en la biblioteca', 'Search the library')} aria-label={T('Buscar en la biblioteca', 'Search the library')} />
          {filtered ? <button className="h-btn h-btn-0" onClick={clean}>{T('Quitar filtros', 'Clear filters')}</button> : null}
          <span className="h-crece" />
          <button className="h-btn h-btn-0 g-solo-ancho" onClick={() => setDice(true)}>{T('Elegir a qué jugar', 'Pick what to play')}</button>
          <button className="h-btn h-btn-0 g-ico g-solo-ancho" title={T('Copiar el enlace de esta búsqueda', 'Copy the link to this search')} aria-label={T('Copiar el enlace de esta búsqueda', 'Copy the link to this search')} onClick={() => void copyLink()}><Ionicons name="link-outline" size={16} color="inherit" /></button>
          <select className="h-sel" value={sort} aria-label={T('Orden', 'Order')} onChange={(e) => setSort(e.target.value as Sort)}>
            <option value="recent">{T('Lo último', 'Latest')}</option><option value="az">{T('Título', 'Title')}</option><option value="hours">{T('Horas', 'Hours')}</option><option value="rating">{T('Nota', 'Rating')}</option><option value="released">{T('Lanzamiento', 'Release')}</option>
          </select>
          <div className="h-seg" role="group" aria-label={T('Vista', 'View')}>
            <button aria-pressed={view === 'covers'} onClick={() => setView('covers')}>{T('Portadas', 'Covers')}</button><button aria-pressed={view === 'table'} onClick={() => setView('table')}>{T('Tabla', 'Table')}</button>
          </div>
        </div>
        {copied ? <div className="h-aviso" role="status">{copied === 'ok' ? T('Enlace copiado', 'Link copied') : <input className="h-campo h-crece" readOnly value={copied} onFocus={(e) => e.target.select()} aria-label={T('Enlace', 'Link')} />}</div> : null}
        {params.family === 'missing' ? <FamilyNotice message={T('Ese juego ya no está en la biblioteca', 'That game is no longer in the library')} onBack={() => router.replace('/library' as any)} /> : null}
        <div className="h-rueda" ref={grid} onKeyDown={arrows(flat, chosen, (g) => setPicked(g.id), open, columns)}>
          {error && !games ? <div className="h-vacio"><b>{T('No se ha podido cargar la biblioteca', 'The library could not be loaded')}</b><button className="h-btn" onClick={refreshAllQueries}>{T('Reintentar', 'Retry')}</button></div>
          : loading && !games ? <div className="g-rejilla">{Array.from({ length: 12 }, (_, i) => <span key={i} className="g-tapa h-esq" />)}</div>
          : !all.length ? <div className="h-vacio"><b>{T('Tu biblioteca está vacía', 'Your library is empty')}</b><button className="h-btn h-btn-1" onClick={() => router.push('/import' as any)}>{T('Importar de Steam', 'Import from Steam')}</button><button className="h-btn" onClick={() => router.push('/explore' as any)}>{T('Explorar juegos', 'Explore games')}</button></div>
          : !flat.length ? <div className="h-vacio"><b>{T('Ningún juego con esos filtros', 'No game with those filters')}</b><button className="h-btn" onClick={clean}>{T('Quitar filtros', 'Clear filters')}</button></div>
          : view === 'covers' ? groups.map((group) => (
            <section key={group.state || 'all'} className="g-grupo">
              {group.state ? <h2>{statesWord(T, group.state)} <small>{group.games.length}</small></h2> : null}
              <div className="g-rejilla">{group.games.map(card)}</div>
            </section>
          )) : (
            <table className="h-tabla g-tabla"><thead><tr><Head id="az" name={T('Juego', 'Game')} /><th>{T('Estado', 'State')}</th><Head id="hours" name={T('Jugado', 'Played')} num /><Head id="rating" name={T('Nota', 'Rating')} num /><Head id="recent" name={T('Última vez', 'Last time')} num /><th className="g-solo-ancho">{T('Plataforma', 'Platform')}</th><th className="g-solo-ancho">{T('Estudio', 'Studio')}</th></tr></thead>
              <tbody>{flat.map((g) => (
                <tr key={g.id} {...asGame(g)} data-elegida={g === chosen ? '' : undefined} aria-selected={g === chosen} tabIndex={g === chosen ? 0 : -1} onClick={() => press(g)} onDoubleClick={() => open(g)} onContextMenu={(e) => { e.preventDefault(); setMenu(g); }}>
                  <td><span className="g-celda"><Cover game={g} className="g-mini" /><span>{g.title}</span>{g.favorite ? <Ionicons name="heart" size={11} color="inherit" /> : null}</span></td>
                  <td>{stateWord(T, g.state)}</td><td className="h-num">{g.playtimeMinutes ? span(g.playtimeMinutes) : ''}</td><td className="h-num">{g.rating ?? ''}</td><td className="h-num">{played(g) ? dayWord(T, locale, played(g)) : ''}</td>
                  <td className="g-solo-ancho">{g.ownedPlatforms.join(', ')}</td><td className="g-solo-ancho">{g.studio}</td>
                </tr>
              ))}</tbody></table>
          )}
        </div>
        <footer className="h-estado h-barra h-abajo"><span>{T(`${flat.length} juegos`, `${flat.length} games`)}</span><span>{T(`${Math.round(flat.reduce((n, g) => n + g.playtimeMinutes, 0) / 60).toLocaleString(locale)} horas jugadas`, `${Math.round(flat.reduce((n, g) => n + g.playtimeMinutes, 0) / 60).toLocaleString(locale)} hours played`)}</span></footer>
      </main>
      <aside className="h-inspector h-panel">{chosen ? <GameSide key={chosen.id} game={chosen} sessions={sessions ?? []} /> : null}</aside>
      <GameActionsModal game={menu ? apiGameToRow(menu) : null} onClose={() => setMenu(null)} onChanged={refreshAllQueries} />
      <NextGameModal visible={dice} games={all.map(apiGameToRow)} onClose={() => setDice(false)} onChanged={refreshAllQueries} />
    </div>
  );
}

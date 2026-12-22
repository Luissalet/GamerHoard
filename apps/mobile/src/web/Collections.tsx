// Collections: the lists at the left, the games of the open one in the middle, the chosen game at the right.
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Ionicons } from '@expo/vector-icons';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useCopilotView } from '../copilotRegistry';
import { data as source } from '../db';
import { createCollection, isSharedCollection, loadCollections, publishCollection, request } from '../db/localapi';
import { MemoryPublication } from '../MemoryPublication';
import { refreshAllQueries, useQuery } from '../useData';
import { loadGames, loadSessions, type Game } from './api';
import { GameSide } from './GameSide';
import { Cover, Proposals, arrows, asGame, phone, span, toast, useActions, useProposals, useSay } from './say';

export function Collections({ id }: { id?: number }) {
  const { T } = useSay(), router = useRouter(), root = useRef<HTMLDivElement>(null), grid = useRef<HTMLDivElement>(null);
  const { fav } = useLocalSearchParams<{ fav?: string }>();
  const { data, error, loading } = useQuery(loadCollections, []), { data: games } = useQuery(loadGames, []), { data: sessions } = useQuery(() => loadSessions(500), []), { data: old } = useQuery((d) => d.getLists(), []);
  const [picked, setPicked] = useState<string>(), [name, setName] = useState(''), [title, setTitle] = useState<string>(), [adding, setAdding] = useState(''), [busy, setBusy] = useState(false);
  const lists = data?.collections ?? [], others = (old ?? []).filter((row) => !isSharedCollection(row.id));
  const list = id ? lists.find((row) => row.id === id) : phone() ? undefined : lists[0];
  const uri = list ? 'hoard://gamerhoard/list/' + list.id : undefined;
  useProposals(root, uri, refreshAllQueries);
  useEffect(() => { setPicked(undefined); setTitle(undefined); }, [list?.id]);
  const rows = useMemo(() => (list ? list.gameIds.map((g) => games?.find((one) => one.id === g)).filter((g): g is Game => !!g) : []), [list, games]);
  const rest = useMemo(() => (games ?? []).filter((g) => !list?.gameIds.includes(g.id)).sort((a, b) => a.title.localeCompare(b.title)), [games, list]);
  const chosen = rows.find((g) => g.id === picked) ?? (phone() ? undefined : rows[0]);
  const act = async (run: () => Promise<unknown>) => { setBusy(true); try { await run(); refreshAllQueries(); } catch { toast(T('No se ha podido guardar', 'It could not be saved')); } finally { setBusy(false); } };
  const patch = (body: { title?: string; add?: number[]; remove?: number[] }) => act(() => request('PATCH', '/api/collections/' + list!.id, body));
  const create = (e: React.FormEvent) => { e.preventDefault(); if (name.trim()) void act(async () => { const row = await createCollection(name.trim()); setName(''); router.navigate(`/list/${row.id}` as any); }); };
  const add = () => { const g = rest.find((one) => one.title.toLowerCase() === adding.trim().toLowerCase()); if (g) void patch({ add: [g.tvdbId] }).then(() => { setAdding(''); setPicked(g.id); }); };
  const remove = (g: Game) => void patch({ remove: [g.tvdbId] }).then(() => toast(T('Quitado de la colección', 'Taken out of the collection'), [{ title: T('Deshacer', 'Undo'), run: () => void patch({ add: [g.tvdbId] }) }]));
  const erase = () => { const gone = { title: list!.title, games: rows.map((g) => g.tvdbId) }; void act(() => source.deleteList(list!.id)).then(() => { router.navigate('/collections' as any); toast(T('Colección borrada', 'Collection deleted'), [{ title: T('Deshacer', 'Undo'), run: () => void act(async () => { const row = await createCollection(gone.title, gone.games); router.navigate(`/list/${row.id}` as any); }) }]); }); };
  const open = (g: Game) => router.push(`/show/${g.tvdbId}` as any);
  const columns = () => getComputedStyle(grid.current?.querySelector('.g-rejilla') ?? document.body).gridTemplateColumns.split(' ').length;
  useActions([{ id: 'rename', title: T('Cambiar el nombre de la colección', 'Rename the collection'), when: !!list, run: () => setTitle(list!.title) }]);
  useCopilotView('list', { view: { list_id: list?.id ?? null }, editor: title !== undefined ? { kind: 'list', fields: { name: title } } : name ? { kind: 'list-new', fields: { name } } : undefined }, [list?.id, title, name]);
  return (
    <div className="g-tres g-colec" data-dentro={id ? '' : undefined} data-fav={fav}>
      <aside className="h-lateral h-panel g-filtros"><div className="h-rueda">
        <form className="g-nueva" onSubmit={create}><input className="h-campo" value={name} onChange={(e) => setName(e.target.value)} placeholder={T('Nueva colección', 'New collection')} aria-label={T('Nombre de la colección', 'Name of the collection')} /><button className="h-btn" disabled={busy || !name.trim()}>{T('Crear', 'Create')}</button></form>
        {error && !data ? <div className="h-error">{T('No se han podido cargar', 'They could not be loaded')}</div> : null}
        {lists.map((row) => <button key={row.id} className="h-fila g-lista" data-hoard-thing={'hoard://gamerhoard/list/' + row.id} data-hoard-title={row.title} aria-pressed={row === list} onClick={() => router.navigate(`/list/${row.id}` as any)}>
          <span className="g-pila">{row.gameIds.slice(0, 3).map((g) => { const game = games?.find((one) => one.id === g); return game ? <Cover key={g} game={game} /> : null; })}</span><span className="h-crece">{row.title}</span><small>{row.gameIds.length}</small></button>)}
        {others.length ? <h3>{T('De este navegador', 'From this browser')}</h3> : null}
        {others.map((row) => <button key={row.id} className="h-fila" onClick={() => router.navigate(`/list/${row.id}` as any)}><span className="h-crece">{row.name || T('Sin nombre', 'No name')}</span><small>{row.item_count}</small></button>)}
      </div></aside>
      <main className="h-centro" ref={root} data-proposal-uri={uri}>
        {list ? <>
          <div className="h-herr">
            <button className="h-btn h-btn-0 g-solo-movil" onClick={() => router.navigate('/collections' as any)}>{T('Colecciones', 'Collections')}</button>
            {title !== undefined ? <form className="g-entre" onSubmit={(e) => { e.preventDefault(); if (title.trim() && title.trim() !== list.title) void patch({ title: title.trim() }); setTitle(undefined); }}><input className="h-campo" autoFocus value={title} aria-label={T('Nombre de la colección', 'Name of the collection')} onChange={(e) => setTitle(e.target.value)} onKeyDown={(e) => { if (e.key === 'Escape') setTitle(undefined); }} /><button className="h-btn h-btn-1">{T('Guardar', 'Save')}</button></form>
              : <h1 className="g-mes g-pulsa" data-proposal-path="title" title={T('Cambiar el nombre', 'Rename')} onClick={() => setTitle(list.title)}>{list.title}</h1>}
            <span className="h-crece" />
            <form className="g-entre" onSubmit={(e) => { e.preventDefault(); add(); }}><input className="h-campo" list="g-resto" value={adding} onChange={(e) => setAdding(e.target.value)} placeholder={T('Añadir un juego', 'Add a game')} aria-label={T('Añadir un juego', 'Add a game')} /><datalist id="g-resto">{rest.map((g) => <option key={g.id} value={g.title} />)}</datalist><button className="h-btn" disabled={busy || !rest.some((g) => g.title.toLowerCase() === adding.trim().toLowerCase())}>{T('Añadir', 'Add')}</button></form>
            <button className="h-btn h-btn-0 h-btn-x g-ico" title={T('Borrar la colección', 'Delete the collection')} aria-label={T('Borrar la colección', 'Delete the collection')} disabled={busy} onClick={erase}><Ionicons name="trash-outline" size={15} color="inherit" /></button>
          </div>
          <Proposals uri={uri} />
          <div className="h-rueda" ref={grid} data-proposal-path="games" onKeyDown={arrows(rows, chosen, (g) => setPicked(g.id), open, columns)}>
            {!rows.length ? <div className="h-vacio"><b>{T('Esta colección está vacía', 'This collection is empty')}</b></div> :
            <div className="g-grupo"><div className="g-rejilla">{rows.map((g) => (
              <span key={g.id} className="g-con-x" data-proposal-path={'games/' + encodeURIComponent(g.id)}>
                <button className="g-juego" {...asGame(g)} data-elegida={g === chosen ? '' : undefined} aria-pressed={g === chosen} tabIndex={g === chosen ? 0 : -1} onClick={() => (phone() ? open(g) : setPicked(g.id))} onDoubleClick={() => open(g)}><Cover game={g} /><span className="g-juego-n">{g.title}</span></button>
                <button className="h-btn h-btn-s g-ico g-x" title={T('Quitar de la colección', 'Take out of the collection')} aria-label={T('Quitar ', 'Take out ') + g.title} onClick={() => remove(g)}><Ionicons name="close" size={13} color="inherit" /></button>
              </span>))}</div></div>}
            <div className="g-pie-lista"><MemoryPublication key={list.id} kind="collections" address={uri} publish={(_, requestId) => publishCollection(list.id, requestId)} /></div>
          </div>
          <footer className="h-estado h-barra h-abajo"><span>{T(`${rows.length} juegos`, `${rows.length} games`)}</span><span>{span(rows.reduce((n, g) => n + g.playtimeMinutes, 0))}</span></footer>
        </> : loading ? null : <div className="h-vacio"><b>{id ? T('Esa colección ya no está', 'That collection is no longer there') : T('Elige una colección o crea la primera', 'Choose a collection or create the first')}</b>{id ? <button className="h-btn" onClick={() => router.navigate('/collections' as any)}>{T('Ver las colecciones', 'Show the collections')}</button> : null}</div>}
      </main>
      <aside className="h-inspector h-panel">{chosen ? <GameSide key={chosen.id} game={chosen} sessions={sessions ?? []} /> : null}</aside>
    </div>
  );
}

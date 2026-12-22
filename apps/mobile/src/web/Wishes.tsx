// The wishlist as a table with its target prices, the wish to correct beside it, and the orders being followed.
import React, { useEffect, useMemo, useState } from 'react';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { changeGameWish, loadWishlist, type WishItem } from '../db/localapi';
import { refreshAllQueries, useQuery } from '../useData';
import { WishEditor } from '../WishEditor';
import { loadGames } from './api';
import { Cover, Proposals, arrows, asGame, phone, useActions, useProposals, useSay } from './say';

const host = (url: string) => { try { return new URL(url).hostname.replace(/^www\./, ''); } catch { return url; } };

function Side({ item, onBack }: { item: WishItem; onBack: () => void }) {
  const { T } = useSay(), router = useRouter(), root = React.useRef<HTMLDivElement>(null);
  const game = { id: item.gameId, title: item.title, coverUrl: item.coverUrl }, uri = 'hoard://gamerhoard/game/' + encodeURIComponent(item.gameId);
  useProposals(root, uri, refreshAllQueries);
  return (
    <div className="h-rueda g-ficha" ref={root} data-proposal-uri={uri}>
      <button className="h-btn h-btn-0 g-volver" onClick={onBack}>{T('Volver', 'Back')}</button>
      <button className="g-ficha-tapa" {...asGame(game)} aria-label={T('Abrir la ficha', 'Open the game')} onClick={() => router.push(`/show/${item.tvdbId}` as any)}><Cover game={game} /></button>
      <div className="g-ficha-cab"><h2>{item.title}</h2></div>
      <Proposals uri={uri} />
      <div className="g-acciones">{item.wish.url ? <a className="h-btn" href={item.wish.url} target="_blank" rel="noreferrer">{T('Abrir la tienda', 'Open the store')}</a> : null}<button className="h-btn h-btn-0" onClick={() => router.push({ pathname: '/show/[id]', params: { id: String(item.tvdbId), section: 'wishlist' } })}>{T('Abrir ficha', 'Open game')}</button></div>
      <div className="g-parte g-suelta" data-proposal-path="wish"><WishEditor gameId={item.tvdbId} /></div>
    </div>
  );
}

export function Wishes({ orders }: { orders: React.ReactNode }) {
  const { T, locale } = useSay(), router = useRouter(), { view, order } = useLocalSearchParams<{ view?: string; order?: string }>();
  const { data, error, loading } = useQuery(loadWishlist, []), { data: games } = useQuery(loadGames, []);
  const [picked, setPicked] = useState<string>(), [adding, setAdding] = useState(''), [busy, setBusy] = useState(false);
  const rows = data?.items ?? [], chosen = rows.find((r) => r.gameId === picked) ?? (phone() ? undefined : rows[0]);
  const price = (row: WishItem) => (row.wish.targetPrice === null ? '' : new Intl.NumberFormat(locale, { style: 'currency', currency: row.wish.currency || 'EUR' }).format(row.wish.targetPrice));
  const others = useMemo(() => (games ?? []).filter((g) => !rows.some((r) => r.gameId === g.id)).sort((a, b) => a.title.localeCompare(b.title)), [games, data]); // eslint-disable-line react-hooks/exhaustive-deps
  const purchases = view === 'purchases';
  const add = async () => {
    const game = others.find((g) => g.title.toLowerCase() === adding.trim().toLowerCase());
    if (!game) return;
    setBusy(true);
    try { await changeGameWish(game.tvdbId, { targetPrice: null, currency: 'EUR', url: '' }); setAdding(''); setPicked(game.id); refreshAllQueries(); } finally { setBusy(false); }
  };
  useEffect(() => { if (order && !purchases) router.setParams({ view: 'purchases' }); }, [order]); // eslint-disable-line react-hooks/exhaustive-deps
  useActions([{ id: 'orders', title: purchases ? T('Ver los deseos', 'Show the wishlist') : T('Ver los pedidos', 'Show the orders'), run: () => router.setParams({ view: purchases ? '' : 'purchases', order: '' }) }]);
  const tabs = <div className="h-seg" role="group" aria-label={T('Qué enseñar', 'What to show')}><button aria-pressed={!purchases} onClick={() => router.setParams({ view: '', order: '' })}>{T('Deseos', 'Wishes')}</button><button aria-pressed={purchases} onClick={() => router.setParams({ view: 'purchases', order: '' })}>{T('Pedidos', 'Orders')}</button></div>;
  if (purchases) return <div className="h-centro"><div className="h-herr">{tabs}{order ? <button className="h-btn h-btn-0" onClick={() => router.setParams({ order: '' })}>{T('Todos los pedidos', 'All orders')}</button> : null}</div><div className="h-rueda g-hoja">{orders}</div></div>;
  return (
    <div className="g-dos" data-detalle={picked && phone() && chosen ? '' : undefined}>
      <main className="h-centro">
        <div className="h-herr">{tabs}<span className="h-crece" />
          <form className="g-entre" onSubmit={(e) => { e.preventDefault(); void add(); }}><input className="h-campo" list="g-otros" value={adding} onChange={(e) => setAdding(e.target.value)} placeholder={T('Añadir un juego de la biblioteca', 'Add a game from the library')} aria-label={T('Añadir un juego de la biblioteca', 'Add a game from the library')} /><datalist id="g-otros">{others.map((g) => <option key={g.id} value={g.title} />)}</datalist>
            <button className="h-btn" disabled={busy || !others.some((g) => g.title.toLowerCase() === adding.trim().toLowerCase())}>{T('Añadir', 'Add')}</button></form></div>
        <div className="h-rueda" onKeyDown={arrows(rows, chosen, (r) => setPicked(r.gameId), (r) => router.push(`/show/${r.tvdbId}` as any))}>
          {error && !data ? <div className="h-vacio"><b>{T('No se ha podido cargar la lista', 'The list could not be loaded')}</b><button className="h-btn" onClick={refreshAllQueries}>{T('Reintentar', 'Retry')}</button></div>
          : !rows.length && !loading ? <div className="h-vacio"><b>{T('Ningún deseo todavía', 'No wishes yet')}</b></div>
          : <table className="h-tabla g-tabla"><thead><tr><th>{T('Juego', 'Game')}</th><th className="h-num">{T('Precio que buscas', 'Price you want')}</th><th className="g-solo-ancho">{T('Tienda', 'Store')}</th><th className="g-solo-ancho">{T('Vigilancia', 'Watch')}</th></tr></thead><tbody>
            {rows.map((r) => <tr key={r.gameId} {...asGame({ id: r.gameId, title: r.title })} data-elegida={r === chosen ? '' : undefined} aria-selected={r === chosen} tabIndex={r === chosen ? 0 : -1} onClick={() => setPicked(r.gameId)} onDoubleClick={() => router.push(`/show/${r.tvdbId}` as any)}>
              <td><span className="g-celda"><Cover game={r} className="g-mini" /><span>{r.title}{r.wish.url ? <small className="g-bajo">{host(r.wish.url)}</small> : null}</span></span></td><td className="h-num">{price(r)}</td><td className="g-solo-ancho">{r.wish.url ? host(r.wish.url) : ''}</td><td className="g-solo-ancho">{r.wish.watchId ? T('Vigilada', 'Watched') : ''}</td></tr>)}
          </tbody></table>}
        </div>
        {rows.length ? <footer className="h-estado h-barra h-abajo"><span>{T(`${rows.length} deseos`, `${rows.length} wishes`)}</span></footer> : null}
      </main>
      <aside className="h-inspector h-panel">{chosen ? <Side key={chosen.gameId} item={chosen} onBack={() => setPicked(undefined)} /> : null}</aside>
    </div>
  );
}

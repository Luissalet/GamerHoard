// The page of one game: its picture and facts at the left, what is done with it in the middle, with a jump to each part.
import React, { useRef, useState } from 'react';
import { Ionicons } from '@expo/vector-icons';
import { FamilyArrival } from '../FamilyRelated';
import { refreshAllQueries } from '../useData';
import { useTimers } from './api';
import { Clock, QueueButton, Rating, StatePick } from './GameSide';
import { Cover, Proposals, span, toast, useActions, useProposals, useSay } from './say';

export type Part = { id: string; name: string; testid?: string; path?: string; panel?: React.RefObject<any>; body: React.ReactNode };
export function GamePage(p: {
  id: number; uri: string; title: string; cover: string | null; state: string; favorite: boolean; rating: number | null; minutes: number; inLibrary: boolean; arrived?: boolean; meta?: React.ReactNode;
  onState: (state: string) => void; onFavorite: () => void; onRating: (value: number | null) => void; onCover: () => void; onLibrary: () => void; onBack: () => void; onReload: () => void;
  parts: Part[]; side?: React.ReactNode; over?: React.ReactNode;
}) {
  const { T } = useSay(), root = useRef<HTMLDivElement>(null), [asking, setAsking] = useState(false), { timers, start } = useTimers();
  const timer = timers.find((row) => row.id === p.id);
  useProposals(root, p.uri, () => { p.onReload(); refreshAllQueries(); });
  const jump = (id: string) => root.current?.querySelector<HTMLElement>(`[data-parte="${id}"]`)?.scrollIntoView({ block: 'start', behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth' });
  const share = async () => { try { await navigator.clipboard.writeText(p.uri); toast(T('Dirección copiada', 'Address copied')); } catch { toast(p.uri); } };
  const jumps = p.parts.filter((part) => part.name);
  useActions([
    { id: 'play', title: T('Empezar el cronómetro de ', 'Start the timer of ') + p.title, when: p.inLibrary && !timer, run: () => void start(p.id) },
    { id: 'fav', title: p.favorite ? T('Quitar de favoritos', 'Remove from favourites') : T('Poner en favoritos', 'Add to favourites'), run: p.onFavorite },
    ...jumps.map((part) => ({ id: 'j-' + part.id, title: T('Ir a ', 'Go to ') + part.name.toLowerCase(), run: () => jump(part.id) })),
  ]);
  return (
    <div className="h-centro g-pagina" ref={root} data-proposal-uri={p.uri} data-hoard-thing={p.uri} data-hoard-type="game" data-hoard-title={p.title}>
      <div className="h-herr g-pagina-h">
        <button className="h-btn h-btn-0 g-ico" aria-label={T('Volver', 'Back')} title={T('Volver', 'Back')} onClick={p.onBack}><Ionicons name="chevron-back" size={16} color="inherit" /></button>
        <FamilyArrival active={!!p.arrived} title={p.title}><h1 className="g-mes">{p.title}</h1></FamilyArrival>
        <span className="h-crece" />
        <button className="h-btn h-btn-0 g-ico" aria-pressed={p.favorite} data-proposal-path="favorite" aria-label={T('Favorito', 'Favourite')} title={T('Favorito', 'Favourite')} onClick={p.onFavorite}><Ionicons name={p.favorite ? 'heart' : 'heart-outline'} size={16} color="inherit" /></button>
        <button className="h-btn h-btn-0 g-ico" aria-label={T('Copiar la dirección', 'Copy the address')} title={T('Copiar la dirección', 'Copy the address')} onClick={() => void share()}><Ionicons name="link-outline" size={16} color="inherit" /></button>
        {p.inLibrary ? <button className="h-btn h-btn-0 h-btn-x g-ico" aria-label={T('Quitar de la biblioteca', 'Remove from the library')} title={T('Quitar de la biblioteca', 'Remove from the library')} onClick={() => setAsking(true)}><Ionicons name="trash-outline" size={15} color="inherit" /></button> : null}
      </div>
      <Proposals uri={p.uri} />
      <div className="h-rueda g-pagina-r">
        <aside className="g-pagina-l">
          <div className="g-pagina-c">
            <button className="g-ficha-tapa" data-proposal-path="coverUrl" onClick={p.onCover} aria-label={T('Cambiar la portada', 'Change the cover')} title={T('Cambiar la portada', 'Change the cover')}><Cover game={{ title: p.title, coverUrl: p.cover }} /></button>
            <div className="g-pagina-d">
              {p.meta}
              {p.inLibrary ? <div className="g-dato"><span data-proposal-path="playtimeMinutes">{p.minutes ? T(`${span(p.minutes)} jugadas`, `${span(p.minutes)} played`) : T('Sin jugar', 'Not played')}</span></div> : null}
            </div>
          </div>
          <div className="g-pagina-a">
            <StatePick value={p.inLibrary ? p.state : ''} onChange={p.onState} />
            <div data-proposal-path="rating"><Rating value={p.rating} onChange={p.onRating} /></div>
            <div className="g-acciones">{!p.inLibrary ? <button className="h-btn h-btn-1" onClick={p.onLibrary}>{T('Añadir a la biblioteca', 'Add to the library')}</button> : <>
              {timer ? <><Clock row={timer} /><button className="h-btn h-btn-1" onClick={() => jump('sessions')}>{T('Guardar la partida', 'Save the session')}</button></>
                : <button className="h-btn h-btn-1" onClick={() => void start(p.id)}><Ionicons name="play" size={13} color="inherit" />{T('Jugar', 'Play')}</button>}
              <QueueButton id={p.id} /></>}</div>
          </div>
          {jumps.length > 1 ? <nav className="g-saltos" aria-label={T('Partes de la ficha', 'Parts of the page')}>{jumps.map((part) => <button key={part.id} className="h-btn h-btn-0" onClick={() => jump(part.id)}>{part.name}</button>)}</nav> : null}
          {p.side ? <div className="g-lado">{p.side}</div> : null}
        </aside>
        <div className="g-pagina-m">{p.parts.map((part) => <section key={part.id} ref={part.panel} tabIndex={-1} className="g-parte" data-parte={part.id} data-testid={part.testid} data-proposal-path={part.path}>{part.body}</section>)}</div>
      </div>
      {p.over}
      {asking ? <><div className="h-velo" onClick={() => setAsking(false)} /><div className="h-dialogo h-suelto" role="dialog" aria-modal="true" aria-label={T('Quitar de la biblioteca', 'Remove from the library')} onKeyDown={(e) => { if (e.key === 'Escape') setAsking(false); }}>
        <h2>{T(`¿Quitar «${p.title}»?`, `Remove “${p.title}”?`)}</h2>{T('Se borran sus partidas, notas y objetivos.', 'Its sessions, notes and goals are deleted.')}
        <div className="h-pie"><button className="h-btn" autoFocus onClick={() => setAsking(false)}>{T('Cancelar', 'Cancel')}</button><button className="h-btn h-btn-x h-lleno" onClick={() => { setAsking(false); p.onLibrary(); }}>{T('Quitar', 'Remove')}</button></div>
      </div></> : null}
    </div>
  );
}

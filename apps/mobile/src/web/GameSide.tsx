// What a game shows beside a list: its picture, where it stands, the rating, the last times it was played and the timer.
import React, { useEffect, useState } from 'react';
import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { loadPlayQueue, changePlayQueue } from '../db/localapi';
import { elapsedMs, formatElapsed } from '../sessionTimer';
import { useQuery } from '../useData';
import { patchGame, useTimers, type Game, type Running, type Session } from './api';
import { Cover, Proposals, STATES, asGame, dayWord, hourOf, span, stateWord, toast, uriOf, useProposals, useSay } from './say';

/** Ten halves of five stars. Pressing the current value clears it. */
export function Rating({ value, onChange }: { value: number | null; onChange: (value: number | null) => void }) {
  const { T } = useSay();
  const [over, setOver] = useState(0);
  const shown = over || value || 0;
  return (
    <span className="g-nota" onMouseLeave={() => setOver(0)}>
      {[1, 2, 3, 4, 5].map((star) => (
        <span key={star} className="g-estrella" data-llena={shown >= star * 2 ? '' : shown === star * 2 - 1 ? 'media' : undefined}>
          <svg viewBox="0 0 20 20" width="20" height="20" aria-hidden="true"><path d="M10 1.8l2.5 5.3 5.7.8-4.1 4 1 5.8-5.1-2.8-5.1 2.8 1-5.8-4.1-4 5.7-.8z" /></svg>
          {[star * 2 - 1, star * 2].map((n) => <button key={n} type="button" aria-label={T(`${n} de 10`, `${n} out of 10`)} aria-pressed={value === n} onMouseEnter={() => setOver(n)} onFocus={() => setOver(n)} onBlur={() => setOver(0)} onClick={() => onChange(value === n ? null : n)} />)}
        </span>
      ))}
      <b className="g-num">{shown ? shown + '/10' : T('Sin nota', 'Not rated')}</b>
    </span>
  );
}

export function StatePick({ value, onChange }: { value: string; onChange: (state: string) => void }) {
  const { T } = useSay();
  return (
    <div className="h-seg g-estados" role="group" aria-label={T('Estado', 'State')} data-proposal-path="state">
      {STATES.map((state) => <button key={state} type="button" aria-pressed={value === state} onClick={() => value !== state && onChange(state)}>{stateWord(T, state)}</button>)}
    </div>
  );
}

export function Clock({ row }: { row: Running }) {
  const [now, setNow] = useState(Date.now);
  useEffect(() => { if (row.timer.runningSince === null) return; const id = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(id); }, [row.timer.runningSince]);
  return <b className="g-num g-reloj" data-corre={row.timer.runningSince === null ? undefined : ''}>{formatElapsed(elapsedMs(row.timer, now))}</b>;
}

/** The timer of one game: start it, and once it runs, pause, save as a session or drop it. */
export function TimerButtons({ id, main = false }: { id: number; main?: boolean }) {
  const { T } = useSay(), router = useRouter(), { timers, start, toggle, drop, save } = useTimers();
  const [busy, setBusy] = useState(false);
  const row = timers.find((one) => one.id === id);
  const act = (run: () => Promise<unknown>) => async (e: React.MouseEvent) => {
    e.stopPropagation(); setBusy(true);
    try { await run(); } catch { toast(T('No se ha podido guardar. El tiempo sigue aquí.', 'It could not be saved. The time is still here.')); } finally { setBusy(false); }
  };
  if (!row) return <button className={'h-btn' + (main ? ' h-btn-1' : '')} disabled={busy} onClick={act(() => start(id))}><Ionicons name="play" size={13} color="inherit" />{T('Jugar', 'Play')}</button>;
  const running = row.timer.runningSince !== null;
  return (
    <span className="g-crono">
      <Clock row={row} />
      <button className="h-btn" disabled={busy} onClick={act(() => toggle(row))}>{running ? T('Pausar', 'Pause') : T('Seguir', 'Resume')}</button>
      <button className="h-btn h-btn-1" disabled={busy} onClick={act(async () => {
        const session = await save(row);
        toast(T('Partida guardada', 'Session saved'), [{ title: T('Poner un apunte', 'Add a note'), run: () => router.push({ pathname: '/journal', params: { game: String(id), session } }) }]);
      })}>{T('Guardar', 'Save')}</button>
      {running ? null : <button className="h-btn h-btn-0" disabled={busy} onClick={act(() => drop(row))}>{T('Descartar', 'Discard')}</button>}
    </span>
  );
}

export function QueueButton({ id }: { id: number }) {
  const { T } = useSay();
  const [turn, setTurn] = useState(0), [busy, setBusy] = useState(false);
  const { data } = useQuery(loadPlayQueue, [turn]);
  const inside = data?.queue.some((game) => game.tvdbId === id);
  return <button className="h-btn h-btn-0" aria-pressed={!!inside} disabled={busy || !data} onClick={async () => { setBusy(true); try { await changePlayQueue(id, inside ? 'remove' : 'add'); setTurn((n) => n + 1); } finally { setBusy(false); } }}>
    {inside ? T('Quitar de próximas', 'Take out of up next') : T('Poner en próximas', 'Put in up next')}</button>;
}

export function GameSide({ game, sessions, onClose }: { game: Game; sessions: Session[]; onClose?: () => void }) {
  const { T, locale } = useSay(), router = useRouter();
  const root = React.useRef<HTMLDivElement>(null);
  const [notes, setNotes] = useState(game.notes);
  useEffect(() => setNotes(game.notes), [game.id, game.notes]);
  useProposals(root, uriOf(game), () => { /* the lists listen for changes themselves */ });
  const last = sessions.filter((row) => row.gameId === game.id).slice(0, 6);
  const patch = (body: Partial<Game>) => void patchGame(game.tvdbId, body).catch(() => toast(T('No se ha podido guardar', 'It could not be saved')));
  const open = (section?: string) => router.push({ pathname: '/show/[id]', params: { id: String(game.tvdbId), ...(section ? { section } : {}) } });
  return (
    <div className="h-rueda g-ficha" ref={root} data-proposal-uri={uriOf(game)}>
      {onClose ? <button className="h-btn h-btn-0 g-volver" onClick={onClose}>{T('Volver', 'Back')}</button> : null}
      <button className="g-ficha-tapa" {...asGame(game)} onClick={() => open()} aria-label={T('Abrir la ficha', 'Open the game')} data-proposal-path="coverUrl"><Cover game={game} /></button>
      <div className="g-ficha-cab">
        <h2>{game.title}</h2>
        <button className="h-btn h-btn-0 g-ico" aria-pressed={game.favorite} data-proposal-path="favorite" aria-label={T('Favorito', 'Favourite')} title={T('Favorito', 'Favourite')} onClick={() => patch({ favorite: !game.favorite })}><Ionicons name={game.favorite ? 'heart' : 'heart-outline'} size={16} color="inherit" /></button>
      </div>
      {game.studio || game.released ? <div className="g-dato">{[game.studio, game.released?.slice(0, 4)].filter(Boolean).join(', ')}</div> : null}
      <Proposals uri={uriOf(game)} />
      <div className="g-acciones"><TimerButtons id={game.tvdbId} main /><button className="h-btn" onClick={() => open()}>{T('Abrir ficha', 'Open game')}</button><QueueButton id={game.tvdbId} /></div>
      <StatePick value={game.state} onChange={(state) => patch({ state })} />
      <div data-proposal-path="rating"><Rating value={game.rating} onChange={(rating) => patch({ rating })} /></div>
      <dl className="g-datos">
        <dt>{T('Jugado', 'Played')}</dt><dd data-proposal-path="playtimeMinutes">{game.playtimeMinutes ? span(game.playtimeMinutes) : T('Nada todavía', 'Nothing yet')}</dd>
        {game.ownedPlatforms.length ? <><dt>{T('Lo tienes en', 'You own it on')}</dt><dd data-proposal-path="ownedPlatforms">{game.ownedPlatforms.join(', ')}</dd></> : null}
        {game.genres.length ? <><dt>{T('Género', 'Genre')}</dt><dd data-proposal-path="genres">{game.genres.join(', ')}</dd></> : null}
        {game.dlcs.length || game.dlcTotal ? <><dt>{T('Extras', 'Extras')}</dt><dd>{game.dlcs.filter((d) => d.completed).length} {T('de', 'of')} {Math.max(game.dlcTotal ?? 0, game.dlcs.length)}</dd></> : null}
      </dl>
      <h3>{T('Notas', 'Notes')}</h3>
      <textarea className="h-campo g-notas" data-proposal-path="notes" rows={Math.min(8, Math.max(2, notes.split('\n').length))} value={notes} placeholder={T('Dónde te quedaste, qué probar', 'Where you left it, what to try')} aria-label={T('Notas', 'Notes')} onChange={(e) => setNotes(e.target.value)} onBlur={() => { if (notes !== game.notes) patch({ notes }); }} />
      <h3>{T('Últimas partidas', 'Last sessions')}<button className="h-btn h-btn-0 h-btn-s" onClick={() => open('sessions')}>{T('Anotar una', 'Log one')}</button></h3>
      {last.length ? last.map((row) => (
        <button key={row.sessionId} className="g-vez" data-proposal-path={'sessions/' + encodeURIComponent(row.sessionId)} onClick={() => router.push({ pathname: '/journal', params: { session: row.sessionId, game: row.gameId } })}>
          <span>{dayWord(T, locale, row.playedAt)}</span><span className="g-num">{hourOf(row.playedAt)}</span><b className="g-num">{span(row.minutes)}</b>{row.notes ? <em>{row.notes}</em> : null}
        </button>
      )) : <div className="g-dato">{T('Ninguna anotada', 'None logged')}</div>}
    </div>
  );
}

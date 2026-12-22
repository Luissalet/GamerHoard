// Today: what is being played and where it was left, what is booked and what comes next.
import React, { useEffect, useMemo, useState } from 'react';
import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { useCopilotView } from '../copilotRegistry';
import { changePlayQueue, loadPlayQueue, loadPurchaseAttention, loadWhereLeftGames, type QueueAction } from '../db/localapi';
import { apiGameToRow } from '../db/localapiMap';
import { NextGameModal } from '../NextGameModal';
import { PendingFamilySends } from '../PendingFamilySends';
import { ReservationDestinationLink } from '../ReservationDestinationLink';
import { refreshAllQueries, useQuery } from '../useData';
import { loadGames, loadSessions, useTimers, type Game, type Session } from './api';
import { TimerButtons } from './GameSide';
import { Cover, arrows, asGame, atNoon, dayOf, dayWord, hourOf, span, useActions, useSay } from './say';

const DAY = 86_400_000;
/** The last weeks, one column for each day: how long and what. */
export function Weeks({ sessions, days = 35, onDay }: { sessions: Session[]; days?: number; onDay: (day: string) => void }) {
  const { T, locale } = useSay();
  const today = atNoon(dayOf(new Date())).getTime();
  const list = Array.from({ length: days }, (_, i) => dayOf(new Date(today - (days - 1 - i) * DAY)));
  const by = new Map<string, Session[]>();
  for (const row of sessions) { const day = dayOf(row.playedAt); by.set(day, [...(by.get(day) ?? []), row]); }
  const total = (day: string) => (by.get(day) ?? []).reduce((n, row) => n + row.minutes, 0), top = Math.max(60, ...list.map(total));
  return (
    <div className="g-semanas" role="group" aria-label={T('Tiempo de cada día', 'Time of each day')}>
      {list.map((day) => {
        const minutes = total(day), date = atNoon(day), names = [...new Set((by.get(day) ?? []).map((row) => row.title))].join(', ');
        return (
          <button key={day} data-lunes={date.getDay() === 1 ? '' : undefined} data-hoy={day === list[days - 1] ? '' : undefined} disabled={!minutes} onClick={() => onDay(day)}
            title={dayWord(T, locale, date) + (minutes ? ': ' + span(minutes) + ', ' + names : '')} aria-label={dayWord(T, locale, date) + ', ' + (minutes ? span(minutes) : T('nada', 'nothing'))}>
            <i style={{ height: minutes ? Math.max(4, (minutes / top) * 100) + '%' : 0 }} />{date.getDay() === 1 ? <span>{new Intl.DateTimeFormat(locale, { day: 'numeric', month: 'short' }).format(date)}</span> : null}
          </button>
        );
      })}
    </div>
  );
}

function Queue({ T }: { T: (es: string, en: string) => string }) {
  const router = useRouter();
  const [turn, setTurn] = useState(0), [busy, setBusy] = useState(false), [failed, setFailed] = useState(false);
  const { data, error } = useQuery(loadPlayQueue, [turn]);
  const queue = data?.queue ?? [];
  const change = async (id: number, action: QueueAction) => {
    setBusy(true); setFailed(false);
    try { await changePlayQueue(id, action); setTurn((n) => n + 1); refreshAllQueries(); return true; } catch { setFailed(true); return false; } finally { setBusy(false); }
  };
  return (
    <section>
      <h2>{T('Próximas partidas', 'Up next')}{queue.length ? <button className="h-btn h-btn-0 h-btn-s" disabled={busy} onClick={async () => { const id = queue[0].tvdbId; if (await change(id, 'start')) router.push({ pathname: '/show/[id]', params: { id: String(id), section: 'sessions' } }); }}>{T('Empezar el primero', 'Start the first')}</button> : null}</h2>
      {error || failed ? <div className="h-error" role="alert">{failed ? T('No se ha podido cambiar el orden', 'The order could not be changed') : T('No se han podido cargar', 'They could not be loaded')}</div> : null}
      {!queue.length && !error ? <div className="g-dato">{T('Pon aquí lo siguiente desde la ficha de un juego', 'Put the next one here from the page of a game')}</div> : null}
      {queue.map((game, i) => (
        <div key={game.id} className="g-cola" {...asGame(game)}>
          <button className="g-celda h-crece" onClick={() => router.push(`/show/${game.tvdbId}` as any)}><Cover game={game} className="g-mini" /><span>{game.title}</span></button>
          {([['up', 'chevron-up', T('Subir', 'Move up'), i === 0], ['down', 'chevron-down', T('Bajar', 'Move down'), i === queue.length - 1], ['remove', 'close', T('Quitar', 'Remove'), false]] as const).map(([action, icon, name, off]) => (
            <button key={action} className="h-btn h-btn-0 h-btn-s g-ico" disabled={busy || off} title={name} aria-label={name + ' ' + game.title} onClick={() => void change(game.tvdbId, action)}><Ionicons name={icon} size={14} color="inherit" /></button>
          ))}
        </div>
      ))}
    </section>
  );
}

function Agenda({ games, T, locale }: { games: Game[]; T: (es: string, en: string) => string; locale: string }) {
  const router = useRouter();
  const rows = games.flatMap((game) => (apiGameToRow(game).scheduledPlans ?? []).map((plan) => ({ ...plan, game })))
    .filter((plan) => Date.parse(plan.start) + plan.minutes * 60_000 > Date.now()).sort((a, b) => a.start.localeCompare(b.start));
  return (
    <section>
      <h2>{T('Programadas', 'Booked')}</h2>
      {rows.length ? rows.map((row) => (
        <div key={row.game.id + row.key} className="g-cita" {...asGame(row.game)}>
          <button className="g-cita-q" onClick={() => router.push({ pathname: '/show/[id]', params: { id: String(row.game.tvdbId), section: 'plan', reservation: row.key } })}>
            <span className="g-cita-c">{dayWord(T, locale, row.start)}<b className="g-num">{hourOf(row.start)}</b></span><span className="g-cita-t">{row.game.title}<small>{span(row.minutes)}</small></span>
          </button>
          <button className="h-btn h-btn-0 h-btn-s" onClick={() => router.push({ pathname: '/show/[id]', params: { id: String(row.game.tvdbId), section: 'sessions', reservation: row.key, ...(row.sessionId ? {} : { plan: row.key }) } })}>{T('Cronómetro', 'Timer')}</button>
          {row.appointment || row.prepared ? <div className="g-cita-e">{row.appointment ? <ReservationDestinationLink destination={row.appointment} title={row.game.title} action="agenda" /> : null}{row.prepared ? <ReservationDestinationLink destination={row.prepared} title={row.game.title} /> : null}</div> : null}
        </div>
      )) : <div className="g-dato">{T('Nada programado', 'Nothing booked')}</div>}
    </section>
  );
}

export function Today() {
  const { T, locale, es } = useSay(), router = useRouter(), { timers } = useTimers();
  const { data: games, error, loading } = useQuery(loadGames, []), { data: sessions } = useQuery(() => loadSessions(500), []), { data: orders } = useQuery(loadPurchaseAttention, []);
  const { data: left } = useQuery(() => loadWhereLeftGames().catch(() => ({ games: [] })), []);
  const [dice, setDice] = useState(false), [picked, setPicked] = useState<string>();
  const all = games ?? [], played = sessions ?? [];
  const lastOf = useMemo(() => { const map = new Map<string, Session>(); for (const row of played) if (!map.has(row.gameId)) map.set(row.gameId, row); return map; }, [sessions]); // eslint-disable-line react-hooks/exhaustive-deps
  const noted = useMemo(() => { const map = new Map<string, Session>(); for (const row of played) if (row.notes && !map.has(row.gameId)) map.set(row.gameId, row); return map; }, [sessions]); // eslint-disable-line react-hooks/exhaustive-deps
  const when = (g: Game) => lastOf.get(g.id)?.playedAt ?? g.lastPlayedAt ?? '';
  const running = new Set(timers.map((row) => row.id));
  const leftAt = new Map((left?.games ?? []).map((row) => [row.gameId, row]));
  const live = (g: Game) => running.has(g.tvdbId) || !!leftAt.get(g.id)?.live;
  const playing = all.filter((g) => g.state === 'playing' || live(g) || leftAt.has(g.id)).sort((a, b) => Number(live(b)) - Number(live(a)) || when(b).localeCompare(when(a)));
  const almost = all.filter((g) => { const total = Math.max(g.dlcTotal ?? 0, g.dlcs.length), done = g.dlcs.filter((d) => d.completed).length; return g.state !== 'completed' && total > 0 && done > 0 && done < total; });
  const added = [...all].sort((a, b) => b.addedAt.localeCompare(a.addedAt)).slice(0, 14);
  const waiting = all.filter((g) => ['backlog', 'paused'].includes(g.state)).length;
  const week = played.filter((row) => Date.now() - Date.parse(row.playedAt) < 7 * DAY), minutes = week.reduce((n, row) => n + row.minutes, 0);
  const open = (g: Game) => router.push(`/show/${g.tvdbId}` as any);
  const chosen = playing.find((g) => g.id === picked) ?? playing[0];
  useActions([
    { id: 'pick', title: T('Elegir a qué jugar', 'Pick what to play'), keywords: 'azar random dado', when: waiting > 0, run: () => setDice(true) },
    { id: 'journal', title: T('Abrir el diario', 'Open the journal'), run: () => router.navigate('/journal' as any) },
  ]);
  useCopilotView('library', { view: { tab: 'home' }, visibleIds: [...new Set([...playing, ...added].map((g) => g.tvdbId))] }, [games]);

  if (error && !games) return <div className="h-vacio"><b>{T('No se ha podido cargar la biblioteca', 'The library could not be loaded')}</b><button className="h-btn" onClick={refreshAllQueries}>{T('Reintentar', 'Retry')}</button></div>;
  if (!loading && !all.length) return <div className="h-vacio"><b>{T('Tu biblioteca está vacía', 'Your library is empty')}</b><button className="h-btn h-btn-1" onClick={() => router.push('/import' as any)}>{T('Importar de Steam', 'Import from Steam')}</button><button className="h-btn" onClick={() => router.push('/explore' as any)}>{T('Explorar juegos', 'Explore games')}</button></div>;
  return (
    <div className="g-hoy">
      <main className="h-rueda g-hoy-m">
        <section onKeyDown={arrows(playing, chosen, (g) => setPicked(g.id), open)}>
          <h2>{T('Jugando', 'Playing')}{waiting ? <button className="h-btn h-btn-0 h-btn-s" onClick={() => setDice(true)}>{T('Elegir otro', 'Pick another')}</button> : null}</h2>
          {!playing.length && games ? <div className="g-dato">{T('Nada en marcha ahora', 'Nothing in progress now')}</div> : null}
          {playing.map((g) => {
            const last = lastOf.get(g.id), at = leftAt.get(g.id), text = at?.recap?.text[es ? 'es' : 'en'] || noted.get(g.id)?.notes;
            return (
              <div key={g.id} className="g-sigo" {...asGame(g)} data-elegida={g === chosen ? '' : undefined} tabIndex={g === chosen ? 0 : -1} onClick={() => setPicked(g.id)} onDoubleClick={() => open(g)}>
                <button className="g-sigo-t" tabIndex={-1} aria-label={T('Abrir ', 'Open ') + g.title} onClick={() => open(g)}><Cover game={at?.recap?.picture ? { title: g.title, coverUrl: at.recap.picture } : g} /></button>
                <button className="g-sigo-q" tabIndex={-1} onClick={() => open(g)}>
                  <b>{g.title}</b>
                  {last || at?.live ? <small>{at?.live ? T('Jugando desde las ', 'Playing since ') + hourOf(at.live.startedAt) : dayWord(T, locale, last!.playedAt) + ', ' + span(last!.minutes)}</small> : null}
                  <span>{text || (last ? '' : T('Sin partidas anotadas', 'No sessions logged'))}</span>
                </button>
                <span className="g-sigo-d">{last ? <>{dayWord(T, locale, last.playedAt)}<b className="g-num">{span(last.minutes)}</b></> : null}</span>
                <span className="g-sigo-d">{T('en total', 'in all')}<b className="g-num">{g.playtimeMinutes ? span(g.playtimeMinutes) : '0'}</b></span>
                <TimerButtons id={g.tvdbId} />
              </div>
            );
          })}
        </section>
        {played.length ? <section>
          <h2>{T('Últimas semanas', 'Last weeks')}<span className="g-dato">{minutes ? T(`${span(minutes)} en siete días, ${new Set(week.map((row) => row.gameId)).size} juegos`, `${span(minutes)} in seven days, ${new Set(week.map((row) => row.gameId)).size} games`) : T('Nada en siete días', 'Nothing in seven days')}</span></h2>
          <Weeks sessions={played} onDay={(day) => router.push({ pathname: '/calendar', params: { day } })} />
        </section> : null}
        {almost.length ? <section><h2>{T('Casi completos', 'Almost complete')}</h2><div className="g-fila">{almost.map((g) => <button key={g.id} className="g-juego" {...asGame(g)} onClick={() => open(g)}><Cover game={g} /><span className="g-juego-n">{g.title}</span><span className="g-juego-d">{g.dlcs.filter((d) => d.completed).length} {T('de', 'of')} {Math.max(g.dlcTotal ?? 0, g.dlcs.length)}</span></button>)}</div></section> : null}
        <section><h2>{T('Lo último que has añadido', 'Last added')}<button className="h-btn h-btn-0 h-btn-s" onClick={() => router.navigate('/library' as any)}>{T(`Ver los ${all.length}`, `See all ${all.length}`)}</button></h2>
          <div className="g-fila">{added.map((g) => <button key={g.id} className="g-juego" {...asGame(g)} onClick={() => open(g)}><Cover game={g} /><span className="g-juego-n">{g.title}</span></button>)}</div>
        </section>
      </main>
      <aside className="h-panel g-hoy-l"><div className="h-rueda">
        <Agenda games={all} T={T} locale={locale} />
        <Queue T={T} />
        {orders && (orders.pending || orders.unchecked) ? <section><h2>{T('Pedidos', 'Orders')}</h2>
          {orders.pending ? <button className="h-fila" onClick={() => router.push({ pathname: '/wishlist', params: { view: 'purchases', receipt: 'pending' } })}><span className="h-crece">{T('Por recibir', 'To receive')}</span><small>{orders.pending}</small></button> : null}
          {orders.unchecked ? <button className="h-fila" onClick={() => router.push({ pathname: '/wishlist', params: { view: 'purchases', receipt: 'unchecked' } })}><span className="h-crece">{T('Por consultar', 'To check')}</span><small>{orders.unchecked}</small></button> : null}
        </section> : null}
        <PendingFamilySends />
      </div></aside>
      <NextGameModal visible={dice} games={all.map(apiGameToRow)} onClose={() => setDice(false)} onChanged={refreshAllQueries} />
    </div>
  );
}

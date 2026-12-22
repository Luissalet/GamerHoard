// Statistics: the time of a period by day and by game, and how the library is made up. Every row opens what it counts.
import React, { useMemo, useState } from 'react';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { loadPlayActivity, publishPlayActivity, type ActivityPeriod } from '../db/localapi';
import { MemoryPublication } from '../MemoryPublication';
import { refreshAllQueries, useQuery } from '../useData';
import { loadGames, loadSessions, type Game } from './api';
import { Cover, STATES, asGame, atNoon, dayOf, dayWord, span, statesWord, useActions, useSay } from './say';

const DAY = 86_400_000;
const lastDays = (n: number): ActivityPeriod => { const end = new Date(), start = new Date(end.getTime() - (n - 1) * DAY); return { from: start.toISOString().slice(0, 10), to: end.toISOString().slice(0, 10) }; };

function Bars({ title, rows, open, unit }: { title: string; rows: [string, number][]; open?: (name: string) => void; unit?: (n: number) => string }) {
  const top = Math.max(1, ...rows.map((row) => row[1]));
  return rows.length ? <section><h2>{title}</h2><div className="g-barras">{rows.map(([name, n]) => (
    <button key={name} disabled={!open} onClick={() => open?.(name)}><span>{name}</span><i><b style={{ width: (n / top) * 100 + '%' }} /></i><small className="g-num">{unit ? unit(n) : n}</small></button>
  ))}</div></section> : null;
}

export function Stats() {
  const { T, locale } = useSay(), router = useRouter(), { from, to } = useLocalSearchParams<{ from?: string; to?: string }>();
  const [days, setDays] = useState<number>(from && to ? 0 : 30);
  const period = useMemo(() => (days ? lastDays(days) : { from: from!, to: to! }), [days, from, to]);
  const { data: games, error } = useQuery(loadGames, []), { data: sessions } = useQuery(() => loadSessions(500), []);
  const { data: report } = useQuery(() => loadPlayActivity(period), [period.from, period.to]);
  const all = games ?? [];
  const library = (params: Record<string, string>) => router.push({ pathname: '/library' as any, params });
  const tally = (list: (g: Game) => string[]) => { const seen = new Map<string, number>(); for (const g of all) for (const name of list(g)) seen.set(name, (seen.get(name) ?? 0) + 1); return [...seen].sort((a, b) => b[1] - a[1]).slice(0, 8); };
  const total = all.length, done = all.filter((g) => g.state === 'completed').length, hours = Math.round(all.reduce((n, g) => n + g.playtimeMinutes, 0) / 60);
  const rated = all.filter((g) => g.rating), mean = rated.reduce((n, g) => n + (g.rating ?? 0), 0) / (rated.length || 1);
  const marked = all.reduce((n, g) => n + g.dlcs.filter((d) => d.completed).length, 0);
  const span0 = Math.round((atNoon(period.to).getTime() - atNoon(period.from).getTime()) / DAY) + 1;
  const list = Array.from({ length: Math.min(400, Math.max(1, span0)) }, (_, i) => dayOf(new Date(atNoon(period.from).getTime() + i * DAY)));
  const byDay = new Map(report?.days.map((row) => [row.date, row]) ?? []), top = Math.max(60, ...(report?.days.map((row) => row.minutes) ?? []));
  const byGame = report?.games ?? [], topGame = Math.max(1, ...byGame.map((row) => row.minutes));
  const hoursOfDay = useMemo(() => { const out = Array(24).fill(0); for (const row of sessions ?? []) { const d = dayOf(row.playedAt); if (d >= period.from && d <= period.to) out[new Date(row.playedAt).getHours()] += row.minutes; } return out as number[]; }, [sessions, period]);
  const topHour = Math.max(1, ...hoursOfDay);
  useActions([7, 30, 90, 365].map((n) => ({ id: 'days' + n, title: n === 365 ? T('Estadísticas del último año', 'Statistics of the last year') : T(`Estadísticas de ${n} días`, `Statistics of ${n} days`), run: () => setDays(n) })));
  if (error && !games) return <div className="h-vacio"><b>{T('No se ha podido cargar la biblioteca', 'The library could not be loaded')}</b><button className="h-btn" onClick={refreshAllQueries}>{T('Reintentar', 'Retry')}</button></div>;
  return (
    <div className="h-centro g-stats">
      <div className="h-herr">
        <div className="h-seg" role="group" aria-label={T('Periodo', 'Period')}>
          {from && to ? <button aria-pressed={!days} onClick={() => setDays(0)}>{dayWord(T, locale, atNoon(from))} {T('a', 'to')} {dayWord(T, locale, atNoon(to))}</button> : null}
          {[7, 30, 90, 365].map((n) => <button key={n} aria-pressed={days === n} onClick={() => setDays(n)}>{n === 365 ? T('Un año', 'A year') : T(`${n} días`, `${n} days`)}</button>)}
        </div>
        <span className="h-crece" />
        <MemoryPublication key={period.from + period.to} kind="activity" publish={(language, id) => publishPlayActivity(period, language, id)} />
      </div>
      <div className="h-rueda">
        <div className="g-stats-a">
          <section>
            <h2>{T('Tiempo de cada día', 'Time of each day')}<span className="g-dato">{report ? (report.totals.sessions ? T(`${span(report.totals.minutes)}, ${report.totals.sessions} partidas, ${report.totals.games} juegos`, `${span(report.totals.minutes)}, ${report.totals.sessions} sessions, ${report.totals.games} games`) : T('Nada anotado en este periodo', 'Nothing logged in this period')) : ''}</span></h2>
            <div className="g-dias" style={{ '--n': list.length } as React.CSSProperties}>{list.map((day) => { const row = byDay.get(day); return <button key={day} disabled={!row} title={dayWord(T, locale, atNoon(day)) + (row ? ': ' + span(row.minutes) : '')} aria-label={dayWord(T, locale, atNoon(day)) + ' ' + span(row?.minutes ?? 0)} onClick={() => router.push({ pathname: '/calendar', params: { day } })}><i style={{ height: row ? Math.max(2, (row.minutes / top) * 100) + '%' : 0 }} /></button>; })}</div>
            <div className="g-eje"><span>{dayWord(T, locale, atNoon(period.from))}</span><span>{T('máximo', 'most')} {span(top)}</span><span>{dayWord(T, locale, atNoon(period.to))}</span></div>
          </section>
          <section>
            <h2>{T('A qué has jugado', 'What you played')}</h2>
            {byGame.map((row) => { const g = all.find((one) => one.id === row.gameId); return (
              <button key={row.gameId} className="g-partida g-rank" {...asGame({ id: row.gameId, title: row.title })} onClick={() => g ? router.push({ pathname: '/show/[id]', params: { id: String(g.tvdbId), section: 'sessions' } }) : window.location.assign('/open/game/' + encodeURIComponent(row.gameId))}>
                <Cover game={g ?? row} className="g-mini" /><b>{row.title}</b><span className="g-medida"><i style={{ width: (row.minutes / topGame) * 100 + '%' }} /></span><span className="g-num g-der">{span(row.minutes)}</span><span className="g-num g-der g-tenue">{row.sessions} {row.sessions === 1 ? T('vez', 'time') : T('veces', 'times')}</span>
              </button>); })}
          </section>
          <section><h2>{T('A qué horas', 'At what hours')}</h2><div className="g-dias g-horas" style={{ '--n': 24 } as React.CSSProperties}>{hoursOfDay.map((n, h) => <span key={h} title={`${h}:00, ${span(n)}`}><i style={{ height: (n / topHour) * 100 + '%' }} /></span>)}</div><div className="g-eje"><span>0:00</span><span>6:00</span><span>12:00</span><span>18:00</span><span>24:00</span></div></section>
        </div>
        <div className="g-stats-b">
          <section className="g-ancho">
            <h2>{T('La biblioteca', 'The library')}<span className="g-dato">{T(`${total} juegos, ${hours.toLocaleString(locale)} horas, ${total ? Math.round((done / total) * 100) : 0} % terminados`, `${total} games, ${hours.toLocaleString(locale)} hours, ${total ? Math.round((done / total) * 100) : 0}% completed`)}{rated.length ? T(`, nota media ${mean.toFixed(1).replace('.', ',')} en ${rated.length}`, `, average rating ${mean.toFixed(1)} over ${rated.length}`) : ''}{marked ? T(`, ${marked} extras marcados`, `, ${marked} extras marked`) : ''}</span></h2>
            <div className="g-reparto">{STATES.map((s) => { const n = all.filter((g) => g.state === s).length; return n ? <button key={s} data-s={s} style={{ flexGrow: n }} title={statesWord(T, s) + ': ' + n} onClick={() => library({ status: s })}><span>{statesWord(T, s)}</span><b className="g-num">{n}</b></button> : null; })}</div>
          </section>
          <Bars title={T('Con más horas', 'Most hours')} rows={[...all].filter((g) => g.playtimeMinutes).sort((a, b) => b.playtimeMinutes - a.playtimeMinutes).slice(0, 8).map((g) => [g.title, g.playtimeMinutes])} unit={span} open={(name) => { const g = all.find((one) => one.title === name); if (g) router.push(`/show/${g.tvdbId}` as any); }} />
          <Bars title={T('Mejor valorados', 'Best rated')} rows={[...rated].sort((a, b) => (b.rating ?? 0) - (a.rating ?? 0)).slice(0, 8).map((g) => [g.title, g.rating ?? 0])} unit={(n) => n + '/10'} open={(name) => { const g = all.find((one) => one.title === name); if (g) router.push(`/show/${g.tvdbId}` as any); }} />
          <Bars title={T('Géneros', 'Genres')} rows={tally((g) => g.genres)} open={(name) => library({ genre: name })} />
          <Bars title={T('Plataformas', 'Platforms')} rows={tally((g) => g.ownedPlatforms)} open={(name) => library({ platform: name })} />
          <Bars title={T('Estudios', 'Studios')} rows={tally((g) => (g.studio ? [g.studio] : []))} open={(name) => library({ q: name })} />
          <Bars title={T('Más extras', 'Most extras')} rows={[...all].map((g) => [g.title, g.dlcs.filter((d) => d.completed).length] as [string, number]).filter((row) => row[1]).sort((a, b) => b[1] - a[1]).slice(0, 8)} />
        </div>
      </div>
    </div>
  );
}

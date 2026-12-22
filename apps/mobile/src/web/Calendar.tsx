// The month: what was played each day with its pictures, what is booked, and what comes out. The chosen day beside it.
import React, { useEffect, useMemo, useState } from 'react';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { data as source } from '../db';
import { apiGameToRow } from '../db/localapiMap';
import { refreshAllQueries, useQuery } from '../useData';
import { loadGames, loadSessions } from './api';
import { Cover, asGame, atNoon, dayOf, dayWord, hourOf, phone, span, useActions, useSay } from './say';

type Item = { kind: 'played' | 'booked' | 'released'; day: string; at: string; id: string; title: string; coverUrl?: string | null; minutes?: number; notes?: string; key?: string; session?: string; tvdbId?: number | null; movie?: string };
const monthDays = (y: number, m: number) => { const lead = (new Date(y, m, 1).getDay() + 6) % 7, last = new Date(y, m + 1, 0).getDate(); return Array.from({ length: Math.ceil((lead + last) / 7) * 7 }, (_, i) => dayOf(new Date(y, m, 1 - lead + i, 12))); };

export function Calendar() {
  const { T, locale } = useSay(), router = useRouter(), { day: asked } = useLocalSearchParams<{ day?: string }>();
  const today = dayOf(new Date());
  const [at, setAt] = useState(() => { const d = atNoon(asked || today); return { y: d.getFullYear(), m: d.getMonth() }; });
  const [picked, setPicked] = useState(asked || ''), [kind, setKind] = useState<'all' | Item['kind']>('all');
  useEffect(() => { if (asked) { const d = atNoon(asked); setAt({ y: d.getFullYear(), m: d.getMonth() }); setPicked(asked); } }, [asked]);
  const { data: games, error } = useQuery(loadGames, []), { data: sessions } = useQuery(() => loadSessions(500), []);
  const { data: films } = useQuery(async () => { const seen = new Map<string, any>(); for (const m of [...await source.getMovies(5000), ...await source.getUpcomingMovies()]) if (!m.watched_at && m.release_date) seen.set(m.uuid ?? m.title, m); return [...seen.values()]; }, []);
  const items = useMemo(() => {
    const covers = new Map(games?.map((g) => [g.id, g.coverUrl])), out: Item[] = [];
    for (const row of sessions ?? []) out.push({ kind: 'played', day: dayOf(row.playedAt), at: row.playedAt, id: row.gameId, title: row.title, coverUrl: covers.get(row.gameId), minutes: row.minutes, notes: row.notes, session: row.sessionId, tvdbId: row.tvdbId });
    for (const g of games ?? []) {
      for (const plan of apiGameToRow(g).scheduledPlans ?? []) out.push({ kind: 'booked', day: dayOf(plan.start), at: plan.start, id: g.id, title: g.title, coverUrl: g.coverUrl, minutes: plan.minutes, key: plan.key, tvdbId: g.tvdbId });
      if (g.released && /^\d{4}-\d\d-\d\d/.test(g.released)) out.push({ kind: 'released', day: g.released.slice(0, 10), at: '', id: g.id, title: g.title, coverUrl: g.coverUrl, tvdbId: g.tvdbId });
    }
    for (const m of films ?? []) out.push({ kind: 'released', day: m.release_date.slice(0, 10), at: '', id: m.uuid ?? m.title, title: m.title, coverUrl: m.poster, movie: m.uuid });
    return out.sort((a, b) => a.at.localeCompare(b.at));
  }, [games, sessions, films]);
  const shown = items.filter((i) => kind === 'all' || i.kind === kind), by = new Map<string, Item[]>();
  for (const item of shown) by.set(item.day, [...(by.get(item.day) ?? []), item]);
  const days = monthDays(at.y, at.m), inside = (day: string) => atNoon(day).getMonth() === at.m;
  const month = shown.filter((i) => i.kind === 'played' && inside(i.day) && days.includes(i.day)), minutes = month.reduce((n, i) => n + (i.minutes ?? 0), 0);
  const top = Math.max(120, ...days.map((day) => (by.get(day) ?? []).reduce((n, i) => n + (i.kind === 'played' ? i.minutes ?? 0 : 0), 0)));
  const chosen = picked && days.includes(picked) ? picked : days.includes(today) && inside(today) ? today : [...days].reverse().find((d) => inside(d) && by.has(d)) ?? days.find(inside)!;
  const list = by.get(chosen) ?? [];
  const move = (n: number) => { setPicked(''); setAt(({ y, m }) => { const d = new Date(y, m + n, 1); return { y: d.getFullYear(), m: d.getMonth() }; }); };
  const goToday = () => { const d = new Date(); setAt({ y: d.getFullYear(), m: d.getMonth() }); setPicked(today); };
  const open = (i: Item) => (i.movie ? router.push(`/movie/${i.movie}` as any) : i.kind === 'played' ? router.push({ pathname: '/journal', params: { game: i.id, session: i.session } })
    : router.push({ pathname: '/show/[id]', params: { id: String(i.tvdbId), ...(i.key ? { section: 'plan', reservation: i.key } : {}) } }));
  const keys = (e: React.KeyboardEvent) => {
    const step = ({ ArrowRight: 1, ArrowLeft: -1, ArrowDown: 7, ArrowUp: -7 } as Record<string, number>)[e.key];
    if (e.key === 'PageUp') { e.preventDefault(); move(-1); return; }
    if (e.key === 'PageDown') { e.preventDefault(); move(1); return; }
    if (!step) return;
    e.preventDefault();
    const d = atNoon(chosen); d.setDate(d.getDate() + step);
    setAt({ y: d.getFullYear(), m: d.getMonth() }); setPicked(dayOf(d));
    const box = e.currentTarget as HTMLElement;
    requestAnimationFrame(() => requestAnimationFrame(() => box.querySelector<HTMLElement>('[data-elegida]')?.focus()));
  };
  useActions([
    { id: 'today', title: T('Ir a hoy', 'Go to today'), run: goToday }, { id: 'prev', title: T('Mes anterior', 'Previous month'), run: () => move(-1) }, { id: 'next', title: T('Mes siguiente', 'Next month'), run: () => move(1) },
  ]);
  const name = new Intl.DateTimeFormat(locale, { month: 'long', year: 'numeric' }).format(new Date(at.y, at.m, 1)).replace(' de ', ' ');
  const kinds = { played: T('Jugado', 'Played'), booked: T('Programado', 'Booked'), released: T('Lanzamientos', 'Releases') };
  return (
    <div className="g-dos">
      <main className="h-centro">
        <div className="h-herr">
          <button className="h-btn h-btn-0 g-ico" aria-label={T('Mes anterior', 'Previous month')} title={T('Mes anterior', 'Previous month')} onClick={() => move(-1)}>‹</button>
          <h1 className="g-mes">{name.charAt(0).toUpperCase() + name.slice(1)}</h1>
          <button className="h-btn h-btn-0 g-ico" aria-label={T('Mes siguiente', 'Next month')} title={T('Mes siguiente', 'Next month')} onClick={() => move(1)}>›</button>
          <button className="h-btn h-btn-0" onClick={goToday}>{T('Hoy', 'Today')}</button>
          <span className="h-crece" />
          <div className="h-seg" role="group" aria-label={T('Qué enseñar', 'What to show')}>
            <button aria-pressed={kind === 'all'} onClick={() => setKind('all')}>{T('Todo', 'All')}</button>
            {(Object.keys(kinds) as Item['kind'][]).map((k) => <button key={k} aria-pressed={kind === k} onClick={() => setKind(k)}>{kinds[k]}</button>)}
          </div>
        </div>
        {error && !games ? <div className="h-vacio"><b>{T('No se ha podido cargar', 'It could not be loaded')}</b><button className="h-btn" onClick={refreshAllQueries}>{T('Reintentar', 'Retry')}</button></div> :
        <div className="g-mesa" onKeyDown={keys} style={{ '--sem': days.length / 7 } as React.CSSProperties}>
          {days.slice(0, 7).map((day) => <span key={day} className="g-semd">{new Intl.DateTimeFormat(locale, { weekday: 'short' }).format(atNoon(day))}</span>)}
          {days.map((day) => {
            const all = by.get(day) ?? [], total = all.reduce((n, i) => n + (i.kind === 'played' ? i.minutes ?? 0 : 0), 0);
            const games2 = [...new Map(all.map((i) => [i.kind + i.id, i])).values()], room = phone() ? 1 : 3;
            return (
              <button key={day} className="g-dianum" data-fuera={inside(day) ? undefined : ''} data-hoy={day === today ? '' : undefined} data-elegida={day === chosen ? '' : undefined} aria-pressed={day === chosen} tabIndex={day === chosen ? 0 : -1}
                aria-label={dayWord(T, locale, atNoon(day), true) + (all.length ? ', ' + all.map((i) => i.title).join(', ') : '')} onClick={() => setPicked(day)}>
                <span className="g-dn"><b>{Number(day.slice(8))}</b>{total ? <small className="g-num">{span(total)}</small> : null}</span>
                <span className="g-ds">{games2.slice(0, room).map((i) => <span key={i.kind + i.id} className="g-dc" data-k={i.kind}><Cover game={i} /><em>{i.kind === 'booked' ? hourOf(i.at) + ' ' : ''}{i.title}</em></span>)}{games2.length > room ? <small>{T(`y ${games2.length - room} más`, `and ${games2.length - room} more`)}</small> : null}</span>
                {total ? <i className="g-dm" style={{ width: (total / top) * 100 + '%' }} /> : null}
              </button>
            );
          })}
        </div>}
        <footer className="h-estado h-barra h-abajo">{month.length ? <><span>{T(`${month.length} partidas`, `${month.length} sessions`)}</span><span>{span(minutes)}</span><span>{T(`${new Set(month.map((i) => i.id)).size} juegos`, `${new Set(month.map((i) => i.id)).size} games`)}</span></> : <span>{T('Nada jugado este mes', 'Nothing played this month')}</span>}</footer>
      </main>
      <aside className="h-inspector h-panel g-siempre"><div className="h-rueda g-ficha">
        <div className="g-ficha-cab"><h2 className="g-may">{dayWord(T, locale, atNoon(chosen), true)}</h2></div>
        {!list.length ? <div className="g-dato">{T('Nada ese día', 'Nothing that day')}</div> : null}
        {(['booked', 'played', 'released'] as const).map((k) => { const rows = list.filter((i) => i.kind === k); return rows.length ? <section key={k}><h3>{kinds[k]}</h3>{rows.map((i, n) => (
          <button key={n} className="g-suceso" {...asGame({ id: i.id, title: i.title })} onClick={() => open(i)}><Cover game={i} /><span><b>{i.title}</b>{i.at ? <small className="g-num">{hourOf(i.at)}, {span(i.minutes ?? 0)}</small> : null}{i.notes ? <em>{i.notes}</em> : null}</span></button>
        ))}</section> : null; })}
      </div></aside>
    </div>
  );
}

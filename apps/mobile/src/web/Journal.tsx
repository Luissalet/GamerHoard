// The journal: every session under its day, and the chosen one with its notes and what it led to beside it.
import React, { useEffect, useMemo, useState } from 'react';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { data as source } from '../db';
import { loadJournal, loadJournalEntry, publishJournalEntry, type JournalSession } from '../db/localapi';
import { MemoryPublication } from '../MemoryPublication';
import { ReplayLinks } from '../ReplayLinks';
import { ReservationDestinationLink } from '../ReservationDestinationLink';
import { refreshAllQueries, useQuery } from '../useData';
import { loadGames } from './api';
import { Cover, Proposals, arrows, asGame, dayOf, dayWord, hourOf, phone, span, toast, useActions, useProposals, useSay } from './say';

const PAGE = 100;
const bound = (day: string, end = false) => { const d = new Date(day + (end ? 'T23:59:59.999' : 'T00:00:00')); return day && !Number.isNaN(d.getTime()) ? d.toISOString() : undefined; };
const keyOf = (row: JournalSession) => row.gameId + ' ' + row.sessionId;

function Entry({ row, cover, onBack }: { row: JournalSession; cover?: string | null; onBack: () => void }) {
  const { T, locale } = useSay(), router = useRouter(), root = React.useRef<HTMLDivElement>(null);
  const [minutes, setMinutes] = useState(String(row.minutes)), [notes, setNotes] = useState(row.notes ?? ''), [busy, setBusy] = useState(false);
  const uri = 'hoard://gamerhoard/game/' + encodeURIComponent(row.gameId);
  useEffect(() => { setMinutes(String(row.minutes)); setNotes(row.notes ?? ''); }, [row.sessionId, row.minutes, row.notes]);
  useProposals(root, uri, refreshAllQueries);
  const n = Number(minutes.trim().replace(',', '.')), changed = (n !== row.minutes || notes !== (row.notes ?? '')) && minutes.trim() !== '' && Number.isFinite(n) && n >= 0;
  const save = async () => {
    if (!changed || !row.tvdbId) return;
    setBusy(true);
    try { await source.logSession!(row.tvdbId, { sessionId: row.sessionId, playedAt: row.playedAt, minutes: n, notes: notes.trim() }); refreshAllQueries(); toast(T('Partida guardada', 'Session saved')); }
    catch { toast(T('No se ha podido guardar', 'It could not be saved')); } finally { setBusy(false); }
  };
  const game = { id: row.gameId, title: row.title, coverUrl: cover };
  const place = 'sessions/' + encodeURIComponent(row.sessionId);
  return (
    <div className="h-rueda g-ficha" ref={root} data-proposal-uri={uri}>
      <button className="h-btn h-btn-0 g-volver" onClick={onBack}>{T('Volver', 'Back')}</button>
      <button className="g-ficha-tapa" {...asGame(game)} aria-label={T('Abrir la ficha', 'Open the game')} onClick={() => router.push(`/show/${row.tvdbId}` as any)}><Cover game={game} /></button>
      <div className="g-ficha-cab"><h2>{row.title}</h2></div>
      <div className="g-dato">{dayWord(T, locale, row.playedAt, true)}, {hourOf(row.playedAt)}</div>
      <Proposals uri={uri} />
      <label className="h-dato" data-proposal-path={place + '/minutes'}><span>{T('Minutos', 'Minutes')}</span><input className="h-campo g-num" inputMode="decimal" value={minutes} onChange={(e) => setMinutes(e.target.value)} /></label>
      <textarea className="h-campo g-notas" data-proposal-path={place + '/notes'} rows={4} value={notes} placeholder={T('Qué pasó, dónde lo has dejado', 'What happened, where you left it')} aria-label={T('Nota', 'Note')} onChange={(e) => setNotes(e.target.value)} />
      <div className="g-acciones">
        <button className="h-btn h-btn-1" disabled={!changed || busy} onClick={() => void save()}>{T('Guardar', 'Save')}</button>
        <button className="h-btn" onClick={() => router.push({ pathname: '/show/[id]', params: { id: String(row.tvdbId), section: 'sessions' } })}>{T('Abrir ficha', 'Open game')}</button>
        {row.planned?.key && row.tvdbId ? <button className="h-btn h-btn-0" onClick={() => router.push({ pathname: '/show/[id]', params: { id: String(row.tvdbId), section: 'plan', reservation: row.planned!.key } })}>{T('Abrir reserva', 'Open booking')}</button> : null}
      </div>
      {row.prepared ? <ReservationDestinationLink destination={row.prepared} /> : null}
      <ReplayLinks session={row} />
      <MemoryPublication key={keyOf(row)} kind="journal" address={row.familyUri} publish={(language, id) => publishJournalEntry(row.gameId, row.sessionId, language, id)} />
    </div>
  );
}

export function Journal() {
  const { T, locale } = useSay(), router = useRouter();
  const { game, session } = useLocalSearchParams<{ game?: string; session?: string }>();
  const [text, setText] = useState(''), [q, setQ] = useState(''), [from, setFrom] = useState(''), [to, setTo] = useState(''), [withReplay, setWithReplay] = useState(false), [offset, setOffset] = useState(0), [picked, setPicked] = useState<string>();
  useEffect(() => { const id = setTimeout(() => { setQ(text.trim()); setOffset(0); }, 250); return () => clearTimeout(id); }, [text]);
  useEffect(() => { setOffset(0); if (session && game) setPicked(game + ' ' + session); }, [game, session]);
  const { data: games } = useQuery(loadGames, []);
  // The address may carry the number the client uses or the id of the library.
  const owner = games?.find((g) => g.id === game || String(g.tvdbId) === game);
  const { data, error, loading } = useQuery(() => loadJournal({ q, from: bound(from), to: bound(to, true), game: session ? undefined : game, withReplay, offset, limit: PAGE }), [q, from, to, game, session, withReplay, offset]);
  const exact = useQuery(() => (game && session ? loadJournalEntry(game, session) : Promise.resolve(null)), [game, session]);
  const rows = data?.sessions ?? [], covers = useMemo(() => new Map(games?.map((g) => [g.id, g.coverUrl])), [games]);
  const chosen = rows.find((row) => keyOf(row) === picked || (session && row.sessionId === session && picked === game + ' ' + session)) ?? (session && exact.data && picked === game + ' ' + session ? exact.data : undefined) ?? (phone() ? undefined : rows[0]);
  const days = useMemo(() => { const out: { day: string; rows: JournalSession[] }[] = []; for (const row of rows) { const day = dayOf(row.playedAt); if (out.at(-1)?.day !== day) out.push({ day, rows: [] }); out.at(-1)!.rows.push(row); } return out; }, [data]); // eslint-disable-line react-hooks/exhaustive-deps
  const top = Math.max(60, ...rows.map((row) => row.minutes));
  const filtered = !!(text || from || to || withReplay || game);
  const clean = () => { setText(''); setQ(''); setFrom(''); setTo(''); setWithReplay(false); setOffset(0); if (game) { setPicked(undefined); router.setParams({ game: '', session: '' }); } };
  const pick = (row: JournalSession) => setPicked(keyOf(row)), open = (row: JournalSession) => router.push({ pathname: '/show/[id]', params: { id: String(row.tvdbId), section: 'sessions' } });
  useActions([{ id: 'clean', title: T('Ver todo el diario', 'Show the whole journal'), when: filtered, run: clean }, { id: 'months', title: T('Ver el diario en el calendario', 'Show the journal in the calendar'), run: () => router.navigate('/calendar' as any) }]);
  return (
    <div className="g-dos" data-detalle={picked && phone() && chosen ? '' : undefined}>
      <main className="h-centro">
        <div className="h-herr">
          <input className="h-campo g-busca" type="search" value={text} onChange={(e) => setText(e.target.value)} placeholder={T('Buscar en títulos y notas', 'Search titles and notes')} aria-label={T('Buscar en títulos y notas', 'Search titles and notes')} />
          <label className="g-entre"><span>{T('Desde', 'From')}</span><input className="h-campo" type="date" value={from} onChange={(e) => { setFrom(e.target.value); setOffset(0); }} /></label>
          <label className="g-entre"><span>{T('hasta', 'to')}</span><input className="h-campo" type="date" value={to} onChange={(e) => { setTo(e.target.value); setOffset(0); }} /></label>
          <label className="g-entre"><input className="h-cas" type="checkbox" checked={withReplay} onChange={(e) => { setWithReplay(e.target.checked); setOffset(0); }} />{T('Con repetición', 'With a replay')}</label>
          {owner && !session ? <span className="h-ins">{owner.title}</span> : null}
          {filtered ? <button className="h-btn h-btn-0" onClick={clean}>{T('Quitar filtros', 'Clear filters')}</button> : null}
        </div>
        <div className="h-rueda" onKeyDown={arrows(rows, chosen as JournalSession | undefined, pick, open)}>
          {error && !data ? <div className="h-vacio"><b>{T('No se ha podido cargar el diario', 'The journal could not be loaded')}</b><button className="h-btn" onClick={refreshAllQueries}>{T('Reintentar', 'Retry')}</button></div>
          : !rows.length && !loading ? <div className="h-vacio"><b>{filtered ? T('Ninguna partida con esos filtros', 'No session with those filters') : T('Aún no hay partidas anotadas', 'No sessions logged yet')}</b>{filtered ? <button className="h-btn" onClick={clean}>{T('Quitar filtros', 'Clear filters')}</button> : <button className="h-btn" onClick={() => router.navigate('/library' as any)}>{T('Abrir la biblioteca', 'Open the library')}</button>}</div>
          : days.map(({ day, rows: list }) => (
            <section key={day} className="g-dia">
              <h2><span>{dayWord(T, locale, day + 'T12:00:00', true)}</span><small className="g-num">{span(list.reduce((n, row) => n + row.minutes, 0))}</small></h2>
              {list.map((row) => (
                <button key={keyOf(row)} className="g-partida" {...asGame({ id: row.gameId, title: row.title })} data-elegida={row === chosen ? '' : undefined} aria-pressed={row === chosen} tabIndex={row === chosen ? 0 : -1} onClick={() => pick(row)} onDoubleClick={() => open(row)}>
                  <span className="g-num">{hourOf(row.playedAt)}</span><Cover game={{ title: row.title, coverUrl: covers.get(row.gameId) }} className="g-mini" /><b>{row.title}</b>
                  <span className="g-medida"><i style={{ width: (row.minutes / top) * 100 + '%' }} /></span><span className="g-num g-der">{span(row.minutes)}</span><em>{row.notes}</em>
                </button>
              ))}
            </section>
          ))}
        </div>
        {data ? <footer className="h-estado h-barra h-abajo"><span>{T(`${data.total} partidas`, `${data.total} sessions`)}</span><span>{span(data.minutes)}</span><span className="h-crece" />
          {offset > 0 ? <button className="h-btn h-btn-0 h-btn-s" onClick={() => setOffset(Math.max(0, offset - PAGE))}>{T('Más recientes', 'Newer')}</button> : null}
          {data.nextOffset !== null ? <button className="h-btn h-btn-0 h-btn-s" onClick={() => setOffset(data.nextOffset!)}>{T('Más antiguas', 'Older')}</button> : null}</footer> : null}
      </main>
      <aside className="h-inspector h-panel">{chosen ? <Entry key={keyOf(chosen)} row={chosen} cover={covers.get(chosen.gameId)} onBack={() => setPicked(undefined)} /> : exact.error ? <div className="h-vacio"><b>{T('Esa partida ya no está', 'That session is no longer there')}</b></div> : null}</aside>
    </div>
  );
}

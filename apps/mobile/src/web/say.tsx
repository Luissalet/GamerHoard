// What every page of the local web client shares: words in the language of the page, dates and times, the actions it adds to
// Ctrl K, its place for an agent's proposals and the picture of a game.
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useFocusEffect } from 'expo-router';
import { useTranslation } from 'react-i18next';
import type { ApiGame } from '../db/localapiMap';
import { gameUri } from '../FamilyRelated';

export type Say = (es: string, en: string) => string;
export function useSay(): { T: Say; locale: string; es: boolean } {
  const { i18n } = useTranslation();
  const es = i18n.language.startsWith('es');
  return { T: (a, b) => (es ? a : b), locale: es ? 'es-ES' : 'en-GB', es };
}

export type State = 'playing' | 'backlog' | 'paused' | 'completed' | 'dropped';
export const STATES: State[] = ['playing', 'backlog', 'paused', 'completed', 'dropped'];
export const stateWord = (T: Say, state: string) => ({
  playing: T('Jugando', 'Playing'), backlog: T('Pendiente', 'Backlog'), paused: T('En pausa', 'Paused'),
  completed: T('Terminado', 'Completed'), dropped: T('Abandonado', 'Dropped'),
} as Record<string, string>)[state] ?? state;
export const statesWord = (T: Say, state: string) => ({
  playing: T('Jugando', 'Playing'), backlog: T('Pendientes', 'Backlog'), paused: T('En pausa', 'Paused'),
  completed: T('Terminados', 'Completed'), dropped: T('Abandonados', 'Dropped'),
} as Record<string, string>)[state] ?? state;

const pad = (n: number) => String(n).padStart(2, '0');
export const dayOf = (value: string | Date) => { const d = new Date(value); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };
export const hourOf = (value: string) => { const d = new Date(value); return `${pad(d.getHours())}:${pad(d.getMinutes())}`; };
export const atNoon = (day: string) => new Date(day + 'T12:00:00');
/** 55 min, 1 h 25, 90 h. */
export function span(minutes: number) {
  const m = Math.round(minutes);
  if (m < 60) return `${m} min`;
  const h = Math.floor(m / 60), rest = m % 60;
  return h >= 20 || !rest ? `${Math.round(m / 60)} h` : `${h} h ${pad(rest)}`;
}
export function dayWord(T: Say, locale: string, value: string | Date, long = false) {
  const day = dayOf(value), now = new Date();
  if (day === dayOf(now)) return T('hoy', 'today');
  if (day === dayOf(new Date(now.getTime() - 86_400_000))) return T('ayer', 'yesterday');
  if (day === dayOf(new Date(now.getTime() + 86_400_000))) return T('mañana', 'tomorrow');
  const d = atNoon(day);
  return new Intl.DateTimeFormat(locale, { weekday: long ? 'long' : 'short', day: 'numeric', month: long ? 'long' : 'short', ...(d.getFullYear() !== now.getFullYear() ? { year: 'numeric' as const } : {}) }).format(d).replace(/,/g, '');
}

export const uriOf = (game: { id: string; familyUri?: string }) => game.familyUri ?? gameUri(game.id);
/** Marks an element as the game it shows, for Space, Ctrl K and the tray. */
export const asGame = (game: { id: string; title: string; familyUri?: string }) =>
  ({ 'data-hoard-thing': uriOf(game), 'data-hoard-type': 'game', 'data-hoard-title': game.title });

export function Cover({ game, className = '' }: { game: { title: string; coverUrl?: string | null }; className?: string }) {
  const [broken, setBroken] = React.useState(false);
  useEffect(() => setBroken(false), [game.coverUrl]);
  return game.coverUrl && !broken
    ? <img className={'g-tapa ' + className} src={game.coverUrl} alt="" loading="lazy" draggable={false} onError={() => setBroken(true)} />
    : <span className={'g-tapa g-sin ' + className} aria-hidden="true"><span>{game.title}</span></span>;
}

/** Whether this page is the one on view: the stack keeps the earlier ones alive. */
export function useOnView() {
  const [on, setOn] = useState(false);
  useFocusEffect(useCallback(() => { setOn(true); return () => setOn(false); }, []));
  return on;
}

type Action = { id: string; title: string; keywords?: string; when?: boolean; run: () => void };
/** What this page can do from Ctrl K while it is the one on view. The list is read again each time the palette asks. */
export function useActions(list: Action[]) {
  const latest = useRef(list), focused = useOnView(), count = list.length;
  latest.current = list;
  useEffect(() => {
    if (!focused) return;
    const known: any = ((window as any).hoardGestures = (window as any).hoardGestures || {});
    const mine = Array.from({ length: count }, (_, i) => ({
      get id() { return 'gamer-' + latest.current[i]?.id; },
      get title() { return latest.current[i]?.title; },
      get keywords() { return latest.current[i]?.keywords; },
      weight: 3,
      when: () => !!latest.current[i] && latest.current[i].when !== false,
      run: () => latest.current[i].run(),
    }));
    known.actions = [...mine, ...(known.actions || [])];
    return () => { known.actions = known.actions.filter((a: unknown) => !mine.includes(a as any)); };
  }, [count, focused]);
}

/** The changes an agent left apart for one thing, marked on the elements that show them. */
export function useProposals(root: React.RefObject<HTMLElement | null>, uri: string | undefined, onApplied: () => void) {
  const latest = useRef(onApplied);
  latest.current = onApplied;
  useEffect(() => {
    if (!uri) return;
    let live = true, handle: any = null;
    // eslint-disable-next-line no-new-func
    (new Function('u', 'return import(u)') as (u: string) => Promise<unknown>)(window.location.origin + '/api/family/proposals.js')
      .then(() => { if (live && root.current) handle = (window as any).hoardProposals.watch(root.current, { uri }); })
      .catch(() => {});
    const applied = (event: any) => { if (event.detail?.uri === uri) latest.current(); };
    document.addEventListener('hoard-proposal-applied', applied);
    return () => { live = false; handle?.disconnect(); document.removeEventListener('hoard-proposal-applied', applied); };
  }, [uri]); // eslint-disable-line react-hooks/exhaustive-deps
}
/** Where the summary of those changes appears: who left them and how many. */
export const Proposals = ({ uri }: { uri?: string }) => (uri ? React.createElement('hoard-proposal', { brief: '', uri }) : null);

export function toast(text: string, actions: { title: string; run: () => void }[] = []) {
  (window as any).hoardGestures?.toast?.(text, { actions: actions.map((a) => ({ ...a, title: { es: a.title, en: a.title } })), ms: actions.length ? 8000 : 4000 });
}

/** Arrow keys over a list of rows or a grid of `columns()` cells; Enter opens. */
export function arrows<Row>(rows: Row[], current: Row | undefined, pick: (row: Row) => void, open: (row: Row) => void, columns: () => number = () => 1) {
  return (e: React.KeyboardEvent) => {
    const el = e.target as HTMLElement;
    if (el.matches('input,textarea,select')) return;
    if (e.key === 'Enter' && current && !el.closest('button:not([data-hoard-thing]),a')) { e.preventDefault(); open(current); return; }
    const step = ({ ArrowDown: columns(), ArrowUp: -columns(), ArrowRight: columns() > 1 ? 1 : 0, ArrowLeft: columns() > 1 ? -1 : 0 } as Record<string, number>)[e.key];
    if (!step || !rows.length) return;
    e.preventDefault();
    const now = current ? rows.indexOf(current) : -1, next = rows[Math.max(0, Math.min(rows.length - 1, now + step))];
    pick(next);
    const box = e.currentTarget as HTMLElement;
    requestAnimationFrame(() => { const at = box.querySelector<HTMLElement>('[data-elegida]'); at?.scrollIntoView({ block: 'nearest' }); at?.focus({ preventScroll: true }); });
  };
}
export const phone = () => typeof window !== 'undefined' && window.matchMedia('(max-width:760px)').matches;

import React, { useEffect, useRef, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { useRouter } from 'expo-router';
import { addPlayPlans, changePlayPlan, loadReservation, publishReservation, unlinkReservedSession, type Reservation } from './db/localapi';
import type { PlayPlan } from './db/types';
import { localDay, localHm } from './dates';
import { colors, font, radius, space } from './theme';
import { useQuery } from './useData';
import { ReplayLinks } from './ReplayLinks';
import { openReservedTimer } from './SessionTimerControls';
import { GameHandoffs } from './GameHandoffs';
import { MemoryPublication } from './MemoryPublication';

const SERIES_WEEKS = 4;
type PlanUpdate = 'save' | 'series' | 'unlink';

function upcomingWeeks(start: string, count: number) {
  const original = new Date(start);
  const now = Date.now();
  const slot = (week: number) => {
    const date = new Date(original);
    date.setDate(original.getDate() + 7 * week);
    return date;
  };
  let first = Math.max(1, Math.floor((now - original.getTime()) / (7 * 86_400_000)));
  while (slot(first).getTime() <= now) first++;
  return Array.from({ length: count }, (_, index) => slot(first + index).toISOString());
}

function needsSession(reservation: Reservation) {
  return reservation.state === 'done' && !reservation.sessionId;
}

function CopyPlayLink({ address, label, copiedLabel }: { address: string; label: string; copiedLabel: string }) {
  const [copied, setCopied] = useState<boolean>();
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(address);
      setCopied(true);
    } catch { setCopied(false); }
  };
  return (
    <View>
      <Pressable accessibilityRole="button" style={s.action} onPress={() => void copy()}>
        <Text style={s.link}>{label}</Text>
      </Pressable>
      {copied === true ? <Text accessibilityLiveRegion="polite" style={font.muted}>{copiedLabel}</Text> : null}
      {copied === false ? <Text selectable style={font.body}>{address}</Text> : null}
    </View>
  );
}

export function PlayPlanEditor({ gameId, selectedKey, deliveryId, focusPurchase, purchaseKey, onSessionUnlinked }: {
  gameId: number; selectedKey?: string; deliveryId?: string; focusPurchase?: boolean; purchaseKey?: string;
  onSessionUnlinked?: () => void;
}) {
  const { t, i18n } = useTranslation();
  const router = useRouter();
  const [attempt, setAttempt] = useState(0);
  const { data, loading, error } = useQuery(() => loadReservation(gameId, selectedKey), [gameId, selectedKey, attempt]);
  const [saved, setSaved] = useState<PlayPlan | null>();
  const plan = saved === undefined ? data?.plan : saved;
  const [when, setWhen] = useState('');
  const [duration, setDuration] = useState('60');
  const [adding, setAdding] = useState(false);
  const dateInput = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (adding) dateInput.current?.focus();
  }, [adding]);
  const startNew = (source?: PlayPlan) => {
    setAdding(true);
    const next = source ? upcomingWeeks(source.start, 1)[0] : '';
    setWhen(next ? localDay(next) + 'T' + localHm(next) : '');
    setDuration(String(source?.minutes ?? 60));
  };
  const cancelNew = () => {
    setAdding(false);
    setWhen(plan ? localDay(plan.start) + 'T' + localHm(plan.start) : '');
    setDuration(String(plan?.minutes ?? 60));
  };
  const [busy, setBusy] = useState<PlanUpdate>();
  const [status, setStatus] = useState<'saved' | 'postponed' | 'cancelled' | 'saveError' | 'unlinked' | 'unlinkError'>();
  const [seriesCreated, setSeriesCreated] = useState<number>();
  const pending = useRef(false);
  const [agendaQueued, setAgendaQueued] = useState(false);
  const [starting, setStarting] = useState(false);
  const [timerError, setTimerError] = useState(false);
  const playNow = async (key: string) => {
    setStarting(true);
    setTimerError(false);
    try {
      const timer = await openReservedTimer(gameId, key);
      router.setParams({ section: 'sessions', plan: timer.planKey ?? '', reservation: timer.planKey ?? '',
        timerRefresh: String(Date.now()) });
    } catch { setTimerError(true); }
    finally { setStarting(false); }
  };
  useEffect(() => { setSaved(undefined); }, [data]);
  useEffect(() => {
    setWhen(plan ? localDay(plan.start) + 'T' + localHm(plan.start) : '');
    setDuration(String(plan?.minutes ?? 60));
  }, [plan?.start, plan?.minutes]);

  const updatePlan = async (action: PlanUpdate, update: () => Promise<void>) => {
    if (pending.current) return;
    pending.current = true;
    setBusy(action);
    setStatus(undefined);
    setSeriesCreated(undefined);
    setAgendaQueued(false);
    try {
      await update();
      setAttempt((n) => n + 1);
    } catch { setStatus(action === 'unlink' ? 'unlinkError' : 'saveError'); }
    finally {
      pending.current = false;
      setBusy(undefined);
    }
  };

  const save = (value: PlayPlan | null, notice: 'saved' | 'postponed' | 'cancelled' = value ? 'saved' : 'cancelled') =>
    updatePlan('save', async () => {
      const result = await changePlayPlan(gameId, value, { key: adding ? undefined : selectedKey, create: adding });
      if (!adding) setSaved(result.plan);
      else cancelNew();
      setStatus(notice);
      setAgendaQueued(Boolean(result.agendaQueued));
    });

  const bookSeries = (source: PlayPlan) => updatePlan('series', async () => {
    const plans = upcomingWeeks(source.start, SERIES_WEEKS).map((start) => ({ start, minutes: source.minutes }));
    const result = await addPlayPlans(gameId, plans);
    setSeriesCreated(result.created);
  });

  const unlink = (key: string, sessionId: string) => updatePlan('unlink', async () => {
    const result = await unlinkReservedSession(gameId, key, sessionId);
    setStatus('unlinked');
    setAgendaQueued(Boolean(result.agendaQueued));
    onSessionUnlinked?.();
  });

  const reservation = data?.reservation;
  const publicationUri = data?.publicationUri ?? data?.familyUri;
  const played = data?.played;
  const planned = played?.planned?.key === reservation?.key ? reservation : played?.planned;
  const archived = Boolean(selectedKey && selectedKey !== data?.currentKey);
  const showEditor = !selectedKey || reservation?.state === 'planned' || adding;
  const history = data?.history.filter((entry) => entry.state !== 'planned') ?? [];
  const format = new Intl.DateTimeFormat(i18n.language, { dateStyle: 'medium', timeStyle: 'short' });
  const start = new Date(when);
  const minutes = Number(duration);
  const canSave = Number.isFinite(start.getTime()) && Number.isFinite(minutes) && minutes > 0;
  const postpone = () => {
    const tomorrow = new Date(start);
    tomorrow.setDate(tomorrow.getDate() + 1);
    void save({ start: tomorrow.toISOString(), minutes }, 'postponed');
  };
  const reservationStatus = (entry: Reservation) => t(needsSession(entry) ? 'playPlan.state_unlogged' : 'playPlan.state_' + entry.state);
  const recordReserved = (key: string) => router.setParams({ section: 'sessions', plan: key });
  return (
    <View style={s.card} testID="play-plan">
      <Text accessibilityRole="header" style={font.h2}>{t(selectedKey ? 'playPlan.reservationTitle' : 'playPlan.title')}</Text>
      {selectedKey ? (
        <Pressable accessibilityRole="link" style={s.action} onPress={() => router.setParams({ section: 'plan', reservation: '' })}>
          <Text style={s.link}>{t('playPlan.backToPlans')}</Text>
        </Pressable>
      ) : null}
      {selectedKey && data && !reservation ? <Text style={font.muted}>{t('playPlan.missing')}</Text> : null}
      {reservation && (selectedKey || reservation.state === 'cancelled' || needsSession(reservation)) ? (
        <Text style={font.body} testID="reservation-detail">
          {t('playPlan.summary', { date: format.format(new Date(reservation.start)), minutes: reservation.minutes })}
          {' · '}{reservationStatus(reservation)}
        </Text>
      ) : null}
      {publicationUri && reservation ? (
        <MemoryPublication key={publicationUri} kind="reservationMemory" address={publicationUri}
          publish={(language, requestId) => publishReservation(gameId, reservation.key, language, requestId)} />
      ) : null}
      {!adding && reservation && needsSession(reservation) ? (
        <Pressable accessibilityRole="link" style={s.action} onPress={() => recordReserved(reservation.key)}>
          <Text style={s.link}>{t('playPlan.logReserved')}</Text>
        </Pressable>
      ) : null}
      {loading ? <Text style={font.muted}>{t('playPlan.loading')}</Text> : null}
      {error ? (
        <View style={s.buttons}>
          <Text accessibilityRole="alert" style={s.error}>{t('playPlan.loadError')}</Text>
          <Pressable accessibilityRole="button" style={s.action} onPress={() => setAttempt((n) => n + 1)}>
            <Text style={s.link}>{t('common.retry')}</Text>
          </Pressable>
        </View>
      ) : null}
      {data && !error && showEditor ? (
        <>
          {!adding && !selectedKey && plan ? (
            <Pressable accessibilityRole="button" style={s.action} onPress={() => startNew()}>
              <Text style={s.link}>{t('playPlan.addAnother')}</Text>
            </Pressable>
          ) : null}
          {adding ? <Text accessibilityRole="header" style={font.h2}>{t('playPlan.newReservation')}</Text> : null}
          <View style={s.fields}>
            <View style={s.date}>
              <Text style={font.muted}>{t('playPlan.when')}</Text>
              <input ref={dateInput} type="datetime-local" value={when} aria-label={t('playPlan.when')} style={inputStyle}
                disabled={!!busy} onChange={(event) => setWhen(event.target.value)} />
            </View>
            <View style={s.duration}>
              <Text style={font.muted}>{t('playPlan.minutes')}</Text>
              <input type="number" value={duration} aria-label={t('playPlan.minutes')} style={inputStyle}
                disabled={!!busy} onChange={(event) => setDuration(event.target.value)} />
            </View>
          </View>
          <View style={s.buttons}>
            <Pressable accessibilityRole="button" style={s.action} disabled={!canSave || !!busy}
              onPress={() => save({ start: start.toISOString(), minutes })}>
              <Text style={s.link}>{t(busy === 'save' ? 'playPlan.saving' : 'playPlan.save')}</Text>
            </Pressable>
            {adding ? (
              <Pressable accessibilityRole="button" style={s.action} onPress={cancelNew}>
                <Text style={font.muted}>{t('common.cancel')}</Text>
              </Pressable>
            ) : null}
            {!adding && plan && reservation?.state === 'planned' && played?.planned?.key !== reservation.key ? (
              <>
                <Pressable accessibilityRole="button" disabled={starting} style={[s.action, s.playNow]}
                  onPress={() => void playNow(reservation.key)}>
                  <Text style={s.playNowLabel}>{t(starting ? 'playPlan.startingTimer' : 'playPlan.playNow')}</Text>
                </Pressable>
                <Pressable accessibilityRole="link" style={s.action}
                  onPress={() => recordReserved(reservation.key)}>
                  <Text style={s.link}>{t('playPlan.logReserved')}</Text>
                </Pressable>
                <Pressable accessibilityRole="button" disabled={!canSave || !!busy} style={s.action} onPress={postpone}>
                  <Text style={s.link}>{t('playPlan.postponeDay')}</Text>
                </Pressable>
                <Pressable accessibilityRole="button" disabled={!!busy} style={s.action}
                  onPress={() => void bookSeries(reservation)}>
                  <Text style={s.link}>{t(busy === 'series' ? 'playPlan.saving' : 'playPlan.bookSeries', { count: SERIES_WEEKS })}</Text>
                </Pressable>
              </>
            ) : null}
            {!adding && plan ? (
              <Pressable accessibilityRole="button" style={s.action} disabled={!!busy} onPress={() => save(null)}>
                <Text style={font.muted}>{t('playPlan.remove')}</Text>
              </Pressable>
            ) : null}
          </View>
          {seriesCreated !== undefined ? (
            <Text accessibilityLiveRegion="polite" style={font.muted}>
              {seriesCreated ? t('playPlan.seriesCreated', { count: seriesCreated }) : t('playPlan.seriesExists')}
            </Text>
          ) : null}
        </>
      ) : null}
      {played && planned ? (
        <View testID="play-reservation-session">
          <Text style={font.body}>{t('playPlan.expected', { date: format.format(new Date(planned.start)), minutes: planned.minutes })}</Text>
          <Text style={font.body}>{t('playPlan.actual', { date: format.format(new Date(played.playedAt)), minutes: played.minutes })}</Text>
          <Pressable accessibilityRole="link" style={s.action}
            onPress={() => router.push({ pathname: '/journal', params: { game: played.gameId, session: played.sessionId } })}>
            <Text style={s.link}>{t('playPlan.openPlayed')}</Text>
          </Pressable>
          <CopyPlayLink key={played.uri} address={played.uri} label={t('journal.copy')} copiedLabel={t('journal.copied')} />
          <ReplayLinks session={played} />
          {reservation && played.planned?.key === reservation.key && !adding ? (
            <Pressable accessibilityRole="button" disabled={!!busy} style={s.action}
              onPress={() => void unlink(reservation.key, played.sessionId)}>
              <Text style={s.link}>{t(busy === 'unlink' ? 'playPlan.saving' : 'playPlan.unlinkSession')}</Text>
            </Pressable>
          ) : null}
          {!adding ? (
            <Pressable accessibilityRole="button" style={s.action} onPress={() => startNew(planned)}>
              <Text style={s.link}>{t('playPlan.repeatReservation')}</Text>
            </Pressable>
          ) : null}
        </View>
      ) : null}
      {status === 'unlinked' || status === 'unlinkError' ? (
        <Text accessibilityLiveRegion="polite" accessibilityRole={status === 'unlinkError' ? 'alert' : undefined}
          style={status === 'unlinkError' ? s.error : font.muted}>{t('playPlan.' + status)}</Text>
      ) : null}
      {!archived || reservation || deliveryId || purchaseKey ? (
        <GameHandoffs key={purchaseKey || (focusPurchase ? 'purchase' : 'default')} focusPurchase={focusPurchase}
          refreshVersion={attempt} gameId={gameId} reservation={reservation} selectedKey={archived ? selectedKey : undefined}
          upcomingCount={data?.scheduled.filter(({ start, minutes }) => Date.parse(start) + minutes * 60_000 > Date.now()).length ?? 0}
          deliveryId={deliveryId} purchaseKey={purchaseKey} />
      ) : null}
      {data?.scheduled.length && (data.scheduled.length > 1 || data.scheduled[0].key !== reservation?.key) ? (
        <View style={s.history} testID="scheduled-reservations">
          <Text accessibilityRole="header" style={font.h2}>{t('playPlan.agenda')}</Text>
          {data.scheduled.map((entry) => (
            <Pressable key={entry.key} accessibilityRole="link" aria-current={selectedKey === entry.key ? 'true' : undefined}
              onPress={() => router.setParams({ section: 'plan', reservation: entry.key })} style={s.historyLink}>
              <Text style={s.link}>{t('playPlan.summary', { date: format.format(new Date(entry.start)), minutes: entry.minutes })}</Text>
            </Pressable>
          ))}
        </View>
      ) : null}
      {history.length ? (
        <View style={s.history} testID="reservation-history">
          <Text accessibilityRole="header" style={font.h2}>{t('playPlan.history')}</Text>
          {history.map((entry) => (
            <Pressable key={entry.key} accessibilityRole="link" aria-current={selectedKey === entry.key ? 'true' : undefined}
              onPress={() => router.setParams({ section: 'plan', reservation: entry.key })} style={s.historyLink}>
              <Text style={s.link}>{t('playPlan.summary', { date: format.format(new Date(entry.start)), minutes: entry.minutes })}</Text>
              <Text style={font.muted}>{reservationStatus(entry)}</Text>
            </Pressable>
          ))}
        </View>
      ) : null}
      {timerError ? <Text accessibilityRole="alert" style={s.error}>{t('playPlan.startTimerError')}</Text> : null}
      {agendaQueued ? <Text accessibilityLiveRegion="polite" style={font.muted}>{t('playPlan.agendaQueued')}</Text> : null}
      {status && status !== 'unlinked' && status !== 'unlinkError' ? (
        <Text accessibilityLiveRegion="polite" style={status === 'saveError' ? s.error : font.muted}>{t('playPlan.' + status)}</Text>
      ) : null}
    </View>
  );
}

const inputStyle: React.CSSProperties = {
  color: colors.text, background: colors.surfaceAlt, border: '1px solid ' + colors.border, colorScheme: 'dark',
  borderRadius: radius.sm, minHeight: 44, minWidth: 0, width: '100%', boxSizing: 'border-box', padding: '0 8px', font: 'inherit',
};

const s = StyleSheet.create({
  card: { marginHorizontal: space(4), marginTop: space(4), padding: space(3), borderWidth: 1, borderColor: colors.border, borderRadius: radius.md, backgroundColor: colors.surface, gap: space(2) },
  history: { gap: space(2), paddingTop: space(3), borderTopWidth: 1, borderTopColor: colors.border },
  historyLink: { minHeight: 44, paddingVertical: space(2), borderRadius: radius.sm },
  fields: { flexDirection: 'row', flexWrap: 'wrap', gap: space(2) },
  date: { flexGrow: 1, flexBasis: 185, maxWidth: 300, gap: space(1) },
  duration: { flexBasis: 100, gap: space(1) },
  buttons: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: space(3) },
  action: { minHeight: 44, justifyContent: 'center' },
  playNow: { paddingHorizontal: space(3), borderRadius: radius.sm, backgroundColor: colors.accent },
  playNowLabel: { ...font.body, color: colors.accentInk, fontWeight: '700' },
  link: { ...font.body, color: colors.accent, fontWeight: '700' },
  error: { ...font.body, color: colors.danger },
});

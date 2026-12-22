import React, { useCallback, useEffect, useRef, useState } from 'react';
import { View, Text, TextInput, Pressable, StyleSheet } from 'react-native';
import { useTranslation } from 'react-i18next';
import { Link, useRouter } from 'expo-router';
import { familyWeb } from './FamilyRelated';
import { colors, space, font, radius, tap, bold, medium, size, web } from './theme';
import { data, type GameSession } from './db';
import { localDay, localHm } from './dates';
import { useCopilotView } from './copilotRegistry';
import { refreshAllQueries } from './useData';
import { SessionTimerControls } from './SessionTimerControls';
import { linkSessionToReservation } from './db/localapi';
import { ReplayLinks } from './ReplayLinks';

const copy = {
  en: {
    edit: 'Edit session', save: 'Save changes', cancel: 'Cancel',
    loading: 'Loading sessions…', retry: 'Retry',
    loadError: 'Could not load the sessions.', saveError: 'Could not save the session. Try again.',
  },
  es: {
    edit: 'Editar sesión', save: 'Guardar cambios', cancel: 'Cancelar',
    loading: 'Cargando sesiones…', retry: 'Reintentar',
    loadError: 'No se han podido cargar las sesiones.', saveError: 'No se ha podido guardar la sesión. Inténtalo de nuevo.',
  },
};

type SessionInput = { minutes: number; notes?: string; playedAt?: string; sessionId?: string; planKey?: string };
type ReservationLink = { sessionId: string; planKey: string };

function SessionFields({ minutes, notes, onMinutes, onNotes }: {
  minutes: string;
  notes: string;
  onMinutes: (value: string) => void;
  onNotes: (value: string) => void;
}) {
  const { t } = useTranslation();
  return (
    <View style={s.formRow}>
      <TextInput value={minutes} onChangeText={onMinutes} accessibilityLabel={t('sessions.minutes')} placeholder={t('sessions.minutes')}
        placeholderTextColor={colors.textMuted} keyboardType="numeric" style={[s.input, s.minutes]} />
      <TextInput value={notes} onChangeText={onNotes} accessibilityLabel={t('sessions.notes')} placeholder={t('sessions.notes')}
        placeholderTextColor={colors.textMuted} style={[s.input, s.notes]} />
    </View>
  );
}

export function SessionsCard({ gameId, planKey, timerRefresh, refreshVersion, onLogged, onOpenReservation }: {
  gameId: number; planKey?: string; timerRefresh?: string; refreshVersion?: number; onLogged?: () => void;
  onOpenReservation?: (key: string) => void;
}) {
  const { t, i18n } = useTranslation();
  const router = useRouter();
  const labels = copy[i18n.language.startsWith('es') ? 'es' : 'en'];
  const [sessions, setSessions] = useState<GameSession[]>();
  const [loadError, setLoadError] = useState(false);
  const [saveError, setSaveError] = useState(false);
  const [agendaQueued, setAgendaQueued] = useState(false);
  const [linked, setLinked] = useState(false);
  const [minutes, setMinutes] = useState('');
  const [playedWhen, setPlayedWhen] = useState('');
  const [notes, setNotes] = useState('');
  const [edit, setEdit] = useState<{ row: GameSession; minutes: string; notes: string }>();
  const [busy, setBusy] = useState(false);
  const pending = useRef(false);
  const manual = useRef<{ sessionId: string; playedAt: string } | undefined>(undefined);
  const request = useRef(0);
  const supported = !!data.logSession && !!data.getSessions;
  useCopilotView('session', { editor: { kind: 'game', fields: {
    session_id: edit?.row.sessionId, session_minutes: edit?.minutes ?? minutes, session_notes: edit?.notes ?? notes,
    session_played_at: edit?.row.playedAt ?? (playedWhen || undefined),
  } } }, [edit, minutes, notes, playedWhen]);

  const load = useCallback(async () => {
    if (!data.getSessions) return;
    const generation = ++request.current;
    setLoadError(false);
    try {
      const result = await data.getSessions(gameId);
      if (request.current === generation) setSessions(result);
    } catch { if (request.current === generation) setLoadError(true); }
  }, [gameId]);
  useEffect(() => {
    setSessions(undefined);
    setEdit(undefined);
    setPlayedWhen('');
    manual.current = undefined;
    setSaveError(false);
    void load();
    return () => { request.current++; };
  }, [load]);
  useEffect(() => {
    if (refreshVersion) void load();
  }, [load, refreshVersion]);

  if (!supported) return null;
  const n = Math.round(Number(minutes));
  const valid = Number.isFinite(n) && n > 0;
  const editMinutes = Number(edit?.minutes.trim().replace(',', '.'));
  const validEdit = Boolean(edit?.minutes.trim()) && Number.isFinite(editMinutes) && editMinutes >= 0;

  const save = async (session: SessionInput | ReservationLink) => {
    setAgendaQueued(false);
    setLinked(false);
    const result = 'minutes' in session ? await data.logSession!(gameId, session) : await linkSessionToReservation(gameId, session);
    setAgendaQueued(Boolean(result?.agendaQueued));
    await load();
    onLogged?.();
    if (session.planKey) {
      if (session.planKey === planKey) router.setParams({ plan: '' });
      refreshAllQueries();
    }
  };
  const saveNew = async (session: SessionInput) => {
    await save(session);
    setMinutes('');
    setNotes('');
  };
  const submit = async (kind: 'new' | 'edit' | 'link', row?: GameSession) => {
    if (pending.current) return;
    pending.current = true;
    setBusy(true);
    setSaveError(false);
    try {
      if (kind === 'edit' && edit && validEdit) {
        const { sessionId, playedAt } = edit.row;
        await save({ sessionId, playedAt, minutes: editMinutes, notes: edit.notes.trim() });
        setEdit(undefined);
      } else if (kind === 'link' && row && planKey) {
        await save({ sessionId: row.sessionId, planKey });
        setLinked(true);
      } else if (kind === 'new' && valid) {
        manual.current ??= {
          sessionId: 'manual-' + (globalThis.crypto?.randomUUID?.() ?? Date.now().toString(36) + Math.random().toString(36).slice(2)),
          playedAt: new Date().toISOString(),
        };
        const playedAt = playedWhen ? new Date(playedWhen).toISOString() : manual.current.playedAt;
        await saveNew({ ...manual.current, playedAt, minutes: n, planKey, notes: notes.trim() || undefined });
        manual.current = undefined;
        setPlayedWhen('');
      }
    } catch { setSaveError(true); }
    finally {
      pending.current = false;
      setBusy(false);
    }
  };

  return (
    <View style={s.card} testID="sessions-card">
      <View style={[s.actions, web && { alignItems: 'center' as const }]}>
        <Text style={[font.h2, s.notes]}>{t('sessions.title')}</Text>
        {familyWeb ? <Pressable accessibilityRole="link" style={s.action} onPress={() =>
          router.push({ pathname: '/journal', params: { game: String(gameId) } })}>
          <Text style={s.actionText}>{t('journal.gameDiary')}</Text>
        </Pressable> : null}
      </View>
      <SessionFields minutes={minutes} notes={notes} onMinutes={setMinutes} onNotes={setNotes} />
      {familyWeb ? (
        <View style={s.date}>
          <Text style={font.muted}>{t('sessions.playedAt')}</Text>
          {React.createElement('input', {
            type: 'datetime-local', value: playedWhen, 'aria-label': t('sessions.playedAt'), disabled: busy,
            onChange: (event: React.ChangeEvent<HTMLInputElement>) => setPlayedWhen(event.target.value),
            style: { minHeight: tap, minWidth: 0, padding: '0 8px', color: colors.text,
              backgroundColor: colors.surfaceAlt, borderRadius: radius.sm, border: '1px solid ' + colors.border },
          })}
        </View>
      ) : null}
      <Pressable accessibilityRole="button" style={[s.btn, !valid && s.disabled]} onPress={() => submit('new')} disabled={!valid || busy}>
        <Text style={s.btnText}>{t('sessions.log')}</Text>
      </Pressable>
      {planKey ? <Text style={font.muted}>{t('playPlan.logging')}</Text> : null}
      <SessionTimerControls key={gameId} gameId={gameId} notes={notes} planKey={planKey} refresh={timerRefresh} onSave={saveNew} />
      {agendaQueued ? <Text accessibilityLiveRegion="polite" style={font.muted}>{t('playPlan.agendaQueued')}</Text> : null}
      {linked ? <Text accessibilityLiveRegion="polite" style={font.muted}>{t('sessions.linkedToReservation')}</Text> : null}
      {saveError ? <Text accessibilityRole="alert" style={s.error}>{labels.saveError}</Text> : null}
      {loadError ? (
        <View style={s.row}>
          <Text accessibilityRole="alert" style={[s.error, s.notes]}>{labels.loadError}</Text>
          <Pressable accessibilityRole="button" style={s.action} onPress={load}><Text style={s.actionText}>{labels.retry}</Text></Pressable>
        </View>
      ) : !sessions ? <Text accessibilityLiveRegion="polite" style={font.muted}>{labels.loading}</Text> : null}
      {sessions?.length === 0 && !loadError ? <Text style={font.muted}>{t('sessions.none')}</Text> : null}
      {sessions?.slice(0, 8).map((row) => (
        <View key={row.sessionId} style={s.entry} testID="recent-session">
          <View style={s.entryHeader}>
            <View style={s.entryStamp}>
              <Text style={font.muted}>{familyWeb ? new Intl.DateTimeFormat(i18n.language, { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }).format(new Date(row.playedAt)) : localDay(row.playedAt) + ' · ' + localHm(row.playedAt)}</Text>
              <Text style={s.actionText}>{t('sessions.min', { n: row.minutes })}</Text>
            </View>
            <View style={s.actions}>
              {familyWeb ? (
                <Link asChild href={{ pathname: '/journal', params: { game: String(gameId), session: row.sessionId } }}>
                  <Pressable accessibilityRole="link" style={s.action}>
                    <Text style={s.actionText}>{t('sessions.openInDiary')}</Text>
                  </Pressable>
                </Link>
              ) : null}
              {row.planned && onOpenReservation ? (
                <Pressable accessibilityRole="link" style={s.action} onPress={onOpenReservation.bind(null, row.planned.key)}>
                  <Text style={s.actionText}>{t('playPlan.openReservation')}</Text>
                </Pressable>
              ) : null}
              <Pressable accessibilityRole="button" style={s.action} disabled={busy} onPress={() => {
                setSaveError(false);
                setEdit({ row, minutes: String(row.minutes), notes: row.notes ?? '' });
              }}><Text style={s.actionText}>{labels.edit}</Text></Pressable>
            </View>
          </View>
          {row.notes ? <Text style={font.body}>{row.notes}</Text> : null}
          {familyWeb ? <ReplayLinks session={row} /> : null}
          {familyWeb && planKey && !row.planned ? (
            <Pressable accessibilityRole="button" disabled={busy} style={s.action} onPress={() => void submit('link', row)}>
              <Text style={s.actionText}>{t('sessions.linkToReservation')}</Text>
            </Pressable>
          ) : null}
          {edit?.row.sessionId === row.sessionId ? (
            <View style={s.editor}>
              <SessionFields minutes={edit.minutes} notes={edit.notes}
                onMinutes={(value) => setEdit({ ...edit, minutes: value })} onNotes={(value) => setEdit({ ...edit, notes: value })} />
              <View style={s.actions}>
                <Pressable accessibilityRole="button" disabled={busy || !validEdit} style={[s.btn, !validEdit && s.disabled]}
                  onPress={() => submit('edit')}><Text style={s.btnText}>{labels.save}</Text></Pressable>
                <Pressable accessibilityRole="button" disabled={busy} style={s.action} onPress={() => {
                  setEdit(undefined);
                  setSaveError(false);
                }}><Text style={s.actionText}>{labels.cancel}</Text></Pressable>
              </View>
            </View>
          ) : null}
        </View>
      ))}
    </View>
  );
}

const s = StyleSheet.create({
  card: { marginHorizontal: space(4), marginTop: space(4), padding: space(3), borderRadius: radius.md, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface, gap: space(2) },
  date: { gap: space(1), alignSelf: 'stretch' },
  formRow: { flexDirection: 'row', gap: space(2) },
  input: { backgroundColor: colors.surfaceAlt, borderWidth: 1, borderColor: colors.border, borderRadius: radius.md, paddingHorizontal: space(3), minHeight: tap, color: colors.text, fontSize: size(14) },
  minutes: { width: web ? 136 : 104 },
  notes: { flex: 1, minWidth: 0 },
  btn: { backgroundColor: colors.accent, borderRadius: radius.md, minHeight: tap, justifyContent: 'center', alignItems: 'center', paddingHorizontal: space(3) },
  btnText: { color: colors.accentInk, fontWeight: bold },
  disabled: { opacity: 0.5 },
  entry: { borderTopWidth: 1, borderColor: colors.border, paddingVertical: space(2), gap: space(1) },
  entryHeader: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', columnGap: space(2) },
  entryStamp: { flexGrow: 1, flexBasis: 105 },
  row: { flexDirection: 'row', alignItems: 'center', gap: space(2) },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: space(2) },
  action: { minHeight: tap, paddingHorizontal: space(2), justifyContent: 'center' },
  actionText: { color: colors.link, fontWeight: medium },
  error: { ...font.body, color: colors.danger },
  editor: { gap: space(2), paddingTop: space(2) },
});

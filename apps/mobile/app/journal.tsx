import React, { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useTranslation } from 'react-i18next';
import { loadJournal, loadJournalEntry, LocalApiError, publishJournalEntry, type JournalFilters, type JournalSession } from '../src/db/localapi';
import { localDay, localHm } from '../src/dates';
import { familyWeb, focusSection } from '../src/FamilyRelated';
import { colors, font, radius, space } from '../src/theme';
import { refreshAllQueries, useQuery } from '../src/useData';
import { data } from '../src/db';
import { ReservationDestinationLink } from '../src/ReservationDestinationLink';
import { ReplayLinks } from '../src/ReplayLinks';
import { MemoryPublication } from '../src/MemoryPublication';

const PAGE_SIZE = 20;
const EMPTY = { q: '', from: '', to: '' };

function localBoundary(day: string, end = false) {
  if (!day) return undefined;
  const date = new Date(day + (end ? 'T23:59:59.999' : 'T00:00:00'));
  return Number.isNaN(date.getTime()) ? undefined : date.toISOString();
}

function DateField({ label, value, onChange }: { label: string; value: string; onChange: (value: string) => void }) {
  return (
    <View style={s.dateField}>
      <Text style={font.muted}>{label}</Text>
      {React.createElement('input', {
        type: 'date', 'aria-label': label, value, onChange: (event: React.ChangeEvent<HTMLInputElement>) => onChange(event.target.value),
        style: { colorScheme: 'dark', minWidth: 0, minHeight: 44, padding: '0 8px', color: colors.text,
          backgroundColor: colors.surface, borderRadius: radius.sm, border: '1px solid ' + colors.border },
      })}
    </View>
  );
}

export default function JournalScreen() {
  const { t } = useTranslation();
  const router = useRouter();
  const { game, session } = useLocalSearchParams<{ game?: string; session?: string }>();
  const [draft, setDraft] = useState(EMPTY);
  const [applied, setApplied] = useState(EMPTY);
  const [withReplay, setWithReplay] = useState(false);
  const [offset, setOffset] = useState(0);
  useEffect(() => { setOffset(0); }, [game]);
  const apply = () => { setApplied({ ...draft, q: draft.q.trim() }); setOffset(0); };
  const clear = () => { setDraft(EMPTY); setApplied(EMPTY); setWithReplay(false); setOffset(0); };
  const back = () => router.canGoBack() ? router.back() : router.replace('/history');
  const filters = { q: applied.q, game, from: localBoundary(applied.from), to: localBoundary(applied.to, true), withReplay, offset, limit: PAGE_SIZE };

  return (
    <SafeAreaView style={s.screen} edges={['top']}>
      <View style={s.header}>
        <Pressable accessibilityRole="button" accessibilityLabel={t('journal.back')} style={s.action} onPress={back}>
          <Ionicons name="chevron-back" size={24} color={colors.text} />
        </Pressable>
        <Text accessibilityRole="header" style={[font.h1, { flex: 1 }]}>{t('journal.title')}</Text>
        {familyWeb ? <Pressable accessibilityRole="link" style={s.action} onPress={() => router.push('/calendar')}><Text style={s.link}>{t('calendar.title')}</Text></Pressable> : null}
      </View>
      {familyWeb ? (
        <ScrollView contentContainerStyle={s.body}>
          {game && session ? (
            <JournalExact key={JSON.stringify([game, session])} game={game} session={session} />
          ) : <>
          <View style={s.controls}>
            <TextInput value={draft.q} onChangeText={(q) => setDraft((d) => ({ ...d, q }))} accessibilityLabel={t('journal.query')}
              placeholder={t('journal.query')} placeholderTextColor={colors.textMuted} style={s.search} onSubmitEditing={apply} returnKeyType="search" />
            <View style={s.dates}>
              <DateField label={t('journal.from')} value={draft.from} onChange={(from) => setDraft((d) => ({ ...d, from }))} />
              <DateField label={t('journal.to')} value={draft.to} onChange={(to) => setDraft((d) => ({ ...d, to }))} />
            </View>
            <View style={s.actions}>
              <label style={{ display: 'flex', alignItems: 'center', gap: space(1), minHeight: 44 }}>
                <input type="checkbox" checked={withReplay}
                  onChange={(event) => { setWithReplay(event.target.checked); setOffset(0); }}
                  style={{ accentColor: colors.accent, width: 18, height: 18 }} />
                <Text style={font.body}>{t('journal.withReplay')}</Text>
              </label>
              <Pressable accessibilityRole="button" onPress={apply} style={s.action}><Text style={s.link}>{t('journal.apply')}</Text></Pressable>
              {(draft.q || draft.from || draft.to || withReplay) ? (
                <Pressable accessibilityRole="button" onPress={clear} style={s.action}><Text style={font.body}>{t('journal.clear')}</Text></Pressable>
              ) : null}
              {game ? (
                <Pressable accessibilityRole="button" onPress={() => router.replace('/journal')} style={s.action}>
                  <Text style={s.link}>{t('journal.allGames')}</Text>
                </Pressable>
              ) : null}
            </View>
          </View>
          <JournalResults key={JSON.stringify(filters)} filters={filters} onPage={setOffset} />
          </>}
        </ScrollView>
      ) : <Text style={s.unavailable}>{t('journal.webOnly')}</Text>}
    </SafeAreaView>
  );
}

function JournalExact({ game, session }: { game: string; session: string }) {
  const { t } = useTranslation();
  const router = useRouter();
  const [attempt, setAttempt] = useState(0);
  const { loading, error, data } = useQuery(() => loadJournalEntry(game, session), [attempt]);
  const missing = error instanceof LocalApiError && error.status === 404;
  const entry = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (data?.sessionId && entry.current) focusSection(entry.current);
  }, [data?.sessionId]);
  return (
    <View style={s.results} testID="journal-exact">
      {loading ? <ActivityIndicator accessibilityLabel={t('history.loading')} color={colors.accent} /> : null}
      {error ? <Text accessibilityRole="alert" style={font.body}>{t(missing ? 'journal.missing' : 'history.error')}</Text> : null}
      {error && !missing ? (
        <Pressable accessibilityRole="button" style={s.action} onPress={() => setAttempt((n) => n + 1)}>
          <Text style={s.link}>{t('common.retry')}</Text>
        </Pressable>
      ) : null}
      {data && React.createElement('div', { ref: entry, tabIndex: -1, 'data-testid': 'journal-exact-target' },
        <JournalEntry session={data} />)}
      <Pressable accessibilityRole="link" style={s.action} onPress={() => router.replace({ pathname: '/journal', params: { game } })}>
        <Text style={s.link}>{t('journal.gameDiary')}</Text>
      </Pressable>
    </View>
  );
}

function JournalEntry({ session }: { session: JournalSession }) {
  const { t } = useTranslation();
  const router = useRouter();
  const [edit, setEdit] = useState<{ minutes: string; notes: string }>();
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const minutes = Number(edit?.minutes.trim().replace(',', '.'));
  const valid = Boolean(edit?.minutes.trim()) && Number.isFinite(minutes) && minutes >= 0;
  const save = async () => {
    if (!edit || !valid || busy) return;
    setBusy(true);
    setFailed(false);
    try {
      await data.logSession!(session.tvdbId!, { sessionId: session.sessionId, playedAt: session.playedAt, minutes, notes: edit.notes.trim() });
      setEdit(undefined);
      refreshAllQueries();
    } catch { setFailed(true); }
    finally { setBusy(false); }
  };
  return (
    <View style={s.entry} testID="journal-entry">
      <Pressable accessibilityRole="link" disabled={!session.tvdbId} onPress={() =>
        router.push({ pathname: '/show/[id]', params: { id: String(session.tvdbId), section: 'sessions' } })} style={s.action}>
        <Text style={s.link}>{session.title}</Text>
      </Pressable>
      <Text style={font.muted}>{localDay(session.playedAt)} · {localHm(session.playedAt)} · {t('sessions.min', { n: session.minutes })}</Text>
      {session.notes && !edit ? <Text style={font.body}>{session.notes}</Text> : null}
      {!session.tvdbId || !data.logSession ? null : edit ? (
        <View style={s.results}>
          <View style={s.fields}>
            <TextInput value={edit.minutes} onChangeText={(value) => setEdit({ ...edit, minutes: value })} accessibilityLabel={t('sessions.minutes')}
              placeholder={t('sessions.minutes')} placeholderTextColor={colors.textMuted} keyboardType="numeric" style={[s.search, s.minutes]} />
            <TextInput value={edit.notes} onChangeText={(value) => setEdit({ ...edit, notes: value })} accessibilityLabel={t('sessions.notes')}
              placeholder={t('sessions.notes')} placeholderTextColor={colors.textMuted} style={[s.search, s.notes]} />
          </View>
          {failed ? <Text accessibilityRole="alert" style={s.error}>{t('journal.saveError')}</Text> : null}
          <View style={s.actions}>
            <Pressable accessibilityRole="button" disabled={!valid || busy} style={[s.save, !valid && s.disabled]} onPress={() => void save()}>
              <Text style={s.saveText}>{t('journal.save')}</Text>
            </Pressable>
            <Pressable accessibilityRole="button" disabled={busy} style={s.action} onPress={() => { setEdit(undefined); setFailed(false); }}>
              <Text style={s.link}>{t('journal.cancel')}</Text>
            </Pressable>
          </View>
        </View>
      ) : (
        <Pressable accessibilityRole="button" style={s.action} onPress={() => setEdit({ minutes: String(session.minutes), notes: session.notes ?? '' })}>
          <Text style={s.link}>{t('journal.edit')}</Text>
        </Pressable>
      )}
      {session.planned?.key && session.tvdbId ? (
        <Pressable accessibilityRole="link" style={s.action}
          onPress={() => router.push({ pathname: '/show/[id]', params: {
            id: String(session.tvdbId), section: 'plan', reservation: session.planned?.key,
          } })}>
          <Text style={s.link}>{t('playPlan.openReservation')}</Text>
        </Pressable>
      ) : null}
      {session.prepared ? <ReservationDestinationLink destination={session.prepared} /> : null}
      <ReplayLinks session={session} />
      <MemoryPublication kind="journal" address={session.familyUri}
        publish={(language, requestId) => publishJournalEntry(session.gameId, session.sessionId, language, requestId)} />
    </View>
  );
}

function JournalResults({ filters, onPage }: { filters: JournalFilters; onPage: (offset: number) => void }) {
  const { t } = useTranslation();
  const [attempt, setAttempt] = useState(0);
  const { loading, error, data } = useQuery(() => loadJournal(filters), [attempt]);
  return (
    <View style={s.results} testID="journal-results">
      {loading ? <ActivityIndicator accessibilityLabel={t('history.loading')} color={colors.accent} /> : null}
      {error ? (
        <View style={s.actions}>
          <Text accessibilityRole="alert" style={font.body}>{t('history.error')}</Text>
          <Pressable accessibilityRole="button" style={s.action} onPress={() => setAttempt((n) => n + 1)}>
            <Text style={s.link}>{t('common.retry')}</Text>
          </Pressable>
        </View>
      ) : null}
      {data && (data.total === 0 ? <Text style={font.muted}>{t('journal.empty')}</Text> : (
        <>
          <Text accessibilityLiveRegion="polite" style={font.muted}>
            {t('journal.range', { from: filters.offset + 1, to: filters.offset + data.sessions.length, total: data.total })} · {t('journal.time', { n: Math.round(data.minutes).toLocaleString() })}
          </Text>
          {data.sessions.map((session) => <JournalEntry key={JSON.stringify([session.gameId, session.sessionId])} session={session} />)}
          <View style={s.actions}>
            {filters.offset > 0 ? (
              <Pressable accessibilityRole="button" style={s.action} onPress={() => onPage(Math.max(0, filters.offset - PAGE_SIZE))}>
                <Text style={s.link}>{t('journal.previous')}</Text>
              </Pressable>
            ) : null}
            {data.nextOffset !== null ? (
              <Pressable accessibilityRole="button" style={s.action} onPress={() => onPage(data.nextOffset!)}>
                <Text style={s.link}>{t('journal.next')}</Text>
              </Pressable>
            ) : null}
          </View>
        </>
      ))}
    </View>
  );
}

const s = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  header: { flexDirection: 'row', alignItems: 'center', gap: space(3), paddingHorizontal: space(4), borderBottomWidth: 1, borderColor: colors.border },
  body: { padding: space(4), paddingBottom: space(12), gap: space(4) },
  controls: { gap: space(2) },
  dates: { flexDirection: 'row', gap: space(3), flexWrap: 'wrap' },
  dateField: { flexGrow: 1, flexBasis: 140, gap: space(1) },
  search: { ...font.body, minHeight: 44, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border, paddingHorizontal: space(3), borderRadius: radius.sm },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: space(3), alignItems: 'center' },
  action: { minHeight: 44, alignSelf: 'flex-start', justifyContent: 'center' },
  link: { ...font.body, color: colors.accent, fontWeight: '700' },
  results: { gap: space(2) },
  entry: { borderWidth: 1, borderColor: colors.border, borderRadius: radius.md, backgroundColor: colors.surface, padding: space(3), gap: space(1) },
  unavailable: { ...font.muted, margin: space(4) },
  fields: { flexDirection: 'row', gap: space(2) },
  minutes: { width: 104 },
  notes: { flex: 1, minWidth: 0 },
  save: { backgroundColor: colors.accent, borderRadius: radius.md, minHeight: 44, justifyContent: 'center', alignItems: 'center', paddingHorizontal: space(3) },
  saveText: { color: colors.accentInk, fontWeight: '800' },
  disabled: { opacity: 0.5 },
  error: { ...font.body, color: colors.danger },
});

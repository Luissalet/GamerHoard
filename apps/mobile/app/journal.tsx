import React, { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useTranslation } from 'react-i18next';
import { loadJournal, loadJournalEntry, LocalApiError, publishJournalEntry, type JournalFilters, type JournalSession } from '../src/db/localapi';
import { localDay, localHm } from '../src/dates';
import { familyWeb, focusSection } from '../src/FamilyRelated';
import { colors, font, radius, space, tap, medium } from '../src/theme';
import { useQuery } from '../src/useData';
import { ReservationDestinationLink } from '../src/ReservationDestinationLink';
import { ReplayLinks } from '../src/ReplayLinks';
import { MemoryPublication } from '../src/MemoryPublication';
import { Journal } from '../src/web/pages';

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
        style: { minWidth: 0, minHeight: tap, padding: '0 8px', color: colors.text,
          backgroundColor: colors.surface, borderRadius: radius.sm, border: '1px solid ' + colors.border },
      })}
    </View>
  );
}

export default function JournalScreen() {
  return familyWeb ? <Journal /> : <OwnJournalScreen />;
}

function OwnJournalScreen() {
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
        <Text accessibilityRole="header" style={font.h1}>{t('journal.title')}</Text>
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
              <label style={{ display: 'flex', alignItems: 'center', gap: space(1), minHeight: tap }}>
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
  return (
    <View style={s.entry} testID="journal-entry">
      <Pressable accessibilityRole="link" disabled={!session.tvdbId} onPress={() =>
        router.push({ pathname: '/show/[id]', params: { id: String(session.tvdbId), section: 'sessions' } })} style={s.action}>
        <Text style={s.link}>{session.title}</Text>
      </Pressable>
      <Text style={font.muted}>{localDay(session.playedAt)} · {localHm(session.playedAt)} · {t('sessions.min', { n: session.minutes })}</Text>
      {session.notes ? <Text style={font.body}>{session.notes}</Text> : null}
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
            {t('journal.range', { from: filters.offset + 1, to: filters.offset + data.sessions.length, total: data.total })}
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
  search: { ...font.body, minHeight: tap, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border, paddingHorizontal: space(3), borderRadius: radius.sm },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: space(3), alignItems: 'center' },
  action: { minHeight: tap, alignSelf: 'flex-start', justifyContent: 'center' },
  link: { ...font.body, color: colors.link, fontWeight: medium },
  results: { gap: space(2) },
  entry: { borderWidth: 1, borderColor: colors.border, borderRadius: radius.md, backgroundColor: colors.surface, padding: space(3), gap: space(1) },
  unavailable: { ...font.muted, margin: space(4) },
});

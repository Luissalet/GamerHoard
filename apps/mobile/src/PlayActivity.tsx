import React, { useRef, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { useTranslation } from 'react-i18next';
import type { ShowRow } from './db';
import { loadPlayActivity, publishPlayActivity, type ActivityPeriod } from './db/localapi';
import { colors, font, radius, space } from './theme';
import { useQuery } from './useData';

const presets = [7, 30, 90] as const;
type Preset = typeof presets[number];

function recentPeriod(days: Preset): ActivityPeriod {
  const end = new Date();
  const start = new Date(end);
  start.setUTCDate(start.getUTCDate() - days + 1);
  return { from: start.toISOString().slice(0, 10), to: end.toISOString().slice(0, 10) };
}

function dateLabel(date: string, language: string, year?: 'numeric') {
  const instant = new Date(date + 'T00:00:00Z');
  return Number.isNaN(instant.getTime()) ? date
    : new Intl.DateTimeFormat(language, { month: 'short', day: 'numeric', year, timeZone: 'UTC' }).format(instant);
}

export function PlayActivity({ games, initialPeriod }: { games: ShowRow[]; initialPeriod?: ActivityPeriod }) {
  const { t } = useTranslation();
  const [picked, setPicked] = useState<Preset>();
  const period = picked ? recentPeriod(picked) : initialPeriod ?? recentPeriod(7);
  const preset = picked ?? (initialPeriod ? undefined : 7);

  return (
    <View style={s.card} testID="play-activity">
      <Text accessibilityRole="header" style={font.h2}>{t('activity.title')}</Text>
      <View style={s.controls}>
        {presets.map((days) => (
          <Pressable key={days} accessibilityRole="button" accessibilityState={{ selected: preset === days }}
            aria-pressed={preset === days} onPress={() => setPicked(days)} style={[s.preset, preset === days && s.selected]}>
            <Text style={[font.body, preset === days && s.selectedText]}>{t('activity.range', { days })}</Text>
          </Pressable>
        ))}
      </View>
      <ActivityDetails key={period.from + ':' + period.to} games={games} period={period} />
    </View>
  );
}

function ActivityDetails({ games, period }: { games: ShowRow[]; period: ActivityPeriod }) {
  const { t, i18n } = useTranslation();
  const router = useRouter();
  const [attempt, setAttempt] = useState(0);
  const [allDays, setAllDays] = useState(false);
  const { data: report, loading, error } = useQuery(() => loadPlayActivity(period), [attempt]);
  const language = i18n.resolvedLanguage ?? i18n.language;
  const maxDay = report?.days.reduce((max, day) => Math.max(max, day.minutes), 1) ?? 1;
  const number = new Intl.NumberFormat(language);
  const minutes = (value: number) => t('activity.minutes', { value: number.format(value) });
  const selectedDates = dateLabel(period.from, language, 'numeric') + ' – ' + dateLabel(period.to, language, 'numeric');
  const open = (id: string) => {
    const uri = 'hoard://gamerhoard/game/' + encodeURIComponent(id).replace(/[!'()*]/g, (c) =>
      '%' + c.charCodeAt(0).toString(16).toUpperCase());
    const game = games.find((row) => row.family_uri === uri);
    if (game) router.push({ pathname: '/show/[id]', params: { id: String(game.tvdb_id), section: 'sessions' } });
    else if (typeof window !== 'undefined') window.location.assign('/open/game/' + encodeURIComponent(id));
  };

  return (
    <View style={s.details} testID="activity-report">
      <Text style={font.muted}>{selectedDates} · UTC</Text>
      {loading ? <ActivityIndicator accessibilityLabel={t('activity.loading')} color={colors.accent} /> : null}
      {error ? (
        <View style={s.controls}>
          <Text accessibilityRole="alert" style={font.body}>{t('activity.error')}</Text>
          <Pressable accessibilityRole="button" onPress={() => setAttempt((n) => n + 1)} style={s.action}>
            <Text style={s.link}>{t('common.retry')}</Text>
          </Pressable>
        </View>
      ) : null}
      {report ? (
        <>
          <View style={s.metrics}>
            <Text style={s.metric}>{minutes(report.totals.minutes)}</Text>
            <Text style={font.body}>{t('activity.sessions', { count: report.totals.sessions })}</Text>
            <Text style={font.body}>{t('activity.games', { count: report.totals.games })}</Text>
          </View>
          <ActivityPublication period={period} />
          {!report.totals.sessions ? <Text style={font.muted}>{t('activity.empty')}</Text> : (
            <>
              <Text accessibilityRole="header" style={font.h2}>{t('activity.byDay')}</Text>
              {(allDays ? report.days : report.days.slice(-7)).map((row) => (
                <View key={row.date} style={s.day}>
                  <Text style={s.date}>{dateLabel(row.date, language)}</Text>
                  <View style={s.track}>
                    <View style={[s.bar, { width: Math.round(row.minutes / maxDay * 100) + '%' as `${number}%` }]} />
                  </View>
                  <Text style={font.muted}>{minutes(row.minutes)}</Text>
                </View>
              ))}
              {report.days.length > 7 ? (
                <Pressable accessibilityRole="button" onPress={() => setAllDays((value) => !value)} style={s.action}>
                  <Text style={s.link}>{t(allDays ? 'activity.fewerDays' : 'activity.allDays')}</Text>
                </Pressable>
              ) : null}
              <Text accessibilityRole="header" style={font.h2}>{t('activity.byGame')}</Text>
              {report.games.map((game) => (
                <Pressable key={game.gameId} accessibilityRole="link" onPress={() => open(game.gameId)} style={s.game}>
                  <Text style={s.gameTitle}>{game.title}</Text>
                  <Text style={font.muted}>{minutes(game.minutes)}</Text>
                </Pressable>
              ))}
            </>
          )}
        </>
      ) : null}
    </View>
  );
}

function ActivityPublication({ period }: { period: ActivityPeriod }) {
  const { t, i18n } = useTranslation();
  const [publishing, setPublishing] = useState(false);
  const [uri, setUri] = useState<string>();
  const [status, setStatus] = useState<'published' | 'pending' | 'publishError' | 'copied' | 'copyError'>();
  const pending = useRef(false);
  const key = useRef<string>(undefined);
  const publish = async () => {
    if (pending.current) return;
    pending.current = true;
    setPublishing(true);
    setStatus(undefined);
    key.current ??= 'activity-' + (globalThis.crypto?.randomUUID?.() ?? Date.now().toString(36) + Math.random().toString(36).slice(2));
    try {
      const result = await publishPlayActivity(period, i18n.language, key.current);
      if (result.ok) {
        setUri(result.uri);
        setStatus('published');
      } else setStatus(result.queued ? 'pending' : 'publishError');
      if (result.ok || !result.queued) key.current = undefined;
    } catch { setStatus('publishError'); }
    finally {
      pending.current = false;
      setPublishing(false);
    }
  };

  const copy = async () => {
    if (!uri) return;
    try {
      await navigator.clipboard.writeText(uri);
      setStatus('copied');
    } catch { setStatus('copyError'); }
  };

  return (
    <View style={s.publication} testID="activity-publication">
      <View style={s.controls}>
        <Pressable accessibilityRole="button" disabled={publishing} onPress={publish} style={s.action}>
          <Text style={s.link}>{t(publishing ? 'activity.publishing' : uri ? 'activity.republish' : 'activity.publish')}</Text>
        </Pressable>
        {uri && <Pressable accessibilityRole="button" onPress={copy} style={s.action}><Text style={s.link}>{t('activity.copy')}</Text></Pressable>}
      </View>
      {status ? <Text accessibilityLiveRegion="polite" style={font.muted}>{t('activity.' + status)}</Text> : null}
      {status === 'copyError' && uri ? <Text selectable style={font.body}>{uri}</Text> : null}
    </View>
  );
}

const s = StyleSheet.create({
  publication: { borderBottomWidth: 1, borderColor: colors.border, paddingBottom: space(2), gap: space(1) },
  card: { backgroundColor: colors.surface, borderRadius: radius.md, padding: space(3), borderWidth: 1, borderColor: colors.border, gap: space(2) },
  controls: { flexDirection: 'row', flexWrap: 'wrap', gap: space(2), alignItems: 'center' },
  preset: { minHeight: 44, paddingHorizontal: space(3), justifyContent: 'center', borderRadius: radius.sm, borderWidth: 1, borderColor: colors.border },
  selected: { backgroundColor: colors.accent },
  selectedText: { color: colors.accentInk, fontWeight: '700' },
  details: { gap: space(2) },
  metrics: { flexDirection: 'row', flexWrap: 'wrap', gap: space(3), alignItems: 'center', paddingVertical: space(2) },
  metric: { ...font.h2, color: colors.accent },
  day: { flexDirection: 'row', gap: space(2), alignItems: 'center', minHeight: 24 },
  date: { ...font.muted, width: 52 },
  track: { height: 6, backgroundColor: colors.surfaceAlt, borderRadius: radius.pill, overflow: 'hidden', flex: 1 },
  bar: { height: '100%', backgroundColor: colors.accent },
  game: { flexDirection: 'row', minHeight: 44, gap: space(2), alignItems: 'center', borderTopWidth: 1, borderColor: colors.border },
  gameTitle: { ...font.body, color: colors.accent, flex: 1, minWidth: 0 },
  action: { minHeight: 44, alignSelf: 'flex-start', justifyContent: 'center' },
  link: { ...font.body, color: colors.accent, fontWeight: '700' },
});

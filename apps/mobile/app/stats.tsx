import React from 'react';
import { View, Text, ScrollView, Pressable, StyleSheet, ActivityIndicator } from 'react-native';
import { Image } from 'expo-image';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { Ionicons } from '@expo/vector-icons';
import { colors, space, font, radius } from '../src/theme';
import { useQuery } from '../src/useData';
import { posterFor } from '../src/img';
import { genreNameMap, parseGenres } from '../src/genres';
import { categoryOf } from '../src/categories';
import { PlayActivity } from '../src/PlayActivity';
import { familyWeb } from '../src/FamilyRelated';
import { ownedOn, prettyPlat } from '../src/platforms';
import { asGame } from '../src/asGame';
import type { ShowRow } from '../src/db';

function Card({ children, style }: any) { return <View style={[s.card, style]}>{children}</View>; }
function Big({ label, value }: { label: string; value: string | number }) {
  return <View style={{ flex: 1 }}><Text style={font.display}>{typeof value === 'number' ? value.toLocaleString() : value}</Text><Text style={font.muted}>{label}</Text></View>;
}
function Mini({ label, value }: { label: string; value: number }) {
  return <View style={s.mini}><Text style={font.h1}>{(value ?? 0).toLocaleString()}</Text><Text style={[font.muted, { fontSize: 12, textAlign: 'center' }]}>{label}</Text></View>;
}
/** A numbered row of a ranking. It opens the game. */
function Ranked({ game, place, value }: { game: ShowRow; place: number; value: string }) {
  const router = useRouter();
  return (
    <Pressable {...asGame(game.tvdb_id, game.title, game.family_uri)} accessibilityRole="link" style={s.listRow} onPress={() => router.push(`/show/${game.tvdb_id}`)}>
      <Text style={s.rank}>{place}</Text>
      <Image source={{ uri: game.poster ?? posterFor(game.title) }} style={s.thumb} contentFit="cover" />
      <Text style={[font.body, { flex: 1 }]} numberOfLines={1}>{game.title}</Text>
      <Text style={[font.muted, { color: colors.accent, fontWeight: '700' }]}>{value}</Text>
    </Pressable>
  );
}
/** `onOpen` gets the place of the row: it shows those games in the library. */
function Bars({ rows, max, onOpen }: { rows: [string, number][]; max: number; onOpen: (index: number) => void }) {
  return (
    <Card style={{ gap: space(2) }}>
      {rows.map(([label, count], index) => (
        <Pressable key={label} accessibilityRole="link" onPress={() => onOpen(index)} style={{ flexDirection: 'row', alignItems: 'center' }}>
          <Text style={[font.muted, { width: 120 }]} numberOfLines={1}>{label}</Text>
          <View style={s.barTrack}><View style={[s.barFill, { width: `${(count / max) * 100}%` }]} /></View>
          <Text style={[font.muted, { width: 40, textAlign: 'right' }]}>{count.toLocaleString()}</Text>
        </Pressable>
      ))}
    </Card>
  );
}

export default function StatsScreen() {
  const router = useRouter();
  const { t, i18n } = useTranslation();
  const { from, to } = useLocalSearchParams<{ from?: string; to?: string }>();
  const [attempt, setAttempt] = React.useState(0);
  const { loading, data: shows, error } = useQuery((d) => d.getShows(), [attempt]);
  const back = () => router.canGoBack() ? router.back() : router.replace('/');
  const [genreNames, setGenreNames] = React.useState<Record<number, string>>({});
  React.useEffect(() => { genreNameMap(i18n.language).then(setGenreNames); }, [i18n.language]);

  if (error && !shows) return (
    <SafeAreaView style={s.center}>
      <Text accessibilityRole="alert" style={font.body}>{t('games.libraryError')}</Text>
      <Pressable accessibilityRole="button" style={s.retry} onPress={() => setAttempt((n) => n + 1)}>
        <Text style={s.link}>{t('common.retry')}</Text>
      </Pressable>
      <Pressable accessibilityRole="button" style={s.retry} onPress={back}><Text style={s.link}>{t('family.back')}</Text></Pressable>
    </SafeAreaView>
  );
  if (loading || !shows) return <SafeAreaView style={s.center}><ActivityIndicator color={colors.accent} /></SafeAreaView>;

  const games = shows;
  const cnt = (c: string) => games.filter((g) => categoryOf(g) === c).length;
  const total = games.length;
  const playing = cnt('watching'), backlog = cnt('not_started'), paused = cnt('paused'), completed = cnt('finished');
  const favorites = games.filter((g) => g.is_favorite).length;
  const dlcs = games.reduce((n, g) => n + (g.watched_episodes || 0), 0);
  const hours = Math.round(games.reduce((n, g) => n + (g.playtime_minutes || 0), 0) / 60);
  const completionRate = total ? Math.round((completed / total) * 100) : 0;

  const mostDlc = [...games].filter((g) => (g.watched_episodes || 0) > 0).sort((a, b) => b.watched_episodes - a.watched_episodes).slice(0, 10);

  const rated = games.filter((g) => (g.user_rating ?? 0) > 0);
  const avgRating = rated.length ? rated.reduce((n, g) => n + (g.user_rating || 0), 0) / rated.length : 0;
  const topRated = [...rated].sort((a, b) => (b.user_rating || 0) - (a.user_rating || 0)).slice(0, 10);

  const mostPlayed = games.filter((g) => (g.playtime_minutes ?? 0) > 0).sort((a, b) => (b.playtime_minutes || 0) - (a.playtime_minutes || 0)).slice(0, 10);
  const library = (params: Record<string, string>) => router.push({ pathname: '/', params: { browse: '1', ts: String(Date.now()), ...params } });

  const genreCounts = new Map<number, number>();
  for (const g of games) for (const id of parseGenres(g.genres)) genreCounts.set(id, (genreCounts.get(id) ?? 0) + 1);
  const topGenres = [...genreCounts.entries()].filter(([id]) => genreNames[id]).sort((a, b) => b[1] - a[1]).slice(0, 8);
  const maxGenre = Math.max(1, ...topGenres.map((x) => x[1]));

  const platCounts = new Map<string, number>();
  for (const g of games) for (const slug of ownedOn(g)) platCounts.set(slug, (platCounts.get(slug) ?? 0) + 1);
  const topPlatforms = [...platCounts.entries()].sort((a, b) => b[1] - a[1]).slice(0, 8);
  const maxPlat = Math.max(1, ...topPlatforms.map((x) => x[1]));

  const studioCounts = new Map<string, number>();
  for (const g of games) if (g.network) studioCounts.set(g.network, (studioCounts.get(g.network) ?? 0) + 1);
  const topStudios = [...studioCounts.entries()].sort((a, b) => b[1] - a[1]).slice(0, 8);
  const maxStudio = Math.max(1, ...topStudios.map((x) => x[1]));

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: colors.bg }} edges={['top']}>
      <View style={s.head}>
        <Pressable accessibilityRole="button" accessibilityLabel={t('family.back')} onPress={back} hitSlop={10}><Ionicons name="chevron-back" size={26} color={colors.text} /></Pressable>
        <Text style={font.h1}>{t('stats.title')}</Text>
        <View style={{ width: 26 }} />
      </View>
      <ScrollView contentContainerStyle={{ padding: space(4), paddingBottom: space(10), gap: space(3) }}>
        {familyWeb ? <PlayActivity key={String(from) + ':' + String(to)} games={games}
          initialPeriod={from && to ? { from, to } : undefined} /> : null}
        <Card style={{ flexDirection: 'row' }}>
          <Big label={t('stats.games')} value={total} />
          <Big label={t('stats.completionRate')} value={`${completionRate}%`} />
        </Card>
        <Card style={{ flexDirection: 'row' }}>
          <Big label={t('stats.hours')} value={hours} />
          <Big label={t('stats.dlcs')} value={dlcs} />
        </Card>
        {rated.length > 0 && (
          <Card style={{ flexDirection: 'row' }}>
            <Big label={t('stats.avgRating')} value={`★ ${avgRating.toFixed(1)}/10`} />
            <Big label={t('stats.rated')} value={rated.length} />
          </Card>
        )}

        <Text style={[font.h2, { marginTop: space(2) }]}>{t('stats.byStatus')}</Text>
        <Card style={{ flexDirection: 'row' }}>
          <Mini label={t('stats.playing')} value={playing} />
          <Mini label={t('stats.backlog')} value={backlog} />
          <Mini label={t('stats.paused')} value={paused} />
          <Mini label={t('stats.completed')} value={completed} />
        </Card>
        <Card style={{ flexDirection: 'row' }}>
          <Mini label={t('stats.favorites')} value={favorites} />
          <Mini label={t('stats.dlcs')} value={dlcs} />
        </Card>

        {mostPlayed.length > 0 && (
          <>
            <Text style={[font.h2, { marginTop: space(2) }]}>{t('stats.mostPlayed')}</Text>
            <Card style={{ paddingVertical: space(1) }}>
              {mostPlayed.map((g, i) => <Ranked key={g.tvdb_id} game={g} place={i + 1} value={(g.playtime_minutes ?? 0) >= 60 ? Math.round((g.playtime_minutes ?? 0) / 60).toLocaleString() + ' h' : g.playtime_minutes + ' min'} />)}
            </Card>
          </>
        )}

        {topRated.length > 0 && (
          <>
            <Text style={[font.h2, { marginTop: space(2) }]}>{t('stats.topRated')}</Text>
            <Card style={{ paddingVertical: space(1) }}>
              {topRated.map((g, i) => <Ranked key={g.tvdb_id} game={g} place={i + 1} value={`★ ${g.user_rating}/10`} />)}
            </Card>
          </>
        )}

        {mostDlc.length > 0 && (
          <>
            <Text style={[font.h2, { marginTop: space(2) }]}>{t('stats.mostDlc')}</Text>
            <Card style={{ paddingVertical: space(1) }}>
              {mostDlc.map((g, i) => <Ranked key={g.tvdb_id} game={g} place={i + 1} value={t('stats.dlcUnit', { n: g.watched_episodes })} />)}
            </Card>
          </>
        )}

        {topGenres.length > 0 && <><Text style={[font.h2, { marginTop: space(2) }]}>{t('stats.topGenres')}</Text><Bars rows={topGenres.map(([id, c]) => [genreNames[id], c])} max={maxGenre} onOpen={(i) => library({ genre: String(topGenres[i][0]) })} /></>}
        {topPlatforms.length > 0 && <><Text style={[font.h2, { marginTop: space(2) }]}>{t('stats.topPlatforms')}</Text><Bars rows={topPlatforms.map(([slug, c]) => [prettyPlat(slug), c])} max={maxPlat} onOpen={(i) => library({ platform: topPlatforms[i][0] })} /></>}
        {topStudios.length > 0 && <><Text style={[font.h2, { marginTop: space(2) }]}>{t('stats.topStudios')}</Text><Bars rows={topStudios} max={maxStudio} onOpen={(i) => library({ q: topStudios[i][0] })} /></>}

        {total === 0 && <Text style={[font.muted, { textAlign: 'center', marginTop: space(6) }]}>{t('games.emptyLibrary')}</Text>}
      </ScrollView>
    </SafeAreaView>
  );
}
const s = StyleSheet.create({
  center: { flex: 1, backgroundColor: colors.bg, alignItems: 'center', justifyContent: 'center' },
  retry: { minHeight: 44, justifyContent: 'center' },
  link: { ...font.body, color: colors.accent, fontWeight: '700' },
  head: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: space(4), paddingVertical: space(3), borderBottomWidth: 1, borderBottomColor: colors.border },
  card: { backgroundColor: colors.surface, borderRadius: radius.md, padding: space(4), borderWidth: 1, borderColor: colors.border },
  mini: { flex: 1, alignItems: 'center' },
  listRow: { flexDirection: 'row', alignItems: 'center', paddingVertical: space(2), gap: space(3) },
  rank: { ...font.muted, width: 18, textAlign: 'center' },
  thumb: { width: 56, height: 32, borderRadius: 6, backgroundColor: colors.surfaceAlt },
  barTrack: { flex: 1, height: 10, backgroundColor: colors.surfaceAlt, borderRadius: 5, marginHorizontal: space(2), overflow: 'hidden' },
  barFill: { height: 10, backgroundColor: colors.accent, borderRadius: 5 },
});

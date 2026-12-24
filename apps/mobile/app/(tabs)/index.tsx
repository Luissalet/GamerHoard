import { familyWeb, FamilyNotice } from '../../src/FamilyRelated';
import { PlayQueue } from '../../src/PlayQueue';
import { PlayAgenda } from '../../src/PlayAgenda';
import { PendingFamilySends } from '../../src/PendingFamilySends';
import { ActiveTimers } from '../../src/ActiveTimers';
import { ResumeGames } from '../../src/WhereLeft';
import React, { useState, useMemo, useRef, useEffect } from 'react';
import { View, Text, Pressable, StyleSheet, useWindowDimensions, TextInput, Platform, ScrollView } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { FlashList } from '@shopify/flash-list';
import { Image } from 'expo-image';
import { useRouter, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { Ionicons } from '@expo/vector-icons';
import { colors, space, font, radius } from '../../src/theme';
import { NotificationBell } from '../../src/NotificationBell';
import { DragScrollView } from '../../src/DragScrollView';
import { useQuery } from '../../src/useData';
import { data, type ShowRow } from '../../src/db';
import { addGameByTitle, loadPurchaseAttention } from '../../src/db/localapi';
import { posterFor } from '../../src/img';
import { useCopilotView } from '../../src/copilotRegistry';
import { categoryOf, CATEGORIES, progress, type Category } from '../../src/categories';
import { genreNameMap, parseGenres, libraryGenres, backfillShowGenres } from '../../src/genres';
import { GameActionsModal } from '../../src/GameActionsModal';
import { NextGameModal } from '../../src/NextGameModal';
import { SkeletonGrid, SkeletonRow } from '../../src/Skeleton';
import { asGame, ownLongPress } from '../../src/asGame';
import { ownedOn, prettyPlat } from '../../src/platforms';

const normQ = (x: string) => x.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').trim();
const chunk = <T,>(arr: T[], n: number) => { const r: T[][] = []; for (let i = 0; i < arr.length; i += n) r.push(arr.slice(i, i + n)); return r; };
const barColor = { watching: colors.accent, up_to_date: colors.success, finished: colors.purple, none: 'transparent' } as const;
type SortMode = 'recent' | 'az' | 'hours' | 'rating' | 'released';
const SORTS: SortMode[] = ['recent', 'az', 'hours', 'rating', 'released'];
type Tab = 'home' | 'all' | 'playing';

function GameCell({ game, width, onPress, onLongPress }: { game: ShowRow; width: number; onPress: () => void; onLongPress?: () => void }) {
  const pr = progress(game);
  const hours = game.playtime_minutes ? Math.round(game.playtime_minutes / 60) : null;
  const [hover, setHover] = useState(false);
  return (
    <Pressable
      {...asGame(game.tvdb_id, game.title, game.family_uri)}
      style={{ width, padding: space(1.5), transform: [{ scale: hover ? 1.03 : 1 }] }}
      onPress={onPress}
      onLongPress={ownLongPress(onLongPress)}
      delayLongPress={350}
      onHoverIn={() => setHover(true)}
      onHoverOut={() => setHover(false)}
    >
      <View>
        <Image source={{ uri: game.poster ?? posterFor(game.title) }} style={s.cover} contentFit="cover" transition={120} />
        {pr.color !== 'none' && (
          <View style={s.barTrack}><View style={{ height: 4, width: `${pr.frac * 100}%`, backgroundColor: barColor[pr.color] }} /></View>
        )}
        {game.is_favorite ? <View style={s.favDot}><Ionicons name="heart" size={11} color={colors.danger} /></View> : null}
        {hours ? <View style={s.hoursTag}><Text style={s.hoursTagText}>{hours}h</Text></View> : null}
        {game.user_rating ? <View style={s.rateTag}><Ionicons name="star" size={9} color={colors.accent} /><Text style={s.rateTagText}> {(game.user_rating / 2).toFixed(game.user_rating % 2 ? 1 : 0)}</Text></View> : null}
      </View>
      <Text style={s.cellTitle} numberOfLines={1}>{game.title}</Text>
    </Pressable>
  );
}

/** One game as a line of the table: where it stands, how long, the rating, the last time and where it is owned. */
function GameLine({ game, wide, state, onPress, onLongPress }: { game: ShowRow; wide: boolean; state: string; onPress: () => void; onLongPress?: () => void }) {
  const minutes = game.playtime_minutes ?? 0;
  return (
    <Pressable {...asGame(game.tvdb_id, game.title, game.family_uri)} accessibilityRole="link" style={s.line} onPress={onPress} onLongPress={ownLongPress(onLongPress)} delayLongPress={350}>
      <Image source={{ uri: game.poster ?? posterFor(game.title) }} style={s.lineCover} contentFit="cover" />
      <Text style={[font.body, { flex: 2, minWidth: 0, fontWeight: '700' }]} numberOfLines={1}>{game.title}</Text>
      {wide ? <Text style={[font.muted, { flex: 1 }]} numberOfLines={1}>{state}</Text> : null}
      {wide ? <Text style={[font.muted, { flex: 1 }]} numberOfLines={1}>{ownedOn(game).map(prettyPlat).join(', ')}</Text> : null}
      {wide ? <Text style={[font.muted, { flex: 1 }]} numberOfLines={1}>{game.network}</Text> : null}
      {wide ? <Text style={[font.muted, s.lineNum]}>{game.released?.slice(0, 4)}</Text> : null}
      <Text style={[font.muted, s.lineNum]}>{minutes >= 60 ? Math.round(minutes / 60) + ' h' : minutes ? minutes + ' min' : ''}</Text>
      <Text style={[font.muted, s.lineNum]}>{game.user_rating ? game.user_rating + '/10' : ''}</Text>
    </Pressable>
  );
}

/** Wide "now playing" card for the Home carousel. */
function PlayingCard({ game, onPress, onLongPress }: { game: ShowRow; onPress: () => void; onLongPress?: () => void }) {
  const { t } = useTranslation();
  const pr = progress(game);
  const hours = game.playtime_minutes ? Math.round(game.playtime_minutes / 60) : null;
  return (
    <Pressable {...asGame(game.tvdb_id, game.title, game.family_uri)} style={{ width: 230 }} onPress={onPress} onLongPress={ownLongPress(onLongPress)} delayLongPress={350}>
      <Image source={{ uri: game.poster ?? posterFor(game.title) }} style={s.playingCover} contentFit="cover" transition={150} />
      <View style={s.playingBar}><View style={{ height: 4, width: `${Math.max(pr.frac * 100, 4)}%`, backgroundColor: barColor[pr.color] === 'transparent' ? colors.accent : barColor[pr.color] }} /></View>
      <Text style={[font.body, { fontWeight: '700', marginTop: 6 }]} numberOfLines={1}>{game.title}</Text>
      <Text style={[font.muted, { fontSize: 11, marginTop: 1 }]} numberOfLines={1}>
        {hours ? t('gameDetail.yourHours', { h: hours }) : t('categories.watching')}
        {(game.total_episodes ?? 0) > 0 ? `  ·  DLC ${game.watched_episodes}/${game.total_episodes}` : ''}
      </Text>
    </Pressable>
  );
}

function Section({ title, action, onAction, children }: { title: string; action?: string; onAction?: () => void; children: React.ReactNode }) {
  return (
    <View style={{ marginTop: space(5) }}>
      <View style={s.sectionRow}>
        <Text style={[font.h1, { fontSize: 20, flex: 1 }]}>{title}</Text>
        {action && onAction ? (
          <Pressable onPress={onAction} hitSlop={8} style={{ flexDirection: 'row', alignItems: 'center' }}>
            <Text style={{ color: colors.accent, fontWeight: '700', fontSize: 13 }}>{action}</Text>
            <Ionicons name="chevron-forward" size={14} color={colors.accent} />
          </Pressable>
        ) : null}
      </View>
      {children}
    </View>
  );
}

export default function GamesScreen() {
  const router = useRouter();
  const { t, i18n } = useTranslation();
  const { width } = useWindowDimensions();
  const numColumns = Math.max(2, Math.min(6, Math.floor(width / 200)));
  const itemWidth = (width - space(2)) / numColumns;

  const [tab, setTab] = useState<Tab>('home');
  const [q, setQ] = useState('');
  const searching = Boolean(q.trim());
  const screen: Tab = searching ? 'all' : tab;
  const { data: purchaseAttention } = useQuery(() => familyWeb && screen === 'home' ? loadPurchaseAttention() : Promise.resolve(null), [screen]);
  const [sort, setSort] = useState<SortMode>('recent');
  const [searchShare, setSearchShare] = useState<{ copied: boolean; url: string }>();
  const [filter, setFilter] = useState<Category | 'all'>('all');
  const [genreFilter, setGenreFilter] = useState<number | 'all'>('all');
  const [platformFilter, setPlatformFilter] = useState('');
  const [table, setTable] = useState(() => { try { return globalThis.localStorage?.getItem('gamer-library-table') === '1'; } catch { return false; } });
  const swapTable = () => { setTable(!table); try { globalThis.localStorage?.setItem('gamer-library-table', table ? '0' : '1'); } catch { /* private window */ } };
  const [favOnly, setFavOnly] = useState(false);
  const [genreNames, setGenreNames] = useState<Record<number, string>>({});
  const [showFilters, setShowFilters] = useState(false);
  const [nonce, setNonce] = useState(0);
  const [actionsFor, setActionsFor] = useState<ShowRow | null>(null);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [manualOpen, setManualOpen] = useState(false);
  const [manualTitle, setManualTitle] = useState('');
  const [manualError, setManualError] = useState(false);
  const [addingGame, setAddingGame] = useState(false);
  const searchRef = useRef<TextInput>(null);
  const { loading: lAll, data: all, error: libraryError } = useQuery((d) => d.getShows(), [nonce]);
  const { fav, ts, family, browse, q: openedQuery, status, genre, platform, sort: openedSort } = useLocalSearchParams<{
    platform?: string;
    fav?: string; ts?: string; family?: string; browse?: string; q?: string; status?: string; genre?: string; sort?: string;
  }>();
  const refresh = () => setNonce((n) => n + 1);
  const selectTab = (next: Tab) => {
    if (next !== 'all') setQ('');
    setTab(next);
  };
  const searchLibrary = (value: string) => {
    if (tab !== 'all' && !searching && value.trim()) {
      setFavOnly(false);
      setFilter('all');
      setGenreFilter('all');
      setPlatformFilter('');
    }
    setQ(value);
  };

  useEffect(() => {
    if (browse === '1' || openedQuery !== undefined || status || genre || platform || openedSort) {
      setTab('all');
      setQ(typeof openedQuery === 'string' ? openedQuery : '');
      setFilter(CATEGORIES.find(({ key }) => key === status)?.key ?? 'all');
      const genreId = Number(genre);
      setGenreFilter(Number.isInteger(genreId) && genreId > 0 ? genreId : 'all');
      setPlatformFilter(platform ?? '');
      setFavOnly(fav === '1');
      setSort(SORTS.find((mode) => mode === openedSort) ?? 'recent');
    } else if (fav === '1') {
      setFavOnly(true);
      setTab('all');
    }
  }, [browse, openedQuery, status, genre, platform, fav, openedSort, ts]);

  useEffect(() => { setSearchShare(undefined); }, [q, filter, genreFilter, platformFilter, favOnly, sort]);

  const copySearch = async () => {
    const params = new URLSearchParams({ browse: '1' });
    if (q.trim()) params.set('q', q.trim());
    if (filter !== 'all') params.set('status', filter);
    if (genreFilter !== 'all') params.set('genre', String(genreFilter));
    if (platformFilter) params.set('platform', platformFilter);
    if (favOnly) params.set('fav', '1');
    if (sort !== 'recent') params.set('sort', sort);
    const url = new URL('/?' + params, window.location.origin).href;
    try {
      await navigator.clipboard.writeText(url);
      setSearchShare({ copied: true, url });
    } catch { setSearchShare({ copied: false, url }); }
  };
  React.useEffect(() => { genreNameMap(i18n.language).then(setGenreNames); }, [i18n.language]);

  // Web: "/" focuses the library search from anywhere on this screen.
  useEffect(() => {
    if (Platform.OS !== 'web') return;
    const onKey = (e: KeyboardEvent) => {
      const el = (globalThis as any).document?.activeElement;
      const typing = el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.isContentEditable);
      if (e.key === '/' && !typing) { e.preventDefault(); searchRef.current?.focus(); }
    };
    (globalThis as any).document?.addEventListener('keydown', onKey);
    return () => (globalThis as any).document?.removeEventListener('keydown', onKey);
  }, []);

  const libGenreIds = useMemo(() => libraryGenres(all ?? []).filter((id) => genreNames[id]).sort((a, b) => (genreNames[a] || '').localeCompare(genreNames[b] || '')), [all, genreNames]);
  const libPlatforms = useMemo(() => {
    const count = new Map<string, number>();
    for (const g of all ?? []) for (const slug of ownedOn(g)) count.set(slug, (count.get(slug) ?? 0) + 1);
    return [...count].sort((a, b) => b[1] - a[1]).map(([slug]) => slug);
  }, [all]);
  const playing = useMemo(() => (all ?? []).filter((g) => categoryOf(g) === 'watching').sort((a, b) => (b.last_watched_at ?? '').localeCompare(a.last_watched_at ?? '')), [all]);
  const backlogCount = useMemo(() => (all ?? []).filter((g) => g.state === 'backlog' || g.state === 'stopped').length, [all]);
  const recentlyAdded = useMemo(() => [...(all ?? [])].sort((a, b) => (b.last_watched_at ?? '').localeCompare(a.last_watched_at ?? '')).slice(0, 12), [all]);
  const almostDone = useMemo(() => (all ?? []).filter((g) => {
    const total = g.total_episodes ?? 0;
    return g.state !== 'archived' && total > 0 && g.watched_episodes > 0 && g.watched_episodes < total;
  }).sort((a, b) => (b.watched_episodes / (b.total_episodes || 1)) - (a.watched_episodes / (a.total_episodes || 1))).slice(0, 12), [all]);
  const homeStats = useMemo(() => {
    const games = all ?? [];
    return {
      total: games.length,
      hours: Math.round(games.reduce((n, g) => n + (g.playtime_minutes || 0), 0) / 60),
      completed: games.filter((g) => categoryOf(g) === 'finished').length,
    };
  }, [all]);

  // Backfill genres for library games (once), so the genre filter has data.
  useFocusEffect(React.useCallback(() => {
    if (!all?.length) return;
    let alive = true;
    void backfillShowGenres(all).then((changed) => { if (alive && changed) refresh(); }).catch(() => {});
    return () => { alive = false; };
  }, [all]));

  const items = useMemo(() => {
    const byCat = new Map<Category, ShowRow[]>();
    const term = normQ(q);
    const src = (all ?? []).filter((g) => (genreFilter === 'all' || parseGenres(g.genres).includes(genreFilter)) && (!favOnly || g.is_favorite === 1) && (!platformFilter || ownedOn(g).includes(platformFilter)) && (!term || normQ([g.title, g.network].filter(Boolean).join(' ')).includes(term)));
    if (sort === 'az') src.sort((a, b) => a.title.localeCompare(b.title));
    else if (sort === 'hours') src.sort((a, b) => (b.playtime_minutes ?? 0) - (a.playtime_minutes ?? 0));
    else if (sort === 'rating') src.sort((a, b) => (b.user_rating ?? 0) - (a.user_rating ?? 0));
    else if (sort === 'released') src.sort((a, b) => (b.released ?? '').localeCompare(a.released ?? ''));
    for (const g of src) { const c = categoryOf(g); if (!byCat.has(c)) byCat.set(c, []); byCat.get(c)!.push(g); }
    const out: any[] = [];
    for (const { key } of CATEGORIES) {
      if (filter !== 'all' && filter !== key) continue;
      const list = byCat.get(key) ?? [];
      if (!list.length) continue;
      out.push({ kind: 'header', key, label: t('categories.' + key), count: list.length });
      for (const row of chunk(list, table ? 1 : numColumns)) out.push({ kind: table ? 'line' : 'row', games: row });
    }
    return out;
  }, [all, filter, genreFilter, platformFilter, favOnly, q, sort, table, numColumns, i18n.language]);

  useCopilotView('library', {
    view: { tab: screen, filter, genre: genreFilter === 'all' ? undefined : genreNames[genreFilter], platform: platformFilter || undefined, favorites_only: favOnly || undefined, sort },
    editor: q.trim() ? { kind: 'search', fields: { query: q } } : undefined,
    visibleIds: screen === 'home'
      ? [...new Set([...playing, ...recentlyAdded].map((g) => g.tvdb_id))]
      : items.flatMap((i: any) => (i.kind !== 'header' ? i.games.map((g: ShowRow) => g.tvdb_id) : [])),
  }, [items, screen, filter, genreFilter, platformFilter, favOnly, sort, q, playing, recentlyAdded]);

  const addManualGame = async () => {
    const title = manualTitle.trim();
    if (!title || addingGame) return;
    setAddingGame(true);
    setManualError(false);
    try {
      const { game } = await addGameByTitle(title);
      setManualOpen(false);
      setManualTitle('');
      router.push(`/show/${game.tvdbId}`);
    } catch { setManualError(true); }
    finally { setAddingGame(false); }
  };

  const openGame = (g: ShowRow) => router.push(`/show/${g.tvdb_id}`);
  const sortIcon: Record<SortMode, keyof typeof Ionicons.glyphMap> = { recent: 'time-outline', az: 'text-outline', hours: 'hourglass-outline', rating: 'star-outline', released: 'calendar-outline' };
  const sortLabel: Record<SortMode, string> = { recent: t('games.sortRecent'), az: 'A-Z', hours: t('games.sortHours'), rating: t('games.sortRating'), released: t('games.sortReleased') };

  const EmptyLibrary = (
    <View style={s.empty}>
      <Ionicons name="game-controller-outline" size={44} color={colors.textMuted} />
      <Text style={[font.muted, { marginTop: space(2), textAlign: 'center', lineHeight: 20 }]}>{t('games.emptyLibrary')}</Text>
      <Pressable style={s.exploreBtn} onPress={() => router.push('/explore')}>
        <Ionicons name="compass-outline" size={18} color={colors.accentInk} />
        <Text style={{ color: colors.accentInk, fontWeight: '800' }}>  {t('games.goExplore')}</Text>
      </Pressable>
      <Pressable style={s.steamBtn} onPress={() => router.push('/import')}>
        <Ionicons name="logo-steam" size={18} color={colors.text} />
        <Text style={{ color: colors.text, fontWeight: '800' }}>  {t('steam.title')}</Text>
      </Pressable>
    </View>
  );

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: colors.bg }} edges={['top']}>
      {family === 'missing' && <FamilyNotice message={t('family.missing')} onBack={() => router.replace('/')} />}
      <View style={s.tabs}>
        {([{ key: 'home', title: 'games.homeTab' }, { key: 'all', title: 'games.allGames' },
          { key: 'playing', title: 'games.playing' }] as const).map(({ key, title }) => (
          <Pressable key={key} accessibilityRole="button" accessibilityState={{ selected: screen === key }} onPress={() => selectTab(key)}>
            <Text style={[s.tab, screen === key && s.tabActive]}>{t(title)}</Text>
          </Pressable>
        ))}
        <View style={{ flex: 1 }} />
        {backlogCount > 0 && (
          <Pressable onPress={() => setPickerOpen(true)} hitSlop={8} style={{ marginRight: space(4) }}>
            <Ionicons name="dice-outline" size={22} color={colors.text} />
          </Pressable>
        )}
        <NotificationBell />
      </View>

      <View style={s.searchRow}>
        <Ionicons name="search" size={16} color={colors.textMuted} />
        <TextInput ref={searchRef} value={q} onChangeText={searchLibrary}
          accessibilityLabel={t('games.searchLibrary')} placeholder={t('games.searchLibrary')} placeholderTextColor={colors.textMuted}
          style={s.searchInput} autoCorrect={false} returnKeyType="search" />
        {q ? <Pressable accessibilityRole="button" accessibilityLabel={t('games.clearSearch')} onPress={() => setQ('')} style={s.clearSearch}>
          <Ionicons name="close-circle" size={18} color={colors.textMuted} />
        </Pressable> : null}
        {screen === 'all' ? (
          <Pressable accessibilityRole="button" accessibilityLabel={t('games.orderBy', { sort: sortLabel[sort] })} onPress={() => setSort(SORTS[(SORTS.indexOf(sort) + 1) % SORTS.length])} hitSlop={8} style={s.sortBtn}>
            <Ionicons name={sortIcon[sort]} size={15} color={colors.text} />
            <Text style={{ color: colors.text, fontWeight: '700', fontSize: 12 }}>{sortLabel[sort]}</Text>
          </Pressable>
        ) : null}
        {screen === 'all' ? (
          <Pressable accessibilityRole="button" accessibilityLabel={t(table ? 'games.asCovers' : 'games.asTable')} onPress={swapTable} style={s.clearSearch}>
            <Ionicons name={table ? 'grid-outline' : 'list-outline'} size={20} color={colors.accent} />
          </Pressable>
        ) : null}
        {familyWeb && screen === 'all' ? (
          <Pressable accessibilityRole="button" accessibilityLabel={t('games.copySearch')} onPress={copySearch} style={s.clearSearch}>
            <Ionicons name="link-outline" size={20} color={colors.accent} />
          </Pressable>
        ) : null}
      </View>
      {searchShare && screen === 'all' ? (
        <View style={s.shareNotice}>
          <Text accessibilityLiveRegion="polite" style={font.muted}>{t(searchShare.copied ? 'games.searchCopied' : 'games.copySearchFallback')}</Text>
          {!searchShare.copied ? <TextInput value={searchShare.url} editable={false} selectTextOnFocus
            accessibilityLabel={t('games.copySearch')} style={s.searchInput} /> : null}
        </View>
      ) : null}
      {familyWeb && screen === 'home' ? (
        <>
          <View style={s.homeActions}>
            <Pressable accessibilityRole="button" accessibilityLabel={t('games.addByTitle')}
              accessibilityState={{ expanded: manualOpen }} style={s.homeAction}
              onPress={() => setManualOpen((open) => !open)}>
              <Ionicons name="add" size={18} color={colors.accent} />
              <Text style={s.retryText}>{t('games.addByTitle')}</Text>
            </Pressable>
            <Pressable accessibilityRole="link" style={s.homeAction} onPress={() => router.push('/wishlist')}>
              <Text style={s.retryText}>{t('wish.title')}</Text>
            </Pressable>
            <Pressable accessibilityRole="link" style={s.homeAction}
              onPress={() => router.push({ pathname: '/wishlist', params: { view: 'purchases' } })}>
              <Text style={s.retryText}>{t('wish.trackedPurchases')}</Text>
            </Pressable>
            {purchaseAttention?.pending ? (
              <Pressable accessibilityRole="link" style={s.homeAction}
                onPress={() => router.push({ pathname: '/wishlist', params: { view: 'purchases', receipt: 'pending' } })}>
                <Text style={s.retryText}>{t('wish.pendingOrders', { count: purchaseAttention.pending })}</Text>
              </Pressable>
            ) : null}
            {purchaseAttention?.unchecked ? (
              <Pressable accessibilityRole="link" style={s.homeAction}
                onPress={() => router.push({ pathname: '/wishlist', params: { view: 'purchases', receipt: 'unchecked' } })}>
                <Text style={s.retryText}>{t('wish.uncheckedOrders', { count: purchaseAttention.unchecked })}</Text>
              </Pressable>
            ) : null}
            <Pressable accessibilityRole="link" style={s.homeAction} onPress={() => router.push('/collections')}>
              <Text style={s.retryText}>{t('collections.title')}</Text>
            </Pressable>
          </View>
          {manualOpen ? (
            <View style={s.manualEntry}>
              <View style={s.manualRow}>
                <TextInput autoFocus value={manualTitle} onChangeText={setManualTitle} editable={!addingGame}
                  accessibilityLabel={t('games.manualTitle')} placeholder={t('games.manualTitle')}
                  placeholderTextColor={colors.textMuted} style={s.manualInput} returnKeyType="done" onSubmitEditing={addManualGame} />
                <Pressable accessibilityRole="button" style={s.homeAction} disabled={addingGame || !manualTitle.trim()} onPress={addManualGame}>
                  <Text style={s.retryText}>{t(addingGame ? 'games.manualAdding' : 'games.manualSave')}</Text>
                </Pressable>
              </View>
              {manualError ? <Text accessibilityRole="alert" style={font.body}>{t('games.manualError')}</Text> : null}
            </View>
          ) : null}
        </>
      ) : null}
      {libraryError ? (
        <View style={s.loadNotice}>
          <Text accessibilityRole="alert" style={font.body}>{t('games.libraryError')}</Text>
          <Pressable accessibilityRole="button" onPress={refresh} style={s.clearSearch}>
            <Text style={s.retryText}>{t('common.retry')}</Text>
          </Pressable>
        </View>
      ) : null}
      {libraryError && !all ? null : screen === 'home' ? (
        lAll ? <View style={{ paddingTop: space(4) }}><SkeletonRow count={4} cardWidth={230} /><View style={{ height: space(6) }} /><SkeletonRow count={5} cardWidth={140} /></View>
        : (all ?? []).length === 0 ? EmptyLibrary : (
          <ScrollView contentContainerStyle={{ paddingBottom: space(10) }}>
            {familyWeb && all ? <ActiveTimers games={all} /> : null}
            {familyWeb && all ? <PlayAgenda games={all} /> : null}
            {familyWeb ? <PendingFamilySends /> : null}
            {/* Stats strip */}
            <Pressable style={s.statsStrip} onPress={() => router.push('/stats')}>
              <View style={s.statCell}><Text style={s.statNum}>{homeStats.total}</Text><Text style={s.statLbl}>{t('profile.games')}</Text></View>
              <View style={s.statDiv} />
              <View style={s.statCell}><Text style={s.statNum}>{homeStats.hours}</Text><Text style={s.statLbl}>{t('profile.hours')}</Text></View>
              <View style={s.statDiv} />
              <View style={s.statCell}><Text style={s.statNum}>{homeStats.completed}</Text><Text style={s.statLbl}>{t('profile.completed')}</Text></View>
              <Ionicons name="chevron-forward" size={16} color={colors.textMuted} style={{ marginRight: space(2) }} />
            </Pressable>

            {familyWeb && all ? <ResumeGames /> : null}

            {playing.length > 0 && (
              <Section title={t('games.playingNow')} action={t('games.seeAll')} onAction={() => setTab('playing')}>
                <DragScrollView contentContainerStyle={{ gap: space(3), paddingHorizontal: space(4) }}>
                  {playing.map((g) => <PlayingCard key={g.tvdb_id} game={g} onPress={() => openGame(g)} onLongPress={() => setActionsFor(g)} />)}
                </DragScrollView>
              </Section>
            )}

            {familyWeb ? <PlayQueue /> : null}
            {backlogCount > 0 && (
              <Pressable style={s.pickCard} onPress={() => setPickerOpen(true)}>
                <View style={s.pickIcon}><Ionicons name="dice" size={24} color={colors.accentInk} /></View>
                <View style={{ flex: 1, marginLeft: space(3) }}>
                  <Text style={[font.h2, { color: colors.text }]}>{t('games.nextPick')}</Text>
                  <Text style={[font.muted, { marginTop: 2 }]}>{t('games.nextPickHint', { n: backlogCount })}</Text>
                </View>
                <Ionicons name="chevron-forward" size={18} color={colors.textMuted} />
              </Pressable>
            )}

            {almostDone.length > 0 && (
              <Section title={t('games.almostDone')}>
                <DragScrollView contentContainerStyle={{ gap: space(3), paddingHorizontal: space(4) }}>
                  {almostDone.map((g) => <PlayingCard key={g.tvdb_id} game={g} onPress={() => openGame(g)} onLongPress={() => setActionsFor(g)} />)}
                </DragScrollView>
              </Section>
            )}

            {recentlyAdded.length > 0 && (
              <Section title={t('games.recentlyAdded')} action={t('games.seeAll')} onAction={() => setTab('all')}>
                <DragScrollView contentContainerStyle={{ paddingHorizontal: space(2.5) }}>
                  {recentlyAdded.map((g) => <GameCell key={g.tvdb_id} game={g} width={150} onPress={() => openGame(g)} onLongPress={() => setActionsFor(g)} />)}
                </DragScrollView>
              </Section>
            )}
          </ScrollView>
        )
      ) : screen === 'playing' ? (
        lAll ? <SkeletonGrid columns={numColumns} rows={3} itemWidth={itemWidth} /> : playing.length === 0 ? (
          <View style={s.empty}>
            <Ionicons name="game-controller-outline" size={44} color={colors.textMuted} />
            <Text style={[font.muted, { marginTop: space(2), textAlign: 'center', lineHeight: 20 }]}>{(all ?? []).length === 0 ? t('games.emptyLibrary') : t('games.emptyPlaying')}</Text>
            {(all ?? []).length === 0 ? (
              <Pressable style={s.exploreBtn} onPress={() => router.push('/explore')}>
                <Ionicons name="compass-outline" size={18} color={colors.accentInk} />
                <Text style={{ color: colors.accentInk, fontWeight: '800' }}>  {t('games.goExplore')}</Text>
              </Pressable>
            ) : backlogCount > 0 ? (
              <Pressable style={s.exploreBtn} onPress={() => setPickerOpen(true)}>
                <Ionicons name="dice" size={18} color={colors.accentInk} />
                <Text style={{ color: colors.accentInk, fontWeight: '800' }}>  {t('games.nextPick')}</Text>
              </Pressable>
            ) : null}
          </View>
        ) : (
          <FlashList
            data={chunk(playing, numColumns)}
            keyExtractor={(_row, idx) => 'p' + idx}
            contentContainerStyle={{ padding: space(1) }}
            renderItem={({ item: row }) => (
              <View style={{ flexDirection: 'row' }}>
                {row.map((g: ShowRow) => <GameCell key={g.tvdb_id} game={g} width={itemWidth} onPress={() => openGame(g)} onLongPress={() => setActionsFor(g)} />)}
              </View>
            )}
          />
        )
      ) : (
        <View style={{ flex: 1 }}>
          {lAll ? <SkeletonGrid columns={numColumns} rows={4} itemWidth={itemWidth} /> : (all ?? []).length === 0 ? EmptyLibrary : items.length === 0 ? (
            <View style={s.empty}><Text accessibilityLiveRegion="polite" style={font.muted}>{t('games.noMatches')}</Text></View>
          ) : (
            <FlashList
              data={items}
              getItemType={(i) => i.kind}
              keyExtractor={(i, idx) => (i.kind === 'header' ? 'h' + i.key : 'r' + idx)}
              contentContainerStyle={{ padding: space(1), paddingBottom: 90 }}
              renderItem={({ item }) =>
                item.kind === 'header' ? (
                  <View style={s.sectionHead}><Text style={s.sectionTitle}>{item.label}</Text><Text style={s.sectionCount}>{item.count}</Text></View>
                ) : item.kind === 'line' ? (
                  <GameLine game={item.games[0]} wide={width >= 760} state={t('categories.' + categoryOf(item.games[0]))} onPress={() => openGame(item.games[0])} onLongPress={() => setActionsFor(item.games[0])} />
                ) : (
                  <View style={{ flexDirection: 'row' }}>
                    {item.games.map((g: ShowRow) => <GameCell key={g.tvdb_id} game={g} width={itemWidth} onPress={() => openGame(g)} onLongPress={() => setActionsFor(g)} />)}
                  </View>
                )
              }
            />
          )}
          {showFilters && (
            <View style={s.filterSheet}>
              <Pressable onPress={() => { setFavOnly((v) => !v); setShowFilters(false); }} style={[s.filterChip, favOnly && s.filterChipActive, { flexDirection: 'row', alignItems: 'center', gap: 5 }]}>
                <Ionicons name={favOnly ? 'heart' : 'heart-outline'} size={13} color={favOnly ? colors.accentInk : colors.danger} />
                <Text style={{ color: favOnly ? colors.accentInk : colors.text, fontWeight: '700', fontSize: 13 }}>{t('games.favorites')}</Text>
              </Pressable>
              {[{ key: 'all' as const }, ...CATEGORIES].map((c) => (
                <Pressable key={c.key} onPress={() => { setFilter(c.key as any); setShowFilters(false); }} style={[s.filterChip, filter === c.key && s.filterChipActive]}>
                  <Text style={{ color: filter === c.key ? colors.accentInk : colors.text, fontWeight: '700', fontSize: 13 }}>{c.key === 'all' ? t('categories.all') : t('categories.' + c.key)}</Text>
                </Pressable>
              ))}
              {libPlatforms.length > 0 && <View style={s.filterDivider} />}
              {libPlatforms.length > 0 && ['', ...libPlatforms].map((slug) => (
                <Pressable key={'p' + slug} onPress={() => { setPlatformFilter(slug); setShowFilters(false); }} style={[s.filterChip, platformFilter === slug && s.filterChipActive]}>
                  <Text style={{ color: platformFilter === slug ? colors.accentInk : colors.text, fontWeight: '700', fontSize: 13 }}>{slug ? prettyPlat(slug) : t('games.allPlatforms')}</Text>
                </Pressable>
              ))}
              {libGenreIds.length > 0 && <View style={s.filterDivider} />}
              {libGenreIds.length > 0 && [{ id: 'all' as const }, ...libGenreIds.map((id) => ({ id }))].map((g) => (
                <Pressable key={'g' + g.id} onPress={() => { setGenreFilter(g.id as any); setShowFilters(false); }} style={[s.filterChip, genreFilter === g.id && s.filterChipActive]}>
                  <Text style={{ color: genreFilter === g.id ? colors.accentInk : colors.text, fontWeight: '700', fontSize: 13 }}>{g.id === 'all' ? t('games.allGenres') : genreNames[g.id as number]}</Text>
                </Pressable>
              ))}
            </View>
          )}
          <Pressable accessibilityRole="button" accessibilityLabel={t('games.filters')} style={s.fab} onPress={() => setShowFilters((v) => !v)}>
            <Ionicons name="options-outline" size={18} color={colors.accentInk} />
            <Text style={s.fabText}>  {filter === 'all' && genreFilter === 'all' && !platformFilter && !favOnly ? t('games.filters') : [favOnly ? t('games.favorites') : null, platformFilter ? prettyPlat(platformFilter) : null, filter !== 'all' ? t('categories.' + filter) : null, genreFilter !== 'all' ? genreNames[genreFilter] : null].filter(Boolean).join(' · ')}</Text>
          </Pressable>
        </View>
      )}

      <GameActionsModal game={actionsFor} onClose={() => setActionsFor(null)} onChanged={refresh} />
      <NextGameModal visible={pickerOpen} games={all ?? []} onClose={() => setPickerOpen(false)} onChanged={refresh} />
    </SafeAreaView>
  );
}

const s = StyleSheet.create({
  tabs: { flexDirection: 'row', alignItems: 'center', gap: space(5), paddingHorizontal: space(4), paddingVertical: space(3), borderBottomWidth: 1, borderBottomColor: colors.border },
  tab: { ...font.h2, color: colors.textMuted },
  tabActive: { color: colors.text, borderBottomWidth: 2, borderBottomColor: colors.text, paddingBottom: 6 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  searchRow: { flexDirection: 'row', alignItems: 'center', gap: space(2), marginHorizontal: space(3), marginVertical: space(2), paddingHorizontal: space(3), minHeight: 44, backgroundColor: colors.surface, borderRadius: radius.md, borderWidth: 1, borderColor: colors.border },
  searchInput: { flex: 1, minWidth: 0, minHeight: 44, color: colors.text, fontSize: 14 },
  clearSearch: { minWidth: 44, minHeight: 44, justifyContent: 'center', alignItems: 'center' },
  shareNotice: { marginHorizontal: space(3), paddingHorizontal: space(3), paddingBottom: space(2), gap: space(1) },
  homeActions: { flexDirection: 'row', flexWrap: 'wrap', gap: space(3), marginHorizontal: space(4), alignItems: 'center' },
  homeAction: { minHeight: 44, flexDirection: 'row', gap: space(1), alignItems: 'center', justifyContent: 'center' },
  manualEntry: { marginHorizontal: space(4), marginBottom: space(3), padding: space(2), gap: space(1), backgroundColor: colors.surface, borderRadius: radius.md },
  manualRow: { flexDirection: 'row', alignItems: 'center', gap: space(3) },
  manualInput: { ...font.body, flex: 1, minWidth: 0, minHeight: 44, paddingHorizontal: space(2), backgroundColor: colors.surfaceAlt, borderRadius: radius.sm },
  loadNotice: { marginHorizontal: space(4), flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: space(3) },
  retryText: { ...font.body, color: colors.accent, fontWeight: '700' },
  sortBtn: { flexDirection: 'row', alignItems: 'center', backgroundColor: colors.surfaceAlt, borderRadius: radius.pill, paddingHorizontal: 10, paddingVertical: 5 },
  cover: { width: '100%', aspectRatio: 16 / 9, borderRadius: radius.md, backgroundColor: colors.surfaceAlt },
  barTrack: { position: 'absolute', left: 0, right: 0, bottom: 0, height: 4, backgroundColor: '#0007', borderBottomLeftRadius: radius.md, borderBottomRightRadius: radius.md, overflow: 'hidden' },
  favDot: { position: 'absolute', top: 6, right: 6, backgroundColor: '#000A', borderRadius: 10, padding: 3 },
  hoursTag: { position: 'absolute', top: 6, left: 6, backgroundColor: '#000A', borderRadius: radius.pill, paddingHorizontal: 6, paddingVertical: 2 },
  hoursTagText: { color: colors.text, fontSize: 10, fontWeight: '700' },
  rateTag: { position: 'absolute', bottom: 10, right: 6, flexDirection: 'row', alignItems: 'center', backgroundColor: '#000A', borderRadius: radius.pill, paddingHorizontal: 6, paddingVertical: 2 },
  rateTagText: { color: colors.text, fontSize: 10, fontWeight: '700' },
  line: { flexDirection: 'row', alignItems: 'center', gap: space(3), minHeight: 44, marginHorizontal: space(3), paddingVertical: space(1), borderBottomWidth: 1, borderColor: colors.border },
  lineCover: { width: 56, height: 32, borderRadius: 6, backgroundColor: colors.surfaceAlt },
  lineNum: { width: 52, textAlign: 'right' },
  cellTitle: { ...font.body, fontSize: 12, marginTop: 4 },
  empty: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: space(8) },
  exploreBtn: { flexDirection: 'row', alignItems: 'center', backgroundColor: colors.accent, paddingHorizontal: 20, paddingVertical: 12, borderRadius: radius.pill, marginTop: space(4) },
  steamBtn: { flexDirection: 'row', alignItems: 'center', backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border, paddingHorizontal: 20, paddingVertical: 12, borderRadius: radius.pill, marginTop: space(3) },
  sectionHead: { flexDirection: 'row', alignItems: 'center', gap: space(2), paddingHorizontal: space(3), paddingTop: space(5), paddingBottom: space(2) },
  sectionTitle: { ...font.h1, fontSize: 20 },
  sectionCount: { ...font.muted, backgroundColor: colors.surfaceAlt, paddingHorizontal: 8, paddingVertical: 2, borderRadius: radius.pill, overflow: 'hidden' },
  sectionRow: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: space(4), marginBottom: space(3) },
  statsStrip: { flexDirection: 'row', alignItems: 'center', backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border, borderRadius: radius.md, marginHorizontal: space(4), marginTop: space(4), paddingVertical: space(3) },
  statCell: { flex: 1, alignItems: 'center' },
  statNum: { ...font.h1, fontSize: 20 },
  statLbl: { ...font.muted, fontSize: 11 },
  statDiv: { width: 1, height: 28, backgroundColor: colors.border },
  playingCover: { width: 230, aspectRatio: 16 / 9, borderRadius: radius.md, backgroundColor: colors.surfaceAlt },
  playingBar: { height: 4, backgroundColor: colors.surfaceAlt, borderRadius: 2, marginTop: 6, overflow: 'hidden' },
  pickCard: { flexDirection: 'row', alignItems: 'center', backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border, borderRadius: radius.md, marginHorizontal: space(4), marginTop: space(5), padding: space(3) },
  pickIcon: { width: 46, height: 46, borderRadius: 23, backgroundColor: colors.accent, alignItems: 'center', justifyContent: 'center' },
  fab: { position: 'absolute', bottom: space(4), alignSelf: 'center', flexDirection: 'row', alignItems: 'center', backgroundColor: colors.accent, paddingHorizontal: 20, paddingVertical: 12, borderRadius: radius.pill, shadowColor: '#000', shadowOpacity: 0.4, shadowRadius: 8, shadowOffset: { width: 0, height: 4 }, elevation: 6 },
  fabText: { color: colors.accentInk, fontWeight: '800' },
  filterSheet: { position: 'absolute', bottom: space(4) + 52, alignSelf: 'center', flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: 8, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border, borderRadius: radius.lg, padding: space(3), maxWidth: 520 },
  filterChip: { backgroundColor: colors.surfaceAlt, paddingHorizontal: 14, paddingVertical: 8, borderRadius: radius.pill },
  filterChipActive: { backgroundColor: colors.accent },
  filterDivider: { width: '100%', height: 1, backgroundColor: colors.border, marginVertical: 4 },
});

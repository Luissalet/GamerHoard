import React, { useMemo, useState } from 'react';
import { View, Text, TextInput, Pressable, StyleSheet, ActivityIndicator } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { FlashList } from '@shopify/flash-list';
import { Image } from 'expo-image';
import { useRouter } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { Ionicons } from '@expo/vector-icons';
import { colors, space, font, radius } from '../src/theme';
import { useQuery } from '../src/useData';
import { useCopilotView } from '../src/copilotRegistry';
import { posterFor } from '../src/img';
import type { RecentRow } from '../src/db';
import { localHm, localDay } from '../src/dates';
import { familyWeb } from '../src/FamilyRelated';
import { asGame } from '../src/asGame';

const searchText = (text: string) => text.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

type HistoryRow = RecentRow | { header: string };

// Play history: logged sessions and DLC marked as done, newest first.
export default function HistoryScreen() {
  const router = useRouter();
  const { t } = useTranslation();
  const [query, setQuery] = useState('');
  const [attempt, setAttempt] = useState(0);
  const { loading, data: recent, error } = useQuery((d) => d.getRecent(200), [attempt]);
  const term = searchText(query.trim());
  const filtered = useMemo(() => (recent ?? []).filter((row) => searchText(row.title).includes(term)), [recent, term]);
  const rows = useMemo(() => {
    const grouped: HistoryRow[] = [];
    let lastDay = '';
    for (const row of filtered) {
      const day = localDay(row.watched_at);
      if (day && day !== lastDay) { grouped.push({ header: day }); lastDay = day; }
      grouped.push(row);
    }
    return grouped;
  }, [filtered]);
  useCopilotView('history', {
    view: { query, entries: filtered.length },
  }, [query, filtered]);

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: colors.bg }} edges={['top']}>
      <View style={s.head}>
        <Pressable accessibilityRole="button" accessibilityLabel={t('family.back')} style={s.back}
          onPress={() => (router.canGoBack() ? router.back() : router.replace('/(tabs)/profile'))}>
          <Ionicons name="chevron-back" size={26} color={colors.text} />
        </Pressable>
        <Text accessibilityRole="header" style={[font.h1, s.title]}>{t('history.title')}</Text>
        {familyWeb ? <Pressable accessibilityRole="link" style={[s.back, { marginRight: space(3) }]} onPress={() => router.push('/calendar')}>
          <Text style={s.link}>{t('calendar.title')}</Text>
        </Pressable> : null}
        {familyWeb ? <Pressable accessibilityRole="link" style={s.back} onPress={() => router.push('/journal')}>
          <Text style={s.link}>{t('journal.shortTitle')}</Text>
        </Pressable> : null}
      </View>
      <TextInput value={query} onChangeText={setQuery} accessibilityLabel={t('history.search')} placeholder={t('history.search')}
        placeholderTextColor={colors.textMuted} style={s.search} returnKeyType="search" />
      {error ? (
        <View style={s.notice}>
          <Text accessibilityRole="alert" style={font.body}>{t('history.error')}</Text>
          <Pressable accessibilityRole="button" style={s.back} onPress={() => setAttempt((n) => n + 1)}>
            <Text style={s.link}>{t('common.retry')}</Text>
          </Pressable>
        </View>
      ) : null}
      {loading ? (
        <View style={s.center}><ActivityIndicator accessibilityLabel={t('history.loading')} color={colors.accent} /></View>
      ) : (rows.length === 0 && !error ? (
        <View style={s.center}>
          <Ionicons name="time-outline" size={40} color={colors.textMuted} />
          <Text style={[font.muted, { marginTop: space(2) }]}>{t(term ? 'history.noMatches' : 'history.empty')}</Text>
        </View>
      ) : (
        <FlashList
          data={rows}
          getItemType={(item) => 'header' in item ? 'day' : 'event'}
          keyExtractor={(item, index) => 'header' in item ? 'day-' + item.header : 'event-' + item.kind + '-' + (item.id ?? index)}
          contentContainerStyle={{ padding: space(3), paddingBottom: space(8) }}
          renderItem={({ item }) =>
            'header' in item ? (
              <Text style={s.day}>{item.header}</Text>
            ) : (() => {
              const target = item.show_tvdb ? `/show/${item.show_tvdb}` : null;
              return (
                <Pressable accessibilityRole={target ? 'link' : undefined} style={s.row} disabled={!target}
                  {...(item.show_tvdb ? asGame(item.show_tvdb, item.title) : {})}
                  onPress={() => item.show_tvdb && router.push({ pathname: '/show/[id]', params: { id: String(item.show_tvdb), section: item.kind === 'game' ? 'sessions' : undefined } })}>
                  <Image source={{ uri: item.poster ?? posterFor(item.title) }} style={s.poster} contentFit="cover" />
                  <View style={{ flex: 1, marginLeft: space(3) }}>
                    <Text style={font.h2} numberOfLines={1}>{item.title}</Text>
                    <Text style={font.muted}>
                      {item.kind === 'episode' ? t('history.dlc') : t('history.game')}
                      {item.watched_at ? `  ·  ${localHm(String(item.watched_at))}` : ''}
                      {item.minutes != null ? `  ·  ${t('sessions.min', { n: item.minutes })}` : ''}
                    </Text>
                    {item.notes ? <Text style={s.notes}>{item.notes}</Text> : null}
                  </View>
                  {target ? <Ionicons name="chevron-forward" size={16} color={colors.textMuted} /> : null}
                </Pressable>
              );
            })()
          }
        />
      ))}
    </SafeAreaView>
  );
}
const s = StyleSheet.create({
  head: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: space(4), paddingVertical: space(3) },
  back: { minHeight: 44, minWidth: 44, justifyContent: 'center' },
  title: { flex: 1, marginLeft: space(1) },
  search: { ...font.body, marginHorizontal: space(4), minHeight: 44, paddingHorizontal: space(3), backgroundColor: colors.surface, borderRadius: radius.md, borderWidth: 1, borderColor: colors.border },
  notice: { marginHorizontal: space(4), marginTop: space(2), flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: space(2) },
  link: { ...font.body, color: colors.accent, fontWeight: '700' },
  notes: { ...font.body, marginTop: space(1) },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  day: { ...font.muted, fontWeight: '800', letterSpacing: 1, fontSize: 11, textTransform: 'uppercase', marginTop: space(4), marginBottom: space(2) },
  row: { flexDirection: 'row', alignItems: 'center', backgroundColor: colors.surface, borderRadius: radius.md, borderWidth: 1, borderColor: colors.border, padding: space(2.5), marginBottom: space(2) },
  poster: { width: 64, height: 36, borderRadius: 6, backgroundColor: colors.surfaceAlt },
});

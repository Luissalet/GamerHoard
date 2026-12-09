import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { useTranslation } from 'react-i18next';
import type { ShowRow } from './db';
import { colors, font, radius, space } from './theme';

export function PlayAgenda({ games }: { games: ShowRow[] }) {
  const { t, i18n } = useTranslation();
  const router = useRouter();
  const now = Date.now();
  const format = new Intl.DateTimeFormat(i18n.language, { dateStyle: 'medium', timeStyle: 'short' });
  const upcoming = games.flatMap(({ playPlan, title, tvdb_id }) =>
    playPlan && Date.parse(playPlan.start) + playPlan.minutes * 60_000 > now
      ? [{ ...playPlan, title, id: String(tvdb_id) }] : [],
  ).sort((a, b) => a.start.localeCompare(b.start));
  return (
    <View style={s.card} testID="play-agenda">
      <Text accessibilityRole="header" style={font.h2}>{t('playPlan.agenda')}</Text>
      {upcoming.length ? upcoming.map(({ title, id, start, minutes }) => (
        <View key={id} style={s.row}>
          <Pressable accessibilityRole="link" accessibilityLabel={t('playPlan.openPlan', { title })}
            onPress={() => router.push({ pathname: '/show/[id]', params: { id, section: 'plan' } })} style={s.summary}>
            <Text style={s.link}>{title}</Text>
            <Text style={font.muted}>{t('playPlan.summary', { date: format.format(new Date(start)), minutes })}</Text>
          </Pressable>
          <Pressable accessibilityRole="link" accessibilityLabel={t('playPlan.openTimer', { title })}
            onPress={() => router.push({ pathname: '/show/[id]', params: { id, section: 'sessions' } })} style={s.action}>
            <Text style={s.link}>{t('playPlan.timer')}</Text>
          </Pressable>
        </View>
      )) : <Text style={font.muted}>{t('playPlan.empty')}</Text>}
    </View>
  );
}

const s = StyleSheet.create({
  card: { marginHorizontal: space(4), marginTop: space(4), padding: space(3), borderWidth: 1, borderColor: colors.border, borderRadius: radius.md, backgroundColor: colors.surface, gap: space(2) },
  row: { flexDirection: 'row', alignItems: 'center', gap: space(3), minHeight: 44, paddingVertical: space(2), borderTopWidth: 1, borderColor: colors.border },
  summary: { flex: 1, minWidth: 0, minHeight: 44, justifyContent: 'center' },
  action: { minHeight: 44, justifyContent: 'center' },
  link: { ...font.body, color: colors.accent, fontWeight: '700' },
});

import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { useTranslation } from 'react-i18next';
import type { ShowRow } from './db';
import { colors, font, radius, space, tap, medium } from './theme';
import { ReservationDestinationLink } from './ReservationDestinationLink';

export function PlayAgenda({ games }: { games: ShowRow[] }) {
  const { t, i18n } = useTranslation();
  const router = useRouter();
  const now = Date.now();
  const format = new Intl.DateTimeFormat(i18n.language, { dateStyle: 'medium', timeStyle: 'short' });
  const upcoming = games.flatMap(({ scheduledPlans = [], title, tvdb_id }) =>
    scheduledPlans.filter(({ start, minutes }) => Date.parse(start) + minutes * 60_000 > now)
      .map((plan) => ({ ...plan, title, id: String(tvdb_id) })),
  ).sort((a, b) => a.start.localeCompare(b.start));
  const counts = new Map<string, number>();
  for (const { id } of upcoming) counts.set(id, (counts.get(id) ?? 0) + 1);
  const label = (id: string, title: string, start: string) => (counts.get(id) ?? 0) > 1
    ? title + ' · ' + format.format(new Date(start)) : title;
  return (
    <View style={s.card} testID="play-agenda">
      <Text accessibilityRole="header" style={font.h2}>{t('playPlan.agenda')}</Text>
      {upcoming.length ? upcoming.map(({ title, id, start, minutes, key, sessionId, prepared, appointment }) => {
        const reservationLabel = label(id, title, start);
        return (
          <View key={id + ':' + key} style={s.reservation}>
            <View style={s.row}>
              <Pressable accessibilityRole="link" accessibilityLabel={t('playPlan.openPlan', { title: reservationLabel })}
                onPress={() => router.push({ pathname: '/show/[id]', params: { id, section: 'plan', reservation: key } })} style={s.summary}>
                <Text style={s.link}>{title}</Text>
                <Text style={font.muted}>{t('playPlan.summary', { date: format.format(new Date(start)), minutes })}</Text>
              </Pressable>
              <Pressable accessibilityRole="link" accessibilityLabel={t('playPlan.openTimer', { title: reservationLabel })}
                onPress={() => router.push({ pathname: '/show/[id]',
                  params: { id, section: 'sessions', reservation: key, ...(sessionId ? {} : { plan: key }) } })} style={s.action}>
                <Text style={s.link}>{t('playPlan.timer')}</Text>
              </Pressable>
            </View>
            {appointment || prepared ? (
              <View style={s.destinations}>
                {appointment ? <ReservationDestinationLink destination={appointment} title={reservationLabel} action="agenda" /> : null}
                {prepared ? <ReservationDestinationLink destination={prepared} title={reservationLabel} /> : null}
              </View>
            ) : null}
          </View>
        );
      }) : <Text style={font.muted}>{t('playPlan.empty')}</Text>}
    </View>
  );
}

const s = StyleSheet.create({
  card: { marginHorizontal: space(4), marginTop: space(4), padding: space(3), borderWidth: 1, borderColor: colors.border, borderRadius: radius.md, backgroundColor: colors.surface, gap: space(2) },
  destinations: { flexDirection: 'row', flexWrap: 'wrap', gap: space(3) },
  reservation: { paddingVertical: space(2), borderTopWidth: 1, borderColor: colors.border },
  row: { flexDirection: 'row', alignItems: 'center', gap: space(3) },
  summary: { flex: 1, minWidth: 0, minHeight: tap, justifyContent: 'center' },
  action: { minHeight: tap, justifyContent: 'center' },
  link: { ...font.body, color: colors.link, fontWeight: medium },
});

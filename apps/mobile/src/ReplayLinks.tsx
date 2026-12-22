import React, { useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import type { FamilyRef, SessionReplays } from './db/types';
import { openFamilyItem } from './familyOpen';
import { colors, font, space, tap, linkWeight, medium } from './theme';

const SHORT_REPLAY = 12;

export function ReplayLinks({ session }: { session: SessionReplays }) {
  const { t } = useTranslation();
  const [failed, setFailed] = useState(false);
  const [expanded, setExpanded] = useState<number>();
  const replays = session.replays?.length ? session.replays : session.replay ? [session.replay] : [];
  const open = async (ref: FamilyRef) => {
    setFailed(false);
    setFailed(!await openFamilyItem(ref.uri, ref.locator));
  };
  if (!replays.length) return null;

  const link = (ref: FamilyRef, label: string, key?: string) => (
    <Pressable key={key} accessibilityRole="link" style={{ minHeight: tap, justifyContent: 'center' }}
      onPress={() => void open(ref)}>
      <Text style={{ ...font.body, color: colors.link, fontWeight: linkWeight }}>{label}</Text>
    </Pressable>
  );
  return (
    <View testID="session-replays" style={{ gap: space(1) }}>
      {replays.map(({ ref, turns }, index) => {
        const short = turns.length <= SHORT_REPLAY;
        const open = short || expanded === index;
        const shown = open ? turns : turns.filter(({ label }) => label).slice(0, SHORT_REPLAY);
        return (
          <View key={JSON.stringify([ref.uri, ref.locator])} style={{ flexDirection: 'row', flexWrap: 'wrap', columnGap: space(3) }}>
            {link(ref, replays.length === 1 ? t('playPlan.replay') : t('playPlan.replayNumber', { number: index + 1 }))}
            {shown.map(({ source, index: turn, label }) => {
              const name = turn === undefined ? '' : source.locator?.startsWith('tick:') ? '' : t('playPlan.turn', { number: turn + 1 });
              return link(source, [name, label].filter(Boolean).join(' · ') || t('playPlan.turn', { number: turn + 1 }), source.locator ?? String(turn));
            })}
            {short ? null : (
              <Pressable accessibilityRole="button" aria-expanded={open} style={{ minHeight: tap, justifyContent: 'center' }}
                onPress={() => setExpanded(open ? undefined : index)}>
                <Text style={{ ...font.body, color: colors.link, fontWeight: medium }}>
                  {t(open ? 'playPlan.fewerTurns' : 'playPlan.allTurns', { total: turns.length })}
                </Text>
              </Pressable>
            )}
          </View>
        );
      })}
      {failed ? <Text accessibilityRole="alert" style={font.muted}>{t('playPlan.openError')}</Text> : null}
    </View>
  );
}

import React, { useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import type { FamilyRef, SessionReplays } from './db/types';
import { openFamilyItem } from './familyOpen';
import { colors, font, space } from './theme';

export function ReplayLinks({ session }: { session: SessionReplays }) {
  const { t } = useTranslation();
  const [failed, setFailed] = useState(false);
  const replays = session.replays?.length ? session.replays : session.replay ? [session.replay] : [];
  const open = async (ref: FamilyRef) => {
    setFailed(false);
    setFailed(!await openFamilyItem(ref.uri, ref.locator));
  };
  if (!replays.length) return null;

  const link = (ref: FamilyRef, label: string, key?: string) => (
    <Pressable key={key} accessibilityRole="link" style={{ minHeight: 44, justifyContent: 'center' }}
      onPress={() => void open(ref)}>
      <Text style={{ ...font.body, color: colors.accent }}>{label}</Text>
    </Pressable>
  );
  return (
    <View testID="session-replays" style={{ gap: space(1) }}>
      {replays.map(({ ref, turns }, index) => (
        <View key={JSON.stringify([ref.uri, ref.locator])} style={{ flexDirection: 'row', flexWrap: 'wrap', columnGap: space(3) }}>
          {link(ref, replays.length === 1 ? t('playPlan.replay') : t('playPlan.replayNumber', { number: index + 1 }))}
          {turns.map(({ source, index: turn }, position) =>
            link(source, t('playPlan.turn', { number: turn + 1 }), String(position)))}
        </View>
      ))}
      {failed ? <Text accessibilityRole="alert" style={font.muted}>{t('playPlan.openError')}</Text> : null}
    </View>
  );
}

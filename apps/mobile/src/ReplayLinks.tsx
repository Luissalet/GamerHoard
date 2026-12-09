import React, { useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import type { FamilyRef, SessionReplay } from './db/types';
import { openFamilyItem } from './familyOpen';
import { colors, font, space } from './theme';

export function ReplayLinks({ replay }: { replay: SessionReplay }) {
  const { t } = useTranslation();
  const [failed, setFailed] = useState(false);
  const links = [{ ref: replay.ref, label: t('playPlan.replay') }, ...replay.turns.map((turn) => ({
    ref: turn.source, label: t('playPlan.turn', { number: turn.index + 1 }),
  }))];
  const open = async (ref: FamilyRef) => {
    setFailed(false);
    setFailed(!await openFamilyItem(ref.uri, ref.locator));
  };
  return (
    <View testID="session-replays">
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space(3) }}>
        {links.map(({ ref, label }, index) => (
          <Pressable key={index} accessibilityRole="link" style={{ minHeight: 44, justifyContent: 'center' }}
            onPress={() => void open(ref)}>
            <Text style={{ ...font.body, color: colors.accent }}>{label}</Text>
          </Pressable>
        ))}
      </View>
      {failed ? <Text accessibilityRole="alert" style={font.muted}>{t('playPlan.openError')}</Text> : null}
    </View>
  );
}

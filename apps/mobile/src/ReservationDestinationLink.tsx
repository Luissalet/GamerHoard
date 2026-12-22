import React, { useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import type { FamilyRef } from './db/types';
import { openFamilyItem } from './familyOpen';
import { colors, font, tap, linkWeight } from './theme';

export function ReservationDestinationLink({ destination, title, action = 'prepare' }: {
  destination: FamilyRef; title?: string; action?: 'agenda' | 'prepare';
}) {
  const { t } = useTranslation();
  const [failed, setFailed] = useState(false);
  const open = async () => {
    setFailed(false);
    setFailed(!await openFamilyItem(destination.uri, destination.locator));
  };
  return (
    <View>
      <Pressable accessibilityRole="link"
        accessibilityLabel={title ? t(action === 'agenda' ? 'playPlan.openAppointment' : 'playPlan.openPrepared', { title }) : undefined}
        onPress={() => void open()} style={{ alignSelf: 'flex-start', minHeight: tap, justifyContent: 'center' }}>
        <Text style={{ ...font.body, color: colors.link, fontWeight: linkWeight }}>{t(action === 'agenda' ? 'handoffs.open_agenda' : 'handoffs.open_prepare')}</Text>
      </Pressable>
      {failed ? <Text accessibilityRole="alert" style={font.muted}>{t('playPlan.openError')}</Text> : null}
    </View>
  );
}

import React, { useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import type { FamilyRef } from './db/types';
import { openFamilyItem } from './familyOpen';
import { colors, font } from './theme';

export function PreparedGameLink({ destination, title }: { destination: FamilyRef; title?: string }) {
  const { t } = useTranslation();
  const [failed, setFailed] = useState(false);
  const open = async () => {
    setFailed(false);
    setFailed(!await openFamilyItem(destination.uri, destination.locator));
  };
  return (
    <View>
      <Pressable accessibilityRole="link" accessibilityLabel={title ? t('playPlan.openPrepared', { title }) : undefined}
        onPress={() => void open()} style={{ alignSelf: 'flex-start', minHeight: 44, justifyContent: 'center' }}>
        <Text style={{ ...font.body, color: colors.accent }}>{t('handoffs.open_prepare')}</Text>
      </Pressable>
      {failed ? <Text accessibilityRole="alert" style={font.muted}>{t('playPlan.openError')}</Text> : null}
    </View>
  );
}

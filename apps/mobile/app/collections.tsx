import React, { useRef, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { familyWeb } from '../src/FamilyRelated';
import { useCopilotView } from '../src/copilotRegistry';
import { createCollection, loadCollections } from '../src/db/localapi';
import { colors, font, radius, space, tap, medium } from '../src/theme';
import { useQuery } from '../src/useData';
import { Collections } from '../src/web/pages';

export default function CollectionsScreen() {
  return familyWeb ? <Collections /> : <OwnCollectionsScreen />;
}

function OwnCollectionsScreen() {
  const router = useRouter();
  const { t } = useTranslation();
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);
  const [saveError, setSaveError] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const pending = useRef(false);
  const { data, loading, error } = useQuery(() => familyWeb ? loadCollections() : Promise.resolve({ collections: [] }), [attempt]);

  useCopilotView('collections', { editor: name ? { kind: 'list-new', fields: { name } } : undefined }, [name]);

  const save = async () => {
    if (pending.current || !name.trim()) return;
    pending.current = true;
    setBusy(true);
    setSaveError(false);
    try {
      const row = await createCollection(name.trim());
      setName('');
      router.push(`/list/${row.id}`);
    } catch { setSaveError(true); }
    finally {
      pending.current = false;
      setBusy(false);
    }
  };

  return (
    <SafeAreaView style={s.screen} edges={['top']}>
      <View style={s.header}>
        <Pressable accessibilityRole="button" accessibilityLabel={t('journal.back')} style={s.action}
          onPress={() => router.canGoBack() ? router.back() : router.replace('/')}>
          <Ionicons name="chevron-back" size={24} color={colors.text} />
        </Pressable>
        <Text accessibilityRole="header" style={font.h1}>{t('collections.title')}</Text>
      </View>
      <ScrollView contentContainerStyle={s.body} testID="collections">
        {!familyWeb ? <Text style={font.muted}>{t('collections.webOnly')}</Text> : (
          <>
            <View style={s.form}>
              <TextInput value={name} onChangeText={setName} editable={!busy} style={s.input} returnKeyType="done"
                accessibilityLabel={t('collections.name')} placeholder={t('collections.name')} placeholderTextColor={colors.textMuted}
                onSubmitEditing={save} />
              <Pressable accessibilityRole="button" style={s.action} disabled={!name.trim() || busy} onPress={save}>
                <Text style={s.link}>{t(busy ? 'collections.creating' : 'collections.create')}</Text>
              </Pressable>
            </View>
            {saveError ? <Text accessibilityRole="alert" style={font.body}>{t('collections.saveError')}</Text> : null}
            {loading ? <ActivityIndicator accessibilityLabel={t('collections.loading')} color={colors.accent} /> : null}
            {error ? (
              <View>
                <Text accessibilityRole="alert" style={font.body}>{t('collections.loadError')}</Text>
                <Pressable accessibilityRole="button" style={s.action} onPress={() => setAttempt((n) => n + 1)}>
                  <Text style={s.link}>{t('common.retry')}</Text>
                </Pressable>
              </View>
            ) : null}
            {!error && data?.collections.length === 0 ? <Text style={font.muted}>{t('collections.empty')}</Text> : null}
            {data?.collections.map((row) => (
              <Pressable key={row.id} accessibilityRole="link" accessibilityLabel={row.title}
                onPress={() => router.push(`/list/${row.id}`)} style={s.row}>
                <View style={s.label}>
                  <Text style={font.h2}>{row.title}</Text>
                  <Text style={font.muted}>{t(row.gameIds.length === 1 ? 'collections.games_one' : 'collections.games_other', { n: row.gameIds.length })}</Text>
                </View>
                <Ionicons name="chevron-forward" size={18} color={colors.quiet} />
              </Pressable>
            ))}
          </>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

const s = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  header: { flexDirection: 'row', alignItems: 'center', gap: space(3), paddingHorizontal: space(4), borderBottomWidth: 1, borderColor: colors.border },
  body: { padding: space(4), paddingBottom: space(10), gap: space(3) },
  form: { flexDirection: 'row', alignItems: 'center', gap: space(3) },
  input: { ...font.body, flex: 1, minWidth: 0, minHeight: tap, paddingHorizontal: space(2), backgroundColor: colors.surfaceAlt, borderRadius: radius.sm },
  action: { minHeight: tap, justifyContent: 'center', alignSelf: 'flex-start' },
  link: { ...font.body, color: colors.link, fontWeight: medium },
  row: { flexDirection: 'row', alignItems: 'center', padding: space(3), gap: space(2), borderRadius: radius.md, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border },
  label: { flex: 1, minWidth: 0, gap: space(1) },
});

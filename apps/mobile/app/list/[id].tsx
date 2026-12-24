import { familyWeb, FamilyArrival, FamilyNotice } from '../../src/FamilyRelated';
import React, { useState } from 'react';
import { View, Text, Pressable, StyleSheet, ActivityIndicator, useWindowDimensions, Platform, Alert, TextInput } from 'react-native';
import { Image } from 'expo-image';
import { FlashList } from '@shopify/flash-list';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';
import { Ionicons } from '@expo/vector-icons';
import { colors, space, font, radius } from '../../src/theme';
import { useQuery } from '../../src/useData';
import { data, type ListItemRow } from '../../src/db';
import { createCollection, isSharedCollection, loadSharedList, publishCollection } from '../../src/db/localapi';
import { posterFor } from '../../src/img';
import { useCopilotView } from '../../src/copilotRegistry';
import { MemoryPublication } from '../../src/MemoryPublication';
import { asGame } from '../../src/asGame';
import { Proposals } from '../../src/Proposals';
import { AddLibraryGame } from '../../src/AddLibraryGame';

export default function ListDetail() {
  const { id, family } = useLocalSearchParams<{ id: string; family?: string }>();
  const router = useRouter();
  const { t } = useTranslation();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const listId = Number(id);
  const shared = familyWeb && isSharedCollection(listId);
  const numColumns = Math.max(3, Math.min(10, Math.floor(width / 120)));
  const gutter = space(3);
  const itemWidth = (width - gutter * (numColumns + 1)) / numColumns;

  const [nonce, setNonce] = useState(0);
  const [editing, setEditing] = useState(false);
  const [renaming, setRenaming] = useState(false);
  const [name, setName] = useState('');
  const [copying, setCopying] = useState(false);
  const [saveError, setSaveError] = useState(false);
  useCopilotView('list', { view: { list_id: Number.isFinite(listId) ? listId : null }, editor: renaming ? { kind: 'list', fields: { name } } : undefined }, [id, renaming, name]);
  const { loading, data: d, error } = useQuery(async (src) => shared ? loadSharedList(listId) : ({
    list: await src.getListById(listId),
    items: await src.getListItems(listId),
  }), [id, nonce]);

  const removeItem = async (it: ListItemRow) => {
    setSaveError(false);
    try {
      await data.removeFromList(listId, { kind: it.kind, tvdb: it.tvdb_id, uuid: it.uuid });
      setNonce((n) => n + 1);
    } catch { setSaveError(true); }
  };
  const saveRename = async () => {
    const v = name.trim();
    setSaveError(false);
    try {
      if (v) { await data.renameList(listId, v); setNonce((n) => n + 1); }
      setRenaming(false);
    } catch { setSaveError(true); }
  };
  const confirmDelete = () => {
    const go = async () => {
      setSaveError(false);
      try { await data.deleteList(listId); goBack(); }
      catch { setSaveError(true); }
    };
    if (shared) void go();
    else if (Platform.OS === 'web') { if ((globalThis as any).confirm?.(t('lists.deleteConfirm'))) go(); }
    else Alert.alert(t('lists.deleteList'), t('lists.deleteConfirm'), [{ text: t('common.cancel'), style: 'cancel' }, { text: t('lists.deleteList'), style: 'destructive', onPress: go }]);
  };

  const goBack = () => (router.canGoBack() ? router.back() : router.replace('/(tabs)/profile'));
  const open = (it: ListItemRow) => {
    if (it.kind === 'series' && it.tvdb_id != null) router.push(`/show/${it.tvdb_id}`);
    else if (it.kind === 'movie' && it.uuid) router.push(`/movie/${it.uuid}`);
  };

  const list = d?.list;
  const items = d?.items ?? [];
  const copyToLibrary = async () => {
    if (!list || copying) return;
    setCopying(true);
    setSaveError(false);
    try {
      const games = items.flatMap((it) => it.kind === 'series' && it.tvdb_id != null ? [it.tvdb_id] : []);
      const result = await createCollection(list.name || t('profile.untitledList'), games);
      router.push(`/list/${result.id}`);
    } catch { setSaveError(true); }
    finally { setCopying(false); }
  };
  if ((family === 'list' || shared) && !loading && (error || !list)) {
    return <View style={s.center}><FamilyNotice message={t(error ? 'family.itemError' : 'family.missing')}
      onBack={() => router.replace('/profile')} onRetry={error ? () => setNonce((n) => n + 1) : undefined} /></View>;
  }

  return (
    <View style={{ flex: 1, backgroundColor: colors.bg, paddingTop: insets.top }}>
      <View style={s.header}>
        <Pressable onPress={goBack} hitSlop={10} style={s.back}><Ionicons name="chevron-back" size={24} color={colors.text} /></Pressable>
        <View style={{ flex: 1 }}>
          {renaming ? (
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: space(2) }}>
              <TextInput value={name} onChangeText={setName} accessibilityLabel={t('lists.namePlaceholder')} autoFocus onSubmitEditing={saveRename} style={[s.renameInput, { outlineStyle: 'none' } as any]} placeholderTextColor={colors.textMuted} />
              <Pressable onPress={saveRename} hitSlop={8}><Ionicons name="checkmark" size={22} color={colors.success} /></Pressable>
            </View>
          ) : (
          <FamilyArrival active={family === 'list'} title={list?.name}>
            <Text accessibilityRole="header" style={font.h1} numberOfLines={1}>{list?.name?.trim() || t('listDetail.fallbackTitle')}</Text>
          </FamilyArrival>
          )}
          {list ? (
            <Text style={font.muted}>
              {t(list.item_count === 1 ? 'profile.items_one' : 'profile.items_other', { n: list.item_count })}
              {' · '}{shared ? t('collections.shared') : list.is_public ? t('listDetail.public') : t('listDetail.private')}
            </Text>
          ) : null}
        </View>
        <Pressable accessibilityRole="button" accessibilityLabel={t('collections.rename')} onPress={() => { setName(list?.name ?? ''); setRenaming((v) => !v); }} hitSlop={8} style={{ padding: 6 }}><Ionicons name="pencil" size={18} color={colors.text} /></Pressable>
        <Pressable accessibilityRole="button" onPress={() => setEditing((v) => !v)} hitSlop={8} style={{ padding: 6 }}>
          <Text style={{ color: editing ? colors.accent : colors.text, fontWeight: '700' }}>{editing ? t('lists.done') : t('lists.edit')}</Text>
        </Pressable>
        <Pressable accessibilityRole="button" accessibilityLabel={t('lists.deleteList')} onPress={confirmDelete} hitSlop={8} style={{ padding: 6 }}><Ionicons name="trash-outline" size={18} color={colors.danger} /></Pressable>
      </View>

      {shared && list ? (
        <View style={s.notice}>
          <MemoryPublication key={listId} kind="collections" address={`hoard://gamerhoard/list/${listId}`}
            publish={(_, requestId) => publishCollection(listId, requestId)} />
        </View>
      ) : null}
      {shared && list ? <Proposals uri={`hoard://gamerhoard/list/${listId}`} onApplied={() => setNonce((n) => n + 1)} /> : null}
      {shared && list ? (
        <View style={{ paddingHorizontal: space(3), paddingTop: space(3) }}>
          <AddLibraryGame taken={(tvdb) => items.some((it) => it.tvdb_id === tvdb)}
            onAdd={async (tvdb) => { await data.addToList(listId, { kind: 'series', tvdb }); setNonce((n) => n + 1); }} />
        </View>
      ) : null}
      {saveError ? <Text accessibilityRole="alert" style={s.notice}>{t('collections.saveError')}</Text> : null}
      {familyWeb && !shared && list && items.some((it) => it.kind === 'series' && it.tvdb_id != null) ? (
        <Pressable accessibilityRole="button" onPress={copyToLibrary} disabled={copying} style={s.copyAction}>
          <Text style={{ color: colors.accent }}>{t(copying ? 'collections.copyingList' : 'collections.copyList')}</Text>
        </Pressable>
      ) : null}
      {loading ? (
        <View style={s.center}><ActivityIndicator color={colors.accent} /></View>
      ) : items.length === 0 ? (
        <View style={s.center}><Text style={font.muted}>{t('listDetail.empty')}</Text></View>
      ) : (
        <FlashList
          data={items}
          key={numColumns}
          numColumns={numColumns}
          keyExtractor={(it, i) => `${it.kind}:${it.tvdb_id ?? it.uuid ?? i}`}
          contentContainerStyle={{ padding: gutter, paddingBottom: space(10) }}
          renderItem={({ item }) => {
            const uri = item.poster ?? posterFor(item.title + (item.year ?? ''));
            return (
              <Pressable accessibilityRole={editing ? 'button' : 'link'}
                {...(item.kind === 'series' && item.tvdb_id != null ? asGame(item.tvdb_id, item.title) : {})}
                accessibilityLabel={editing ? t('collections.removeGame', { title: item.title }) : item.title} style={{ width: itemWidth, marginBottom: gutter, marginRight: gutter }} onPress={() => (editing ? removeItem(item) : open(item))}>
                <View>
                  <Image source={{ uri }} style={{ width: itemWidth, height: itemWidth * 1.5, borderRadius: radius.md, backgroundColor: colors.surfaceAlt, opacity: editing ? 0.6 : 1 } as any} contentFit="cover" transition={120} />
                  {item.kind === 'movie' && item.watched_at && !editing ? <View style={s.badge}><Ionicons name="checkmark" size={14} color={colors.accentInk} /></View> : null}
                  {editing ? <View style={[s.badge, { backgroundColor: colors.danger }]}><Ionicons name="close" size={14} color={colors.text} /></View> : null}
                </View>
                <Text style={[font.muted, { marginTop: 4 }]} numberOfLines={1}>{item.title}</Text>
              </Pressable>
            );
          }}
        />
      )}
    </View>
  );
}

const s = StyleSheet.create({
  header: { flexDirection: 'row', alignItems: 'center', gap: space(2), paddingHorizontal: space(3), paddingVertical: space(3) },
  notice: { ...font.muted, marginHorizontal: space(3) },
  copyAction: { paddingHorizontal: space(3), minHeight: 44, justifyContent: 'center', alignSelf: 'flex-start' },
  back: { width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center' },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  badge: { position: 'absolute', top: 6, right: 6, width: 22, height: 22, borderRadius: 11, backgroundColor: colors.success, alignItems: 'center', justifyContent: 'center', borderWidth: 2, borderColor: colors.bg },
  renameInput: { flex: 1, color: colors.text, fontSize: 17, fontWeight: '700', backgroundColor: colors.surfaceAlt, borderRadius: radius.sm, paddingHorizontal: space(2), paddingVertical: 6 },
});

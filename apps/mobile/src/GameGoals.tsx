import React, { useEffect, useRef, useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { Ionicons } from '@expo/vector-icons';
import { loadGameGoals, removeGameGoal, saveGameGoal, type GameGoal } from './db/localapi';
import { colors, font, radius, space, tap, medium } from './theme';
import { useCopilotView } from './copilotRegistry';
import { useQuery } from './useData';

export function GameGoals({ gameId }: { gameId: number }) {
  const { t } = useTranslation();
  const [attempt, setAttempt] = useState(0);
  const { data, loading, error } = useQuery(() => loadGameGoals(gameId), [gameId, attempt]);
  const [latest, setLatest] = useState<GameGoal[]>();
  const [draft, setDraft] = useState<{ id: string; title: string; editing: boolean }>();
  const [failed, setFailed] = useState(false);
  const [saving, setSaving] = useState(false);
  const pending = useRef(false);
  const goals = latest ?? data?.goals ?? [];
  const completed = goals.filter((goal) => goal.completed).length;
  useEffect(() => { setLatest(undefined); }, [data]);
  useCopilotView('game-goals', draft ? { editor: { kind: 'game', fields: { goal_title: draft.title } } } : null, [draft]);

  const perform = async (operation: () => Promise<{ goals: GameGoal[] }>) => {
    if (pending.current) return false;
    pending.current = true;
    setSaving(true);
    setFailed(false);
    try {
      setLatest((await operation()).goals);
      return true;
    } catch { setFailed(true); return false; }
    finally {
      pending.current = false;
      setSaving(false);
    }
  };

  const updateDraft = (value: string) => {
    if (draft) { setDraft({ ...draft, title: value }); return; }
    setDraft({ id: globalThis.crypto?.randomUUID?.() ?? Date.now().toString(36) + Math.random().toString(36).slice(2),
      title: value, editing: false });
  };

  const submit = async () => {
    if (!draft?.title.trim()) return;
    if (await perform(() => saveGameGoal(gameId, draft.id, { title: draft.title.trim() }))) setDraft(undefined);
  };

  return (
    <View style={s.card} testID="game-goals">
      <View style={s.header}>
        <Text accessibilityRole="header" style={font.h2}>{t('goals.title')}</Text>
        {goals.length ? <Text style={font.muted}>{t('goals.progress', { completed, total: goals.length })}</Text> : null}
      </View>
      {loading ? <Text accessibilityLiveRegion="polite" style={font.muted}>{t('goals.loading')}</Text> : null}
      {error ? (
        <View style={s.controls}>
          <Text accessibilityRole="alert" style={s.error}>{t('goals.loadError')}</Text>
          <Pressable accessibilityRole="button" onPress={() => setAttempt((n) => n + 1)} style={s.control}>
            <Text style={s.link}>{t('common.retry')}</Text>
          </Pressable>
        </View>
      ) : !loading && goals.length === 0 ? <Text style={font.muted}>{t('goals.empty')}</Text> : null}
      {goals.map((goal) => (
        <View key={goal.id} style={s.row} testID="goal-row">
          <Pressable accessibilityRole="checkbox" accessibilityLabel={goal.title} accessibilityState={{ checked: goal.completed }} aria-checked={goal.completed}
            disabled={saving} onPress={() => perform(() => saveGameGoal(gameId, goal.id, { completed: !goal.completed }))} style={s.check}>
            <Ionicons name={goal.completed ? 'checkbox-outline' : 'square-outline'} size={22} color={colors.accent} />
            <Text style={[font.body, s.label, goal.completed && s.done]}>{goal.title}</Text>
          </Pressable>
          <Pressable accessibilityRole="button" accessibilityLabel={t('goals.edit')} disabled={saving} style={s.icon}
            onPress={() => setDraft({ id: goal.id, title: goal.title, editing: true })}>
            <Ionicons name="pencil-outline" size={18} color={colors.textMuted} />
          </Pressable>
          <Pressable accessibilityRole="button" accessibilityLabel={t('goals.remove')} disabled={saving} style={s.icon}
            onPress={async () => {
              if (await perform(() => removeGameGoal(gameId, goal.id)) && draft?.id === goal.id) setDraft(undefined);
            }}>
            <Ionicons name="close-outline" size={21} color={colors.textMuted} />
          </Pressable>
        </View>
      ))}
      <TextInput value={draft?.title ?? ''} editable={!saving} onChangeText={updateDraft} onSubmitEditing={submit}
        accessibilityLabel={t(draft?.editing ? 'goals.editTitle' : 'goals.newTitle')} placeholder={t(draft?.editing ? 'goals.editTitle' : 'goals.newTitle')}
        placeholderTextColor={colors.textMuted} style={s.input} returnKeyType="done" />
      <View style={s.controls}>
        <Pressable accessibilityRole="button" disabled={saving || !draft?.title.trim()} onPress={submit} style={s.control}>
          <Text style={s.link}>{t(draft?.editing ? 'goals.save' : 'goals.add')}</Text>
        </Pressable>
        {draft?.editing ? (
          <Pressable accessibilityRole="button" disabled={saving} onPress={() => setDraft(undefined)} style={s.control}>
            <Text style={font.muted}>{t('common.cancel')}</Text>
          </Pressable>
        ) : null}
      </View>
      {failed ? <Text accessibilityRole="alert" style={s.error}>{t('goals.saveError')}</Text> : null}
    </View>
  );
}

const s = StyleSheet.create({
  card: { marginHorizontal: space(4), marginTop: space(4), padding: space(3), borderWidth: 1, borderColor: colors.border, borderRadius: radius.md, backgroundColor: colors.surface, gap: space(2) },
  header: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: space(2) },
  row: { flexDirection: 'row', alignItems: 'center', borderBottomWidth: 1, borderColor: colors.border },
  check: { flex: 1, minHeight: tap, flexDirection: 'row', alignItems: 'center', gap: space(2) },
  label: { flex: 1, minWidth: 0 },
  done: { color: colors.textMuted, textDecorationLine: 'line-through' },
  icon: { width: 44, minHeight: tap, alignItems: 'center', justifyContent: 'center' },
  input: { ...font.body, paddingHorizontal: space(3), minHeight: tap, backgroundColor: colors.surfaceAlt, borderRadius: radius.sm },
  controls: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: space(3) },
  control: { minHeight: tap, justifyContent: 'center', alignSelf: 'flex-start' },
  link: { ...font.body, color: colors.link, fontWeight: medium },
  error: { ...font.body, color: colors.danger },
});

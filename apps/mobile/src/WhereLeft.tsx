import React, { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import { Image } from 'expo-image';
import { useRouter } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { Ionicons } from '@expo/vector-icons';
import { askForHint, loadWhereLeft, loadWhereLeftGames, type GameHint, type WhereLeftInfo } from './db/localapi';
import { useCopilotView } from './copilotRegistry';
import { localHm } from './dates';
import { colors, font, radius, space } from './theme';
import { useQuery } from './useData';

const copy = {
  en: {
    title: 'Where you left off', resume: 'Pick up again', live: 'Playing now, since {{at}}', today: 'today', yesterday: 'yesterday', days: '{{n}} days ago', weeks: '{{n}} weeks ago',
    months: '{{n}} months ago', next: 'Next step', carried: 'You carried', saved: 'You saved at {{at}}', note: 'Your last note', goals: 'Still open', play: 'Watch the last minute',
    hint: 'Give me a hint', more: 'A bit more', solution: 'Tell me the solution', stuck: 'What are you stuck on? (optional)', failed: 'Baird is not answering. Start it from the Hub and try again.',
    loading: 'Thinking of a hint', from: 'From “{{title}}”', again: 'Another question',
  },
  es: {
    title: 'Dónde lo dejaste', resume: 'Retomar', live: 'Jugando ahora, desde las {{at}}', today: 'hoy', yesterday: 'ayer', days: 'hace {{n}} días', weeks: 'hace {{n}} semanas',
    months: 'hace {{n}} meses', next: 'Lo siguiente', carried: 'Llevabas', saved: 'Guardaste a las {{at}}', note: 'Tu última nota', goals: 'Por hacer', play: 'Ver el último minuto',
    hint: 'Dame una pista', more: 'Un poco más', solution: 'Dime la solución', stuck: '¿En qué te has atascado? (opcional)', failed: 'Baird no contesta. Enciéndelo en el Hub y prueba otra vez.',
    loading: 'Buscando una pista', from: 'De «{{title}}»', again: 'Otra pregunta',
  },
};
type Words = typeof copy.es;
const put = (text: string, values: Record<string, string | number>) => text.replace(/\{\{(\w+)\}\}/g, (_, key) => String(values[key] ?? ''));

function useWords(): [Words, 'es' | 'en'] {
  const { i18n } = useTranslation();
  const lang = i18n.language.startsWith('es') ? 'es' : 'en';
  return [copy[lang], lang];
}
const ago = (words: Words, days: number) => days <= 0 ? words.today : days === 1 ? words.yesterday : days < 14 ? put(words.days, { n: days })
  : days < 60 ? put(words.weeks, { n: Math.round(days / 7) }) : put(words.months, { n: Math.round(days / 30) });

/** The picture that brings it back; pressing it plays the last minute. */
function LastMinute({ picture, clip, label }: { picture: string | null; clip: string | null; label: string }) {
  const [playing, setPlaying] = useState(false);
  if (!picture && !clip) return null;
  if (playing && clip) {
    return React.createElement('video', { src: clip, poster: picture ?? undefined, controls: true, autoPlay: true, playsInline: true, 'data-testid': 'last-minute',
      style: { width: '100%', aspectRatio: '16 / 9', background: '#000', borderRadius: 2, display: 'block' } });
  }
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={label} disabled={!clip} onPress={() => setPlaying(true)} style={s.picture}>
      {picture ? <Image source={{ uri: picture }} style={StyleSheet.absoluteFill} contentFit="cover" /> : null}
      {clip ? <View style={s.play}><Ionicons name="play" size={16} color="#fff" /><Text style={s.playText}>{label}</Text></View> : null}
    </Pressable>
  );
}

function Hints({ gameId }: { gameId: number }) {
  const [words, lang] = useWords();
  const [question, setQuestion] = useState('');
  const [given, setGiven] = useState<GameHint[]>([]);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const pending = useRef(false);
  const last = given.at(-1);
  useCopilotView('game-hint', question ? { editor: { kind: 'game', fields: { stuck_on: question } } } : null, [question]);
  const ask = async () => {
    if (pending.current) return;
    pending.current = true;
    setBusy(true);
    setFailed(false);
    try {
      const hint = await askForHint(gameId, { question: question.trim(), level: (last?.level ?? 0) + 1, language: lang });
      setGiven((rows) => [...rows, hint]);
    } catch { setFailed(true); }
    finally { pending.current = false; setBusy(false); }
  };
  return (
    <View style={s.hints} testID="game-hints">
      {given.length ? null : React.createElement('input', { value: question, placeholder: words.stuck, 'aria-label': words.stuck, maxLength: 300, disabled: busy,
        onChange: (event: React.ChangeEvent<HTMLInputElement>) => setQuestion(event.target.value),
        onKeyDown: (event: React.KeyboardEvent) => { if (event.key === 'Enter') void ask(); },
        style: { flex: '1 1 220px', minWidth: 0, minHeight: 40, padding: '0 12px', fontFamily: 'system-ui, "Segoe UI", sans-serif', fontSize: 14, color: colors.text, background: colors.surfaceAlt, border: '1px solid ' + colors.border, borderRadius: radius.sm } })}
      {given.map((hint) => (
        <View key={hint.level} style={s.hint} accessibilityLiveRegion="polite">
          <Text style={font.body}>{hint.text}</Text>
          {hint.guide ? <Text style={font.muted}>{put(words.from, { title: hint.guide.title })}</Text> : null}
        </View>
      ))}
      <View style={s.row}>
        {!last || last.more ? (
          <Pressable accessibilityRole="button" disabled={busy} onPress={() => void ask()} style={s.button}>
            {busy ? <ActivityIndicator size="small" color={colors.text} accessibilityLabel={words.loading} /> : null}
            <Text style={s.buttonText}>{!last ? words.hint : last.level === 1 ? words.more : words.solution}</Text>
          </Pressable>
        ) : null}
        {given.length ? (
          <Pressable accessibilityRole="button" disabled={busy} onPress={() => { setGiven([]); setQuestion(''); }} style={s.quiet}>
            <Text style={font.muted}>{words.again}</Text>
          </Pressable>
        ) : null}
      </View>
      {failed ? <Text accessibilityRole="alert" style={s.error}>{words.failed}</Text> : null}
    </View>
  );
}

function Fact({ name, children }: { name: string; children: React.ReactNode }) {
  return <View style={s.fact}><Text style={s.factName}>{name}</Text><Text style={s.factText}>{children}</Text></View>;
}

/** On the game's page: twenty seconds to remember what you were doing. */
export function WhereLeft({ gameId }: { gameId: number }) {
  const [words, lang] = useWords();
  const { data } = useQuery(() => loadWhereLeft(gameId), [gameId]);
  if (!data?.known && !data?.live) return null;
  const { recap, session, days, live, goals } = data;
  return (
    <View style={s.card} testID="where-left">
      <View style={s.header}>
        <Text accessibilityRole="header" style={font.h2}>{words.title}</Text>
        <Text style={font.muted}>{live ? put(words.live, { at: localHm(live.startedAt) }) : days === null ? '' : ago(words, days)}</Text>
      </View>
      <View style={s.body}>
        {recap?.picture || recap?.clip ? <View style={s.media}><LastMinute picture={recap.picture} clip={recap.clip} label={words.play} /></View> : null}
        <View style={s.words}>
          {recap ? <Text style={s.text}>{recap.text[lang]}</Text> : null}
          {recap?.steps.length && !recap.text[lang].includes(recap.steps[0].slice(0, 30)) ? <Fact name={words.next}>{recap.steps[0]}</Fact> : null}
          {recap?.savedAt ? <Text style={font.muted}>{put(words.saved, { at: localHm(recap.savedAt) })}</Text> : null}
          {session?.notes ? <Fact name={words.note}>{session.notes}</Fact> : null}
          {goals.length ? <Fact name={words.goals}>{goals.slice(0, 3).join(', ')}</Fact> : null}
        </View>
      </View>
      {recap ? <Hints key={gameId} gameId={gameId} /> : null}
    </View>
  );
}

/** On the home page: the games with something to remember, the last one first. */
export function ResumeGames() {
  const [words, lang] = useWords();
  const router = useRouter();
  const [games, setGames] = useState<WhereLeftInfo[]>([]);
  useEffect(() => {
    let alive = true;
    const load = () => loadWhereLeftGames().then((found) => { if (alive) setGames(found.games); }).catch(() => {});
    void load();
    const again = () => { if (document.visibilityState === 'visible') void load(); };
    document.addEventListener('visibilitychange', again);
    return () => { alive = false; document.removeEventListener('visibilitychange', again); };
  }, []);
  if (!games.length) return null;
  return (
    <View style={s.resume} testID="resume-games">
      <Text accessibilityRole="header" style={font.h2}>{words.resume}</Text>
      {games.map((game) => (
        <Pressable key={game.gameId} accessibilityRole="link" onPress={() => router.push(`/show/${game.tvdbId}`)} style={s.resumeRow}
          {...{ dataSet: { hoardThing: game.uri, hoardType: 'game', hoardTitle: game.title } }}>
          <View style={s.thumb}>{game.recap?.picture ? <Image source={{ uri: game.recap.picture }} style={StyleSheet.absoluteFill} contentFit="cover" /> : null}</View>
          <View style={{ flex: 1, minWidth: 0 }}>
            <View style={s.header}>
              <Text style={s.resumeTitle} numberOfLines={1}>{game.title}</Text>
              <Text style={font.muted}>{game.live ? put(words.live, { at: localHm(game.live.startedAt) }) : ago(words, game.days ?? 0)}</Text>
            </View>
            <Text style={s.resumeText} numberOfLines={2}>{game.recap?.text[lang]}</Text>
          </View>
        </Pressable>
      ))}
    </View>
  );
}

const s = StyleSheet.create({
  card: { marginHorizontal: space(4), marginTop: space(4), padding: space(3), borderWidth: 1, borderColor: colors.border, borderRadius: radius.md, backgroundColor: colors.surface, gap: space(3) },
  header: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'baseline', columnGap: space(3) },
  body: { flexDirection: 'row', flexWrap: 'wrap', gap: space(4) },
  media: { flexGrow: 1, flexShrink: 1, flexBasis: 300, maxWidth: 460, minWidth: 0 },
  words: { flexGrow: 2, flexShrink: 1, flexBasis: 280, minWidth: 0, gap: space(2) },
  text: { fontSize: 15, lineHeight: 23, color: colors.text },
  picture: { width: '100%', aspectRatio: 16 / 9, borderRadius: 2, overflow: 'hidden', backgroundColor: colors.surfaceAlt },
  play: { position: 'absolute', left: 8, bottom: 8, flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: 32, paddingHorizontal: 10, borderRadius: 5, backgroundColor: 'rgba(10,10,14,.82)' },
  playText: { color: '#fff', fontSize: 13, fontWeight: '600' },
  fact: { gap: 2 },
  factName: { fontSize: 12, color: colors.textMuted },
  factText: { fontSize: 14, lineHeight: 20, color: colors.text },
  hints: { borderTopWidth: 1, borderColor: colors.border, paddingTop: space(3), flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: space(2) },
  hint: { width: '100%', gap: 2 },
  row: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: space(2) },
  button: { minHeight: 40, paddingHorizontal: space(3), flexDirection: 'row', gap: space(2), alignItems: 'center', justifyContent: 'center', borderRadius: radius.sm, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surfaceAlt },
  buttonText: { color: colors.text, fontSize: 14, fontWeight: '600' },
  quiet: { minHeight: 40, paddingHorizontal: space(2), justifyContent: 'center' },
  error: { ...font.muted, color: colors.danger, width: '100%' },
  resume: { marginHorizontal: space(4), marginTop: space(3), gap: space(1) },
  resumeRow: { flexDirection: 'row', gap: space(3), alignItems: 'center', paddingVertical: space(2), borderBottomWidth: 1, borderColor: colors.border },
  thumb: { width: 128, aspectRatio: 16 / 9, borderRadius: 2, overflow: 'hidden', backgroundColor: colors.surfaceAlt },
  resumeTitle: { fontSize: 15, fontWeight: '600', color: colors.text, flexShrink: 1 },
  resumeText: { fontSize: 13, lineHeight: 19, color: colors.textMuted },
});

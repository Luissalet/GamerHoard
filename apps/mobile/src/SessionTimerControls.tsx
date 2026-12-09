import React, { useEffect, useRef, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Ionicons } from '@expo/vector-icons';
import { useTranslation } from 'react-i18next';
import { colors, font, radius, space } from './theme';
import { elapsedMs, formatElapsed, pauseTimer, timerSession, timerStorageKey, type SessionTimer } from './sessionTimer';

const copy = {
  en: {
    start: 'Start timer', resume: 'Resume', pause: 'Pause', save: 'Save timed session', discard: 'Discard timer',
    label: 'Session timer', running: 'Running', paused: 'Paused',
    error: 'Could not update the timer. Try again.',
    saveError: 'Could not save the session. The timer is paused. Try saving again.',
  },
  es: {
    start: 'Iniciar cronómetro', resume: 'Reanudar', pause: 'Pausar', save: 'Guardar sesión cronometrada', discard: 'Descartar cronómetro',
    label: 'Cronómetro de sesión', running: 'En marcha', paused: 'En pausa',
    error: 'No se ha podido actualizar el cronómetro. Inténtalo de nuevo.',
    saveError: 'No se ha podido guardar la sesión. El cronómetro está en pausa. Prueba a guardarla de nuevo.',
  },
};

export function SessionTimerControls({ gameId, notes, onSave }: {
  gameId: number;
  notes: string;
  onSave: (session: ReturnType<typeof timerSession>) => Promise<void>;
}) {
  const { i18n } = useTranslation();
  const labels = copy[i18n.language.startsWith('es') ? 'es' : 'en'];
  const key = timerStorageKey(gameId);
  const [timer, setTimer] = useState<SessionTimer | null>(null);
  const [ready, setReady] = useState(false);
  const [now, setNow] = useState(Date.now);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<'timer' | 'save'>();
  const pending = useRef(false);

  useEffect(() => {
    let active = true;
    AsyncStorage.getItem(key).then((value) => {
      if (active && value) setTimer(JSON.parse(value) as SessionTimer);
    }).catch(() => { if (active) setError('timer'); })
      .finally(() => { if (active) setReady(true); });
    return () => { active = false; };
  }, [key]);

  const running = !!timer && timer.runningSince !== null;
  const toggleLabel = running ? labels.pause : timer ? labels.resume : labels.start;
  useEffect(() => {
    if (!running) return;
    setNow(Date.now());
    const interval = setInterval(() => setNow(Date.now()), 250);
    return () => clearInterval(interval);
  }, [running]);

  const store = async (value: SessionTimer | null) => {
    if (value) await AsyncStorage.setItem(key, JSON.stringify(value));
    else await AsyncStorage.removeItem(key);
    setNow(Date.now());
    setTimer(value);
  };

  const run = async (action: () => Promise<void>, failure: 'timer' | 'save' = 'timer') => {
    if (pending.current) return;
    pending.current = true;
    setBusy(true);
    setError(undefined);
    try { await action(); }
    catch { setError(failure); }
    finally {
      pending.current = false;
      setBusy(false);
    }
  };

  const toggle = () => run(async () => {
    const time = Date.now();
    const next = timer
      ? (running ? pauseTimer(timer, time) : { ...timer, runningSince: time })
      : { sessionId: 'timer-' + time.toString(36) + '-' + Math.random().toString(36).slice(2), startedAt: time, elapsedMs: 0, runningSince: time };
    await store(next);
  });

  const save = () => run(async () => {
    if (!timer) return;
    const stopped = pauseTimer(timer, Date.now());
    await store(stopped);
    await onSave(timerSession(stopped, notes));
    await store(null);
  }, 'save');

  return (
    <View style={s.timer}>
      {timer ? (
        <View style={s.line}>
          <Text style={s.clock} accessibilityLabel={labels.label + " " + formatElapsed(elapsedMs(timer, now))}>{formatElapsed(elapsedMs(timer, now))}</Text>
          <Text style={font.muted}>{running ? labels.running : labels.paused}</Text>
        </View>
      ) : null}
      <View style={s.line}>
        <Pressable accessibilityRole="button" accessibilityLabel={toggleLabel} disabled={!ready || busy} onPress={toggle} style={s.button}>
          <Ionicons name={running ? 'pause-outline' : timer ? 'play-outline' : 'timer-outline'} color={colors.text} size={19} />
          <Text style={s.control}>{toggleLabel}</Text>
        </Pressable>
        {timer ? (
          <Pressable accessibilityRole="button" disabled={busy} onPress={save} style={[s.button, s.primary]}>
            <Text style={[s.control, { color: colors.accentInk }]}>{labels.save}</Text>
          </Pressable>
        ) : null}
      </View>
      {timer && !running ? (
        <Pressable accessibilityRole="button" disabled={busy} onPress={() => run(() => store(null))} style={s.discard}>
          <Text style={font.muted}>{labels.discard}</Text>
        </Pressable>
      ) : null}
      {error ? <Text accessibilityRole="alert" style={s.error}>{error === 'save' ? labels.saveError : labels.error}</Text> : null}
    </View>
  );
}

const s = StyleSheet.create({
  timer: { gap: space(2), paddingTop: space(1) },
  line: { flexDirection: 'row', flexWrap: 'wrap', gap: space(2), alignItems: 'center' },
  clock: { ...font.h1, fontVariant: ['tabular-nums'] },
  button: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: space(1),
    paddingHorizontal: space(3), minHeight: 44, borderWidth: 1, borderColor: colors.border, borderRadius: radius.md,
  },
  primary: { backgroundColor: colors.accent, borderColor: colors.accent },
  control: { ...font.body, fontWeight: '700' },
  discard: { minHeight: 44, alignSelf: 'flex-start', justifyContent: 'center' },
  error: { ...font.body, color: colors.danger },
});

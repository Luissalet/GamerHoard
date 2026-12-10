import React, { useEffect, useRef, useState } from 'react';
import { Pressable, Text, TextInput, View, StyleSheet } from 'react-native';
import { useTranslation } from 'react-i18next';
import { useRouter } from 'expo-router';
import { loadGameOutputs, loadPlayProjects, loadPurchaseGames, sendGameAction, sendScheduledAgenda, type GameHandoff, type GameOutput, type PlayProject, type Reservation } from './db/localapi';
import { openFamilyItem } from './familyOpen';
import { focusSection } from './FamilyRelated';
import { GameDeliveryLog } from './GameDeliveryLog';
import { PurchaseProgress } from './PurchaseProgress';
import { colors, font, radius, space } from './theme';
import { useQuery } from './useData';

export function GameHandoffs({ gameId, reservation, selectedKey, deliveryId, purchaseKey, focusPurchase, refreshVersion, upcomingCount }: {
  gameId: number; reservation?: Reservation | null; selectedKey?: string; deliveryId?: string; purchaseKey?: string; focusPurchase?: boolean; refreshVersion?: number;
  upcomingCount: number;
}) {
  const { t, i18n } = useTranslation();
  const router = useRouter();
  const [visible, setVisible] = useState(Boolean(deliveryId || purchaseKey || focusPurchase));
  useEffect(() => { if (deliveryId) setVisible(true); }, [deliveryId]);
  const [attempt, setAttempt] = useState(0);
  const [outputVersion, setOutputVersion] = useState(0);
  const [compose, setCompose] = useState(false);
  const showForm = visible && ((!deliveryId && !purchaseKey) || compose);
  const loadOutputs = visible || Boolean(reservation);
  const projectsQuery = useQuery(() => showForm ? loadPlayProjects() : Promise.resolve(null), [showForm, attempt]);
  const outputsQuery = useQuery(() => loadOutputs ? loadGameOutputs(gameId) : Promise.resolve(null), [loadOutputs, gameId, outputVersion, refreshVersion]);
  const [projectUri, setProjectUri] = useState('');
  const [savedProject, setSavedProject] = useState<PlayProject>();
  const [format, setFormat] = useState('');
  const [orderRef, setOrderRef] = useState('');
  const orderInput = useRef<TextInput>(null);
  useEffect(() => {
    if (showForm && focusPurchase) orderInput.current?.focus();
  }, [showForm, focusPurchase]);
  const [currencyDraft, setCurrency] = useState<string>();
  const currency = currencyDraft ?? outputsQuery.data?.currency ?? 'EUR';
  const [units, setUnits] = useState('1');
  const [addingGames, setAddingGames] = useState(false);
  const [gameQuery, setGameQuery] = useState('');
  const [extraGames, setExtraGames] = useState<{ gameId: string; title: string; units: string }[]>([]);
  const gameOptions = useQuery(() => addingGames ? loadPurchaseGames(gameQuery.trim()) : Promise.resolve(null),
    [addingGames, gameQuery, attempt]);
  const options = (gameOptions.data?.games ?? [])
    .filter((game) => game.tvdbId !== gameId && !extraGames.some((entry) => entry.gameId === game.id)).slice(0, 8);
  const quantity = Number(units.trim().replace(',', '.'));
  const extraLines = extraGames.map(({ gameId: id, units: value }) => ({ gameId: id, quantity: Number(value.trim().replace(',', '.')) }));
  const hasQuantities = [quantity, ...extraLines.map((line) => line.quantity)].every((value) => Number.isFinite(value) && value > 0);
  const [busy, setBusy] = useState<GameHandoff | 'agendaSeries'>();
  const [agendaSeries, setAgendaSeries] = useState<{ total: number; pendingKeys: Set<string> }>();
  const pending = useRef(false);
  const [status, setStatus] = useState<'done' | 'pending' | 'failed' | 'unavailable' | 'openError' | 'lookup_unavailable'>();
  const [purchaseLink, setPurchaseLink] = useState<{ purchase: string; delivery: string }>();
  const activeProjects = projectsQuery.data?.ok ? projectsQuery.data.projects : undefined;
  const projects = savedProject && !activeProjects?.some((entry) => entry.ref.uri === savedProject.ref.uri)
    ? [...(activeProjects ?? []), savedProject] : activeProjects;
  const project = projects?.find((row) => row.ref.uri === projectUri) ?? (projects?.length === 1 ? projects[0] : undefined);
  const date = new Intl.DateTimeFormat(i18n.language, { dateStyle: 'medium', timeStyle: 'short' });
  const outputs = outputsQuery.data?.outputs ?? [];
  const agendaRemaining = agendaSeries ? [...agendaSeries.pendingKeys].filter((key) =>
    !outputs.some((output) => output.action === 'agenda' && output.key === 'agenda:' + key)).length : 0;
  const isReservationOutput = (output: GameOutput) => Boolean(reservation && output.action !== 'purchase'
    && output.key === output.action + ':' + reservation.key);
  const purchase = purchaseKey ? outputs.find((row) => row.action === 'purchase' && row.key === purchaseKey) : undefined;
  const reservationOutputs = purchaseKey ? [] : outputs.filter(isReservationOutput);
  const savedFormat = reservation?.state === 'planned' && !purchaseKey && !deliveryId && !reservationOutputs.some((output) => output.action === 'prepare')
    ? outputsQuery.data?.lastPreparation?.format : undefined;
  const otherOutputs = purchaseKey ? [] : outputs.filter((row) => !isReservationOutput(row) && (!selectedKey || row.key === row.action + ':' + selectedKey));
  const deliveries = (outputsQuery.data?.deliveries ?? []).filter((row) => purchaseKey ? row.key === purchaseKey
    : !selectedKey || row.reservationKey === selectedKey || row.requestId === deliveryId
      || (row.action === 'agenda' && agendaSeries?.pendingKeys.has(row.reservationKey ?? '')));
  const purchasePanel = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (visible && purchase?.key && purchasePanel.current) focusSection(purchasePanel.current);
  }, [visible, purchase?.key]);
  const openCompose = () => {
    if (purchase) {
      const context = purchase.purchaseContext;
      setOrderRef(purchase.orderRef ?? '');
      setCurrency(context?.currency ?? /^purchase:([^:]+):/.exec(purchase.key)?.[1] ?? '');
      setUnits(String(context?.quantity ?? 1));
      setProjectUri(context?.project.uri ?? '');
      setSavedProject(context ? { name: t('handoffs.savedProject'), ref: context.project, scope: context.scope } : undefined);
    }
    setCompose(true);
  };

  const performSend = async (action: GameHandoff | 'agendaSeries', execute: () => Promise<void>) => {
    if (pending.current) return;
    pending.current = true;
    setBusy(action);
    setStatus(undefined);
    setAgendaSeries(undefined);
    setPurchaseLink(undefined);
    try { await execute(); }
    catch { setStatus('failed'); }
    finally {
      pending.current = false;
      setBusy(undefined);
      setOutputVersion((value) => value + 1);
    }
  };

  const send = (action: GameHandoff, reusePreparation = false) => {
    if (!project && !reusePreparation) return;
    return performSend(action, async () => {
      const result = await sendGameAction(gameId, action, project, {
        format, orderRef, currency, quantity, reservationKey: reservation?.key ?? selectedKey,
        ...(reusePreparation ? { reusePreparation } : {}),
        ...(action === 'purchase' && extraLines.length ? { additionalLines: extraLines } : {}),
      });
      setStatus(result.code === 'lookup_unavailable' ? 'lookup_unavailable'
        : result.code === 'tool_missing' || result.code === 'app_missing' ? 'unavailable' : result.status);
      if (action === 'purchase' && result.status === 'done') {
        setPurchaseLink({ purchase: 'purchase:' + currency.trim().toUpperCase() + ':' + orderRef.trim(), delivery: '' });
      } else if (action === 'purchase' && result.status === 'pending' && result.request_id) {
        setPurchaseLink({ purchase: '', delivery: result.request_id });
      }
    });
  };

  const sendAgendaSeries = () => {
    if (!project) return;
    return performSend('agendaSeries', async () => {
      const { deliveries } = await sendScheduledAgenda(gameId, project);
      const pendingKeys = new Set(deliveries.filter(({ status }) => status !== 'done').map(({ reservationKey }) => reservationKey));
      setAgendaSeries({ total: deliveries.length, pendingKeys });
    });
  };

  const action = (name: GameHandoff, enabled: boolean) => (
    <Pressable accessibilityRole="button" disabled={!enabled || !project || !!busy} onPress={() => void send(name)} style={s.button}>
      <Text style={s.action}>{t(busy === name ? 'handoffs.sending' : 'handoffs.' + name)}</Text>
    </Pressable>
  );

  const outputLink = (output: GameOutput) => (
    <Pressable key={output.key} accessibilityRole="link" style={s.button} onPress={async () => {
      setStatus(undefined);
      if (!await openFamilyItem(output.result.uri, output.result.locator)) setStatus('openError');
    }}>
      <Text style={s.action}>{t('handoffs.open_' + output.action)}
        {output.orderRef ? ' · ' + output.orderRef : output.start ? ' · ' + date.format(new Date(output.start)) : ''}
      </Text>
    </Pressable>
  );

  return (
    <View style={s.section} testID="game-handoffs">
      {reservationOutputs.length ? (
        <View style={s.row} testID="reservation-destinations">
          {reservationOutputs.map(outputLink)}
        </View>
      ) : null}
      {savedFormat ? (
        <Pressable accessibilityRole="button" disabled={!!busy} style={s.button} onPress={() => void send('prepare', true)}>
          <Text style={s.action}>{t(busy === 'prepare' ? 'handoffs.sending' : 'handoffs.prepareWith', { format: savedFormat })}</Text>
        </Pressable>
      ) : null}
      {outputsQuery.error && loadOutputs ? (
        <View style={s.row}>
          <Text accessibilityRole="alert" style={font.muted}>{t('handoffs.outputsError')}</Text>
          <Pressable accessibilityRole="button" style={s.button} onPress={() => setOutputVersion((value) => value + 1)}>
            <Text style={s.action}>{t('common.retry')}</Text>
          </Pressable>
        </View>
      ) : null}
      {status ? <Text accessibilityRole={status === 'openError' ? 'alert' : undefined}
        accessibilityLiveRegion="polite" style={font.muted}>{t('handoffs.' + status)}</Text> : null}
      <Pressable accessibilityRole="button" aria-expanded={visible} style={s.button} onPress={() => setVisible((open) => !open)}>
        <Text style={s.action}>{t('handoffs.title')}</Text>
      </Pressable>
      {visible ? (
        <>
          {purchaseKey ? (
            <Pressable accessibilityRole="link" style={s.button}
              onPress={() => router.dismissTo({ pathname: '/wishlist', params: { view: 'purchases' } })}>
              <Text style={s.action}>{t('wish.trackedPurchases')}</Text>
            </Pressable>
          ) : null}
          {purchaseKey && !outputsQuery.data && !outputsQuery.error ? <Text style={font.muted}>{t('wish.loadingPurchases')}</Text> : null}
          {purchaseKey && outputsQuery.data && !purchase ? <Text style={font.muted}>{t('wish.missingPurchase')}</Text> : null}
          {purchase ? React.createElement('div', {
            ref: purchasePanel, tabIndex: -1, 'data-testid': 'purchase-detail',
          }, outputLink(purchase), <PurchaseProgress key={purchase.result.uri} gameId={gameId} shipment={purchase.result.uri} />) : null}
          {showForm ? (
            <>
              {!savedProject && (projectsQuery.error || projectsQuery.data?.ok === false) ? (
                <View>
                  <Text accessibilityRole="alert" style={font.muted}>{t('handoffs.projectError')}</Text>
                  <Pressable accessibilityRole="button" onPress={() => setAttempt((n) => n + 1)} style={s.button}>
                    <Text style={s.action}>{t('common.retry')}</Text>
                  </Pressable>
                </View>
              ) : !projects ? <Text style={font.muted}>{t('handoffs.loadingProjects')}</Text>
                : !projects.length ? <Text style={font.muted}>{t('handoffs.noProjects')}</Text> : (
                  <select aria-label={t('handoffs.project')} value={project?.ref.uri ?? ''} style={selectorStyle}
                    onChange={(event) => setProjectUri(event.target.value)}>
                    <option value="">{t('handoffs.project')}</option>
                    {projects.map(({ name, ref }) => <option key={ref.uri} value={ref.uri}>{name}</option>)}
                  </select>
                )}
              {reservation ? action('agenda', true) : null}
              {upcomingCount > 1 && !purchaseKey && !deliveryId ? (
                <Pressable accessibilityRole="button" disabled={!project || !!busy} style={s.button}
                  onPress={() => void sendAgendaSeries()}>
                  <Text style={s.action}>{t(busy === 'agendaSeries' ? 'handoffs.sending' : 'handoffs.sendScheduledAgenda')}</Text>
                </Pressable>
              ) : null}
              {agendaSeries ? (
                <Text accessibilityLiveRegion="polite" style={font.muted}>
                  {t(agendaRemaining ? 'handoffs.agendaSomeConfirmed' : 'handoffs.agendaAllConfirmed',
                    { total: agendaSeries.total, confirmed: agendaSeries.total - agendaRemaining })}
                </Text>
              ) : null}
              {reservation?.state === 'planned' ? (
                <View style={s.row}>
                  <TextInput value={format} onChangeText={setFormat} style={s.input} accessibilityLabel={t('handoffs.format')}
                    placeholder={t('handoffs.format')} placeholderTextColor={colors.textMuted} />
                  {action('prepare', Boolean(format.trim()))}
                </View>
              ) : null}
              {selectedKey ? null : (
                <View style={s.purchaseForm}>
                  <View style={s.row}>
                    <TextInput ref={orderInput} value={orderRef} onChangeText={setOrderRef} style={s.input} accessibilityLabel={t('handoffs.order')}
                      placeholder={t('handoffs.order')} placeholderTextColor={colors.textMuted} />
                    <TextInput value={currency} onChangeText={setCurrency} onFocus={() => setCurrency((value) => value ?? currency)}
                      style={s.currency} accessibilityLabel={t('handoffs.currency')}
                      placeholder={t('handoffs.currency')} placeholderTextColor={colors.textMuted} autoCapitalize="characters" />
                    <TextInput value={units} onChangeText={setUnits} style={s.currency} accessibilityLabel={t('handoffs.quantity')}
                      placeholder={t('handoffs.quantity')} placeholderTextColor={colors.textMuted} inputMode="decimal" />
                  </View>
                  {extraGames.map((entry) => (
                    <View key={entry.gameId} style={s.row}>
                      <Text style={font.body}>{entry.title}</Text>
                      <TextInput value={entry.units} style={s.currency} accessibilityLabel={t('handoffs.quantityFor', { title: entry.title })}
                        inputMode="decimal" onChangeText={(value) => setExtraGames((games) => games.map((game) =>
                          game.gameId === entry.gameId ? { ...game, units: value } : game))} />
                      <Pressable accessibilityRole="button" accessibilityLabel={t('handoffs.removeOrderGame', { title: entry.title })}
                        style={s.button} onPress={() => setExtraGames((games) => games.filter((game) => game.gameId !== entry.gameId))}>
                        <Text style={s.action}>{t('handoffs.removeOrderGameLabel')}</Text>
                      </Pressable>
                    </View>
                  ))}
                  <View style={s.row}>
                    <Pressable accessibilityRole="button" aria-expanded={addingGames} style={s.button} onPress={() => setAddingGames((open) => !open)}>
                      <Text style={s.action}>{t(addingGames ? 'handoffs.hideOrderGames' : 'handoffs.addOrderGames')}</Text>
                    </Pressable>
                    {action('purchase', Boolean(orderRef.trim() && currency.trim() && hasQuantities))}
                  </View>
                  {addingGames ? (
                    <View style={s.purchaseForm} testID="purchase-game-options">
                      <TextInput value={gameQuery} onChangeText={setGameQuery} style={s.gameSearch} accessibilityLabel={t('handoffs.searchOrderGames')}
                        placeholder={t('handoffs.searchOrderGames')} placeholderTextColor={colors.textMuted} />
                      {gameOptions.error ? (
                        <View style={s.row}>
                          <Text accessibilityRole="alert" style={font.muted}>{t('handoffs.orderGamesError')}</Text>
                          <Pressable accessibilityRole="button" style={s.button} onPress={() => setAttempt((n) => n + 1)}>
                            <Text style={s.action}>{t('common.retry')}</Text>
                          </Pressable>
                        </View>
                      ) : !gameOptions.data ? <Text style={font.muted}>{t('handoffs.loadingOrderGames')}</Text>
                        : !options.length ? <Text style={font.muted}>{t('handoffs.noOrderGames')}</Text> : null}
                      {options.map((game) => (
                        <Pressable key={game.id} accessibilityRole="button" style={s.button} onPress={() =>
                          setExtraGames((items) => [...items, { gameId: game.id, title: game.title, units: '1' }])}>
                          <Text style={s.action}>{t('handoffs.pickOrderGame', { title: game.title })}</Text>
                        </Pressable>
                      ))}
                    </View>
                  ) : null}
                </View>
              )}
            </>
          ) : (
            <Pressable accessibilityRole="button" onPress={openCompose} style={s.button}>
              <Text style={s.action}>{t(purchase ? 'handoffs.editOrder' : 'handoffs.newDelivery')}</Text>
            </Pressable>
          )}
          {deliveryId && !outputsQuery.data && !outputsQuery.error ? <Text style={font.muted}>{t('handoffs.loadingDelivery')}</Text> : null}
          {deliveryId && outputsQuery.data && !outputsQuery.data.deliveries.some((entry) => entry.requestId === deliveryId)
            ? <Text style={font.muted}>{t('handoffs.missingDelivery')}</Text> : null}
          {otherOutputs.map((output) => (
            <React.Fragment key={output.key}>
              {outputLink(output)}
              {output.action === 'purchase' ? <PurchaseProgress gameId={gameId} shipment={output.result.uri} /> : null}
            </React.Fragment>
          ))}
          {purchaseLink ? (
            <Pressable accessibilityRole="link" style={s.button} onPress={() => {
              if (purchaseLink.purchase && purchaseLink.purchase === purchaseKey && purchasePanel.current) focusSection(purchasePanel.current);
              else router.setParams({ section: 'purchase', reservation: '', ...purchaseLink });
            }}>
              <Text style={s.action}>{t(purchaseLink.purchase ? 'handoffs.viewConfirmedOrder' : 'handoffs.viewPendingOrder')}</Text>
            </Pressable>
          ) : null}
          <GameDeliveryLog gameId={gameId} deliveryId={purchaseKey ? undefined : deliveryId}
            onResume={() => setOutputVersion((value) => value + 1)} deliveries={deliveries} />
        </>
      ) : null}
    </View>
  );
}

const selectorStyle: React.CSSProperties = {
  color: colors.text, background: colors.surfaceAlt, border: '1px solid ' + colors.border,
  borderRadius: radius.sm, minHeight: 44, minWidth: 0, padding: '0 8px', font: 'inherit',
};

const s = StyleSheet.create({
  section: { borderTopWidth: 1, borderTopColor: colors.border, gap: space(2), marginTop: space(2) },
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: space(2), alignItems: 'center' },
  purchaseForm: { gap: space(2) },
  gameSearch: { ...font.body, minHeight: 44, minWidth: 0, paddingHorizontal: space(2),
    borderWidth: 1, borderColor: colors.border, borderRadius: radius.sm, backgroundColor: colors.surfaceAlt },
  input: { ...font.body, flexGrow: 1, flexBasis: 115, minHeight: 44, minWidth: 0, backgroundColor: colors.surfaceAlt, paddingHorizontal: space(2), borderRadius: radius.sm },
  currency: { ...font.body, width: 75, minHeight: 44, backgroundColor: colors.surfaceAlt, paddingHorizontal: space(2), borderRadius: radius.sm },
  button: { minHeight: 44, justifyContent: 'center', alignSelf: 'flex-start' },
  action: { ...font.body, color: colors.accent, fontWeight: '700' },
});

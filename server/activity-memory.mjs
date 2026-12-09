import { knowRemember } from './hoard-commons/fam-services.js';

export const ACTIVITY_URI = 'hoard://gamerhoard/activity/';

export function activityDates(id) {
  const match = /^(\d{4}-\d{2}-\d{2})--(\d{4}-\d{2}-\d{2})$/.exec(id);
  return match && match[1] <= match[2] ? { from: match[1], to: match[2] } : null;
}

export async function publishPlayActivity(library, { from, to, language, requestId } = {}) {
  const dates = activityDates(String(from ?? '') + '--' + String(to ?? ''));
  if (!dates) return { ok: false };
  const report = await library.activity({ ...dates, limit: 5 });
  const spanish = !language || String(language).startsWith('es');
  const label = spanish ? 'Actividad de juego' : 'Play activity';
  const dateRange = dates.from + ' – ' + dates.to;
  const title = label + ' · ' + dateRange;
  const minutes = report.totals.minutes;
  const totals = spanish
    ? 'Minutos: ' + minutes + ' · Sesiones: ' + report.totals.sessions + ' · Juegos: ' + report.totals.games
    : 'Minutes: ' + minutes + ' · Sessions: ' + report.totals.sessions + ' · Games: ' + report.totals.games;
  const uri = ACTIVITY_URI + dates.from + '--' + dates.to;
  const item = {
    uri, title, kind: 'activity', scope: { sphere: 'personal' },
    text: [title, totals, ...report.games.map((game) => game.title + ' · ' + game.minutes + ' min')].join('\n'),
    meta: { ...dates, timezone: 'UTC', ...report.totals },
  };
  const result = await knowRemember(item, { timeoutS: 6, idempotencyKey: requestId || undefined });
  return result.ok ? { ok: true, uri, title } : { ok: false, queued: !!result.queued };
}

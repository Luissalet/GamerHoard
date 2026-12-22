// The calls of the stdio server go through the web app when it is open with this same library: there each conversation has its own
// proposals and its changes are recorded. With the app closed the library is used directly, as always.
import { readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const KINDS = 'hoard://gamerhoard/game/<id>, hoard://gamerhoard/list/<id>';
const FORWARDED = ['code', 'hint', 'candidates', 'details', 'issues'];

/** The family's tools to leave changes for the person to decide, as this server lists them. */
export function proposalTools() {
  try {
    const shared = JSON.parse(readFileSync(join(HERE, '..', 'server', 'hoard-commons', 'proposal-tools.json'), 'utf8'));
    return Object.entries(shared).map(([name, tool]) => ({ name, description: tool.description.replace('{kinds}', KINDS), inputSchema: tool.inputSchema,
      annotations: { readOnlyHint: tool.readOnly, destructiveHint: false, idempotentHint: tool.readOnly, openWorldHint: false } }));
  } catch { return []; }
}

const said = (value, limit) => String(value ?? '').replace(/[^\x20-\x7e]/g, '').trim().slice(0, limit);

/** Which agent and which conversation make a call: what the call says, and if it says nothing the environment. */
export function callerHeaders(meta, env = process.env) {
  const out = {};
  for (const [header, key, variable, limit] of [['X-Agent-Id', 'hoard/agent', 'HOARD_AGENT_ID', 80], ['X-Agent-Session', 'hoard/session', 'HOARD_AGENT_SESSION', 120],
    ['X-Hoard-Mode', '', 'HOARD_AGENT_MODE', 20], ['X-Hoard-Proposal', '', 'HOARD_PROPOSAL', 80]]) {
    const value = said((key && meta?.[key]) || env[variable], limit);
    if (value) out[header] = value;
  }
  return out;
}

export function createThroughApp({ libraryPath, env = process.env, fetchImpl = globalThis.fetch }) {
  const base = String(env.GAMERHOARD_URL || `http://127.0.0.1:${Number(env.GAMERHOARD_PORT) || 5207}`).replace(/\/+$/, '');
  const url = new URL(base);
  const local = url.protocol === 'http:' && ['127.0.0.1', 'localhost', '[::1]'].includes(url.hostname);
  const waiting = new Set();                 // conversations with an open proposal: what they write never goes round the app
  const closed = () => Object.assign(new Error('GamerHoard está cerrado: ábrelo para dejar cambios propuestos. No se ha cambiado nada.'), { code: 'not_running' });

  /** Whether the app answers and works on this very library. */
  async function open() {
    if (!local) return false;
    try {
      const answer = await fetchImpl(base + '/api/health', { signal: AbortSignal.timeout(2000), redirect: 'error' });
      const health = await answer.json();
      return answer.ok && health.service === 'gamerhoard' && resolve(String(health.dataFile ?? '')) === resolve(libraryPath);
    } catch { return false; }
  }

  /** The app's answer, or undefined when the call has to be made here. */
  async function call(name, args, meta, { readOnly = false } = {}) {
    const headers = callerHeaders(meta), who = headers['X-Agent-Session'] ?? '', proposing = name.startsWith('proposal_');
    if (!await open()) {
      if (proposing || (waiting.has(who) && !readOnly)) throw closed();
      return undefined;
    }
    let token;
    try { token = readFileSync(join(dirname(libraryPath), 'mcp-token'), 'utf8').trim(); } catch { if (proposing) throw closed(); return undefined; }
    let answer;
    try {
      answer = await fetchImpl(base + '/api/agent/call', { method: 'POST', redirect: 'error', signal: AbortSignal.timeout(180_000),
        headers: { ...headers, 'Content-Type': 'application/json', Authorization: 'Bearer ' + token }, body: JSON.stringify({ name, arguments: args }) });
    } catch (error) {
      if (readOnly) return undefined;
      throw Object.assign(new Error('No ha llegado la respuesta. El cambio puede haberse hecho: míralo antes de repetirlo.'), { code: 'outcome_unknown', outcome_unknown: true, cause: error });
    }
    const body = await answer.json().catch(() => ({}));
    if (!answer.ok) throw Object.assign(new Error(body.error || `Error ${answer.status}`), Object.fromEntries(FORWARDED.filter((key) => body[key] !== undefined).map((key) => [key, body[key]])));
    if (name === 'proposal_open') waiting.add(who);
    if (name === 'proposal_ready') waiting.delete(who);
    return body;
  }
  return { call, open };
}

/** What an error says, for the agent that has to put it right. */
export const errorBody = (error) => {
  const extra = Object.fromEntries([...FORWARDED, 'outcome_unknown'].filter((key) => error[key] !== undefined && typeof error[key] !== 'function').map((key) => [key, error[key]]));
  return Object.keys(extra).length ? JSON.stringify({ error: error.message, ...extra }) : error.message;
};

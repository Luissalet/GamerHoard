#!/usr/bin/env node
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Library, DATA_PATH } from './library.mjs';
import { configure } from '../server/hoard-link.js';
import { createToolCaller, object, tools as libraryTools } from './tools.mjs';
import { createThroughApp, errorBody, proposalTools } from './through-app.mjs';

const db = new Library();
configure({ app: 'gamerhoard', dataDir: dirname(DATA_PATH) });
const S = { type: 'string' };
const tools = [...libraryTools, ...proposalTools()];
const app = createThroughApp({ libraryPath: DATA_PATH });
const reads = new Set(tools.filter((tool) => tool.annotations?.readOnlyHint).map((tool) => tool.name));
export const call = createToolCaller(db);

// Skills: procedures from the family's library copied beside the data (the hub keeps the copy). HOARD_SKILLS=0 turns them off.
let shelf = { shelfSkills: () => [], readSkill: () => { throw new Error('No hay skills.'); }, skillsInstructions: (dir, text) => text };
try { shelf = await import('../server/hoard-commons/express.js'); } catch { /* without the shared code there are none */ }
const SKILLS_DIR = process.env.HOARD_SKILLS === '0' ? '' : (process.env.GAMERHOARD_SKILLS_DIR
  || (process.env.GAMERHOARD_DATA_FILE ? join(dirname(process.env.GAMERHOARD_DATA_FILE), 'skills') : join(dirname(dirname(fileURLToPath(import.meta.url))), 'data', 'skills')));
const carried = SKILLS_DIR ? shelf.shelfSkills(SKILLS_DIR) : [];
if (carried.length) tools.push(
  { name: 'skills_list', description: 'The skills this app carries: procedures from the family skill library for the work done here. Read the one that fits with skill_read before starting.', inputSchema: object({}), annotations: { readOnlyHint: true } },
  { name: 'skill_read', description: 'One of this app\'s skills in full: the procedure to follow, its pitfalls and how to verify the result.', inputSchema: object({ slug: S, file: S }, ['slug']), annotations: { readOnlyHint: true } });
function skillCall(name, a) {
  if (!carried.length) return undefined;
  if (name === 'skills_list') return { skills: shelf.shelfSkills(SKILLS_DIR).map(({ slug, name: title, description, version, files }) => ({ slug, name: title ?? slug, description: description ?? '', version: version ?? '', files: files ?? [] })) };
  if (name === 'skill_read') return shelf.readSkill(SKILLS_DIR, a.slug, a.file);
  return undefined;
}


async function answer(name, args, meta) {
  const known = tools.some((tool) => tool.name === name);
  const given = known ? await app.call(name, args, meta, { readOnly: reads.has(name) }) : undefined;
  return given === undefined ? call(name, args) : given;
}
function send(message) { process.stdout.write(JSON.stringify(message) + '\n'); }
async function handle(request) {
  const { id, method, params = {} } = request;
  if (id === undefined) return;
  try {
    let result;
    if (method === 'initialize') result = { protocolVersion: params.protocolVersion || '2025-03-26', capabilities: { tools: { listChanged: false }, ...(carried.length ? { prompts: { listChanged: false } } : {}) }, serverInfo: { name: 'gamerhoard', version: '1.0.0' },
      ...(carried.length ? { instructions: shelf.skillsInstructions(SKILLS_DIR, '') } : {}) };
    else if (method === 'ping') result = {};
    else if (method === 'tools/list') result = { tools };
    else if (method === 'tools/call') {
      try { result = { content: [{ type: 'text', text: JSON.stringify(skillCall(params.name, params.arguments || {}) ?? await answer(params.name, params.arguments || {}, params._meta)) }] }; }
      catch (error) { result = { isError: true, content: [{ type: 'text', text: errorBody(error) }] }; }
    } else if (carried.length && method === 'prompts/list') result = { prompts: carried.map((s) => ({ name: `skill-${s.slug}`, description: String(s.description ?? '').slice(0, 300) })) };
    else if (carried.length && method === 'prompts/get') result = { messages: [{ role: 'user', content: { type: 'text', text: shelf.readSkill(SKILLS_DIR, params.name).text.replace(/^\uFEFF?---\r?\n[\s\S]*?\r?\n---\r?\n/, '') } }] };
    else { send({ jsonrpc: '2.0', id, error: { code: -32601, message: `Método desconocido: ${method}` } }); return; }
    send({ jsonrpc: '2.0', id, result });
  } catch (error) { send({ jsonrpc: '2.0', id, error: { code: -32603, message: error.message } }); }
}
let buffer = '';
let queue = Promise.resolve();
process.stdin.setEncoding('utf8');
process.stdin.on('data', chunk => {
  buffer += chunk;
  let pos;
  while ((pos = buffer.indexOf('\n')) >= 0) {
    const line = buffer.slice(0, pos).trim(); buffer = buffer.slice(pos + 1);
    if (line) { try { const request = JSON.parse(line); queue = queue.then(() => handle(request)); } catch (error) { send({ jsonrpc: '2.0', id: null, error: { code: -32700, message: error.message } }); } }
  }
});

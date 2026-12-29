/**
 * `lyra-live check-server <url>`: probes a `lyra-live/1` backend (docs/protocol.md) the way the
 * element would, without changing anything on it. `GET {url}/config` is validated against the
 * shipped JSON schemas and the header rules; an unknown route and a wrong method must answer the
 * protocol's error bodies; with `history: true` the read-only history list is checked. Only with
 * `--chat` does it send one short prompt and check the stream's events and ordering. Response
 * bodies and header values are never printed: details carry statuses, schema paths and codes only.
 */
import { randomBytes } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { PROTOCOL_SCHEMA_KINDS, protocolStreamErrors, validateProtocolValue } from '../dist/protocol.js';

const REQUEST_TIMEOUT_MS = 15_000;
const CHAT_TIMEOUT_MS = 120_000;
const MAX_JSON_BYTES = 1_048_576;
const MAX_LINE_BYTES = 524_288;
const MAX_STREAM_BYTES = 16_777_216;
const PROMPT = 'Reply with the single word "ok".';
const ERROR_CODE = /^[a-z][a-z0-9-]{0,47}$/u;
const EVENT_TYPES = new Set([
  'start', 'text', 'reasoning', 'status', 'tool', 'approval-request', 'approval-decision',
  'dashboard', 'dashboard-candidate', 'done', 'error',
]);

let schemaSet;
async function schemas() {
  schemaSet ??= new Map(await Promise.all(PROTOCOL_SCHEMA_KINDS.map(async kind => {
    const file = `${kind}.schema.json`;
    return [file, JSON.parse(await readFile(new URL(`../protocol/${file}`, import.meta.url), 'utf8'))];
  })));
  return schemaSet;
}

/** Server-supplied text (schema paths name its members) reaches a terminal: strip controls, cap length. */
const clean = text => String(text).replace(/[\u0000-\u001f\u007f-\u009f]/gu, '?').slice(0, 200).replace(/[\ud800-\udbff]$/u, '');
const summarize = issues => issues.slice(0, 3).map(clean).join('; ') + (issues.length > 3 ? ` (+${issues.length - 3} more)` : '');
const isObject = value => typeof value === 'object' && value !== null && !Array.isArray(value);

async function readBounded(response, max) {
  const chunks = [];
  let size = 0;
  for await (const chunk of response.body ?? []) {
    size += chunk.byteLength;
    if (size > max) return undefined;
    chunks.push(chunk);
  }
  return Buffer.concat(chunks).toString('utf8');
}

async function readJson(response) {
  try {
    const text = await readBounded(response, MAX_JSON_BYTES);
    return text === undefined ? { ok: false, issue: 'body over 1 MiB' } : { ok: true, value: JSON.parse(text) };
  } catch {
    return { ok: false, issue: 'body is not JSON' };
  }
}

function headerIssues(response, contentType) {
  const issues = [];
  if (!/(?:^|,)\s*no-store\s*(?:,|$)/iu.test(response.headers.get('cache-control') ?? '')) issues.push('cache-control is not no-store');
  if (!(response.headers.get('content-type') ?? '').toLowerCase().startsWith(contentType)) issues.push(`content-type is not ${contentType}`);
  return issues;
}

/** The protocol error body `{ error: code }` with the expected code. Codes are pattern-bound, so safe to print. */
async function errorBodyIssues(response, code, set) {
  const body = await readJson(response);
  if (!body.ok) return [body.issue];
  const issues = validateProtocolValue('error', body.value, set);
  if (!issues.length && body.value.error !== code) issues.push(`error is ${body.value.error}, expected ${code}`);
  return issues;
}

/**
 * Run the probes. Returns `{ ok, authRequired, url, checks }`; each check is `{ id, status: 'pass' |
 * 'fail' | 'skip' | 'auth', detail }`. `ok` is true when every check ran and none failed;
 * `authRequired` is true when the server answered 401/403 without credentials, so nothing beyond
 * `/config` could be checked: that is a missing `--header`, not a protocol failure.
 */
export async function checkServer({ url, chat = false, provider, model, headers = {}, fetch = globalThis.fetch }) {
  const set = await schemas();
  let end = url.length;
  while (end > 0 && url.charCodeAt(end - 1) === 47) end--;
  const base = url.slice(0, end);
  const checks = [];
  const add = (id, status, detail) => void checks.push({ id, status, detail: clean(detail) });
  const call = async (path, init = {}, timeout = REQUEST_TIMEOUT_MS) => {
    try {
      return await fetch(`${base}${path}`, { ...init, headers: { ...headers, ...init.headers }, redirect: 'manual', signal: AbortSignal.timeout(timeout) });
    } catch {
      return undefined;
    }
  };
  const authStatus = status => status === 401 || status === 403;

  const configResponse = await call('/config');
  let config;
  let anonymous = false;
  if (!configResponse) add('config-status', 'fail', 'unreachable: no HTTP response');
  else if (authStatus(configResponse.status)) {
    anonymous = true;
    add('config-status', 'auth', `auth required (HTTP ${configResponse.status}); pass --header to authenticate`);
  } else add('config-status', configResponse.status === 200 ? 'pass' : 'fail', `HTTP ${configResponse.status}`);
  if (configResponse) {
    const issues = headerIssues(configResponse, 'application/json');
    add('config-headers', issues.length ? 'fail' : 'pass', issues.length ? summarize(issues) : 'no-store, application/json');
  }
  if (configResponse?.status === 200) {
    const body = await readJson(configResponse);
    const issues = body.ok ? validateProtocolValue('config', body.value, set) : [body.issue];
    if (body.ok && isObject(body.value)) config = body.value;
    const providers = Array.isArray(config?.providers) ? config.providers.length : 0;
    add('config-schema', issues.length ? 'fail' : 'pass', issues.length ? summarize(issues)
      : `lyra-live/1, ${providers} provider${providers === 1 ? '' : 's'}, stateful: ${config.stateful}, dashboardValidation: ${config.dashboardValidation}`);
  } else add('config-schema', 'skip', 'no config to check');

  const unknown = await call('/__lyra-live-check/unknown-route');
  if (!unknown) add('unknown-route', 'fail', 'unreachable');
  else if (anonymous && authStatus(unknown.status)) add('unknown-route', 'skip', 'auth required');
  else {
    const issues = unknown.status === 404 ? [] : [`HTTP ${unknown.status}, expected 404`];
    issues.push(...headerIssues(unknown, 'application/json'), ...(unknown.status === 404 ? await errorBodyIssues(unknown, 'request', set) : []));
    add('unknown-route', issues.length ? 'fail' : 'pass', issues.length ? summarize(issues) : '404 {"error":"request"}');
  }

  const method = await call('/chat');
  if (!method) add('wrong-method', 'fail', 'unreachable');
  else if (anonymous && authStatus(method.status)) add('wrong-method', 'skip', 'auth required');
  else {
    const issues = method.status === 405 ? [] : [`GET /chat: HTTP ${method.status}, expected 405`];
    if (method.status === 405 && !/\bPOST\b/u.test(method.headers.get('allow') ?? '')) issues.push('allow header does not list POST');
    issues.push(...headerIssues(method, 'application/json'), ...(method.status === 405 ? await errorBodyIssues(method, 'request', set) : []));
    add('wrong-method', issues.length ? 'fail' : 'pass', issues.length ? summarize(issues) : '405 with allow: POST');
  }

  if (config?.history !== true) add('history', 'skip', '/config does not report history: true');
  else {
    const list = await call('/history?limit=1');
    const issues = !list ? ['unreachable'] : list.status !== 200 ? [`HTTP ${list.status}, expected 200`] : headerIssues(list, 'application/json');
    if (list?.status === 200) {
      const body = await readJson(list);
      if (!body.ok) issues.push(body.issue);
      else if (!Array.isArray(body.value)) issues.push('body is not an array');
      else body.value.forEach((item, i) => issues.push(...validateProtocolValue('history-summary', item, set).map(issue => `item ${i} ${issue}`)));
    }
    add('history', issues.length ? 'fail' : 'pass', issues.length ? summarize(issues) : 'GET /history?limit=1');
  }

  if (!chat) add('chat', 'skip', 'pass --chat to send one prompt');
  else if (!config) add('chat', 'skip', 'no config to pick a provider from');
  else if (Array.isArray(config.providers) && config.providers.length === 0) add('chat', 'skip', 'tools-only server: /config lists no provider');
  else await checkChat({ config, provider, model, call, add, set });
  const authRequired = checks.some(c => c.status === 'auth');
  return { ok: !authRequired && !checks.some(c => c.status === 'fail'), authRequired, url: base, checks };
}

async function checkChat({ config, provider, model, call, add, set }) {
  const providers = Array.isArray(config.providers) ? config.providers.filter(isObject) : [];
  const providerId = provider ?? config.defaultProvider ?? providers[0]?.id;
  const entry = providers.find(p => p.id === providerId);
  if (!entry) return add('chat', 'fail', `provider ${providerId ?? '(none)'} is not listed in /config`);
  const models = Array.isArray(entry.models) ? entry.models.filter(isObject) : [];
  const modelId = model ?? models[0]?.id;
  // A shortened list does not tell whether the server has another model; its answer does.
  if (!models.some(m => m.id === modelId) && !(model && entry.modelsTruncated === true)) return add('chat', 'fail', `model ${modelId ?? '(none)'} is not listed for ${providerId}`);
  const stateful = config.stateful === true;
  // A stateful server would answer 404 for an id it does not know, so it gets none and creates one.
  const conversationId = stateful ? undefined : `check-${randomBytes(8).toString('hex')}`;
  const body = { provider: providerId, model: modelId, prompt: PROMPT, ...(stateful ? {} : { history: [], conversationId }) };
  const response = await call('/chat', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }, CHAT_TIMEOUT_MS);
  const label = `${providerId} / ${modelId}`;
  if (!response) return add('chat', 'fail', `${label}: unreachable`);
  if (response.status !== 200) {
    const parsed = await readJson(response);
    const code = parsed.ok && isObject(parsed.value) && ERROR_CODE.test(parsed.value.error ?? '') ? ` {"error":"${parsed.value.error}"}` : '';
    return add('chat', 'fail', `${label}: ${response.status === 401 || response.status === 403 ? 'auth required, ' : ''}HTTP ${response.status}${code}`);
  }
  const issues = headerIssues(response, 'application/x-ndjson');
  if ((response.headers.get('x-accel-buffering') ?? '').toLowerCase() !== 'no') issues.push('x-accel-buffering is not no');
  add('chat', issues.length ? 'fail' : 'pass', issues.length ? `${label}: ${summarize(issues)}` : `${label}, HTTP 200`);

  const stream = await readStream(response);
  const events = [];
  const eventIssues = [];
  let unknownTypes = 0;
  stream.lines.forEach((line, i) => {
    let value;
    try {
      value = JSON.parse(line);
    } catch {
      value = undefined;
    }
    if (!isObject(value)) return void stream.malformed++;
    if (!EVENT_TYPES.has(value.type)) return void unknownTypes++;
    events.push(value);
    eventIssues.push(...validateProtocolValue('event', value, set, `#/$defs/${value.type}`).map(issue => `line ${i + 1} (${value.type}) ${issue}`));
  });
  if (stream.malformed) eventIssues.unshift(`${stream.malformed} malformed line${stream.malformed === 1 ? '' : 's'}`);
  if (stream.oversized) eventIssues.unshift(`${stream.oversized} line${stream.oversized === 1 ? '' : 's'} over 512 KiB`);
  if (stream.problem) eventIssues.unshift(stream.problem);
  const ignored = unknownTypes ? `, ${unknownTypes} of unknown type ignored` : '';
  add('chat-events', eventIssues.length ? 'fail' : 'pass', eventIssues.length ? summarize(eventIssues) : `${events.length} events${ignored}`);

  const order = protocolStreamErrors(events, config.dashboardValidation === 'client' ? 'client' : 'server');
  if (conversationId && events[0]?.type === 'start' && events[0].conversationId !== conversationId) order.push('start echoes the request conversationId');
  add('chat-ordering', order.length ? 'fail' : 'pass', order.length ? summarize(order) : 'start first, one terminal event last');

  const last = events.at(-1);
  if (last?.type === 'done') {
    const usage = isObject(last.usage) ? `, usage ${last.usage.input}/${last.usage.output}` : '';
    add('chat-outcome', 'pass', `done${usage}`);
  } else if (last?.type === 'error') add('chat-outcome', 'fail', `error event ${ERROR_CODE.test(last.code ?? '') ? last.code : '(invalid code)'}`);
  else add('chat-outcome', 'fail', 'the stream ended without done or error');
}

/** Split an NDJSON body into lines under the protocol's line and total bounds and the chat timeout. */
async function readStream(response) {
  const result = { lines: [], malformed: 0, oversized: 0, problem: '' };
  const decoder = new TextDecoder();
  let pending = '';
  let discarding = false;
  let total = 0;
  const take = raw => {
    const line = raw.endsWith('\r') ? raw.slice(0, -1) : raw;
    if (Buffer.byteLength(line) > MAX_LINE_BYTES) result.oversized++;
    else if (line.trim()) result.lines.push(line);
  };
  try {
    for await (const chunk of response.body ?? []) {
      total += chunk.byteLength;
      if (total > MAX_STREAM_BYTES) {
        result.problem = 'stream over 16 MiB';
        break;
      }
      const text = decoder.decode(chunk, { stream: true });
      let start = 0;
      for (;;) {
        const nl = text.indexOf('\n', start);
        if (nl === -1) {
          if (!discarding) {
            pending += text.slice(start);
            // Allow one extra byte for a trailing CR of a CRLF ending; take() checks the exact limit.
            if (Buffer.byteLength(pending) > MAX_LINE_BYTES + 1) {
              result.oversized++;
              pending = '';
              discarding = true;
            }
          }
          break;
        }
        if (discarding) {
          discarding = false;
        } else {
          take(pending + text.slice(start, nl));
          pending = '';
        }
        start = nl + 1;
      }
    }
    const tail = decoder.decode();
    if (!discarding) take(pending + tail);
  } catch {
    result.problem = 'the stream broke off or timed out';
  }
  return result;
}

/** The report as a fixed-width table followed by a one-line verdict. */
export function formatReport(report) {
  const width = Math.max(5, ...report.checks.map(c => c.id.length)) + 2;
  const rows = report.checks.map(c => `${c.id.padEnd(width)}${c.status.padEnd(8)}${c.detail}`);
  const count = status => report.checks.filter(c => c.status === status).length;
  return [
    `lyra-live check-server ${clean(report.url)}`,
    `${'check'.padEnd(width)}${'result'.padEnd(8)}detail`,
    ...rows,
    `${report.ok ? 'ok' : count('fail') ? 'failed' : 'needs credentials'}: ${count('pass')} passed, ${count('fail')} failed, ${count('skip')} skipped${report.authRequired ? '; pass --header to authenticate' : ''}`,
    '',
  ].join('\n');
}

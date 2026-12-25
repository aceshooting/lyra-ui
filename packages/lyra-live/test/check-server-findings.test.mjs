/** What `check-server` reports about servers that answer wrongly, from a fake server per case. */
import assert from 'node:assert/strict';
import test from 'node:test';
import { checkServer, formatReport } from '../bin/check-server.mjs';

const NO_STORE = { 'cache-control': 'no-store' };
const JSON_TYPE = { 'content-type': 'application/json', ...NO_STORE };
const NDJSON = { 'content-type': 'application/x-ndjson', 'x-accel-buffering': 'no', ...NO_STORE };
const json = (value, status = 200, headers = JSON_TYPE) => new Response(typeof value === 'string' ? value : JSON.stringify(value), { status, headers });
const bare = (status, body = null) => new Response(body, { status });
const config = (extra = {}) => ({
  protocol: 'lyra-live/1', stateful: false, dashboardValidation: 'server',
  providers: [{ id: 'p', label: 'P', models: [{ id: 'm', label: 'M' }], dataLeavesHost: true }], ...extra,
});
const DONE = { type: 'done', provider: 'p', model: 'm', usage: { input: 1, output: 1 }, usageSource: 'provider', stopReason: 'end', history: [] };
const lines = (...events) => events.map(event => `${typeof event === 'string' ? event : JSON.stringify(event)}\n`).join('');
const stream = (body, headers = NDJSON) => new Response(body, { headers });

/** Probe a server that is right except for `routes`; a route that throws is unreachable. */
async function probe(routes = {}, options = {}) {
  const sent = [];
  const answers = {
    config: () => json(config()), unknown: () => json({ error: 'request' }, 404), method: () => json({ error: 'request' }, 405, { ...JSON_TYPE, allow: 'POST' }),
    history: () => json([]), chat: body => stream(lines({ type: 'start', conversationId: body.conversationId ?? 'conversation-1' }, DONE)), ...routes,
  };
  const report = await checkServer({
    url: 'http://fake.test/api//', ...options,
    fetch: async (input, init) => {
      const { pathname } = new URL(input);
      if (pathname === '/api/config') return answers.config();
      if (pathname === '/api/history') return answers.history();
      if (pathname !== '/api/chat') return answers.unknown();
      if (init.method !== 'POST') return answers.method();
      sent.push(JSON.parse(init.body));
      return answers.chat(sent.at(-1));
    },
  });
  return { report, sent, check: Object.fromEntries(report.checks.map(({ id, status, detail }) => [id, `${status}: ${detail}`])) };
}
const down = () => { throw new TypeError('down'); };

test('a wrong answer on any route is named, whatever its shape', async () => {
  const cases = [
    ['config', () => bare(500), { 'config-status': 'fail: HTTP 500', 'config-headers': 'fail: cache-control is not no-store; content-type is not application/json', 'config-schema': 'skip: no config to check' }],
    ['config', () => json('{'), { 'config-schema': 'fail: body is not JSON' }],
    ['config', () => bare(200), { 'config-schema': 'fail: body is not JSON' }],
    ['config', () => json(`"${'x'.repeat(1_048_576)}"`), { 'config-schema': 'fail: body over 1 MiB' }],
    ['unknown', down, { 'unknown-route': 'fail: unreachable' }],
    ['unknown', () => json('no', 404), { 'unknown-route': 'fail: body is not JSON' }],
    ['unknown', () => json({ error: 'failed' }, 404), { 'unknown-route': 'fail: error is failed, expected request' }],
    ['method', down, { 'wrong-method': 'fail: unreachable' }],
    ['method', () => json({ error: 'request' }, 405), { 'wrong-method': 'fail: allow header does not list POST' }],
  ];
  for (const [route, answer, expected] of cases) {
    const { report, check } = await probe({ [route]: answer });
    assert.equal(report.ok, false);
    for (const [id, text] of Object.entries(expected)) assert.equal(check[id], text);
  }
  const { report, check } = await probe({ config: () => json({ a: 1, b: 2, c: 3, d: 4, 'e\u001b[31m': 5 }) });
  assert.match(check['config-schema'], /^fail: .*\(\+\d+ more\)$/u, 'a long list of findings is cut');
  assert.doesNotMatch(formatReport(report), /\u001b/u, 'no terminal control reaches the report');
  assert.match(formatReport(report), /^failed: \d+ passed, 1 failed/mu);
});

test('a server that wants credentials everywhere fails nothing', async () => {
  const refuse = () => json({ error: 'unauthorized' }, 401);
  const { report, check } = await probe({ config: refuse, unknown: refuse, method: refuse }, { chat: true });
  assert.deepEqual([report.ok, report.authRequired], [false, true]);
  assert.deepEqual([check['unknown-route'], check['wrong-method'], check['chat']], ['skip: auth required', 'skip: auth required', 'skip: no config to pick a provider from']);
});

test('the history list is checked when the server offers one', async () => {
  const cases = [
    [() => json([]), /^pass: GET/u], [down, /^fail: unreachable$/u], [() => json({ error: 'failed' }, 500), /^fail: HTTP 500, expected 200$/u],
    [() => json('['), /^fail: body is not JSON$/u], [() => json({}), /^fail: body is not an array$/u], [() => json([{ conversationId: 'conversation-1' }]), /^fail: item 0 /u],
  ];
  for (const [history, expected] of cases) assert.match((await probe({ config: () => json(config({ history: true })), history })).check['history'], expected);
});

test('--chat reports a provider or model the server does not list and sends nothing', async () => {
  const cases = [
    [config(), { provider: 'z' }, 'fail: provider z is not listed in /config'],
    [config({ providers: 'none' }), {}, 'fail: provider (none) is not listed in /config'],
    [config({ providers: [{ id: 'p', models: 'none' }] }), {}, 'fail: model (none) is not listed for p'],
  ];
  for (const [value, options, expected] of cases) {
    const { check, sent } = await probe({ config: () => json(value) }, { chat: true, ...options });
    assert.equal(check['chat'], expected);
    assert.equal(sent.length, 0);
  }
});

test('a stateful server gets no conversation id, a stateless one gets a new id and empty history', async () => {
  const stateful = await probe({ config: () => json(config({ stateful: true, dashboardValidation: 'client' })) }, { chat: true });
  assert.deepEqual(Object.keys(stateful.sent[0]).sort(), ['model', 'prompt', 'provider']);
  assert.equal(stateful.report.ok, true, JSON.stringify(stateful.check));
  const stateless = await probe({}, { chat: true });
  assert.match(stateless.sent[0].conversationId, /^check-[0-9a-f]{16}$/u);
  assert.deepEqual(stateless.sent[0].history, []);
  const other = await probe({ chat: () => stream(lines({ type: 'start', conversationId: 'conversation-9' }, DONE)) }, { chat: true });
  assert.match(other.check['chat-ordering'], /^fail: start echoes the request conversationId$/u);
});

test('a refused prompt names the status and only a well-formed error code', async () => {
  const cases = [
    [down, 'fail: p / m: unreachable'], [() => json({ error: 'rate-limited' }, 429), 'fail: p / m: HTTP 429 {"error":"rate-limited"}'],
    [() => json({ error: 'secret <detail>' }, 403), 'fail: p / m: auth required, HTTP 403'], [() => json({}, 401), 'fail: p / m: auth required, HTTP 401'], [() => json('[', 500), 'fail: p / m: HTTP 500'],
  ];
  for (const [chat, expected] of cases) assert.equal((await probe({ chat }, { chat: true })).check['chat'], expected);
});

test('the answer stream is checked line by line and as a whole', async () => {
  const start = body => ({ type: 'start', conversationId: body.conversationId });
  const long = 'x'.repeat(524_289);
  const broken = () => new ReadableStream({ pull(controller) { controller.error(new Error('cut')); } });
  const endless = () => new ReadableStream({ pull(controller) { controller.enqueue(new Uint8Array(1_048_576).fill(10)); } });
  const cases = [
    [body => stream(lines(start(body), DONE), { 'content-type': 'application/x-ndjson', ...NO_STORE }), { chat: /^fail: p \/ m: x-accel-buffering is not no$/u }],
    [body => stream(lines(start(body), { type: 'later' }, DONE)), { 'chat-events': /^pass: 2 events, 1 of unknown type ignored$/u }],
    [body => stream(lines(start(body), '{', '7', DONE)), { 'chat-events': /^fail: 2 malformed lines/u }],
    [body => stream(lines(start(body), long, long, DONE)), { 'chat-events': /^fail: 2 lines over 512 KiB/u }],
    [body => stream(lines(start(body), { type: 'error', code: 'failed' })), { 'chat-outcome': /^fail: error event failed$/u }],
    [body => stream(lines(start(body), { type: 'error', code: 'Not A Code' })), { 'chat-outcome': /^fail: error event \(invalid code\)$/u }],
    [body => stream(lines(start(body), { type: 'error' })), { 'chat-outcome': /^fail: error event \(invalid code\)$/u }],
    [body => stream(lines(start(body), { ...DONE, usage: undefined })), { 'chat-outcome': /^pass: done$/u }],
    [() => stream(null), { 'chat-events': /^pass: 0 events$/u, 'chat-outcome': /^fail: the stream ended without done or error$/u }],
    [() => stream(broken()), { 'chat-events': /^fail: the stream broke off or timed out$/u }],
    [() => stream(endless()), { 'chat-events': /^fail: stream over 16 MiB$/u }],
  ];
  for (const [chat, expected] of cases) {
    const { check } = await probe({ chat }, { chat: true });
    for (const [id, pattern] of Object.entries(expected)) assert.match(check[id], pattern);
  }
});

test('check-server validates approval-request and approval-decision events instead of ignoring them', async () => {
  const valid = await probe({
    chat: body => stream(lines(
      { type: 'start', conversationId: body.conversationId, turnId: 'turn-0001-fixture' },
      { type: 'tool', id: 'c1', name: 'wipe', state: 'running', input: {} },
      { type: 'approval-request', turnId: 'turn-0001-fixture', callId: 'c1', name: 'wipe', args: {} },
      { type: 'approval-decision', callId: 'c1', approved: true },
      { type: 'tool', id: 'c1', name: 'wipe', state: 'done' },
      DONE,
    )),
  }, { chat: true });
  assert.equal(valid.report.ok, true, JSON.stringify(valid.check));
  assert.match(valid.check['chat-events'], /^pass: 6 events$/u);
  assert.doesNotMatch(valid.check['chat-events'], /unknown type/u);

  const malformed = await probe({
    chat: body => stream(lines(
      { type: 'start', conversationId: body.conversationId, turnId: 'turn-0001-fixture' },
      { type: 'tool', id: 'c1', name: 'wipe', state: 'running', input: {} },
      { type: 'approval-request', turnId: 'turn-0001-fixture', callId: 'c1', name: 'wipe' },
      { type: 'approval-decision', callId: 'c1', approved: 'yes' },
      { type: 'tool', id: 'c1', name: 'wipe', state: 'done' },
      DONE,
    )),
  }, { chat: true });
  assert.equal(malformed.report.ok, false);
  assert.match(malformed.check['chat-events'], /^fail:.*approval-request/u);
  assert.match(malformed.check['chat-events'], /approval-decision/u);
});

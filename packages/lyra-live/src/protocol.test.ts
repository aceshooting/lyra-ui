import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { test } from 'node:test';
import { liveDashboardCatalog } from '@aceshooting/lyra-gen/catalog.js';
import { validateDashboardInput } from '@aceshooting/lyra-gen/dashboard-input.js';
import { validateView } from '@aceshooting/lyra-gen/runtime.js';
import { PROTOCOL_SCHEMA_KINDS, protocolSchemaErrors, protocolStreamErrors, validateProtocolValue, type ProtocolSchemaKind } from './protocol.js';
import { addUsage, type LiveErrorCode, type LiveUsage, type LiveWireEvent } from './types.js';

// The compiled test runs from .test-output/src; the protocol directory sits at the package root.
const protocolDir = new URL('../../protocol/', import.meta.url);
const fixturesDir = new URL('fixtures/', protocolDir);
const docText = readFileSync(new URL('../../docs/protocol.md', import.meta.url), 'utf8');

type Json = null | boolean | number | string | Json[] | { [k: string]: Json };
type Obj = Record<string, Json>;
const isObj = (value: unknown): value is Obj => typeof value === 'object' && value !== null && !Array.isArray(value);
const readJson = (url: URL): Json => JSON.parse(readFileSync(url, 'utf8')) as Json;
const obj = (value: Json | undefined, what: string): Obj => {
  assert.ok(isObj(value), `${what} is an object`);
  return value;
};
const str = (value: Json | undefined): string => (typeof value === 'string' ? value : '');

// ---- The shipped schemas, checked with the shared validator (src/protocol.ts). ----

const schemaFiles = readdirSync(protocolDir).filter(name => name.endsWith('.schema.json')).sort();
const schemas = new Map(schemaFiles.map(name => [name, obj(readJson(new URL(name, protocolDir)), name)]));
const kindOf = (file: string) => file.replace(/\.schema\.json$/u, '') as ProtocolSchemaKind;
const violations = (value: Json, file: string): string[] => validateProtocolValue(kindOf(file), value, schemas);
const assertValid = (value: Json, file: string, what: string) => assert.deepEqual(violations(value, file), [], `${what} matches ${file}`);

// ---- Fixtures ----

interface Step { id: string; request: Obj; response: Obj; afterEvent?: Obj; anonymous?: boolean; bodyViolatesSchema?: boolean }
interface Fixture { name: string; description: string; server: Obj; model: Json[][]; volatile: string[]; steps: Step[]; same?: string[][] }
const fixtureNames = readdirSync(fixturesDir).filter(name => name.endsWith('.json')).sort();
const fixtures: Fixture[] = fixtureNames.map(name => ({ name, ...(readJson(new URL(name, fixturesDir)) as unknown as Omit<Fixture, 'name'>) }));
const readEvents = (file: string): Obj[] => readFileSync(new URL(file, fixturesDir), 'utf8').split('\n').filter(line => line.trim())
  .map((line, i) => obj(JSON.parse(line) as Json, `${file} line ${i + 1}`));
const streams = (f: Fixture): Map<string, Obj[]> => new Map(f.steps.filter(s => typeof s.response['events'] === 'string').map(s => [s.id, readEvents(str(s.response['events']))]));

/** Replace `{{step.eventType.field}}` with the value from that step's expected stream. */
function resolvePlaceholders(value: Json, events: Map<string, Obj[]>): Json {
  if (typeof value === 'string') {
    const match = /^\{\{([^.]+)\.([^.]+)\.([^.]+)\}\}$/u.exec(value);
    if (!match) return value;
    const [, step = '', type, field = ''] = match;
    const event = events.get(step)?.find(e => e['type'] === type);
    assert.ok(event && field in event, `placeholder ${value} resolves`);
    return event[field] ?? null;
  }
  if (Array.isArray(value)) return value.map(item => resolvePlaceholders(item, events));
  if (isObj(value)) return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, resolvePlaceholders(v, events)]));
  return value;
}

/** The request body as sent: placeholders resolved and any `generate` directive applied. */
function requestBody(step: Step, events: Map<string, Obj[]>): Json | undefined {
  if (!('body' in step.request)) return undefined;
  const body = resolvePlaceholders(structuredClone(step.request['body'] ?? null), events);
  const generate = step.request['generate'];
  if (isObj(generate) && isObj(body)) {
    const key = str(generate['pointer']).slice(1);
    const repeat = generate['repeat'] ?? null;
    const count = Number(generate['count']);
    body[key] = typeof repeat === 'string' ? repeat.repeat(count) : Array.from({ length: count }, () => structuredClone(repeat));
  }
  return body;
}

const routePath = (step: Step) => str(step.request['path']).split('?')[0] ?? '';
function requestSchema(step: Step): string | undefined {
  if (step.request['method'] !== 'POST') return undefined;
  return ({ '/chat': 'chat-request.schema.json', '/tools': 'tool-request.schema.json', '/dashboard-result': 'dashboard-result.schema.json', '/approval-decision': 'approval-decision.schema.json', '/history': 'history-record.schema.json' } as Record<string, string>)[routePath(step)];
}

function checkResponseBody(step: Step, what: string): void {
  const { status, body } = step.response;
  const path = routePath(step);
  if (typeof status === 'number' && status >= 400) return assertValid(body ?? null, 'error.schema.json', what);
  if (status === 204) return assert.equal('body' in step.response, false, `${what}: 204 has no body`);
  if ('events' in step.response) return;
  if (path === '/config') return assertValid(body ?? null, 'config.schema.json', what);
  if (path === '/tools') return assertValid(body ?? null, 'tool-response.schema.json', what);
  const itemSchema = path === '/history' ? 'history-summary.schema.json' : path.startsWith('/history/') ? 'history-record.schema.json' : undefined;
  assert.ok(itemSchema && Array.isArray(body), `${what}: a known 200 body`);
  body.forEach((item, i) => assertValid(item, itemSchema, `${what} item ${i}`));
}

const orderingErrors = protocolStreamErrors;
const validationOf = (f: Fixture) => (f.server['dashboardValidation'] === 'client' ? 'client' : 'server');

test('every schema uses only the supported keyword subset and every $ref resolves', () => {
  assert.deepEqual(schemaFiles, [
    'approval-decision.schema.json', 'chat-request.schema.json', 'common.schema.json', 'config.schema.json', 'dashboard-result.schema.json', 'error.schema.json',
    'event.schema.json', 'history-record.schema.json', 'history-summary.schema.json', 'tool-request.schema.json', 'tool-response.schema.json',
  ]);
  assert.deepEqual(schemaFiles, PROTOCOL_SCHEMA_KINDS.map(kind => `${kind}.schema.json`), 'PROTOCOL_SCHEMA_KINDS lists every shipped schema');
  assert.deepEqual(protocolSchemaErrors(schemas), []);
});

test('the approval-decision schema takes exactly what the route takes', () => {
  const body = { turnId: 'turn-0001-fixture', callId: 'call-1', approved: false };
  assert.deepEqual(violations(body, 'approval-decision.schema.json'), []);
  for (const wrong of [{ turnId: 'short' }, { callId: '' }, { callId: 'x'.repeat(201) }, { approved: 'yes' }, { approved: undefined }, { args: {} }]) {
    assert.notDeepEqual(violations(JSON.parse(JSON.stringify({ ...body, ...wrong })), 'approval-decision.schema.json'), [], JSON.stringify(wrong));
  }
});

test('the event schema covers exactly the LiveWireEvent types', () => {
  const types: Record<LiveWireEvent['type'], true> = {
    start: true, text: true, reasoning: true, status: true, tool: true, 'approval-request': true, 'approval-decision': true,
    dashboard: true, 'dashboard-candidate': true, done: true, error: true,
  };
  const defs = obj(obj(schemas.get('event.schema.json'), 'event schema')['$defs'], '$defs');
  assert.deepEqual(Object.keys(defs).sort(), Object.keys(types).sort());
  for (const type of Object.keys(types)) assert.match(docText, new RegExp(`^### \`${type}\``, 'mu'), `docs/protocol.md documents ${type}`);
});

test('docs/protocol.md lists every error code with its HTTP status', () => {
  const codes: Record<LiveErrorCode, true> = {
    aborted: true, 'provider-auth': true, 'provider-rate-limit': true, 'provider-rejected': true, 'provider-unavailable': true,
    'provider-stream': true, 'too-many-rounds': true, 'too-long': true, 'context-full': true, refusal: true, 'tool-failed': true,
    unauthorized: true, forbidden: true, 'rate-limited': true, request: true, 'too-large': true, timeout: true, network: true,
    'conversation-full': true, 'search-limit': true, 'token-limit': true, failed: true, 'context-too-large': true, conflict: true,
  };
  for (const code of Object.keys(codes)) {
    assert.deepEqual(violations({ error: code }, 'error.schema.json'), [], `${code} fits the error body`);
    assert.match(docText, new RegExp(`^\\| \`${code}\` \\|`, 'mu'), `docs/protocol.md has a row for ${code}`);
  }
  for (const f of fixtures) {
    for (const step of f.steps) {
      const body = step.response['body'];
      if (isObj(body) && 'error' in body) assert.ok(str(body['error']) in codes, `${f.name} ${step.id} uses a standard code`);
    }
    for (const events of streams(f).values()) for (const e of events) if (e['type'] === 'error') assert.ok(str(e['code']) in codes, `${f.name} uses a standard code`);
  }
});

test('the ordering checker rejects broken streams', () => {
  const start = { type: 'start', conversationId: 'conv-0001-fixture', turnId: 'turn-0001-fixture' };
  const done = { type: 'done' };
  const running = { type: 'tool', id: 'c1', name: 'render_dashboard', state: 'running' };
  const candidate = { type: 'dashboard-candidate', turnId: 'turn-0001-fixture', callId: 'c1' };
  assert.equal(orderingErrors([start, { type: 'text', text: 'a' }, done], 'server').length, 0);
  assert.ok(orderingErrors([{ type: 'text', text: 'a' }, done], 'server').length > 0, 'missing start');
  assert.ok(orderingErrors([start, done, { type: 'error', code: 'failed' }], 'server').length > 0, 'two terminals');
  assert.ok(orderingErrors([start, done, { type: 'text', text: 'a' }], 'server').length > 0, 'event after done');
  assert.ok(orderingErrors([start, { ...running, state: 'done' }, done], 'server').length > 0, 'done without running');
  assert.ok(orderingErrors([start, running, done], 'server').length > 0, 'tool still running at done');
  assert.ok(orderingErrors([start, running, candidate, { ...running, state: 'done' }, done], 'server').length > 0, 'candidate under server validation');
  assert.ok(orderingErrors([start, running, { ...candidate, turnId: 'turn-9999-fixture' }, { ...running, state: 'done' }, done], 'client').length > 0, 'foreign turnId');
  assert.equal(orderingErrors([start, running, candidate, { ...running, state: 'done' }, done], 'client').length, 0);
});

for (const f of fixtures) {
  test(`fixture ${f.name}: requests, responses and events match the schemas and ordering rules`, () => {
    assert.ok(f.description.length > 20, 'described');
    assert.ok(Array.isArray(f.steps) && f.steps.length > 0, 'has steps');
    const events = streams(f);
    for (const step of f.steps) {
      const what = `${f.name} ${step.id}`;
      assert.match(str(step.request['method']), /^(GET|POST|DELETE)$/u, `${what} method`);
      assert.match(str(step.request['path']), /^\//u, `${what} path`);
      const body = requestBody(step, events);
      const schema = requestSchema(step);
      if (body !== undefined && schema) {
        const errors = violations(body, schema);
        if (step.bodyViolatesSchema) assert.ok(errors.length > 0, `${what} body really violates ${schema}`);
        else assert.deepEqual(errors, [], `${what} body matches ${schema}`);
      }
      const headers = obj(step.response['headers'] ?? {}, `${what} headers`);
      if (step.response['status'] !== 204) assert.equal(headers['cache-control'], 'no-store', `${what} is no-store`);
      checkResponseBody(step, what);
      const stream = events.get(step.id);
      if (!stream) continue;
      assert.equal(headers['content-type'], 'application/x-ndjson', `${what} content type`);
      assert.equal(headers['x-accel-buffering'], 'no', `${what} unbuffered`);
      stream.forEach((e, i) => assert.deepEqual(violations(e, 'event.schema.json'), [], `${what} event ${i} (${str(e['type'])})`));
      assert.deepEqual(orderingErrors(stream, validationOf(f)), [], `${what} ordering`);
      if (isObj(body) && typeof body['conversationId'] === 'string') assert.equal(stream[0]?.['conversationId'], body['conversationId'], `${what} start echoes conversationId`);
    }
    for (const entry of f.volatile) assert.match(entry, /^[a-z-]+\.[A-Za-z]+$/u, `${f.name} volatile ${entry}`);
    for (const [a = '', b = ''] of f.same ?? []) {
      const pick = (ref: string) => resolvePlaceholders(`{{${ref}}}`, events);
      assert.equal(pick(a), pick(b), `${f.name}: ${a} equals ${b}`);
    }
  });

  test(`fixture ${f.name}: streams are consistent with the scripted model and the server mode`, () => {
    const events = streams(f);
    const rounds = f.model.map(round => round.map(e => obj(e, 'model event')));
    const modelText = rounds.flat().filter(e => e['type'] === 'text-delta').map(e => str(e['text'])).join('');
    for (const step of f.steps) {
      const stream = events.get(step.id);
      if (!stream) continue;
      const body = obj(requestBody(step, events) ?? null, `${f.name} ${step.id} body`);
      const done = stream.find(e => e['type'] === 'done');
      if (f.server['stateful'] === true) {
        assert.equal('history' in body, false, 'stateful requests carry no history');
        if (done) assert.deepEqual(done['history'], [], 'stateful done carries an empty history');
        assert.ok(stream[0]?.['turnId'], 'stateful start carries a turnId');
        continue;
      }
      assert.ok(Array.isArray(body['history']), 'stateless requests carry history');
      if (validationOf(f) === 'client') assert.ok(stream[0]?.['turnId'], 'client validation needs a turnId');
      const text = stream.filter(e => e['type'] === 'text').map(e => str(e['text'])).join('');
      assert.ok(modelText.startsWith(text), 'text events replay the model text');
      if (!done) continue;
      assert.equal(text, modelText, 'a finished turn streams all model text');
      const usage = rounds.flat().filter(e => e['type'] === 'usage')
        .reduce<LiveUsage>((sum, e) => addUsage(sum, obj(e['usage'], 'usage') as unknown as Partial<LiveUsage>), { input: 0, output: 0 });
      assert.deepEqual(done['usage'], usage, 'done usage sums the rounds');
      const history = done['history'];
      assert.ok(Array.isArray(history), 'history');
      const prior = body['history'] as Json[];
      assert.deepEqual(history.slice(0, prior.length), prior, 'done history starts with the request history');
      const user = obj(history[prior.length], 'new user message');
      assert.equal(user['role'], 'user');
      assert.deepEqual((user['parts'] as Json[])[0], { type: 'text', text: body['prompt'] ?? '' }, 'the prompt opens the new user message');
    }
  });
}

test('server-validated dashboards match lyra-gen output for the same board', () => {
  const f = fixtures.find(x => x.name === 'server-dashboard.json');
  assert.ok(f, 'fixture present');
  const stream = streams(f).get('chat') ?? [];
  const running = stream.find(e => e['type'] === 'tool' && e['state'] === 'running');
  const dashboard = stream.find(e => e['type'] === 'dashboard');
  assert.ok(running && dashboard, 'tool and dashboard events');
  const view = obj(dashboard['view'], 'view');
  const result = validateDashboardInput(liveDashboardCatalog, running['input'], { surfaceId: str(f.server['surfaceId']), revision: Number(view['revision']) });
  assert.equal(result.ok, true, 'the fixture board validates');
  if (!result.ok) return;
  assert.equal(result.isolated.length, 0, 'nothing isolated');
  assert.deepEqual(view['catalog'], { id: liveDashboardCatalog.id, version: liveDashboardCatalog.version });
  assert.deepEqual(JSON.parse(JSON.stringify(result.view)), view, 'the dashboard view is what lyra-gen produced');
  assert.equal(validateView(view, liveDashboardCatalog).ok, true);
  assert.equal(dashboard['title'], result.title);
});

test('client verdicts follow lyra-gen validation and answer the candidate they name', () => {
  for (const f of fixtures.filter(x => validationOf(x) === 'client' && x.server['stateful'] !== true)) {
    const events = streams(f);
    for (const step of f.steps.filter(s => routePath(s) === '/dashboard-result')) {
      const what = `${f.name} ${step.id}`;
      const verdict = obj(requestBody(step, events) ?? null, what);
      const after = obj(step.afterEvent ?? null, `${what} afterEvent`);
      const stream = events.get(str(after['step'])) ?? [];
      const index = Number(after['index']);
      assert.ok(index >= 0 && index < stream.length, `${what} afterEvent is inside the stream`);
      const candidate = stream.slice(0, index + 1).find(e => e['type'] === 'dashboard-candidate' && e['callId'] === verdict['callId']);
      assert.ok(candidate, `${what} answers a streamed candidate`);
      assert.equal(verdict['turnId'], candidate['turnId'], `${what} turnId`);
      const result = validateDashboardInput(liveDashboardCatalog, { title: candidate['title'], board: candidate['board'] }, { surfaceId: 'live', revision: Number(candidate['revision']) });
      const accepted = result.ok && result.isolated.length === 0 && !result.warnings.some(w => w.blocking);
      if (step.response['status'] !== 204) continue;
      assert.equal(verdict['ok'], accepted, `${what} verdict matches lyra-gen`);
      if (accepted) {
        assert.equal(validateView(verdict['view'], liveDashboardCatalog).ok, true, `${what} view validates`);
        assert.equal(obj(verdict['view'], 'view')['revision'], candidate['revision'], `${what} view carries the candidate revision`);
      } else assert.ok(verdict['repairMessage'] || verdict['isolated'] || verdict['warnings'], `${what} says why`);
      const ending = stream.findIndex((e, i) => i > index && e['type'] === 'tool' && e['id'] === verdict['callId']);
      assert.ok(ending > index, `${what} arrives before the call's tool result`);
      assert.equal(stream[ending]?.['state'], accepted ? 'done' : 'error', `${what} decides the tool state`);
    }
  }
});

test('no fixture response carries a credential', () => {
  for (const f of fixtures) {
    const auth = obj(f.server['auth'] ?? null, `${f.name} auth`);
    for (const step of f.steps) {
      const response = JSON.stringify(step.response) + (typeof step.response['events'] === 'string' ? readFileSync(new URL(str(step.response['events']), fixturesDir), 'utf8') : '');
      assert.equal(response.includes(str(auth['value'])), false, `${f.name} ${step.id} never echoes the session`);
      assert.equal(/apiKey|sk-fixture/u.test(response), false, `${f.name} ${step.id} never echoes a key`);
    }
  }
});

test('the shared validator reports violations with their paths and never throws on a broken schema set', () => {
  assert.deepEqual(validateProtocolValue('event', { type: 'start', conversationId: 'short' }, schemas), ['/: oneOf (0 branches match)']);
  assert.deepEqual(validateProtocolValue('event', { type: 'text', text: '' }, schemas, '#/$defs/text'), ['/text: minLength']);
  assert.deepEqual(validateProtocolValue('error', { error: 'request', message: 'x' }, schemas), ['/: additionalProperties message']);
  assert.deepEqual(validateProtocolValue('config', {}, new Map()), ['/: schema config.schema.json is missing']);
  const broken = new Map<string, unknown>([['error.schema.json', { $ref: 'common.schema.json#/$defs/nothing', format: 'email' }]]);
  assert.deepEqual(validateProtocolValue('error', { error: 'request' }, broken), ['/: $ref common.schema.json#/$defs/nothing']);
  assert.deepEqual(protocolSchemaErrors(broken), [
    'error.schema.json: unresolved $ref common.schema.json#/$defs/nothing',
    'error.schema.json: unsupported keyword format',
  ]);
});

test('validateProtocolValue guards Object.prototype keys in additionalProperties, required and $ref pointers', () => {
  const withProto = JSON.parse('{"error":"request","__proto__":{"evil":1}}') as unknown;
  assert.deepEqual(validateProtocolValue('error', withProto, schemas), ['/: additionalProperties __proto__']);
  const eventWithProto = JSON.parse('{"type":"text","text":"hi","__proto__":{"x":1}}') as unknown;
  assert.deepEqual(validateProtocolValue('event', eventWithProto, schemas, '#/$defs/text'), ['/: additionalProperties __proto__']);
  const requireToString = new Map<string, unknown>([['error.schema.json', { type: 'object', required: ['toString'] }]]);
  assert.deepEqual(validateProtocolValue('error', {}, requireToString), ['/: required toString']);
  assert.deepEqual(validateProtocolValue('error', { error: 'request' }, schemas, '#/__proto__'), ['/: schema error.schema.json#/__proto__ is missing']);
});

test('the validator reports each keyword it implements, in any schema a server ships', () => {
  const errorsOf = (schema: unknown, value: unknown) => validateProtocolValue('error', value, new Map([['error.schema.json', schema]]));
  const deep = { $ref: '#' };
  const cases: [unknown, unknown, string[]][] = [
    [{ type: 'null' }, null, []], [{ type: 'null' }, 0, ['/: type null']], [{ type: 'date' }, 0, ['/: type date']],
    [{ enum: ['a'] }, 'b', ['/: enum']], [{ oneOf: [true] }, 'b', []],
    [{ minimum: 1, maximum: 2 }, 0, ['/: minimum']], [{ minimum: 1, maximum: 2 }, 3, ['/: maximum']],
    [{ minItems: 1 }, [], ['/: minItems']], [{ maxItems: 0 }, [1], ['/: maxItems']],
    [{ maxProperties: 1 }, { a: 1, b: 2 }, ['/: maxProperties']],
    [{ additionalProperties: { type: 'string' } }, { a: 1 }, ['/a: type string']],
    [deep, 1, ['/: depth']],
  ];
  for (const [schema, value, errors] of cases) assert.deepEqual(errorsOf(schema, value), errors, JSON.stringify(schema));
});

test('the ordering checker names repeated starts, repeated runs and events outside their tool or mode', () => {
  const start = { type: 'start', turnId: 't' };
  const tool = { type: 'tool', id: 'a', name: 'n', state: 'running' };
  const end = [{ ...tool, state: 'done' }, { type: 'done' }];
  assert.deepEqual(protocolStreamErrors(['x'], 'server'), ['the first event is start', 'exactly one terminal done or error, last']);
  assert.deepEqual(protocolStreamErrors([start, start, tool, tool, ...end], 'server'), ['start appears once', 'tool a runs once']);
  assert.deepEqual(protocolStreamErrors([start, { type: 'status', tool: 'n' }, { type: 'dashboard' }, { type: 'dashboard-candidate', turnId: 't', callId: 'a' }, { type: 'done' }], 'client'), [
    'status names a running tool', 'dashboard only under server validation', 'dashboard-candidate names a running tool call',
  ]);
});

test('a dashboard outside every tool call breaks the order', () => {
  const [start, running, status, dashboard, ...rest] = streams(fixtures.find(f => f.name === 'server-dashboard.json')!).get('chat')!;
  assert.equal(dashboard!['type'], 'dashboard');
  assert.deepEqual(protocolStreamErrors([start, running, status, dashboard, ...rest], 'server'), []);
  assert.deepEqual(protocolStreamErrors([start, dashboard, running, status, ...rest], 'server'), ['dashboard comes while a tool call runs']);
  const [closed, ...after] = rest;
  assert.deepEqual(protocolStreamErrors([start, running, status, closed, dashboard, ...after], 'server'), ['dashboard comes while a tool call runs']);
});

test('the ordering checker validates approval-request and approval-decision sequencing', () => {
  const start = { type: 'start', conversationId: 'conv-0001-fixture', turnId: 'turn-0001-fixture' };
  const run = { type: 'tool', id: 'c1', name: 'wipe', state: 'running' };
  const ask = { type: 'approval-request', turnId: 'turn-0001-fixture', callId: 'c1', name: 'wipe', args: {} };
  const ok = { type: 'approval-decision', callId: 'c1', approved: true };
  const deny = { type: 'approval-decision', callId: 'c1', approved: false };
  const done = { type: 'done' };

  // Valid flows: approved, denied, and aborted before decision.
  assert.deepEqual(protocolStreamErrors([start, run, ask, ok, { ...run, state: 'done' }, done], 'server'), []);
  assert.deepEqual(protocolStreamErrors([start, run, ask, deny, { ...run, state: 'error' }, done], 'server'), []);
  assert.deepEqual(protocolStreamErrors([start, run, ask, { ...run, state: 'error' }, { type: 'error', code: 'aborted' }], 'server'), []);

  assert.deepEqual(protocolStreamErrors([start, run, ask, ok, { ...run, state: 'error' }, done], 'server'), [], 'an approved tool may fail');

  // Broken approval ordering is caught.
  assert.deepEqual(protocolStreamErrors([start, run, ask, deny, { ...run, state: 'done' }, done], 'server'), ['tool c1 ends with an error after a denial']);
  assert.ok(protocolStreamErrors([start, ask, done], 'server').includes('approval-request names a running tool call'));
  assert.ok(protocolStreamErrors([start, run, { ...ask, name: 'other' }, ok, { ...run, state: 'done' }, done], 'server').includes('approval-request names a running tool call'));
  assert.ok(protocolStreamErrors([start, run, { ...ask, turnId: 'turn-9999-fixture' }, ok, { ...run, state: 'done' }, done], 'server').includes('approval-request turnId is the start turnId'));
  assert.ok(protocolStreamErrors([start, run, ask, ask, ok, { ...run, state: 'done' }, done], 'server').includes('approval-request c1 appears once'));
  assert.ok(protocolStreamErrors([start, run, ok, { ...run, state: 'done' }, done], 'server').includes('approval-decision answers a pending approval-request'));
  assert.ok(protocolStreamErrors([start, run, ask, ok, ok, { ...run, state: 'done' }, done], 'server').includes('approval-decision answers a pending approval-request'));
  assert.ok(protocolStreamErrors([start, run, ask, { ...run, state: 'done' }, done], 'server').includes('tool c1 finishes after its approval-decision'));
  assert.ok(protocolStreamErrors([start, run, ask, { ...run, state: 'error' }, done], 'server').includes('done leaves no approval pending'));
});

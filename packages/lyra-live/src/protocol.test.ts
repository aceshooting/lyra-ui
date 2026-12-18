import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { test } from 'node:test';
import { liveDashboardCatalog } from '@aceshooting/lyra-gen/catalog.js';
import { validateDashboardInput } from '@aceshooting/lyra-gen/dashboard-input.js';
import { validateView } from '@aceshooting/lyra-gen/runtime.js';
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

// ---- A validator for exactly the JSON Schema 2020-12 keywords the protocol schemas use. ----

const ANNOTATIONS = new Set(['$schema', 'title', 'description', '$defs']);
const ASSERTIONS = new Set([
  '$ref', 'type', 'properties', 'required', 'additionalProperties', 'items', 'enum', 'const', 'oneOf',
  'minimum', 'maximum', 'minLength', 'maxLength', 'minItems', 'maxItems', 'maxProperties', 'pattern',
]);
const schemaFiles = readdirSync(protocolDir).filter(name => name.endsWith('.schema.json')).sort();
const schemas = new Map(schemaFiles.map(name => [name, obj(readJson(new URL(name, protocolDir)), name)]));

function resolveRef(ref: string, file: string): { schema: Obj; file: string } {
  const [target = '', pointer = ''] = ref.split('#');
  const nextFile = target || file;
  let node: Json | undefined = schemas.get(nextFile);
  assert.ok(node !== undefined, `$ref ${ref} names a shipped schema file`);
  for (const segment of pointer.split('/').filter(Boolean)) node = isObj(node) ? node[segment] : undefined;
  return { schema: obj(node, `$ref ${ref} from ${file}`), file: nextFile };
}

function typeMatches(value: Json, type: string): boolean {
  switch (type) {
    case 'object': return isObj(value);
    case 'array': return Array.isArray(value);
    case 'string': return typeof value === 'string';
    case 'boolean': return typeof value === 'boolean';
    case 'null': return value === null;
    case 'number': return typeof value === 'number' && Number.isFinite(value);
    case 'integer': return Number.isInteger(value);
    default: throw new Error(`unsupported type ${type}`);
  }
}

/** Collect every violation of `value` against `schema` (declared in `file`) as `path: keyword`. */
function check(value: Json, schema: Obj, file: string, path: string, errors: string[]): void {
  const fail = (keyword: string) => void errors.push(`${path || '/'}: ${keyword}`);
  if (typeof schema['$ref'] === 'string') {
    const next = resolveRef(schema['$ref'], file);
    check(value, next.schema, next.file, path, errors);
  }
  if (typeof schema['type'] === 'string' && !typeMatches(value, schema['type'])) return fail(`type ${schema['type']}`);
  if ('const' in schema && JSON.stringify(schema['const']) !== JSON.stringify(value)) fail('const');
  if (Array.isArray(schema['enum']) && !schema['enum'].some(item => JSON.stringify(item) === JSON.stringify(value))) fail('enum');
  if (Array.isArray(schema['oneOf'])) {
    const passing = schema['oneOf'].filter(branch => {
      const branchErrors: string[] = [];
      check(value, obj(branch, 'oneOf branch'), file, path, branchErrors);
      return branchErrors.length === 0;
    }).length;
    if (passing !== 1) fail(`oneOf (${passing} branches match)`);
  }
  if (typeof value === 'number') {
    if (typeof schema['minimum'] === 'number' && value < schema['minimum']) fail('minimum');
    if (typeof schema['maximum'] === 'number' && value > schema['maximum']) fail('maximum');
  }
  if (typeof value === 'string') {
    const length = [...value].length;
    if (typeof schema['minLength'] === 'number' && length < schema['minLength']) fail('minLength');
    if (typeof schema['maxLength'] === 'number' && length > schema['maxLength']) fail('maxLength');
    if (typeof schema['pattern'] === 'string' && !new RegExp(schema['pattern'], 'u').test(value)) fail('pattern');
  }
  if (Array.isArray(value)) {
    if (typeof schema['minItems'] === 'number' && value.length < schema['minItems']) fail('minItems');
    if (typeof schema['maxItems'] === 'number' && value.length > schema['maxItems']) fail('maxItems');
    if (isObj(schema['items'])) value.forEach((item, i) => check(item, obj(schema['items'], 'items'), file, `${path}/${i}`, errors));
  }
  if (isObj(value)) {
    const properties = isObj(schema['properties']) ? schema['properties'] : {};
    if (Array.isArray(schema['required'])) for (const key of schema['required']) if (!(str(key) in value)) fail(`required ${str(key)}`);
    if (typeof schema['maxProperties'] === 'number' && Object.keys(value).length > schema['maxProperties']) fail('maxProperties');
    for (const [key, item] of Object.entries(value)) {
      const own = properties[key];
      if (isObj(own)) check(item, own, file, `${path}/${key}`, errors);
      else if (schema['additionalProperties'] === false) fail(`additionalProperties ${key}`);
      else if (isObj(schema['additionalProperties'])) check(item, schema['additionalProperties'], file, `${path}/${key}`, errors);
    }
  }
}

function violations(value: Json, file: string, pointer = ''): string[] {
  const errors: string[] = [];
  check(value, pointer ? resolveRef(`${file}#${pointer}`, file).schema : obj(schemas.get(file), file), file, '', errors);
  return errors;
}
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
  return ({ '/chat': 'chat-request.schema.json', '/tools': 'tool-request.schema.json', '/dashboard-result': 'dashboard-result.schema.json', '/history': 'history-record.schema.json' } as Record<string, string>)[routePath(step)];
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

// ---- Ordering rules (docs/protocol.md, "Event ordering") ----

function orderingErrors(events: Obj[], validation: 'server' | 'client'): string[] {
  const errors: string[] = [];
  const start = events[0];
  if (start?.['type'] !== 'start') errors.push('the first event is start');
  if (events.slice(1).some(e => e['type'] === 'start')) errors.push('start appears once');
  const terminals = events.filter(e => e['type'] === 'done' || e['type'] === 'error').length;
  const last = events.at(-1)?.['type'];
  if (terminals !== 1 || (last !== 'done' && last !== 'error')) errors.push('exactly one terminal done or error, last');
  const tools = new Map<string, { name: Json | undefined; state: string }>();
  for (const event of events) {
    const id = str(event['id']);
    if (event['type'] === 'tool') {
      const seen = tools.get(id);
      if (event['state'] === 'running') {
        if (seen) errors.push(`tool ${id} runs once`);
        tools.set(id, { name: event['name'], state: 'running' });
      } else if (seen?.state !== 'running' || seen.name !== event['name']) errors.push(`tool ${id} ends after its running event`);
      else seen.state = str(event['state']);
    }
    if (event['type'] === 'status' && ![...tools.values()].some(t => t.state === 'running' && t.name === event['tool'])) errors.push('status names a running tool');
    if (event['type'] === 'dashboard' && validation !== 'server') errors.push('dashboard only under server validation');
    if (event['type'] === 'dashboard-candidate') {
      if (validation !== 'client') errors.push('dashboard-candidate only under client validation');
      if (event['turnId'] !== start?.['turnId']) errors.push('dashboard-candidate turnId is the start turnId');
      if (tools.get(str(event['callId']))?.state !== 'running') errors.push('dashboard-candidate names a running tool call');
    }
  }
  if (last === 'done' && [...tools.values()].some(t => t.state === 'running')) errors.push('done leaves no tool running');
  return errors;
}

const validationOf = (f: Fixture) => (f.server['dashboardValidation'] === 'client' ? 'client' : 'server');

test('every schema uses only the supported keyword subset and every $ref resolves', () => {
  assert.deepEqual(schemaFiles, [
    'chat-request.schema.json', 'common.schema.json', 'config.schema.json', 'dashboard-result.schema.json', 'error.schema.json',
    'event.schema.json', 'history-record.schema.json', 'history-summary.schema.json', 'tool-request.schema.json', 'tool-response.schema.json',
  ]);
  const walk = (node: Json, file: string, path: string): void => {
    if (Array.isArray(node)) return node.forEach((item, i) => walk(item, file, `${path}/${i}`));
    if (!isObj(node)) return;
    for (const [key, value] of Object.entries(node)) {
      assert.ok(ANNOTATIONS.has(key) || ASSERTIONS.has(key), `${file}${path}: keyword ${key} is supported`);
      if (key === '$ref') resolveRef(str(value), file);
      if (key === 'properties' || key === '$defs') for (const [name, sub] of Object.entries(obj(value, key))) walk(sub, file, `${path}/${key}/${name}`);
      else if (key !== 'const' && key !== 'enum') walk(value, file, `${path}/${key}`);
    }
  };
  for (const [file, schema] of schemas) walk(schema, file, '');
});

test('the event schema covers exactly the LiveWireEvent types', () => {
  const types: Record<LiveWireEvent['type'], true> = { start: true, text: true, status: true, tool: true, dashboard: true, 'dashboard-candidate': true, done: true, error: true };
  const defs = obj(obj(schemas.get('event.schema.json'), 'event schema')['$defs'], '$defs');
  assert.deepEqual(Object.keys(defs).sort(), Object.keys(types).sort());
  for (const type of Object.keys(types)) assert.match(docText, new RegExp(`^### \`${type}\``, 'mu'), `docs/protocol.md documents ${type}`);
});

test('docs/protocol.md lists every error code with its HTTP status', () => {
  const codes: Record<LiveErrorCode, true> = {
    aborted: true, 'provider-auth': true, 'provider-rate-limit': true, 'provider-rejected': true, 'provider-unavailable': true,
    'provider-stream': true, 'too-many-rounds': true, 'too-long': true, 'context-full': true, refusal: true, 'tool-failed': true,
    unauthorized: true, forbidden: true, 'rate-limited': true, request: true, 'too-large': true, timeout: true, network: true,
    'conversation-full': true, 'search-limit': true, failed: true,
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
      const accepted = result.ok && result.isolated.length === 0 && !result.warnings.some(w => w.code === 'layout.last-row');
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

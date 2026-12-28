/**
 * `@aceshooting/lyra-live/protocol.js`: network-free checks for the `lyra-live/1` wire protocol
 * (`docs/protocol.md`). A validator for exactly the JSON Schema 2020-12 keywords the shipped
 * `protocol/*.schema.json` files use, and the event-ordering rules of a chat stream. The package's
 * own conformance test and `lyra-live check-server` use these; a host can run them against its own
 * backend's responses. Schemas are passed in (read them from the package's `protocol/` directory),
 * so the module has no file-system or network access and runs in a browser too.
 */

import { sameJson } from './same-json.js';

/** The schema files shipped under `protocol/`, by their base name. */
export const PROTOCOL_SCHEMA_KINDS = [
  'approval-decision',
  'chat-request',
  'common',
  'config',
  'dashboard-result',
  'error',
  'event',
  'history-record',
  'history-summary',
  'tool-request',
  'tool-response',
] as const;

/** A shipped schema's base name: `config` is `protocol/config.schema.json`. */
export type ProtocolSchemaKind = (typeof PROTOCOL_SCHEMA_KINDS)[number];

/** Parsed schema documents keyed by file name (`config.schema.json`), as `$ref` targets name them. */
export type ProtocolSchemaSet = ReadonlyMap<string, unknown>;

/** Who validates dashboards, as `/config` reports it. */
export type ProtocolDashboardValidation = 'server' | 'client';

/** Keywords that carry no assertion. */
export const PROTOCOL_SCHEMA_ANNOTATIONS: ReadonlySet<string> = new Set(['$schema', 'title', 'description', '$defs']);

/** The assertion keywords this validator implements; a schema using any other one is rejected by `protocolSchemaErrors`. */
export const PROTOCOL_SCHEMA_ASSERTIONS: ReadonlySet<string> = new Set([
  '$ref', 'type', 'properties', 'required', 'additionalProperties', 'items', 'enum', 'const', 'oneOf',
  'minimum', 'maximum', 'minLength', 'maxLength', 'minItems', 'maxItems', 'maxProperties', 'pattern',
]);

type Obj = Record<string, unknown>;
const MAX_DEPTH = 64;
const isObj = (value: unknown): value is Obj => typeof value === 'object' && value !== null && !Array.isArray(value);
const str = (value: unknown): string => (typeof value === 'string' ? value : '');
const patterns = new Map<string, RegExp>();

function compiled(source: string): RegExp {
  let pattern = patterns.get(source);
  if (!pattern) {
    pattern = new RegExp(source, 'u');
    patterns.set(source, pattern);
  }
  return pattern;
}

/** Resolve `file.schema.json#/pointer` (or `#/pointer` inside `file`); undefined when it names nothing. */
function resolveRef(schemas: ProtocolSchemaSet, ref: string, file: string): { schema: Obj; file: string } | undefined {
  const [target = '', pointer = ''] = ref.split('#');
  const nextFile = target || file;
  let node: unknown = schemas.get(nextFile);
  for (const segment of pointer.split('/').filter(Boolean)) node = isObj(node) && Object.hasOwn(node, segment) ? node[segment] : undefined;
  return isObj(node) ? { schema: node, file: nextFile } : undefined;
}

function typeMatches(value: unknown, type: string): boolean {
  switch (type) {
    case 'object': return isObj(value);
    case 'array': return Array.isArray(value);
    case 'string': return typeof value === 'string';
    case 'boolean': return typeof value === 'boolean';
    case 'null': return value === null;
    case 'number': return typeof value === 'number' && Number.isFinite(value);
    case 'integer': return Number.isInteger(value);
    default: return false;
  }
}

interface Walk { schemas: ProtocolSchemaSet; errors: string[] }

/** Collect every violation of `value` against `schema` (declared in `file`) as `path: keyword`. */
function check(walk: Walk, value: unknown, schema: Obj, file: string, path: string, depth: number): void {
  const fail = (keyword: string) => void walk.errors.push(`${path || '/'}: ${keyword}`);
  if (depth > MAX_DEPTH) return fail('depth');
  if (typeof schema['$ref'] === 'string') {
    const next = resolveRef(walk.schemas, schema['$ref'], file);
    if (!next) return fail(`$ref ${schema['$ref']}`);
    check(walk, value, next.schema, next.file, path, depth + 1);
  }
  if (typeof schema['type'] === 'string' && !typeMatches(value, schema['type'])) return fail(`type ${schema['type']}`);
  if ('const' in schema && !sameJson(schema['const'], value)) fail('const');
  if (Array.isArray(schema['enum']) && !schema['enum'].some(item => sameJson(item, value))) fail('enum');
  if (Array.isArray(schema['oneOf'])) {
    const passing = schema['oneOf'].filter(branch => {
      const inner: Walk = { schemas: walk.schemas, errors: [] };
      check(inner, value, isObj(branch) ? branch : {}, file, path, depth + 1);
      return inner.errors.length === 0;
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
    if (typeof schema['pattern'] === 'string' && !compiled(schema['pattern']).test(value)) fail('pattern');
  }
  if (Array.isArray(value)) {
    if (typeof schema['minItems'] === 'number' && value.length < schema['minItems']) fail('minItems');
    if (typeof schema['maxItems'] === 'number' && value.length > schema['maxItems']) fail('maxItems');
    const items = schema['items'];
    if (isObj(items)) value.forEach((item, i) => check(walk, item, items, file, `${path}/${i}`, depth + 1));
  }
  if (isObj(value)) {
    const properties = isObj(schema['properties']) ? schema['properties'] : {};
    if (Array.isArray(schema['required'])) for (const key of schema['required']) if (!Object.hasOwn(value, str(key))) fail(`required ${str(key)}`);
    if (typeof schema['maxProperties'] === 'number' && Object.keys(value).length > schema['maxProperties']) fail('maxProperties');
    const additional = schema['additionalProperties'];
    for (const [key, item] of Object.entries(value)) {
      const own = Object.hasOwn(properties, key) ? properties[key] : undefined;
      if (isObj(own)) check(walk, item, own, file, `${path}/${key}`, depth + 1);
      else if (additional === false) fail(`additionalProperties ${key}`);
      else if (isObj(additional)) check(walk, item, additional, file, `${path}/${key}`, depth + 1);
    }
  }
}

/**
 * Validate `value` against the shipped schema `kind` (or the sub-schema at `pointer` inside it, for
 * example `#/$defs/start` in `event`). Returns every violation as `<json path>: <keyword>`, empty when
 * the value conforms. `schemas` holds the parsed `protocol/*.schema.json` files keyed by file name;
 * a `$ref` that names nothing is reported as a violation, never thrown.
 */
export function validateProtocolValue(kind: ProtocolSchemaKind, value: unknown, schemas: ProtocolSchemaSet, pointer = ''): string[] {
  const file = `${kind}.schema.json`;
  const target = pointer ? resolveRef(schemas, `${file}#${pointer.replace(/^#/u, '')}`, file) : isObj(schemas.get(file)) ? { schema: schemas.get(file) as Obj, file } : undefined;
  if (!target) return [`/: schema ${file}${pointer} is missing`];
  const walk: Walk = { schemas, errors: [] };
  check(walk, value, target.schema, target.file, '', 0);
  return walk.errors;
}

/**
 * Check that every schema in the set uses only the keywords `validateProtocolValue` implements and
 * that every `$ref` resolves. Returns `<file><path>: <problem>` entries, empty when the set is usable.
 */
export function protocolSchemaErrors(schemas: ProtocolSchemaSet): string[] {
  const errors: string[] = [];
  const walk = (node: unknown, file: string, path: string): void => {
    if (Array.isArray(node)) return node.forEach((item, i) => walk(item, file, `${path}/${i}`));
    if (!isObj(node)) return;
    for (const [key, value] of Object.entries(node)) {
      if (!PROTOCOL_SCHEMA_ANNOTATIONS.has(key) && !PROTOCOL_SCHEMA_ASSERTIONS.has(key)) errors.push(`${file}${path}: unsupported keyword ${key}`);
      if (key === '$ref' && !resolveRef(schemas, str(value), file)) errors.push(`${file}${path}: unresolved $ref ${str(value)}`);
      if ((key === 'properties' || key === '$defs') && isObj(value)) for (const [name, sub] of Object.entries(value)) walk(sub, file, `${path}/${key}/${name}`);
      else if (key !== 'const' && key !== 'enum') walk(value, file, `${path}/${key}`);
    }
  };
  for (const [file, schema] of schemas) walk(schema, file, '');
  return errors;
}

/**
 * The event-ordering rules of `docs/protocol.md` for one complete chat stream: `start` first and
 * once; exactly one terminal `done` or `error`, last; every `tool` call opened once by `running` and
 * closed by the same id and name; `approval-request` names a running tool call (and the start's
 * `turnId`, when present) at most once, and `approval-decision` answers a pending `approval-request`
 * while the call is still running, and a denied call does not end with `done`; `status` names a running tool; `dashboard` only under server
 * validation and while a tool call runs, and `dashboard-candidate` only under client validation, naming the start's `turnId`
 * and a running call; no call still running or approval still pending at `done`. Returns the broken
 * rules, empty when none.
 */
export function protocolStreamErrors(events: readonly unknown[], validation: ProtocolDashboardValidation): string[] {
  const errors: string[] = [];
  const list = events.map(e => (isObj(e) ? e : {}));
  const start = list[0];
  if (start?.['type'] !== 'start') errors.push('the first event is start');
  if (list.slice(1).some(e => e['type'] === 'start')) errors.push('start appears once');
  const terminals = list.filter(e => e['type'] === 'done' || e['type'] === 'error').length;
  const last = list.at(-1)?.['type'];
  if (terminals !== 1 || (last !== 'done' && last !== 'error')) errors.push('exactly one terminal done or error, last');
  const tools = new Map<string, { name: unknown; state: string }>();
  const approvals = new Map<string, 'pending' | 'approved' | 'denied'>();
  for (const event of list) {
    const id = str(event['id']);
    if (event['type'] === 'tool') {
      const seen = tools.get(id);
      if (event['state'] === 'running') {
        if (seen) errors.push(`tool ${id} runs once`);
        tools.set(id, { name: event['name'], state: 'running' });
      } else if (seen?.state !== 'running' || seen.name !== event['name']) errors.push(`tool ${id} ends after its running event`);
      else {
        if (event['state'] === 'done' && approvals.get(id) === 'pending') errors.push(`tool ${id} finishes after its approval-decision`);
        if (event['state'] === 'done' && approvals.get(id) === 'denied') errors.push(`tool ${id} ends with an error after a denial`);
        seen.state = str(event['state']);
      }
    }
    if (event['type'] === 'approval-request') {
      const callId = str(event['callId']);
      const runningTool = tools.get(callId);
      if (runningTool?.state !== 'running' || runningTool.name !== event['name']) errors.push('approval-request names a running tool call');
      if (event['turnId'] !== undefined && event['turnId'] !== start?.['turnId']) errors.push('approval-request turnId is the start turnId');
      if (approvals.has(callId)) errors.push(`approval-request ${callId} appears once`);
      else approvals.set(callId, 'pending');
    }
    if (event['type'] === 'approval-decision') {
      const callId = str(event['callId']);
      if (approvals.get(callId) !== 'pending' || tools.get(callId)?.state !== 'running') errors.push('approval-decision answers a pending approval-request');
      else approvals.set(callId, event['approved'] === true ? 'approved' : 'denied');
    }
    if (event['type'] === 'status' && ![...tools.values()].some(t => t.state === 'running' && t.name === event['tool'])) errors.push('status names a running tool');
    if (event['type'] === 'dashboard') {
      if (validation !== 'server') errors.push('dashboard only under server validation');
      // It names no call, so with several running ones any of them may have made it.
      else if (![...tools.values()].some(t => t.state === 'running')) errors.push('dashboard comes while a tool call runs');
    }
    if (event['type'] === 'dashboard-candidate') {
      if (validation !== 'client') errors.push('dashboard-candidate only under client validation');
      if (event['turnId'] !== start?.['turnId']) errors.push('dashboard-candidate turnId is the start turnId');
      if (tools.get(str(event['callId']))?.state !== 'running') errors.push('dashboard-candidate names a running tool call');
    }
  }
  if (last === 'done' && [...tools.values()].some(t => t.state === 'running')) errors.push('done leaves no tool running');
  if (last === 'done' && [...approvals.values()].some(state => state === 'pending')) errors.push('done leaves no approval pending');
  return errors;
}

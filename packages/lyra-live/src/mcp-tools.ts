/**
 * Adapts any duck-typed Model Context Protocol (MCP) client into bounded `LiveTool[]` definitions
 * for `runAgentTurn`, `createLiveChatHandler` and `browserTransport`, with no dependency on any
 * MCP SDK package.
 */
import { compileSchemaPattern, validateSchema } from '@aceshooting/lyra-gen/schema.js';
import type { LyraGenSchema } from '@aceshooting/lyra-gen/types.js';
import { defineTool, LiveToolError, type JsonObjectSchema, type LiveTool, type LiveToolValidation } from './tools.js';
import type { JsonValue } from './types.js';
import { sameJson } from './same-json.js';
import { cutText, utf8Bytes } from './utf8.js';

/** Tool metadata returned by an MCP client's `listTools()`. */
export interface McpToolDefinition {
  name: string;
  description?: string;
  inputSchema?: Record<string, unknown>;
}

/** One content block in an MCP `callTool()` result. */
export interface McpContentBlock {
  type: string;
  text?: string;
  data?: string;
  mimeType?: string;
  resource?: { uri?: string; text?: string; mimeType?: string };
  [key: string]: unknown;
}

/** Result returned by an MCP client's `callTool()`. */
export interface McpToolCallResult {
  content?: readonly McpContentBlock[];
  structuredContent?: unknown;
  isError?: boolean;
}

/** Minimal duck-typed MCP client contract accepted by {@link mcpTools}. */
export interface McpClientLike {
  /** Lists one page of tools; `nextCursor` asks for the next one with `{ cursor }`. */
  listTools(params?: Record<string, unknown>, options?: { signal?: AbortSignal }): Promise<{ tools: readonly McpToolDefinition[]; nextCursor?: string | undefined }>;
  callTool(
    params: { name: string; arguments?: Record<string, unknown> },
    options?: { signal?: AbortSignal },
  ): Promise<McpToolCallResult>;
}

/** Options controlling how {@link mcpTools} discovers, filters, bounds and flags MCP tools. */
export interface McpToolsOptions {
  /** Only expose MCP tools whose remote name is listed here. */
  allow?: readonly string[];
  /** Exclude MCP tools whose remote or exposed name is listed here (applied after `allow`). */
  deny?: readonly string[];
  /** Optional ASCII prefix prepended to exposed tool names (1–32 ASCII letters, digits, `_`, `-`). */
  prefix?: string;
  /** Flag exposed tools for human-in-the-loop approval; predicate receives `(exposedName, args)`. */
  requiresApproval?: boolean | ((name: string, args: Record<string, unknown>) => boolean);
  /** Maximum number of tools admitted from `listTools()`; default 64, cap 128. */
  maxTools?: number;
  /** Maximum UTF-8 bytes returned by one tool call; default 131072 (128 KiB), range 1024 to 524288. */
  maxOutputBytes?: number;
  /** Optional abort signal forwarded to every `listTools()` call. */
  signal?: AbortSignal;
}

const TOOL_NAME = /^[A-Za-z0-9_-]{1,64}$/u;
const PREFIX = /^[A-Za-z0-9_-]{0,32}$/u;
const RESERVED_TOOLS = new Set(['render_dashboard', 'read_element_docs']);
const DEFAULT_MAX_TOOLS = 64;
const CAP_MAX_TOOLS = 128;
/** Pages read at most, for a server that never ends its list. */
const MAX_PAGES = 32;
const DEFAULT_MAX_OUTPUT_BYTES = 131_072;
const MIN_OUTPUT_BYTES = 1024;
const MAX_OUTPUT_BYTES = 524_288;
const MAX_DESCRIPTION_LENGTH = 2000;
const MAX_SCHEMA_DEPTH = 20;
const TRUNCATED_SUFFIX = '\n…[truncated]';
const TRUNCATED_SUFFIX_BYTES = utf8Bytes(TRUNCATED_SUFFIX);

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value);

function matchesJsonType(value: unknown, expected: string): boolean {
  switch (expected) {
    case 'object': return isRecord(value);
    case 'array': return Array.isArray(value);
    case 'string': return typeof value === 'string';
    case 'boolean': return typeof value === 'boolean';
    case 'null': return value === null;
    case 'number': return typeof value === 'number' && Number.isFinite(value);
    case 'integer': return typeof value === 'number' && Number.isInteger(value);
    default: return false;
  }
}

const MAX_COMPILED_PATTERNS = 256;
const compiledPatterns = new Map<string, RegExp | undefined>();

/** A schema applies its pattern to every item of a list, so a pattern is compiled once. */
function compiledPattern(source: string): RegExp | undefined {
  if (compiledPatterns.has(source)) return compiledPatterns.get(source);
  const compiled = compileSchemaPattern(source);
  if (compiledPatterns.size >= MAX_COMPILED_PATTERNS) compiledPatterns.clear();
  compiledPatterns.set(source, compiled);
  return compiled;
}

/**
 * Bounded fallback validator for MCP tool schemas that use keywords outside lyra-gen's strict
 * subset (such as `format` or `default`) or leave an object open. Enforces `type`, `const`, `enum`,
 * `anyOf`, `oneOf`, numeric/string/array/object bounds, `pattern`, `properties`, `patternProperties`,
 * `required` and `additionalProperties`. A pattern that does not compile or could backtrack without
 * bound is never run: the check is skipped, because the MCP server validates its own input.
 */
function validateExtendedNode(value: unknown, schema: Record<string, unknown>, path: string, depth: number): string | undefined {
  const at = (msg: string): string => (path ? `invalid input at ${path}: ${msg}` : `invalid input: ${msg}`);
  if (depth >= MAX_SCHEMA_DEPTH) return at('nesting depth limit exceeded');
  if (value === undefined) return at('value must not be undefined');

  const rawType = schema['type'];
  if (typeof rawType === 'string') {
    if (!matchesJsonType(value, rawType)) return at(`expected ${rawType}`);
  } else if (Array.isArray(rawType)) {
    const allowed = rawType.filter((entry): entry is string => typeof entry === 'string');
    if (allowed.length && !allowed.some(entry => matchesJsonType(value, entry))) {
      return at(`expected ${allowed.join(' or ')}`);
    }
  }

  if (Object.hasOwn(schema, 'const') && !sameJson(value, schema['const'])) {
    return at('value does not match const');
  }
  if (Array.isArray(schema['enum']) && !schema['enum'].some(item => sameJson(value, item))) {
    return at('value is not in enum');
  }

  if (Array.isArray(schema['anyOf'])) {
    const branches = schema['anyOf'].filter(isRecord);
    if (branches.length && !branches.some(branch => validateExtendedNode(value, branch, path, depth + 1) === undefined)) {
      return at('value did not match anyOf');
    }
  }
  if (Array.isArray(schema['oneOf'])) {
    const branches = schema['oneOf'].filter(isRecord);
    if (branches.length) {
      const matched = branches.filter(branch => validateExtendedNode(value, branch, path, depth + 1) === undefined).length;
      if (matched !== 1) return at('value did not match exactly one schema in oneOf');
    }
  }

  if (typeof value === 'number') {
    if (!Number.isFinite(value)) return at('expected a finite number');
    const min = schema['minimum'];
    if (typeof min === 'number' && Number.isFinite(min)) {
      const exclusive = schema['exclusiveMinimum'] === true;
      if (exclusive ? value <= min : value < min) return at(`number must be ${exclusive ? '>' : '>='} ${min}`);
    }
    const exMin = schema['exclusiveMinimum'];
    if (typeof exMin === 'number' && Number.isFinite(exMin) && value <= exMin) return at(`number must be > ${exMin}`);
    const max = schema['maximum'];
    if (typeof max === 'number' && Number.isFinite(max)) {
      const exclusive = schema['exclusiveMaximum'] === true;
      if (exclusive ? value >= max : value > max) return at(`number must be ${exclusive ? '<' : '<='} ${max}`);
    }
    const exMax = schema['exclusiveMaximum'];
    if (typeof exMax === 'number' && Number.isFinite(exMax) && value >= exMax) return at(`number must be < ${exMax}`);
  }

  if (typeof value === 'string') {
    const minLen = schema['minLength'];
    const maxLen = schema['maxLength'];
    if ((typeof minLen === 'number' && Number.isFinite(minLen)) || (typeof maxLen === 'number' && Number.isFinite(maxLen))) {
      const len = [...value].length;
      if (typeof minLen === 'number' && Number.isFinite(minLen) && len < minLen) return at(`string shorter than minLength ${minLen}`);
      if (typeof maxLen === 'number' && Number.isFinite(maxLen) && len > maxLen) return at(`string longer than maxLength ${maxLen}`);
    }
    if (typeof schema['pattern'] === 'string') {
      const regex = compiledPattern(schema['pattern']);
      if (regex && !regex.test(value)) return at('string does not match pattern');
    }
  }

  if (Array.isArray(value)) {
    const minItems = schema['minItems'];
    const maxItems = schema['maxItems'];
    if (typeof minItems === 'number' && Number.isFinite(minItems) && value.length < minItems) return at(`array shorter than minItems ${minItems}`);
    if (typeof maxItems === 'number' && Number.isFinite(maxItems) && value.length > maxItems) return at(`array longer than maxItems ${maxItems}`);
    const items = schema['items'];
    if (isRecord(items)) {
      for (let i = 0; i < value.length; i += 1) {
        const issue = validateExtendedNode(value[i], items, `${path}/${i}`, depth + 1);
        if (issue) return issue;
      }
    }
  }

  if (isRecord(value)) {
    if (Array.isArray(schema['required'])) {
      for (const field of schema['required']) {
        if (typeof field !== 'string') continue;
        if (!Object.hasOwn(value, field) || value[field] === undefined) {
          return at(`missing required property "${field}"`);
        }
      }
    }
    const keys = Object.keys(value);
    const minProps = schema['minProperties'];
    const maxProps = schema['maxProperties'];
    if (typeof minProps === 'number' && Number.isFinite(minProps) && keys.length < minProps) return at(`object has fewer than ${minProps} properties`);
    if (typeof maxProps === 'number' && Number.isFinite(maxProps) && keys.length > maxProps) return at(`object has more than ${maxProps} properties`);
    const properties = isRecord(schema['properties']) ? schema['properties'] : undefined;
    const additional = schema['additionalProperties'];
    const patterns = isRecord(schema['patternProperties'])
      ? Object.entries(schema['patternProperties']).map(([source, node]) => ({ regex: compiledPattern(source), node }))
      : [];
    for (const key of keys) {
      if (key === '__proto__' || key === 'constructor' || key === 'prototype') {
        return at(`disallowed property "${key}"`);
      }
      const entry = value[key];
      let described = false;
      if (properties && Object.hasOwn(properties, key) && isRecord(properties[key])) {
        described = true;
        const issue = validateExtendedNode(entry, properties[key], `${path}/${key}`, depth + 1);
        if (issue) return issue;
      }
      for (const { regex, node } of patterns) {
        if (regex && !regex.test(key)) continue;
        // A key that a skipped pattern may describe is left to the server.
        described = true;
        const issue = regex && isRecord(node) ? validateExtendedNode(entry, node, `${path}/${key}`, depth + 1) : undefined;
        if (issue) return issue;
      }
      if (described) continue;
      if (additional === false) {
        return at(`unexpected property "${key}"`);
      } else if (isRecord(additional)) {
        const issue = validateExtendedNode(entry, additional, `${path}/${key}`, depth + 1);
        if (issue) return issue;
      }
    }
  }

  return undefined;
}

/**
 * Whether every object in an admitted strict-subset schema says what it does with other keys.
 * lyra-gen closes an object that does not; JSON Schema leaves it open.
 */
function closesObjects(node: unknown): boolean {
  if (!isRecord(node)) return true;
  if (node['type'] === 'object' && !Object.hasOwn(node, 'additionalProperties')) return false;
  const children = [node['items'], node['additionalProperties'], ...(Array.isArray(node['anyOf']) ? node['anyOf'] : []),
    ...(isRecord(node['properties']) ? Object.values(node['properties']) : [])];
  return children.every(closesObjects);
}

/** Whether a value is a plain JSON object rather than a `Map`, `Date` or other instance. */
function isPlainObject(value: unknown): value is Record<string, unknown> {
  if (!isRecord(value)) return false;
  const prototype: unknown = Object.getPrototypeOf(value);
  return prototype === null || Object.getPrototypeOf(prototype) === null;
}

/** Build a schema-enforcing `validate` hook for one discovered MCP tool. */
function buildValidator(schema: JsonObjectSchema): (input: unknown) => LiveToolValidation {
  const probe = validateSchema(null, schema as unknown as LyraGenSchema);
  const strictSubset = probe.ok || !probe.diagnostics.some(item => item.code === 'schema.invalid');
  if (strictSubset && closesObjects(schema)) {
    return (input: unknown): LiveToolValidation => {
      if (!isRecord(input)) return { ok: false, message: 'invalid input: expected a JSON object' };
      const checked = validateSchema(input, schema as unknown as LyraGenSchema);
      if (checked.ok) return { ok: true, value: toJsonValue(checked.value) };
      const first = checked.diagnostics[0];
      if (!first) return { ok: false, message: 'invalid input' };
      return { ok: false, message: first.path ? `invalid input at ${first.path}: ${first.message}` : `invalid input: ${first.message}` };
    };
  }
  return (input: unknown): LiveToolValidation => {
    if (!isPlainObject(input)) return { ok: false, message: 'invalid input: expected a JSON object' };
    const issue = validateExtendedNode(input, schema as Record<string, unknown>, '', 0);
    if (issue) return { ok: false, message: issue };
    return { ok: true, value: toJsonValue(input) };
  };
}

function boundedInt(raw: unknown, fallback: number, min: number, max: number): number {
  if (typeof raw !== 'number' || !Number.isFinite(raw) || raw < min) return fallback;
  return Math.min(Math.floor(raw), max);
}

/** Convert an untrusted schema or structured payload into a plain JSON value, skipping prototype keys. */
function toJsonValue(value: unknown, depth = 0): JsonValue {
  if (depth > 20 || value === null || value === undefined) return null;
  if (typeof value === 'boolean' || typeof value === 'string') return value;
  if (typeof value === 'number') return Number.isFinite(value) ? value : null;
  if (Array.isArray(value)) return value.map(item => toJsonValue(item, depth + 1));
  if (typeof value === 'object') {
    const out: { [key: string]: JsonValue } = {};
    for (const [key, entry] of Object.entries(value as Record<string, unknown>)) {
      if (key === '__proto__' || key === 'constructor' || key === 'prototype' || entry === undefined || typeof entry === 'function' || typeof entry === 'symbol') continue;
      out[key] = toJsonValue(entry, depth + 1);
    }
    return out;
  }
  return null;
}

/** Normalize an MCP `inputSchema` into a top-level `type: 'object'` JSON schema object. */
function normalizeInputSchema(raw: unknown): JsonObjectSchema {
  const base: { [key: string]: JsonValue } = isRecord(raw) && raw['type'] === 'object'
    ? (toJsonValue(raw) as { [key: string]: JsonValue })
    : { type: 'object', properties: {} };
  if (!isRecord(base['properties'])) base['properties'] = {};
  return base;
}

/** Truncate `text` to at most `maxBytes` UTF-8 bytes on a Unicode scalar boundary without per-codepoint allocations. */
function truncateUtf8(text: string, maxBytes: number): string {
  if (utf8Bytes(text) <= maxBytes) return text;
  const budget = Math.max(0, maxBytes - TRUNCATED_SUFFIX_BYTES);
  let bytes = 0;
  let end = 0;
  while (end < text.length) {
    const cp = text.codePointAt(end)!;
    const size = cp < 0x80 ? 1 : cp < 0x800 ? 2 : cp < 0x10000 ? 3 : 4;
    if (bytes + size > budget) break;
    bytes += size;
    end += cp >= 0x10000 ? 2 : 1;
  }
  return `${text.slice(0, end)}${TRUNCATED_SUFFIX}`;
}

/** Convert MCP `content` blocks into a bounded text summary. */
function blocksToText(blocks: readonly McpContentBlock[] | undefined): string {
  if (!Array.isArray(blocks) || !blocks.length) return '';
  const parts: string[] = [];
  for (const block of blocks) {
    if (!isRecord(block)) continue;
    const type = block['type'];
    if (type === 'text' && typeof block['text'] === 'string') {
      parts.push(block['text']);
    } else if (type === 'resource' && isRecord(block['resource'])) {
      const resource = block['resource'];
      if (typeof resource['text'] === 'string') parts.push(resource['text']);
      else if (typeof resource['uri'] === 'string') parts.push(`[resource: ${resource['uri']}]`);
      else parts.push('[resource]');
    } else if (typeof type === 'string') {
      parts.push(typeof block['mimeType'] === 'string' ? `[${type}: ${block['mimeType']}]` : `[${type}]`);
    }
  }
  return parts.join('\n');
}

/** Format and bound a single MCP tool call result. */
function formatCallResult(result: McpToolCallResult | undefined, maxOutputBytes: number): JsonValue | string {
  const text = blocksToText(result?.content);
  if (result?.isError === true) {
    throw new LiveToolError(truncateUtf8(text || 'MCP tool failed', Math.min(maxOutputBytes, 8000)));
  }
  if (result?.structuredContent !== undefined) {
    const structured = toJsonValue(result.structuredContent);
    const serialized = JSON.stringify(structured);
    if (utf8Bytes(serialized) <= maxOutputBytes) return structured;
    return truncateUtf8(serialized, maxOutputBytes);
  }
  return truncateUtf8(text, maxOutputBytes);
}

/** The listed tools, page by page. A caller that stops early asks for no further page. */
async function* listedTools(client: McpClientLike, signal: AbortSignal | undefined): AsyncGenerator<unknown> {
  const cursors = new Set<string>();
  let cursor: string | undefined;
  for (let page = 0; page < MAX_PAGES; page++) {
    const params = cursor === undefined ? undefined : { cursor };
    const listed = signal ? await client.listTools(params, { signal }) : await client.listTools(params);
    if (Array.isArray(listed?.tools)) yield* listed.tools;
    cursor = listed?.nextCursor;
    if (typeof cursor !== 'string' || !cursor || cursors.has(cursor)) return;
    cursors.add(cursor);
  }
}

/**
 * Discover tools from an MCP client (`client.listTools()`, page by page until `maxTools` are admitted) and adapt each admitted tool into a
 * bounded `LiveTool` backed by `client.callTool()`. Invalid, reserved (`render_dashboard`,
 * `read_element_docs`) and duplicate tool names are skipped; `allow` and `deny` filter exposed
 * tools; `requiresApproval` marks tools for human-in-the-loop approval; outputs are capped to
 * `maxOutputBytes` UTF-8 bytes.
 */
export async function mcpTools(client: McpClientLike, options: McpToolsOptions = {}): Promise<LiveTool[]> {
  if (!client || typeof client.listTools !== 'function' || typeof client.callTool !== 'function') {
    throw new TypeError('mcpTools requires a client with listTools() and callTool().');
  }
  const prefix = options.prefix ?? '';
  if (typeof prefix !== 'string' || !PREFIX.test(prefix)) {
    throw new TypeError('mcpTools prefix must be at most 32 ASCII letters, digits, underscores or hyphens.');
  }
  const allow = options.allow ? new Set(options.allow) : undefined;
  const deny = options.deny ? new Set(options.deny) : undefined;
  const maxTools = boundedInt(options.maxTools, DEFAULT_MAX_TOOLS, 1, CAP_MAX_TOOLS);
  const maxOutputBytes = boundedInt(options.maxOutputBytes, DEFAULT_MAX_OUTPUT_BYTES, MIN_OUTPUT_BYTES, MAX_OUTPUT_BYTES);

  const seen = new Set<string>();
  const adapted: LiveTool[] = [];

  for await (const entry of listedTools(client, options.signal)) {
    if (!isRecord(entry) || typeof entry['name'] !== 'string' || !entry['name']) continue;
    const remoteName = entry['name'];
    if (allow && !allow.has(remoteName)) continue;
    if (deny && deny.has(remoteName)) continue;
    const exposedName = prefix ? `${prefix}${remoteName}` : remoteName;
    if (deny && deny.has(exposedName)) continue;
    if (!TOOL_NAME.test(exposedName) || RESERVED_TOOLS.has(exposedName) || seen.has(exposedName)) continue;
    seen.add(exposedName);

    const schema = normalizeInputSchema(entry['inputSchema']);
    const validate = buildValidator(schema);
    const rawDescription = entry['description'];
    const description = typeof rawDescription === 'string' && rawDescription.trim()
      ? cutText(rawDescription.trim(), MAX_DESCRIPTION_LENGTH)
      : `Run MCP tool ${remoteName}.`;
    const requiresApproval = options.requiresApproval === true
      ? true
      : typeof options.requiresApproval === 'function'
        // `validate` admits objects only.
        ? (args: JsonValue) => (options.requiresApproval as (name: string, a: Record<string, unknown>) => boolean)(exposedName, args as Record<string, unknown>) === true
        : undefined;

    adapted.push(defineTool({
      name: exposedName,
      description,
      inputSchema: schema,
      ...(requiresApproval !== undefined ? { requiresApproval } : {}),
      validate,
      async run(input, ctx) {
        const args = isRecord(input) ? input : {};
        const result = await client.callTool({ name: remoteName, arguments: args }, { signal: ctx.signal });
        return formatCallResult(result, maxOutputBytes);
      },
    }));
    if (adapted.length >= maxTools) break;
  }

  return adapted;
}

/**
 * Adapts any duck-typed Model Context Protocol (MCP) client into bounded `LiveTool[]` definitions
 * for `runAgentTurn`, `createLiveChatHandler` and `browserTransport`, with no dependency on any
 * MCP SDK package.
 */
import { defineTool, LiveToolError, type JsonObjectSchema, type LiveTool } from './tools.js';
import type { JsonValue } from './types.js';
import { utf8Bytes } from './utf8.js';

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
  listTools(params?: Record<string, unknown>, options?: { signal?: AbortSignal }): Promise<{ tools: readonly McpToolDefinition[] }>;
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
  /** Optional abort signal forwarded to the initial `listTools()` call. */
  signal?: AbortSignal;
}

const TOOL_NAME = /^[A-Za-z0-9_-]{1,64}$/u;
const PREFIX = /^[A-Za-z0-9_-]{0,32}$/u;
const RESERVED_TOOLS = new Set(['render_dashboard', 'read_element_docs']);
const DEFAULT_MAX_TOOLS = 64;
const CAP_MAX_TOOLS = 128;
const DEFAULT_MAX_OUTPUT_BYTES = 131_072;
const MIN_OUTPUT_BYTES = 1024;
const MAX_OUTPUT_BYTES = 524_288;
const MAX_DESCRIPTION_LENGTH = 2000;
const TRUNCATED_SUFFIX = '\n…[truncated]';

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value);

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
function normalizeInputSchema(raw: unknown): { schema: JsonObjectSchema; required: string[] } {
  const base: { [key: string]: JsonValue } = isRecord(raw) && raw['type'] === 'object'
    ? (toJsonValue(raw) as { [key: string]: JsonValue })
    : { type: 'object', properties: {} };
  if (!isRecord(base['properties'])) base['properties'] = {};
  const required = Array.isArray(base['required'])
    ? base['required'].filter((key): key is string => typeof key === 'string' && key.length > 0)
    : [];
  return { schema: base, required };
}

/** Truncate `text` to at most `maxBytes` UTF-8 bytes on a Unicode scalar boundary. */
function truncateUtf8(text: string, maxBytes: number): string {
  if (utf8Bytes(text) <= maxBytes) return text;
  const suffixBytes = utf8Bytes(TRUNCATED_SUFFIX);
  const budget = Math.max(0, maxBytes - suffixBytes);
  let bytes = 0;
  let end = 0;
  for (const ch of text) {
    const size = utf8Bytes(ch);
    if (bytes + size > budget) break;
    bytes += size;
    end += ch.length;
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

/**
 * Discover tools from an MCP client (`client.listTools()`) and adapt each admitted tool into a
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

  const listed = options.signal
    ? await client.listTools(undefined, { signal: options.signal })
    : await client.listTools();
  const entries = Array.isArray(listed?.tools) ? listed.tools : [];

  const seen = new Set<string>();
  const adapted: LiveTool[] = [];

  for (const entry of entries) {
    if (adapted.length >= maxTools) break;
    if (!isRecord(entry) || typeof entry['name'] !== 'string' || !entry['name']) continue;
    const remoteName = entry['name'];
    if (allow && !allow.has(remoteName)) continue;
    if (deny && deny.has(remoteName)) continue;
    const exposedName = prefix ? `${prefix}${remoteName}` : remoteName;
    if (deny && deny.has(exposedName)) continue;
    if (!TOOL_NAME.test(exposedName) || RESERVED_TOOLS.has(exposedName) || seen.has(exposedName)) continue;
    seen.add(exposedName);

    const { schema, required } = normalizeInputSchema(entry['inputSchema']);
    const rawDescription = entry['description'];
    const description = typeof rawDescription === 'string' && rawDescription.trim()
      ? rawDescription.trim().slice(0, MAX_DESCRIPTION_LENGTH)
      : `Run MCP tool ${remoteName}.`;
    const requiresApproval = options.requiresApproval === true
      ? true
      : typeof options.requiresApproval === 'function'
        ? (args: Record<string, unknown>) => (options.requiresApproval as (name: string, a: Record<string, unknown>) => boolean)(exposedName, args) === true
        : undefined;

    adapted.push(defineTool({
      name: exposedName,
      description,
      inputSchema: schema,
      ...(requiresApproval !== undefined ? { requiresApproval } : {}),
      validate(input) {
        if (!isRecord(input)) return { ok: false, message: 'invalid input: expected a JSON object' };
        for (const field of required) {
          if (!Object.hasOwn(input, field) || input[field] === undefined) {
            return { ok: false, message: `invalid input: missing required property "${field}"` };
          }
        }
        return { ok: true, value: toJsonValue(input) };
      },
      async run(input, ctx) {
        const args = isRecord(input) ? input : {};
        const result = await client.callTool({ name: remoteName, arguments: args }, { signal: ctx.signal });
        return formatCallResult(result, maxOutputBytes);
      },
    }));
  }

  return adapted;
}

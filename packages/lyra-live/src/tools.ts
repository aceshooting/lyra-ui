/**
 * The tool contract shared by the agent loop, the server handler and the transports: a tool is a
 * name, a description, an input schema and an async `run`. `runTool` validates input, bounds the
 * run with a timeout and the caller's abort signal, and turns every failure into an error result the
 * model can read, so one failing tool never ends a turn.
 */
import { validateSchema } from '@aceshooting/lyra-gen/schema.js';
import type { LyraGenSchema } from '@aceshooting/lyra-gen/types.js';
import type { LiveOwner } from './history.js';
import type { JsonValue, LiveMessage } from './types.js';

/**
 * A tool input schema: lyra-gen's bounded JSON-schema subset (`type`, `properties`, `required`,
 * `additionalProperties: false`, `items`, primitive `enum`, length, item and numeric bounds,
 * `anyOf`). Unsupported keywords such as `format` make the schema invalid; check those in `run`.
 */
export type JsonSchema = LyraGenSchema;

/**
 * A plain JSON object describing a JSON Schema beyond the lyra-gen subset (for example an open
 * `{ type: 'object' }` property). It is advertised to providers verbatim; the tool's `validate`
 * hook owns input checking.
 */
export type JsonObjectSchema = { readonly [key: string]: JsonValue };

/** The result of a tool's own input check: the admitted value, or a message the model can act on. */
export type LiveToolValidation = { ok: true; value: JsonValue } | { ok: false; message: string };

/**
 * An error whose message is written for the model and the user (for example a repair list, or which
 * input to correct). It is the only thrown error they see, up to 8000 characters; any other one
 * becomes `tool failed` and goes to the host's `onToolError`.
 */
export class LiveToolError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'LiveToolError';
  }
}

/** What a running tool may observe: an abort signal, the conversation so far (read-only) and the caller. */
export interface LiveToolContext {
  signal: AbortSignal;
  conversation: readonly LiveMessage[];
  /** The caller as named by the handler's `identify` hook; absent without one, for an unnamed caller and on a public `/tools` route. */
  owner?: LiveOwner;
}

/**
 * A model-callable tool. `run` receives input already validated: by `validate` when present (then
 * `inputSchema` is any JSON-schema object with a top-level `type: 'object'`, sent to providers
 * as is), otherwise against the lyra-gen subset `inputSchema`.
 */
export interface LiveTool<I = JsonValue> {
  name: string;
  description: string;
  inputSchema: JsonSchema | JsonObjectSchema;
  /** Replaces the `inputSchema` check; failure messages reach the model up to 2000 characters. A throw is a failed call, like one from `run`. */
  validate?(input: unknown): LiveToolValidation;
  run(input: I, ctx: LiveToolContext): Promise<JsonValue | string>;
}

/** The outcome of one tool call, ready to travel back to the model as a tool result. */
export interface LiveToolResult {
  output: JsonValue | string;
  isError: boolean;
}

/** Options for a tool that runs on the host behind `POST {url}`. */
export interface RemoteToolOptions {
  name: string;
  description: string;
  inputSchema: JsonSchema;
  url: string;
  fetch?: typeof fetch;
  /** Response byte ceiling; defaults to 262144 (256 KiB). */
  maxResponseBytes?: number;
}

const TOOL_NAME = /^[A-Za-z0-9_-]{1,64}$/u;
const DEFAULT_TIMEOUT_MS = 15_000;
const MAX_TIMEOUT_MS = 60_000;
const DEFAULT_MAX_RESPONSE_BYTES = 262_144;
const TOOL_FAILED = 'tool failed';
const MAX_GUIDED_ERROR_LENGTH = 8000;
const MAX_VALIDATION_LENGTH = 2000;

function assertToolName(name: unknown): void {
  if (typeof name !== 'string' || !TOOL_NAME.test(name)) {
    throw new TypeError('Tool names must be 1 to 64 ASCII letters, digits, underscores or hyphens.');
  }
}

function errorResult(message: string, limit = MAX_VALIDATION_LENGTH): LiveToolResult {
  return { output: message.slice(0, limit), isError: true };
}

/** The input a tool's own check admits, or the error result the model gets for it. */
function admit(tool: LiveTool, input: unknown): { value: JsonValue } | { refused: LiveToolResult } {
  if (tool.validate) {
    const own = tool.validate(input);
    return own.ok ? { value: own.value } : { refused: errorResult(own.message || 'invalid input') };
  }
  const checked = validateSchema(input, tool.inputSchema as JsonSchema);
  // lyra-gen returns a frozen snapshot typed readonly; the tool receives that copy, not the caller's value.
  if (checked.ok) return { value: checked.value as JsonValue };
  const first = checked.diagnostics[0];
  if (!first) return { refused: errorResult('invalid input') };
  return { refused: errorResult(first.path ? `invalid input at ${first.path}: ${first.message}` : `invalid input: ${first.message}`) };
}

function assertObjectSchema(schema: unknown): void {
  if (typeof schema !== 'object' || schema === null || Array.isArray(schema) || (schema as { type?: unknown }).type !== 'object') {
    throw new TypeError('Tool input schemas must be objects with a top-level type of object.');
  }
}

function assertToolSchema(schema: JsonSchema): void {
  // Probing with null surfaces a malformed schema now instead of on every model call.
  const probe = validateSchema(null, schema);
  if (!probe.ok && probe.diagnostics.some(item => item.code === 'schema.invalid')) {
    throw new TypeError('Tool input schemas must use the supported JSON-schema subset.');
  }
}

/**
 * Check a tool's name against the character set every supported provider accepts and its input
 * schema against the supported subset, then return it.
 */
export function defineTool<I = JsonValue>(tool: LiveTool<I>): LiveTool<I> {
  assertToolName(tool.name);
  if (tool.validate) assertObjectSchema(tool.inputSchema);
  else assertToolSchema(tool.inputSchema as JsonSchema);
  return tool;
}

/**
 * Validate `input` (with `tool.validate` when present), then run `tool` under `ctx.signal` and a timeout (`timeoutMs`, clamped to
 * 60000; non-positive or non-finite values use 15000). Never rejects: schema failures, thrown
 * errors, timeouts and aborts become `isError` results, and a timeout or abort also aborts the
 * signal the tool received. Only a `LiveToolError` keeps its message; anything else `run` or
 * `validate` throws becomes `tool failed` and is handed to `onError`, whose own errors are ignored.
 */
export async function runTool(tool: LiveTool, input: unknown, ctx: LiveToolContext, timeoutMs: number, onError?: (error: unknown) => void): Promise<LiveToolResult> {
  if (ctx.signal.aborted) return errorResult('tool aborted');
  const failed = (error: unknown): LiveToolResult => {
    if (error instanceof LiveToolError && error.message) return errorResult(error.message, MAX_GUIDED_ERROR_LENGTH);
    try {
      onError?.(error);
    } catch {
      // Observability must not affect the call.
    }
    return errorResult(TOOL_FAILED);
  };
  let admitted: ReturnType<typeof admit>;
  try {
    admitted = admit(tool, input);
  } catch (error) {
    return failed(error);
  }
  if ('refused' in admitted) return admitted.refused;
  const { value } = admitted;

  const controller = new AbortController();
  const limit = Number.isFinite(timeoutMs) && timeoutMs > 0 ? Math.min(timeoutMs, MAX_TIMEOUT_MS) : DEFAULT_TIMEOUT_MS;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let onAbort: (() => void) | undefined;
  const interrupted = new Promise<LiveToolResult>(resolve => {
    timer = setTimeout(() => resolve(errorResult('tool timed out')), limit);
    onAbort = () => resolve(errorResult('tool aborted'));
    ctx.signal.addEventListener('abort', onAbort, { once: true });
  });
  const completed = Promise.resolve()
    .then(() => tool.run(value, { ...ctx, signal: controller.signal }))
    .then(
      (output): LiveToolResult => ({ output: output === undefined ? null : output, isError: false }),
      // After a timeout or abort the tool only reports that it was stopped.
      (error: unknown) => (controller.signal.aborted ? errorResult(TOOL_FAILED) : failed(error)),
    );
  let finished = false;
  try {
    return await Promise.race([
      completed.then(result => {
        finished = true;
        return result;
      }),
      interrupted,
    ]);
  } finally {
    clearTimeout(timer);
    if (onAbort) ctx.signal.removeEventListener('abort', onAbort);
    if (!finished) controller.abort();
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

async function readBoundedText(response: Response, maxBytes: number): Promise<string> {
  const declared = Number(response.headers.get('content-length'));
  if (Number.isFinite(declared) && declared > maxBytes) {
    void response.body?.cancel().catch(() => undefined);
    throw new LiveToolError('remote tool response too large');
  }
  if (!response.body) return '';
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let received = 0;
  let text = '';
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    received += value.byteLength;
    if (received > maxBytes) {
      void reader.cancel().catch(() => undefined);
      throw new LiveToolError('remote tool response too large');
    }
    text += decoder.decode(value, { stream: true });
  }
  return text + decoder.decode();
}

/**
 * A tool that runs on the host: `run` POSTs exactly `{"name","input"}` as JSON to `url` with only a
 * `content-type` header and same-origin credentials (never a provider key or provider header). The
 * host answers `{ output, isError? }`, the shape `runTool` produces; a non-2xx status becomes the
 * error `remote tool failed (<status>)` without the response body, and bodies over
 * `maxResponseBytes` or of any other shape are refused.
 */
export function remoteTool(opts: RemoteToolOptions): LiveTool {
  assertToolName(opts.name);
  assertToolSchema(opts.inputSchema);
  const maxBytes = typeof opts.maxResponseBytes === 'number' && Number.isFinite(opts.maxResponseBytes) && opts.maxResponseBytes > 0
    ? Math.floor(opts.maxResponseBytes)
    : DEFAULT_MAX_RESPONSE_BYTES;
  return {
    name: opts.name,
    description: opts.description,
    inputSchema: opts.inputSchema,
    async run(input, ctx) {
      // Read into a local so a host-supplied window.fetch is never invoked with `opts` as `this`.
      const send = opts.fetch ?? globalThis.fetch;
      const response = await send(opts.url, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ name: opts.name, input }),
        credentials: 'same-origin',
        signal: ctx.signal,
      });
      if (!response.ok) {
        void response.body?.cancel().catch(() => undefined);
        throw new LiveToolError(`remote tool failed (${response.status})`);
      }
      const text = await readBoundedText(response, maxBytes);
      let parsed: unknown;
      try {
        parsed = JSON.parse(text);
      } catch {
        throw new LiveToolError('remote tool response invalid');
      }
      if (!isRecord(parsed) || !Object.hasOwn(parsed, 'output')) throw new LiveToolError('remote tool response invalid');
      const output = parsed['output'] as JsonValue;
      if (parsed['isError'] === true) throw new LiveToolError(typeof output === 'string' && output ? output : 'remote tool failed');
      return output;
    },
  };
}

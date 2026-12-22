/**
 * Tool results in `<lr-live-chat>`: `runTool()` outside a turn (`POST {endpoint}/tools` in server
 * mode, else the matching host tool), the request-context bound, and where a finished tool step
 * lands on the canvas (the host's `toolResultView`, else a table).
 */
import type { TemplateResult } from 'lit';
import type { LyraGenView } from '@aceshooting/lyra-gen/types.js';
import { isRecord, tableFromResult, type LiveDataTable } from './live-chat-turns.js';
import type { LiveTool, LiveToolResult } from './tools.js';
import { LiveStoppedError, withTimeLimit } from './time-limit.js';
import type { JsonValue, LiveMessage } from './types.js';
import { withoutTrailingSlashes } from './url-path.js';
import { readBoundedResponseText, utf8Bytes } from './utf8.js';

/** A finished tool step: the `lr-live-tool` detail and the `toolResultView` argument. */
export interface LiveToolStep {
  name: string;
  input: JsonValue | undefined;
  result: JsonValue | undefined;
}

/** Renders a tool result: a view for the canvas, a template for the data area, or undefined for the default table. */
export type LiveToolResultView = (step: LiveToolStep) => LyraGenView | TemplateResult | undefined;

/** A quick-tool chip: runs `name` with `input` through `runTool()`; `label` defaults to `toolLabel(name)`, then the name. */
export interface LiveQuickTool {
  name: string;
  input: JsonValue;
  label?: string;
}

/** What a tool step puts on the canvas. */
export type LiveToolCanvas = { view: LyraGenView } | { data: LiveDataTable | TemplateResult } | undefined;

const DEFAULT_MAX_CONTEXT_BYTES = 4096;
const TOOL_TIMEOUT_MS = 15_000;
/** A server ends its own tools after at most 60 seconds; its answer needs a little longer. */
const SERVER_TOOL_TIMEOUT_MS = 65_000;
const MAX_TOOL_RESPONSE_BYTES = 1_048_576;
const ERROR_CODE = /^[a-z][a-z0-9-]{0,47}$/u;

/** Whether a value is a Lit template result. */
export const isTemplate = (value: unknown): value is TemplateResult => isRecord(value) && '_$litType$' in value;

/**
 * The canvas content for a finished step; a throwing `view` hook falls back to the table, captioned
 * with `title` (the host's tool label); without one the table has no caption, as the step already names the tool.
 */
export function toolCanvas(step: LiveToolStep, view: LiveToolResultView | undefined, title: string): LiveToolCanvas {
  let own: unknown;
  try {
    own = view?.(step);
  } catch {
    own = undefined;
  }
  if (isTemplate(own)) return { data: own };
  if (isRecord(own) && isRecord(own['root'])) return { view: own as unknown as LyraGenView };
  const table = tableFromResult(step.result, title);
  return table ? { data: title === step.name ? { ...table, caption: '' } : table } : undefined;
}

/** The context to send: `undefined` when unset or not JSON, `false` when it exceeds `maxBytes` (default 4096). */
export function boundedContext(value: JsonValue | undefined, maxBytes = DEFAULT_MAX_CONTEXT_BYTES): JsonValue | undefined | false {
  if (value === undefined) return undefined;
  let text: string | undefined;
  try {
    text = JSON.stringify(value);
  } catch {
    return undefined;
  }
  if (text === undefined) return undefined;
  return utf8Bytes(text) <= maxBytes ? value : false;
}

/** Where `runLiveTool` runs a tool. */
export interface ToolRunOptions {
  /** Server mode: post to `{endpoint}/tools` with `fetch`. */
  endpoint?: string;
  fetch?: typeof fetch;
  context?: JsonValue;
  tools: readonly LiveTool[];
  conversation: LiveMessage[];
  /** Aborts with the conversation the result is for. */
  signal: AbortSignal;
}

const failed = (code: string): LiveToolResult => ({ output: code, isError: true });

function toolStatusCode(status: number): string {
  if (status === 401 || status === 403) return 'unauthorized';
  if (status === 413) return 'too-large';
  if (status === 429) return 'rate-limited';
  if (status === 408 || status === 504) return 'timeout';
  if (status === 400 || status === 404 || status === 405 || status === 415) return 'request';
  return 'failed';
}

async function postTool(endpoint: string, name: string, input: JsonValue, o: ToolRunOptions, signal: AbortSignal): Promise<LiveToolResult> {
  const response = await (o.fetch ?? fetch)(`${withoutTrailingSlashes(endpoint)}/tools`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ name, input, ...(o.context === undefined ? {} : { context: o.context }) }),
    credentials: 'same-origin',
    signal,
  });
  if (response.status === 401 || response.status === 403) {
    void response.body?.cancel().catch(() => undefined);
    return failed('unauthorized');
  }
  const read = await readBoundedResponseText(response, MAX_TOOL_RESPONSE_BYTES);
  if (!read.ok) return failed(read.reason === 'too-large' ? 'too-large' : !response.ok ? toolStatusCode(response.status) : 'failed');
  let body: unknown;
  try {
    body = JSON.parse(read.text) as unknown;
  } catch {
    body = undefined;
  }
  if (!response.ok || !isRecord(body) || !Object.hasOwn(body, 'output')) {
    const rawCode = isRecord(body) && typeof body['error'] === 'string' && ERROR_CODE.test(body['error']) ? body['error'] : undefined;
    return failed(rawCode ?? (!response.ok ? toolStatusCode(response.status) : 'failed'));
  }
  // A tool that ran and failed reports its own short message; the element shows only a code.
  return body['isError'] === true ? failed('tool-failed') : { output: body['output'] as JsonValue, isError: false };
}

/** Run one tool without a model; failures, an abort (`aborted`) and a silent server (`timeout`) resolve with `isError: true` and an error code as `output`. */
export async function runLiveTool(name: string, input: JsonValue, o: ToolRunOptions): Promise<LiveToolResult> {
  const { endpoint } = o;
  try {
    if (endpoint) return await withTimeLimit(signal => postTool(endpoint, name, input, o, signal), o.signal, SERVER_TOOL_TIMEOUT_MS);
    const tool = o.tools.find(entry => entry.name === name);
    if (!tool) return failed('request');
    const { runTool } = await import('./tools.js');
    const result = await runTool(tool, input, { signal: o.signal, conversation: o.conversation }, TOOL_TIMEOUT_MS);
    if (o.signal.aborted) return failed('aborted');
    return result.isError ? failed('tool-failed') : result;
  } catch (error) {
    return failed(error instanceof LiveStoppedError ? error.code : 'failed');
  }
}

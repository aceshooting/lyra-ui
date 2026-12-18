/**
 * The model-facing routes: `POST {base}/chat` runs one stateless agent turn and streams its wire
 * events as NDJSON; `POST {base}/tools` runs one host tool directly, without a model. Both run
 * after the router's origin and authorize gates.
 */
import { validateSchema } from '@aceshooting/lyra-gen/schema.js';
import type { LyraGenSchema } from '@aceshooting/lyra-gen/types.js';
import { parseChatRequest, type ChatRequest } from './server-chat-request.js';
import { checkRateLimit, failure, identifyCaller, isRecord, json, ndjsonResponse, readJsonBody, Refusal } from './server-http.js';
import type { HandlerSettings, LiveChatRequestBody, LiveTurnOptions } from './server-options.js';
import { turnStream } from './server-turn.js';
import { runTool, type LiveTool } from './tools.js';

const MAX_HOST_CONTEXT_BYTES = 2048;

/** The validated body as the host hooks see it. */
function hookBody(chat: ChatRequest): LiveChatRequestBody {
  return {
    provider: chat.provider.id,
    model: chat.model,
    prompt: chat.prompt,
    conversationId: chat.conversationId,
    ...(chat.effort === undefined ? {} : { effort: chat.effort }),
    ...(chat.locale === undefined ? {} : { locale: chat.locale }),
    ...(chat.context === undefined ? {} : { context: chat.context }),
  };
}

/** Ask the host's `turnOptions` hook for this turn's choices; a throw is a host fault (500 `failed`). */
async function turnOptions(settings: HandlerSettings, request: Request, chat: ChatRequest): Promise<LiveTurnOptions> {
  const hook = settings.options.turnOptions;
  if (!hook) return {};
  let options: unknown;
  try {
    options = await hook.call(settings.options, request, hookBody(chat));
  } catch {
    throw new Refusal(failure(500, 'failed'));
  }
  return isRecord(options) && options['serverTools'] === false ? { serverTools: false } : {};
}

/** Ask the host's `context` hook for this turn's context text; a throw or an invalid answer is a host fault (500 `failed`). */
async function hostContext(settings: HandlerSettings, request: Request, chat: ChatRequest): Promise<string | undefined> {
  const hook = settings.options.context;
  if (!hook) return undefined;
  let text: unknown;
  try {
    text = await hook.call(settings.options, request, hookBody(chat));
  } catch {
    text = null;
  }
  if (text === undefined) return undefined;
  if (typeof text !== 'string' || new TextEncoder().encode(text).byteLength > MAX_HOST_CONTEXT_BYTES) throw new Refusal(failure(500, 'failed'));
  return text;
}

/**
 * `POST {base}/chat`: owner, bounded body, validation, then the rate limit (so an invalid request
 * never consumes a turn), the host hooks and the streamed turn. The limiter's `release` runs when
 * the stream ends, or at once when a later step refuses the request.
 */
export async function chatRoute(settings: HandlerSettings, request: Request): Promise<Response> {
  const owner = await identifyCaller(settings, request);
  const body = await readJsonBody(settings, request);
  const chat = await parseChatRequest(settings, body);
  const limit = await checkRateLimit(settings, request, 'chat');
  try {
    const options = await turnOptions(settings, request, chat);
    const context = await hostContext(settings, request, chat);
    return ndjsonResponse(turnStream(settings, request, chat, {
      ...(context === undefined ? {} : { context }),
      ...(limit.remaining === undefined ? {} : { turnsLeft: limit.remaining }),
      ...(owner === undefined ? {} : { owner }),
      ...(options.serverTools === false ? { serverTools: false } : {}),
      release: limit.release,
    }));
  } catch (error) {
    limit.release();
    throw error;
  }
}

/** Validate a tool's input the way `runTool` does, so a schema failure is a 400 instead of a tool result. */
function admits(tool: LiveTool, input: unknown): boolean {
  if (tool.validate) return tool.validate(input).ok;
  return validateSchema(input, tool.inputSchema as LyraGenSchema).ok;
}

/**
 * `POST {base}/tools` with `{ name, input }`: runs one configured host tool (never a dashboard tool,
 * never a model call). Answers `{ output }`, or `{ output, isError: true }` when the tool ran and
 * failed; an unknown tool is 404 and input failing the tool's schema is 400.
 */
export async function toolsRoute(settings: HandlerSettings, request: Request): Promise<Response> {
  const limit = await checkRateLimit(settings, request, 'tool');
  try {
    return await runDirect(settings, request);
  } finally {
    limit.release();
  }
}

/** Validate and run one direct tool call. */
async function runDirect(settings: HandlerSettings, request: Request): Promise<Response> {
  const body = await readJsonBody(settings, request);
  if (!isRecord(body) || typeof body['name'] !== 'string' || !('input' in body)) return failure(400, 'request');
  const tool = settings.tools.get(body['name']);
  if (!tool) return failure(404, 'request');
  if (!admits(tool, body['input'])) return failure(400, 'request');
  const result = await runTool(tool, body['input'], { signal: request.signal, conversation: [] }, settings.limits.toolTimeoutMs);
  return json(result.isError ? { output: result.output, isError: true } : { output: result.output });
}

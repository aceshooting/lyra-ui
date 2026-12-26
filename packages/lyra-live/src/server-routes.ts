/**
 * The model-facing routes: `POST {base}/chat` runs one stateless agent turn and streams its wire
 * events as NDJSON; `POST {base}/tools` runs one host tool directly, without a model. Both run
 * after the router's origin, authorize and identify gates.
 */
import { validateSchema } from '@aceshooting/lyra-gen/schema.js';
import type { LyraGenSchema } from '@aceshooting/lyra-gen/types.js';
import type { LiveOwner } from './history.js';
import { parseChatRequest, type ChatRequest } from './server-chat-request.js';
import { checkRateLimit, failure, isRecord, json, ndjsonResponse, ownerScope, readJsonBody, Refusal } from './server-http.js';
import type { HandlerSettings, LiveChatRequestBody, LiveTurnOptions } from './server-options.js';
import { turnStream } from './server-turn.js';
import { askHook, orAborted } from './time-limit.js';
import { admitForApproval, admitToolInput, fitToolOutput, runAdmittedTool, toolRequiresApproval, type LiveTool } from './tools.js';
import { utf8Bytes } from './utf8.js';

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

/** Ask the host's `turnOptions` hook for this turn's choices; a throw or timeout is a host fault (500 `failed`). */
async function turnOptions(settings: HandlerSettings, request: Request, chat: ChatRequest): Promise<LiveTurnOptions> {
  const hook = settings.options.turnOptions;
  if (!hook) return {};
  let options: unknown;
  try {
    options = await askHook(() => hook.call(settings.options, request, hookBody(chat)), request.signal);
  } catch {
    throw new Refusal(failure(500, 'failed'));
  }
  return isRecord(options) && options['serverTools'] === false ? { serverTools: false } : {};
}

/** Ask the host's `context` hook for this turn's context text; a throw, timeout or invalid answer is a host fault (500 `failed`). */
async function hostContext(settings: HandlerSettings, request: Request, chat: ChatRequest): Promise<string | undefined> {
  const hook = settings.options.context;
  if (!hook) return undefined;
  let text: unknown;
  try {
    text = await askHook(() => hook.call(settings.options, request, hookBody(chat)), request.signal);
  } catch {
    text = null;
  }
  if (text === undefined) return undefined;
  if (typeof text !== 'string' || utf8Bytes(text) > MAX_HOST_CONTEXT_BYTES) throw new Refusal(failure(500, 'failed'));
  return text;
}

/**
 * `POST {base}/chat`: bounded body, validation, then the rate limit (so an invalid request
 * never consumes a turn), the host hooks and the streamed turn. The limiter's `release` runs when
 * the stream ends, or at once when a later step refuses the request.
 */
export async function chatRoute(settings: HandlerSettings, request: Request, owner: LiveOwner | undefined): Promise<Response> {
  const scope = ownerScope(settings, owner);
  const body = await readJsonBody(settings, request);
  const chat = await parseChatRequest(settings, body, scope);
  const limit = await checkRateLimit(settings, request, 'chat');
  try {
    const options = await turnOptions(settings, request, chat);
    const context = await hostContext(settings, request, chat);
    return ndjsonResponse(turnStream(settings, request, chat, {
      ...(context === undefined ? {} : { context }),
      ...(limit.remaining === undefined ? {} : { turnsLeft: limit.remaining }),
      ...(owner === undefined ? {} : { owner }),
      ...(scope ? { scope } : {}),
      ...(options.serverTools === false ? { serverTools: false } : {}),
      release: limit.release,
    }));
  } catch (error) {
    limit.release();
    throw error;
  }
}

/** Validate a tool's input the way `runTool` does, so a schema failure is a 400 instead of a tool result. A check that throws is left to `runTool`, which reports it. */
function admits(tool: LiveTool, input: unknown): boolean {
  if (!tool.validate) return validateSchema(input, tool.inputSchema as LyraGenSchema).ok;
  try {
    return tool.validate(input).ok;
  } catch {
    return true;
  }
}

/**
 * `POST {base}/tools` with `{ name, input }`: runs one configured host tool (never a dashboard tool,
 * never a model call). Answers `{ output }`, or `{ output, isError: true }` when the tool ran and
 * failed; an unknown tool is 404 and input failing the tool's schema is 400.
 */
export async function toolsRoute(settings: HandlerSettings, request: Request, owner: LiveOwner | undefined): Promise<Response> {
  const limit = await checkRateLimit(settings, request, 'tool');
  try {
    return await runDirect(settings, request, owner);
  } finally {
    limit.release();
  }
}

/** Validate and run one direct tool call. */
async function runDirect(settings: HandlerSettings, request: Request, owner: LiveOwner | undefined): Promise<Response> {
  const body = await readJsonBody(settings, request);
  if (!isRecord(body) || typeof body['name'] !== 'string' || !Object.hasOwn(body, 'input')) return failure(400, 'request');
  const tool = settings.tools.get(body['name']);
  if (!tool) return failure(404, 'request');
  if (!admits(tool, body['input'])) return failure(400, 'request');
  const onError = (error: unknown) => settings.options.onToolError?.(error, tool.name);
  const admitted = (tool.requiresApproval === undefined ? admitToolInput : admitForApproval)(tool, body['input'], onError);
  if ('refused' in admitted) {
    const refused = fitToolOutput(admitted.refused, settings.limits.maxToolOutputBytes, onError);
    return json({ output: refused.output, isError: true });
  }
  if ('shown' in admitted) {
    const args = isRecord(admitted.shown) ? admitted.shown : {};
    if (toolRequiresApproval(tool, args)) {
      const approveHook = settings.options.approveTool;
      if (!approveHook || request.signal.aborted) return failure(403, 'forbidden');
      let approved = false;
      try {
        // A person may decide here, so only the caller leaving ends the wait, as in the chat loop.
        const decision = await orAborted(
          Promise.resolve(approveHook.call(settings.options, { callId: crypto.randomUUID(), name: tool.name, args }, request.signal)),
          request.signal,
        );
        approved = !request.signal.aborted && decision === true;
      } catch {
        approved = false;
      }
      if (!approved) return failure(403, 'forbidden');
    }
  }
  const context = { signal: request.signal, conversation: [], ...(owner === undefined ? {} : { owner }) };
  const outcome = await runAdmittedTool(tool, admitted.value, context, settings.limits.toolTimeoutMs, onError);
  if (outcome.timedOut) return failure(504, 'timeout');
  const result = fitToolOutput(outcome.result, settings.limits.maxToolOutputBytes, onError);
  return json(result.isError ? { output: result.output, isError: true } : { output: result.output });
}

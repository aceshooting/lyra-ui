/**
 * The model-facing routes: `POST {base}/chat` runs one stateless agent turn and streams its wire
 * events as NDJSON; `POST {base}/tools` runs one host tool directly, without a model. Both run
 * after the router's origin, authorize and identify gates.
 */
import type { LiveOwner } from './history.js';
import type { LiveRequestExtensions } from './request-extensions.js';
import { isConversationId, parseChatRequest, parseRequestContext, parseRequestLocale, type ChatRequest } from './server-chat-request.js';
import { claimConversation } from './conversation-claims.js';
import { checkRateLimit, failure, isRecord, json, ndjsonResponse, ownerScope, readJsonBody, Refusal, type RateLimitGrant } from './server-http.js';
import type { HandlerSettings, LiveChatRequestBody, LiveTurnOptions } from './server-options.js';
import { turnStream } from './server-turn.js';
import { askHook, orAborted } from './time-limit.js';
import { admitForApproval, admitToolInput, fitToolOutput, runAdmittedTool, toolRequiresApproval, type LiveToolContext } from './tools.js';
import type { JsonValue } from './types.js';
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
 * the stream ends, or at once when a later step refuses the request. A stateful conversation takes
 * one turn at a time: another one is 429 `rate-limited`.
 */
export async function chatRoute(settings: HandlerSettings, request: Request, owner: LiveOwner | undefined, extensions?: LiveRequestExtensions): Promise<Response> {
  const scope = ownerScope(settings, owner);
  const body = await readJsonBody(settings, request);
  const stateful = settings.options.transcripts !== undefined;
  const id = stateful && isRecord(body) && isConversationId(body['conversationId']) ? body['conversationId'] : undefined;
  // Before the transcript is loaded: a turn that still runs would save over what this one adds.
  let claim = id === undefined ? undefined : await claimConversation(settings, id, scope);
  let limit: RateLimitGrant | undefined;
  try {
    const chat = await parseChatRequest(settings, body, scope);
    if (stateful) claim ??= await claimConversation(settings, chat.conversationId, scope);
    limit = await checkRateLimit(settings, request, 'chat');
    const options = await turnOptions(settings, request, chat);
    const context = await hostContext(settings, request, chat);
    return ndjsonResponse(turnStream(settings, request, chat, {
      ...(context === undefined ? {} : { context }),
      ...(limit.remaining === undefined ? {} : { turnsLeft: limit.remaining }),
      ...(owner === undefined ? {} : { owner }),
      ...(extensions === undefined ? {} : { extensions }),
      ...(scope ? { scope } : {}),
      ...(options.serverTools === false ? { serverTools: false } : {}),
      ...(claim ? { claim } : {}),
      release: limit.release,
    }));
  } catch (error) {
    limit?.release();
    claim?.release();
    throw error;
  }
}

/**
 * `POST {base}/tools` with `{ name, input, locale?, context? }`: runs one configured host tool
 * (never a dashboard tool, never a model call). Answers `{ output }`, or `{ output, isError: true }`
 * when the tool ran and failed, a throwing `validate` included; an unknown tool is 404 and input
 * its check refuses is 400.
 */
export async function toolsRoute(settings: HandlerSettings, request: Request, owner: LiveOwner | undefined, extensions?: LiveRequestExtensions): Promise<Response> {
  const limit = await checkRateLimit(settings, request, 'tool');
  try {
    return await runDirect(settings, request, owner, extensions);
  } finally {
    limit.release();
  }
}

/** Validate and run one direct tool call. */
async function runDirect(settings: HandlerSettings, request: Request, owner: LiveOwner | undefined, extensions: LiveRequestExtensions | undefined): Promise<Response> {
  const body = await readJsonBody(settings, request);
  if (!isRecord(body) || typeof body['name'] !== 'string' || !Object.hasOwn(body, 'input')) return failure(400, 'request');
  const locale = parseRequestLocale(body['locale']);
  const requestContext = parseRequestContext(body['context'], settings.limits.maxContextBytes);
  const tool = settings.tools.get(body['name']);
  if (!tool) return failure(404, 'request');
  const onError = (error: unknown) => settings.options.onToolError?.(error, tool.name);
  const admitted = (tool.requiresApproval === undefined ? admitToolInput : admitForApproval)(tool, body['input'], onError);
  if ('refused' in admitted) {
    if (!admitted.failed) return failure(400, 'request');
    const refused = fitToolOutput(admitted.refused, settings.limits.maxDirectToolOutputBytes, onError);
    return json({ output: refused.output, isError: true });
  }
  if ('shown' in admitted) {
    const args = admitted.shown as JsonValue;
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
  const context: LiveToolContext = {
    signal: request.signal,
    conversation: [],
    direct: true,
    ...(owner === undefined ? {} : { owner }),
    ...(requestContext === undefined ? {} : { requestContext: structuredClone(requestContext) }),
    ...(locale === undefined ? {} : { locale }),
    ...(extensions === undefined ? {} : { extensions }),
  };
  const directTimeoutMs = settings.limits.directToolTimeoutMs ?? settings.limits.toolTimeoutMs;
  const outcome = await runAdmittedTool(tool, admitted.value, context, directTimeoutMs, onError);
  if (outcome.timedOut) return failure(504, 'timeout');
  const result = fitToolOutput(outcome.result, settings.limits.maxDirectToolOutputBytes, onError);
  return json(result.isError ? { output: result.output, isError: true } : { output: result.output });
}

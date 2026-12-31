/**
 * Validation of a `POST {base}/chat` body against the handler's bounds and configuration. Every
 * failure is a fixed `{ error }` response raised before any provider call; the one exception is the
 * view context, which is untrusted page state and is dropped (not refused) when it fails to parse.
 */
import { parseModelContext, toPromptText } from '@aceshooting/lyra-gen/model-context.js';
import type { LiveModelInfo } from './connector.js';
import type { LiveOwnerScope } from './history.js';
import { failure, isRecord, Refusal } from './server-http.js';
import { modelEfforts, providerModels, type HandlerSettings, type LiveTranscript, type ResolvedProvider } from './server-options.js';
import { askStore } from './time-limit.js';
import type { JsonValue, LiveEffort, LiveMessage, LivePart } from './types.js';
import { canonicalLocale, utf8Bytes } from './utf8.js';

/** A chat request that passed every check. */
export interface ChatRequest {
  provider: ResolvedProvider;
  model: string;
  effort?: LiveEffort;
  prompt: string;
  history: LiveMessage[];
  conversationId: string;
  /** Size of the smallest next request with the same members and no history. */
  envelopeBytes: number;
  /** Whether the request named no conversation, so `conversationId` was made here. */
  isNew: boolean;
  locale?: string;
  context?: JsonValue;
  /** The parsed view context as prompt text, when one was sent and parsed. */
  viewContext?: string;
  /** Revision of the current dashboard: the stateful transcript's, else the view context's when it names this handler's surface. */
  revision?: number;
  /** Efforts advertised for the selected model; empty when the model offers no effort picker. */
  offeredEfforts: readonly LiveEffort[];
}

const ID = /^[A-Za-z0-9_-]{8,64}$/u;
const MAX_LABEL = 200;
const MAX_CONTEXT_DEPTH = 64;
const MAX_VIEW_CONTEXT_BYTES = 6144;
const ROLES = new Set(['user', 'assistant', 'tool']);

const bad = (): never => {
  throw new Refusal(failure(400, 'request'));
};

function label(value: unknown): string {
  return typeof value === 'string' && value.length > 0 && value.length <= MAX_LABEL ? value : bad();
}

function part(value: unknown, role: LiveMessage['role']): LivePart {
  if (!isRecord(value)) return bad();
  switch (value['type']) {
    case 'text':
      return typeof value['text'] === 'string' ? { type: 'text', text: value['text'] } : bad();
    case 'tool-call':
      if (!('input' in value)) return bad();
      return { type: 'tool-call', id: label(value['id']), name: label(value['name']), input: value['input'] as JsonValue };
    case 'tool-result': {
      if (!('output' in value)) return bad();
      const isError = value['isError'];
      if (isError !== undefined && typeof isError !== 'boolean') return bad();
      return { type: 'tool-result', id: label(value['id']), name: label(value['name']), output: value['output'] as JsonValue, ...(isError ? { isError: true } : {}) };
    }
    case 'provider':
      // Only a model reply carries provider blocks; anywhere else one would reach the provider as the client's own content.
      if (role !== 'assistant' || !('block' in value)) return bad();
      return { type: 'provider', provider: label(value['provider']), block: value['block'] as JsonValue };
    default:
      return bad();
  }
}

/**
 * Rebuild the client's history from known members only. The body came from `JSON.parse`, so every
 * value is already plain JSON. A well-formed history over `maxMessages` is `conversation-full`, since
 * only a new conversation helps.
 */
function history(value: unknown, maxMessages: number): LiveMessage[] {
  if (value === undefined) return [];
  if (!Array.isArray(value)) return bad();
  const messages = value.map((message): LiveMessage => {
    if (!isRecord(message) || !ROLES.has(message['role'] as string) || !Array.isArray(message['parts'])) return bad();
    const role = message['role'] as LiveMessage['role'];
    return { role, parts: message['parts'].map(entry => part(entry, role)) };
  });
  if (messages.length > maxMessages) throw new Refusal(failure(400, 'conversation-full'));
  return messages;
}

function contextDepthOk(value: unknown, depth = 0): boolean {
  if (depth > MAX_CONTEXT_DEPTH) return false;
  if (Array.isArray(value)) return value.every(item => contextDepthOk(item, depth + 1));
  if (isRecord(value)) return Object.values(value).every(item => contextDepthOk(item, depth + 1));
  return true;
}

/** Validate and canonicalize an optional BCP 47 `locale` field from a `/chat` or `/tools` request body. */
export function parseRequestLocale(value: unknown): string | undefined {
  if (value === undefined) return undefined;
  return canonicalLocale(value) ?? bad();
}

/** Validate an optional `context` field from a `/chat` or `/tools` request body (depth <= 64, UTF-8 bytes <= `maxBytes`). */
export function parseRequestContext(value: unknown, maxBytes: number): JsonValue | undefined {
  if (value === undefined) return undefined;
  if (!contextDepthOk(value)) return bad();
  if (utf8Bytes(JSON.stringify(value)) > maxBytes) throw new Refusal(failure(413, 'context-too-large'));
  return value as JsonValue;
}

/** Parse the view context with lyra-gen; anything that fails is dropped. */
function viewContext(value: unknown, surfaceId: string): { text: string; revision?: number } | undefined {
  if (typeof value !== 'string' || utf8Bytes(value) > MAX_VIEW_CONTEXT_BYTES) return undefined;
  let raw: unknown;
  try {
    raw = JSON.parse(value);
  } catch {
    return undefined;
  }
  const parsed = parseModelContext(raw, { maxBytes: MAX_VIEW_CONTEXT_BYTES });
  if (!parsed.ok) return undefined;
  return { text: toPromptText(parsed.value), ...(parsed.value.surfaceId === surfaceId ? { revision: parsed.value.revision } : {}) };
}

async function allowedModel(provider: ResolvedProvider, id: string): Promise<LiveModelInfo> {
  let models: LiveModelInfo[];
  try {
    models = await providerModels(provider);
  } catch {
    throw new Refusal(failure(502, 'provider-unavailable'));
  }
  return models.find(model => model.id === id) ?? bad();
}

/** A stateful server's stored conversation: 404 `request` when unknown or outside the caller's scope, 500 `failed` when the store fails or takes too long. Stateless servers have none. */
async function transcript(settings: HandlerSettings, conversationId: string, scope: LiveOwnerScope | undefined): Promise<LiveTranscript | undefined> {
  const store = settings.options.transcripts;
  if (!store) return undefined;
  let found: LiveTranscript | undefined;
  try {
    found = await askStore(() => store.load(conversationId, scope));
  } catch {
    throw new Refusal(failure(500, 'failed'));
  }
  if (!found || !Array.isArray(found.history)) throw new Refusal(failure(404, 'request'));
  return found;
}

/** Whether `value` can name a conversation. */
export const isConversationId = (value: unknown): value is string => typeof value === 'string' && ID.test(value);

/** Validate a parsed chat body; throws a `Refusal` carrying the response for the first failure. */
export async function parseChatRequest(settings: HandlerSettings, body: unknown, scope?: LiveOwnerScope): Promise<ChatRequest> {
  if (!isRecord(body)) return bad();
  const providerId = label(body['provider'] === undefined ? settings.defaultProvider : body['provider']);
  const provider = settings.providers.get(providerId);
  if (!provider) return bad();
  const modelId = label(body['model']);
  const prompt = body['prompt'];
  if (typeof prompt !== 'string' || !prompt.trim() || prompt.length > settings.limits.maxPromptChars) return bad();
  const isNew = body['conversationId'] === undefined;
  const conversationId = isNew ? crypto.randomUUID() : body['conversationId'];
  if (!isConversationId(conversationId)) return bad();
  const stored = isNew ? undefined : await transcript(settings, conversationId, scope);
  // A stateful server owns the conversation, so a client-sent history is ignored there.
  const messages = settings.options.transcripts ? stored?.history ?? [] : history(body['history'], settings.limits.maxMessages);
  const tag = parseRequestLocale(body['locale']);
  const context = parseRequestContext(body['context'], settings.limits.maxContextBytes);
  const rawEffort = body['effort'];
  const model = await allowedModel(provider, modelId);
  const offeredEfforts = modelEfforts(provider, model);
  let effort: LiveEffort | undefined;
  if (rawEffort !== undefined) {
    if (!offeredEfforts.includes(rawEffort as LiveEffort)) return bad();
    effort = rawEffort as LiveEffort;
  } else if (provider.defaultEffort !== undefined && (offeredEfforts.length === 0 || offeredEfforts.includes(provider.defaultEffort))) {
    effort = provider.defaultEffort;
  }
  const view = viewContext(body['viewContext'], settings.surfaceId);
  const revision = settings.options.transcripts ? stored?.revision ?? 0 : view?.revision;
  return {
    provider,
    model: model.id,
    prompt,
    history: messages,
    conversationId,
    envelopeBytes: utf8Bytes(JSON.stringify({ ...body, prompt: '?', conversationId, history: [] })),
    isNew,
    offeredEfforts,
    ...(effort === undefined ? {} : { effort }),
    ...(tag === undefined ? {} : { locale: tag }),
    ...(context === undefined ? {} : { context }),
    ...(view ? { viewContext: view.text } : {}),
    ...(revision === undefined ? {} : { revision }),
  };
}

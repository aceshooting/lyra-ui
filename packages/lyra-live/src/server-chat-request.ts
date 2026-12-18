/**
 * Validation of a `POST {base}/chat` body against the handler's bounds and configuration. Every
 * failure is a fixed `{ error }` response raised before any provider call; the one exception is the
 * view context, which is untrusted page state and is dropped (not refused) when it fails to parse.
 */
import { parseModelContext, toPromptText } from '@aceshooting/lyra-gen/model-context.js';
import type { LiveModelInfo } from './connector.js';
import { failure, isRecord, Refusal } from './server-http.js';
import { modelEfforts, providerModels, type HandlerSettings, type LiveTranscript, type ResolvedProvider } from './server-options.js';
import type { JsonValue, LiveEffort, LiveMessage, LivePart } from './types.js';

/** A chat request that passed every check. */
export interface ChatRequest {
  provider: ResolvedProvider;
  model: string;
  effort?: LiveEffort;
  prompt: string;
  history: LiveMessage[];
  conversationId: string;
  locale?: string;
  context?: JsonValue;
  /** The parsed view context as prompt text, when one was sent and parsed. */
  viewContext?: string;
  /** Revision of the current dashboard: the stateful transcript's, else the view context's when it names this handler's surface. */
  revision?: number;
}

const ID = /^[A-Za-z0-9_-]{8,64}$/u;
const MAX_LABEL = 200;
const MAX_LOCALE = 35;
const MAX_VIEW_CONTEXT_BYTES = 6144;
const ROLES = new Set(['user', 'assistant', 'tool']);

const bad = (): never => {
  throw new Refusal(failure(400, 'request'));
};

function label(value: unknown): string {
  return typeof value === 'string' && value.length > 0 && value.length <= MAX_LABEL ? value : bad();
}

function part(value: unknown): LivePart {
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
      if (!('block' in value)) return bad();
      return { type: 'provider', provider: label(value['provider']), block: value['block'] as JsonValue };
    default:
      return bad();
  }
}

/** Rebuild the client's history from known members only. The body came from `JSON.parse`, so every value is already plain JSON. */
function history(value: unknown, maxMessages: number): LiveMessage[] {
  if (value === undefined) return [];
  if (!Array.isArray(value) || value.length > maxMessages) return bad();
  return value.map(message => {
    if (!isRecord(message) || !ROLES.has(message['role'] as string) || !Array.isArray(message['parts'])) return bad();
    return { role: message['role'] as LiveMessage['role'], parts: message['parts'].map(part) };
  });
}

function locale(value: unknown): string | undefined {
  if (value === undefined) return undefined;
  if (typeof value !== 'string' || value.length === 0 || value.length > MAX_LOCALE) return bad();
  try {
    return Intl.getCanonicalLocales(value)[0] ?? bad();
  } catch {
    return bad();
  }
}

/** Parse the view context with lyra-gen; anything that fails is dropped. */
function viewContext(value: unknown, surfaceId: string): { text: string; revision?: number } | undefined {
  if (typeof value !== 'string' || new TextEncoder().encode(value).byteLength > MAX_VIEW_CONTEXT_BYTES) return undefined;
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

/** A stateful server's stored conversation: 404 `request` when unknown, 500 `failed` when the store fails. Stateless servers have none. */
async function transcript(settings: HandlerSettings, conversationId: string): Promise<LiveTranscript | undefined> {
  const store = settings.options.transcripts;
  if (!store) return undefined;
  let found: LiveTranscript | undefined;
  try {
    found = await store.load(conversationId);
  } catch {
    throw new Refusal(failure(500, 'failed'));
  }
  if (!found || !Array.isArray(found.history)) throw new Refusal(failure(404, 'request'));
  return found;
}

/** Validate a parsed chat body; throws a `Refusal` carrying the response for the first failure. */
export async function parseChatRequest(settings: HandlerSettings, body: unknown): Promise<ChatRequest> {
  if (!isRecord(body)) return bad();
  const providerId = body['provider'] === undefined ? settings.defaultProvider : label(body['provider']);
  const provider = providerId === undefined ? undefined : settings.providers.get(providerId);
  if (!provider) return bad();
  const modelId = label(body['model']);
  const prompt = body['prompt'];
  if (typeof prompt !== 'string' || !prompt.trim() || prompt.length > settings.limits.maxPromptChars) return bad();
  const conversationId = body['conversationId'] === undefined ? crypto.randomUUID() : body['conversationId'];
  if (typeof conversationId !== 'string' || !ID.test(conversationId)) return bad();
  const stored = body['conversationId'] === undefined ? undefined : await transcript(settings, conversationId);
  // A stateful server owns the conversation, so a client-sent history is ignored there.
  const messages = settings.options.transcripts ? stored?.history ?? [] : history(body['history'], settings.limits.maxMessages);
  const tag = locale(body['locale']);
  const context = body['context'] as JsonValue | undefined;
  if (context !== undefined && new TextEncoder().encode(JSON.stringify(context)).byteLength > settings.limits.maxContextBytes) throw new Refusal(failure(413, 'context-too-large'));
  const effort = body['effort'];
  const model = await allowedModel(provider, modelId);
  if (effort !== undefined && !modelEfforts(provider, model).includes(effort as LiveEffort)) return bad();
  const view = viewContext(body['viewContext'], settings.surfaceId);
  const revision = settings.options.transcripts ? stored?.revision ?? 0 : view?.revision;
  return {
    provider,
    model: model.id,
    prompt,
    history: messages,
    conversationId,
    ...(effort === undefined ? {} : { effort: effort as LiveEffort }),
    ...(tag === undefined ? {} : { locale: tag }),
    ...(context === undefined ? {} : { context }),
    ...(view ? { viewContext: view.text } : {}),
    ...(revision === undefined ? {} : { revision }),
  };
}

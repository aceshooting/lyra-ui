/** Native, stateless OpenAI Responses requests. */
import type { LiveConnector, LiveModelInfo, LiveModelRequest } from './connector.js';
import { toOpenAiResponsesInput } from './openai-responses-items.js';
import { readResponses } from './openai-responses-stream.js';
import { isObject, listProviderModels, normalizeBaseUrl, providerStream, readBoundedText, type JsonObject } from './provider-http.js';
import type { JsonValue, LiveEffort, LiveErrorCode } from './types.js';

/** Options specific to the OpenAI preset. Other OpenAI-compatible presets always use Chat Completions. */
export interface OpenAiPresetOptions {
  /** Defaults to Responses on api.openai.com and Chat Completions on other hosts. */
  api?: 'responses' | 'chat-completions';
  /** Responses default when the turn omits effort. 'none' is sent only to models known to accept it. */
  reasoningEffort?: LiveEffort | 'none';
}

/** Options for a native Responses endpoint. */
export interface OpenAiResponsesOptions extends Pick<OpenAiPresetOptions, 'reasoningEffort'> {
  apiKey: string;
  /** API root, including the version. Defaults to https://api.openai.com/v1. */
  baseUrl?: string;
  fetch?: typeof fetch;
}

const levels: readonly LiveEffort[] = ['low', 'medium', 'high', 'xhigh', 'max'];
const latest = new Set([
  'gpt-5.6-terra', 'gpt-6-luna', 'gpt-6.1-terra', 'gpt-6.1-sol', 'gpt-6.2-sol', 'gpt-6.2-astra', 'gpt-6.3-astra',
]);
const acceptsNone = new Set([
  'gpt-5.1', 'gpt-5.2', 'gpt-5.4', 'gpt-5.4-mini', 'gpt-5.4-nano', 'gpt-5.5', 'gpt-5.6-terra', 'gpt-6-luna', 'gpt-6.1-terra',
]);

// Recognize dated snapshots, leaving unrelated aliases and gateway model names alone.
function family(model: string): string {
  return model.replace(/-\d{4}-\d{2}-\d{2}$/u, '');
}

function modelEfforts(model: string): LiveEffort[] | undefined {
  if (latest.has(model)) return [...levels];
  if (model === 'gpt-5-pro') return ['high'];
  if (['gpt-5', 'gpt-5-mini', 'gpt-5-nano', 'gpt-5.1'].includes(model)) return levels.slice(0, 3);
  if (['gpt-5.2-pro', 'gpt-5.4-pro', 'gpt-5.5-pro'].includes(model)) return levels.slice(1, 4);
  if (acceptsNone.has(model)) return levels.slice(0, 4);
  return;
}

function effort(model: string, value: OpenAiPresetOptions['reasoningEffort']): LiveEffort | 'none' | undefined {
  if (value === 'none') return acceptsNone.has(model) ? value : undefined;
  if (!value) return;
  const allowed = modelEfforts(model);
  if (!allowed) return value === 'max' ? 'xhigh' : value;
  if (allowed.includes(value)) return value;
  return levels.indexOf(value) < levels.indexOf(allowed[0]!) ? allowed[0] : allowed.at(-1);
}

const unrelated = /^(?:text|computer-use)-|(?:^|[-._:/])(?:audio|image|embeddings?|realtime|transcribe|transcription|tts|moderation|whisper|sora|dall|search|deep|diarize)(?:[-._:/]|$)/iu;
function modelInfo(entry: unknown, official: boolean): LiveModelInfo | undefined {
  if (!isObject(entry)) return;
  const id = entry['id'];
  if (typeof id !== 'string' || !id || (official && unrelated.test(id))) return;
  const capabilities = entry['capabilities'];
  if (isObject(capabilities) && capabilities['function_calling'] === false) return;
  const label = [entry['display_name'], entry['name']].find((s): s is string => typeof s === 'string' && !!s);
  const efforts = modelEfforts(family(id));
  return { id, label: label ?? id, ...(efforts ? { efforts } : {}) };
}

function requestBody(req: LiveModelRequest, official: boolean, defaultEffort: OpenAiPresetOptions['reasoningEffort']): JsonObject {
  const name = family(req.model);
  const body: JsonObject = {
    model: req.model, stream: true, store: false, include: ['reasoning.encrypted_content'],
    input: toOpenAiResponsesInput(req.system, req.messages, official && latest.has(name)),
    max_output_tokens: req.maxTokens,
  };
  const level = effort(name, req.effort ?? defaultEffort);
  if (level || req.reasoning) body['reasoning'] = { ...(level ? { effort: level } : {}), ...(req.reasoning ? { summary: 'auto' } : {}) };
  if (req.tools.length) {
    body['tools'] = [...req.tools].sort((a, b) => a.name < b.name ? -1 : a.name > b.name ? 1 : 0).map(tool => ({
      type: 'function', name: tool.name, description: tool.description,
      parameters: tool.inputSchema as JsonValue, strict: false,
    }));
  }
  return body;
}

async function refineStatus(response: Response, code: LiveErrorCode): Promise<LiveErrorCode> {
  if (response.status !== 400) return code;
  const text = await readBoundedText(response, 16_384);
  if (!text) return code;
  const data: unknown = JSON.parse(text);
  return isObject(data) && isObject(data['error']) && data['error']['code'] === 'context_length_exceeded' ? 'context-full' : code;
}

/**
 * Create a streaming OpenAI Responses connector. The transcript carries encrypted reasoning between
 * tool rounds, so the endpoint never needs to store a response or receive a previous response id.
 */
export function createOpenAiResponsesConnector(opts: OpenAiResponsesOptions): LiveConnector {
  if (typeof opts.apiKey !== 'string' || !opts.apiKey) throw new TypeError('createOpenAiResponsesConnector needs an apiKey.');
  if (opts.reasoningEffort !== undefined && opts.reasoningEffort !== 'none' && !levels.includes(opts.reasoningEffort)) {
    throw new TypeError('Unknown OpenAI reasoning effort.');
  }
  const base = normalizeBaseUrl(opts.baseUrl ?? 'https://api.openai.com/v1', 'createOpenAiResponsesConnector');
  const official = new URL(base).hostname === 'api.openai.com';
  const send = opts.fetch ?? ((input: RequestInfo | URL, init?: RequestInit) => fetch(input, init));
  const headers = { authorization: 'Bearer ' + opts.apiKey, 'content-type': 'application/json' };
  return {
    provider: 'openai',
    async listModels(signal) {
      return listProviderModels(send, base + '/models', headers, signal, entry => modelInfo(entry, official));
    },
    stream: providerStream(send, req => ({
      url: base + '/responses', headers, body: requestBody(req, official, opts.reasoningEffort),
    }), readResponses, refineStatus),
  };
}

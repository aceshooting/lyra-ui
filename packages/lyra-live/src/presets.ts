/**
 * Provider presets: the endpoint and request options each built-in provider accepts, and the
 * loopback check behind `dataLeavesHost`. Separate from the connectors so the browser transport
 * lists providers without loading them.
 */
import type { LiveRetryPolicy } from './connector.js';
import { normalizeBaseUrl } from './provider-http.js';

/** Built-in preset ids. */
export type LivePresetId =
  | 'anthropic'
  | 'openai'
  | 'mistral'
  | 'deepseek'
  | 'kimi'
  | 'ovh'
  | 'gemini'
  | 'gemini-openai'
  | 'ollama'
  | 'vllm'
  | 'custom';

/** Provider family. The OpenAI preset also supports the native Responses API. */
export type LiveProviderKind = 'anthropic' | 'openai-compatible' | 'gemini';

/**
 * One provider endpoint. `includeUsage`, `effortParam` and `maxTokensParam` apply to the
 * Chat Completions protocol only. `label` is the English display name (brand names stay as they are);
 * hosts localize any non-brand wording.
 */
export interface LiveProviderPreset {
  id: LivePresetId;
  label: string;
  /** API root; empty for `custom`, which needs a base URL at connect time. */
  baseUrl: string;
  kind: LiveProviderKind;
  includeUsage: boolean;
  effortParam: 'reasoning_effort' | null;
  maxTokensParam: 'max_completion_tokens' | 'max_tokens';
  /** Send `prompt_cache_key` when a request carries `promptCacheKey`. */
  promptCacheKey: boolean;
  /** Default retry policy applied by `createConnector` for this preset, if any. */
  retryPolicy?: LiveRetryPolicy;
  /** Where a user gets a key; empty when the server is the user's own. */
  keyUrl: string;
  /** A server the user runs (Ollama, vLLM, any custom endpoint): the key is optional. */
  selfHosted: boolean;
  /**
   * Whether questions and tool results leave the user's machine. False only for a self-hosted
   * preset whose base URL is a loopback host (`127.0.0.1`, `localhost`, `::1`); see
   * `resolvePreset` for a preset pointed at another host.
   */
  dataLeavesHost: boolean;
}

function preset(id: LivePresetId, label: string, baseUrl: string, kind: LiveProviderKind, rest: Partial<LiveProviderPreset> = {}): LiveProviderPreset {
  const selfHosted = rest.selfHosted ?? false;
  const value: LiveProviderPreset = {
    id,
    label,
    baseUrl,
    kind,
    includeUsage: false,
    effortParam: null,
    maxTokensParam: 'max_tokens',
    promptCacheKey: false,
    keyUrl: '',
    selfHosted,
    dataLeavesHost: !selfHosted || !isLoopbackUrl(baseUrl),
    ...rest,
  };
  return Object.freeze(value);
}

/**
 * The built-in presets. `custom` is any OpenAI-compatible endpoint (a hosted gateway or a local
 * model server) and has no base URL until one is given. For self-hosted servers: vLLM needs
 * `--enable-auto-tool-choice --tool-call-parser <parser>` for tool calls and `--allowed-origins`
 * for browser use; Ollama needs `OLLAMA_ORIGINS` to accept pages not served from localhost.
 */
export const providerPresets: Readonly<Record<LivePresetId, LiveProviderPreset>> = Object.freeze({
  anthropic: preset('anthropic', 'Anthropic', 'https://api.anthropic.com', 'anthropic', { keyUrl: 'https://console.anthropic.com/settings/keys' }),
  openai: preset('openai', 'OpenAI', 'https://api.openai.com/v1', 'openai-compatible', {
    includeUsage: true,
    effortParam: 'reasoning_effort',
    maxTokensParam: 'max_completion_tokens',
    keyUrl: 'https://platform.openai.com/api-keys',
  }),
  mistral: preset('mistral', 'Mistral AI', 'https://api.mistral.ai/v1', 'openai-compatible', {
    effortParam: 'reasoning_effort',
    promptCacheKey: true,
    retryPolicy: Object.freeze({ maxRetries: 2, downgradeEffortOnRetry: true }),
    keyUrl: 'https://console.mistral.ai/api-keys',
  }),
  deepseek: preset('deepseek', 'DeepSeek', 'https://api.deepseek.com', 'openai-compatible', {
    includeUsage: true,
    effortParam: 'reasoning_effort',
    keyUrl: 'https://platform.deepseek.com/api_keys',
  }),
  kimi: preset('kimi', 'Kimi', 'https://api.moonshot.ai/v1', 'openai-compatible', {
    includeUsage: true,
    effortParam: 'reasoning_effort',
    maxTokensParam: 'max_completion_tokens',
    keyUrl: 'https://platform.kimi.ai/console/api-keys',
  }),
  ovh: preset('ovh', 'OVHcloud AI Endpoints', 'https://oai.endpoints.kepler.ai.cloud.ovh.net/v1', 'openai-compatible', { keyUrl: 'https://endpoints.ai.cloud.ovh.net/' }),
  gemini: preset('gemini', 'Google Gemini', 'https://generativelanguage.googleapis.com/v1beta', 'gemini', { keyUrl: 'https://aistudio.google.com/apikey' }),
  'gemini-openai': preset('gemini-openai', 'Google Gemini (OpenAI-compatible)', 'https://generativelanguage.googleapis.com/v1beta/openai', 'openai-compatible', {
    includeUsage: true,
    effortParam: 'reasoning_effort',
    keyUrl: 'https://aistudio.google.com/apikey',
  }),
  ollama: preset('ollama', 'Ollama (local)', 'http://localhost:11434/v1', 'openai-compatible', { includeUsage: true, selfHosted: true }),
  vllm: preset('vllm', 'vLLM (local)', 'http://localhost:8000/v1', 'openai-compatible', { includeUsage: true, selfHosted: true }),
  custom: preset('custom', 'OpenAI-compatible', '', 'openai-compatible', { selfHosted: true }),
});

/** True only for an `http:`/`https:` URL whose host is `127.0.0.1`, `localhost` or `::1`. */
export function isLoopbackUrl(url: string): boolean {
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return false;
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return false;
  return parsed.hostname === '127.0.0.1' || parsed.hostname === 'localhost' || parsed.hostname === '[::1]';
}

function lookup(id: LivePresetId | LiveProviderPreset): LiveProviderPreset {
  if (typeof id !== 'string') return id;
  const found = Object.hasOwn(providerPresets, id) ? providerPresets[id] : undefined;
  if (!found) throw new TypeError('Unknown provider preset.');
  return found;
}

/**
 * A preset pointed at `baseUrl` (or its own), with `dataLeavesHost` recomputed: a self-hosted
 * preset on a non-loopback host (a remote Ollama, a LAN vLLM) sends data off the machine. A hosted
 * provider always does, even through a local proxy.
 */
export function resolvePreset(id: LivePresetId | LiveProviderPreset, baseUrl?: string): LiveProviderPreset {
  const base = lookup(id);
  const url = baseUrl === undefined ? base.baseUrl : normalizeBaseUrl(baseUrl, 'resolvePreset');
  return { ...base, baseUrl: url, dataLeavesHost: !base.selfHosted || !isLoopbackUrl(url) };
}

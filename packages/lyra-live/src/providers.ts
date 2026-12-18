/**
 * Provider presets and the one-call connector factory. A preset names an endpoint and the request
 * options its API accepts; `createConnector` turns a preset plus a key into a `LiveConnector`.
 * This module also re-exports every connector factory, so `@aceshooting/lyra-live/providers.js`
 * is the single entry point for provider I/O.
 */
import { createAnthropicConnector, type AnthropicConnectorOptions } from './anthropic.js';
import type { LiveConnector } from './connector.js';
import { createGeminiConnector } from './gemini.js';
import { createOpenAiCompatibleConnector } from './openai-compatible.js';
import { normalizeBaseUrl } from './provider-http.js';

export { createAnthropicConnector, toAnthropicMessages } from './anthropic.js';
export type { AnthropicConnectorOptions, AnthropicServerTool } from './anthropic.js';
export { createGeminiConnector, toGeminiContents } from './gemini.js';
export type { GeminiConnectorOptions } from './gemini.js';
export { createOpenAiCompatibleConnector, toOpenAiMessages } from './openai-compatible.js';
export type { OpenAiCompatibleOptions } from './openai-compatible.js';

/** Built-in preset ids. */
export type LivePresetId = 'anthropic' | 'openai' | 'mistral' | 'ovh' | 'gemini' | 'gemini-openai' | 'ollama' | 'vllm' | 'custom';

/** Which connector a preset builds. */
export type LiveProviderKind = 'anthropic' | 'openai-compatible' | 'gemini';

/**
 * One provider endpoint. `includeUsage`, `effortParam` and `maxTokensParam` apply to the
 * OpenAI-compatible kind only. `label` is the English display name (brand names stay as they are);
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
  mistral: preset('mistral', 'Mistral AI', 'https://api.mistral.ai/v1', 'openai-compatible', { keyUrl: 'https://console.mistral.ai/api-keys' }),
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

/** Options for `createConnector`. */
export interface CreateConnectorOptions {
  /** Required except for self-hosted presets, where an absent key omits the auth header. */
  apiKey?: string;
  /** The `anthropic-version` header value; required for the `anthropic` kind. */
  anthropicVersion?: string;
  /** Calling Anthropic from a page (adds its direct-browser-access header). */
  browser?: boolean;
  /** Overrides the preset's base URL; required for `custom`. */
  baseUrl?: string;
  /** Anthropic-kind extras passed to `createAnthropicConnector`: beta flags, extra body fields and provider-run server tools. Ignored by other kinds. */
  anthropic?: Pick<AnthropicConnectorOptions, 'betas' | 'extraBody' | 'serverTools'>;
  fetch?: typeof fetch;
}

/**
 * Build the connector a preset describes. The connector's `provider` is the preset id. Throws a
 * `TypeError` for a missing key (hosted presets), a missing `anthropicVersion`, a missing or
 * non-http base URL, or an unknown preset or kind.
 */
export function createConnector(id: LivePresetId | LiveProviderPreset, opts: CreateConnectorOptions): LiveConnector {
  const target = resolvePreset(id, opts.baseUrl);
  const apiKey = opts.apiKey ?? '';
  if (!apiKey && !target.selfHosted) throw new TypeError('createConnector needs an apiKey for this provider.');
  const fetchOpt = opts.fetch ? { fetch: opts.fetch } : {};
  switch (target.kind) {
    case 'anthropic':
      return createAnthropicConnector({ ...opts.anthropic, apiKey, version: opts.anthropicVersion ?? '', baseUrl: target.baseUrl, browser: opts.browser ?? false, ...fetchOpt });
    case 'gemini':
      return createGeminiConnector({ apiKey, baseUrl: target.baseUrl, ...fetchOpt });
    case 'openai-compatible':
      return createOpenAiCompatibleConnector({
        provider: target.id,
        apiKey,
        baseUrl: target.baseUrl,
        includeUsage: target.includeUsage,
        effortParam: target.effortParam,
        maxTokensParam: target.maxTokensParam,
        ...fetchOpt,
      });
    default:
      throw new TypeError('Unknown provider kind.');
  }
}

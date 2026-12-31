/**
 * Provider presets and the one-call connector factory. A preset names an endpoint and the request
 * options its API accepts; `createConnector` turns a preset plus a key into a `LiveConnector`.
 * This module also re-exports every connector factory, so `@aceshooting/lyra-live/providers.js`
 * is the single entry point for provider I/O.
 */
import { createAnthropicConnector, type AnthropicConnectorOptions } from './anthropic.js';
import type { LiveConnector, LiveRetryPolicy } from './connector.js';
import { createGeminiConnector } from './gemini.js';
import { createOpenAiCompatibleConnector, type OpenAiCompatibleOptions } from './openai-compatible.js';
import { createOpenAiResponsesConnector, type OpenAiPresetOptions } from './openai-responses.js';
import { resolvePreset, type LivePresetId, type LiveProviderPreset } from './presets.js';

export type { LiveRetryPolicy };
export { createAnthropicConnector, toAnthropicMessages } from './anthropic.js';
export type { AnthropicConnectorOptions, AnthropicServerTool } from './anthropic.js';
export { createGeminiConnector, toGeminiContents } from './gemini.js';
export type { GeminiConnectorOptions } from './gemini.js';
export { createOpenAiCompatibleConnector, toOpenAiMessages } from './openai-compatible.js';
export type { OpenAiCompatibleOptions } from './openai-compatible.js';
export { createOpenAiResponsesConnector } from './openai-responses.js';
export type { OpenAiPresetOptions, OpenAiResponsesOptions } from './openai-responses.js';
export { toOpenAiResponsesInput } from './openai-responses-items.js';
export { isLoopbackUrl, providerPresets, resolvePreset } from './presets.js';
export type { LivePresetId, LiveProviderKind, LiveProviderPreset } from './presets.js';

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
  /** Anthropic-kind extras passed to `createAnthropicConnector`: beta flags, extra body fields, provider-run server tools and retries. Ignored by other kinds. */
  anthropic?: Pick<AnthropicConnectorOptions, 'betas' | 'extraBody' | 'serverTools' | 'retryPolicy'>;
  /** Protocol and default Responses effort for the OpenAI preset only. */
  openai?: OpenAiPresetOptions;
  /** Chat Completions extras for OpenAI-compatible presets: default reasoning effort, prompt cache key and retries. */
  chatCompletions?: Pick<OpenAiCompatibleOptions, 'defaultReasoningEffort' | 'promptCacheKey' | 'retryPolicy'>;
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
      if (target.id === 'openai') {
        const api = opts.openai?.api ?? (new URL(target.baseUrl).hostname === 'api.openai.com' ? 'responses' : 'chat-completions');
        if (api === 'responses') {
          return createOpenAiResponsesConnector({ apiKey, baseUrl: target.baseUrl, reasoningEffort: opts.openai?.reasoningEffort, ...fetchOpt });
        }
        if (api !== 'chat-completions') throw new TypeError('Unknown OpenAI API.');
      }
      const retryPolicy = opts.chatCompletions?.retryPolicy ?? target.retryPolicy;
      return createOpenAiCompatibleConnector({
        provider: target.id,
        apiKey,
        baseUrl: target.baseUrl,
        includeUsage: target.includeUsage,
        effortParam: target.effortParam,
        maxTokensParam: target.maxTokensParam,
        promptCacheKey: opts.chatCompletions?.promptCacheKey ?? target.promptCacheKey,
        ...(opts.chatCompletions?.defaultReasoningEffort === undefined ? {} : { defaultReasoningEffort: opts.chatCompletions.defaultReasoningEffort }),
        ...(retryPolicy === undefined ? {} : { retryPolicy }),
        ...fetchOpt,
      });
    default:
      throw new TypeError('Unknown provider kind.');
  }
}

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { collect, failure, fakeFetch, fixture, headerNames, jsonResponse, request, sentBody, sseResponse, type Captured } from '../test/provider-fetch.js';
import { createConnector, isLoopbackUrl, providerPresets, resolvePreset, type LivePresetId, type LiveProviderPreset } from './providers.js';

const KEY = 'sk-fixture-key-0004';

test('presets carry the documented endpoints, kinds and request options', () => {
  const ids: LivePresetId[] = ['anthropic', 'openai', 'mistral', 'deepseek', 'kimi', 'ovh', 'gemini', 'gemini-openai', 'ollama', 'vllm', 'custom'];
  assert.deepEqual(Object.keys(providerPresets).sort(), [...ids].sort());
  for (const id of ids) assert.equal(providerPresets[id].id, id);
  const pick = (id: LivePresetId) => {
    const { baseUrl, kind, includeUsage, effortParam, maxTokensParam, selfHosted, dataLeavesHost } = providerPresets[id];
    return { baseUrl, kind, includeUsage, effortParam, maxTokensParam, selfHosted, dataLeavesHost };
  };
  assert.deepEqual(pick('openai'), { baseUrl: 'https://api.openai.com/v1', kind: 'openai-compatible', includeUsage: true, effortParam: 'reasoning_effort', maxTokensParam: 'max_completion_tokens', selfHosted: false, dataLeavesHost: true });
  assert.deepEqual(pick('mistral'), { baseUrl: 'https://api.mistral.ai/v1', kind: 'openai-compatible', includeUsage: false, effortParam: 'reasoning_effort', maxTokensParam: 'max_tokens', selfHosted: false, dataLeavesHost: true });
  assert.deepEqual(pick('deepseek'), { baseUrl: 'https://api.deepseek.com', kind: 'openai-compatible', includeUsage: true, effortParam: 'reasoning_effort', maxTokensParam: 'max_tokens', selfHosted: false, dataLeavesHost: true });
  assert.deepEqual(pick('kimi'), { baseUrl: 'https://api.moonshot.ai/v1', kind: 'openai-compatible', includeUsage: true, effortParam: 'reasoning_effort', maxTokensParam: 'max_completion_tokens', selfHosted: false, dataLeavesHost: true });
  assert.equal(providerPresets.deepseek.label, 'DeepSeek');
  assert.equal(providerPresets.deepseek.keyUrl, 'https://platform.deepseek.com/api_keys');
  assert.equal(providerPresets.deepseek.promptCacheKey, false);
  assert.equal(providerPresets.deepseek.retryPolicy, undefined);
  assert.equal(providerPresets.kimi.label, 'Kimi');
  assert.equal(providerPresets.kimi.keyUrl, 'https://platform.kimi.ai/console/api-keys');
  assert.equal(providerPresets.kimi.promptCacheKey, false);
  assert.equal(providerPresets.kimi.retryPolicy, undefined);
  assert.equal(providerPresets.mistral.promptCacheKey, true);
  assert.deepEqual(providerPresets.mistral.retryPolicy, { maxRetries: 2, downgradeEffortOnRetry: true });
  assert.equal(providerPresets.openai.promptCacheKey, false);
  assert.equal(providerPresets.ovh.promptCacheKey, false);
  assert.deepEqual(pick('ovh'), { baseUrl: 'https://oai.endpoints.kepler.ai.cloud.ovh.net/v1', kind: 'openai-compatible', includeUsage: false, effortParam: null, maxTokensParam: 'max_tokens', selfHosted: false, dataLeavesHost: true });
  assert.deepEqual(pick('gemini-openai'), { baseUrl: 'https://generativelanguage.googleapis.com/v1beta/openai', kind: 'openai-compatible', includeUsage: true, effortParam: 'reasoning_effort', maxTokensParam: 'max_tokens', selfHosted: false, dataLeavesHost: true });
  assert.equal(providerPresets.gemini.kind, 'gemini');
  assert.equal(providerPresets.gemini.baseUrl, 'https://generativelanguage.googleapis.com/v1beta');
  assert.equal(providerPresets.anthropic.kind, 'anthropic');
  assert.equal(providerPresets.anthropic.baseUrl, 'https://api.anthropic.com');
  assert.deepEqual(pick('ollama'), { baseUrl: 'http://localhost:11434/v1', kind: 'openai-compatible', includeUsage: true, effortParam: null, maxTokensParam: 'max_tokens', selfHosted: true, dataLeavesHost: false });
  assert.deepEqual(pick('vllm'), { baseUrl: 'http://localhost:8000/v1', kind: 'openai-compatible', includeUsage: true, effortParam: null, maxTokensParam: 'max_tokens', selfHosted: true, dataLeavesHost: false });
  assert.deepEqual(pick('custom'), { baseUrl: '', kind: 'openai-compatible', includeUsage: false, effortParam: null, maxTokensParam: 'max_tokens', selfHosted: true, dataLeavesHost: true });
  assert.equal(providerPresets.ollama.label, 'Ollama (local)');
  assert.equal(providerPresets.vllm.label, 'vLLM (local)');
  assert.equal(Object.isFrozen(providerPresets) && Object.isFrozen(providerPresets.openai), true);
});

test('only the loopback hosts count as local', () => {
  for (const url of ['http://127.0.0.1:8080/v1', 'http://localhost:11434/v1', 'http://[::1]:8000/v1', 'https://LOCALHOST/v1']) assert.equal(isLoopbackUrl(url), true, url);
  for (const url of ['http://gpu.lan:11434/v1', 'http://localhost.example/v1', 'http://127.0.0.2/v1', 'http://10.0.0.5/v1', 'not a url', '', 'file:///localhost']) assert.equal(isLoopbackUrl(url), false, url);
});

test('resolvePreset recomputes dataLeavesHost from the base URL for self-hosted presets only', () => {
  assert.equal(resolvePreset('ollama').dataLeavesHost, false);
  const remote = resolvePreset('ollama', 'http://gpu.lan:11434/v1/');
  assert.equal(remote.baseUrl, 'http://gpu.lan:11434/v1');
  assert.equal(remote.dataLeavesHost, true);
  assert.equal(resolvePreset('vllm', 'http://[::1]:8000/v1').dataLeavesHost, false);
  assert.equal(resolvePreset('custom').dataLeavesHost, true);
  assert.equal(resolvePreset('custom', 'http://127.0.0.1:8080/v1').dataLeavesHost, false);
  assert.equal(resolvePreset('custom', 'https://llm.example/v1').dataLeavesHost, true);
  assert.equal(resolvePreset('openai', 'http://localhost:9999/v1').dataLeavesHost, true);
  assert.equal(resolvePreset('deepseek', 'http://localhost:9999/v1').dataLeavesHost, true);
  assert.equal(resolvePreset('kimi', 'https://api.moonshot.cn/v1/').baseUrl, 'https://api.moonshot.cn/v1');
  assert.equal(resolvePreset('kimi', 'http://localhost:9999/v1').dataLeavesHost, true);
  assert.equal(providerPresets.ollama.baseUrl, 'http://localhost:11434/v1');
});

test('createConnector builds each kind against the preset endpoint with the preset options', async () => {
  const openai: Captured[] = [];
  const oa = createConnector('openai', { apiKey: KEY, openai: { api: 'chat-completions' }, fetch: fakeFetch(() => sseResponse(fixture('openai-tool')), openai) });
  assert.equal(oa.provider, 'openai');
  await collect(oa.stream(request({ effort: 'low' }), new AbortController().signal));
  assert.equal(openai[0]?.url, 'https://api.openai.com/v1/chat/completions');
  assert.deepEqual(sentBody(openai)['stream_options'], { include_usage: true });
  assert.equal(sentBody(openai)['reasoning_effort'], 'low');
  assert.equal(sentBody(openai)['max_completion_tokens'], 1000);

  const compat: Captured[] = [];
  const gc = createConnector('gemini-openai', { apiKey: KEY, fetch: fakeFetch(() => sseResponse(fixture('gemini-openai-parallel')), compat) });
  assert.equal(gc.provider, 'gemini-openai');
  await collect(gc.stream(request(), new AbortController().signal));
  assert.equal(compat[0]?.url, 'https://generativelanguage.googleapis.com/v1beta/openai/chat/completions');
  assert.deepEqual(headerNames(compat), ['authorization', 'content-type']);

  const deepseek: Captured[] = [];
  const ds = createConnector('deepseek', {
    apiKey: KEY,
    fetch: fakeFetch(call => (call === 0 ? jsonResponse({ data: [{ id: 'deepseek-flash' }] }) : sseResponse(fixture('deepseek-tool'))), deepseek),
  });
  assert.equal(ds.provider, 'deepseek');
  assert.deepEqual(await ds.listModels?.(new AbortController().signal), [{ id: 'deepseek-flash', label: 'deepseek-flash' }]);
  await collect(ds.stream(request({ model: 'deepseek-flash', effort: 'max' }), new AbortController().signal));
  assert.equal(deepseek[0]?.url, 'https://api.deepseek.com/models');
  assert.equal(deepseek[1]?.url, 'https://api.deepseek.com/chat/completions');
  assert.deepEqual(headerNames(deepseek, 1), ['authorization', 'content-type']);
  assert.deepEqual(sentBody(deepseek, 1)['stream_options'], { include_usage: true });
  assert.equal(sentBody(deepseek, 1)['max_tokens'], 1000);
  assert.equal('max_completion_tokens' in sentBody(deepseek, 1), false);
  assert.equal(sentBody(deepseek, 1)['reasoning_effort'], 'high');

  const kimi: Captured[] = [];
  const km = createConnector('kimi', {
    apiKey: KEY,
    fetch: fakeFetch(call => (call === 0 ? jsonResponse({ data: [{ id: 'kimi-k3' }] }) : sseResponse(fixture('kimi-tool'))), kimi),
  });
  assert.equal(km.provider, 'kimi');
  assert.deepEqual(await km.listModels?.(new AbortController().signal), [{ id: 'kimi-k3', label: 'kimi-k3' }]);
  await collect(km.stream(request({ model: 'kimi-k3' }), new AbortController().signal));
  await collect(km.stream(request({ model: 'kimi-k3', effort: 'high' }), new AbortController().signal));
  assert.equal(kimi[0]?.url, 'https://api.moonshot.ai/v1/models');
  assert.equal(kimi[1]?.url, 'https://api.moonshot.ai/v1/chat/completions');
  assert.deepEqual(headerNames(kimi, 1), ['authorization', 'content-type']);
  assert.deepEqual(sentBody(kimi, 1)['stream_options'], { include_usage: true });
  assert.equal(sentBody(kimi, 1)['max_completion_tokens'], 1000);
  assert.equal('max_tokens' in sentBody(kimi, 1), false);
  assert.equal('reasoning_effort' in sentBody(kimi, 1), false);
  assert.equal(sentBody(kimi, 2)['reasoning_effort'], 'high');

  const kimiCn: Captured[] = [];
  const kmCn = createConnector('kimi', { apiKey: KEY, baseUrl: 'https://api.moonshot.cn/v1', fetch: fakeFetch(() => sseResponse(fixture('kimi-tool')), kimiCn) });
  await collect(kmCn.stream(request({ model: 'kimi-k3' }), new AbortController().signal));
  assert.equal(kimiCn[0]?.url, 'https://api.moonshot.cn/v1/chat/completions');

  const native: Captured[] = [];
  const gn = createConnector('gemini', { apiKey: KEY, fetch: fakeFetch(() => sseResponse(fixture('gemini-native-text')), native) });
  assert.equal(gn.provider, 'gemini');
  await collect(gn.stream(request(), new AbortController().signal));
  assert.equal(native[0]?.url, 'https://generativelanguage.googleapis.com/v1beta/models/model-a:streamGenerateContent?alt=sse');

  const anthropic: Captured[] = [];
  const an = createConnector('anthropic', { apiKey: KEY, anthropicVersion: 'version-fixture', browser: true, fetch: fakeFetch(() => sseResponse(fixture('anthropic-text')), anthropic) });
  assert.equal(an.provider, 'anthropic');
  await collect(an.stream(request(), new AbortController().signal));
  assert.deepEqual(headerNames(anthropic), ['anthropic-dangerous-direct-browser-access', 'anthropic-version', 'content-type', 'x-api-key']);
  assert.throws(() => createConnector('anthropic', { apiKey: KEY }), TypeError);
});

test('self-hosted presets take an optional key and an overridable base URL; cloud presets require a key', async () => {
  const ollama: Captured[] = [];
  await collect(createConnector('ollama', { fetch: fakeFetch(() => sseResponse(fixture('ollama-tool')), ollama) }).stream(request(), new AbortController().signal));
  assert.equal(ollama[0]?.url, 'http://localhost:11434/v1/chat/completions');
  assert.deepEqual(headerNames(ollama), ['content-type']);
  assert.deepEqual(sentBody(ollama)['stream_options'], { include_usage: true });

  const vllm: Captured[] = [];
  await collect(createConnector('vllm', { apiKey: KEY, baseUrl: 'http://gpu.lan:8000/v1', fetch: fakeFetch(() => sseResponse(fixture('vllm-tool')), vllm) }).stream(request(), new AbortController().signal));
  assert.equal(vllm[0]?.url, 'http://gpu.lan:8000/v1/chat/completions');
  assert.deepEqual(headerNames(vllm), ['authorization', 'content-type']);

  const custom: Captured[] = [];
  const cu = createConnector('custom', { baseUrl: 'http://127.0.0.1:8080/v1', fetch: fakeFetch(() => sseResponse(fixture('ovh-tool')), custom) });
  assert.equal(cu.provider, 'custom');
  await collect(cu.stream(request(), new AbortController().signal));
  assert.equal(custom[0]?.url, 'http://127.0.0.1:8080/v1/chat/completions');
  assert.equal('stream_options' in sentBody(custom), false);

  assert.throws(() => createConnector('custom', { apiKey: KEY }), TypeError);
  for (const id of ['openai', 'mistral', 'deepseek', 'kimi', 'ovh', 'gemini', 'gemini-openai'] as const) assert.throws(() => createConnector(id, {}), TypeError, id);
});

test('a local server without tool calling enabled answers 400, which is provider-rejected with no body leak', async () => {
  const body = '{"object":"error","message":"fixture-provider-body-detail: auto tool choice requires --enable-auto-tool-choice","code":400}';
  for (const id of ['ollama', 'vllm', 'custom'] as const) {
    const run = createConnector(id, { baseUrl: 'http://localhost:8000/v1', fetch: fakeFetch(() => new Response(body, { status: 400 })) });
    const error = await failure(() => collect(run.stream(request({ tools: [{ name: 'noop', description: 'N', inputSchema: { type: 'object', properties: {} } }] }), new AbortController().signal)));
    assert.equal(error.code, 'provider-rejected');
    assert.equal(error.status, 400);
    assert.equal(error.message.includes('fixture-provider-body-detail'), false);
  }
});

test('createConnector accepts a preset object and rejects an unknown kind', async () => {
  const mine: LiveProviderPreset = { ...providerPresets.custom, id: 'custom', label: 'Lab', baseUrl: 'https://lab.example/v1', includeUsage: true };
  const captured: Captured[] = [];
  await collect(createConnector(mine, { apiKey: KEY, fetch: fakeFetch(() => sseResponse(fixture('openai-tool')), captured) }).stream(request(), new AbortController().signal));
  assert.equal(captured[0]?.url, 'https://lab.example/v1/chat/completions');
  assert.deepEqual(sentBody(captured)['stream_options'], { include_usage: true });
  const broken = { ...providerPresets.openai, kind: 'other' } as unknown as LiveProviderPreset;
  assert.throws(() => createConnector(broken, { apiKey: KEY }), TypeError);
  assert.throws(() => createConnector('nope' as LivePresetId, { apiKey: KEY }), TypeError);
});

test('createConnector forwards the anthropic betas, extraBody, serverTools and retryPolicy, plus chatCompletions options', async () => {
  const captured: Captured[] = [];
  const an = createConnector('anthropic', {
    apiKey: KEY,
    anthropicVersion: 'version-fixture',
    anthropic: { betas: ['beta-one'], extraBody: () => ({ fallbacks: 'default' }), serverTools: { webSearch: { type: 'web_search_v-fixture' } }, retryPolicy: { maxRetries: 1, baseDelayMs: 10, maxDelayMs: 20 } },
    fetch: fakeFetch(call => (call === 0 ? new Response('busy', { status: 529, headers: { 'retry-after': '0' } }) : sseResponse(fixture('anthropic-text'))), captured),
  });
  await collect(an.stream(request(), new AbortController().signal));
  assert.equal(captured.length, 2);
  assert.equal((captured[0]?.init.headers as Record<string, string>)['anthropic-beta'], 'beta-one');
  const body = sentBody(captured);
  assert.equal(body['fallbacks'], 'default');
  assert.deepEqual(body['tools'], [{ type: 'web_search_v-fixture', name: 'web_search', allowed_callers: ['direct'] }]);

  const mistralCaptured: Captured[] = [];
  const mistral = createConnector('mistral', {
    apiKey: KEY,
    chatCompletions: { defaultReasoningEffort: 'high', promptCacheKey: false, retryPolicy: { maxRetries: 1, baseDelayMs: 10, maxDelayMs: 20 } },
    fetch: fakeFetch(call => (call === 0 ? new Response('busy', { status: 429, headers: { 'retry-after': '0' } }) : sseResponse(fixture('mistral-tool'))), mistralCaptured),
  });
  await collect(mistral.stream(request({ model: 'mistral-large-4-0', promptCacheKey: 'conv-12345678' }), new AbortController().signal));
  assert.equal(mistralCaptured.length, 2);
  assert.equal(sentBody(mistralCaptured)['reasoning_effort'], 'high');
  assert.equal('prompt_cache_key' in sentBody(mistralCaptured), false);

  // Mistral preset defaults (without chatCompletions overrides) apply preset promptCacheKey and retryPolicy.
  const mistralDefaults: Captured[] = [];
  const mistralDefaultConn = createConnector('mistral', {
    apiKey: KEY,
    fetch: fakeFetch(() => sseResponse(fixture('mistral-tool')), mistralDefaults),
  });
  await collect(mistralDefaultConn.stream(request({ model: 'mistral-large-4-0', promptCacheKey: 'conv-87654321' }), new AbortController().signal));
  assert.equal(sentBody(mistralDefaults)['prompt_cache_key'], 'conv-87654321');
});

test('all connectors disable redirects and omit credentials, reject redirects, and forbid URL credentials/query/fragment', async () => {
  const openaiCaptured: Captured[] = [];
  const oa = createConnector('openai', { apiKey: KEY, openai: { api: 'chat-completions' }, fetch: fakeFetch(() => sseResponse(fixture('openai-tool')), openaiCaptured) });
  await collect(oa.stream(request(), new AbortController().signal));
  assert.equal(openaiCaptured[0]?.init.redirect, 'manual');
  assert.equal(openaiCaptured[0]?.init.credentials, 'omit');

  const geminiCaptured: Captured[] = [];
  const gn = createConnector('gemini', { apiKey: KEY, fetch: fakeFetch(() => sseResponse(fixture('gemini-native-text')), geminiCaptured) });
  await collect(gn.stream(request(), new AbortController().signal));
  assert.equal(geminiCaptured[0]?.init.redirect, 'manual');
  assert.equal(geminiCaptured[0]?.init.credentials, 'omit');

  const anthropicCaptured: Captured[] = [];
  const an = createConnector('anthropic', { apiKey: KEY, anthropicVersion: 'version-fixture', fetch: fakeFetch(() => sseResponse(fixture('anthropic-text')), anthropicCaptured) });
  await collect(an.stream(request(), new AbortController().signal));
  assert.equal(anthropicCaptured[0]?.init.redirect, 'manual');
  assert.equal(anthropicCaptured[0]?.init.credentials, 'omit');

  // Edge runtimes throw on `redirect: 'error'`; a turn completes there, and a redirect is refused unfollowed.
  const edge = (response: () => Response, urls: string[]) => (async (url: string | URL | Request, init?: RequestInit) => {
    if (init?.redirect === 'error') throw new TypeError('Invalid redirect value, must be one of "follow" or "manual".');
    urls.push(String(url));
    return response();
  }) as typeof fetch;
  const connector = (response: () => Response, urls: string[]) => createConnector('anthropic', { apiKey: KEY, anthropicVersion: 'version-fixture', fetch: edge(response, urls) });
  assert.ok((await collect(connector(() => sseResponse(fixture('anthropic-text')), []).stream(request(), new AbortController().signal))).length > 0);
  const asked: string[] = [];
  const redirected = connector(() => new Response(null, { status: 302, headers: { location: 'https://elsewhere.example/' } }), asked);
  const err = await failure(() => collect(redirected.stream(request(), new AbortController().signal)));
  assert.equal(err.code, 'provider-rejected');
  assert.equal(err.status, 302);
  assert.equal(asked.length, 1);
  // A browser hides the redirect behind an opaque answer with status 0, which is no status to report.
  const opaque = await failure(() => collect(connector(() => Response.error(), []).stream(request(), new AbortController().signal)));
  assert.equal(opaque.code, 'provider-rejected');
  assert.equal(opaque.status, undefined);

  // Base URLs with embedded credentials, query strings, or fragments are rejected across all connector kinds.
  const badUrls = [
    'https://user:pass@api.example/v1',
    'https://user@api.example/v1',
    'https://api.example/v1?x=1',
    'https://api.example/v1#frag',
    'https://api.example/v1?',
    'https://api.example/v1#',
  ];
  for (const baseUrl of badUrls) {
    assert.throws(() => createConnector('openai', { apiKey: KEY, baseUrl }), TypeError, `openai ${baseUrl}`);
    assert.throws(() => createConnector('gemini', { apiKey: KEY, baseUrl }), TypeError, `gemini ${baseUrl}`);
    assert.throws(() => createConnector('anthropic', { apiKey: KEY, anthropicVersion: 'v1', baseUrl }), TypeError, `anthropic ${baseUrl}`);
  }
});

import { elementUpdated, expect, fixture, html } from '@open-wc/testing';
import { liveDashboardCatalog } from '@aceshooting/lyra-gen/catalog.js';
import { createConnector } from '@aceshooting/lyra-live/providers.js';
import type { LivePresetId } from '@aceshooting/lyra-live/providers.js';
import { createLiveChatHandler } from '@aceshooting/lyra-live/server.js';
import { anthropicTextStream, fakeProviderFetch, geminiTextStream, openAiTextStream, type RecordedRequest } from '@aceshooting/lyra-live/testing.js';
import type { LyraLiveChatElement } from '@aceshooting/lyra-live/live-chat.js';
import '@aceshooting/lyra-live/live-chat.js';
import { loadDeferredParts, sendAndWait, textStream, transcript, waitFor } from './fake-transport.js';

// Stand-in providers: real connectors and the real server handler, with a fake provider fetch and fake keys.
const KEY = 'stand-in-key-not-real';
const BASE = '/api/assistant';
const HOSTED: readonly { id: LivePresetId; origin: string; label: string; stream(text: string): string }[] = [
  { id: 'anthropic', origin: 'https://api.anthropic.com', label: 'Anthropic', stream: anthropicTextStream },
  { id: 'openai', origin: 'https://api.openai.com', label: 'OpenAI', stream: textStream },
  { id: 'mistral', origin: 'https://api.mistral.ai', label: 'Mistral AI', stream: openAiTextStream },
  { id: 'deepseek', origin: 'https://api.deepseek.com', label: 'DeepSeek', stream: openAiTextStream },
  { id: 'kimi', origin: 'https://api.moonshot.ai', label: 'Kimi', stream: openAiTextStream },
  { id: 'gemini', origin: 'https://generativelanguage.googleapis.com', label: 'Google Gemini', stream: geminiTextStream },
];

function hostedServer() {
  const requests: RecordedRequest[] = [];
  const providerFetch = fakeProviderFetch(Object.fromEntries(HOSTED.map(p => [p.origin, p.stream(`Answer from ${p.label}.`)])), requests);
  const handler = createLiveChatHandler({
    basePath: BASE,
    providers: Object.fromEntries(HOSTED.map(p => [p.id, {
      connector: createConnector(p.id, { apiKey: KEY, fetch: providerFetch, anthropicVersion: '2023-06-01' }),
      preset: p.id,
      models: [{ id: `${p.id}-model`, label: `${p.label} model` }],
    }])),
    catalog: liveDashboardCatalog,
    authorize: async () => true,
  });
  const fetchFn = (async (input: RequestInfo | URL, init?: RequestInit) => handler(new Request(new URL(String(input), location.href), init))) as typeof fetch;
  return { fetchFn, requests };
}

describe('lr-live-chat hosted providers (stand-ins)', () => {
  before(loadDeferredParts);

  it('lists every server-configured provider in the composer picker and streams a turn through each', async () => {
    const { fetchFn, requests } = hostedServer();
    const element = await fixture<LyraLiveChatElement>(html`<lr-live-chat mode="server" endpoint=${BASE} .catalog=${liveDashboardCatalog} .fetch=${fetchFn}></lr-live-chat>`);
    await waitFor(element, '[data-control="provider"]');
    const listed = [...(element.shadowRoot?.querySelectorAll('[data-control="provider"] [data-provider]') ?? [])];
    expect(listed.map(node => node.getAttribute('data-provider'))).to.deep.equal(HOSTED.map(p => p.id));
    expect(listed.map(node => node.textContent?.trim())).to.deep.equal(HOSTED.map(p => p.label));
    for (const provider of HOSTED) {
      const picker = element.shadowRoot?.querySelector<HTMLElement & { value: string }>('[data-control="provider"]');
      if (!picker) throw new Error('provider picker missing');
      await elementUpdated(picker);
      picker.value = provider.id;
      picker.dispatchEvent(new Event('lr-change'));
      await elementUpdated(element);
      const model = element.shadowRoot?.querySelector<HTMLElement & { value: string }>('[data-control="model"]');
      expect(model?.value).to.equal(`${provider.id}-model`);
      const sent = requests.length;
      const detail = (await sendAndWait(element, `Hello ${provider.id}`)).detail as { provider: string; model: string };
      expect([detail.provider, detail.model]).to.deep.equal([provider.id, `${provider.id}-model`]);
      expect(transcript(element).at(-1)).to.equal(`Answer from ${provider.label}.`);
      expect(requests.slice(sent).map(request => new URL(request.url).origin)).to.deep.equal([provider.origin]);
    }
    expect(element.shadowRoot?.innerHTML.includes(KEY)).to.equal(false);
  });
});

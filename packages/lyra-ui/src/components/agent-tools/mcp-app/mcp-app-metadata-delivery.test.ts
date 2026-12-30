import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import '../../lr-mcp-app.js';
import { captureConsoleWarnings } from '../../../../test/expected-dev-warnings.js';
import type { LyraMcpApp, McpAppResource } from './mcp-app.class.js';

/** An app that reports the result of `expression`, evaluated over each host context it receives. */
const reportingApp = (expression: string): string => `<script>
  addEventListener('message', (event) => {
    const port = event.ports[0];
    if (!port || event.data?.type !== 'host-context') return;
    const nonce = event.data.nonce;
    const report = async (context) => {
      const metadata = context?.resource?.metadata;
      const value = await (${expression});
      port.postMessage({ channel: 'lyra-mcp-app', version: 1, nonce, type: 'log', value });
    };
    port.onmessage = (message) => { if (message.data?.type === 'host-context') void report(message.data.context); };
    void report(event.data.context);
  });
</script>`;

async function appWith(metadata: unknown, expression: string): Promise<{ el: LyraMcpApp; reports: unknown[] }> {
  const el = await fixture<LyraMcpApp>(html`<lr-mcp-app protocol="legacy"></lr-mcp-app>`);
  const reports: unknown[] = [];
  el.addEventListener('lr-mcp-log', event => reports.push(event.detail.value));
  el.resource = { uri: 'ui://metadata', html: reportingApp(expression), metadata } as McpAppResource;
  await waitUntil(() => reports.length === 1, 'the app did not receive its context', { timeout: 5_000 });
  return { el, reports };
}

describe('MCP app metadata delivery', () => {
  it('delivers blobs, blank values, holes and self references in a form the app can read', async () => {
    const holed: unknown[] = ['first'];
    holed[2] = 'third';
    const metadata: Record<string, unknown> = {
      file: new Blob(['payload'], { type: 'text/plain' }), empty: null, unset: undefined, big: 10n, holed,
      lookup: new Map<unknown, unknown>([[() => 'dropped', 1], ['kept', new Set([2])]]),
    };
    metadata['self'] = metadata;
    const { reports } = await appWith(metadata, `(async () => ({
      file: metadata.file instanceof Blob ? [metadata.file.type, await metadata.file.text()] : null,
      empty: metadata.empty, unset: 'unset' in metadata && metadata.unset === undefined,
      big: String(metadata.big), holed: metadata.holed,
      lookup: [...metadata.lookup].map(([key, value]) => [key, [...value]]),
      self: metadata.self === metadata,
    }))()`);
    expect(reports).to.deep.equal([{
      file: ['text/plain', 'payload'], empty: null, unset: true, big: '10', holed: ['first', 'third'],
      lookup: [['kept', [2]]], self: true,
    }]);
  });

  it('delivers dates, and records and collections nested inside one another', async () => {
    const { reports } = await appWith(
      { when: new Date(86_400_000), nested: { list: [1, new Set(['a'])], index: new Map([['k', { deep: true }]]) } },
      `({ when: metadata.when instanceof Date ? metadata.when.getTime() : null,
        list: [metadata.nested.list[0], [...metadata.nested.list[1]]],
        deep: metadata.nested.index.get('k').deep })`,
    );
    expect(reports).to.deep.equal([{ when: 86_400_000, list: [1, ['a']], deep: true }]);
  });

  for (const [name, value] of [
    ['a binary view', () => new Uint8Array([1, 2])],
    ['a raw buffer', () => new ArrayBuffer(4)],
    ['a regular expression', () => /pattern/g],
  ] as const) {
    it(`treats a resource whose metadata holds ${name} as unavailable`, async () => {
      const el = await fixture<LyraMcpApp>(html`<lr-mcp-app protocol="legacy"></lr-mcp-app>`);
      const warnings = await captureConsoleWarnings(async () => {
        el.resource = { uri: 'ui://binary', html: '<p>App</p>', metadata: { value: value() } } as McpAppResource;
        await el.updateComplete;
      });
      expect(warnings.map(args => String(args[0]).includes(`'resource' left out 3 of 3 entries`))).to.deep.equal([true]);
      expect(el.shadowRoot!.querySelectorAll('iframe').length).to.equal(0);
      expect(el.shadowRoot!.querySelectorAll('[part="error"]').length).to.equal(1);
    });
  }

  it('delivers a bounded leading part of metadata that holds too many nested records', async () => {
    const rows = (): object[] => Array.from({ length: 9_000 }, () => ({}));
    const { reports } = await appWith({ a: rows(), b: rows(), c: rows(), d: rows() },
      `({ a: metadata.a.length, b: metadata.b.length, cut: metadata.c.length > 0 && metadata.c.length < 9000, d: 'd' in metadata })`);
    expect(reports).to.deep.equal([{ a: 9_000, b: 9_000, cut: true, d: false }]);
  });

  it('omits metadata that is not data at all and keeps the app running', async () => {
    const { el, reports } = await appWith(() => 'not data', `({ context: typeof context, missing: metadata === undefined })`);
    expect(reports).to.deep.equal([{ context: 'object', missing: true }]);
    expect(el.shadowRoot!.querySelectorAll('[part="loading"]').length).to.equal(0);
  });

  it('drops a host context that cannot be cloned and still delivers the next one', async () => {
    const { el, reports } = await appWith(undefined, `(context.step ?? 'initial')`);
    el.postHostContext({ step: 'lost', callback: () => {} });
    el.postHostContext({ step: 'next' });
    await waitUntil(() => reports.length === 2, 'the later context did not arrive', { timeout: 5_000 });
    expect(reports).to.deep.equal(['initial', 'next']);
  });
});

describe('MCP app frame lifecycle', () => {
  it('answers official session calls negatively while the legacy bridge is in use', async () => {
    const { el } = await appWith(undefined, `'ready'`);
    let generation = -1;
    for (let candidate = 0; candidate < 10; candidate += 1) {
      if (el.postMcpNotification('ui/notifications/host-context-changed', {}, candidate)) generation = candidate;
    }
    expect(generation).to.equal(-1);
    expect(el.postMcpResponse('unknown', { requestToken: 'none', frameGeneration: 0, result: {} })).to.equal(false);
    expect(await el.teardownApp()).to.equal(false);
  });

  it('ignores a frame load that lands after its resource was withdrawn', async () => {
    const el = await fixture<LyraMcpApp>(html`<lr-mcp-app protocol="legacy" .resource=${{ uri: 'ui://first', html: '<p>First</p>' }}></lr-mcp-app>`);
    const ready: string[] = [];
    el.addEventListener('lr-mcp-ready', event => ready.push(event.detail.uri));
    const frame = el.shadowRoot!.querySelector('iframe')!;
    el.resource = null;
    frame.dispatchEvent(new Event('load'));
    await el.updateComplete;
    expect(ready).to.deep.equal([]);
    expect(el.shadowRoot!.querySelectorAll('iframe').length).to.equal(0);
    expect(el.shadowRoot!.querySelectorAll('[part="error"]').length).to.equal(1);
  });

  it('ignores a frame load that lands after its resource was replaced', async () => {
    const el = await fixture<LyraMcpApp>(html`<lr-mcp-app protocol="legacy" .resource=${{ uri: 'ui://first', html: '<p>First</p>' }}></lr-mcp-app>`);
    const ready: string[] = [];
    el.addEventListener('lr-mcp-ready', event => ready.push(event.detail.uri));
    const frame = el.shadowRoot!.querySelector('iframe')!;
    el.resource = { uri: 'ui://second', html: '<p>Second</p>' };
    frame.dispatchEvent(new Event('load'));
    expect(ready).to.deep.equal([]);
    await waitUntil(() => ready.length === 1, 'the replacement did not load', { timeout: 5_000 });
    expect(ready).to.deep.equal(['ui://second']);
  });

  for (const protocol of ['legacy', 'mcp-apps'] as const) {
    it(`stays in the loading state when the ${protocol} bootstrap context cannot be posted`, async () => {
      const el = await fixture<LyraMcpApp>(html`<lr-mcp-app protocol=${protocol}></lr-mcp-app>`);
      let ready = 0;
      let attempts = 0;
      el.addEventListener('lr-mcp-ready', () => { ready += 1; });
      el.postHostContext = () => { attempts += 1; throw new Error('context refused'); };
      el.resource = { uri: 'ui://refused', html: '<p>App</p>' };
      await waitUntil(() => attempts > 0, 'the frame never loaded', { timeout: 5_000 });
      await el.updateComplete;
      expect(ready).to.equal(0);
      expect(el.shadowRoot!.querySelectorAll('[part="loading"]').length).to.equal(1);
    });
  }

  it('does not report an official app as ready when it is removed while its bootstrap is delivered', async () => {
    const el = await fixture<LyraMcpApp>(html`<lr-mcp-app protocol="mcp-apps"></lr-mcp-app>`);
    let ready = 0;
    let removed = false;
    el.addEventListener('lr-mcp-ready', () => { ready += 1; });
    const deliver = el.postHostContext.bind(el);
    el.postHostContext = (context) => { deliver(context); removed = true; el.remove(); };
    el.resource = { uri: 'ui://removed', html: '<p>App</p>' };
    await waitUntil(() => removed, 'the frame never loaded', { timeout: 5_000 });
    expect(ready).to.equal(0);
    expect(el.postMcpNotification('ui/notifications/host-context-changed', {}, 0)).to.equal(false);
  });

  it('starts a fresh generation when an official app navigates its own frame', async () => {
    const el = await fixture<LyraMcpApp>(html`<lr-mcp-app protocol="mcp-apps"></lr-mcp-app>`);
    let ready = 0;
    el.addEventListener('lr-mcp-ready', () => {
      ready += 1;
      if (ready === 2) el.resource = null;
    });
    const target = new URL('/__lyra-mcp-navigation-target', window.location.origin);
    target.searchParams.set('token', crypto.randomUUID());
    el.resource = {
      uri: 'ui://navigating', csp: { frameDomains: [window.location.origin] },
      html: `<script>addEventListener('load', () => setTimeout(() => { location.href = ${JSON.stringify(target.href)}; }));</script>`,
    };
    await el.updateComplete;
    const first = el.shadowRoot!.querySelector('iframe')!;
    await waitUntil(() => ready === 2, 'the navigated app was not replaced by a fresh frame', { timeout: 5_000 });
    expect(first.isConnected).to.equal(false);
  });
});

import { aTimeout, expect, fixture, html, oneEvent, waitUntil } from '@open-wc/testing';
import '../../lr-email-viewer.js';
import type { LyraEmailViewer } from '../../lr-email-viewer.js';
import { setEmailDeps } from './fixtures/email-deps.js';
import type { EmailDeps } from './email-loader.js';
import { expectDevWarning } from '../../../../test/expected-dev-warnings.js';

expectDevWarning('lyra-dompurify-unavailable');

const originalFetch = window.fetch;
afterEach(() => {
  window.fetch = originalFetch;
  setEmailDeps(undefined);
});

function serve(messages: Record<string, string>): void {
  window.fetch = ((input: RequestInfo | URL) => {
    const url = String(input instanceof Request ? input.url : input);
    const key = Object.keys(messages).find((candidate) => url.endsWith(candidate));
    return Promise.resolve(new Response(key ? messages[key] : ''));
  }) as typeof fetch;
}

const eml = (subject: string, body: string, kind: 'plain' | 'html' = 'plain'): string =>
  [`Subject: ${subject}`, `Content-Type: text/${kind}; charset=utf-8`, '', body].join('\r\n');

describe('lr-email-viewer hardening', () => {
  it('drops attachment bytes that only spoof the Uint8Array brand', async () => {
    const spoofedView = new DataView(new ArrayBuffer(4));
    Object.defineProperty(spoofedView, Symbol.toStringTag, { value: 'Uint8Array' });
    Object.defineProperty(spoofedView, Symbol.iterator, { value: function* () { yield* [7, 7, 7, 7, 7, 7, 7, 7]; } });
    const spoofedWide = new Int16Array([0x0102, 0x0304]);
    Object.defineProperty(spoofedWide, Symbol.toStringTag, { value: 'Uint8Array' });
    const deps: EmailDeps = {
      PostalMime: {
        parse: () => Promise.resolve({
          text: 'Body',
          attachments: [
            { filename: 'view.bin', content: spoofedView },
            { filename: 'wide.bin', content: spoofedWide },
            { filename: 'real.bin', content: new Uint8Array([1, 2, 3]) },
          ],
        } as never),
      },
      DOMPurify: undefined,
    };
    setEmailDeps(deps);
    const bytes = new TextEncoder().encode(eml('A', 'ignored'));
    window.fetch = (() => Promise.resolve({
      ok: true, status: 200, statusText: 'OK', arrayBuffer: () => Promise.resolve(bytes.buffer),
    } as Response)) as typeof window.fetch;
    const el = await fixture<LyraEmailViewer>(html`<lr-email-viewer src="https://example.test/a.eml"></lr-email-viewer>`);
    await waitUntil(() => el.shadowRoot!.querySelector('[part="attachments"]') !== null, 'attachments never rendered', { timeout: 5000 });
    const names = [...el.shadowRoot!.querySelectorAll('[part="attachment-name"]')].map((node) => node.textContent);
    expect(names).to.deep.equal(['real.bin']);
  });

  it('builds each folded quote scope once for nested reply quotes', async () => {
    const depth = 40;
    const body = `${'<blockquote type="cite">'.repeat(depth)}Deep needle${'</blockquote>'.repeat(depth)}`;
    serve({ 'nested.eml': eml('Nested', body, 'html') });
    const el = await fixture<LyraEmailViewer>(html`<lr-email-viewer fold-quotes></lr-email-viewer>`);
    const loaded = oneEvent(el, 'lr-load');
    el.src = 'https://example.test/nested.eml';
    await loaded;
    const template = (el as unknown as { fetchState: { htmlBody: { template: HTMLTemplateElement } } }).fetchState.htmlBody.template;
    const walker = document.createTreeWalker(template.content, NodeFilter.SHOW_TEXT);
    let text: Text | null = null;
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      if ((node as Text).data.includes('Deep needle')) text = node as Text;
    }
    expect(text).to.not.equal(null);
    const dataGetter = Object.getOwnPropertyDescriptor(CharacterData.prototype, 'data')!.get!;
    let reads = 0;
    Object.defineProperty(text!, 'data', {
      configurable: true,
      get(this: Text) { reads++; return dataGetter.call(this) as string; },
    });
    expect(await el.search('needle')).to.equal(1);
    expect(reads).to.be.below(8);
    const toggles = [...el.shadowRoot!.querySelectorAll('[part="quote-toggle"]')];
    expect(toggles.length).to.equal(depth);
    expect(toggles.every((toggle) => toggle.getAttribute('aria-expanded') === 'true')).to.equal(true);
  });

  it('retires a pending anchor retry when the message source is replaced', async () => {
    serve({
      'first.eml': eml('First', 'Nothing to see.'),
      'second.eml': eml('Second', 'Only the replacement has the quoted sentence.'),
    });
    const el = await fixture<LyraEmailViewer>(html`<lr-email-viewer></lr-email-viewer>`);
    const timing = el as unknown as { anchorTimeoutMs: number; anchorRetryIntervalMs: number };
    timing.anchorTimeoutMs = 3000;
    timing.anchorRetryIntervalMs = 5;
    const firstLoaded = oneEvent(el, 'lr-load');
    el.src = 'https://example.test/first.eml';
    await firstLoaded;
    const results: boolean[] = [];
    el.addEventListener('lr-anchor-result', (event) => results.push((event as CustomEvent<{ found: boolean }>).detail.found));
    el.anchor = { kind: 'text-quote', quote: 'quoted sentence' };
    await el.updateComplete;
    await aTimeout(30);
    const secondLoaded = oneEvent(el, 'lr-load');
    el.src = 'https://example.test/second.eml';
    await secondLoaded;
    // wait-reason: the retired retry must not fire; nothing to poll for, so give it time to try.
    await aTimeout(100);
    expect(results).to.deep.equal([]);
  });

  it('treats a non-string search as empty while folded quotes are searched', async () => {
    setEmailDeps(undefined);
    serve({ 'folded.eml': eml('Folded', 'Reply\r\n\r\nOn Monday Ada wrote:\r\n> needle') });
    const el = await fixture<LyraEmailViewer>(html`<lr-email-viewer fold-quotes src="https://example.test/folded.eml"></lr-email-viewer>`);
    await waitUntil(() => el.shadowRoot!.textContent!.includes('Reply'), 'message never loaded');
    const queries: unknown[] = [];
    el.addEventListener('lr-search-change', (event) => { queries.push((event as CustomEvent<{ query: unknown }>).detail.query); });
    for (const query of [null, undefined, 42]) expect(await el.search(query as unknown as string), String(query)).to.equal(0);
    expect(queries.every((query) => query === ''), JSON.stringify(queries)).to.equal(true);
    expect(await el.search('needle')).to.equal(1);
  });
});

import { aTimeout, expect, fixture, html, waitUntil } from '@open-wc/testing';
import { describeViewerFetchAbortOwnership } from '../../../../test/contracts/viewer-transport-ownership.js';
import type { LyraXmlViewer } from '../../lr-xml-viewer.js';
import '../../lr-xml-viewer.js';

describeViewerFetchAbortOwnership<LyraXmlViewer>({
  tag: 'lr-xml-viewer',
  extension: 'xml',
  readySelector: '[part~="tag"]',
  documentText: '<root><item>Resumed document</item></root>',
  render: strings => strings
    ? html`<lr-xml-viewer .strings=${strings}></lr-xml-viewer>`
    : html`<lr-xml-viewer></lr-xml-viewer>`,
  extraTests: () => {
    it('preserves inline XML assigned before a queued reconnect reload without another fetch', async () => {
      const originalFetch = window.fetch;
      let resolveFetch: ((response: Response) => void) | undefined;
      let fetches = 0;
      let signal: AbortSignal | null | undefined;
      let el: LyraXmlViewer | undefined;
      window.fetch = async (_input, init) => {
        fetches++;
        signal = init?.signal;
        return new Promise<Response>((resolve, reject) => {
          resolveFetch = resolve;
          init?.signal?.addEventListener('abort', () => {
            reject(new DOMException('Owner retired the XML request', 'AbortError'));
          }, { once: true });
        });
      };
      try {
        el = await fixture<LyraXmlViewer>(html`<lr-xml-viewer></lr-xml-viewer>`);
        const errors: unknown[] = [];
        el.addEventListener('lr-render-error', event => { errors.push(event.detail.error); });
        el.src = 'https://example.test/inline-wins.xml';
        await waitUntil(() => resolveFetch !== undefined, 'the original remote request starts');
        await el.updateComplete;
        expect(signal?.aborted).to.equal(false);
        const parent = el.parentNode!;
        el.remove();
        parent.appendChild(el);
        el.xml = '<root><item>Inline authority</item></root>';
        resolveFetch!(new Response('<root><item>Retired remote document</item></root>'));
        await waitUntil(() => el!.shadowRoot!.textContent!.includes('Inline authority'), 'inline XML renders');
        // wait-reason: the queued reconnect callback must finish without starting another remote fetch
        await aTimeout(0);
        await el.updateComplete;
        expect(fetches).to.equal(1);
        expect(signal?.aborted).to.equal(true);
        expect(el.shadowRoot!.textContent).to.include('Inline authority');
        expect(el.shadowRoot!.textContent).not.to.include('Retired remote document');
        expect(el.shadowRoot!.querySelector('[part~="spinner"]') === null).to.equal(true);
        expect(el.shadowRoot!.querySelector('[part~="base"]')?.getAttribute('aria-busy')).to.equal('false');
        expect(errors).to.deep.equal([]);
      } finally {
        el?.remove();
        window.fetch = originalFetch;
      }
    });
  },
});

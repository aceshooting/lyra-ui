import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import '../../lr-svg-viewer.js';
import type { LyraSvgViewer } from '../../lr-svg-viewer.js';

const originalFetch = window.fetch;
afterEach(() => { window.fetch = originalFetch; });

describe('lr-svg-viewer pan-zoom relays', () => {
  it('contains the internal pan-zoom focus and blur relays', async () => {
    window.fetch = (() => Promise.resolve(new Response('<svg xmlns="http://www.w3.org/2000/svg" width="20" height="20"><rect width="20" height="20" /></svg>'))) as typeof fetch;
    const el = await fixture<LyraSvgViewer>(html`<lr-svg-viewer zoomable src="https://example.test/a.svg"></lr-svg-viewer>`);
    await waitUntil(() => el.shadowRoot!.querySelector('lr-pan-zoom') !== null, 'pan-zoom never rendered');
    const frame = el.shadowRoot!.querySelector('lr-pan-zoom')!;
    const leaked: string[] = [];
    el.addEventListener('focus', () => leaked.push('focus'));
    el.addEventListener('blur', () => leaked.push('blur'));
    frame.dispatchEvent(new FocusEvent('focus', { bubbles: true, composed: true }));
    frame.dispatchEvent(new FocusEvent('blur', { bubbles: true, composed: true }));
    expect(leaked).to.deep.equal([]);
  });
});

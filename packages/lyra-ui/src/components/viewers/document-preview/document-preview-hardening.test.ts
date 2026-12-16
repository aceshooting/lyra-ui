import { expect, fixture, html } from '@open-wc/testing';
import '../../lr-document-preview.js';
import type { LyraDocumentPreview } from '../../lr-document-preview.js';
import type { LyraHighlight } from '../../../internal/document-anchors.js';

const IMAGE_DATA_URI =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=';

const regions = (count: number): LyraHighlight[] => Array.from({ length: count }, (_, index) => ({
  id: `r${index}`,
  anchor: { kind: 'region' as const, rect: { x: 0, y: (index % 100) * 0.9, width: 100, height: 0.8 } },
}));

describe('lr-document-preview hardening', () => {
  it('paints at most 100 region highlights and keeps the active one painted', async () => {
    const el = await fixture<LyraDocumentPreview>(html`
      <lr-document-preview mime-type="image/png" src=${IMAGE_DATA_URI}></lr-document-preview>
    `);
    el.highlights = regions(2_000);
    el.activeHighlightId = 'r1500';
    await el.updateComplete;
    const painted = [...el.shadowRoot!.querySelectorAll('[part~="region-highlight"][data-id]')]
      .map((node) => node.getAttribute('data-id'));
    expect(painted.length).to.equal(100);
    expect(painted).to.include('r1500');
    expect(painted[0]).to.equal('r0');
  });

  it('contains the internal pan-zoom focus and blur relays', async () => {
    const el = await fixture<LyraDocumentPreview>(html`
      <lr-document-preview zoomable mime-type="image/png" src=${IMAGE_DATA_URI}></lr-document-preview>
    `);
    await el.updateComplete;
    const frame = el.shadowRoot!.querySelector('lr-pan-zoom')!;
    const leaked: string[] = [];
    el.addEventListener('focus', () => leaked.push('focus'));
    el.addEventListener('blur', () => leaked.push('blur'));
    frame.dispatchEvent(new FocusEvent('focus', { bubbles: true, composed: true }));
    frame.dispatchEvent(new FocusEvent('blur', { bubbles: true, composed: true }));
    expect(leaked).to.deep.equal([]);
  });

  it('forwards strings overrides to the composed pan-zoom frame', async () => {
    const strings = { zoomIn: 'Magnify' };
    const el = await fixture<LyraDocumentPreview>(html`
      <lr-document-preview zoomable mime-type="image/png" src=${IMAGE_DATA_URI} .strings=${strings}></lr-document-preview>
    `);
    await el.updateComplete;
    const frame = el.shadowRoot!.querySelector('lr-pan-zoom') as HTMLElement & { strings: Record<string, unknown> };
    expect(frame.strings['zoomIn']).to.equal('Magnify');
  });
});

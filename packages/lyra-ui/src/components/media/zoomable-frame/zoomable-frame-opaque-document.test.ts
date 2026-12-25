import { expect, fixture, html, oneEvent } from '@open-wc/testing';
import '../../lr-zoomable-frame.js';
import type { LyraZoomableFrame } from '../../lr-zoomable-frame.js';

const frameOf = (el: LyraZoomableFrame): HTMLIFrameElement => el.shadowRoot!.querySelector('iframe')!;

describe('lr-zoomable-frame with a document it cannot read', () => {
  it('still reports load when reading the framed document throws', async () => {
    const el = document.createElement('lr-zoomable-frame') as LyraZoomableFrame;
    Object.defineProperty(el, 'contentDocument', { configurable: true, get() { throw new DOMException('blocked', 'SecurityError'); } });
    el.srcdoc = '<p>Framed</p>';
    const wrapper = await fixture<HTMLElement>(html`<div></div>`);
    const loaded = oneEvent(el, 'load');
    wrapper.append(el);
    await loaded;
    expect(frameOf(el).isConnected).to.equal(true);
  });

  it('keeps load and error events of a frame it no longer tracks private', async () => {
    const el = await fixture<LyraZoomableFrame>(html`<lr-zoomable-frame srcdoc="<p>Framed</p>"></lr-zoomable-frame>`);
    await el.updateComplete;
    const seam = el as unknown as { frameMeta: WeakMap<HTMLIFrameElement, unknown> };
    seam.frameMeta.delete(frameOf(el));
    let relayed = 0;
    for (const type of ['load', 'error']) {
      el.addEventListener(type, () => { relayed++; });
      frameOf(el).dispatchEvent(new Event(type, { bubbles: true, composed: true }));
    }
    expect(relayed).to.equal(0);
  });
});

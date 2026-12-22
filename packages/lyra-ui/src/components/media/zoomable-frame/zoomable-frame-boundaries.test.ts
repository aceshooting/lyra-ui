import { expect, fixture, html, oneEvent, waitUntil } from '@open-wc/testing';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import '../../lr-zoomable-frame.js';
import type { LyraZoomableFrame } from '../../lr-zoomable-frame.js';

const blocked = (): never => { throw new DOMException('Blocked a frame from accessing a cross-origin frame.', 'SecurityError'); };

async function loaded(themed = false): Promise<LyraZoomableFrame> {
  const el = await fixture<LyraZoomableFrame>(html`<lr-zoomable-frame ?with-theme-sync=${themed} srcdoc="<button>Inside</button>"></lr-zoomable-frame>`);
  await waitUntil(() => Boolean(el.contentDocument?.querySelector('button')));
  return el;
}

describe('lr-zoomable-frame boundaries', () => {
  it('exposes no window or document before its first render', () => {
    const el = document.createElement('lr-zoomable-frame') as LyraZoomableFrame;
    document.body.append(el);
    try {
      expect([el.contentWindow === null, el.contentDocument === null]).to.deep.equal([true, true]);
    } finally {
      el.remove();
    }
  });

  it('keeps its focus state when the frame reports a focus move inside its own document', async () => {
    const el = await loaded();
    const frame = el.shadowRoot!.querySelector('iframe')!;
    el.focus();
    await waitUntil(() => el.hasAttribute('data-frame-focused'));
    let blurs = 0;
    el.addEventListener('blur', event => { if (event.bubbles) blurs++; });
    frame.dispatchEvent(new FocusEvent('focusout', { bubbles: true, composed: true }));
    expect([blurs, el.hasAttribute('data-frame-focused')]).to.deep.equal([0, true]);
    el.blur();
    await waitUntil(() => !el.hasAttribute('data-frame-focused'));
    expect(blurs).to.equal(1);
  });

  it('still loads and zooms when the framed document refuses theme access', async () => {
    const el = await loaded();
    const root = el.contentDocument!.documentElement;
    Object.defineProperty(root, 'setAttribute', { configurable: true, value: blocked });
    Object.defineProperty(root.style, 'setProperty', { configurable: true, value: blocked });
    el.withThemeSync = true;
    await el.updateComplete;
    el.zoomIn();
    await el.updateComplete;
    expect(el.zoom).to.be.greaterThan(1);
    const load = oneEvent(el, 'load');
    el.srcdoc = '<button>Second</button>';
    await load;
    expect(el.contentDocument!.querySelector('button')!.textContent).to.equal('Second');
  });

  it('turns theme sync off when the framed document stopped allowing access', async () => {
    document.documentElement.dataset['lrTheme'] = 'boundary';
    try {
      const el = await loaded(true);
      const root = el.contentDocument!.documentElement;
      await waitUntil(() => root.getAttribute('data-lr-theme') === 'boundary');
      Object.defineProperty(root, 'getAttribute', { configurable: true, value: blocked });
      el.withThemeSync = false;
      await el.updateComplete;
      Reflect.deleteProperty(root, 'getAttribute');
      el.withThemeSync = true;
      await el.updateComplete;
      document.documentElement.dataset['lrTheme'] = 'boundary-next';
      await waitUntil(() => root.getAttribute('data-lr-theme') === 'boundary-next', 'sync works again once access returns');
    } finally {
      delete document.documentElement.dataset['lrTheme'];
    }
  });

  it('does not emit lr-zoom-change on first connect after detached zoomIn() or zoomOut()', async () => {
    const el = document.createElement('lr-zoomable-frame') as LyraZoomableFrame;
    let fired = 0;
    el.addEventListener('lr-zoom-change', () => { fired += 1; });
    el.zoomIn();
    document.body.append(el);
    try {
      await el.updateComplete;
      expect(fired).to.equal(0);
    } finally {
      el.remove();
    }
  });

  it('moves focus to the interactive iframe when zoom controls disappear or both disable', async () => {
    const el = await loaded();
    const zoomInBtn = el.shadowRoot!.querySelector<HTMLButtonElement>('[part="zoom-in-button"]')!;
    await focusByKeyboard(zoomInBtn);
    el.withoutControls = true;
    await el.updateComplete;
    expect(el.shadowRoot!.activeElement?.getAttribute('part')).to.equal('iframe');

    el.withoutControls = false;
    await el.updateComplete;
    const zoomInAgain = el.shadowRoot!.querySelector<HTMLButtonElement>('[part="zoom-in-button"]')!;
    await focusByKeyboard(zoomInAgain);
    el.zoom = 1;
    el.zoomLevels = '100%';
    await el.updateComplete;
    expect(el.shadowRoot!.activeElement?.getAttribute('part')).to.equal('iframe');
  });

  it('normalizes invalid and out-of-range zoom values in both property and reflected attribute', async () => {
    const el = await fixture<LyraZoomableFrame>(html`<lr-zoomable-frame zoom="NaN"></lr-zoomable-frame>`);
    expect(el.zoom).to.equal(1);
    expect(el.getAttribute('zoom')).to.equal('1');
    el.zoom = -5;
    await el.updateComplete;
    expect(el.zoom).to.equal(0.01);
    expect(el.getAttribute('zoom')).to.equal('0.01');
    el.zoom = 99999;
    await el.updateComplete;
    expect(el.zoom).to.equal(1000);
    expect(el.getAttribute('zoom')).to.equal('1000');
  });
});

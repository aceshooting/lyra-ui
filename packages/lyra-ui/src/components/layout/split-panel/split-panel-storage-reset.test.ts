import { expect, fixture, html } from '@open-wc/testing';
import '../../lr-split-panel.js';
import type { LyraSplitPanel } from '../../lr-split-panel.js';
// Registers the real shipped `ar` catalog's `layout` slice so the `lang="ar-EG"` tests below
// can render without tripping the dev-mode locale-fallback warning that strict-console platform
// lanes treat as fatal (each overrides only one of the two keys the component resolves).
import '../../../translations/ar/layout.js';
import { divider, keydown } from '../../../../test/split-panel-fixtures.js';

describe('divider storage and reset', () => {
  const name = 'split-panel-layout-test';
  const key = `lr-split-panel:${name}:position`;
  let previous: string | null;
  beforeEach(() => { previous = localStorage.getItem(key); localStorage.removeItem(key); });
  afterEach(() => {
    if (previous === null) localStorage.removeItem(key);
    else localStorage.setItem(key, previous);
  });

  it('restores a committed percentage on a new mount and respects an explicit default-valued binding', async () => {
    const split = await fixture<LyraSplitPanel>(html`<lr-split-panel storage-key=${name} default-position="30"
      style="inline-size:400px;block-size:100px"></lr-split-panel>`);
    expect(split.position).to.be.closeTo(30, 0.01);
    keydown(split, 'ArrowRight');
    const restored = await fixture<LyraSplitPanel>(html`<lr-split-panel storage-key=${name} default-position="30"
      style="inline-size:600px;block-size:100px"></lr-split-panel>`);
    expect(restored.position).to.be.closeTo(31, 0.01);
    const controlled = await fixture<LyraSplitPanel>(html`<lr-split-panel storage-key=${name} .position=${50}
      style="inline-size:600px;block-size:100px"></lr-split-panel>`);
    expect(controlled.position).to.be.closeTo(50, 0.01);
  });

  for (const gesture of ['dblclick', 'Enter']) {
    it(`synchronizes the restored pane and separator on ${gesture} reset`, async () => {
      localStorage.setItem(key, JSON.stringify({ version: 1, primary: 'start', value: 160 }));
      const split = await fixture<LyraSplitPanel>(html`<lr-split-panel storage-key=${name} primary="start"
        default-position="36" style="inline-size:400px;block-size:100px"></lr-split-panel>`);
      const pane = split.shadowRoot!.querySelector<HTMLElement>('[part~="start"]')!;
      const separator = divider(split);
      const expectLayout = (percent: number, pixels: number) => {
        expect(split.position).to.be.closeTo(percent, 0.01);
        expect(split.positionInPixels).to.be.closeTo(pixels, 0.01);
        expect(pane.getBoundingClientRect().width).to.be.closeTo(pixels, 0.1);
        expect(separator.getAttribute('aria-valuenow')).to.equal(String(percent));
        expect(separator.getAttribute('aria-valuetext')).to.equal(`${percent} percent`);
      };
      expectLayout(40, 160);
      if (gesture === 'Enter') keydown(split, 'Enter');
      else separator.dispatchEvent(new MouseEvent('dblclick', { bubbles: true }));
      await split.updateComplete;
      expectLayout(36, 144);
    });
  }

  it('restores pixels from the primary edge and routes both reset gestures through the cancelable resize', async () => {
    const split = await fixture<LyraSplitPanel>(html`<lr-split-panel storage-key=${name} primary="end" dir="rtl"
      default-position="25" style="inline-size:400px;block-size:100px"></lr-split-panel>`);
    keydown(split, 'ArrowRight');
    const pixels = split.positionInPixels;
    const restored = await fixture<LyraSplitPanel>(html`<lr-split-panel storage-key=${name} primary="end" dir="rtl"
      default-position="25" style="inline-size:600px;block-size:100px"></lr-split-panel>`);
    expect(restored.positionInPixels).to.be.closeTo(pixels, 1);
    let resets = 0;
    restored.addEventListener('lr-reset', () => resets++);
    restored.addEventListener('lr-resize-request', event => event.preventDefault(), { once: true });
    keydown(restored, 'Enter');
    expect(resets).to.equal(0);
    expect(restored.positionInPixels).to.be.closeTo(pixels, 1);
    divider(restored).dispatchEvent(new MouseEvent('dblclick', { bubbles: true }));
    expect(resets).to.equal(1);
    expect(restored.position).to.be.closeTo(25, 0.01);
    restored.position = 40;
    keydown(restored, 'Enter');
    expect(resets).to.equal(2);
    expect(restored.position).to.be.closeTo(25, 0.01);
    restored.disabled = true;
    restored.position = 40;
    keydown(restored, 'Enter');
    divider(restored).dispatchEvent(new MouseEvent('dblclick'));
    expect(resets).to.equal(2);
    expect(restored.position).to.be.closeTo(40, 0.01);
  });

  it('ignores malformed storage and leaves reset gestures inert without a default', async () => {
    localStorage.setItem(key, '{"version":1,"primary":null,"value":105}');
    const split = await fixture<LyraSplitPanel>(html`<lr-split-panel storage-key=${name}
      style="inline-size:400px;block-size:100px"></lr-split-panel>`);
    expect(split.position).to.equal(50);
    split.position = 60;
    divider(split).dispatchEvent(new MouseEvent('dblclick'));
    keydown(split, 'Enter');
    expect(split.position).to.equal(60);
    expect(localStorage.getItem(key)).to.equal('{"version":1,"primary":null,"value":105}');
  });

  for (const gesture of ['Enter', 'ArrowRight']) {
    for (const phase of ['lr-resize-request', 'lr-resize', 'lr-reposition'] as const) {
      it(`does not save ${gesture} to another view selected during ${phase}`, async () => {
        const saved = JSON.stringify({ version: 1, primary: null, value: 77 });
        localStorage.setItem(key, saved);
        const split = await fixture<LyraSplitPanel>(html`<lr-split-panel default-position="30"
          style="inline-size:400px;block-size:100px"></lr-split-panel>`);
        split.position = 60;
        const events: string[] = [];
        for (const type of ['lr-resize-change', 'lr-reset'] as const) split.addEventListener(type, () => events.push(type));
        split.addEventListener(phase, () => { split.storageKey = name; }, { once: true });
        keydown(split, gesture);
        expect(split.storageKey).to.equal(name);
        expect(localStorage.getItem(key)).to.equal(saved);
        expect(events).to.deep.equal([]);
      });
    }

    it(`does not settle ${gesture} across a disconnect during lr-resize`, async () => {
      const split = await fixture<LyraSplitPanel>(html`<lr-split-panel storage-key=${name} default-position="30"
        style="inline-size:400px;block-size:100px"></lr-split-panel>`);
      split.position = 60;
      const events: string[] = [];
      for (const type of ['lr-resize-change', 'lr-reset'] as const) split.addEventListener(type, () => events.push(type));
      split.addEventListener('lr-resize', () => {
        const parent = split.parentNode!;
        split.remove();
        if (gesture === 'Enter') parent.appendChild(split);
      });
      keydown(split, gesture);
      expect(events).to.deep.equal([]);
      expect(localStorage.getItem(key)).to.equal(null);
    });

    it(`leaves a position that an lr-resize listener writes on ${gesture} unreported and unstored`, async () => {
      const split = await fixture<LyraSplitPanel>(html`<lr-split-panel storage-key=${name} default-position="30"
        style="inline-size:400px;block-size:100px"></lr-split-panel>`);
      split.position = 60;
      const events: string[] = [];
      for (const type of ['lr-resize-change', 'lr-reset'] as const) split.addEventListener(type, () => events.push(type));
      split.addEventListener('lr-resize', () => { split.position = 80; }, { once: true });
      keydown(split, gesture);
      expect(split.position).to.be.closeTo(80, 0.01);
      expect(events).to.deep.equal([]);
      expect(localStorage.getItem(key)).to.equal(null);
      // Writing back the accepted position changes nothing.
      split.addEventListener('lr-resize', (event) => { split.position = event.detail.position; }, { once: true });
      keydown(split, gesture);
      expect(events).to.deep.equal(gesture === 'Enter' ? ['lr-resize-change', 'lr-reset'] : ['lr-resize-change']);
      expect(localStorage.getItem(key)).not.to.equal(null);
    });
  }
});

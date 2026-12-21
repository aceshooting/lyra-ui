import { expect, fixture, html } from '@open-wc/testing';
import '../../lr-highlight-layer.js';
import { twoFrames } from '../../../../test/frames.js';
import { captureConsoleWarnings } from '../../../../test/expected-dev-warnings.js';
import type { LyraHighlightLayer, HighlightLayerItem } from '../../lr-highlight-layer.js';
import { highlightHitAreasOverlap } from '../../../internal/region-hit-targets.js';

describe('lr-highlight-layer hardening', () => {
  it('shows the static reduced-motion flash outline under data-lr-motion="reduce"', async () => {
    const wrapper = await fixture<HTMLElement>(html`
      <div data-lr-motion="reduce" style="position:relative; width:200px; height:200px">
        <lr-highlight-layer .items=${[{ id: 'a', rects: [{ x: 10, y: 10, width: 20, height: 20 }] }]}></lr-highlight-layer>
      </div>
    `);
    const el = wrapper.querySelector<LyraHighlightLayer>('lr-highlight-layer')!;
    await el.updateComplete;
    const rect = el.shadowRoot!.querySelector<HTMLElement>('[part="rect"]')!;
    const resting = getComputedStyle(rect).outlineWidth;
    el.flash('a');
    await el.updateComplete;
    expect(rect.hasAttribute('data-flash')).to.equal(true);
    const thick = getComputedStyle(el).getPropertyValue('--lr-border-width-thick').trim();
    expect(getComputedStyle(rect).outlineWidth).to.equal(thick);
    expect(getComputedStyle(rect).outlineWidth).to.not.equal(resting);
  });

  it('projects only validated item fields', async () => {
    const items = [{
      id: ' a ',
      rects: [{ x: 1, y: 1, width: 2, height: 2 }],
      tone: 'not-a-tone',
      label: 42,
      extra: 'leaked',
    }, {
      id: 'b',
      rects: [{ x: 50, y: 50, width: 2, height: 2 }],
      tone: 'danger',
      label: 'Bravo',
    }] as unknown as HighlightLayerItem[];
    const el = await fixture<LyraHighlightLayer>(html`<lr-highlight-layer .items=${items}></lr-highlight-layer>`);
    expect(Object.keys(el.items[0]!).sort()).to.deep.equal(['id', 'rects']);
    expect(el.items[1]).to.deep.equal({ id: 'b', rects: [{ x: 50, y: 50, width: 2, height: 2 }], tone: 'danger', label: 'Bravo' });
    expect(el.shadowRoot!.querySelector('[part="rect"]')!.getAttribute('data-tone')).to.equal('accent');
  });

  it('skips a record whose fields are accessors without running them and keeps later records', async () => {
    let reads = 0;
    const hostile = {
      get id(): string { reads += 1; throw new Error('read'); },
      rects: [{ x: 1, y: 1, width: 2, height: 2 }],
    };
    const el = await fixture<LyraHighlightLayer>(html`<lr-highlight-layer></lr-highlight-layer>`);
    await captureConsoleWarnings(async () => {
      el.items = [hostile, { id: 'b', rects: [{ x: 50, y: 50, width: 2, height: 2 }] }] as unknown as HighlightLayerItem[];
      await el.updateComplete;
    });
    expect(reads).to.equal(0);
    expect(el.items.map(item => item.id)).to.deep.equal(['b']);
    expect(el.shadowRoot!.querySelectorAll('[part="rect"]').length).to.equal(1);
  });

  it('ignores keys while an ancestor across a shadow boundary is inert', async () => {
    const outer = await fixture<HTMLDivElement>(html`<div style="position:relative; width:400px; height:400px"></div>`);
    const root = outer.attachShadow({ mode: 'open' });
    const el = document.createElement('lr-highlight-layer') as LyraHighlightLayer;
    el.items = [{ id: 'a', rects: [{ x: 10, y: 10, width: 20, height: 20 }] }];
    root.append(el);
    await el.updateComplete;
    let activations = 0;
    el.addEventListener('lr-highlight-activate', () => activations++);
    outer.setAttribute('inert', '');
    const target = el.shadowRoot!.querySelector<HTMLElement>('[data-item-action]')!;
    target.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
    expect(activations).to.equal(0);
    outer.removeAttribute('inert');
    target.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
    expect(activations).to.equal(1);
  });

  it('re-measures crowded hit areas as soon as it is moved to another container', async () => {
    const wrapper = await fixture<HTMLElement>(html`<div>
      <div id="small" style="position:relative; width:40px; height:40px"></div>
      <div id="large" style="position:relative; width:400px; height:400px"></div>
    </div>`);
    const small = wrapper.querySelector('#small')!;
    const large = wrapper.querySelector('#large')!;
    const el = document.createElement('lr-highlight-layer') as LyraHighlightLayer;
    el.items = [
      { id: 'a', rects: [{ x: 0, y: 0, width: 10, height: 10 }] },
      { id: 'b', rects: [{ x: 80, y: 80, width: 10, height: 10 }] },
    ];
    const count = (part: string): number => el.shadowRoot!.querySelectorAll(`[part="${part}"]`).length;
    large.append(el);
    await el.updateComplete;
    await twoFrames();
    expect([count('rect-target'), count('highlight-actions')]).to.deep.equal([2, 0]);
    // updateComplete settles in microtasks, before any resize observation can be delivered.
    small.append(el);
    await el.updateComplete;
    expect([count('rect-target'), count('highlight-actions')], 'crowded').to.deep.equal([0, 1]);
    await twoFrames();
    large.append(el);
    await el.updateComplete;
    expect([count('rect-target'), count('highlight-actions')], 'roomy').to.deep.equal([2, 0]);
  });
});

describe('highlightHitAreasOverlap scale', () => {
  it('decides vertically stacked full-width lines without a quadratic sweep', () => {
    const count = 40_000;
    const lines = Array.from({ length: count }, (_, index) => [{ x: 0, y: (index / count) * 100, width: 100, height: (0.5 / count) * 100 }]);
    const started = performance.now();
    expect(highlightHitAreasOverlap(lines, { width: 800, height: count }, 0)).to.equal(false);
    expect(performance.now() - started).to.be.below(1_500);
  });

  it('still finds a cross-item overlap and ignores same-item overlaps', () => {
    expect(highlightHitAreasOverlap([
      [{ x: 0, y: 0, width: 50, height: 10 }, { x: 10, y: 0, width: 50, height: 10 }],
      [{ x: 0, y: 50, width: 50, height: 10 }],
    ], { width: 100, height: 100 }, 0)).to.equal(false);
    expect(highlightHitAreasOverlap([
      [{ x: 0, y: 0, width: 50, height: 10 }],
      [{ x: 40, y: 5, width: 50, height: 10 }],
    ], { width: 100, height: 100 }, 0)).to.equal(true);
    expect(highlightHitAreasOverlap([
      [{ x: 0, y: 0, width: 10, height: 100 }],
      [{ x: 20, y: 0, width: 10, height: 100 }],
      [{ x: 40, y: 0, width: 10, height: 100 }],
    ], { width: 100, height: 100 }, 0)).to.equal(false);
    expect(highlightHitAreasOverlap([
      [{ x: 0, y: 0, width: 10, height: 10 }],
      [{ x: 30, y: 30, width: 10, height: 10 }],
    ], { width: 100, height: 100 }, 40)).to.equal(true);
  });
});

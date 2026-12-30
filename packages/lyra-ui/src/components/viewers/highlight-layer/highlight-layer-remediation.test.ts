import { fixture, expect, html, waitUntil } from '@open-wc/testing';
import '../../lr-highlight-layer.js';
import type { LyraHighlightLayer, HighlightLayerItem } from '../../lr-highlight-layer.js';
import { setForcedColors, setReducedMotion } from '../../../../test/wtr-media.js';
import { toRgba } from '../../../../test/color-contrast.js';
import { collectionTruncationWarningKey } from '../../../internal/collection-snapshot.js';
import { expectDevWarning } from '../../../../test/expected-dev-warnings.js';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';

const ITEMS: HighlightLayerItem[] = [
  { id: 'a', rects: [{ x: 10, y: 10, width: 20, height: 5 }], label: 'Zone A' },
  { id: 'b', rects: [{ x: 10, y: 60, width: 20, height: 5 }] },
];

function targets(el: LyraHighlightLayer): HTMLElement[] {
  return [...el.shadowRoot!.querySelectorAll<HTMLElement>('[data-item-action]')];
}

describe('lr-highlight-layer remediation', () => {
  it('reads at most 1,000 rectangle positions per item', async () => {
    const rects = Array.from({ length: 1_005 }, (_, index) => ({ x: index % 100, y: 0, width: 1, height: 1 }));
    const el = await fixture<LyraHighlightLayer>(html`<lr-highlight-layer .items=${[{ id: 'wide', rects }]}></lr-highlight-layer>`);
    expect(el.items[0]!.rects.length).to.equal(1_000);
    expect(el.shadowRoot!.querySelectorAll('[part="rect"]').length).to.equal(1_000);
  });

  it('reports in itemsTruncated that items or rectangles were left out', async () => {
    const rect = { x: 1, y: 1, width: 1, height: 1 };
    const el = await fixture<LyraHighlightLayer>(html`<lr-highlight-layer .items=${ITEMS}></lr-highlight-layer>`);
    expect(el.itemsTruncated, 'everything kept').to.equal(false);
    el.items = [{ id: 'full', rects: Array.from({ length: 1_000 }, () => rect) }];
    expect(el.itemsTruncated, 'at the rectangle limit').to.equal(false);
    el.items = [{ id: 'wide', rects: Array.from({ length: 1_001 }, () => rect) }];
    expect(el.itemsTruncated, 'over the rectangle limit').to.equal(true);
    el.items = el.items;
    expect(el.itemsTruncated, 'the kept snapshot assigned again').to.equal(true);
    el.items = [{ id: ' ', rects: [rect] }, { id: 'bad', rects: [{ ...rect, x: Number.NaN }] }];
    expect(el.itemsTruncated, 'invalid records are no limit').to.equal(false);
    expectDevWarning(collectionTruncationWarningKey(el.localName, 'items'));
    el.items = Array.from({ length: 10_001 }, (_, index) => ({ id: `item-${index}`, rects: [] }));
    expect(el.itemsTruncated, 'over the item limit').to.equal(true);
    el.items = Array.from({ length: 9_000 }, (_, index) => ({ id: `item-${index}`, rects: [{ ...rect }] }));
    expect(el.items.length, 'the value budget keeps fewer').to.be.lessThan(9_000);
    expect(el.itemsTruncated, 'over the value budget').to.equal(true);
    el.items = [];
    expect(el.itemsTruncated, 'cleared').to.equal(false);
  });

  it('cuts a very long rectangle list without losing the highlight or the ones after it', async () => {
    const rect = { x: 1, y: 1, width: 1, height: 1 };
    const el = await fixture<LyraHighlightLayer>(html`<lr-highlight-layer></lr-highlight-layer>`);
    const distinct = (length: number) => Array.from({ length }, (_, index) => ({ ...rect, x: index % 90 }));
    for (const [name, rects] of [['distinct', distinct(60_000)], ['shared', Array.from({ length: 10_001 }, () => rect)]] as const) {
      el.items = [{ id: 'huge', rects }, { id: 'next', rects: [rect] }];
      expect(el.items.map((item) => [item.id, item.rects.length]), name).to.deep.equal([['huge', 1_000], ['next', 1]]);
      expect(el.itemsTruncated, name).to.equal(true);
    }
    el.items = [{ id: ' ', rects: distinct(60_000) }, { id: 'valid', rects: [rect] }];
    expect(el.items.map((item) => item.id), 'after an invalid item').to.deep.equal(['valid']);
    expect(el.itemsTruncated, 'an invalid item is no loss').to.equal(false);
    // Nine lists of 1,000 rectangles fit in the value budget; the tenth is cut where it ends.
    expectDevWarning(collectionTruncationWarningKey(el.localName, 'items'));
    el.items = Array.from({ length: 12 }, (_, index) => ({ id: `list-${index}`, rects: distinct(1_000) }));
    expect(el.items.length, 'lists within the budget').to.equal(10);
    expect(el.items[8]!.rects.length).to.equal(1_000);
    expect(el.items[9]!.rects.length).to.be.within(900, 999);
    expect(el.itemsTruncated, 'lists over the budget').to.equal(true);
    // Rectangles used again count once per position, which also bounds what is drawn.
    const list = distinct(1_000);
    const sharing = (length: number) => Array.from({ length }, (_, index) => ({ id: `item-${index}`, rects: list }));
    el.items = sharing(40);
    expect([el.items.length, el.itemsTruncated], 'one shared list').to.deep.equal([40, false]);
    el.items = sharing(5_000);
    expect(el.items.reduce((sum, item) => sum + item.rects.length, 0), 'rectangles to draw').to.be.within(40_000, 50_000);
    expect(el.itemsTruncated, 'a shared list over the budget').to.equal(true);
    el.items = [];
  });

  it('does not report a loss for input that holds no highlight', async () => {
    const rect = { x: 1, y: 1, width: 1, height: 1 };
    const el = await fixture<LyraHighlightLayer>(html`<lr-highlight-layer .items=${ITEMS}></lr-highlight-layer>`);
    const rects = Array.from({ length: 10_001 }, () => rect);
    const inputs: Record<string, [unknown, number]> = {
      object: [Object.fromEntries(rects.map((_, index) => [`k${index}`, 1])), 0],
      map: [new Map(rects.map((_, index) => [index, index])), 0],
      set: [new Set(rects.map((_, index) => index)), 0],
      'repeated id': [[{ id: 'a', rects: [rect] }, { id: 'a', rects }], 1],
    };
    for (const [name, [input, kept]] of Object.entries(inputs)) {
      el.items = input as HighlightLayerItem[];
      expect(el.items.length, name).to.equal(kept);
      expect(el.itemsTruncated, name).to.equal(false);
    }
    const hostile = Object.defineProperty({ rects: [rect] }, 'id', { enumerable: true, get: () => 'x' });
    el.items = [hostile, ITEMS[0]] as HighlightLayerItem[];
    expect([el.items.length, el.itemsTruncated], 'an item that cannot be read').to.deep.equal([1, true]);
  });

  it('accepts DOMRect geometry and keeps the newest list a proxied one assigns while it is read', async () => {
    const el = await fixture<LyraHighlightLayer>(html`<lr-highlight-layer></lr-highlight-layer>`);
    el.items = [{ id: 'native', rects: [new DOMRect(1, 2, 3, 4)] }];
    expect(el.items[0]!.rects[0]).to.deep.equal({ x: 1, y: 2, width: 3, height: 4 });
    let assigned = false;
    el.items = new Proxy([ITEMS[1]!], {
      getOwnPropertyDescriptor(target, key) {
        if (!assigned) { assigned = true; el.items = [ITEMS[0]!]; }
        return Reflect.getOwnPropertyDescriptor(target, key);
      },
    });
    expect(el.items.map((item) => item.id)).to.deep.equal(['a']);
  });

  it('keeps the snapshot and flash on identity reassignment and clears the flash on replacement or disconnect', async () => {
    const el = await fixture<LyraHighlightLayer>(html`<lr-highlight-layer .items=${ITEMS}></lr-highlight-layer>`);
    const snapshot = el.items;
    const hasFlash = () => el.shadowRoot!.querySelector('[data-flash]') !== null;
    el.flash('a');
    await el.updateComplete;

    for (const source of [ITEMS, snapshot]) {
      el.items = source;
      await el.updateComplete;
      expect(el.items === snapshot).to.equal(true);
      expect(hasFlash()).to.equal(true);
    }

    el.items = [...ITEMS];
    await el.updateComplete;
    expect(hasFlash()).to.equal(false);
    el.flash('a');
    await el.updateComplete;
    expect(hasFlash()).to.equal(true);
    el.remove();
    await el.updateComplete;
    expect(hasFlash()).to.equal(false);
  });

  const modified: Array<[string, KeyboardEventInit]> = [
    ['Ctrl', { ctrlKey: true }],
    ['Meta', { metaKey: true }],
    ['Alt', { altKey: true }],
    ['IME composition', { isComposing: true }],
    ['auto-repeat', { repeat: true }],
  ];
  for (const [name, init] of modified) {
    it(`leaves Enter alone and unactivated under ${name}`, async () => {
      const el = await fixture<LyraHighlightLayer>(html`<lr-highlight-layer .items=${ITEMS}></lr-highlight-layer>`);
      let activations = 0;
      el.addEventListener('lr-highlight-activate', () => (activations += 1));
      const event = new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true, ...init });
      targets(el)[0]!.dispatchEvent(event);
      expect(event.defaultPrevented).to.be.false;
      expect(activations).to.equal(0);
    });
  }

  it('does not cancel Alt+ArrowRight, so browser history navigation still works', async () => {
    const el = await fixture<LyraHighlightLayer>(html`<lr-highlight-layer .items=${ITEMS}></lr-highlight-layer>`);
    const event = new KeyboardEvent('keydown', { key: 'ArrowRight', altKey: true, bubbles: true, cancelable: true });
    targets(el)[0]!.dispatchEvent(event);
    expect(event.defaultPrevented).to.be.false;
  });

  it('disables activation immediately when switched to pure paint', async () => {
    const el = await fixture<LyraHighlightLayer>(html`<lr-highlight-layer .items=${ITEMS}></lr-highlight-layer>`);
    const target = targets(el)[0]!;
    let activations = 0;
    el.addEventListener('lr-highlight-activate', () => activations++);
    el.withoutInteraction = true;
    target.click();
    const event = new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true });
    target.dispatchEvent(event);
    expect(activations).to.equal(0);
    expect(event.defaultPrevented).to.equal(false);
    await el.updateComplete;
    expect(targets(el).length).to.equal(0);
  });

  it('still activates on a plain Enter', async () => {
    const el = await fixture<LyraHighlightLayer>(html`<lr-highlight-layer .items=${ITEMS}></lr-highlight-layer>`);
    await focusByKeyboard(targets(el)[0]!);
    let activations = 0;
    el.addEventListener('lr-highlight-activate', () => (activations += 1));
    const event = new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true });
    targets(el)[0]!.dispatchEvent(event);
    expect(event.defaultPrevented).to.be.true;
    expect(activations).to.equal(1);
  });

  it('treats a whitespace-only item label as absent', async () => {
    const el = await fixture<LyraHighlightLayer>(html`
      <lr-highlight-layer .items=${[{ id: 'w', label: '   ', rects: [{ x: 1, y: 1, width: 5, height: 5 }] }]}></lr-highlight-layer>
    `);
    expect(targets(el)[0]!.getAttribute('aria-label')).to.equal('Highlight 1 of 1');
  });

  it('names the group with the default for a whitespace-only host label', async () => {
    const el = await fixture<LyraHighlightLayer>(html`
      <lr-highlight-layer aria-label="   " .items=${ITEMS}></lr-highlight-layer>
    `);
    const label = el.shadowRoot!.querySelector('[part="base"]')!.getAttribute('aria-label');
    expect(label).to.be.a('string');
    expect(label!.trim().length).to.be.greaterThan(0);
  });

  it('keeps only sanitized finite rectangles in the snapshot', async () => {
    const el = await fixture<LyraHighlightLayer>(html`<lr-highlight-layer></lr-highlight-layer>`);
    el.items = [{ id: 'x', rects: [{ x: Number.NaN, y: 0, width: 1, height: 1 }, { x: 2, y: 3, width: 4, height: 5 }] }];
    await el.updateComplete;
    expect(el.items[0]!.rects).to.have.length(1);
    expect(el.items[0]!.rects[0]!.x).to.equal(2);
  });

  it('refreshes when a re-assigned list differs', async () => {
    const el = await fixture<LyraHighlightLayer>(html`<lr-highlight-layer .items=${ITEMS}></lr-highlight-layer>`);
    el.items = [{ ...ITEMS[0]!, rects: [{ x: 50, y: 50, width: 5, height: 5 }] }];
    await el.updateComplete;
    expect(el.shadowRoot!.querySelector<HTMLElement>('[part="rect"]')!.style.left).to.equal('50%');
  });

  it('draws the active highlight with a heavier outline than a hovered one', async () => {
    const el = await fixture<LyraHighlightLayer>(html`
      <lr-highlight-layer .items=${ITEMS} active-highlight-id="a"></lr-highlight-layer>
    `);
    const rects = [...el.shadowRoot!.querySelectorAll<HTMLElement>('[part="rect"]')];
    const active = parseFloat(getComputedStyle(rects[0]!).outlineWidth);
    const resting = parseFloat(getComputedStyle(rects[1]!).outlineWidth);
    const medium = parseFloat(getComputedStyle(el).getPropertyValue('--lr-border-width-medium') || '2');
    expect(active).to.be.greaterThan(resting);
    expect(active).to.be.greaterThan(medium);
  });

  it('paints every default tone and the transient flash with a translucent fill', async () => {
    const tones = ['accent', 'success', 'warning', 'danger', 'neutral'] as const;
    const items = tones.map((tone) => ({ ...ITEMS[0]!, id: tone, tone }));
    const el = await fixture<LyraHighlightLayer>(html`
      <lr-highlight-layer without-interaction .items=${items}></lr-highlight-layer>
    `);
    const rects = [...el.shadowRoot!.querySelectorAll<HTMLElement>('[part="rect"]')];
    expect(rects.length).to.equal(tones.length);
    for (const [index, rect] of rects.entries()) {
      const style = getComputedStyle(rect);
      expect(toRgba(style.backgroundColor)[3], tones[index]).to.be.within(1, 77);
      expect(toRgba(style.outlineColor)[3], tones[index]).to.equal(255);
    }
    el.flash('accent');
    await el.updateComplete;
    expect(rects[0]!.hasAttribute('data-flash')).to.be.true;
    expect(toRgba(getComputedStyle(rects[0]!).backgroundColor)[3]).to.be.within(1, 77);
  });

  it('applies independent resting and active outline widths, including zero', async () => {
    const el = await fixture<LyraHighlightLayer>(html`
      <lr-highlight-layer .items=${ITEMS} active-highlight-id="a"></lr-highlight-layer>
    `);
    el.style.setProperty('--lr-highlight-layer-outline-width', '2px');
    el.style.setProperty('--lr-highlight-layer-active-outline-width', '0px');
    const [first, second] = el.shadowRoot!.querySelectorAll<HTMLElement>('[part="rect"]');
    expect(getComputedStyle(first!).outlineWidth).to.equal('0px');
    expect(getComputedStyle(second!).outlineWidth).to.equal('2px');
    el.activeHighlightId = 'b';
    await el.updateComplete;
    expect(getComputedStyle(first!).outlineWidth).to.equal('2px');
    expect(getComputedStyle(second!).outlineWidth).to.equal('0px');
  });

  it('preserves a transparent fill and a visible system-color flash in forced colors', async function () {
    try {
      await setForcedColors('active');
      if (!matchMedia('(forced-colors: active)').matches) this.skip();
      const el = await fixture<LyraHighlightLayer>(html`
        <lr-highlight-layer without-interaction .items=${ITEMS}></lr-highlight-layer>
      `);
      el.style.setProperty('--lr-highlight-layer-accent-bg', 'red');
      el.style.setProperty('--lr-highlight-layer-flash-bg', 'red');
      const rect = el.shadowRoot!.querySelector<HTMLElement>('[part="rect"]')!;
      expect(toRgba(getComputedStyle(rect).backgroundColor)[3]).to.equal(0);
      expect(getComputedStyle(rect).outlineStyle).to.equal('solid');
      el.flash('a');
      await el.updateComplete;
      const style = getComputedStyle(rect);
      expect(toRgba(style.backgroundColor)[3]).to.equal(0);
      expect(toRgba(style.outlineColor)[3]).to.be.greaterThan(0);
      expect(style.outlineStyle).to.equal('dashed');
    } finally {
      await setForcedColors('none');
    }
  });

  it('keeps a lasting non-opaque cue for a flash under reduced motion', async () => {
    await setReducedMotion('reduce');
    try {
      const el = await fixture<LyraHighlightLayer>(html`<lr-highlight-layer .items=${ITEMS}></lr-highlight-layer>`);
      el.style.setProperty('--lr-highlight-layer-active-outline-width', '4px');
      el.flash('a');
      await el.updateComplete;
      await new Promise((resolve) => setTimeout(resolve, 150));
      const rect = el.shadowRoot!.querySelector<HTMLElement>('[part="rect"][data-flash]');
      expect(rect !== null, 'flash cue still present after 150ms').to.be.true;
      const style = getComputedStyle(rect!);
      // WebKit can keep a shared stylesheet's media result stale after an emulation switch; the
      // paint assertions apply once the reduced-motion rule is the one in effect.
      if (style.animationName === 'none') {
        const sibling = el.shadowRoot!.querySelector<HTMLElement>('[part="rect"]:not([data-flash])')!;
        expect(style.backgroundColor).to.equal(getComputedStyle(sibling).backgroundColor);
        expect(style.outlineWidth).to.equal('4px');
      }
      await waitUntil(() => el.shadowRoot!.querySelector('[data-flash]') === null, 'the flash cue never cleared');
    } finally {
      await setReducedMotion('no-preference');
    }
  });

  it('rehomes keyboard focus when the focused item stays but loses every valid rectangle', async () => {
    const el = await fixture<LyraHighlightLayer>(html`<lr-highlight-layer .items=${ITEMS}></lr-highlight-layer>`);
    await focusByKeyboard(targets(el)[0]!);
    el.items = [{ ...ITEMS[0]!, rects: [] }, ITEMS[1]!];
    await el.updateComplete;
    expect((el.shadowRoot!.activeElement as HTMLElement | null)?.dataset['id']).to.equal('b');
  });

  it('lets the overlap action list take the pointer and marks the current action visibly', async () => {
    const wrapper = await fixture<HTMLElement>(html`
      <div style="position:relative; width:200px; height:200px">
        <lr-highlight-layer active-highlight-id="second" .items=${[
          { id: 'first', label: 'First', rects: [{ x: 50, y: 50, width: 1, height: 1 }] },
          { id: 'second', label: 'Second', rects: [{ x: 51, y: 50, width: 1, height: 1 }] },
        ]}></lr-highlight-layer>
      </div>
    `);
    const el = wrapper.querySelector('lr-highlight-layer') as LyraHighlightLayer;
    await el.updateComplete;
    const list = el.shadowRoot!.querySelector<HTMLElement>('[part="highlight-actions"]')!;
    const [first, second] = [...el.shadowRoot!.querySelectorAll<HTMLElement>('[part="highlight-action"]')];
    expect([getComputedStyle(list).pointerEvents, getComputedStyle(first!).outlineStyle, getComputedStyle(second!).outlineStyle])
      .to.deep.equal(['auto', 'none', 'solid']);
  });

  it('clears cached box geometry across disconnect and adoption and ignores keyboard events while inert', async () => {
    const tight = await fixture<HTMLElement>(html`
      <div style="position:relative; width:100px; height:100px">
        <lr-highlight-layer .items=${[
          { id: 'first', label: 'First', rects: [{ x: 10, y: 10, width: 1, height: 1 }] },
          { id: 'second', label: 'Second', rects: [{ x: 30, y: 10, width: 1, height: 1 }] },
        ]}></lr-highlight-layer>
      </div>
    `);
    const el = tight.querySelector<LyraHighlightLayer>('lr-highlight-layer')!;
    await el.updateComplete;
    await waitUntil(() => el.shadowRoot!.querySelector('[part="highlight-actions"]') !== null);

    let activations = 0;
    el.addEventListener('lr-highlight-activate', () => { activations += 1; });
    tight.setAttribute('inert', '');
    targets(el)[0]!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
    expect(activations).to.equal(0);
    tight.removeAttribute('inert');
    el.inert = true;
    targets(el)[0]!.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true, cancelable: true }));
    expect(activations).to.equal(0);
    el.inert = false;

    const wide = await fixture<HTMLElement>(html`<div style="position:relative; width:1000px; height:200px"></div>`);
    el.remove();
    expect((el as unknown as { boxSize?: DOMRectReadOnly }).boxSize).to.equal(undefined);
    wide.append(el);
    await el.updateComplete;
    await waitUntil(() => el.shadowRoot!.querySelector('[part="highlight-actions"]') === null);

    const frame = document.createElement('iframe');
    document.body.append(frame);
    try {
      frame.contentDocument!.body.append(el);
      expect((el as unknown as { boxSize?: DOMRectReadOnly }).boxSize).to.equal(undefined);
    } finally {
      frame.remove();
    }
  });
});

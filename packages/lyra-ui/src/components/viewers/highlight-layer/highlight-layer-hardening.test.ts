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

  it('skips an unreadable record and keeps those around it', async () => {
    const { proxy, revoke } = Proxy.revocable({}, {});
    revoke();
    const rect = { x: 1, y: 1, width: 2, height: 2 };
    const el = await fixture<LyraHighlightLayer>(html`<lr-highlight-layer></lr-highlight-layer>`);
    el.items = [{ id: 'a', rects: [rect] }, proxy, { id: 'b', rects: [proxy, rect] }] as unknown as HighlightLayerItem[];
    expect(el.items.map((item) => [item.id, item.rects.length])).to.deep.equal([['a', 1], ['b', 1]]);
    expect(el.itemsTruncated).to.equal(true);
  });

  for (const actionList of [false, true]) {
    it(`activates the pressed highlight or none when a listener replaces the items first (action list: ${actionList})`, async () => {
      const item = (id: string): HighlightLayerItem => ({ id, rects: [{ x: 1, y: 1, width: 2, height: 2 }] });
      const el = await fixture<LyraHighlightLayer>(html`<lr-highlight-layer .actionList=${actionList}></lr-highlight-layer>`);
      const activated: string[] = [];
      el.addEventListener('lr-highlight-activate', (event) => activated.push(event.detail.highlightId));
      let next: HighlightLayerItem[] = [];
      for (const type of ['keydown', 'click']) {
        el.addEventListener(type, () => { el.items = next; }, { capture: true });
      }
      const cases: [HighlightLayerItem[], string[]][] = [
        [[item('b')], []], [[], []], [[{ id: 'a', rects: [] }], []], [[item('b'), item('a')], ['a', 'a']],
      ];
      for (const [replacement, expected] of cases) {
        activated.length = 0;
        for (const event of [new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, composed: true, cancelable: true }),
          new MouseEvent('click', { bubbles: true, composed: true })]) {
          el.items = [item('a')];
          await el.updateComplete;
          next = replacement;
          el.shadowRoot!.querySelector('[data-item-action]')!.dispatchEvent(event);
        }
        expect(activated, JSON.stringify(replacement)).to.deep.equal(expected);
      }
    });
  }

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

  it('coalesces resize observations in one frame, skips redundant renders when overlap is unchanged, and caches calc() token probes', async () => {
    const wrapper = await fixture<HTMLDivElement>(html`
      <div style="position: relative; width: 400px; height: 400px;">
        <lr-highlight-layer
          style="--lr-icon-button-size: max(2.25rem, 36px);"
          .items=${[
            { id: 'a', rects: [{ x: 0, y: 0, width: 10, height: 10 }] },
            { id: 'b', rects: [{ x: 80, y: 80, width: 10, height: 10 }] },
          ]}
        ></lr-highlight-layer>
      </div>
    `);
    const el = wrapper.querySelector<LyraHighlightLayer>('lr-highlight-layer')!;
    await el.updateComplete;
    await twoFrames();

    let renders = 0;
    const origRender = el.render.bind(el);
    el.render = () => {
      renders += 1;
      return origRender();
    };
    let probesAdded = 0;
    const origAppend = el.shadowRoot!.append.bind(el.shadowRoot!);
    el.shadowRoot!.append = (...nodes: (Node | string)[]) => {
      probesAdded += nodes.length;
      origAppend(...nodes);
    };

    try {
      // Resizing across non-overlapping widths performs zero Lit re-renders and zero DOM probes.
      wrapper.style.width = '360px';
      await twoFrames();
      wrapper.style.width = '320px';
      await twoFrames();
      expect(renders).to.equal(0);
      expect(probesAdded).to.equal(0);

      // Resizing into a crowded box flips to actionList with 1 render and still zero extra DOM probes.
      wrapper.style.width = '40px';
      wrapper.style.height = '40px';
      await twoFrames();
      await el.updateComplete;
      expect(el.shadowRoot!.querySelector('[part="highlight-actions"]') !== null).to.equal(true);
      expect(renders).to.equal(1);
      expect(probesAdded).to.equal(0);

      // Changing host font-size invalidates the token cache cleanly.
      el.style.fontSize = '20px';
      wrapper.style.width = '420px';
      wrapper.style.height = '420px';
      await twoFrames();
      await el.updateComplete;
      expect(el.shadowRoot!.querySelector('[part="highlight-actions"]') === null).to.equal(true);
      expect(probesAdded).to.equal(1);

      // Viewport-unit expressions bypass the static cache so viewport changes re-resolve live.
      el.style.setProperty('--lr-icon-button-size', 'calc(5vw + 16px)');
      wrapper.style.width = '440px';
      await twoFrames();
      expect(probesAdded).to.equal(2);

      // So do container units, whose value follows an ancestor's size.
      el.style.setProperty('--lr-icon-button-size', 'calc(5cqi + 16px)');
      wrapper.style.width = '450px';
      await twoFrames();
      const before = probesAdded;
      wrapper.style.width = '460px';
      await twoFrames();
      expect(probesAdded).to.be.greaterThan(before);
    } finally {
      el.render = origRender;
      el.shadowRoot!.append = origAppend;
    }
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

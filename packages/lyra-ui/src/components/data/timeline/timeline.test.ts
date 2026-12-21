import { twoFrames as nextFrames } from '../../../../test/frames.js';
import { expectLocaleFallback } from '../../../../test/expected-locale-fallbacks.js';
import { fixture, expect, html, oneEvent } from '@open-wc/testing';
import '../../lr-timeline.js';
import '../../lr-timeline-item.js';
import type { LyraTimeline } from '../../lr-timeline.js';
import type { LyraTimelineItem } from '../../lr-timeline-item.js';
import { renderedTemplateWhitespace } from '../../../../test/rendered-whitespace.js';

expectLocaleFallback('ar-u-nu-arab', ['timeline']);

it('renders with default orientation="vertical" and role="list" on [part~="base"]', async () => {
  const el = (await fixture(html`<lr-timeline></lr-timeline>`)) as LyraTimeline;
  expect(el.orientation).to.equal('vertical');
  expect(el.getAttribute('orientation')).to.equal('vertical');
  const base = el.shadowRoot!.querySelector('[part~="base"]')!;
  expect(base.getAttribute('role')).to.equal('list');
});

it('orientation="horizontal" reflects the attribute', async () => {
  const el = (await fixture(html`<lr-timeline orientation="horizontal"></lr-timeline>`)) as LyraTimeline;
  expect(el.getAttribute('orientation')).to.equal('horizontal');
});

it('normalizes invalid orientation attributes and property assignments to vertical', async () => {
  const el = (await fixture(html`<lr-timeline orientation="diagonal"></lr-timeline>`)) as LyraTimeline;
  expect(el.orientation).to.equal('vertical');
  expect(el.getAttribute('orientation')).to.equal('vertical');

  el.orientation = 'diagonal' as never;
  await el.updateComplete;
  expect(el.orientation).to.equal('vertical');
  expect(el.getAttribute('orientation')).to.equal('vertical');
});

it('uses the stable collision threshold before a hidden timeline has an axis allocation', async () => {
  const el = await fixture<LyraTimeline>(html`
    <lr-timeline style="display: none" scale="time" collision="cluster">
      <lr-timeline-item .timestamp=${new Date('2026-01-01T00:00:00Z')}>A</lr-timeline-item>
      <lr-timeline-item .timestamp=${new Date('2026-01-01T00:00:00Z')}>B</lr-timeline-item>
    </lr-timeline>
  `);
  const threshold = (el as unknown as { clusterCollisionThreshold(): number })
    .clusterCollisionThreshold();
  expect(threshold).to.equal(0.015);
});

it('reflects orientation and item variant when assigned as properties so CSS state follows', async () => {
  const el = (await fixture(
    html`<lr-timeline><lr-timeline-item>Only</lr-timeline-item></lr-timeline>`,
  )) as LyraTimeline;
  const item = el.querySelector('lr-timeline-item')!;

  el.orientation = 'horizontal';
  item.variant = 'danger';
  await Promise.all([el.updateComplete, item.updateComplete]);

  expect(el.getAttribute('orientation')).to.equal('horizontal');
  expect(item.getAttribute('variant')).to.equal('danger');
  expect(getComputedStyle(item.shadowRoot!.querySelector('[part~="base"]') as HTMLElement).flexDirection).to.equal(
    'column',
  );
});

it('contains an unbroken title inside a 320px vertical allocation', async () => {
  const wrapper = await fixture(html`
    <div style="inline-size: 320px">
      <lr-timeline>
        <lr-timeline-item>${'unbroken'.repeat(200)}</lr-timeline-item>
      </lr-timeline>
    </div>
  `);
  const timeline = wrapper.querySelector('lr-timeline') as HTMLElement;
  const item = wrapper.querySelector('lr-timeline-item') as HTMLElement;
  const title = item.shadowRoot!.querySelector('[part="title"]') as HTMLElement;
  expect(timeline.scrollWidth).to.be.at.most(320);
  expect(title.scrollWidth).to.be.at.most(title.clientWidth);
});

it('orientation="horizontal" actually reorients a slotted item -- marker above content, not beside it', async () => {
  const vertical = (await fixture(
    html`<lr-timeline><lr-timeline-item>Only</lr-timeline-item></lr-timeline>`,
  )) as LyraTimeline;
  const verticalItem = vertical.querySelector('lr-timeline-item')!;
  const verticalBase = verticalItem.shadowRoot!.querySelector('[part~="base"]') as HTMLElement;
  expect(getComputedStyle(verticalBase).flexDirection).to.equal('row');

  const horizontal = (await fixture(
    html`<lr-timeline orientation="horizontal"><lr-timeline-item>Only</lr-timeline-item></lr-timeline>`,
  )) as LyraTimeline;
  const horizontalItem = horizontal.querySelector('lr-timeline-item')!;
  const horizontalBase = horizontalItem.shadowRoot!.querySelector('[part~="base"]') as HTMLElement;
  expect(getComputedStyle(horizontalBase).flexDirection).to.equal('column');
});

it('never scrolls vertically in horizontal orientation -- overflow-x:auto alone lets the y axis compute to auto too, which can show a phantom scrollbar', async () => {
  const el = (await fixture(html`<lr-timeline orientation="horizontal"></lr-timeline>`)) as LyraTimeline;
  const base = el.shadowRoot!.querySelector('[part~="base"]') as HTMLElement;
  expect(getComputedStyle(base).overflowY).to.equal('hidden');
});

it('resolves the accessible name to the localized "Timeline" by default', async () => {
  const el = (await fixture(html`<lr-timeline></lr-timeline>`)) as LyraTimeline;
  expect(el.shadowRoot!.querySelector('[part~="base"]')!.getAttribute('aria-label')).to.equal('Timeline');
});

it('a host aria-label overrides the localized default', async () => {
  const el = (await fixture(html`<lr-timeline aria-label="Deployment history"></lr-timeline>`)) as LyraTimeline;
  expect(el.shadowRoot!.querySelector('[part~="base"]')!.getAttribute('aria-label')).to.equal('Deployment history');
});

it('treats an explicitly empty aria-label as a real override, distinct from an omitted one', async () => {
  const el = (await fixture(html`<lr-timeline aria-label=""></lr-timeline>`)) as LyraTimeline;
  expect(el.shadowRoot!.querySelector('[part~="base"]')!.getAttribute('aria-label')).to.equal('');
});

it('honors a .strings override for the timeline key', async () => {
  const el = (await fixture(
    html`<lr-timeline .strings=${{ timeline: 'Chronologie' }}></lr-timeline>`,
  )) as LyraTimeline;
  expect(el.shadowRoot!.querySelector('[part~="base"]')!.getAttribute('aria-label')).to.equal('Chronologie');
});

it('exposes a live itemCount reflecting the slotted children, including on later add/remove', async () => {
  const el = (await fixture(
    html`<lr-timeline>
      <lr-timeline-item>First</lr-timeline-item>
      <lr-timeline-item>Second</lr-timeline-item>
    </lr-timeline>`,
  )) as LyraTimeline;
  expect(el.itemCount).to.equal(2);

  const slot = el.shadowRoot!.querySelector('slot') as HTMLSlotElement;
  const third = document.createElement('lr-timeline-item');
  third.textContent = 'Third';
  let changed = oneEvent(slot, 'slotchange');
  el.appendChild(third);
  await changed;
  await el.updateComplete;
  expect(el.itemCount).to.equal(3);

  changed = oneEvent(slot, 'slotchange');
  el.removeChild(third);
  await changed;
  await el.updateComplete;
  expect(el.itemCount).to.equal(2);
});

it('reports itemCount as 0 for an empty timeline', async () => {
  const el = (await fixture(html`<lr-timeline></lr-timeline>`)) as LyraTimeline;
  expect(el.itemCount).to.equal(0);
});

it('counts only slotted lr-timeline-item elements before and after slot changes', async () => {
  const el = (await fixture(
    html`<lr-timeline>
      <div>Unrelated default-slot element</div>
      <lr-timeline-item>Only event</lr-timeline-item>
    </lr-timeline>`,
  )) as LyraTimeline;
  expect(el.itemCount).to.equal(1);

  const unrelated = document.createElement('span');
  const slot = el.shadowRoot!.querySelector('slot') as HTMLSlotElement;
  const changed = oneEvent(slot, 'slotchange');
  el.append(unrelated);
  await changed;
  await el.updateComplete;
  expect(el.itemCount).to.equal(1);
});

it('suppresses the trailing rail on the last item only, reacting to DOM changes with no JS coordination', async () => {
  const el = (await fixture(
    html`<lr-timeline>
      <lr-timeline-item>First</lr-timeline-item>
      <lr-timeline-item>Second</lr-timeline-item>
      <lr-timeline-item>Third</lr-timeline-item>
    </lr-timeline>`,
  )) as LyraTimeline;
  const items = Array.from(el.querySelectorAll('lr-timeline-item'));
  const rails = items.map((item) => item.shadowRoot!.querySelector('[part~="rail"]') as HTMLElement);

  expect(getComputedStyle(rails[0]!).visibility).to.equal('visible');
  expect(getComputedStyle(rails[1]!).visibility).to.equal('visible');
  expect(getComputedStyle(rails[2]!).visibility).to.equal('hidden');

  el.removeChild(items[2]!);
  await el.updateComplete;
  const newLastRail = items[1]!.shadowRoot!.querySelector('[part~="rail"]') as HTMLElement;
  expect(getComputedStyle(newLastRail).visibility).to.equal('hidden');
});

it('is accessible with a realistic set of timeline items', async () => {
  const el = await fixture(html`
    <lr-timeline>
      <lr-timeline-item variant="success" .timestamp=${new Date()}>
        <span slot="icon">✅</span>
        Deployment succeeded
        <span slot="description">Version 3.4.0 shipped to production without incident.</span>
      </lr-timeline-item>
      <lr-timeline-item variant="brand" active>
        Running integration tests
        <span slot="description">See <a href="#log">the live log</a> for details.</span>
      </lr-timeline-item>
      <lr-timeline-item variant="neutral">Build started</lr-timeline-item>
    </lr-timeline>
  `);
  await expect(el).to.be.accessible();
});

it('mirrors a vertical timeline track to the inline-end side under dir="rtl"', async () => {
  const trackIsLeftOfContent = async (dir: 'ltr' | 'rtl'): Promise<boolean> => {
    const el = (await fixture(html`
      <lr-timeline dir=${dir} style="inline-size: 400px">
        <lr-timeline-item>First</lr-timeline-item>
        <lr-timeline-item>Second</lr-timeline-item>
      </lr-timeline>
    `)) as LyraTimeline;
    const item = el.querySelector('lr-timeline-item')!;
    const track = item.shadowRoot!.querySelector('[part="track"]')!.getBoundingClientRect();
    const content = item.shadowRoot!.querySelector('[part="content"]')!.getBoundingClientRect();
    return track.left < content.left;
  };
  expect(await trackIsLeftOfContent('ltr')).to.equal(true);
  expect(await trackIsLeftOfContent('rtl')).to.equal(false);
});

it('mirrors a horizontal timeline under dir="rtl"', async () => {
  const order = async (dir: 'ltr' | 'rtl'): Promise<boolean> => {
    const el = (await fixture(html`
      <lr-timeline dir=${dir} orientation="horizontal" style="inline-size: 600px">
        <lr-timeline-item>First</lr-timeline-item>
        <lr-timeline-item>Second</lr-timeline-item>
        <lr-timeline-item>Third</lr-timeline-item>
      </lr-timeline>
    `)) as LyraTimeline;
    const [first, last] = [el.querySelector('lr-timeline-item:first-child')!, el.querySelector('lr-timeline-item:last-child')!];
    return first.getBoundingClientRect().left < last.getBoundingClientRect().left;
  };
  expect(await order('ltr')).to.equal(true);
  expect(await order('rtl')).to.equal(false);
});

describe('overflow observation of items', () => {
  /** Counts, per observed element, the live ResizeObserver instances watching it. */
  function trackResizeObservers(): { watchers(target: Element): number; restore(): void } {
    const Native = window.ResizeObserver;
    const live = new Set<Set<Element>>();
    window.ResizeObserver = class extends Native {
      private readonly targets = new Set<Element>();
      constructor(callback: ResizeObserverCallback) { super(callback); live.add(this.targets); }
      override observe(target: Element, options?: ResizeObserverOptions): void { this.targets.add(target); super.observe(target, options); }
      override unobserve(target: Element): void { this.targets.delete(target); super.unobserve(target); }
      override disconnect(): void { this.targets.clear(); super.disconnect(); }
    };
    return {
      watchers: (target) => [...live].filter((targets) => targets.has(target)).length,
      restore: () => { window.ResizeObserver = Native; },
    };
  }

  it('stops observing an item that moved into another connected timeline', async () => {
    const tracker = trackResizeObservers();
    try {
      const wrapper = await fixture<HTMLElement>(html`<div>
        <lr-timeline id="source"><lr-timeline-item id="moved">Moved</lr-timeline-item></lr-timeline>
        <lr-timeline id="destination"><lr-timeline-item>Kept</lr-timeline-item></lr-timeline>
      </div>`);
      const [source, destination] = [...wrapper.querySelectorAll<LyraTimeline>('lr-timeline')];
      await Promise.all([source!.updateComplete, destination!.updateComplete]);
      await nextFrames();
      const moved = wrapper.querySelector('#moved')!;
      expect(tracker.watchers(moved)).to.equal(1);
      destination!.append(moved);
      await nextFrames();
      await Promise.all([source!.updateComplete, destination!.updateComplete]);
      expect(tracker.watchers(moved)).to.equal(1);
    } finally {
      tracker.restore();
    }
  });

  it('stops observing items for overflow once the timeline switches to the time scale', async () => {
    const tracker = trackResizeObservers();
    try {
      const el = await fixture<LyraTimeline>(html`<lr-timeline><lr-timeline-item id="only">Only</lr-timeline-item></lr-timeline>`);
      await nextFrames();
      const item = el.querySelector('#only')!;
      expect(tracker.watchers(item)).to.equal(1);
      el.scale = 'time';
      await el.updateComplete;
      await nextFrames();
      // Only the time-scale geometry observer still watches it.
      expect(tracker.watchers(item)).to.equal(1);
    } finally {
      tracker.restore();
    }
  });
});

describe('blank list names', () => {
  for (const [name, markup] of [
    ['aria-label', html`<lr-timeline aria-label="   " label="History"><lr-timeline-item>A</lr-timeline-item></lr-timeline>`],
    ['label', html`<lr-timeline label="   "><lr-timeline-item>A</lr-timeline-item></lr-timeline>`],
  ] as const) {
    it(`never names the list with a whitespace-only ${name}`, async () => {
      const el = await fixture<LyraTimeline>(markup);
      const expected = name === 'aria-label' ? 'History' : 'Timeline';
      expect(el.shadowRoot!.querySelector('[part~="base"]')!.getAttribute('aria-label')).to.equal(expected);
    });
  }
});

it('adds no template whitespace to the frame and item parts under white-space: pre', async () => {
  const el = await fixture<LyraTimeline>(html`<lr-timeline style="white-space: pre"
    ><lr-timeline-item with-opposite .timestamp=${new Date('2000-01-01T00:00:00Z')}
      >Title<span slot="opposite">Opposite</span><span slot="description">Description</span></lr-timeline-item
    ></lr-timeline
  >`);
  const item = el.querySelector<LyraTimelineItem>('lr-timeline-item')!;
  await item.updateComplete;
  const owned = new Set<Node>([el.shadowRoot!, item.shadowRoot!]);
  expect(renderedTemplateWhitespace(el, { allow: (text) => !owned.has(text.getRootNode()) })).to.deep.equal([]);
});

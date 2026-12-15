import { expectLabelInName } from '../../../../test/reviewed-labels.js';
import { twoFrames as nextFrames } from '../../../../test/frames.js';
import { expectLocaleFallback } from '../../../../test/expected-locale-fallbacks.js';
import { fixture, expect, html, oneEvent, waitUntil } from '@open-wc/testing';
import { sendKeys } from '@web/test-runner-commands';
import '../../lr-timeline.js';
import '../../lr-timeline-item.js';
import type { LyraTimeline } from '../../lr-timeline.js';
import type { LyraTimelineItem } from '../../lr-timeline-item.js';
import { resetMouse, sendMouse } from '../../../../test/wtr-mouse.js';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import { setForcedColors } from '../../../../test/wtr-media.js';
import { renderedTemplateWhitespace } from '../../../../test/rendered-whitespace.js';

/** Two animation frames, long enough for the overflow controller's `ResizeObserver` callback to
 *  have landed on top of the synchronous measurement it already does in `hostUpdated()`. */

expectLocaleFallback('ar-u-nu-arab', ['timeline']);

it('renders with default orientation="vertical" and role="list" on [part~="base"]', async () => {
  const el = (await fixture(html`<lr-timeline></lr-timeline>`)) as LyraTimeline;
  expect(el.orientation).to.equal('vertical');
  expect(el.getAttribute('orientation')).to.equal('vertical');
  const base = el.shadowRoot!.querySelector('[part~="base"]')!;
  expect(base.getAttribute('role')).to.equal('list');
});

describe('hostile focus ownership', () => {
  it('contains a throwing owner activeElement getter while preparing cluster focus repair', async () => {
    const el = (await fixture(html`<lr-timeline><lr-timeline-item></lr-timeline-item></lr-timeline>`)) as LyraTimeline;
    const prior = Object.getOwnPropertyDescriptor(document, 'activeElement');
    const item = el.querySelector('lr-timeline-item') as HTMLElement;
    const itemRoot = item.shadowRoot!;
    const itemActivePrior = Object.getOwnPropertyDescriptor(itemRoot, 'activeElement');
    const nestedFocus = document.createElement('button');
    itemRoot.append(nestedFocus);
    let unavailable = true;
    Object.defineProperty(document, 'activeElement', {
      configurable: true,
      get(): Element {
        if (unavailable) throw new TypeError('active element unavailable');
        return { nodeType: 1 } as Element;
      },
    });
    try {
      const internals = el as unknown as {
        captureClusterFocusRepair(clusters: readonly unknown[]): unknown;
      };
      expect(internals.captureClusterFocusRepair([])).to.equal(undefined);
      unavailable = false;
      Object.defineProperty(itemRoot, 'activeElement', {
        configurable: true,
        get(): Element {
          return nestedFocus;
        },
      });
      expect(
        internals.captureClusterFocusRepair([{ offset: 0, items: [item] }])
      ).to.equal(undefined);
    } finally {
      if (prior) Object.defineProperty(document, 'activeElement', prior);
      else delete (document as unknown as { activeElement?: unknown }).activeElement;
      if (itemActivePrior)
        Object.defineProperty(itemRoot, 'activeElement', itemActivePrior);
      else
        delete (itemRoot as unknown as { activeElement?: unknown }).activeElement;
      nestedFocus.remove();
    }
  });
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

it('coalesces repeated cluster measurements into one owner-realm animation frame', () => {
  const originalRequest = window.requestAnimationFrame;
  const originalCancel = window.cancelAnimationFrame;
  let scheduled = 0;
  const cancelled: number[] = [];
  window.requestAnimationFrame = () => {
    scheduled += 1;
    return 321;
  };
  window.cancelAnimationFrame = (handle) => {
    cancelled.push(handle);
  };
  // Frames belong to the connected host's document, so a detached timeline schedules none.
  const el = document.createElement('lr-timeline') as LyraTimeline;
  document.body.append(el);
  try {
    const internals = el as unknown as {
      scheduleClusterMeasurement(): void;
      cancelClusterMeasurement(): void;
    };
    scheduled = 0;
    internals.scheduleClusterMeasurement();
    internals.scheduleClusterMeasurement();
    expect(scheduled).to.equal(1);
    internals.cancelClusterMeasurement();
    expect(cancelled).to.deep.equal([321]);
  } finally {
    window.requestAnimationFrame = originalRequest;
    window.cancelAnimationFrame = originalCancel;
    el.remove();
  }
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

it('adds a themeable edge fade to the horizontal scroll strip once it actually overflows', async () => {
  // Reads the real computed mask off the rendered [part~="base"] instead of substring-matching
  // the exported stylesheet source, which would still pass even if the rule's selector never
  // actually matched (e.g. only applies once orientation="horizontal" is set).
  const el = (await fixture(html`
    <lr-timeline orientation="horizontal" style="display: block; max-inline-size: 90px">
      <lr-timeline-item style="flex: 0 0 200px">Deployed build 4821</lr-timeline-item>
      <lr-timeline-item style="flex: 0 0 200px">Rolled back to 4820</lr-timeline-item>
      <lr-timeline-item style="flex: 0 0 200px">Opened INC-3311</lr-timeline-item>
    </lr-timeline>
  `)) as LyraTimeline;
  const base = el.shadowRoot!.querySelector('[part~="base"]') as HTMLElement;
  await nextFrames();
  expect(base.scrollWidth).to.be.greaterThan(base.clientWidth);
  expect(getComputedStyle(el).getPropertyValue('--lr-scroll-fade-size').trim()).to.equal('2rem');
  expect(getComputedStyle(base).maskImage).to.contain('linear-gradient');

  el.style.setProperty('--lr-scroll-fade-size', '13px');
  expect(getComputedStyle(base).maskImage).to.contain('13px');
});

it('removes forced-colors masks while every scroll position remains visibly reachable in both directions', async () => {
  try {
    await setForcedColors('active');
    for (const direction of ['ltr', 'rtl'] as const) {
      const el = (await fixture(html`
        <lr-timeline
          dir=${direction}
          orientation="horizontal"
          style="display: block; max-inline-size: 90px"
        >
          <lr-timeline-item style="flex: 0 0 200px">Start</lr-timeline-item>
          <lr-timeline-item style="flex: 0 0 200px">Middle</lr-timeline-item>
          <lr-timeline-item style="flex: 0 0 200px">End</lr-timeline-item>
        </lr-timeline>
      `)) as LyraTimeline;
      const base = el.shadowRoot!.querySelector('[part~="base"]') as HTMLElement;
      const items = Array.from(el.querySelectorAll<HTMLElement>('lr-timeline-item'));
      await nextFrames();

      const computed = getComputedStyle(base);
      expect(base.scrollWidth).to.be.greaterThan(base.clientWidth);
      expect(computed.maskImage).to.equal('none');
      expect(computed.webkitMaskImage).to.equal('none');
      expect(computed.overflowX).to.equal('auto');

      for (const item of items) {
        item.scrollIntoView({ block: 'nearest', inline: 'center' });
        await nextFrames();
        const viewport = base.getBoundingClientRect();
        const target = item.getBoundingClientRect();
        expect(target.right).to.be.greaterThan(viewport.left);
        expect(target.left).to.be.lessThan(viewport.right);
      }
    }
  } finally {
    await setForcedColors('none');
  }
});

describe('horizontal scroll tab stop', () => {
  /** A horizontal timeline is a scroll container whose slotted items are deliberately passive --
   *  the class doc's "no roving-tabindex or per-event selection model" contract. With nothing
   *  tabbable inside it and only `tabindex="-1"` on the container, an overflowing strip was
   *  unreachable by keyboard: axe's `scrollable-region-focusable` (WCAG 2.1.1) violation, and the
   *  off-screen events could not be read at all without a pointer. Same defect, same fix, as
   *  `<lr-stepper readonly>`. */
  const overflowingStrip = () => html`
    <lr-timeline
      orientation="horizontal"
      aria-label="Deployment history"
      style="display: block; max-inline-size: 90px"
    >
      <lr-timeline-item style="flex: 0 0 200px">Deployed build 4821</lr-timeline-item>
      <lr-timeline-item style="flex: 0 0 200px">Rolled back to 4820</lr-timeline-item>
      <lr-timeline-item style="flex: 0 0 200px">Opened INC-3311</lr-timeline-item>
    </lr-timeline>
  `;

  it('gives an overflowing horizontal strip a real tab stop, because nothing inside it is tabbable', async () => {
    const el = (await fixture(overflowingStrip())) as LyraTimeline;
    const base = el.shadowRoot!.querySelector('[part~="base"]') as HTMLElement;
    await nextFrames();

    expect(base.scrollWidth, 'sanity: the strip must genuinely overflow').to.be.greaterThan(
      base.clientWidth,
    );
    expect(base.getAttribute('tabindex'), 'the scroll container is keyboard reachable').to.equal(
      '0',
    );
    await expect(el).to.be.accessible();
  });

  it('leaves a horizontal strip that fits out of the tab order', async () => {
    const el = (await fixture(
      html`<lr-timeline orientation="horizontal"><lr-timeline-item>Only</lr-timeline-item></lr-timeline>`,
    )) as LyraTimeline;
    const base = el.shadowRoot!.querySelector('[part~="base"]') as HTMLElement;
    await nextFrames();

    expect(base.scrollWidth - base.clientWidth, 'sanity: the strip must fit').to.be.at.most(1);
    expect(base.getAttribute('tabindex'), 'nothing to scroll to owes no tab stop').to.equal('-1');
    await expect(el).to.be.accessible();
  });

  it('leaves the vertical default out of the tab order, where the strip never scrolls inline', async () => {
    const el = (await fixture(html`
      <lr-timeline style="display: block; max-inline-size: 90px">
        <lr-timeline-item style="flex: 0 0 200px">Deployed build 4821</lr-timeline-item>
        <lr-timeline-item style="flex: 0 0 200px">Rolled back to 4820</lr-timeline-item>
      </lr-timeline>
    `)) as LyraTimeline;
    const base = el.shadowRoot!.querySelector('[part~="base"]') as HTMLElement;
    await nextFrames();

    expect(getComputedStyle(base).overflowX, 'sanity: the vertical axis never scrolls').to.equal(
      'visible',
    );
    expect(base.getAttribute('tabindex')).to.equal('-1');
  });

  it('adds and drops the stop as the same strip starts and stops overflowing, with no host update in between', async () => {
    const el = (await fixture(overflowingStrip())) as LyraTimeline;
    const base = el.shadowRoot!.querySelector('[part~="base"]') as HTMLElement;
    await nextFrames();
    expect(base.getAttribute('tabindex'), 'starts overflowing').to.equal('0');

    el.style.maxInlineSize = '2000px';
    await waitUntil(
      () => base.getAttribute('tabindex') === '-1',
      'the stop was never dropped once the strip fit again',
    );

    el.style.maxInlineSize = '90px';
    await waitUntil(
      () => base.getAttribute('tabindex') === '0',
      'the stop never came back once the strip overflowed again',
    );
  });

  it('reaches the stop by Tab and paints the shared focus ring on it', async () => {
    // Keyboard modality is what makes :focus-visible match; a bare focus() does not match it
    // reliably across engines.
    const wrapper = await fixture<HTMLElement>(html`
      <div>
        <button id="before">before</button>
        <lr-timeline data-lr-theme-scope
          orientation="horizontal"
          aria-label="Deployment history"
          style="display: block; max-inline-size: 90px; --lr-focus-ring-width: 3px; --lr-focus-ring-color: rgb(1, 2, 3); --lr-focus-ring-offset: 4px"
        >
          <lr-timeline-item style="flex: 0 0 200px">Deployed build 4821</lr-timeline-item>
          <lr-timeline-item style="flex: 0 0 200px">Rolled back to 4820</lr-timeline-item>
        </lr-timeline>
      </div>
    `);
    const el = wrapper.querySelector('lr-timeline') as LyraTimeline;
    await el.updateComplete;
    const base = el.shadowRoot!.querySelector('[part~="base"]') as HTMLElement;
    await nextFrames();
    expect(base.getAttribute('tabindex'), 'sanity: the stop exists').to.equal('0');

    wrapper.querySelector<HTMLElement>('#before')!.focus();
    await sendKeys({ press: 'Tab' });
    await waitUntil(
      () => base.matches(':focus-visible'),
      'Tab never reached the horizontal scroll stop',
    );

    const ring = getComputedStyle(base);
    expect(ring.outlineStyle).to.equal('solid');
    expect(ring.outlineWidth).to.equal('3px');
    expect(ring.outlineColor).to.equal('rgb(1, 2, 3)');
    expect(ring.outlineOffset).to.equal('4px');
  });
});

it('leaves a horizontal strip that fits completely unmasked', async () => {
  // The regression this guards: the fade used to be painted unconditionally, dimming the first
  // and last item of a strip with nothing to scroll to.
  const el = (await fixture(
    html`<lr-timeline orientation="horizontal"><lr-timeline-item>Only</lr-timeline-item></lr-timeline>`,
  )) as LyraTimeline;
  const base = el.shadowRoot!.querySelector('[part~="base"]') as HTMLElement;
  await nextFrames();
  expect(base.scrollWidth - base.clientWidth).to.be.at.most(1);
  expect(getComputedStyle(base).maskImage).to.equal('none');
});

it("flips the edge fade on once a slotted item's own content grows, without any host update or [part=\"base\"] resize/scroll", async () => {
  // The gap this guards: ScrollOverflowController's plain ResizeObserver only watches
  // [part~="base"]'s own border box. A slotted <lr-timeline-item>'s content (a longer title, a web
  // font finishing its swap, an icon loading) can grow scrollWidth without base's own box
  // changing at all -- [part~="base"] is a block-level flex container with no width of its own
  // (see timeline.styles.ts), so `max-inline-size` genuinely pins its own border box regardless
  // of content, unlike a shrink-to-fit box that would just grow along with it. `scrollbar-width:
  // none` additionally removes the classic scrollbar's own reserved block-axis space, so the fits
  // -> overflows transition itself cannot change base's clientHeight and spuriously re-trigger
  // the existing plain ResizeObserver for an unrelated reason. Leaving `scrollLeft` untouched at
  // its default `0` avoids Chromium re-firing a genuine native `scroll` event whenever an
  // overflowing strip's `scrollWidth` changes while scrolled away from position `0` -- itself a
  // real, useful side effect of this fix's new scroll listener, but not the one this test
  // targets. Growing the item via an explicit flex-basis (mirroring the fixture already used
  // above) gives a deterministic box growth, and setting it directly on the rendered item
  // (bypassing any host property, so no Lit re-render/hostUpdated() run happens either) isolates
  // the ResizeObserver path from the synchronous hostUpdated() measurement.
  const el = (await fixture(
    html`<lr-timeline orientation="horizontal" style="display: block; max-inline-size: 280px">
      <lr-timeline-item>A</lr-timeline-item>
      <lr-timeline-item>B</lr-timeline-item>
    </lr-timeline>`,
  )) as LyraTimeline;
  const base = el.shadowRoot!.querySelector('[part~="base"]') as HTMLElement;
  base.style.scrollbarWidth = 'none';
  await nextFrames();
  expect(
    base.scrollWidth - base.clientWidth,
    'sanity check: the strip must fit before the content grows',
  ).to.be.at.most(1);
  expect(base.hasAttribute('data-scroll-overflow')).to.be.false;

  const clientWidthBefore = base.clientWidth;
  const clientHeightBefore = base.clientHeight;

  const lastItem = el.querySelectorAll('lr-timeline-item')[1] as HTMLElement;
  lastItem.style.flex = '0 0 400px';
  await nextFrames();

  expect(
    base.clientWidth,
    "sanity check: base's own inline border box must not have changed",
  ).to.equal(clientWidthBefore);
  expect(
    base.clientHeight,
    "sanity check: base's own block border box must not have changed either",
  ).to.equal(clientHeightBefore);
  expect(base.scrollLeft, 'sanity check: never programmatically scrolled').to.equal(0);
  expect(base.scrollWidth).to.be.greaterThan(base.clientWidth);
  expect(base.hasAttribute('data-scroll-overflow')).to.be.true;
  expect(getComputedStyle(base).maskImage).to.contain('linear-gradient');
});

it('fades only the reachable logical edge, RTL-aware, instead of dimming an edge already fully in view', async () => {
  for (const direction of ['ltr', 'rtl'] as const) {
    const el = (await fixture(
      html`<lr-timeline
        dir=${direction}
        orientation="horizontal"
        style="display: block; max-inline-size: 90px"
      >
        <lr-timeline-item style="flex: 0 0 200px">Deployed build 4821</lr-timeline-item>
        <lr-timeline-item style="flex: 0 0 200px">Rolled back to 4820</lr-timeline-item>
        <lr-timeline-item style="flex: 0 0 200px">Opened INC-3311</lr-timeline-item>
      </lr-timeline>`,
    )) as LyraTimeline;
    const base = el.shadowRoot!.querySelector('[part~="base"]') as HTMLElement;
    await nextFrames();
    expect(base.scrollWidth, `${direction} sanity: must overflow`).to.be.greaterThan(
      base.clientWidth,
    );
    expect(base.hasAttribute('data-scroll-start'), `${direction} initial start`).to.be.false;
    expect(base.hasAttribute('data-scroll-end'), `${direction} initial end`).to.be.true;

    const maximum = base.scrollWidth - base.clientWidth;
    base.scrollLeft = direction === 'rtl' ? -maximum : maximum;
    base.dispatchEvent(new Event('scroll'));
    expect(base.hasAttribute('data-scroll-start'), `${direction} final start`).to.be.true;
    expect(base.hasAttribute('data-scroll-end'), `${direction} final end`).to.be.false;
  }
});

it('actually renders no mask under forced colors, in both LTR and RTL, while only one logical edge is reachable', async () => {
  // Stylesheet-text substring checks cannot catch a specificity regression: the one-sided mask
  // rules use more attribute selectors (higher specificity) than the forced-colors override's
  // plain [data-scroll-overflow] selector, so without the :where()-wrapping that keeps their
  // specificity pinned to the baseline, the gradient mask would keep winning the cascade even
  // under forced-colors. Assert the real computed style, not the source text.
  try {
    await setForcedColors('active');
    for (const direction of ['ltr', 'rtl'] as const) {
      const el = (await fixture(
        html`<lr-timeline
          dir=${direction}
          orientation="horizontal"
          style="display: block; max-inline-size: 90px"
        >
          <lr-timeline-item style="flex: 0 0 200px">Start</lr-timeline-item>
          <lr-timeline-item style="flex: 0 0 200px">Middle</lr-timeline-item>
          <lr-timeline-item style="flex: 0 0 200px">End</lr-timeline-item>
        </lr-timeline>`,
      )) as LyraTimeline;
      const base = el.shadowRoot!.querySelector('[part~="base"]') as HTMLElement;
      await nextFrames();
      expect(base.hasAttribute('data-scroll-overflow'), `${direction} sanity: overflowing`).to.be
        .true;
      expect(base.hasAttribute('data-scroll-end'), `${direction} sanity: one-sided state`).to.be
        .true;
      expect(getComputedStyle(base).maskImage, `${direction} forced-colors mask`).to.equal(
        'none',
      );
    }
  } finally {
    await setForcedColors('none');
  }
});

it('keeps the edge fade opaque when a consumer themes the shadow color translucent', async () => {
  // The regression this guards: the mask's opaque stops used to be var(--lr-color-shadow), a
  // documented consumer theming input. A mask reads alpha only, so a translucent shadow theme
  // dropped mask alpha across the whole strip rather than just its edges.
  const el = (await fixture(html`
    <lr-timeline data-lr-theme-scope
      orientation="horizontal"
      style="display: block; max-inline-size: 90px; --lr-theme-color-shadow: rgb(0 0 0 / 0.25)"
    >
      <lr-timeline-item style="flex: 0 0 200px">Deployed build 4821</lr-timeline-item>
      <lr-timeline-item style="flex: 0 0 200px">Rolled back to 4820</lr-timeline-item>
      <lr-timeline-item style="flex: 0 0 200px">Opened INC-3311</lr-timeline-item>
    </lr-timeline>
  `)) as LyraTimeline;
  const base = el.shadowRoot!.querySelector('[part~="base"]') as HTMLElement;
  await nextFrames();
  const mask = getComputedStyle(base).maskImage;
  expect(mask).to.contain('linear-gradient');
  expect(mask).to.not.contain('0.25');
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

describe('scale="time"', () => {
  // Deliberately uneven: two events days apart, the third decades later. Under the default flow
  // layout all three look equidistant, which is the reported defect.
  const UNEVEN = html`
    <lr-timeline scale="time">
      <lr-timeline-item .timestamp=${new Date('2000-01-01T00:00:00Z')}>Founded</lr-timeline-item>
      <lr-timeline-item .timestamp=${new Date('2000-01-11T00:00:00Z')}>Incorporated</lr-timeline-item>
      <lr-timeline-item .timestamp=${new Date('2100-01-01T00:00:00Z')}>Centenary</lr-timeline-item>
    </lr-timeline>
  `;

  const offsets = (el: LyraTimeline): number[] =>
    Array.from(el.querySelectorAll('lr-timeline-item')).map((item) =>
      Number.parseFloat(
        (item as HTMLElement).style.getPropertyValue('--_lr-timeline-item-offset')
      )
    );

  it('defaults to flow, writing no offsets at all', async () => {
    const el = (await fixture(html`
      <lr-timeline>
        <lr-timeline-item .timestamp=${new Date('2000-01-01T00:00:00Z')}>A</lr-timeline-item>
        <lr-timeline-item .timestamp=${new Date('2100-01-01T00:00:00Z')}>B</lr-timeline-item>
      </lr-timeline>
    `)) as LyraTimeline;
    await el.updateComplete;
    expect(el.scale, 'unset default').to.equal('flow');
    expect(
      offsets(el).every((value) => Number.isNaN(value)),
      'no positional custom property is written in flow mode'
    ).to.be.true;
  });

  it('positions items at their true proportion of the range', async () => {
    const el = (await fixture(UNEVEN)) as LyraTimeline;
    await el.updateComplete;
    const [first, second, third] = offsets(el);
    expect(first, 'the earliest event anchors the start').to.equal(0);
    expect(third, 'the latest event anchors the end').to.equal(100);
    // 10 days into a ~100-year span is a fraction of a percent — the whole point is that it is
    // nowhere near the 50% an evenly-spaced flow layout would give it.
    expect(second, 'the near-simultaneous event sits close to the first').to.be.lessThan(1);
    expect(second, 'but still after it').to.be.greaterThan(0);
  });

  it('honours an explicitly pinned range', async () => {
    const el = (await fixture(html`
      <lr-timeline scale="time">
        <lr-timeline-item .timestamp=${new Date('2000-01-01T00:00:00Z')}>A</lr-timeline-item>
        <lr-timeline-item .timestamp=${new Date('2000-01-02T00:00:00Z')}>B</lr-timeline-item>
      </lr-timeline>
    `)) as LyraTimeline;
    // Widen the axis to two days, so the second event lands at the halfway mark instead of the end.
    el.rangeStart = new Date('2000-01-01T00:00:00Z');
    el.rangeEnd = new Date('2000-01-03T00:00:00Z');
    await el.updateComplete;
    const [first, second] = offsets(el);
    expect(first).to.equal(0);
    expect(second, 'one day into a two-day pinned axis').to.be.closeTo(50, 0.001);
  });

  it('falls back to the derived range for a reversed or non-finite pin', async () => {
    const el = (await fixture(UNEVEN)) as LyraTimeline;
    el.rangeStart = new Date('2100-01-01T00:00:00Z');
    el.rangeEnd = new Date('2000-01-01T00:00:00Z');
    await el.updateComplete;
    const [first, , third] = offsets(el);
    expect(first, 'derived range still anchors at the earliest item').to.equal(0);
    expect(third, 'and ends at the latest').to.equal(100);
  });

  it('spreads untimestamped items evenly rather than stacking them at the origin', async () => {
    const el = (await fixture(html`
      <lr-timeline scale="time">
        <lr-timeline-item>No stamp A</lr-timeline-item>
        <lr-timeline-item>No stamp B</lr-timeline-item>
        <lr-timeline-item>No stamp C</lr-timeline-item>
      </lr-timeline>
    `)) as LyraTimeline;
    await el.updateComplete;
    expect(offsets(el), 'degrades to even distribution').to.deep.equal([0, 50, 100]);
  });

  it('clears the offsets again when switched back to flow', async () => {
    const el = (await fixture(UNEVEN)) as LyraTimeline;
    await el.updateComplete;
    expect(offsets(el).some((value) => value > 0), 'positioned first').to.be.true;

    el.scale = 'flow';
    await el.updateComplete;
    expect(
      offsets(el).every((value) => Number.isNaN(value)),
      'toggling back leaves no residue on the consumer DOM'
    ).to.be.true;
  });

  it('normalizes an unknown scale to flow', async () => {
    const el = (await fixture(html`<lr-timeline scale="nonsense"></lr-timeline>`)) as LyraTimeline;
    await el.updateComplete;
    expect(el.scale).to.equal('flow');
  });
});

it('actually offsets the rendered items, not just the custom property', async () => {
  // The custom property is inert unless the stylesheet consumes it, so assert real geometry --
  // silently-inert CSS is invisible to every other kind of check.
  const el = (await fixture(html`
    <lr-timeline scale="time" style="--lr-timeline-time-extent: 400px">
      <lr-timeline-item .timestamp=${new Date('2000-01-01T00:00:00Z')}>A</lr-timeline-item>
      <lr-timeline-item .timestamp=${new Date('2050-01-01T00:00:00Z')}>B</lr-timeline-item>
      <lr-timeline-item .timestamp=${new Date('2100-01-01T00:00:00Z')}>C</lr-timeline-item>
    </lr-timeline>
  `)) as LyraTimeline;
  await el.updateComplete;

  const [a, b, c] = Array.from(el.querySelectorAll('lr-timeline-item')).map(
    (item) => item.getBoundingClientRect().top
  );
  const hostTop = el.getBoundingClientRect().top;
  expect(a! - hostTop, 'first item sits at the axis origin').to.be.closeTo(0, 2);
  // ~50 of the ~100-year span, against a 400px extent.
  expect(b! - hostTop, 'midpoint event lands mid-axis').to.be.closeTo(200, 8);
  expect(c! - hostTop, 'last event lands at the far end').to.be.closeTo(400, 8);
});

describe('collision="stack"', () => {
  const lanes = (el: LyraTimeline): number[] =>
    Array.from(el.querySelectorAll('lr-timeline-item')).map((item) =>
      Number.parseFloat(
        (item as HTMLElement).style.getPropertyValue('--_lr-timeline-item-lane') || 'NaN'
      )
    );

  // Three events in the same year, then one far later: the reported shape, where same-period
  // collisions are the common case rather than the exception.
  const DENSE = html`
    <lr-timeline scale="time" collision="stack" style="--lr-timeline-time-extent: 400px">
      <lr-timeline-item .timestamp=${new Date('2000-01-01T00:00:00Z')}>A</lr-timeline-item>
      <lr-timeline-item .timestamp=${new Date('2000-01-02T00:00:00Z')}>B</lr-timeline-item>
      <lr-timeline-item .timestamp=${new Date('2000-01-03T00:00:00Z')}>C</lr-timeline-item>
      <lr-timeline-item .timestamp=${new Date('2100-01-01T00:00:00Z')}>D</lr-timeline-item>
    </lr-timeline>
  `;

  it('defaults to overlap, writing no lane at all', async () => {
    const el = (await fixture(html`
      <lr-timeline scale="time">
        <lr-timeline-item .timestamp=${new Date('2000-01-01T00:00:00Z')}>A</lr-timeline-item>
        <lr-timeline-item .timestamp=${new Date('2000-01-02T00:00:00Z')}>B</lr-timeline-item>
      </lr-timeline>
    `)) as LyraTimeline;
    await el.updateComplete;
    expect(el.collision, 'unset default').to.equal('overlap');
    expect(lanes(el).every((lane) => Number.isNaN(lane)), 'no lane property written').to.be.true;
  });

  it('gives colliding items their own cross-axis lane', async () => {
    const el = (await fixture(DENSE)) as LyraTimeline;
    await el.updateComplete;
    const [a, b, c] = lanes(el);
    expect([a, b, c], 'the three coincident events step apart').to.deep.equal([0, 1, 2]);
  });

  it('returns a distant item to lane 0 rather than inheriting the run depth', async () => {
    const el = (await fixture(DENSE)) as LyraTimeline;
    await el.updateComplete;
    expect(lanes(el)[3], 'a century later is not a collision').to.equal(0);
  });

  it('actually offsets the rendered items, not just the custom property', async () => {
    // Silently-inert CSS is invisible to every other kind of check, so assert real geometry.
    const el = (await fixture(DENSE)) as LyraTimeline;
    await el.updateComplete;
    const xs = Array.from(el.querySelectorAll('lr-timeline-item')).map(
      (item) => item.getBoundingClientRect().left
    );
    expect(xs[1]!, 'lane 1 is indented past lane 0').to.be.greaterThan(xs[0]!);
    expect(xs[2]!, 'lane 2 further still').to.be.greaterThan(xs[1]!);
    expect(xs[3]!, 'the distant item is back at the start').to.be.closeTo(xs[0]!, 1);
  });

  it('clears every lane when switched back to overlap', async () => {
    const el = (await fixture(DENSE)) as LyraTimeline;
    await el.updateComplete;
    expect(lanes(el).some((lane) => lane > 0), 'stacked first').to.be.true;

    el.collision = 'overlap';
    await el.updateComplete;
    expect(
      lanes(el).every((lane) => Number.isNaN(lane)),
      'no stale lane is left on any child'
    ).to.be.true;
  });

  it('normalizes an unknown collision mode to overlap', async () => {
    const el = (await fixture(
      html`<lr-timeline scale="time" collision="merge"></lr-timeline>`
    )) as LyraTimeline;
    await el.updateComplete;
    expect(el.collision).to.equal('overlap');
  });
});

describe('collision="cluster"', () => {
  const CLUSTERED = html`
    <lr-timeline
      scale="time"
      collision="cluster"
      style="--lr-timeline-time-extent: 400px"
    >
      <lr-timeline-item id="a" .timestamp=${new Date('2000-01-03T00:00:00Z')}
        >A</lr-timeline-item
      >
      <lr-timeline-item id="b" .timestamp=${new Date('2000-01-01T00:00:00Z')}
        >B</lr-timeline-item
      >
      <lr-timeline-item id="c" .timestamp=${new Date('2000-01-02T00:00:00Z')}
        >C</lr-timeline-item
      >
      <lr-timeline-item id="d" .timestamp=${new Date('2100-01-01T00:00:00Z')}
        >D</lr-timeline-item
      >
    </lr-timeline>
  `;

  const clusterButtons = (el: LyraTimeline): HTMLButtonElement[] =>
    Array.from(el.querySelectorAll<LyraTimelineItem>('lr-timeline-item')).flatMap(
      (item) =>
        Array.from(
          item.shadowRoot?.querySelectorAll<HTMLButtonElement>(
            '[part="cluster"]'
          ) ?? []
        )
    );

  const clusterHidden = (el: LyraTimeline): string[] =>
    Array.from(
      el.querySelectorAll<HTMLElement>('[data-lr-timeline-cluster-hidden]')
    ).map((item) => item.id);

  async function settleClusters(el: LyraTimeline): Promise<void> {
    await el.updateComplete;
    await el.updateComplete;
  }

  it('is opt-in: the existing overlap default never hides items or renders an action', async () => {
    const el = (await fixture(html`
      <lr-timeline scale="time">
        <lr-timeline-item .timestamp=${new Date('2000-01-01T00:00:00Z')}
          >A</lr-timeline-item
        >
        <lr-timeline-item .timestamp=${new Date('2000-01-02T00:00:00Z')}
          >B</lr-timeline-item
        >
      </lr-timeline>
    `)) as LyraTimeline;
    await settleClusters(el);

    expect(el.collision).to.equal('overlap');
    expect(clusterButtons(el)).to.have.lengthOf(0);
    expect(clusterHidden(el)).to.deep.equal([]);
  });

  it('replaces overlapping items with one semantic, natively focusable count marker', async () => {
    const el = (await fixture(CLUSTERED)) as LyraTimeline;
    await settleClusters(el);

    expect(el.collision).to.equal('cluster');
    expect(clusterHidden(el)).to.deep.equal(['b', 'c']);
    const buttons = clusterButtons(el);
    expect(buttons).to.have.lengthOf(1);
    expect(buttons[0]!.localName).to.equal('button');
    expect(buttons[0]!.type).to.equal('button');
    expect(buttons[0]!.hasAttribute('tabindex')).to.be.false;
    expect(buttons[0]!.hasAttribute('aria-expanded')).to.be.false;
    expect(buttons[0]!.getAttribute('aria-label')).to.equal(
      'Show timeline events (3)'
    );
    expect(buttons[0]!.textContent!.trim()).to.equal('3');
    expect((buttons[0]!.getRootNode() as ShadowRoot).host.getAttribute('role')).to.equal(
      'listitem'
    );
    const hitArea = buttons[0]!.getBoundingClientRect();
    expect(hitArea.width).to.be.at.least(36);
    expect(hitArea.height).to.be.at.least(36);
    expect(
      getComputedStyle(el.querySelector<HTMLElement>('#a')!).display
    ).to.not.equal('none');
    expect(
      getComputedStyle(el.querySelector<HTMLElement>('#b')!).display
    ).to.equal('none');
    expect(
      getComputedStyle(el.querySelector<HTMLElement>('#d')!).display
    ).to.not.equal('none');
  });

  it('emits a frozen, typed member snapshot in document order when clicked', async () => {
    const el = (await fixture(CLUSTERED)) as LyraTimeline;
    await settleClusters(el);
    const button = clusterButtons(el)[0]!;

    const pending = oneEvent(el, 'lr-cluster-activate');
    button.click();
    const event = await pending;

    expect(event.bubbles).to.be.true;
    expect(event.composed).to.be.true;
    expect(event.cancelable).to.be.false;
    expect(Object.isFrozen(event.detail)).to.be.true;
    expect(Object.isFrozen(event.detail.items)).to.be.true;
    expect(event.detail.items.length).to.equal(3);
    expect(event.detail.items[0] === el.querySelector('#a')).to.be.true;
    expect(
      event.detail.items.map((item: HTMLElement) => item.id)
    ).to.deep.equal(['a', 'b', 'c']);
  });

  it('keeps every member beyond the shared 10,000-entry snapshot boundary', async () => {
    const el = (await fixture(html`<lr-timeline></lr-timeline>`)) as LyraTimeline;
    const items = Array.from({ length: 10_001 }, () =>
      document.createElement('lr-timeline-item')
    );
    const pending = oneEvent(el, 'lr-cluster-activate');

    (
      el as unknown as {
        activateCluster(clusterItems: readonly LyraTimelineItem[]): void;
      }
    ).activateCluster(items);
    const event = await pending;

    expect(event.detail.items.length).to.equal(10_001);
    expect(event.detail.items[10_000] === items[10_000]).to.be.true;
    expect(Object.isFrozen(event.detail.items)).to.be.true;
  });

  it('is ignored with the default flow scale', async () => {
    const el = (await fixture(html`
      <lr-timeline collision="cluster">
        <lr-timeline-item .timestamp=${new Date('2000-01-01T00:00:00Z')}
          >A</lr-timeline-item
        >
        <lr-timeline-item .timestamp=${new Date('2000-01-01T00:00:00Z')}
          >B</lr-timeline-item
        >
      </lr-timeline>
    `)) as LyraTimeline;
    await settleClusters(el);

    expect(el.scale).to.equal('flow');
    expect(clusterButtons(el)).to.have.lengthOf(0);
    expect(clusterHidden(el)).to.deep.equal([]);
  });

  it('clusters coincident timestamps even when they are the only instant on the axis', async () => {
    const el = (await fixture(html`
      <lr-timeline scale="time" collision="cluster">
        <lr-timeline-item id="same-a" .timestamp=${new Date('2000-01-01T00:00:00Z')}
          >A</lr-timeline-item
        >
        <lr-timeline-item id="same-b" .timestamp=${new Date('2000-01-01T00:00:00Z')}
          >B</lr-timeline-item
        >
      </lr-timeline>
    `)) as LyraTimeline;
    await settleClusters(el);

    expect(clusterButtons(el)).to.have.lengthOf(1);
    expect(clusterHidden(el)).to.deep.equal(['same-b']);
  });

  for (const key of ['Enter', 'Space'] as const) {
    it(`supports real native ${key} activation with focus on the marker`, async () => {
      const el = (await fixture(CLUSTERED)) as LyraTimeline;
      await settleClusters(el);
      const button = clusterButtons(el)[0]!;
      await focusByKeyboard(button);

      const pending = oneEvent(el, 'lr-cluster-activate');
      await sendKeys({ press: key });
      const event = await pending;

      expect(event.detail.items.length).to.equal(3);
      expect((button.getRootNode() as ShadowRoot).activeElement === button).to.be.true;
    });
  }

  it('supports pointer activation through the full rendered hit area', async () => {
    const el = (await fixture(CLUSTERED)) as LyraTimeline;
    await settleClusters(el);
    const button = clusterButtons(el)[0]!;
    const rect = button.getBoundingClientRect();
    const pending = oneEvent(el, 'lr-cluster-activate');

    try {
      await sendMouse({
        type: 'click',
        position: [
          Math.round(rect.left + 1),
          Math.round(rect.top + 1),
        ],
      });
      const event = await pending;
      expect(event.detail.items.length).to.equal(3);
    } finally {
      await resetMouse();
    }
  });

  it('localizes and locale-number-formats the cluster action label', async () => {
    const el = (await fixture(html`
      <lr-timeline
        scale="time"
        collision="cluster"
        locale="ar-u-nu-arab"
        .strings=${{ timelineClusterCount: 'Count {count}' }}
      >
        <lr-timeline-item .timestamp=${new Date('2000-01-01T00:00:00Z')}
          >A</lr-timeline-item
        >
        <lr-timeline-item .timestamp=${new Date('2000-01-02T00:00:00Z')}
          >B</lr-timeline-item
        >
        <lr-timeline-item .timestamp=${new Date('2100-01-01T00:00:00Z')}
          >C</lr-timeline-item
        >
      </lr-timeline>
    `)) as LyraTimeline;
    await settleClusters(el);

    expect(clusterButtons(el)[0]!.getAttribute('aria-label')).to.equal(
      'Count ٢'
    );
  });

  it('keeps a clustered action in author-order Tab sequence before later item content', async () => {
    const wrapper = await fixture(html`
      <div>
        <button id="before">Before</button>
        <lr-timeline scale="time" collision="cluster">
          <lr-timeline-item id="ordered-a" .timestamp=${new Date('2000-01-01T00:00:00Z')}
            >A</lr-timeline-item
          >
          <lr-timeline-item id="ordered-b" .timestamp=${new Date('2000-01-02T00:00:00Z')}
            >B</lr-timeline-item
          >
          <lr-timeline-item .timestamp=${new Date('2100-01-01T00:00:00Z')}
            ><button id="later">Later action</button></lr-timeline-item
          >
        </lr-timeline>
      </div>
    `);
    const el = wrapper.querySelector('lr-timeline') as LyraTimeline;
    const before = wrapper.querySelector<HTMLButtonElement>('#before')!;
    const later = wrapper.querySelector<HTMLButtonElement>('#later')!;
    await settleClusters(el);

    before.focus();
    await sendKeys({ press: 'Tab' });
    expect(
      el.querySelector<HTMLElement>('#ordered-a')!.shadowRoot!.activeElement ===
        clusterButtons(el)[0]
    ).to.be.true;

    await sendKeys({ press: 'Tab' });
    expect(document.activeElement === later).to.be.true;
  });

  it('reclusters when a slotted item timestamp changes without a slot mutation', async () => {
    const el = (await fixture(CLUSTERED)) as LyraTimeline;
    await settleClusters(el);
    const a = el.querySelector<LyraTimelineItem>('#a')!;

    a.timestamp = new Date('2050-01-01T00:00:00Z');
    await a.updateComplete;
    await waitUntil(
      () => clusterHidden(el).join(',') === 'c',
      'timestamp change did not update cluster membership'
    );

    const pending = oneEvent(el, 'lr-cluster-activate');
    clusterButtons(el)[0]!.click();
    const event = await pending;
    expect(event.detail.items.map((item: HTMLElement) => item.id)).to.deep.equal([
      'b',
      'c',
    ]);
  });

  it('moves focus from item content into the cluster action when regrouping hides it', async () => {
    const el = (await fixture(html`
      <lr-timeline scale="time" collision="overlap">
        <lr-timeline-item id="focus-a" .timestamp=${new Date('2000-01-01T00:00:00Z')}
          ><a id="focus-link" href="#focus-target">A</a></lr-timeline-item
        >
        <lr-timeline-item .timestamp=${new Date('2000-01-02T00:00:00Z')}
          >B</lr-timeline-item
        >
        <lr-timeline-item .timestamp=${new Date('2100-01-01T00:00:00Z')}
          >C</lr-timeline-item
        >
      </lr-timeline>
    `)) as LyraTimeline;
    const link = el.querySelector<HTMLAnchorElement>('#focus-link')!;
    link.focus();
    expect(document.activeElement === link).to.be.true;

    el.collision = 'cluster';
    await waitUntil(
      () =>
        el.querySelector<HTMLElement>('#focus-a')!.shadowRoot!.activeElement ===
        clusterButtons(el)[0],
      'focus did not move into the new cluster action'
    );
  });

  it('returns focus to surviving item content when a focused cluster dissolves', async () => {
    const el = (await fixture(html`
      <lr-timeline scale="time" collision="cluster">
        <lr-timeline-item id="focus-a" .timestamp=${new Date('2000-01-01T00:00:00Z')}
          ><a id="focus-link" href="#focus-target">A</a></lr-timeline-item
        >
        <lr-timeline-item .timestamp=${new Date('2000-01-02T00:00:00Z')}
          >B</lr-timeline-item
        >
        <lr-timeline-item .timestamp=${new Date('2100-01-01T00:00:00Z')}
          >C</lr-timeline-item
        >
      </lr-timeline>
    `)) as LyraTimeline;
    await settleClusters(el);
    const link = el.querySelector<HTMLAnchorElement>('#focus-link')!;
    clusterButtons(el)[0]!.focus();

    el.collision = 'overlap';
    await waitUntil(
      () => document.activeElement === link,
      'focus did not return to the representative item content'
    );
  });

  it('applies the cluster size and color theme hooks to the rendered count pill', async () => {
    const el = (await fixture(CLUSTERED)) as LyraTimeline;
    el.style.setProperty('--lr-timeline-cluster-size', '28px');
    el.style.setProperty('--lr-timeline-cluster-bg', 'rgb(1, 2, 3)');
    el.style.setProperty('--lr-timeline-cluster-color', 'rgb(250, 251, 252)');
    await settleClusters(el);
    const count = clusterButtons(el)[0]!.querySelector<HTMLElement>(
      '[part="cluster-count"]'
    )!;
    const computed = getComputedStyle(count);
    await waitUntil(() => computed.backgroundColor === 'rgb(1, 2, 3)');

    expect(count.getBoundingClientRect().height).to.equal(28);
    expect(computed.backgroundColor).to.equal('rgb(1, 2, 3)');
    expect(computed.color).to.equal('rgb(250, 251, 252)');
  });

  it('places horizontal markers on logical inline-start, so RTL reverses the time axis', async () => {
    for (const direction of ['ltr', 'rtl'] as const) {
      const el = (await fixture(html`
        <lr-timeline
          dir=${direction}
          orientation="horizontal"
          scale="time"
          collision="cluster"
          style="--lr-timeline-time-extent: 400px"
        >
          <lr-timeline-item .timestamp=${new Date('2000-01-01T00:00:00Z')}
            >A</lr-timeline-item
          >
          <lr-timeline-item .timestamp=${new Date('2000-01-02T00:00:00Z')}
            >B</lr-timeline-item
          >
          <lr-timeline-item id="last" .timestamp=${new Date('2100-01-01T00:00:00Z')}
            >C</lr-timeline-item
          >
        </lr-timeline>
      `)) as LyraTimeline;
      await settleClusters(el);
      const marker = clusterButtons(el)[0]!.getBoundingClientRect();
      const last = el.querySelector<HTMLElement>('#last')!.getBoundingClientRect();

      if (direction === 'ltr') {
        expect(marker.left).to.be.lessThan(last.left);
      } else {
        expect(marker.left).to.be.greaterThan(last.left);
      }
    }
  });

  it('cleans hidden state after data shrinks below a cluster and on mode changes', async () => {
    const el = (await fixture(CLUSTERED)) as LyraTimeline;
    await settleClusters(el);
    const slot = el.shadowRoot!.querySelector('slot') as HTMLSlotElement;
    const a = el.querySelector<HTMLElement>('#a')!;
    const b = el.querySelector<HTMLElement>('#b')!;
    const c = el.querySelector<HTMLElement>('#c')!;

    let changed = oneEvent(slot, 'slotchange');
    b.remove();
    c.remove();
    await changed;
    await settleClusters(el);
    expect(clusterButtons(el)).to.have.lengthOf(0);
    expect(a.hasAttribute('data-lr-timeline-cluster-hidden')).to.be.false;
    expect(getComputedStyle(a).display).to.not.equal('none');
    expect(b.hasAttribute('data-lr-timeline-cluster-hidden')).to.be.false;
    expect(c.hasAttribute('data-lr-timeline-cluster-hidden')).to.be.false;

    changed = oneEvent(slot, 'slotchange');
    el.insertBefore(b, el.querySelector('#d'));
    await changed;
    await settleClusters(el);
    expect(clusterButtons(el)).to.have.lengthOf(1);

    el.collision = 'overlap';
    await settleClusters(el);
    expect(clusterButtons(el)).to.have.lengthOf(0);
    expect(clusterHidden(el)).to.deep.equal([]);
  });

  it('restores owned child state while disconnected and reapplies clustering on reconnect', async () => {
    const el = (await fixture(CLUSTERED)) as LyraTimeline;
    await settleClusters(el);
    const parent = el.parentElement!;
    expect(clusterHidden(el)).to.deep.equal(['b', 'c']);

    el.remove();
    expect(clusterHidden(el)).to.deep.equal([]);

    parent.append(el);
    await settleClusters(el);
    expect(clusterHidden(el)).to.deep.equal(['b', 'c']);
    expect(clusterButtons(el)).to.have.lengthOf(1);

    const pending = oneEvent(el, 'lr-cluster-activate');
    clusterButtons(el)[0]!.click();
    const event = await pending;
    expect(event.detail.items.map((item: HTMLElement) => item.id)).to.deep.equal([
      'a',
      'b',
      'c',
    ]);
  });

  it('handles 1,772 items while preserving a 42-item coincident cluster', async () => {
    const el = (await fixture(html`
      <lr-timeline scale="time" collision="cluster"></lr-timeline>
    `)) as LyraTimeline;
    el.rangeStart = 0;
    el.rangeEnd = 1_000_000;
    const fragment = document.createDocumentFragment();
    for (let index = 0; index < 1_772; index += 1) {
      const item = document.createElement('lr-timeline-item');
      item.id = `event-${index}`;
      item.timestamp =
        index < 42
          ? 0
          : 200_000 + ((index - 42) / (1_772 - 43)) * 800_000;
      fragment.append(item);
    }
    const slot = el.shadowRoot!.querySelector('slot') as HTMLSlotElement;
    const changed = oneEvent(slot, 'slotchange');
    el.append(fragment);
    await changed;
    await settleClusters(el);

    expect(el.itemCount).to.equal(1_772);
    const marker = clusterButtons(el).find(
      (button) => button.getAttribute('aria-label') === 'Show timeline events (42)'
    );
    expect(marker?.textContent?.trim()).to.equal('42');

    const pending = oneEvent(el, 'lr-cluster-activate');
    marker!.click();
    const event = await pending;
    expect(event.detail.items.length).to.equal(42);
    expect(event.detail.items[0].id).to.equal('event-0');
    expect(event.detail.items[41].id).to.equal('event-41');
  });

  it('keeps dense count-marker hit areas separate as action size and allocation change', async () => {
    const el = (await fixture(html`
      <lr-timeline
        scale="time"
        collision="cluster"
        style="--lr-timeline-time-extent: 800px"
      ></lr-timeline>
    `)) as LyraTimeline;
    el.rangeStart = 0;
    el.rangeEnd = 1_000;
    const fragment = document.createDocumentFragment();
    for (let index = 0; index < 100; index += 1) {
      const item = document.createElement('lr-timeline-item');
      item.timestamp = (index / 99) * 1_000;
      fragment.append(item);
    }
    const slot = el.shadowRoot!.querySelector('slot') as HTMLSlotElement;
    const changed = oneEvent(slot, 'slotchange');
    el.append(fragment);
    await changed;
    await settleClusters(el);

    await waitUntil(() => {
      const rects = clusterButtons(el)
        .map((button) => button.getBoundingClientRect())
        .sort((a, b) => a.top - b.top);
      return rects.every(
        (rect, index) => index === 0 || rect.top >= rects[index - 1]!.bottom - 1
      );
    }, 'cluster marker actions still overlap at the initial allocation');
    const wideCount = clusterButtons(el).length;
    expect(wideCount).to.be.greaterThan(1);

    await nextFrames();
    el.style.setProperty('--lr-timeline-cluster-size', '80px');
    await waitUntil(
      () => clusterButtons(el).length < wideCount,
      'cluster membership did not respond to a larger themed action'
    );
    const themedCount = clusterButtons(el).length;
    const themedRects = clusterButtons(el)
      .map((button) => button.getBoundingClientRect())
      .sort((a, b) => a.top - b.top);
    expect(
      themedRects.every(
        (rect, index) =>
          index === 0 || rect.top >= themedRects[index - 1]!.bottom - 1
      )
    ).to.be.true;

    el.style.setProperty('--lr-timeline-time-extent', '200px');
    await waitUntil(
      () => clusterButtons(el).length < themedCount,
      'cluster membership did not respond to the smaller axis allocation'
    );
    const narrowRects = clusterButtons(el)
      .map((button) => button.getBoundingClientRect())
      .sort((a, b) => a.top - b.top);
    expect(
      narrowRects.every(
        (rect, index) =>
          index === 0 || rect.top >= narrowRects[index - 1]!.bottom - 1
      )
    ).to.be.true;
  });

  it('has no axe violations in a populated clustered state', async () => {
    const el = (await fixture(CLUSTERED)) as LyraTimeline;
    await settleClusters(el);
    await expect(el).to.be.accessible({ ignoredRules: ['label-content-name-mismatch'] });
    await expectLabelInName(el, clusterButtons(el).map((target) => ({
      target, label: [target.querySelector('[part="cluster-count"]')!],
      reason: 'The cluster count is the visible label; the symbolic plus sign indicates additional events.',
    })));
  });
});

describe('slotted item allocation in scale="time"', () => {
  // box-sizing does not inherit across the slot boundary, so a slotted node keeps the outer tree's
  // value -- the UA's content-box for anything the author did not set. Every definite size the
  // time scale hands a slotted item would then allocate 100% to its CONTENT box and let its own
  // padding/border escape the host, with nothing to absorb the overshoot (these items are
  // absolutely positioned, so no flex or grid shrink applies).
  it('keeps a padded slotted item inside the host allocation', async () => {
    const el = (await fixture(html`
      <lr-timeline scale="time" style="inline-size: 400px; --lr-timeline-time-extent: 200px">
        <div id="raw-item" style="padding: 16px; border: 2px solid">Raw</div>
      </lr-timeline>
    `)) as LyraTimeline;
    await el.updateComplete;
    const base = el.shadowRoot!.querySelector('[part~="base"]') as HTMLElement;
    const item = el.querySelector<HTMLElement>('#raw-item')!;

    expect(
      item.getBoundingClientRect().width,
      'the item fills its allocation instead of overflowing it by its own padding and border',
    ).to.be.closeTo(base.clientWidth, 0.5);
  });

  it('keeps a padded stacked item inside the host allocation minus its lane indent', async () => {
    const el = (await fixture(html`
      <lr-timeline
        scale="time"
        collision="stack"
        style="inline-size: 400px; --lr-timeline-time-extent: 200px; --lr-timeline-collision-offset: 20px"
      >
        <div id="stacked-item" style="padding: 16px; border: 2px solid; --_lr-timeline-item-lane: 1">
          Raw
        </div>
      </lr-timeline>
    `)) as LyraTimeline;
    await el.updateComplete;
    const base = el.shadowRoot!.querySelector('[part~="base"]') as HTMLElement;
    const item = el.querySelector<HTMLElement>('#stacked-item')!;
    const rect = item.getBoundingClientRect();

    expect(rect.width, 'calc(100% - indent) is a border-box allocation').to.be.closeTo(
      base.clientWidth - 20,
      0.5,
    );
    expect(
      rect.right - base.getBoundingClientRect().left,
      'the stack stays inside the host, as the rule promises',
    ).to.be.at.most(base.clientWidth + 0.5);
  });
});

describe('scale="time" timestamps that are not instants', () => {
  const offsets = (el: LyraTimeline): number[] =>
    Array.from(el.querySelectorAll('lr-timeline-item')).map((item) =>
      Number.parseFloat((item as HTMLElement).style.getPropertyValue('--_lr-timeline-item-offset')),
    );

  it('spreads an unparseable string or invalid Date by position and places valid instants by time', async () => {
    const el = (await fixture(html`
      <lr-timeline scale="time">
        <lr-timeline-item .timestamp=${new Date('2000-01-01T00:00:00Z')}>First</lr-timeline-item>
        <lr-timeline-item .timestamp=${'not a date'}>Unparseable</lr-timeline-item>
        <lr-timeline-item .timestamp=${Date.UTC(2050, 0, 1)}>Numeric</lr-timeline-item>
        <lr-timeline-item .timestamp=${new Date(Number.NaN)}>Invalid</lr-timeline-item>
        <lr-timeline-item .timestamp=${new Date('2100-01-01T00:00:00Z')}>Last</lr-timeline-item>
      </lr-timeline>
    `)) as LyraTimeline;
    await el.updateComplete;
    const [first, unparseable, numeric, invalid, last] = offsets(el);
    expect(first).to.equal(0);
    expect(last).to.equal(100);
    expect(numeric, 'a numeric instant lands by time').to.be.closeTo(50, 0.1);
    expect(unparseable, 'an unparseable string keeps its position').to.equal(25);
    expect(invalid, 'an invalid Date keeps its position').to.equal(75);
  });
});

describe('hardened time-scale input', () => {
  const offsetOf = (item: Element) => (item as HTMLElement).style.getPropertyValue('--_lr-timeline-item-offset');

  it('never runs a timestamp object conversion hook', async () => {
    let conversions = 0;
    const hostile = {
      toString() { conversions++; return '2000-01-01T00:00:00Z'; },
      valueOf() { conversions++; return 0; },
      [Symbol.toPrimitive]() { conversions++; return '2000-01-01T00:00:00Z'; },
    };
    const el = await fixture<LyraTimeline>(html`
      <lr-timeline scale="time">
        <lr-timeline-item .timestamp=${hostile as never}>Hostile</lr-timeline-item>
        <lr-timeline-item .timestamp=${0}>Epoch</lr-timeline-item>
        <lr-timeline-item .timestamp=${1000}>Later</lr-timeline-item>
      </lr-timeline>`);
    await el.updateComplete;
    await nextFrames();
    expect(conversions).to.equal(0);
  });

  it('places an item whose timestamp getter throws like an untimed one', async () => {
    const el = await fixture<LyraTimeline>(html`
      <lr-timeline scale="time">
        <lr-timeline-item .timestamp=${0}>Early</lr-timeline-item>
        <lr-timeline-item .timestamp=${500}>Hostile</lr-timeline-item>
        <lr-timeline-item .timestamp=${1000}>Late</lr-timeline-item>
      </lr-timeline>`);
    await nextFrames();
    const items = [...el.querySelectorAll<LyraTimelineItem>('lr-timeline-item')];
    // Armed after the item rendered, so only the timeline's own read meets the throwing getter.
    Object.defineProperty(items[1]!, 'timestamp', { configurable: true, get() { throw new Error('hostile'); } });
    try {
      el.rangeStart = 0;
      el.rangeEnd = 2000;
      await el.updateComplete;
      expect(items.map(offsetOf)).to.deep.equal(['0%', '50%', '50%']);
    } finally {
      delete (items[1] as unknown as Record<string, unknown>)['timestamp'];
    }
  });

  it('keeps offsets finite across a range spanning the whole number line', async () => {
    const el = await fixture<LyraTimeline>(html`
      <lr-timeline scale="time">
        <lr-timeline-item .timestamp=${-1e308}>Min</lr-timeline-item>
        <lr-timeline-item .timestamp=${0}>Zero</lr-timeline-item>
        <lr-timeline-item .timestamp=${1e308}>Max</lr-timeline-item>
      </lr-timeline>`);
    await el.updateComplete;
    expect([...el.querySelectorAll('lr-timeline-item')].map(offsetOf)).to.deep.equal(['0%', '50%', '100%']);
  });
});

describe('cluster focus inside a slotted custom element', () => {
  const tagName = 'timeline-test-shadow-action';
  if (!customElements.get(tagName)) {
    customElements.define(tagName, class extends HTMLElement {
      constructor() {
        super();
        this.attachShadow({ mode: 'open' }).innerHTML = '<button type="button">Inner</button>';
      }
    });
  }

  it('moves focus from a shadow-rooted slotted control into the new cluster action', async () => {
    const el = await fixture<LyraTimeline>(html`
      <lr-timeline scale="time" collision="overlap">
        <lr-timeline-item id="shadow-a" .timestamp=${new Date('2000-01-01T00:00:00Z')}
          ><timeline-test-shadow-action></timeline-test-shadow-action></lr-timeline-item
        >
        <lr-timeline-item .timestamp=${new Date('2000-01-02T00:00:00Z')}>B</lr-timeline-item>
        <lr-timeline-item .timestamp=${new Date('2100-01-01T00:00:00Z')}>C</lr-timeline-item>
      </lr-timeline>`);
    const inner = el.querySelector(tagName)!.shadowRoot!.querySelector('button')!;
    await focusByKeyboard(inner);
    el.collision = 'cluster';
    const item = el.querySelector<LyraTimelineItem>('#shadow-a')!;
    await waitUntil(
      () => item.shadowRoot!.activeElement === item.shadowRoot!.querySelector('[part="cluster"]'),
      'focus did not move into the new cluster action'
    );
  });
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

it('clears its time-scale position styles when disconnected', async () => {
  const el = await fixture<LyraTimeline>(html`
    <lr-timeline scale="time" collision="stack">
      <lr-timeline-item .timestamp=${0}>A</lr-timeline-item>
      <lr-timeline-item .timestamp=${1000}>B</lr-timeline-item>
    </lr-timeline>`);
  await el.updateComplete;
  await nextFrames();
  const items = [...el.querySelectorAll<HTMLElement>('lr-timeline-item')];
  expect(items[1]!.style.getPropertyValue('--_lr-timeline-item-offset')).to.equal('100%');
  el.remove();
  expect(items.map((item) => item.style.getPropertyValue('--_lr-timeline-item-offset'))).to.deep.equal(['', '']);
  expect(items.map((item) => item.style.getPropertyValue('--_lr-timeline-item-lane'))).to.deep.equal(['', '']);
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

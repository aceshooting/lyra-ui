import { twoFrames as nextFrames } from '../../../../test/frames.js';
import { expectLocaleFallback } from '../../../../test/expected-locale-fallbacks.js';
import { fixture, expect, html, waitUntil } from '@open-wc/testing';
import { sendKeys } from '@web/test-runner-commands';
import '../../lr-timeline.js';
import '../../lr-timeline-item.js';
import type { LyraTimeline } from '../../lr-timeline.js';
import { setForcedColors } from '../../../../test/wtr-media.js';

expectLocaleFallback('ar-u-nu-arab', ['timeline']);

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

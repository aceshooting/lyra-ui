import { layoutPassDone } from '../../../../test/layout-pass.js';
import { twoFrames as nextFrames } from '../../../../test/frames.js';
import { fixture, expect, html, waitUntil } from "@open-wc/testing";
import "../../lr-segmented.js";
import type { LyraSegmented } from "../../lr-segmented.js";
import "../../lr-select.js";
import { setForcedColors } from "../../../../test/wtr-media.js";
import { items, segmentButtons } from '../../../../test/segmented-fixtures.js';

describe("item icon", () => {

  it("adds a themeable edge fade to the scroll container once it actually overflows", async () => {
    // Reads the real computed mask off the rendered [part="base"] instead of substring-matching
    // the exported stylesheet source, which would still pass even if the selector never actually
    // matched.
    const el = (await fixture(
      html`<lr-segmented
        style="max-inline-size: 80px"
        .items=${items()}
        value="week"
      ></lr-segmented>`
    )) as LyraSegmented;
    const base = el.shadowRoot!.querySelector('[part="base"]') as HTMLElement;
    await nextFrames();
    expect(base.scrollWidth).to.be.greaterThan(base.clientWidth);
    expect(getComputedStyle(base).maskImage).to.contain("linear-gradient");
  });

  it("leaves a track that fits completely unmasked", async () => {
    // The regression this guards: the fade used to be painted unconditionally, so at the 2rem
    // per-edge default a short row was narrower than its own two fades and every label rendered
    // half-transparent -- the control read as permanently disabled.
    const el = (await fixture(
      html`<lr-segmented .items=${items()} value="week"></lr-segmented>`
    )) as LyraSegmented;
    const base = el.shadowRoot!.querySelector('[part="base"]') as HTMLElement;
    await nextFrames();
    expect(base.scrollWidth - base.clientWidth).to.be.at.most(1);
    expect(getComputedStyle(base).maskImage).to.equal("none");
  });

  it("flips the edge fade on once a segment's own content grows, without any host update or [part=\"base\"] resize/scroll", async () => {
    // The gap this guards: ScrollOverflowController's plain ResizeObserver only watches
    // [part="base"]'s own border box. A segment's content (a long localized label swapped in, a
    // web font finishing its swap, an icon loading) can grow scrollWidth without base's own box
    // changing at all. Two platform confounds would otherwise mask the gap in a real browser
    // rather than exercise it, so this fixture neutralizes both: (1) `scrollbar-width: none`
    // removes the classic scrollbar's own reserved block-axis space, so the fits -> overflows
    // transition itself cannot change base's clientHeight and spuriously re-trigger the existing
    // plain ResizeObserver for an unrelated reason; (2) leaving `scrollLeft` untouched at its
    // default `0` avoids Chromium re-firing a genuine native `scroll` event whenever an
    // overflowing track's `scrollWidth` changes while scrolled away from position `0` -- itself
    // a real, useful side effect of this fix's new scroll listener, but not the one this test
    // targets. Growing the segment via an explicit flex-basis (rather than appending text, which
    // the default `flex-shrink: 1`/`min-inline-size: 0` on [part="segment"] can simply shrink
    // back down to fit) gives a deterministic box growth -- mirrors
    // `<lr-timeline-item style="flex: 0 0 200px">` in timeline.test.ts. Setting it directly on
    // the rendered segment (bypassing the `items` property, so no Lit re-render/hostUpdated() run
    // happens either) isolates the ResizeObserver path from the synchronous hostUpdated()
    // measurement.
    const el = (await fixture(
      html`<lr-segmented .items=${items()} value="week"></lr-segmented>`
    )) as LyraSegmented;
    const base = el.shadowRoot!.querySelector('[part="base"]') as HTMLElement;
    base.style.scrollbarWidth = "none";
    await nextFrames();
    expect(
      base.scrollWidth - base.clientWidth,
      "sanity check: the row must fit before the content grows"
    ).to.be.at.most(1);
    expect(base.hasAttribute("data-scroll-overflow")).to.be.false;

    // Pin base's own border box to its current (naturally-fitting) size -- a real fixed-width
    // panel, so the row genuinely cannot grow its own box in response to the content change below.
    base.style.inlineSize = `${base.getBoundingClientRect().width}px`;
    const clientWidthBefore = base.clientWidth;
    const clientHeightBefore = base.clientHeight;

    const lastSegment = segmentButtons(el).at(-1)!;
    lastSegment.style.flex = "0 0 400px";
    await nextFrames();

    expect(
      base.clientWidth,
      "sanity check: base's own inline border box must not have changed"
    ).to.equal(clientWidthBefore);
    expect(
      base.clientHeight,
      "sanity check: base's own block border box must not have changed either"
    ).to.equal(clientHeightBefore);
    expect(base.scrollLeft, "sanity check: never programmatically scrolled").to.equal(0);
    expect(base.scrollWidth).to.be.greaterThan(base.clientWidth);
    expect(base.hasAttribute("data-scroll-overflow")).to.be.true;
    expect(getComputedStyle(base).maskImage).to.contain("linear-gradient");
  });

  it('updates the edge fade when only the segment padding changes', async () => {
    const el = await fixture<LyraSegmented>(html`
      <lr-segmented .items=${items()} value="week"
        style="--lr-segmented-segment-padding: 4px 8px"></lr-segmented>
    `);
    const base = el.shadowRoot!.querySelector<HTMLElement>('[part="base"]')!;
    base.style.scrollbarWidth = 'none';
    for (const segment of segmentButtons(el)) segment.style.flex = 'none';
    base.style.inlineSize = `${base.getBoundingClientRect().width}px`;
    await nextFrames();
    const width = base.clientWidth;
    expect(base.scrollWidth - width).to.be.at.most(1);
    expect(getComputedStyle(base).maskImage).to.equal('none');

    el.style.setProperty('--lr-segmented-segment-padding', '4px 26px');
    expect(base.clientWidth).to.equal(width);
    expect(base.scrollWidth).to.be.greaterThan(width);
    await waitUntil(() => getComputedStyle(base).maskImage.includes('linear-gradient'));

    el.style.setProperty('--lr-segmented-segment-padding', '4px 8px');
    expect(base.clientWidth).to.equal(width);
    expect(base.scrollWidth - width).to.be.at.most(1);
    await waitUntil(() => getComputedStyle(base).maskImage === 'none');
  });

  it("fades only the reachable logical edge, RTL-aware, instead of dimming an edge already fully in view", async () => {
    for (const direction of ["ltr", "rtl"] as const) {
      const el = (await fixture(
        html`<lr-segmented
          dir=${direction}
          style="max-inline-size: 80px"
          .items=${items()}
          value="week"
        ></lr-segmented>`
      )) as LyraSegmented;
      const base = el.shadowRoot!.querySelector('[part="base"]') as HTMLElement;
      await nextFrames();
      expect(base.scrollWidth, `${direction} sanity: must overflow`).to.be.greaterThan(
        base.clientWidth
      );
      expect(
        base.hasAttribute("data-scroll-start"),
        `${direction} initial start`
      ).to.be.false;
      expect(
        base.hasAttribute("data-scroll-end"),
        `${direction} initial end`
      ).to.be.true;

      const maximum = base.scrollWidth - base.clientWidth;
      base.scrollLeft = direction === "rtl" ? -maximum : maximum;
      base.dispatchEvent(new Event("scroll"));
      expect(
        base.hasAttribute("data-scroll-start"),
        `${direction} final start`
      ).to.be.true;
      expect(
        base.hasAttribute("data-scroll-end"),
        `${direction} final end`
      ).to.be.false;
    }
  });

  it("actually renders no mask under forced colors, in both LTR and RTL, while only one logical edge is reachable", async () => {
    // Stylesheet-text substring checks (the test above) cannot catch a specificity regression: the
    // one-sided mask rules above use three/four attribute selectors (higher specificity than the
    // forced-colors override's two), so without the :where()-wrapping that keeps their specificity
    // pinned to the plain [data-scroll-overflow] selector, the gradient mask would keep winning the
    // cascade even under forced-colors. Assert the real computed style, not the source text.
    try {
      await setForcedColors("active");
      for (const direction of ["ltr", "rtl"] as const) {
        const el = (await fixture(
          html`<lr-segmented
            dir=${direction}
            style="max-inline-size: 80px"
            .items=${items()}
            value="week"
          ></lr-segmented>`
        )) as LyraSegmented;
        const base = el.shadowRoot!.querySelector('[part="base"]') as HTMLElement;
        await nextFrames();
        expect(base.hasAttribute("data-scroll-overflow"), `${direction} sanity: overflowing`).to.be
          .true;
        // Only one logical edge is reachable at the initial (unscrolled) position -- exactly the
        // state whose one-sided selector has the higher specificity that must still lose to
        // forced-colors.
        expect(base.hasAttribute("data-scroll-end"), `${direction} sanity: one-sided state`).to.be
          .true;
        expect(getComputedStyle(base).maskImage, `${direction} forced-colors mask`).to.equal("none");
      }
    } finally {
      await setForcedColors("none");
    }
  });

  it("keeps the edge fade opaque when a consumer themes the shadow color translucent", async () => {
    // The regression this guards: the mask's opaque stops used to be var(--lr-color-shadow), a
    // documented consumer theming input whose job is coloring shadows. A mask reads alpha only,
    // so setting it to something translucent -- entirely reasonable for a shadow color -- dropped
    // the mask alpha across the WHOLE control rather than just its edges, rendering it uniformly
    // washed out with nothing pointing back at the shadow token as the cause.
    const el = (await fixture(
      html`<lr-segmented data-lr-theme-scope
        style="max-inline-size: 80px; --lr-theme-color-shadow: rgb(0 0 0 / 0.25)"
        .items=${items()}
        value="week"
      ></lr-segmented>`
    )) as LyraSegmented;
    const base = el.shadowRoot!.querySelector('[part="base"]') as HTMLElement;
    await nextFrames();
    const mask = getComputedStyle(base).maskImage;
    expect(mask).to.contain("linear-gradient");
    // The transparent stops resolve to rgba(0, 0, 0, 0); a leaked 0.25 would be the themed
    // shadow alpha reaching the opaque stops.
    expect(mask).to.not.contain("0.25");
  });});

describe("narrow allocation", () => {
  it("keeps a long button row horizontally scrollable inside a 320px container", async () => {
    // `parentNode` is an open-wc fixture option -- the fixture wrapper appends it under
    // `document.body` itself and the global afterEach fixtureCleanup removes it, so this
    // test must not append/remove it manually (that would double-remove the node).
    const container = document.createElement("div");
    container.style.inlineSize = "320px";
    const el = (await fixture(
      html`<lr-segmented
        .items=${[
          { value: "all", label: "Alle Elemente" },
          { value: "active", label: "Aktive Elemente" },
          { value: "pending", label: "Ausstehende Elemente" },
          { value: "archived", label: "Archivierte Elemente" },
          { value: "deleted", label: "Gelöschte Elemente" },
        ]}
        value="active"
      ></lr-segmented>`,
      { parentNode: container }
    )) as LyraSegmented;
    await el.updateComplete;

    const base = el.shadowRoot!.querySelector('[part="base"]') as HTMLElement;
    expect(getComputedStyle(base).flexWrap).to.equal("nowrap");
    expect(getComputedStyle(base).overflowX).to.equal("auto");
    // The host's own box must not overflow the 320px allocation; the row itself
    // owns horizontal scrolling for long translated labels.
    expect((el as HTMLElement).getBoundingClientRect().width).to.be.at.most(
      320
    );
  });
});

describe("lr-segmented auto-reveal", () => {
  const many = Array.from({ length: 30 }, (_, index) => ({ value: `v${index}`, label: `Option ${index}` }));

  /** An overflowing track below the fold of a scrollable ancestor; reduced motion makes reveals instant. */
  async function overflowing(dir = "ltr"): Promise<{ scroller: HTMLElement; el: LyraSegmented; base: HTMLElement }> {
    const scroller = (await fixture(html`
      <div dir=${dir} data-lr-motion="reduce" style="block-size:150px;overflow:auto">
        <div style="block-size:400px"></div>
        <lr-segmented style="inline-size:200px" value="v0" .items=${many}></lr-segmented>
      </div>
    `)) as HTMLElement;
    const el = scroller.querySelector("lr-segmented") as LyraSegmented;
    await el.updateComplete;
    await nextFrames();
    return { scroller, el, base: el.shadowRoot!.querySelector('[part="base"]') as HTMLElement };
  }

  for (const dir of ["ltr", "rtl"]) {
    it(`reveals a programmatic value by scrolling only the track, never an ancestor (${dir})`, async () => {
      const { scroller, el, base } = await overflowing(dir);
      expect(base.scrollLeft).to.equal(0);
      el.value = "v29";
      await el.updateComplete;
      await waitUntil(() => Math.abs(base.scrollLeft) > 0);
      expect(scroller.scrollTop).to.equal(0);
    });
  }

  it("does not scroll on the first render (initial mount)", async () => {
    const el = (await fixture(
      html`<lr-segmented value="week" .items=${items()}></lr-segmented>`
    )) as LyraSegmented;
    await el.updateComplete;
    expect(el.value).to.equal("week");
    const checked = segmentButtons(el).find(
      (b) => b.getAttribute("aria-checked") === "true"
    );
    expect(checked?.getAttribute("data-value")).to.equal("week");
  });

  it('reveals either edge within the scaled track content box', async () => {
    const { el, base } = await overflowing();
    el.style.transform = 'scale(1.5)';
    el.setAttribute('data-lr-motion', 'reduce');
    base.style.border = '8px solid';
    const button = base.querySelector<HTMLElement>('[data-value="v15"]')!;
    el.scrollToValue('v15');
    const contentLeft = () => base.getBoundingClientRect().left + base.clientLeft * 1.5;
    await waitUntil(() => Math.abs(button.getBoundingClientRect().right - contentLeft() - base.clientWidth * 1.5) < 2);
    base.scrollLeft = base.scrollWidth;
    el.scrollToValue('v15');
    await waitUntil(() => Math.abs(button.getBoundingClientRect().left - contentLeft()) < 2);
    expect(el.value).not.to.equal('v15');
  });

  it("scrollToValue() reveals a segment without selecting it", async () => {
    const { scroller, el, base } = await overflowing();
    el.scrollToValue("v29");
    await waitUntil(() => base.scrollLeft > 0);
    expect(el.value).to.equal("v0");
    expect(scroller.scrollTop).to.equal(0);
  });

  it("scrolls smoothly unless reduced motion is requested", async () => {
    const el = (await fixture(
      html`<lr-segmented value="v0" style="inline-size:200px" .items=${many}></lr-segmented>`
    )) as LyraSegmented;
    await el.updateComplete;
    const base = el.shadowRoot!.querySelector('[part="base"]') as HTMLElement;
    const calls: Array<ScrollToOptions | undefined> = [];
    base.scrollBy = ((arg?: ScrollToOptions) => {
      calls.push(arg);
    }) as typeof base.scrollBy;
    el.scrollToValue("v29");
    expect(calls.map((call) => call?.behavior)).to.deep.equal(["smooth"]);
    el.setAttribute("data-lr-motion", "reduce");
    el.scrollToValue("v28");
    // `instant`, not `auto`: `auto` defers to a consumer `scroll-behavior: smooth`.
    expect(calls.map((call) => call?.behavior)).to.deep.equal(["smooth", "instant"]);
  });

  it('updates the edge fade in the first layout pass after adding options', async () => {
    const el = await fixture<LyraSegmented>(html`
      <lr-segmented .items=${items().slice(0, 1)} style="inline-size: 120px"></lr-segmented>
    `);
    await nextFrames();
    const track = el.shadowRoot!.querySelector<HTMLElement>('[part="base"]')!;
    expect(track.scrollWidth - track.clientWidth).to.be.at.most(1);
    expect(track.hasAttribute('data-scroll-overflow')).to.be.false;

    const pass = layoutPassDone();
    el.items = Array.from({ length: 10 }, (_, i) => ({ value: String(i), label: String(i) }));
    await el.updateComplete;
    await pass;
    expect(track.scrollWidth).to.be.greaterThan(track.clientWidth + 1);
    expect(track.hasAttribute('data-scroll-overflow')).to.be.true;
  });

  it('clears the edge fade when all options are removed', async () => {
    const many = Array.from({ length: 10 }, (_, i) => ({ value: String(i), label: String(i) }));
    const el = await fixture<LyraSegmented>(html`
      <lr-segmented .items=${many} style="inline-size: 120px"></lr-segmented>
    `);
    await layoutPassDone();
    const track = el.shadowRoot!.querySelector<HTMLElement>('[part="base"]')!;
    expect(track.scrollLeft).to.equal(0);
    expect(track.hasAttribute('data-scroll-end')).to.be.true;
    expect(getComputedStyle(track).maskImage).to.contain('linear-gradient');

    el.items = [];
    await el.updateComplete;
    await layoutPassDone();
    expect(segmentButtons(el).length).to.equal(0);
    expect(getComputedStyle(track).maskImage).to.equal('none');
    expect(track.hasAttribute('data-scroll-overflow')).to.be.false;
    expect(track.hasAttribute('data-scroll-end')).to.be.false;

    el.items = many;
    await el.updateComplete;
    await layoutPassDone();
    expect(track.hasAttribute('data-scroll-end')).to.be.true;
    expect(getComputedStyle(track).maskImage).to.contain('linear-gradient');
  });

  it('skips scrollWidth reads when empty or when only disabled/hint toggle', async () => {
    const empty = (await fixture(html`<lr-segmented></lr-segmented>`)) as LyraSegmented;
    await nextFrames();
    const emptyBase = empty.shadowRoot!.querySelector<HTMLElement>('[part="base"]')!;
    const scrollWidth = Object.getOwnPropertyDescriptor(Element.prototype, 'scrollWidth')!;
    let emptyReads = 0;
    Object.defineProperty(emptyBase, 'scrollWidth', {
      configurable: true,
      get() { emptyReads += 1; return scrollWidth.get!.call(this); },
    });
    try {
      for (const attr of ['disabled', 'full-width', 'icon-only'] as const) {
        empty.toggleAttribute(attr);
        await empty.updateComplete;
      }
      await nextFrames();
      expect(emptyReads, 'empty segmented control never reads scrollWidth').to.equal(0);
    } finally {
      Reflect.deleteProperty(emptyBase, 'scrollWidth');
    }

    const populated = (await fixture(
      html`<lr-segmented .items=${items()} value="week"></lr-segmented>`,
    )) as LyraSegmented;
    await nextFrames();
    const base = populated.shadowRoot!.querySelector<HTMLElement>('[part="base"]')!;
    let reads = 0;
    Object.defineProperty(base, 'scrollWidth', {
      configurable: true,
      get() { reads += 1; return scrollWidth.get!.call(this); },
    });
    try {
      populated.disabled = true;
      await populated.updateComplete;
      populated.hint = 'Supporting hint';
      await populated.updateComplete;
      await nextFrames();
      expect(reads, 'disabled and hint toggles never re-measure track scrollWidth').to.equal(0);
    } finally {
      Reflect.deleteProperty(base, 'scrollWidth');
    }
  });
});

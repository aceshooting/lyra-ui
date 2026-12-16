import '../../lr-button.js';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import { expectOutlineInsideClip } from '../../../../test/focus-outline.js';
import { expect, fixture, html, waitUntil } from "@open-wc/testing";
import "../../lr-scroller.js";
import type { LyraScroller } from "./scroller.class.js";
import {
  hoverUntilMatched,
  resetMouse,
  sendMouse,
  settlePointer,
} from "../../../../test/wtr-mouse.js";
import { readScrollbarColor, readScrollbarWidth } from "../../../../test/scrollbar-reporting.js";
import { nextFrame } from '../../../../test/frames.js';

/** `lr-scroll` and the edge recompute are coalesced through one `requestAnimationFrame` tick, so a
 *  synthetic `scroll` dispatch settles a frame later rather than synchronously. */

describe("<lr-scroller>", () => {
  it('coalesces initial edge measurements and later same-turn slot changes', async () => {
    const el = document.createElement('lr-scroller');
    el.controls = true;
    el.style.inlineSize = '100px';
    el.innerHTML = '<div style="inline-size:500px">Items</div>';
    const OriginalObserver = window.ResizeObserver;
    class QuietObserver extends OriginalObserver {
      override observe(): void {}
    }
    const descriptor = Object.getOwnPropertyDescriptor(Element.prototype, 'scrollWidth')!;
    const readScrollWidth = descriptor.get!;
    let reads = 0;
    window.ResizeObserver = QuietObserver;
    Object.defineProperty(Element.prototype, 'scrollWidth', {
      ...descriptor,
      get(this: Element): number {
        if (this.getRootNode() === el.shadowRoot && this.getAttribute('part') === 'viewport') reads += 1;
        return readScrollWidth.call(this) as number;
      },
    });
    try {
      document.body.append(el);
      await el.updateComplete;
      await Promise.resolve();
      await el.updateComplete;
      expect(reads, 'initial lifecycle and slot triggers share one geometry pass').to.equal(1);
      const next = el.shadowRoot!.querySelector<HTMLButtonElement>('[part~="next"]')!;
      expect(next.disabled).to.equal(false);
      const slot = el.shadowRoot!.querySelector('slot')!;
      reads = 0;
      slot.dispatchEvent(new Event('slotchange'));
      slot.dispatchEvent(new Event('slotchange'));
      await Promise.resolve();
      expect(reads, 'later synchronous slot changes share one geometry pass').to.equal(1);
      reads = 0;
      el.orientation = 'vertical';
      await el.updateComplete;
      await Promise.resolve();
      await el.updateComplete;
      expect(next.disabled, 'later orientation uses the new axis').to.equal(true);
    } finally {
      el.remove();
      window.ResizeObserver = OriginalObserver;
      Object.defineProperty(Element.prototype, 'scrollWidth', descriptor);
    }
  });

  it("defaults the upstream without-* flags to false", async () => {
    const el = await fixture<LyraScroller>(
      html`<lr-scroller label="Items"><span>Content</span></lr-scroller>`
    );
    expect(el.orientation).to.equal("horizontal");
    expect(el.withoutScrollbar).to.be.false;
    expect(el.withoutShadow).to.be.false;
    expect("hideScrollbar" in el).to.be.false;
  });

  it('restores horizontal controls and scroll geometry when orientation is removed', async () => {
    const el = await fixture<LyraScroller>(html`
      <lr-scroller controls orientation="vertical" style="inline-size:100px">
        <div style="inline-size:500px;block-size:20px"></div>
      </lr-scroller>
    `);
    const next = el.shadowRoot!.querySelector<HTMLButtonElement>('[part~="next"]')!;
    const viewport = el.shadowRoot!.querySelector<HTMLElement>('[part="viewport"]')!;
    await waitUntil(() => next.disabled, 'no content overflows vertically');
    el.removeAttribute('orientation');
    await el.updateComplete;
    expect(el.orientation).to.equal('horizontal');
    await waitUntil(() => !next.disabled, 'horizontal overflow enables the next control');
    next.click();
    await waitUntil(() => viewport.scrollLeft > 0, 'the next control scrolls horizontally');
    expect(viewport.scrollTop).to.equal(0);
  });

  it("renders logical start/end shadow parts only where more content exists", async () => {
    const el = await fixture<LyraScroller>(html`
      <lr-scroller label="Items" style="inline-size: 100px;">
        <div style="inline-size: 500px;">wide content</div>
      </lr-scroller>
    `);
    const start = el.shadowRoot!.querySelector('[part="start-shadow"]') as HTMLElement;
    const end = el.shadowRoot!.querySelector('[part="end-shadow"]') as HTMLElement;
    await waitUntil(() => start.hidden && !end.hidden, "edge shadows did not settle");
    expect(start.getAttribute("aria-hidden")).to.equal("true");
    expect(end.getAttribute("aria-hidden")).to.equal("true");

    const viewport = el.shadowRoot!.querySelector('[part="viewport"]') as HTMLElement;
    Object.defineProperty(viewport, "scrollLeft", {
      configurable: true,
      value: 20,
      writable: true,
    });
    viewport.dispatchEvent(new Event("scroll"));
    await nextFrame();
    await el.updateComplete;
    expect(start.hidden).to.be.false;
    expect(end.hidden).to.be.false;
  });

  it("creates a real vertical scrollport from the host block allocation", async () => {
    const el = await fixture<LyraScroller>(html`
      <lr-scroller
        controls
        orientation="vertical"
        label="Tall items"
        style="block-size:100px"
      >
        <div style="block-size:400px">tall content</div>
      </lr-scroller>
    `);
    const viewport = el.shadowRoot!.querySelector('[part="viewport"]') as HTMLElement;
    const next = el.shadowRoot!.querySelector('[part~="next"]') as HTMLButtonElement;
    await waitUntil(
      () => viewport.scrollHeight > viewport.clientHeight,
      "vertical viewport never overflowed"
    );
    const base = el.shadowRoot!.querySelector('[part="base"]') as HTMLElement;
    expect(base.getBoundingClientRect().height).to.be.closeTo(100, 2);
    expect(el.firstElementChild!.getBoundingClientRect().height).to.be.closeTo(400, 2);
    expect(viewport.clientHeight).to.be.greaterThan(0);
    expect(viewport.clientHeight).to.be.at.most(100);
    expect(viewport.scrollHeight).to.be.at.least(400);
    expect(viewport.scrollHeight).to.be.greaterThan(viewport.clientHeight);
    expect(next.disabled).to.be.false;
  });

  it('uses the default vertical height within a definite parent without shrinking tall content', async () => {
    const parent = await fixture<HTMLElement>(html`
      <div style="block-size:300px">
        <lr-scroller controls orientation="vertical" label="Tall items">
          <div style="block-size:400px">tall content</div>
        </lr-scroller>
      </div>
    `);
    const el = parent.querySelector<LyraScroller>('lr-scroller')!;
    await el.updateComplete;
    const viewport = el.shadowRoot!.querySelector<HTMLElement>('[part="viewport"]')!;
    await waitUntil(() => viewport.scrollHeight > viewport.clientHeight, 'default vertical viewport never overflowed');
    expect(el.getBoundingClientRect().height).to.be.closeTo(300, 2);
    expect(el.firstElementChild!.getBoundingClientRect().height).to.be.closeTo(400, 2);
    expect(viewport.clientHeight).to.be.greaterThan(0);
    expect(viewport.clientHeight).to.be.lessThan(300);
    expect(viewport.scrollHeight).to.be.at.least(400);
    await waitUntil(() => !el.shadowRoot!.querySelector<HTMLButtonElement>('[part~="next"]')!.disabled);
  });

  it("honors a max-block-size vertical allocation with long content", async () => {
    const el = await fixture<LyraScroller>(html`
      <lr-scroller
        controls
        orientation="vertical"
        label="Recent events"
        style="max-block-size:12rem"
      >
        ${Array.from({ length: 24 }, (_, index) => html`<span>Event ${index + 1}</span>`)}
      </lr-scroller>
    `);
    const base = el.shadowRoot!.querySelector('[part="base"]') as HTMLElement;
    const viewport = el.shadowRoot!.querySelector('[part="viewport"]') as HTMLElement;
    const next = el.shadowRoot!.querySelector('[part~="next"]') as HTMLButtonElement;
    await waitUntil(
      () => viewport.scrollHeight > viewport.clientHeight,
      "max-sized vertical viewport never overflowed"
    );
    expect(base.getBoundingClientRect().height).to.be.closeTo(el.getBoundingClientRect().height, 2);
    const rootFontSize = Number.parseFloat(getComputedStyle(document.documentElement).fontSize);
    expect(el.getBoundingClientRect().height).to.be.at.most(12 * rootFontSize + 2);
    expect(next.disabled).to.be.false;
  });

  it("without-shadow removes both cues without disabling native scrolling", async () => {
    const el = await fixture<LyraScroller>(html`
      <lr-scroller without-shadow label="Items" style="inline-size: 100px;">
        <div style="inline-size: 500px;">wide content</div>
      </lr-scroller>
    `);
    const shadows = [...el.shadowRoot!.querySelectorAll<HTMLElement>('[part$="shadow"]')];
    expect(shadows).to.have.length(2);
    expect(shadows.every((shadow) => shadow.hidden)).to.be.true;
    expect(getComputedStyle(el.shadowRoot!.querySelector('[part="viewport"]')!).overflowX).to.equal(
      "auto"
    );
  });

  it("uses the canonical without-scrollbar opt-out", async () => {
    const el = await fixture<LyraScroller>(
      html`<lr-scroller label="Items" without-scrollbar><span>Content</span></lr-scroller>`
    );
    const viewport = el.shadowRoot!.querySelector('[part="viewport"]') as HTMLElement;
    expect(
      readScrollbarWidth(viewport, ':host([without-scrollbar]) [part="viewport"]')
    ).to.equal("none");
  });

  it("reads the theme-level --lr-theme-scrollbar-width hook on the viewport, defaulting to auto", async () => {
    const el = await fixture<LyraScroller>(
      html`<lr-scroller label="Items"><span>Content</span></lr-scroller>`
    );
    const viewport = el.shadowRoot!.querySelector('[part="viewport"]') as HTMLElement;
    expect(readScrollbarWidth(viewport, '[part="viewport"]')).to.equal("auto");
  });

  it("lets a --lr-theme-scrollbar-width ancestor override retune the viewport", async () => {
    const wrapper = await fixture(html`
      <div style="--lr-theme-scrollbar-width: thin">
        <lr-scroller label="Items"><span>Content</span></lr-scroller>
      </div>
    `);
    const el = wrapper.querySelector("lr-scroller") as LyraScroller;
    await el.updateComplete;
    const viewport = el.shadowRoot!.querySelector('[part="viewport"]') as HTMLElement;
    expect(readScrollbarWidth(viewport, '[part="viewport"]')).to.equal("thin");
  });

  it("reads the theme-level --lr-theme-scrollbar-color hook on the viewport, defaulting to auto", async () => {
    const wrapper = await fixture(html`
      <div><lr-scroller label="Items"><span>Content</span></lr-scroller></div>
    `) as HTMLElement;
    const el = wrapper.querySelector("lr-scroller") as LyraScroller;
    await el.updateComplete;
    const viewport = el.shadowRoot!.querySelector('[part="viewport"]') as HTMLElement;
    const resting = readScrollbarColor(viewport);
    if (resting === null) {
      expect(CSS.supports("scrollbar-color", "red blue")).to.equal(false);
      return;
    }
    expect(resting).to.equal("auto");
    wrapper.style.setProperty("--lr-theme-scrollbar-color", "rgb(255, 0, 0) rgb(0, 0, 255)");
    expect(readScrollbarColor(viewport)).to.equal("rgb(255, 0, 0) rgb(0, 0, 255)");
  });

  it("keeps controls and edge cues inert until the first trustworthy measurement", async () => {
    const el = document.createElement("lr-scroller") as LyraScroller;
    el.controls = true;
    Object.assign(el as unknown as Record<string, unknown>, {
      armResizeObserver: () => undefined,
      scheduleEdgeUpdate: () => undefined,
    });
    document.body.append(el);
    try {
      await el.updateComplete;
      const previous = el.shadowRoot!.querySelector('[part~="previous"]') as HTMLButtonElement;
      const next = el.shadowRoot!.querySelector('[part~="next"]') as HTMLButtonElement;
      const start = el.shadowRoot!.querySelector('[part="start-shadow"]') as HTMLElement;
      const end = el.shadowRoot!.querySelector('[part="end-shadow"]') as HTMLElement;
      expect(previous.disabled).to.be.true;
      expect(next.disabled).to.be.true;
      expect(start.hidden).to.be.true;
      expect(end.hidden).to.be.true;
    } finally {
      el.remove();
    }
  });

  it("observes the slotted content wrapper so intrinsic-size-only changes refresh edges", async () => {
    const OriginalResizeObserver = window.ResizeObserver;
    let callback: ResizeObserverCallback | undefined;
    const observed = new Set<Element>();
    class TestResizeObserver implements ResizeObserver {
      constructor(next: ResizeObserverCallback) { callback = next; }
      observe(target: Element): void { observed.add(target); }
      unobserve(target: Element): void { observed.delete(target); }
      disconnect(): void { observed.clear(); }
    }
    window.ResizeObserver = TestResizeObserver;
    try {
      const el = await fixture<LyraScroller>(html`
        <lr-scroller controls><span>Content</span></lr-scroller>
      `);
      const content = el.shadowRoot!.querySelector('[part="content"]') as HTMLElement;
      const viewport = el.shadowRoot!.querySelector('[part="viewport"]') as HTMLElement;
      const next = el.shadowRoot!.querySelector('[part~="next"]') as HTMLButtonElement;
      expect(observed.has(content), "content wrapper is a resize target").to.be.true;

      Object.defineProperty(viewport, "clientWidth", { configurable: true, value: 100 });
      Object.defineProperty(viewport, "scrollWidth", { configurable: true, value: 300 });
      callback?.([], {} as ResizeObserver);
      await el.updateComplete;
      expect(next.disabled).to.be.false;

      let staleEvents = 0;
      el.addEventListener('lr-scroll', () => staleEvents += 1);
      el.remove();
      callback?.([], {} as ResizeObserver);
      await Promise.resolve();
      expect(staleEvents).to.equal(0);
    } finally {
      window.ResizeObserver = OriginalResizeObserver;
    }
  });

  it("consumes --shadow-size and --shadow-color on the rendered cue", async () => {
    const el = await fixture<LyraScroller>(html`
      <lr-scroller
        label="Items"
        style="inline-size: 100px; --shadow-size: 17px; --shadow-color: rgb(1, 2, 3)"
      >
        <div style="inline-size: 500px;">wide content</div>
      </lr-scroller>
    `);
    const end = el.shadowRoot!.querySelector('[part="end-shadow"]') as HTMLElement;
    await waitUntil(() => !end.hidden, "end shadow did not appear");
    const computed = getComputedStyle(end);
    expect(computed.width).to.equal("17px");
    expect(computed.backgroundImage).to.include("rgb(1, 2, 3)");
  });

  it("prefers --lr-scroller-shadow-size/--lr-scroller-shadow-color over the unprefixed upstream aliases", async () => {
    const el = await fixture<LyraScroller>(html`
      <lr-scroller
        label="Items"
        style="inline-size: 100px; --shadow-size: 17px; --shadow-color: rgb(1, 2, 3); --lr-scroller-shadow-size: 9px; --lr-scroller-shadow-color: rgb(9, 8, 7)"
      >
        <div style="inline-size: 500px;">wide content</div>
      </lr-scroller>
    `);
    const end = el.shadowRoot!.querySelector('[part="end-shadow"]') as HTMLElement;
    await waitUntil(() => !end.hidden, "end shadow did not appear");
    const computed = getComputedStyle(end);
    expect(computed.width).to.equal("9px");
    expect(computed.backgroundImage).to.include("rgb(9, 8, 7)");
  });

  it("reports scroll edges correctly at rest under RTL (CSSOM negative-scrollLeft convention)", async () => {
    const el = await fixture<LyraScroller>(html`
      <lr-scroller controls dir="rtl" style="inline-size: 100px;">
        <div style="inline-size: 400px;">wide content</div>
      </lr-scroller>
    `);
    const previous = el.shadowRoot!.querySelector(
      '[part~="previous"]'
    ) as HTMLButtonElement;
    const next = el.shadowRoot!.querySelector(
      '[part~="next"]'
    ) as HTMLButtonElement;
    // At rest (scrollLeft === 0), the start (previous) edge has nothing to scroll back to, and the
    // end (next) edge still has the rest of the overflowing content ahead.
    await waitUntil(
      () => previous.disabled === true,
      "previous never disabled at rest"
    );
    expect(next.disabled).to.be.false;
  });

  it("re-observes size changes after being moved in the DOM", async () => {
    const el = await fixture<LyraScroller>(
      html`<lr-scroller controls style="inline-size: 100px"><div id="wide" style="inline-size: 10px">x</div></lr-scroller>`
    );
    const next = el.shadowRoot!.querySelector<HTMLButtonElement>('[part~="next"]')!;
    await waitUntil(() => next.disabled, "no overflow yet");
    const { resizeObserver } = el as unknown as { resizeObserver: { active: boolean } };
    expect(resizeObserver.active).to.equal(true);
    const parent = el.parentElement!;
    el.remove();
    expect(resizeObserver.active).to.equal(false);
    parent.append(el);
    expect(resizeObserver.active).to.equal(true);
    el.querySelector<HTMLElement>("#wide")!.style.inlineSize = "500px";
    await waitUntil(() => !next.disabled, "a content resize after the move refreshes the edges");
    expect(next.disabled).to.equal(false);
  });

  it("renders a labeled native scroll viewport", async () => {
    const el = await fixture<LyraScroller>(
      html`<lr-scroller label="Recent items"><span>Content</span></lr-scroller>`
    );
    // The role and accessible name live on [part="viewport"] — the element that
    // actually scrolls and carries tabindex="0" — so the keyboard tab stop is a
    // named region (same placement as lr-terminal's scrollable viewport), not
    // an unnamed focusable inside a labeled wrapper.
    const viewport = el.shadowRoot!.querySelector('[part="viewport"]')!;
    expect(viewport.getAttribute("role")).to.equal("region");
    expect(viewport.getAttribute("aria-label")).to.equal("Recent items");
    expect(viewport.getAttribute("tabindex")).to.equal("0");
    const base = el.shadowRoot!.querySelector('[part="base"]')!;
    expect(base.hasAttribute("role")).to.be.false;
  });

  it("gives a host aria-label precedence over label and preserves it across late changes", async () => {
    const el = await fixture<LyraScroller>(
      html`<lr-scroller label="Property label"><span>Content</span></lr-scroller>`
    );
    const viewport = () => el.shadowRoot!.querySelector('[part="viewport"]')!;

    expect(viewport().getAttribute("aria-label")).to.equal("Property label");

    el.setAttribute("aria-label", "Host label");
    await el.updateComplete;
    expect(viewport().getAttribute("aria-label")).to.equal("Host label");

    el.setAttribute("aria-label", "");
    await el.updateComplete;
    expect(viewport().getAttribute("aria-label")).to.equal("");

    el.removeAttribute("aria-label");
    await el.updateComplete;
    expect(viewport().getAttribute("aria-label")).to.equal("Property label");

    el.label = "";
    await el.updateComplete;
    expect(viewport().getAttribute("aria-label")).to.equal("Scrollable content");
  });

  it("supports optional navigation controls", async () => {
    const el = await fixture<LyraScroller>(
      html`<lr-scroller controls><span>Content</span></lr-scroller>`
    );
    expect(el.shadowRoot!.querySelector('[part~="previous"]')).to.exist;
    expect(el.shadowRoot!.querySelector('[part~="next"]')).to.exist;
  });

  it("points one shared chevron icon through the previous-glyph/next-glyph parts in every direction and orientation", async () => {
    // A right-pointing chevron rotated by its wrapper: [a, b] of the computed matrix is the
    // wrapper's x-axis, so (1, 0) points right, (-1, 0) left, (0, 1) down and (0, -1) up.
    const axis = (glyph: Element) => {
      const matrix = new DOMMatrixReadOnly(getComputedStyle(glyph).transform === 'none' ? undefined : getComputedStyle(glyph).transform);
      return [Math.round(matrix.a), Math.round(matrix.b)].join(',');
    };
    for (const [direction, orientation, previous, next] of [
      ['ltr', 'horizontal', '-1,0', '1,0'],
      ['rtl', 'horizontal', '1,0', '-1,0'],
      ['ltr', 'vertical', '0,-1', '0,1'],
      ['rtl', 'vertical', '0,-1', '0,1'],
    ] as const) {
      const el = await fixture<LyraScroller>(
        html`<lr-scroller controls dir=${direction} orientation=${orientation}><span>Content</span></lr-scroller>`
      );
      const previousGlyph = el.shadowRoot!.querySelector('[part="previous-glyph"]')!;
      const nextGlyph = el.shadowRoot!.querySelector('[part="next-glyph"]')!;
      const label = `${direction} ${orientation}`;
      for (const glyph of [previousGlyph, nextGlyph]) {
        expect(glyph.getAttribute("aria-hidden"), label).to.equal("true");
        expect(glyph.querySelector("svg") !== null, label).to.equal(true);
        expect(glyph.textContent?.trim(), label).to.equal("");
      }
      expect(axis(previousGlyph), `${label} previous`).to.equal(previous);
      expect(axis(nextGlyph), `${label} next`).to.equal(next);
    }
  });

  it("honors a strings override for scrollerLabel/scrollPrevious/scrollNext", async () => {
    const el = await fixture<LyraScroller>(html`
      <lr-scroller
        controls
        .strings=${{
          scrollerLabel: "Contenu défilable",
          scrollPrevious: "Défiler vers l’arrière",
          scrollNext: "Défiler vers l’avant",
        }}
      >
        <span>Content</span>
      </lr-scroller>
    `);
    const viewport = el.shadowRoot!.querySelector('[part="viewport"]')!;
    const previous = el.shadowRoot!.querySelector('[part~="previous"]')!;
    const next = el.shadowRoot!.querySelector('[part~="next"]')!;
    expect(viewport.getAttribute("aria-label")).to.equal("Contenu défilable");
    expect(previous.getAttribute("aria-label")).to.equal(
      "Défiler vers l’arrière"
    );
    expect(next.getAttribute("aria-label")).to.equal("Défiler vers l’avant");
  });

  it("gives the previous/next controls the shared minimum hit area", async () => {
    const el = await fixture<LyraScroller>(
      html`<lr-scroller controls><span>Content</span></lr-scroller>`
    );
    const previous = el.shadowRoot!.querySelector(
      '[part~="previous"]'
    ) as HTMLElement;
    const next = el.shadowRoot!.querySelector('[part~="next"]') as HTMLElement;

    expect(getComputedStyle(previous).minInlineSize).to.equal("36px");
    expect(getComputedStyle(previous).minBlockSize).to.equal("36px");
    expect(getComputedStyle(next).minInlineSize).to.equal("36px");
    expect(getComputedStyle(next).minBlockSize).to.equal("36px");
  });

  it('inherits the host font size through each native control and glyph', async () => {
    const el = await fixture<LyraScroller>(html`
      <lr-scroller controls style="font-size: 20px"><span>Content</span></lr-scroller>
    `);
    const controls = [
      el.shadowRoot!.querySelector<HTMLButtonElement>('[part~="previous"]')!,
      el.shadowRoot!.querySelector<HTMLButtonElement>('[part~="next"]')!,
    ];
    const glyphs = [
      el.shadowRoot!.querySelector<HTMLElement>('[part="previous-glyph"]')!,
      el.shadowRoot!.querySelector<HTMLElement>('[part="next-glyph"]')!,
    ];

    expect(getComputedStyle(el).fontSize).to.equal('20px');
    for (const control of controls) {
      expect(getComputedStyle(control).fontSize).to.equal('20px');
    }
    for (const glyph of glyphs) {
      expect(getComputedStyle(glyph).fontSize).to.equal('20px');
    }
  });

  it("is accessible", async () => {
    const el = await fixture<LyraScroller>(
      html`<lr-scroller label="Recent items"><span>Content</span></lr-scroller>`
    );
    await expect(el).to.be.accessible();
  });

  it('is accessible with controls enabled over overflowing content', async () => {
    const el = await fixture<LyraScroller>(html`
      <lr-scroller controls label="Recent items" style="inline-size: 200px">
        <div style="display: flex; gap: 8px">
          ${Array.from({ length: 8 }, (_, index) => html`<a href="#item-${index}" style="flex: none; inline-size: 120px">Item ${index + 1}</a>`)}
        </div>
      </lr-scroller>
    `);
    const viewport = el.shadowRoot!.querySelector<HTMLElement>('[part="viewport"]')!;
    const next = el.shadowRoot!.querySelector<HTMLButtonElement>('[part~="next"]')!;
    await waitUntil(() => viewport.scrollWidth > viewport.clientWidth && !next.disabled, 'the controlled viewport never overflowed');
    expect(el.shadowRoot!.querySelectorAll('[part~="control"]')).to.have.lengthOf(2);
    await expect(el).to.be.accessible();
  });

  // -- numeric guard regressions (scrollStep) --

  it("falls back to the viewport-percentage default instead of scrolling by NaN/Infinity when scrollStep is invalid", async () => {
    const el = await fixture<LyraScroller>(html`
      <lr-scroller controls style="inline-size: 100px;">
        <div style="inline-size: 400px;">wide content</div>
      </lr-scroller>
    `);
    const viewport = el.shadowRoot!.querySelector(
      '[part="viewport"]'
    ) as HTMLElement;
    const scrollBySpy: number[] = [];
    viewport.scrollBy = ((opts: ScrollToOptions) => {
      scrollBySpy.push(opts.left ?? 0);
    }) as typeof viewport.scrollBy;

    for (const scrollStep of [NaN, Infinity, -50]) {
      (el as unknown as { scrollStep: number }).scrollStep = scrollStep;
      const next = el.shadowRoot!.querySelector(
        '[part~="next"]'
      ) as HTMLButtonElement;
      next.click();
    }

    // Every call must fall through to the finite viewport-percentage default (80px for a 100px-wide
    // viewport) -- never a NaN/Infinity/negative `left` reaching the real scrollBy().
    expect(scrollBySpy).to.have.lengthOf(3);
    for (const left of scrollBySpy) {
      expect(Number.isFinite(left), String(left)).to.be.true;
      expect(left).to.be.greaterThan(0);
    }
  });

  it("honors a valid positive scrollStep as an explicit override amount", async () => {
    const el = await fixture<LyraScroller>(html`
      <lr-scroller controls scroll-step="42" style="inline-size: 100px;">
        <div style="inline-size: 400px;">wide content</div>
      </lr-scroller>
    `);
    const viewport = el.shadowRoot!.querySelector(
      '[part="viewport"]'
    ) as HTMLElement;
    let capturedLeft: number | undefined;
    viewport.scrollBy = ((opts: ScrollToOptions) => {
      capturedLeft = opts.left;
    }) as typeof viewport.scrollBy;

    const next = el.shadowRoot!.querySelector(
      '[part~="next"]'
    ) as HTMLButtonElement;
    next.click();

    expect(capturedLeft).to.equal(42);
  });

  it("mirrors one-step previous/next controls under RTL", async () => {
    const el = await fixture<LyraScroller>(html`
      <lr-scroller controls dir="rtl" scroll-step="42" style="inline-size: 100px;">
        <div style="inline-size: 400px;">wide content</div>
      </lr-scroller>
    `);
    const viewport = el.shadowRoot!.querySelector(
      '[part="viewport"]'
    ) as HTMLElement;
    Object.defineProperty(viewport, "scrollWidth", {
      configurable: true,
      value: 400,
    });
    Object.defineProperty(viewport, "clientWidth", {
      configurable: true,
      value: 100,
    });
    Object.defineProperty(viewport, "scrollLeft", {
      configurable: true,
      value: -20,
      writable: true,
    });
    viewport.dispatchEvent(new Event("scroll"));
    await nextFrame();
    await el.updateComplete;
    const calls: ScrollToOptions[] = [];
    viewport.scrollBy = ((options: ScrollToOptions) => {
      calls.push(options);
    }) as typeof viewport.scrollBy;

    (el.shadowRoot!.querySelector('[part~="next"]') as HTMLButtonElement).click();
    (el.shadowRoot!.querySelector('[part~="previous"]') as HTMLButtonElement).click();

    expect(calls).to.deep.equal([{ left: -42, behavior: 'auto' }, { left: 42, behavior: 'auto' }]);
  });

  it("moves and jumps controls along the block axis for a vertical scroller", async () => {
    const el = await fixture<LyraScroller>(html`
      <lr-scroller
        controls
        orientation="vertical"
        scroll-step="42"
        style="block-size: 100px;"
      >
        <div style="block-size: 400px;">tall content</div>
      </lr-scroller>
    `);
    const viewport = el.shadowRoot!.querySelector(
      '[part="viewport"]'
    ) as HTMLElement;
    Object.defineProperty(viewport, "scrollHeight", {
      configurable: true,
      value: 400,
    });
    Object.defineProperty(viewport, "clientHeight", {
      configurable: true,
      value: 100,
    });
    Object.defineProperty(viewport, "scrollTop", {
      configurable: true,
      value: 50,
      writable: true,
    });
    viewport.dispatchEvent(new Event("scroll"));
    await nextFrame();
    await el.updateComplete;
    const moveCalls: ScrollToOptions[] = [];
    const edgeCalls: ScrollToOptions[] = [];
    viewport.scrollBy = ((options: ScrollToOptions) => {
      moveCalls.push(options);
    }) as typeof viewport.scrollBy;
    viewport.scrollTo = ((options: ScrollToOptions) => {
      edgeCalls.push(options);
    }) as typeof viewport.scrollTo;
    const previous = el.shadowRoot!.querySelector(
      '[part~="previous"]'
    ) as HTMLButtonElement;
    const next = el.shadowRoot!.querySelector(
      '[part~="next"]'
    ) as HTMLButtonElement;

    next.click();
    previous.click();
    next.dispatchEvent(new MouseEvent("dblclick", { bubbles: true }));
    previous.dispatchEvent(new MouseEvent("dblclick", { bubbles: true }));

    expect(moveCalls).to.deep.equal([{ top: 42, behavior: 'auto' }, { top: -42, behavior: 'auto' }]);
    expect(edgeCalls).to.deep.equal([{ top: viewport.scrollHeight, behavior: 'auto' }, { top: 0, behavior: 'auto' }]);
  });

  it('uses eighty percent of block allocation as the default vertical step', async () => {
    const el = await fixture<LyraScroller>(html`
      <lr-scroller controls orientation="vertical">
        <div>tall content</div>
      </lr-scroller>
    `);
    const viewport = el.shadowRoot!.querySelector<HTMLElement>('[part="viewport"]')!;
    Object.defineProperty(viewport, 'clientHeight', { configurable: true, value: 100 });
    Object.defineProperty(viewport, 'scrollHeight', { configurable: true, value: 400 });
    Object.defineProperty(viewport, 'scrollTop', { configurable: true, value: 50, writable: true });
    viewport.dispatchEvent(new Event('scroll'));
    await nextFrame();
    await el.updateComplete;
    const calls: ScrollToOptions[] = [];
    viewport.scrollBy = ((options: ScrollToOptions) => calls.push(options)) as typeof viewport.scrollBy;

    el.shadowRoot!.querySelector<HTMLButtonElement>('[part~="next"]')!.click();
    el.shadowRoot!.querySelector<HTMLButtonElement>('[part~="previous"]')!.click();

    expect(calls).to.deep.equal([{ top: 80, behavior: 'auto' }, { top: -80, behavior: 'auto' }]);
  });

  // Asserted against rendered paint, not against styles.cssText: a stylesheet-text match proves
  // only that a rule was authored, never that it reaches the element or survives specificity.
  it("gives control a rendered hover fill", async function () {
    this.timeout(10000);
    const el = await fixture<LyraScroller>(html`
      <lr-scroller
        controls
        label="Items"
        style="inline-size: 200px; --lr-color-brand-quiet: rgb(9, 9, 9); --lr-scroller-control-hover-bg: rgb(1, 2, 3)"
      >
        <div style="inline-size: 800px">wide content</div>
      </lr-scroller>
    `);
    await el.updateComplete;
    const next = el.shadowRoot!.querySelector<HTMLButtonElement>(
      '[part~="next"]'
    )!;
    await waitUntil(
      () => !next.disabled,
      "the next control never became enabled after edge measurement"
    );
    expect(next.disabled, "the next control must be enabled to be hoverable").to
      .be.false;
    expect(getComputedStyle(next).backgroundColor).to.not.equal("rgb(1, 2, 3)");
    try {
      await hoverUntilMatched(
        next,
        "the scroller control never registered :hover"
      );
      await waitUntil(
        () => getComputedStyle(next).backgroundColor === "rgb(1, 2, 3)",
        "the control hover fill never rendered",
        { timeout: 2000 }
      );
    } finally {
      await resetMouse();
    }
  });

  it("gives the keyboard-focusable viewport a rendered hover affordance", async function () {
    this.timeout(10000);
    const el = await fixture<LyraScroller>(html`
      <lr-scroller data-lr-theme-scope
        label="Items"
        style="inline-size: 200px; --lr-color-border: rgb(4, 5, 6)"
      >
        <div style="inline-size: 800px">wide content</div>
      </lr-scroller>
    `);
    await el.updateComplete;
    const viewport = el.shadowRoot!.querySelector<HTMLElement>(
      '[part="viewport"]'
    )!;
    expect(getComputedStyle(viewport).outlineStyle).to.equal("none");
    try {
      await hoverUntilMatched(
        viewport,
        "the scroller viewport never registered :hover"
      );
      await waitUntil(
        () => getComputedStyle(viewport).outlineStyle === "solid",
        "the viewport hover outline never rendered",
        { timeout: 2000 }
      );
      expect(getComputedStyle(viewport).outlineColor).to.equal("rgb(4, 5, 6)");
    } finally {
      await resetMouse();
    }
  });

  it("lets each viewport hover-outline longhand be retinted independently and keeps them unchanged while pressed", async () => {
    const el = await fixture<LyraScroller>(html`
      <lr-scroller
        label="Items"
        style="inline-size: 200px;
          --lr-theme-scroll-region-hover-outline-width: 0px;
          --lr-theme-scroll-region-hover-outline-color: rgb(70, 80, 90);
          --lr-scroller-hover-outline-width: 3px;
          --lr-scroller-hover-outline-style: dashed;
          --lr-scroller-hover-outline-color: rgb(12, 34, 56);
          --lr-scroller-hover-outline-offset: -2px;"
      >
        <div style="inline-size: 800px">wide content</div>
      </lr-scroller>
    `);
    await el.updateComplete;
    const viewport = el.shadowRoot!.querySelector<HTMLElement>(
      '[part="viewport"]'
    )!;
    try {
      await hoverUntilMatched(
        viewport,
        "the scroller viewport never registered :hover"
      );
      await waitUntil(
        () => getComputedStyle(viewport).outlineColor === "rgb(12, 34, 56)",
        "the scoped viewport hover outline color never rendered",
        { timeout: 2000 }
      );
      const hovered = getComputedStyle(viewport);
      expect(hovered.outlineWidth).to.equal("3px");
      expect(hovered.outlineStyle).to.equal("dashed");
      expect(hovered.outlineColor).to.equal("rgb(12, 34, 56)");
      expect(hovered.outlineOffset).to.equal("-2px");

      await sendMouse({ type: "down" });
      // The press must keep the outline: give it two frames to change before asserting it did not.
      await settlePointer();
      const pressed = getComputedStyle(viewport);
      expect(pressed.outlineWidth).to.equal("3px");
      expect(pressed.outlineStyle).to.equal("dashed");
      expect(pressed.outlineColor).to.equal("rgb(12, 34, 56)");
      expect(pressed.outlineOffset).to.equal("-2px");
      await sendMouse({ type: "up" });
      el.style.removeProperty("--lr-scroller-hover-outline-width");
      el.style.removeProperty("--lr-scroller-hover-outline-color");
      await waitUntil(() => getComputedStyle(viewport).outlineColor === "rgb(70, 80, 90)");
      expect(getComputedStyle(viewport).outlineWidth).to.equal("0px");
      el.style.setProperty("--lr-theme-scroll-region-hover-outline-width", "4px");
      expect(getComputedStyle(viewport).outlineWidth).to.equal("4px");
    } finally {
      await resetMouse();
    }
  });

  it("emits only lr-scroll with its exact detail for ordinary movement when neither edge state changes", async () => {
    const el = await fixture<LyraScroller>(html`
      <lr-scroller label="Items" style="inline-size: 100px;">
        <div style="inline-size: 500px;">wide content</div>
      </lr-scroller>
    `);
    const viewport = el.shadowRoot!.querySelector(
      '[part="viewport"]'
    ) as HTMLElement;
    Object.defineProperty(viewport, "scrollWidth", {
      configurable: true,
      value: 500,
    });
    Object.defineProperty(viewport, "clientWidth", {
      configurable: true,
      value: 100,
    });
    const details: Array<{
      scrollLeft: number;
      scrollTop: number;
      scrollStart: boolean;
      scrollEnd: boolean;
    }> = [];
    let virtualScrollEvents = 0;
    el.addEventListener("lr-scroll", (event) => {
      details.push(
        (
          event as CustomEvent<{
            scrollLeft: number;
            scrollTop: number;
            scrollStart: boolean;
            scrollEnd: boolean;
          }>
        ).detail
      );
    });
    el.addEventListener('lr-virtual-scroll', () => virtualScrollEvents += 1);

    Object.defineProperty(viewport, "scrollLeft", {
      configurable: true,
      value: 20,
      writable: true,
    });
    viewport.dispatchEvent(new Event("scroll"));
    await nextFrame();
    viewport.scrollLeft = 30;
    viewport.dispatchEvent(new Event("scroll"));
    await nextFrame();

    expect(details).to.have.length(2);
    expect(details.map((detail) => detail.scrollLeft)).to.deep.equal([20, 30]);
    expect(details.map((detail) => detail.scrollTop)).to.deep.equal([0, 0]);
    expect(Object.keys(details[0]!).sort()).to.deep.equal([
      'scrollEnd',
      'scrollLeft',
      'scrollStart',
      'scrollTop',
    ]);
    expect(details.every((detail) => !detail.scrollStart && !detail.scrollEnd))
      .to.be.true;
    expect(virtualScrollEvents, 'lr-virtual-scroll belongs only to lr-virtual-list').to.equal(0);
  });

  it("coalesces a burst of native scroll events into one lr-scroll per animation frame", async () => {
    const el = await fixture<LyraScroller>(html`
      <lr-scroller label="Items" style="inline-size: 100px;">
        <div style="inline-size: 500px;">wide content</div>
      </lr-scroller>
    `);
    const viewport = el.shadowRoot!.querySelector(
      '[part="viewport"]'
    ) as HTMLElement;
    Object.defineProperty(viewport, "scrollWidth", { configurable: true, value: 500 });
    Object.defineProperty(viewport, "clientWidth", { configurable: true, value: 100 });
    Object.defineProperty(viewport, "scrollLeft", {
      configurable: true,
      value: 20,
      writable: true,
    });
    // Settle away from both edges first, so the burst below can only produce position-change
    // emissions -- an edge-state transition emits on its own, independently of this coalescing.
    viewport.dispatchEvent(new Event("scroll"));
    await nextFrame();
    await el.updateComplete;
    await nextFrame();

    const positions: number[] = [];
    el.addEventListener("lr-scroll", (event) => {
      positions.push((event as CustomEvent<{ scrollLeft: number }>).detail.scrollLeft);
    });

    // One fling: a dozen native scroll ticks inside a single frame. Uncoalesced this emitted a
    // dozen CustomEvents (and did a dozen scrollWidth/clientWidth layout reads). The scroller
    // reports the final position once at the frame boundary.
    for (let step = 1; step <= 12; step += 1) {
      viewport.scrollLeft = 20 + step * 5;
      viewport.dispatchEvent(new Event("scroll"));
    }
    expect(positions, "nothing is emitted before the frame boundary").to.have.length(0);
    await nextFrame();
    expect(positions).to.deep.equal([80]);

    // A later, separate frame still reports.
    viewport.scrollLeft = 100;
    viewport.dispatchEvent(new Event("scroll"));
    await nextFrame();
    expect(positions).to.deep.equal([80, 100]);
  });
});

it("constructs its resize observer in the adopted owner realm and disconnects it on adoption", async () => {
  const el = await fixture<LyraScroller>(html`<lr-scroller>content</lr-scroller>`);
  await el.updateComplete;
  el.remove();
  const frame = document.createElement("iframe");
  document.body.append(frame);
  const frameDocument = frame.contentDocument;
  const frameWindow = frame.contentWindow;
  if (!frameDocument || !frameWindow) {
    frame.remove();
    throw new Error("The iframe realm was unavailable.");
  }
  const originalResizeObserver = frameWindow.ResizeObserver;
  let constructions = 0;
  let disconnects = 0;
  class OwnerResizeObserver implements ResizeObserver {
    constructor(_callback: ResizeObserverCallback) { constructions += 1; }
    observe(): void {}
    unobserve(): void {}
    disconnect(): void { disconnects += 1; }
  }
  frameWindow.ResizeObserver = OwnerResizeObserver;

  try {
    frameDocument.body.append(frameDocument.adoptNode(el));
    await el.updateComplete;
    expect(constructions, "the destination window constructs the observer").to.equal(1);
    document.adoptNode(el);
    expect(disconnects, "adoption tears down the old owner observer").to.equal(1);
  } finally {
    frameWindow.ResizeObserver = originalResizeObserver;
    if (el.ownerDocument !== document) document.adoptNode(el);
    el.remove();
    frame.remove();
  }
});

describe("double-click jumps to an edge", () => {
  const viewportOf = (el: LyraScroller): HTMLElement =>
    el.shadowRoot!.querySelector('[part~="viewport"]') as HTMLElement;
  const controlOf = (el: LyraScroller, which: "previous" | "next"): HTMLElement =>
    el.shadowRoot!.querySelector(`[part~="${which}"]`) as HTMLElement;

  /** The viewport sets `scroll-behavior: smooth`, so an edge jump animates across several frames
   *  and does not necessarily move on the very first one. Wait for the position to hold steady
   *  across several consecutive frames rather than accepting the first repeat (which would just
   *  observe the pre-animation value twice). */
  const settled = async (read: () => number): Promise<number> => {
    let previous = Number.NaN;
    let stable = 0;
    for (let i = 0; i < 180; i++) {
      await new Promise((r) => requestAnimationFrame(() => r(null)));
      const current = read();
      stable = current === previous ? stable + 1 : 0;
      if (stable >= 8) return current;
      previous = current;
    }
    return read();
  };

  it("jumps to the far end and back in a horizontal LTR scroller", async () => {
    const el = await fixture<LyraScroller>(html`
      <lr-scroller controls orientation="horizontal" style="inline-size: 100px;">
        <div style="inline-size: 800px;">wide content</div>
      </lr-scroller>
    `);
    await el.updateComplete;
    const viewport = viewportOf(el);
    const max = viewport.scrollWidth - viewport.clientWidth;
    expect(max, "the fixture must actually overflow").to.be.greaterThan(0);

    controlOf(el, "next").dispatchEvent(new MouseEvent("dblclick", { bubbles: true }));
    expect(Math.round(await settled(() => viewport.scrollLeft))).to.equal(Math.round(max));

    controlOf(el, "previous").dispatchEvent(new MouseEvent("dblclick", { bubbles: true }));
    expect(Math.round(await settled(() => viewport.scrollLeft))).to.equal(0);
  });

  it("mirrors the end edge under RTL, where the far end is a negative scrollLeft", async () => {
    const el = await fixture<LyraScroller>(html`
      <lr-scroller controls dir="rtl" orientation="horizontal" style="inline-size: 100px;">
        <div style="inline-size: 800px;">wide content</div>
      </lr-scroller>
    `);
    await el.updateComplete;
    const viewport = viewportOf(el);
    controlOf(el, "next").dispatchEvent(new MouseEvent("dblclick", { bubbles: true }));
    const end = await settled(() => viewport.scrollLeft);
    expect(end, "RTL scrolls away from zero in the negative direction").to.be.lessThan(0);

    controlOf(el, "previous").dispatchEvent(new MouseEvent("dblclick", { bubbles: true }));
    expect(Math.round(await settled(() => viewport.scrollLeft))).to.equal(0);
  });

  it("keeps controls inside exact 320px LTR and RTL allocations while the long row scrolls in its viewport", async () => {
    for (const direction of ["ltr", "rtl"] as const) {
      const wrapper = await fixture<HTMLElement>(html`
        <div dir=${direction} style="inline-size: 320px; max-inline-size: 100%;">
          <lr-scroller controls label="Project cards" style="inline-size: 100%;">
            <span>InternationalizedScrollerCardWithoutAnyNaturalBreakOpportunity</span>
            <span>InternationalizedSecondaryScrollerCardWithoutAnyNaturalBreakOpportunity</span>
          </lr-scroller>
        </div>
      `);
      const el = wrapper.querySelector("lr-scroller") as LyraScroller;
      await el.updateComplete;
      const base = el.shadowRoot!.querySelector<HTMLElement>('[part="base"]')!;
      const viewport = viewportOf(el);
      const previous = controlOf(el, "previous");
      const next = controlOf(el, "next");
      const baseRect = base.getBoundingClientRect();

      expect(wrapper.scrollWidth).to.be.at.most(wrapper.clientWidth + 1);
      expect(base.scrollWidth).to.be.at.most(base.clientWidth + 1);
      expect(viewport.scrollWidth).to.be.greaterThan(viewport.clientWidth);
      expect(previous.getBoundingClientRect().left).to.be.at.least(baseRect.left - 1);
      expect(next.getBoundingClientRect().right).to.be.at.most(baseRect.right + 1);
      expect(getComputedStyle(base).direction).to.equal(direction);
    }
  });

});

for (const orientation of ['horizontal', 'vertical'] as const) {
  it(`keeps the edge items' focus rings inside the ${orientation} viewport`, async () => {
    const el = await fixture<LyraScroller>(html`
      <lr-scroller label="Items" orientation=${orientation} data-lr-theme-scope style="--lr-theme-focus-ring-width: 5px; inline-size: 240px; block-size: 160px">
        ${[1, 2, 3, 4, 5, 6, 7, 8].map((n) => html`<lr-button style=${orientation === 'vertical' ? 'display:block' : ''}>Item ${n}</lr-button>`)}
      </lr-scroller>
    `);
    await el.updateComplete;
    const viewport = el.shadowRoot!.querySelector<HTMLElement>('[part="viewport"]')!;
    const buttons = [...el.querySelectorAll('lr-button')];
    await Promise.all(buttons.map((button) => (button as HTMLElement & { updateComplete: Promise<unknown> }).updateComplete));
    for (const button of [buttons[0]!, buttons[buttons.length - 1]!]) {
      const base = button.shadowRoot!.querySelector<HTMLElement>('[part~="base"]')!;
      const atStart = button === buttons[0];
      viewport.scrollTo({ left: atStart ? 0 : viewport.scrollWidth, top: atStart ? 0 : viewport.scrollHeight, behavior: 'instant' });
      await focusByKeyboard(base, el.parentElement!);
      expectOutlineInsideClip(base, viewport);
    }
  });
}

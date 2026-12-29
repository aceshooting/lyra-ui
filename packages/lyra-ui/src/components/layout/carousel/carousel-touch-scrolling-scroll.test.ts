import { expectStaleAttribute } from '../../../../test/expected-stale-attributes.js';
import { expect, fixture, html, oneEvent, waitUntil } from '@open-wc/testing';
import '../../lr-carousel.js';
import '../../lr-carousel-item.js';
import type { LyraCarousel } from '../../lr-carousel.js';
import '../../../translations/ar/layout.js';

// These fixtures deliberately verify that retired attributes remain inert.
expectStaleAttribute('lr-carousel', 'accessible-label');

async function carousel(
  template = html`
    <lr-carousel navigation pagination>
      <div>One</div>
      <div>Two</div>
      <div>Three</div>
    </lr-carousel>
  `
): Promise<LyraCarousel> {
  const el = (await fixture(template)) as LyraCarousel;
  await el.updateComplete;
  return el;
}

describe("touch scrolling and scroll-snap", () => {
  const SETTLE_WAIT = 400;

  function viewportOf(el: LyraCarousel): HTMLElement {
    return el.shadowRoot!.querySelector('[part~="scroll-container"]') as HTMLElement;
  }

  function slidesOf(el: LyraCarousel): HTMLElement[] {
    return [...el.children] as HTMLElement[];
  }

  /** Inline offset that would bring `slide` flush with the viewport's inline start. Mirrors what a
   *  swipe resolves to, and stays correct under RTL (where the inline start is the right edge). */
  function inlineDelta(el: LyraCarousel, slide: HTMLElement): number {
    const viewportRect = viewportOf(el).getBoundingClientRect();
    const slideRect = slide.getBoundingClientRect();
    return el.getAttribute("dir") === "rtl"
      ? slideRect.right - viewportRect.right
      : slideRect.left - viewportRect.left;
  }

  /** Waits for the active real slide to reach the viewport and remain there through the 120ms
   *  scroll-settle window. A smooth scroll may not start during the first polling interval on a
   *  loaded engine, so two initially equal scroll offsets are not evidence that it has settled. */
  async function scrollAtRest(el: LyraCarousel): Promise<void> {
    let alignedSamples = 0;
    await waitUntil(
      () => {
        const activeSlide = slidesOf(el)[el.currentSlide];
        alignedSamples =
          activeSlide !== undefined && Math.abs(inlineDelta(el, activeSlide)) <= 2
            ? alignedSamples + 1
            : 0;
        return alignedSamples >= 4;
      },
      "the active slide did not settle flush with the viewport",
      { interval: 50, timeout: 5000 },
    );
  }

  async function sized(direction?: "rtl"): Promise<LyraCarousel> {
    const el = await carousel(html`
      <lr-carousel
        navigation
        dir=${direction ?? "ltr"}
        style="inline-size: 300px"
        aria-label="Panels"
      >
        <div style="block-size: 60px">One</div>
        <div style="block-size: 60px">Two</div>
        <div style="block-size: 60px">Three</div>
      </lr-carousel>
    `);
    await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
    return el;
  }

  it("lays the slides out in a snapping, natively scrollable track", async () => {
    const el = await sized();
    const viewport = viewportOf(el);
    const viewportStyle = getComputedStyle(viewport);

    expect(viewportStyle.overflowX).to.equal("auto");
    expect(viewportStyle.overflowY).to.equal("hidden");
    expect(viewportStyle.scrollSnapType).to.contain("inline");
    expect(viewportStyle.scrollSnapType).to.contain("mandatory");
    expect(getComputedStyle(slidesOf(el)[0]!).scrollSnapAlign).to.contain("start");
    // Three viewport-width slides in a 300px allocation: the track really overflows, which is what
    // makes the browser's own touch/momentum scrolling available at all.
    expect(viewport.scrollWidth).to.be.greaterThan(viewport.clientWidth);
    expect(Math.round(slidesOf(el)[0]!.getBoundingClientRect().width)).to.equal(
      Math.round(viewport.clientWidth)
    );
  });

  it("resolves a percentage --scroll-hint against the live allocation", async () => {
    const el = await sized();
    const viewport = viewportOf(el);
    el.style.setProperty("--scroll-hint", "10%");
    await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));

    const viewportRect = viewport.getBoundingClientRect();
    const firstRect = slidesOf(el)[0]!.getBoundingClientRect();
    expect(Math.round(firstRect.left - viewportRect.left)).to.equal(30);
    expect(Math.round(firstRect.width)).to.equal(240);
  });

  for (const [direction, orientation, hint] of [
    ['ltr', 'horizontal', '120px'],
    ['rtl', 'horizontal', '30%'],
    ['ltr', 'vertical', '120px'],
  ] as const) {
    it(`leaves room for the final ${hint} hint in a ${direction} ${orientation} carousel`, async () => {
      const el = await carousel(html`
        <lr-carousel dir=${direction} orientation=${orientation} aria-label="Panels"
          style="inline-size: 400px; block-size: 400px; --slide-gap: 16px; --scroll-hint: ${hint}">
          <div>One</div><div>Two</div><div>Three</div>
        </lr-carousel>
      `);
      const viewport = viewportOf(el);
      const last = slidesOf(el)[2]!;
      const vertical = orientation === 'vertical';
      const offset = () => vertical
        ? last.getBoundingClientRect().top - viewport.getBoundingClientRect().top
        : Math.abs(inlineDelta(el, last));
      const extent = vertical ? last.getBoundingClientRect().height : last.getBoundingClientRect().width;
      const span = vertical ? viewport.clientHeight : viewport.clientWidth;
      expect(extent, 'one page between the hints').to.be.closeTo(span - 240, 1);
      const travel = vertical ? viewport.scrollHeight - span : viewport.scrollWidth - span;
      expect(travel, 'both slide steps fit').to.be.closeTo(2 * (extent + 16), 1);
      el.goToSlide(2, 'instant');
      await el.updateComplete;
      await waitUntil(() => Math.abs(offset() - 120) <= 1, 'last slide reaches the snap position');
      viewport.dispatchEvent(new Event('scrollend'));
      await el.updateComplete;
      expect(el.currentSlide).to.equal(2);
      expect(offset()).to.be.closeTo(120, 1);
    });
  }

  it("adopts the slide the user scrolled to and announces it once", async () => {
    const el = await sized();
    const viewport = viewportOf(el);
    const delta = inlineDelta(el, slidesOf(el)[1]!);
    let changes = 0;
    el.addEventListener("lr-slide-change", () => (changes += 1));

    const changed = oneEvent(el, "lr-slide-change");
    viewport.scrollBy({ left: delta, behavior: "instant" });
    const event = await changed;
    // wait-reason: real timing semantics, scroll-settle debounce; exactly one change must follow
    await new Promise<void>((resolve) => setTimeout(resolve, SETTLE_WAIT));

    expect(event.detail.index).to.equal(1);
    expect(event.detail.slide === slidesOf(el)[1]).to.equal(true);
    expect(el.currentSlide).to.equal(1);
    expect(changes, "one settled gesture emits exactly one change").to.equal(1);
    expect(slidesOf(el)[1]!.inert).to.be.false;
    expect(slidesOf(el)[0]!.inert).to.be.true;
  });

  it("settles instead of reacting to every scroll event of one gesture", async () => {
    const el = await sized();
    const viewport = viewportOf(el);
    let changes = 0;
    el.addEventListener("lr-slide-change", () => (changes += 1));

    viewport.scrollBy({ left: inlineDelta(el, slidesOf(el)[2]!), behavior: "instant" });
    for (let tick = 0; tick < 6; tick += 1) {
      viewport.dispatchEvent(new Event("scroll"));
    }
    // wait-reason: real timing semantics, scroll-settle debounce collapses one gesture into one change
    await new Promise<void>((resolve) => setTimeout(resolve, SETTLE_WAIT));

    expect(el.currentSlide).to.equal(2);
    expect(changes).to.equal(1);
  });

  it("maps a scroll to the visually adjacent slide under RTL", async () => {
    const el = await sized("rtl");
    const viewport = viewportOf(el);
    const delta = inlineDelta(el, slidesOf(el)[1]!);

    expect(delta, "the second slide sits to the inline start, i.e. left, under RTL").to.be.lessThan(
      0
    );
    const changed = oneEvent(el, "lr-slide-change");
    viewport.scrollBy({ left: delta, behavior: "instant" });
    const event = await changed;

    expect(event.detail.index).to.equal(1);
    expect(event.detail.slide === slidesOf(el)[1]).to.equal(true);
    expect(el.currentSlide).to.equal(1);
  });

  it("does not scroll the track back when the index came from the user's own scroll", async () => {
    const el = await sized();
    const viewport = viewportOf(el);
    const delta = inlineDelta(el, slidesOf(el)[1]!);
    const changed = oneEvent(el, "lr-slide-change");
    viewport.scrollBy({ left: delta, behavior: "instant" });
    await changed;

    const calls: unknown[] = [];
    const original = viewport.scrollBy.bind(viewport);
    viewport.scrollBy = ((...args: unknown[]) => {
      calls.push(args[0]);
      return (original as (...a: unknown[]) => void)(...args);
    }) as typeof viewport.scrollBy;
    try {
      // wait-reason: negative assertion, adopting a scrolled slide must not re-drive the scroller
      await new Promise<void>((resolve) => setTimeout(resolve, SETTLE_WAIT));
      expect(calls.length, "adopting a scrolled slide must not re-drive the scroller").to.equal(0);
    } finally {
      viewport.scrollBy = original;
    }
  });

  it("scrolls the track when a button, key, or the index property changes the slide", async () => {
    const el = await sized();
    const viewport = viewportOf(el);
    const next = el.shadowRoot!.querySelector('[part~="navigation-button-next"]') as HTMLButtonElement;

    next.click();
    await el.updateComplete;
    await scrollAtRest(el);

    expect(el.currentSlide).to.equal(1);
    expect(
      Math.abs(inlineDelta(el, slidesOf(el)[1]!)),
      "slide two is flush with the viewport",
    ).to.be.at.most(2);
    expect(viewport.scrollLeft).to.not.equal(0);
  });

  it("scrolls instantly rather than smoothly under prefers-reduced-motion", async () => {
    // `instant`, not `auto`: `auto` defers to the stylesheet, whose own `scroll-behavior: smooth`
    // would animate the very scroll the preference asks not to animate.
    const originalMatchMedia = window.matchMedia;
    window.matchMedia = ((query: string) => ({
      matches: query === "(prefers-reduced-motion: reduce)",
      media: query,
      addEventListener: () => {},
      removeEventListener: () => {},
    })) as unknown as typeof window.matchMedia;

    try {
      const el = await sized();
      const viewport = viewportOf(el);
      const behaviors: (string | undefined)[] = [];
      const original = viewport.scrollBy.bind(viewport);
      viewport.scrollBy = ((options: ScrollToOptions) => {
        behaviors.push(options?.behavior);
        return (original as (o: ScrollToOptions) => void)(options);
      }) as typeof viewport.scrollBy;

      el.goToSlide(2);
      await el.updateComplete;
      expect(behaviors).to.deep.equal(["instant"]);
    } finally {
      window.matchMedia = originalMatchMedia;
    }
  });

  it("scrolls smoothly when motion is allowed", async () => {
    const el = await sized();
    const viewport = viewportOf(el);
    const behaviors: (string | undefined)[] = [];
    const original = viewport.scrollBy.bind(viewport);
    viewport.scrollBy = ((options: ScrollToOptions) => {
      behaviors.push(options?.behavior);
      return (original as (o: ScrollToOptions) => void)(options);
    }) as typeof viewport.scrollBy;

    el.goToSlide(2);
    await el.updateComplete;
    expect(behaviors).to.deep.equal(["smooth"]);
  });

  it("still arms its scroll-settle debounce after a disconnect and reconnect", async () => {
    // The scroll settle runs on the shared DebounceController. Teardown must `cancel()` it, never
    // `dispose()` it: a disconnect here may be a re-parent, and a disposed controller silently
    // refuses every later `push()`. Asserting the armed flag rather than the resulting
    // `lr-slide-change` is deliberate -- `scrollend` settles the slide synchronously through a
    // path that bypasses the debounce entirely, so an outcome assertion would pass either way.
    const el = await sized();
    const parent = el.parentElement!;
    const armed = (): boolean =>
      (el as unknown as { scrollSettle: { pending: boolean } }).scrollSettle.pending;

    viewportOf(el).dispatchEvent(new Event("scroll"));
    expect(armed(), "a connected carousel arms on scroll").to.be.true;

    el.remove();
    expect(armed(), "disconnect discards the in-flight settle").to.be.false;
    parent.append(el);
    await el.updateComplete;
    await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));

    viewportOf(el).dispatchEvent(new Event("scroll"));
    expect(armed(), "a reconnected carousel can still arm one").to.be.true;
    await waitUntil(() => !armed(), 'the settle stayed armed forever');
    expect(armed(), "and it settles rather than staying armed forever").to.be.false;
  });

  it("drops a pending scroll settle when the carousel disconnects mid-gesture", async () => {
    const el = await sized();
    const viewport = viewportOf(el);
    const parent = el.parentElement!;
    let changes = 0;
    el.addEventListener("lr-slide-change", () => (changes += 1));

    viewport.scrollBy({ left: inlineDelta(el, slidesOf(el)[1]!), behavior: "instant" });
    el.remove();
    // wait-reason: negative assertion, a disconnected carousel must not emit a settled change
    await new Promise<void>((resolve) => setTimeout(resolve, SETTLE_WAIT));

    expect(changes).to.equal(0);
    expect(el.currentSlide).to.equal(0);
    parent.append(el);
  });

  it("scrolls all the way to the last slide, without stopping at the ones it crosses", async () => {
    const el = await sized();
    const viewport = viewportOf(el);

    viewport.focus();
    viewport.dispatchEvent(new KeyboardEvent("keydown", { key: "End", bubbles: true }));
    await el.updateComplete;
    await scrollAtRest(el);

    expect(el.currentSlide).to.equal(2);
    // scroll-snap-stop: always would strand this a whole slide short.
    expect(Math.abs(inlineDelta(el, slidesOf(el)[2]!))).to.be.at.most(2);
  });

  it("shows several slides at once through --lr-carousel-slide-basis", async () => {
    const el = await sized();
    const viewport = viewportOf(el);
    const slideWidth = () => slidesOf(el)[0]!.getBoundingClientRect().width;
    expect(Math.round(slideWidth()), "unset, one slide fills the viewport").to.equal(
      Math.round(viewport.clientWidth)
    );

    el.style.setProperty("--lr-carousel-slide-basis", "50%");
    await el.updateComplete;
    await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
    expect(Math.round(slideWidth())).to.equal(Math.round(viewport.clientWidth / 2));
    expect(getComputedStyle(slidesOf(el)[0]!).scrollSnapAlign).to.contain("start");
  });

  it("is accessible with focusable content inside an off-screen slide", async () => {
    const el = await carousel(html`
      <lr-carousel aria-label="Panels" style="inline-size: 300px">
        <div><a href="#one">First link</a></div>
        <div><a href="#two">Second link</a></div>
      </lr-carousel>
    `);
    await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
    expect(slidesOf(el)[1]!.inert).to.be.true;
    await expect(el).to.be.accessible();
  });

  it("falls back to the real slide when a loop wraparound's target index has no corresponding clone", async () => {
    const el = await carousel(html`
      <lr-carousel loop style="inline-size: 300px">
        <div style="block-size: 60px">One</div>
        <div style="block-size: 60px">Two</div>
        <div style="block-size: 60px">Three</div>
        <div style="block-size: 60px">Four</div>
        <div style="block-size: 60px">Five</div>
      </lr-carousel>
    `);
    await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
    const slides = slidesOf(el);

    // Only the last slide (index 4) is cloned into the "before" endcap (cloneCount is 1 with the
    // default slidesPerPage/slidesPerMove). A jump far enough past the start lands on an index
    // that clone set never covers, so alignment must fall back to the real slide instead of
    // silently failing to scroll at all.
    el.goToSlide(-7, "instant");
    await el.updateComplete;
    expect(el.currentSlide).to.equal(3);
    await scrollAtRest(el);
    expect(
      Math.abs(inlineDelta(el, slides[3]!)),
      "the real slide is flush even though its clone was missing"
    ).to.be.at.most(2);
  });

  it("wraps onto an existing loop clone and silently re-homes onto the real slide once it settles", async () => {
    const el = await carousel(html`
      <lr-carousel loop style="inline-size: 300px">
        <div style="block-size: 60px">One</div>
        <div style="block-size: 60px">Two</div>
        <div style="block-size: 60px">Three</div>
      </lr-carousel>
    `);
    await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
    const slides = slidesOf(el);

    el.previous("instant");
    await el.updateComplete;
    expect(el.currentSlide, "wraps backward from the first slide to the last").to.equal(2);
    await scrollAtRest(el);
    expect(
      Math.abs(inlineDelta(el, slides[2]!)),
      "the wrap silently re-homes onto the real last slide"
    ).to.be.at.most(2);
  });

  for (const direction of ['before', 'after'] as const) {
    for (const behavior of ['smooth', 'instant'] as const) {
      it(`keeps the active slide when its ${direction} endcap is rebuilt during a ${behavior} wrap`, async () => {
        const el = await carousel(html`<lr-carousel loop style="inline-size: 300px">
          <div>One</div><div>Two</div><div>Three</div>
        </lr-carousel>`);
        const last = el.children.length - 1;
        const start = direction === 'before' ? 0 : last;
        const target = direction === 'before' ? last : 0;
        el.goToSlide(start, 'instant');
        await scrollAtRest(el);
        const changes: number[] = [];
        el.addEventListener('lr-slide-change', event => { changes.push(event.detail.index); });
        const slide = slidesOf(el)[target]!;
        if (direction === 'before') el.previous(behavior);
        else el.next(behavior);
        await el.updateComplete;
        slide.textContent = 'Updated slide title';
        await waitUntil(() => el.shadowRoot!.querySelector(
          `[data-carousel-clone="${direction}"][data-carousel-index="${target}"]`)?.textContent === 'Updated slide title');
        await scrollAtRest(el);
        expect(el.currentSlide).to.equal(target);
        expect(slide.inert).to.equal(false);
        expect(changes).to.deep.equal([target]);
      });
    }
  }

  it('accepts a replacement collection when every slide is removed during a looping wrap', async () => {
    const el = await carousel(html`<lr-carousel loop style="inline-size: 300px">
      <div>One</div><div>Two</div><div>Three</div>
    </lr-carousel>`);
    await scrollAtRest(el);
    el.previous('instant');
    await el.updateComplete;
    el.replaceChildren();
    await waitUntil(() => el.currentSlide === 0 && !el.shadowRoot!.querySelector('[data-carousel-clone]'));
    const first = document.createElement('lr-carousel-item');
    first.textContent = 'New first slide';
    const second = document.createElement('lr-carousel-item');
    second.textContent = 'New second slide';
    el.append(first);
    await waitUntil(() => first.hasAttribute('aria-label'), 'the replacement slide is registered');
    expect(first.inert).to.equal(false);
    el.append(second);
    await waitUntil(() => second.hasAttribute('aria-label'), 'the second replacement slide is registered');
    el.goToSlide(1, 'instant');
    await scrollAtRest(el);
    expect(el.currentSlide).to.equal(1);
    expect(second.inert).to.equal(false);
    expect(first.inert).to.equal(true);
  });

  it("adopts a scroll that rests on a loop clone without emitting a redundant slide change", async () => {
    const el = await carousel(html`
      <lr-carousel loop style="inline-size: 300px">
        <div style="block-size: 60px">One</div>
        <div style="block-size: 60px">Two</div>
        <div style="block-size: 60px">Three</div>
      </lr-carousel>
    `);
    await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
    const viewport = viewportOf(el);
    const slides = slidesOf(el);

    el.goToSlide(2, "instant");
    await el.updateComplete;
    await scrollAtRest(el);

    let changes = 0;
    el.addEventListener("lr-slide-change", () => (changes += 1));
    const beforeClone = el.shadowRoot!.querySelector(
      '[data-clone-set="before"] [data-carousel-index="2"]'
    ) as HTMLElement;
    expect(
      beforeClone != null, "precondition: the last slide is mirrored before the real sequence").to.equal(true);
    const delta = inlineDelta(el, beforeClone);

    viewport.scrollBy({ left: delta, behavior: "instant" });
    // wait-reason: negative assertion, resting on a clone of the active slide emits no event
    await new Promise<void>((resolve) => setTimeout(resolve, SETTLE_WAIT));

    expect(el.currentSlide, "the index does not change -- it was already 2").to.equal(2);
    expect(changes, "resting on a clone of the ALREADY active slide emits no event").to.equal(0);
    expect(
      Math.abs(inlineDelta(el, slides[2]!)),
      "the viewport is re-homed onto the real slide, not left on the clone"
    ).to.be.at.most(2);
  });

  it("does not connect duplicate custom elements in loop endcaps", async () => {
    const tagName = `test-carousel-loop-slide-${Date.now()}`;
    let connections = 0;
    customElements.define(
      tagName,
      class extends HTMLElement {
        connectedCallback(): void {
          connections += 1;
        }
      }
    );
    const el = await carousel(html`<lr-carousel loop></lr-carousel>`);
    const first = document.createElement(tagName);
    first.textContent = "One";
    const second = document.createElement(tagName);
    second.textContent = "Two";
    el.append(first, second);
    await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
    await el.updateComplete;

    expect(connections).to.equal(2);
    expect(
      el.shadowRoot!.querySelectorAll(`[data-clone-set] ${tagName}`).length
    ).to.equal(0);
  });

  it("does not duplicate media elements in loop endcaps", async () => {
    const el = await carousel(html`
      <lr-carousel loop>
        <div><video muted></video>One</div>
        <div><video muted></video>Two</div>
      </lr-carousel>
    `);
    await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
    await el.updateComplete;

    expect(
      el.shadowRoot!.querySelectorAll("[data-clone-set] video").length
    ).to.equal(0);
  });

  it("synchronizes safe plain loop snapshots after original content changes", async () => {
    const el = await carousel(html`
      <lr-carousel loop>
        <div data-slide="one">One</div>
        <div>Two</div>
      </lr-carousel>
    `);
    await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
    const original = el.querySelector<HTMLElement>('[data-slide="one"]')!;
    original.textContent = "One updated";
    await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
    await el.updateComplete;

    expect(
      el.shadowRoot!
        .querySelector<HTMLElement>(
          '[data-clone-set="after"] [data-carousel-index="0"]'
        )
        ?.textContent?.trim()
    ).to.equal("One updated");
  });

  it("synchronizes loop snapshots after a standalone late slide visibility change", async () => {
    const el = await carousel(html`
      <lr-carousel loop>
        <div data-slide="one">One</div>
        <div>Two</div>
      </lr-carousel>
    `);
    await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
    const original = el.querySelector<HTMLElement>('[data-slide="one"]')!;
    const clone = () =>
      el.shadowRoot!.querySelector<HTMLElement>(
        '[data-clone-set="after"] [data-carousel-index="0"]'
      );
    expect(clone()?.hidden).to.be.false;

    original.hidden = true;
    await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
    await el.updateComplete;
    expect(clone() === null).to.equal(true);
  });

  it("synchronizes loop snapshots after a late slide visibility change in the same update", async () => {
    const el = await carousel(html`
      <lr-carousel loop>
        <div data-slide="one">One</div>
        <div>Two</div>
      </lr-carousel>
    `);
    await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
    const original = el.querySelector<HTMLElement>('[data-slide="one"]')!;
    const clone = () =>
      el.shadowRoot!.querySelector<HTMLElement>(
        '[data-clone-set="after"] [data-carousel-index="0"]'
      );
    expect(clone()?.hidden).to.be.false;

    original.hidden = true;
    el.strings = { carouselSlidePosition: "Page {index}/{total}" };
    await el.updateComplete;
    expect(clone() === null).to.equal(true);
  });
});

describe("carousel drag completion", () => {
  function dragViewport(el: LyraCarousel): HTMLElement {
    const viewport = el.shadowRoot!.querySelector(
      '[part~="scroll-container"]'
    ) as HTMLElement;
    viewport.setPointerCapture = () => {};
    viewport.releasePointerCapture = () => {};
    viewport.hasPointerCapture = () => true;
    return viewport;
  }

  function startDrag(viewport: HTMLElement, pointerId: number): void {
    viewport.dispatchEvent(
      new PointerEvent("pointerdown", {
        pointerId,
        pointerType: "mouse",
        isPrimary: true,
        button: 0,
        clientX: 200,
        bubbles: true,
      })
    );
    viewport.dispatchEvent(
      new PointerEvent("pointermove", {
        pointerId,
        pointerType: "mouse",
        clientX: 120,
        bubbles: true,
      })
    );
  }

  for (const change of ['orientation', 'mouseDragging', 'loop', 'slidesPerPage', 'currentSlide', 'slide removal', 'resize'] as const) {
    it(`releases a mouse drag when ${change} changes its starting point`, async () => {
      const el = await carousel(html`
        <lr-carousel mouse-dragging style="inline-size: 320px; block-size: 200px">
          <div>One</div><div>Two</div><div>Three</div>
        </lr-carousel>
      `);
      const viewport = dragViewport(el);
      const released: number[] = [];
      viewport.releasePointerCapture = id => { released.push(id); };
      const changes: number[] = [];
      el.addEventListener('lr-slide-change', event => { changes.push(event.detail.index); });
      startDrag(viewport, 7);
      expect(viewport.scrollLeft).to.be.greaterThan(0);
      switch (change) {
        case 'orientation': el.orientation = 'vertical'; break;
        case 'mouseDragging': el.mouseDragging = false; break;
        case 'loop': el.loop = true; break;
        case 'slidesPerPage': el.slidesPerPage = 2; break;
        case 'currentSlide': el.currentSlide = 1; break;
        case 'slide removal': el.firstElementChild!.remove(); break;
        case 'resize': el.style.inlineSize = '280px'; break;
      }
      if (change === 'resize') await waitUntil(() => !viewport.hasAttribute('data-dragging'), 'the resize ends the drag');
      if (change === 'slide removal') await waitUntil(() => el.slides === 2, 'the slot loses the first slide');
      await el.updateComplete;
      expect(viewport.hasAttribute('data-dragging')).to.equal(false);
      expect(released).to.deep.equal([7]);
      const index = change === 'currentSlide' ? 1 : 0;
      const axis = change === 'orientation' ? 'top' : 'left';
      const offset = () => el.children[index]!.getBoundingClientRect()[axis] - viewport.getBoundingClientRect()[axis];
      expect(Math.abs(offset())).to.be.lessThan(2);
      viewport.dispatchEvent(new PointerEvent('pointermove', { pointerId: 7, buttons: 0, clientX: -100, clientY: -100 }));
      viewport.dispatchEvent(new PointerEvent('pointerup', { pointerId: 7 }));
      viewport.dispatchEvent(new Event('scrollend'));
      await el.updateComplete;
      expect(Math.abs(offset())).to.be.lessThan(2);
      expect(el.currentSlide).to.equal(index);
      expect(changes).to.deep.equal(change === 'slide removal' ? [0] : []);

      el.mouseDragging = true;
      el.orientation = 'horizontal';
      await el.updateComplete;
      startDrag(viewport, 8);
      expect(viewport.hasAttribute('data-dragging')).to.equal(true);
      viewport.dispatchEvent(new PointerEvent('pointerup', { pointerId: 8 }));
      expect(released).to.deep.equal([7, 8]);
    });
  }

  it('keeps a mouse drag through live content updates without settling its preview', async () => {
    const el = await carousel(html`
      <lr-carousel mouse-dragging style="inline-size: 320px"><div>One</div><div>Two</div><div>Three</div></lr-carousel>
    `);
    const viewport = dragViewport(el);
    startDrag(viewport, 9);
    el.lastElementChild!.replaceWith(document.createElement('div'));
    el.navigation = true;
    await el.updateComplete;
    viewport.dispatchEvent(new PointerEvent('pointermove', { pointerId: 9, buttons: 1, clientX: -80 }));
    const preview = viewport.scrollLeft;
    expect(preview).to.be.greaterThan(250);
    el.lastElementChild!.setAttribute('hidden', '');
    await waitUntil(() => el.slides === 2, 'the unrelated slide is hidden');
    await el.updateComplete;
    expect(viewport.scrollLeft).to.be.closeTo(preview, 1);
    viewport.dispatchEvent(new Event('scrollend'));
    expect(el.currentSlide).to.equal(0);
    expect(viewport.hasAttribute('data-dragging')).to.equal(true);
    viewport.dispatchEvent(new PointerEvent('pointerup', { pointerId: 9 }));
    viewport.dispatchEvent(new Event('scrollend'));
    expect(el.currentSlide).to.equal(1);
  });

  it("ends a drag on pointerup and swallows the click the gesture would emit", async () => {
    const el = await carousel(html`
      <lr-carousel mouse-dragging style="inline-size: 320px">
        <lr-carousel-item>One</lr-carousel-item>
        <lr-carousel-item>Two</lr-carousel-item>
      </lr-carousel>
    `);
    const viewport = dragViewport(el);
    startDrag(viewport, 7);
    expect(viewport.hasAttribute("data-dragging")).to.be.true;

    viewport.dispatchEvent(
      new PointerEvent("pointerup", { pointerId: 7, pointerType: "mouse", bubbles: true })
    );
    expect(viewport.hasAttribute("data-dragging")).to.be.false;

    const swallowed = new MouseEvent("click", { bubbles: true, cancelable: true });
    viewport.dispatchEvent(swallowed);
    expect(swallowed.defaultPrevented, "the click that ends a drag never reaches a slide").to.be
      .true;

    // A pointerup for some other pointer is not this drag and must be ignored.
    viewport.dispatchEvent(
      new PointerEvent("pointerup", { pointerId: 99, pointerType: "mouse", bubbles: true })
    );
    expect(el.currentSlide).to.equal(0);
  });

  it("ends a drag when the viewport loses pointer capture", async () => {
    const el = await carousel(html`
      <lr-carousel mouse-dragging style="inline-size: 320px">
        <lr-carousel-item>One</lr-carousel-item>
        <lr-carousel-item>Two</lr-carousel-item>
      </lr-carousel>
    `);
    const viewport = dragViewport(el);
    startDrag(viewport, 8);
    expect(viewport.hasAttribute("data-dragging")).to.be.true;

    viewport.dispatchEvent(
      new PointerEvent("lostpointercapture", {
        pointerId: 8,
        pointerType: "mouse",
        bubbles: true,
      })
    );
    expect(viewport.hasAttribute("data-dragging")).to.be.false;
    expect(el.currentSlide).to.equal(0);
  });

  it("realigns canceled and lost-capture drags according to the motion preference", async () => {
    const originalMatchMedia = window.matchMedia;
    try {
      for (const reduced of [false, true]) {
        window.matchMedia = ((query: string) => ({
          matches: query === "(prefers-reduced-motion: reduce)" && reduced,
          media: query,
          addEventListener: () => {},
          removeEventListener: () => {},
        })) as unknown as typeof window.matchMedia;

        for (const eventType of ["pointercancel", "lostpointercapture"] as const) {
          const el = await carousel(html`
            <lr-carousel mouse-dragging style="inline-size: 320px">
              <lr-carousel-item>One</lr-carousel-item>
              <lr-carousel-item>Two</lr-carousel-item>
            </lr-carousel>
          `);
          const viewport = dragViewport(el);
          const behaviors: (string | undefined)[] = [];
          viewport.scrollBy = ((options: ScrollToOptions) => {
            behaviors.push(options.behavior);
          }) as typeof viewport.scrollBy;

          startDrag(viewport, 18);
          viewport.dispatchEvent(
            new PointerEvent(eventType, {
              pointerId: 18,
              pointerType: "mouse",
              bubbles: true,
            })
          );

          expect(
            behaviors,
            `${eventType} uses the ${reduced ? "reduced" : "full"}-motion branch`
          ).to.deep.equal([reduced ? "instant" : "smooth"]);
          el.remove();
        }
      }
    } finally {
      window.matchMedia = originalMatchMedia;
    }
  });

  it("lets an ordinary click through when no drag preceded it", async () => {
    const el = await carousel(html`
      <lr-carousel mouse-dragging style="inline-size: 320px">
        <lr-carousel-item>One</lr-carousel-item>
        <lr-carousel-item>Two</lr-carousel-item>
      </lr-carousel>
    `);
    const viewport = dragViewport(el);
    const plain = new MouseEvent("click", { bubbles: true, cancelable: true });
    viewport.dispatchEvent(plain);
    expect(plain.defaultPrevented).to.be.false;
  });

  it("ignores a pointerdown that isn't a primed left-button mouse gesture", async () => {
    const el = await carousel(html`
      <lr-carousel style="inline-size: 320px">
        <lr-carousel-item>One</lr-carousel-item>
        <lr-carousel-item>Two</lr-carousel-item>
      </lr-carousel>
    `);
    const viewport = dragViewport(el);
    viewport.dispatchEvent(
      new PointerEvent("pointerdown", {
        pointerId: 100,
        pointerType: "mouse",
        isPrimary: true,
        button: 0,
        clientX: 200,
        bubbles: true,
      })
    );
    expect(viewport.hasAttribute("data-dragging"), "mouseDragging is off by default").to.be.false;

    el.mouseDragging = true;
    await el.updateComplete;
    viewport.dispatchEvent(
      new PointerEvent("pointerdown", {
        pointerId: 101,
        pointerType: "touch",
        button: 0,
        clientX: 200,
        bubbles: true,
      })
    );
    expect(viewport.hasAttribute("data-dragging"), "touch keeps native scrolling").to.be.false;

    viewport.dispatchEvent(
      new PointerEvent("pointerdown", {
        pointerId: 102,
        pointerType: "mouse",
        isPrimary: true,
        button: 2,
        clientX: 200,
        bubbles: true,
      })
    );
    expect(viewport.hasAttribute("data-dragging"), "only the primary button starts a drag").to.be
      .false;
  });

  it("ignores a pointermove for a different pointer and a move under the drag threshold", async () => {
    const el = await carousel(html`
      <lr-carousel mouse-dragging style="inline-size: 320px">
        <lr-carousel-item>One</lr-carousel-item>
        <lr-carousel-item>Two</lr-carousel-item>
      </lr-carousel>
    `);
    const viewport = dragViewport(el);
    const scrollToCalls: unknown[] = [];
    viewport.scrollTo = ((options: unknown) => {
      scrollToCalls.push(options);
    }) as typeof viewport.scrollTo;

    viewport.dispatchEvent(
      new PointerEvent("pointerdown", {
        pointerId: 110,
        pointerType: "mouse",
        isPrimary: true,
        button: 0,
        clientX: 200,
        bubbles: true,
      })
    );
    viewport.dispatchEvent(
      new PointerEvent("pointermove", {
        pointerId: 999,
        pointerType: "mouse",
        clientX: 0,
        bubbles: true,
      })
    );
    expect(scrollToCalls, "a move for a different pointer must not drive this drag").to.have
      .length(0);

    viewport.dispatchEvent(
      new PointerEvent("pointermove", {
        pointerId: 110,
        pointerType: "mouse",
        clientX: 201,
        bubbles: true,
      })
    );
    expect(scrollToCalls, "a sub-threshold move must not scroll yet").to.have.length(0);

    viewport.dispatchEvent(
      new PointerEvent("pointermove", {
        pointerId: 110,
        pointerType: "mouse",
        clientX: 150,
        bubbles: true,
      })
    );
    expect(scrollToCalls.length, "crossing the threshold engages the drag").to.be.greaterThan(0);
  });

  it("drags along the block axis when the orientation is vertical", async () => {
    const el = await carousel(html`
      <lr-carousel mouse-dragging orientation="vertical" style="block-size: 200px">
        <div style="block-size: 200px">One</div>
        <div style="block-size: 200px">Two</div>
      </lr-carousel>
    `);
    const viewport = dragViewport(el);
    viewport.dispatchEvent(
      new PointerEvent("pointerdown", {
        pointerId: 120,
        pointerType: "mouse",
        isPrimary: true,
        button: 0,
        clientY: 200,
        bubbles: true,
      })
    );
    viewport.dispatchEvent(
      new PointerEvent("pointermove", {
        pointerId: 120,
        pointerType: "mouse",
        clientY: 120,
        bubbles: true,
      })
    );
    expect(viewport.hasAttribute("data-dragging")).to.be.true;
    expect(viewport.scrollTop, "the block axis actually moved").to.not.equal(0);
    viewport.dispatchEvent(
      new PointerEvent("pointerup", { pointerId: 120, pointerType: "mouse", bubbles: true })
    );
  });

  it("starts a drag even if the browser rejects pointer capture", async () => {
    const el = await carousel(html`
      <lr-carousel mouse-dragging style="inline-size: 320px">
        <lr-carousel-item>One</lr-carousel-item>
        <lr-carousel-item>Two</lr-carousel-item>
      </lr-carousel>
    `);
    const viewport = el.shadowRoot!.querySelector(
      '[part~="scroll-container"]'
    ) as HTMLElement;
    viewport.setPointerCapture = () => {
      throw new DOMException("no capture", "InvalidStateError");
    };
    viewport.releasePointerCapture = () => {};
    viewport.hasPointerCapture = () => false;

    expect(() =>
      viewport.dispatchEvent(
        new PointerEvent("pointerdown", {
          pointerId: 130,
          pointerType: "mouse",
          isPrimary: true,
          button: 0,
          clientX: 200,
          bubbles: true,
        })
      )
    ).to.not.throw();
    expect(viewport.hasAttribute("data-dragging")).to.be.true;
  });

  it("ends a drag even if releasing pointer capture throws", async () => {
    const el = await carousel(html`
      <lr-carousel mouse-dragging style="inline-size: 320px">
        <lr-carousel-item>One</lr-carousel-item>
        <lr-carousel-item>Two</lr-carousel-item>
      </lr-carousel>
    `);
    const viewport = el.shadowRoot!.querySelector(
      '[part~="scroll-container"]'
    ) as HTMLElement;
    viewport.setPointerCapture = () => {};
    viewport.hasPointerCapture = () => true;
    viewport.releasePointerCapture = () => {
      throw new DOMException("capture already lost", "InvalidStateError");
    };
    startDrag(viewport, 131);

    expect(() =>
      viewport.dispatchEvent(
        new PointerEvent("pointerup", { pointerId: 131, pointerType: "mouse", bubbles: true })
      )
    ).to.not.throw();
    expect(viewport.hasAttribute("data-dragging")).to.be.false;
  });

  it("cancels a still-pending click-suppression timer when another drag finishes right after", async () => {
    const el = await carousel(html`
      <lr-carousel mouse-dragging style="inline-size: 320px">
        <lr-carousel-item>One</lr-carousel-item>
        <lr-carousel-item>Two</lr-carousel-item>
      </lr-carousel>
    `);
    const viewport = dragViewport(el);
    const drag = (pointerId: number): void => {
      viewport.dispatchEvent(
        new PointerEvent("pointerdown", {
          pointerId,
          pointerType: "mouse",
          isPrimary: true,
          button: 0,
          clientX: 200,
          bubbles: true,
        })
      );
      viewport.dispatchEvent(
        new PointerEvent("pointermove", {
          pointerId,
          pointerType: "mouse",
          clientX: 120,
          bubbles: true,
        })
      );
      viewport.dispatchEvent(
        new PointerEvent("pointerup", { pointerId, pointerType: "mouse", bubbles: true })
      );
    };

    // The suppression window is 0ms, so back-to-back synchronous drags finish before the first
    // one's timer fires -- the second drag's cleanup must cancel it rather than leak it.
    drag(140);
    drag(141);
    // wait-reason: negative assertion, the 0ms suppression timer must be cancelled rather than leaked
    await new Promise<void>((resolve) => setTimeout(resolve, 20));
    expect(viewport.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }))).to.equal(true);
  });

  it("finishes an in-progress drag when the carousel disconnects mid-gesture", async () => {
    const el = await carousel(html`
      <lr-carousel mouse-dragging style="inline-size: 320px">
        <lr-carousel-item>One</lr-carousel-item>
        <lr-carousel-item>Two</lr-carousel-item>
      </lr-carousel>
    `);
    const viewport = dragViewport(el);
    viewport.dispatchEvent(
      new PointerEvent("pointerdown", {
        pointerId: 150,
        pointerType: "mouse",
        isPrimary: true,
        button: 0,
        clientX: 200,
        bubbles: true,
      })
    );
    viewport.dispatchEvent(
      new PointerEvent("pointermove", {
        pointerId: 150,
        pointerType: "mouse",
        clientX: 120,
        bubbles: true,
      })
    );
    expect(viewport.hasAttribute("data-dragging")).to.be.true;
    const parent = el.parentElement!;

    el.remove();
    expect((el as unknown as { dragPointerId?: number }).dragPointerId).to.be.undefined;
    parent.append(el);
  });

  it("ignores pointerleave while a drag is still in progress", async () => {
    const el = await carousel(html`
      <lr-carousel autoplay loop mouse-dragging autoplay-interval="1000" style="inline-size: 320px">
        <lr-carousel-item>One</lr-carousel-item>
        <lr-carousel-item>Two</lr-carousel-item>
        <lr-carousel-item>Three</lr-carousel-item>
      </lr-carousel>
    `);
    const viewport = dragViewport(el);
    viewport.dispatchEvent(new PointerEvent("pointerenter", { bubbles: true }));
    expect((el as unknown as { timer?: number }).timer, "hover pauses autoplay").to.be.undefined;

    viewport.dispatchEvent(
      new PointerEvent("pointerdown", {
        pointerId: 160,
        pointerType: "mouse",
        isPrimary: true,
        button: 0,
        clientX: 200,
        bubbles: true,
      })
    );
    viewport.dispatchEvent(
      new PointerEvent("pointermove", {
        pointerId: 160,
        pointerType: "mouse",
        clientX: 120,
        bubbles: true,
      })
    );
    viewport.dispatchEvent(new PointerEvent("pointerleave", { bubbles: true }));
    expect(
      (el as unknown as { pointerInteracting: boolean }).pointerInteracting,
      "a leave mid-drag is ignored"
    ).to.be.true;
    expect(
      (el as unknown as { timer?: number }).timer,
      "autoplay stays paused while the drag is still active"
    ).to.be.undefined;

    viewport.dispatchEvent(
      new PointerEvent("pointerup", { pointerId: 160, pointerType: "mouse", bubbles: true })
    );
  });
});

import { resolvedInShadow } from '../../../../test/shadow-style.js';
import { expectStaleAttribute } from '../../../../test/expected-stale-attributes.js';
import { aTimeout, expect, fixture, html, nextFrame, oneEvent, waitUntil } from '@open-wc/testing';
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

describe("Web Awesome carousel surface", () => {
  it("accepts the pinned currentSlide markup spelling and gives current-slide initial precedence", async () => {
    const upstream = await carousel(html`
      <lr-carousel currentSlide="2">
        <div>One</div>
        <div>Two</div>
        <div>Three</div>
      </lr-carousel>
    `);
    expect(upstream.getAttribute("currentslide")).to.equal("2");
    expect(upstream.currentSlide).to.equal(2);

    upstream.setAttribute("currentslide", "1");
    await upstream.updateComplete;
    expect(upstream.currentSlide).to.equal(1);
    expect(upstream.getAttribute("current-slide")).to.equal("1");

    upstream.removeAttribute("current-slide");
    await upstream.updateComplete;
    expect(upstream.currentSlide).to.equal(1);
    expect(upstream.getAttribute("current-slide")).to.equal("1");

    upstream.removeAttribute('currentslide');
    await upstream.updateComplete;
    expect(upstream.currentSlide).to.equal(0);
    expect(upstream.getAttribute('current-slide')).to.equal('0');

    const both = await carousel(html`
      <lr-carousel currentSlide="2" current-slide="1">
        <div>One</div>
        <div>Two</div>
        <div>Three</div>
      </lr-carousel>
    `);
    expect(both.currentSlide).to.equal(1);
  });

  it("uses the mapped defaults and omits the removed Lyra-only aliases", async () => {
    const el = await carousel(html`
      <lr-carousel>
        <div>One</div>
        <div>Two</div>
        <div>Three</div>
      </lr-carousel>
    `);

    expect(el.currentSlide).to.equal(0);
    expect(el.navigation).to.be.false;
    expect(el.pagination).to.be.false;
    expect(el.autoplayInterval).to.equal(3000);
    expect(el.slidesPerPage).to.equal(1);
    expect(el.slidesPerMove).to.equal(1);
    expect(el.orientation).to.equal("horizontal");
    expect(el.mouseDragging).to.be.false;
    expect(el.slides).to.equal(3);
    expect(el.getAttribute("current-slide")).to.equal("0");
    expect(el.hasAttribute("index")).to.equal(false);
    expect(el.hasAttribute("show-indicators")).to.equal(false);
    expect(el.hasAttribute("slides")).to.equal(false);
    expect('index' in el).to.equal(false);
    expect('showIndicators' in el).to.equal(false);
    expect('goTo' in el).to.equal(false);
    expect(el.shadowRoot!.querySelector('[part~="navigation"]') === null).to.be.true;
    expect(el.shadowRoot!.querySelector('[part~="pagination"]') === null).to.be.true;

    el.currentSlide = 2;
    await el.updateComplete;
    expect(el.currentSlide).to.equal(2);
    expect(el.getAttribute("current-slide")).to.equal("2");

    el.pagination = true;
    await el.updateComplete;
    expect(el.pagination).to.be.true;
    expect(el.shadowRoot!.querySelector('[part~="pagination"]')).to.exist;

    el.orientation = "vertical";
    await el.updateComplete;
    expect(el.getAttribute("orientation")).to.equal("vertical");
    expect(el.matches('[orientation="vertical"]')).to.equal(true);
    el.orientation = "diagonal" as LyraCarousel["orientation"];
    await el.updateComplete;
    expect(el.orientation).to.equal("horizontal");
    expect(el.getAttribute("orientation")).to.equal("horizontal");
    el.setAttribute("orientation", "bogus");
    await el.updateComplete;
    expect(el.orientation).to.equal("horizontal");
    expect(el.getAttribute("orientation")).to.equal("horizontal");
  });

  it("moves focus to the viewport before a method makes the focused slide inert", async () => {
    const el = await carousel(html`
      <lr-carousel>
        <div><button id="first-slide-action">First action</button></div>
        <div>Second</div>
      </lr-carousel>
    `);
    el.querySelector<HTMLElement>('#first-slide-action')!.focus();

    el.next('instant');
    await el.updateComplete;

    expect(el.shadowRoot!.activeElement?.getAttribute('part')?.includes('scroll-container')).to.equal(true);
  });

  it("repairs focused-slide exclusion from controlled page-size and current-slide writes", async () => {
    const el = await carousel(html`
      <lr-carousel slides-per-page="2">
        <div>First</div>
        <div><button id="second-slide-action">Second action</button></div>
        <div>Third</div>
      </lr-carousel>
    `);
    el.querySelector<HTMLElement>('#second-slide-action')!.focus();
    el.slidesPerPage = 1;
    await el.updateComplete;
    expect(el.shadowRoot!.activeElement?.getAttribute('part')?.includes('scroll-container')).to.equal(true);

    el.currentSlide = 1;
    await el.updateComplete;
    el.querySelector<HTMLElement>('#second-slide-action')!.focus();
    el.currentSlide = 2;
    await el.updateComplete;
    expect(el.shadowRoot!.activeElement?.getAttribute('part')?.includes('scroll-container')).to.equal(true);
  });

  it("repairs focus when the focused slide is removed without stealing foreign focus", async () => {
    const wrapper = await fixture<HTMLElement>(html`
      <div>
        <lr-carousel>
          <div id="focused-slide"><button id="removed-action">Remove me</button></div>
          <div>Second</div>
        </lr-carousel>
        <button id="outside">Outside</button>
      </div>
    `);
    const el = wrapper.querySelector('lr-carousel') as LyraCarousel;
    await el.updateComplete;
    wrapper.querySelector<HTMLElement>('#removed-action')!.focus();
    wrapper.querySelector<HTMLElement>('#focused-slide')!.remove();
    await waitUntil(() => el.shadowRoot!.activeElement?.getAttribute('part')?.includes('scroll-container') === true, 'focus never fell back to the scroll container');
    await el.updateComplete;
    expect(el.shadowRoot!.activeElement?.getAttribute('part')?.includes('scroll-container')).to.equal(true);

    wrapper.querySelector<HTMLElement>('#outside')!.focus();
    el.currentSlide = 0;
    await el.updateComplete;
    expect(el.ownerDocument.activeElement?.id).to.equal('outside');
  });

  it("exposes mapped navigation, pagination, slots, parts, and event detail", async () => {
    const el = await carousel(html`
      <lr-carousel navigation pagination>
        <span slot="previous-icon">Back</span>
        <span slot="next-icon">Forward</span>
        <lr-carousel-item>One</lr-carousel-item>
        <lr-carousel-item>Two</lr-carousel-item>
        <lr-carousel-item>Three</lr-carousel-item>
      </lr-carousel>
    `);
    const previous = el.shadowRoot!.querySelector(
      '[part~="navigation-button-previous"]'
    ) as HTMLButtonElement;
    const next = el.shadowRoot!.querySelector(
      '[part~="navigation-button-next"]'
    ) as HTMLButtonElement;
    const pagination = el.shadowRoot!.querySelector('[part~="pagination"]');
    const active = el.shadowRoot!.querySelector(
      '[part~="pagination-item-active"]'
    );

    expect(previous != null).to.equal(true);
    expect(previous.getAttribute("part")).to.include("navigation-button");
    expect(previous.getAttribute("part")).to.include(
      "navigation-button--previous"
    );
    expect(next != null).to.equal(true);
    expect(next.getAttribute("part")).to.include("navigation-button--next");
    expect(pagination != null).to.equal(true);
    expect(active != null).to.equal(true);
    expect(
      previous.querySelector('slot[name="previous-icon"]')
    ).to.exist;
    expect(next.querySelector('slot[name="next-icon"]')).to.exist;
    expect(
      el.shadowRoot!.querySelector('[part~="scroll-container"]')
    ).to.exist;

    const changed = oneEvent(el, "lr-slide-change");
    next.click();
    const event = await changed;
    expect(event.detail.index).to.equal(1);
    expect(event.detail.slide === el.children[3]).to.equal(true);
    expect(event.cancelable).to.be.false;
  });

  it("keeps custom navigation glyph controls visible but inert beneath the native actions", async () => {
    const wrapper = await fixture<HTMLElement>(html`<div>
      <button id="before-carousel-icons">Before</button>
      <lr-carousel navigation>
        <button id="nested-previous-icon" slot="previous-icon" type="button"><svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" aria-hidden="true"><path d="m10 3-5 5 5 5" /></svg></button>
        <a id="nested-next-icon" slot="next-icon" href="#nested-next"><svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" aria-hidden="true"><path d="m6 3 5 5-5 5" /></svg></a>
        <div>One</div>
        <div>Two</div>
      </lr-carousel>
    </div>`);
    const el = wrapper.querySelector('lr-carousel') as LyraCarousel;
    await el.updateComplete;
    const before = wrapper.querySelector<HTMLButtonElement>('#before-carousel-icons')!;
    const nestedPrevious = wrapper.querySelector<HTMLButtonElement>('#nested-previous-icon')!;
    const nestedNext = wrapper.querySelector<HTMLAnchorElement>('#nested-next-icon')!;
    const previousGlyph = el.shadowRoot!.querySelector<HTMLElement>('[part~="previous-glyph"]')!;
    const nextGlyph = el.shadowRoot!.querySelector<HTMLElement>('[part~="next-glyph"]')!;

    for (const glyph of [previousGlyph, nextGlyph]) {
      expect(glyph.getAttribute('aria-hidden')).to.equal('true');
      expect(glyph.hasAttribute('inert')).to.equal(true);
    }
    expect(nestedPrevious.getBoundingClientRect().width).to.be.greaterThan(0);
    expect(nestedNext.getBoundingClientRect().width).to.be.greaterThan(0);
    before.focus();
    nestedPrevious.focus();
    expect(el.ownerDocument.activeElement === before).to.equal(true);
    nestedNext.focus();
    expect(el.ownerDocument.activeElement === before).to.equal(true);
    await expect(el).to.be.accessible();
  });

  it("returns opt-in navigation and pagination to false when their attributes are removed", async () => {
    const el = await carousel(html`
      <lr-carousel navigation pagination>
        <lr-carousel-item>One</lr-carousel-item>
        <lr-carousel-item>Two</lr-carousel-item>
      </lr-carousel>
    `);
    expect(el.shadowRoot!.querySelector('[part~="navigation"]')).to.exist;
    expect(el.shadowRoot!.querySelector('[part~="pagination"]')).to.exist;

    el.removeAttribute("navigation");
    el.removeAttribute("pagination");
    await el.updateComplete;
    expect(el.navigation).to.be.false;
    expect(el.pagination).to.be.false;
    expect(el.shadowRoot!.querySelector('[part~="navigation"]') === null).to.be.true;
    expect(el.shadowRoot!.querySelector('[part~="pagination"]') === null).to.be.true;
  });

  it("moves by pages, exposes the correct final page, and keeps every visible slide operable", async () => {
    const el = await carousel(html`
      <lr-carousel
        navigation
        pagination
        slides-per-page="2"
        slides-per-move="2"
        style="inline-size: 320px"
      >
        <lr-carousel-item><button>One</button></lr-carousel-item>
        <lr-carousel-item><button>Two</button></lr-carousel-item>
        <lr-carousel-item><button>Three</button></lr-carousel-item>
        <lr-carousel-item><button>Four</button></lr-carousel-item>
        <lr-carousel-item><button>Five</button></lr-carousel-item>
      </lr-carousel>
    `);
    await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
    const slides = [...el.children] as [
      HTMLElement,
      HTMLElement,
      HTMLElement,
      HTMLElement,
      HTMLElement,
    ];
    const viewport = el.shadowRoot!.querySelector(
      '[part~="scroll-container"]'
    ) as HTMLElement;
    const track = el.shadowRoot!.querySelector('[part="track"]') as HTMLElement;

    expect(
      el.shadowRoot!.querySelectorAll('[part~="pagination-item"]').length
    ).to.equal(3);
    expect(slides[0].inert).to.be.false;
    expect(slides[1].inert).to.be.false;
    expect(slides[2].inert).to.be.true;
    expect(Math.round(slides[0].getBoundingClientRect().width)).to.be.lessThan(
      Math.round(viewport.clientWidth)
    );
    const gap = Number.parseFloat(getComputedStyle(track).columnGap);
    expect(slides[0].getBoundingClientRect().width * 2 + gap).to.be.at.most(
      viewport.clientWidth + 1
    );

    el.next("instant");
    await el.updateComplete;
    expect(el.currentSlide).to.equal(2);
    expect(slides[2].inert).to.be.false;
    expect(slides[3].inert).to.be.false;

    el.next("instant");
    await el.updateComplete;
    expect(el.currentSlide).to.equal(3);
    expect(slides[3].inert).to.be.false;
    expect(slides[4].inert).to.be.false;
    await expect(el).to.be.accessible();
  });

  it("supports vertical layout and vertical keyboard navigation", async () => {
    const el = await carousel(html`
      <lr-carousel
        orientation="vertical"
        navigation
        pagination
        style="block-size: 320px"
      >
        <lr-carousel-item>One</lr-carousel-item>
        <lr-carousel-item>Two</lr-carousel-item>
        <lr-carousel-item>Three</lr-carousel-item>
      </lr-carousel>
    `);
    await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
    const viewport = el.shadowRoot!.querySelector(
      '[part~="scroll-container"]'
    ) as HTMLElement;
    const track = el.shadowRoot!.querySelector('[part="track"]') as HTMLElement;
    expect(getComputedStyle(viewport).overflowY).to.equal("auto");
    expect(getComputedStyle(viewport).overflowX).to.equal("hidden");
    expect(getComputedStyle(track).flexDirection).to.equal("column");

    viewport.dispatchEvent(
      new KeyboardEvent("keydown", { key: "ArrowDown", bubbles: true })
    );
    await el.updateComplete;
    expect(el.currentSlide).to.equal(1);
    viewport.dispatchEvent(
      new KeyboardEvent("keydown", { key: "ArrowUp", bubbles: true })
    );
    await el.updateComplete;
    expect(el.currentSlide).to.equal(0);
  });

  it("contains navigation, pagination, and long localized slides at an exact 320px RTL allocation", async () => {
    const wrapper = await fixture<HTMLElement>(html`
      <div dir="rtl" style="inline-size: 320px; max-inline-size: 100%;">
        <lr-carousel navigation pagination aria-label="أبرز المنتجات" style="inline-size: 320px; max-inline-size: 100%;">
          <lr-carousel-item>لوحة-منتج-أولى-ذات-عنوان-طويل-جداً-غير-قابل-للفصل</lr-carousel-item>
          <lr-carousel-item>لوحة-منتج-ثانية-ذات-عنوان-طويل-جداً-غير-قابل-للفصل</lr-carousel-item>
          <lr-carousel-item>لوحة-منتج-ثالثة-ذات-عنوان-طويل-جداً-غير-قابل-للفصل</lr-carousel-item>
        </lr-carousel>
      </div>
    `);
    const el = wrapper.querySelector('lr-carousel') as LyraCarousel;
    await el.updateComplete;
    const base = el.shadowRoot!.querySelector<HTMLElement>('[part~="base"]')!;
    const controls = el.shadowRoot!.querySelector<HTMLElement>('[part="controls"]')!;
    const pagination = el.shadowRoot!.querySelector<HTMLElement>('[part~="pagination"]')!;

    expect(el.scrollWidth).to.be.at.most(el.clientWidth);
    expect(base.scrollWidth).to.be.at.most(base.clientWidth);
    expect(controls.scrollWidth).to.be.at.most(controls.clientWidth);
    expect(pagination.scrollWidth).to.be.at.most(pagination.clientWidth);
    expect(getComputedStyle(base).direction).to.equal('rtl');
  });

  it("adds and removes carousel items through the mapped methods and repairs shrinkage", async () => {
    const el = await carousel(html`
      <lr-carousel navigation pagination current-slide="2">
        <lr-carousel-item>One</lr-carousel-item>
        <lr-carousel-item>Two</lr-carousel-item>
        <lr-carousel-item>Three</lr-carousel-item>
      </lr-carousel>
    `);
    const added = document.createElement("lr-carousel-item");
    added.textContent = "Four";
    el.addSlide(added);
    await waitUntil(() => el.slides === 4, 'the added slide was never counted');
    await el.updateComplete;
    expect(el.lastElementChild === added).to.equal(true);
    expect(el.slides).to.equal(4);

    el.goToSlide(3, "instant");
    await el.updateComplete;
    expect(el.currentSlide).to.equal(3);
    el.removeSlide(3);
    await waitUntil(() => el.slides === 3, 'the removed slide was never dropped');
    await el.updateComplete;
    expect(added.isConnected).to.be.false;
    expect(el.slides).to.equal(3);
    expect(el.currentSlide).to.equal(2);
  });

  it("moves focused removed pagination to the nearest surviving page indicator", async () => {
    const el = await carousel(html`
      <lr-carousel navigation pagination>
        <lr-carousel-item>One</lr-carousel-item>
        <lr-carousel-item>Two</lr-carousel-item>
        <lr-carousel-item>Three</lr-carousel-item>
        <lr-carousel-item>Four</lr-carousel-item>
      </lr-carousel>
    `);
    el.goToSlide(3, "instant");
    await el.updateComplete;
    const indicators = [
      ...el.shadowRoot!.querySelectorAll<HTMLButtonElement>(
        '[part~="pagination-item"]'
      ),
    ];
    indicators[3]!.focus();
    expect(
      el.shadowRoot!.activeElement?.getAttribute("aria-label")
    ).to.equal("Go to slide 4");

    el.lastElementChild?.remove();
    await nextFrame();
    await el.updateComplete;
    await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));

    const active = el.shadowRoot!.activeElement as HTMLElement | null;
    expect(el.currentSlide).to.equal(2);
    expect(
      el.shadowRoot!.querySelectorAll('[part~="pagination-item"]').length
    ).to.equal(3);
    expect(active?.getAttribute("part")?.includes("pagination-item")).to.equal(
      true
    );
    expect(active?.getAttribute("aria-label")).to.equal("Go to slide 3");
    expect(active?.getAttribute("aria-current")).to.equal("true");
  });

  it("emits lr-slide-change when a slidesPerPage change forces the active slide to clamp", async () => {
    const el = await carousel(html`
      <lr-carousel slides-per-page="1">
        <lr-carousel-item>One</lr-carousel-item>
        <lr-carousel-item>Two</lr-carousel-item>
        <lr-carousel-item>Three</lr-carousel-item>
        <lr-carousel-item>Four</lr-carousel-item>
      </lr-carousel>
    `);
    el.currentSlide = 3;
    await el.updateComplete;
    expect(el.currentSlide).to.equal(3);

    let updatePendingAtEvent: boolean | undefined;
    el.addEventListener("lr-slide-change", () => (updatePendingAtEvent = el.isUpdatePending), { once: true });
    const changed = oneEvent(el, "lr-slide-change");
    el.slidesPerPage = 2;
    const event = await changed;
    expect(el.currentSlide).to.equal(2);
    expect(event.detail.index).to.equal(2);
    // Emitted after the render, never from inside the in-flight update.
    expect(updatePendingAtEvent).to.equal(false);
  });

  it("emits lr-slide-change when removing the active slide forces a clamp", async () => {
    const el = await carousel(html`
      <lr-carousel>
        <lr-carousel-item>One</lr-carousel-item>
        <lr-carousel-item>Two</lr-carousel-item>
        <lr-carousel-item>Three</lr-carousel-item>
      </lr-carousel>
    `);
    el.currentSlide = 2;
    await el.updateComplete;
    expect(el.currentSlide).to.equal(2);

    const changed = oneEvent(el, "lr-slide-change");
    el.lastElementChild?.remove();
    const event = await changed;
    expect(el.currentSlide).to.equal(1);
    expect(event.detail.index).to.equal(1);
  });

  it("does not emit lr-slide-change from a direct out-of-range currentSlide assignment", async () => {
    const el = await carousel(html`
      <lr-carousel>
        <lr-carousel-item>One</lr-carousel-item>
        <lr-carousel-item>Two</lr-carousel-item>
      </lr-carousel>
    `);
    let emitted = false;
    el.addEventListener("lr-slide-change", () => {
      emitted = true;
    });
    el.currentSlide = 99;
    await el.updateComplete;
    expect(el.currentSlide).to.equal(1);
    expect(emitted).to.equal(false);
  });

  it("parks focused navigation on the viewport when the final control set disappears", async () => {
    const el = await carousel(html`
      <lr-carousel navigation pagination>
        <lr-carousel-item>One</lr-carousel-item>
        <lr-carousel-item>Two</lr-carousel-item>
      </lr-carousel>
    `);
    const next = el.shadowRoot!.querySelector<HTMLButtonElement>(
      '[part~="navigation-button-next"]'
    )!;
    next.focus();
    expect(el.shadowRoot!.activeElement?.getAttribute("part")?.includes("navigation-button-next")).to.equal(
      true
    );

    el.lastElementChild?.remove();
    await nextFrame();
    await el.updateComplete;
    await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));

    expect(Boolean(el.shadowRoot!.querySelector('[part="controls"]'))).to.equal(
      false
    );
    expect(
      el.shadowRoot!.activeElement
        ?.getAttribute("part")
        ?.includes("scroll-container")
    ).to.equal(true);
  });

  it("parks focused pagination on the viewport when shrinking to one slide", async () => {
    const el = await carousel(html`
      <lr-carousel navigation pagination>
        <lr-carousel-item>One</lr-carousel-item>
        <lr-carousel-item>Two</lr-carousel-item>
      </lr-carousel>
    `);
    el.shadowRoot!
      .querySelector<HTMLButtonElement>('[part~="pagination-item"]')!
      .focus();

    el.lastElementChild?.remove();
    await nextFrame();
    await el.updateComplete;
    await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));

    expect(Boolean(el.shadowRoot!.querySelector('[part="controls"]'))).to.equal(
      false
    );
    expect(
      el.shadowRoot!.activeElement
        ?.getAttribute("part")
        ?.includes("scroll-container")
    ).to.equal(true);
  });

  it("does not reclaim foreign focus while slides shrink", async () => {
    const wrapper = await fixture<HTMLElement>(html`
      <div>
        <lr-carousel navigation pagination>
          <lr-carousel-item>One</lr-carousel-item>
          <lr-carousel-item>Two</lr-carousel-item>
          <lr-carousel-item>Three</lr-carousel-item>
          <lr-carousel-item>Four</lr-carousel-item>
        </lr-carousel>
        <button id="carousel-foreign-focus" type="button">Outside</button>
      </div>
    `);
    const el = wrapper.querySelector("lr-carousel") as LyraCarousel;
    const outside = wrapper.querySelector<HTMLButtonElement>(
      "#carousel-foreign-focus"
    )!;
    await el.updateComplete;
    const indicator = el.shadowRoot!.querySelectorAll<HTMLButtonElement>(
      '[part~="pagination-item"]'
    )[3]!;
    indicator.focus();
    el.lastElementChild?.remove();
    outside.focus();
    await nextFrame();
    await el.updateComplete;
    await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));

    expect(document.activeElement?.id).to.equal("carousel-foreign-focus");
  });

  it("renders inert loop endcaps and wraps by slidesPerMove", async () => {
    const el = await carousel(html`
      <lr-carousel loop navigation slides-per-page="2" slides-per-move="2">
        <div>One</div>
        <div>Two</div>
        <div>Three</div>
        <div>Four</div>
      </lr-carousel>
    `);
    const clones = el.shadowRoot!.querySelectorAll("[data-carousel-clone]");
    expect(clones.length).to.be.at.least(4);
    for (const clone of clones) {
      expect((clone as HTMLElement).inert).to.be.true;
      expect(clone.getAttribute("aria-hidden")).to.equal("true");
    }

    el.goToSlide(2, "instant");
    await el.updateComplete;
    el.next("instant");
    await el.updateComplete;
    expect(el.currentSlide).to.equal(0);
    el.previous("instant");
    await el.updateComplete;
    expect(el.currentSlide).to.equal(2);
  });

  it("cancels mouse dragging without leaving transient drag state behind", async () => {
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
    viewport.releasePointerCapture = () => {};
    viewport.hasPointerCapture = () => true;
    viewport.dispatchEvent(
      new PointerEvent("pointerdown", {
        pointerId: 4,
        pointerType: "mouse",
        isPrimary: true,
        button: 0,
        clientX: 200,
        bubbles: true,
      })
    );
    viewport.dispatchEvent(
      new PointerEvent("pointermove", {
        pointerId: 4,
        pointerType: "mouse",
        clientX: 100,
        bubbles: true,
      })
    );
    expect(viewport.hasAttribute("data-dragging")).to.be.true;
    viewport.dispatchEvent(
      new PointerEvent("pointercancel", {
        pointerId: 4,
        pointerType: "mouse",
        bubbles: true,
      })
    );
    expect(viewport.hasAttribute("data-dragging")).to.be.false;
    expect(el.currentSlide).to.equal(0);
  });

  it("pauses autoplay while the user interacts and while the document is hidden", async () => {
    const el = await carousel(html`
      <lr-carousel autoplay loop>
        <lr-carousel-item>One</lr-carousel-item>
        <lr-carousel-item>Two</lr-carousel-item>
      </lr-carousel>
    `);
    const viewport = el.shadowRoot!.querySelector(
      '[part~="scroll-container"]'
    ) as HTMLElement;
    expect((el as unknown as { timer?: number }).timer).to.not.be.undefined;

    viewport.dispatchEvent(new PointerEvent("pointerenter", { bubbles: true }));
    expect((el as unknown as { timer?: number }).timer).to.be.undefined;
    viewport.dispatchEvent(new PointerEvent("pointerleave", { bubbles: true }));
    expect((el as unknown as { timer?: number }).timer).to.not.be.undefined;

    const descriptor = Object.getOwnPropertyDescriptor(
      Document.prototype,
      "visibilityState"
    );
    try {
      Object.defineProperty(document, "visibilityState", {
        configurable: true,
        value: "hidden",
      });
      document.dispatchEvent(new Event("visibilitychange"));
      expect((el as unknown as { timer?: number }).timer).to.be.undefined;
    } finally {
      delete (document as unknown as { visibilityState?: string })
        .visibilityState;
      if (descriptor) {
        Object.defineProperty(Document.prototype, "visibilityState", descriptor);
      }
    }
  });

  it("keeps autoplay paused while a slotted dropdown menu is open, even after :focus-within is lost", async () => {
    await import("../../lr-dropdown.js");
    await import("../../lr-menu.js");
    await import("../../lr-menu-item.js");
    const el = await carousel(html`
      <lr-carousel autoplay loop>
        <lr-carousel-item>
          <lr-dropdown data-lr-theme-scope style="--lr-transition-fast:0ms">
            <button slot="trigger" type="button">Actions</button>
            <lr-menu label="Actions"><lr-menu-item value="a">A</lr-menu-item></lr-menu>
          </lr-dropdown>
        </lr-carousel-item>
        <lr-carousel-item>Two</lr-carousel-item>
      </lr-carousel>
    `);
    const timer = () => (el as unknown as { timer?: number }).timer;
    const dropdown = el.querySelector("lr-dropdown") as HTMLElement & {
      show(): Promise<void>;
      hide(options?: { focusTrigger?: boolean }): Promise<void>;
    };
    expect(timer()).to.not.be.undefined;
    await dropdown.show();
    await el.updateComplete;
    // A top-layer popup makes some engines drop :focus-within on ancestors; the focusout
    // reconciliation must not resume autoplay while the menu is open.
    const nativeMatches = el.matches;
    const ownMatches = Object.getOwnPropertyDescriptor(el, 'matches');
    Object.defineProperty(el, 'matches', {
      configurable: true,
      value(this: Element, selector: string) {
        return selector === ':focus-within' ? false : nativeMatches.call(this, selector);
      },
    });
    try {
      const viewport = el.shadowRoot!.querySelector('[part~="scroll-container"]') as HTMLElement;
      viewport.dispatchEvent(new FocusEvent("focusout", { bubbles: true, composed: true }));
      // wait-reason: negative assertion, focusout without focus-within must not leave a timer armed
      await aTimeout(20);
      expect(timer()).to.be.undefined;
    } finally {
      if (ownMatches) Object.defineProperty(el, 'matches', ownMatches);
      else Reflect.deleteProperty(el, 'matches');
    }
    await dropdown.hide({ focusTrigger: false });
    await waitUntil(() => timer() !== undefined, "autoplay resumes after the menu closes");
  });
});

describe('lr-carousel: host aria-label and the retired accessible-label attribute', () => {
  const regionName = (el: LyraCarousel): string | null =>
    el.shadowRoot!.querySelector('[part~="base"]')!.getAttribute('aria-label');

  it('names the carousel from the host aria-label', async () => {
    let el!: LyraCarousel;
    el = await carousel(html`
      <lr-carousel aria-label="Product screenshots"><div>One</div><div>Two</div></lr-carousel>
    `);
    expect(regionName(el)).to.equal('Product screenshots');
  });

  it('ignores accessible-label and keeps the localized carousel name', async () => {
    const names: (string | null)[] = [];
    for (let index = 0; index < 2; index += 1) {
      const el = await carousel(html`
        <lr-carousel accessible-label="Product screenshots"><div>One</div><div>Two</div></lr-carousel>
      `);
      names.push(regionName(el));
    }
    expect(names).to.deep.equal(['Carousel', 'Carousel']);
  });

  it('ignores accessible-label next to the host aria-label', async () => {
    let el!: LyraCarousel;
    el = await carousel(html`
      <lr-carousel accessible-label="Old" aria-label="New"><div>One</div><div>Two</div></lr-carousel>
    `);
    expect(regionName(el)).to.equal('New');
    el.removeAttribute('aria-label');
    await el.updateComplete;
    expect(regionName(el)).to.equal('Carousel');
  });

});

describe("indicator current-state cssprops", () => {
  const overrides =
    "--lr-carousel-indicator-current-bg: rgb(0, 51, 102); --lr-carousel-indicator-current-border-color: rgb(0, 102, 51);";

  async function themed(style: string): Promise<LyraCarousel> {
    const wrapper = (await fixture(html`
      <div style=${style}>
        <lr-carousel pagination>
          <div>One</div>
          <div>Two</div>
          <div>Three</div>
        </lr-carousel>
      </div>
    `)) as HTMLElement;
    const el = wrapper.querySelector("lr-carousel") as LyraCarousel;
    await el.updateComplete;
    return el;
  }

  function currentDot(el: LyraCarousel): HTMLElement {
    return el.shadowRoot!.querySelector(
      '[part~="pagination-item"][aria-current="true"] [part="indicator-dot"]'
    ) as HTMLElement;
  }

  it("recolors the current indicator dot from an ancestor, not a :host-declared prop", async () => {
    const el = await themed(overrides);
    const dot = currentDot(el);
    expect(dot != null).to.equal(true);
    expect(getComputedStyle(dot).backgroundColor).to.equal("rgb(0, 51, 102)");
    expect(getComputedStyle(dot).borderTopColor).to.equal("rgb(0, 102, 51)");
    // A non-current dot keeps its resting surface/border tokens -- the props are scoped to
    // [aria-current='true'] only.
    const other = el.shadowRoot!.querySelector(
      '[part~="pagination-item"][aria-current="false"] [part="indicator-dot"]'
    ) as HTMLElement;
    expect(getComputedStyle(other).backgroundColor).to.equal(
      resolvedInShadow(
        el,
        "background: var(--lr-color-surface)",
        "background-color"
      )
    );
  });

  it("renders byte-identically to the pre-cssprop output when the props are unset", async () => {
    const el = await themed("");
    const dot = currentDot(el);
    expect(getComputedStyle(dot).backgroundColor).to.equal(
      resolvedInShadow(
        el,
        "background: var(--lr-color-brand-quiet)",
        "background-color"
      )
    );
    expect(getComputedStyle(dot).borderTopColor).to.equal(
      resolvedInShadow(
        el,
        "border-color: var(--lr-color-brand)",
        "border-top-color"
      )
    );
  });

  it("is accessible with the current-state props themed", async () => {
    const el = await themed(overrides);
    await expect(el).to.be.accessible();
  });
});

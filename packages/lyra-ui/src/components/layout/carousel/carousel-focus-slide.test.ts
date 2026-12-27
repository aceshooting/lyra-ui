import { recordInlineStyleWrites } from '../../../../test/inline-style-writes.js';
import { expectStaleAttribute } from '../../../../test/expected-stale-attributes.js';
import { aTimeout, expect, fixture, html, nextFrame, oneEvent, waitUntil } from '@open-wc/testing';
import { sendKeys } from '@web/test-runner-commands';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import '../../lr-carousel.js';
import '../../lr-carousel-item.js';
import type { LyraCarousel } from '../../lr-carousel.js';
import type { LyraCarouselItem } from '../../lr-carousel-item.js';
import { ANNOUNCEMENT_SINK_ATTRIBUTE } from '../../../internal/announcer.js';
import { hoverUntilMatched, resetMouse, sendMouse, settlePointer } from '../../../../test/wtr-mouse.js';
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

it("drops a reconnect's pending slide refresh if the carousel disconnects again first", async () => {
  const el = await carousel();
  const parent = el.parentElement!;
  const before = el.slides;

  el.remove();
  parent.append(el); // schedules a queued microtask to refresh slides on reconnect
  el.remove(); // disconnects again before that microtask runs
  await new Promise<void>((resolve) => queueMicrotask(resolve));

  expect(el.slides, "the stale reconnect refresh must not run once disconnected again").to.equal(
    before
  );
  parent.append(el);
});

it("ignores addSlide/removeSlide calls with invalid slide references or out-of-range indices", async () => {
  const el = await carousel();
  const before = el.slides;

  el.addSlide(null as unknown as LyraCarouselItem);
  el.addSlide(document.createTextNode("not an element") as unknown as LyraCarouselItem);
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "rect");
  el.addSlide(svg as unknown as LyraCarouselItem);
  await nextFrame();
  await el.updateComplete;
  expect(el.slides, "invalid slide references are never appended").to.equal(before);

  el.removeSlide(Number.NaN);
  el.removeSlide(Number.POSITIVE_INFINITY);
  el.removeSlide(999);
  await nextFrame();
  await el.updateComplete;
  expect(el.slides, "non-finite or out-of-range indices remove nothing").to.equal(before);
});

it("stops autoplay instead of continuing past the last page when looping is off", async () => {
  const originalSetInterval = window.setInterval;
  const originalClearInterval = window.clearInterval;
  let tick: (() => void) | undefined;
  window.setInterval = ((handler: TimerHandler) => {
    if (typeof handler === "function") tick = () => handler();
    return 71;
  }) as typeof window.setInterval;
  window.clearInterval = (() => {}) as typeof window.clearInterval;

  try {
    const el = await carousel(html`
      <lr-carousel autoplay autoplay-interval="1000">
        <div>One</div>
        <div>Two</div>
      </lr-carousel>
    `);
    expect(typeof tick).to.equal("function");
    const staleTick = tick!;
    staleTick();
    await el.updateComplete;
    expect(el.currentSlide, "autoplay reaches the last page").to.equal(1);
    expect((el as unknown as { timer?: number }).timer, "arrival stops the timer").to.be.undefined;
    staleTick();
    await el.updateComplete;
    expect(el.currentSlide, "already at the last page -- autoplay must not advance").to.equal(1);
    expect((el as unknown as { timer?: number }).timer, "the timer stops instead of looping").to.be
      .undefined;
  } finally {
    window.setInterval = originalSetInterval;
    window.clearInterval = originalClearInterval;
  }
});

it("pauses autoplay while the viewport holds focus and resumes once it blurs", async () => {
  const el = await carousel(html`
    <lr-carousel autoplay loop autoplay-interval="1000">
      <lr-carousel-item><button>One</button></lr-carousel-item>
      <lr-carousel-item><button>Two</button></lr-carousel-item>
    </lr-carousel>
  `);
  const viewport = el.shadowRoot!.querySelector(
    '[part~="scroll-container"]'
  ) as HTMLElement;
  expect((el as unknown as { timer?: number }).timer).to.not.be.undefined;

  viewport.focus();
  expect(
    (el as unknown as { focusInteracting: boolean }).focusInteracting,
    "focusin pauses immediately"
  ).to.be.true;
  expect((el as unknown as { timer?: number }).timer, "focus pauses autoplay").to.be.undefined;

  viewport.blur();
  // Autoplay restarts in the microtask after the blur. Looking later would also see a pause from a
  // pointer that rests over the page or from another page that comes to the front.
  await new Promise<void>((resolve) => queueMicrotask(resolve));
  expect((el as unknown as { timer?: number }).timer, "blurring resumes autoplay").to.not.be
    .undefined;
});

it("drops a stale focusout resync if the carousel disconnects before its microtask runs", async () => {
  const el = await carousel(html`
    <lr-carousel autoplay loop autoplay-interval="1000">
      <lr-carousel-item><button>One</button></lr-carousel-item>
      <lr-carousel-item><button>Two</button></lr-carousel-item>
    </lr-carousel>
  `);
  const parent = el.parentElement!;
  const viewport = el.shadowRoot!.querySelector(
    '[part~="scroll-container"]'
  ) as HTMLElement;
  viewport.focus();
  viewport.blur();
  el.remove();
  await new Promise<void>((resolve) => queueMicrotask(resolve));
  parent.append(el);
});

it("no-ops the announcement and scroll-settle paths when the carousel has no slides", async () => {
  const el = await carousel(html`<lr-carousel></lr-carousel>`);
  const sink = document.querySelector<HTMLElement>(
    `[${ANNOUNCEMENT_SINK_ATTRIBUTE}="polite"]`
  )!;

  el.currentSlide = 1;
  await el.updateComplete;
  expect(sink.childElementCount, "no slides means nothing to announce").to.equal(0);
  expect(el.currentSlide).to.equal(0);

  const viewport = el.shadowRoot!.querySelector(
    '[part~="scroll-container"]'
  ) as HTMLElement;
  viewport.dispatchEvent(new Event("scroll"));
  // wait-reason: negative assertion, an empty carousel must tolerate a scroll settle
  await new Promise<void>((resolve) => setTimeout(resolve, 200));
  expect(el.currentSlide, "an empty carousel tolerates a scroll settle without crashing").to.equal(
    0
  );
});

it("announces an authored aria-label verbatim instead of the generated position/content text", async () => {
  const el = await carousel(html`
    <lr-carousel>
      <div>One</div>
      <div aria-label="Custom Label">Two content</div>
    </lr-carousel>
  `);
  el.strings = { carouselSlidePosition: "Slide {index} of {total}" };
  await el.updateComplete;
  const sink = document.querySelector<HTMLElement>(
    `[${ANNOUNCEMENT_SINK_ATTRIBUTE}="polite"]`
  )!;

  el.next("instant");
  await el.updateComplete;
  expect(sink.lastElementChild?.textContent).to.equal("Custom Label");
});

it("falls back to no reduced-motion query and an inline timer-less scheduler in a windowless document", async () => {
  const el = await carousel(html`
    <lr-carousel mouse-dragging>
      <div>One</div>
      <div>Two</div>
    </lr-carousel>
  `);
  const parent = el.parentElement!;
  el.remove();
  const inertDocument = document.implementation.createHTMLDocument("inert carousel realm");
  expect(inertDocument.defaultView === null, "precondition: no browsing context").to.be.true;

  try {
    inertDocument.adoptNode(el);
    inertDocument.body.append(el);
    await new Promise<void>((resolve) => queueMicrotask(resolve));

    expect(
      (el as unknown as { reduceMotion: boolean }).reduceMotion,
      "falls back to false"
    ).to.be.false;

    const viewport = el.shadowRoot!.querySelector(
      '[part~="scroll-container"]'
    ) as HTMLElement;
    viewport.dispatchEvent(new Event("scroll"));
    expect(
      (el as unknown as { scrollSettle: { pending: boolean } }).scrollSettle
        .pending,
      "no window means no timer host to schedule a settle on"
    ).to.be.false;

    // A completed drag also has no window to schedule the click-suppression timeout on, so the
    // suppression must clear synchronously instead of leaking.
    viewport.setPointerCapture = () => {};
    viewport.releasePointerCapture = () => {};
    viewport.hasPointerCapture = () => true;
    viewport.dispatchEvent(
      new PointerEvent("pointerdown", {
        pointerId: 170,
        pointerType: "mouse",
        isPrimary: true,
        button: 0,
        clientX: 200,
        bubbles: true,
      })
    );
    viewport.dispatchEvent(
      new PointerEvent("pointermove", {
        pointerId: 170,
        pointerType: "mouse",
        clientX: 120,
        bubbles: true,
      })
    );
    viewport.dispatchEvent(
      new PointerEvent("pointerup", { pointerId: 170, pointerType: "mouse", bubbles: true })
    );
    expect(
      viewport.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true })),
      "without a window a new click is accepted immediately"
    ).to.equal(true);
  } finally {
    el.remove();
    parent.append(el);
  }
});

it('renders one exact pagination target for every valid loop start', async () => {
  const el = await carousel(html`
    <lr-carousel loop pagination slides-per-page="2" slides-per-move="2">
      <div>One</div><div>Two</div><div>Three</div><div>Four</div><div>Five</div>
    </lr-carousel>
  `);
  el.currentSlide = 4;
  await el.updateComplete;
  const targets = [
    ...el.shadowRoot!.querySelectorAll<HTMLButtonElement>('[part~="pagination-item"]'),
  ];
  expect(targets.length).to.equal(5);
  expect(targets.map((target) => target.getAttribute('aria-label'))).to.deep.equal([
    'Go to slide 1',
    'Go to slide 2',
    'Go to slide 3',
    'Go to slide 4',
    'Go to slide 5',
  ]);
  expect(targets.map((target) => target.getAttribute('aria-current'))).to.deep.equal([
    'false', 'false', 'false', 'false', 'true',
  ]);
});

it('conserves the allocated page basis across every multi-slide gap in LTR and RTL', async () => {
  for (const direction of ['ltr', 'rtl'] as const) {
    for (const perPage of [2, 3, 4]) {
      const el = await carousel(html`
        <lr-carousel
          dir=${direction}
          slides-per-page=${perPage}
          style="inline-size: 320px; --slide-gap: 12px;"
        >
          ${Array.from({ length: perPage }, (_unused, index) => html`<div>${index}</div>`)}
        </lr-carousel>
      `);
      await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
      const viewport = el.shadowRoot!.querySelector<HTMLElement>('[part~="scroll-container"]')!;
      const slides = [...el.children] as HTMLElement[];
      const total = slides.reduce((sum, slide) => sum + slide.getBoundingClientRect().width, 0) +
        (perPage - 1) * 12;
      expect(Math.abs(total - viewport.clientWidth), `${direction}, ${perPage} slides`).to.be.at.most(1);
      expect(el.scrollWidth).to.be.at.most(el.clientWidth + 1);
    }
  }
});

it('reasserts non-loop off-page exclusion after live author removal and restores the baseline', async () => {
  const el = await carousel(html`
    <lr-carousel>
      <div>One</div><div>Two</div><div id="managed-offpage">Three</div>
    </lr-carousel>
  `);
  const offpage = el.querySelector<HTMLElement>('#managed-offpage')!;
  expect(offpage.inert).to.equal(true);
  expect(offpage.getAttribute('aria-hidden')).to.equal('true');

  offpage.inert = false;
  offpage.removeAttribute('aria-hidden');
  await waitUntil(
    () => offpage.inert && offpage.getAttribute('aria-hidden') === 'true',
    'managed exclusion was not reasserted',
  );

  el.goToSlide(2, 'instant');
  await el.updateComplete;
  expect(offpage.inert).to.equal(false);
  expect(offpage.hasAttribute('aria-hidden')).to.equal(false);
});

it('keeps opt-in mouse dragging away from nested controls and non-primary pointers', async () => {
  const el = await carousel(html`
    <lr-carousel mouse-dragging style="inline-size: 320px;">
      <div>
        <input aria-label="Range" />
        <button type="button">Action</button>
        <label>Label <span>text</span></label>
        <span contenteditable="true">Editable</span>
        <span role="button" id="role-button" tabindex="0">Role button</span>
        <x-carousel-control></x-carousel-control>
        <span id="drag-background">Background</span>
      </div>
      <div>Two</div>
    </lr-carousel>
  `);
  const viewport = el.shadowRoot!.querySelector<HTMLElement>('[part~="scroll-container"]')!;
  viewport.setPointerCapture = () => {};
  viewport.releasePointerCapture = () => {};
  viewport.hasPointerCapture = () => true;
  const targets = [
    el.querySelector('input')!,
    el.querySelector('button')!,
    el.querySelector('label span')!,
    el.querySelector('[contenteditable]')!,
    el.querySelector('#role-button')!,
    el.querySelector('x-carousel-control')!,
  ];
  let pointerId = 300;
  for (const target of targets) {
    target.dispatchEvent(new PointerEvent('pointerdown', {
      pointerId: pointerId++,
      pointerType: 'mouse',
      isPrimary: true,
      button: 0,
      bubbles: true,
      composed: true,
    }));
    expect(viewport.hasAttribute('data-dragging')).to.equal(false);
  }
  el.querySelector('#drag-background')!.dispatchEvent(new PointerEvent('pointerdown', {
    pointerId: pointerId++,
    pointerType: 'mouse',
    isPrimary: false,
    button: 0,
    bubbles: true,
    composed: true,
  }));
  expect(viewport.hasAttribute('data-dragging')).to.equal(false);

  el.querySelector('#drag-background')!.dispatchEvent(new PointerEvent('pointerdown', {
    pointerId,
    pointerType: 'mouse',
    isPrimary: true,
    button: 0,
    bubbles: true,
    composed: true,
  }));
  expect(viewport.hasAttribute('data-dragging')).to.equal(true);
  viewport.dispatchEvent(new PointerEvent('pointercancel', {
    pointerId,
    pointerType: 'mouse',
    bubbles: true,
  }));
});

it('keeps a disabled navigation action visually flat on hover and press', async () => {
  const el = await carousel(html`
    <lr-carousel navigation>
      <div>One</div><div>Two</div>
    </lr-carousel>
  `);
  const previous = el.shadowRoot!.querySelector<HTMLButtonElement>(
    '[part~="navigation-button-previous"]',
  )!;
  const restBackground = getComputedStyle(previous).backgroundColor;
  const restBorder = getComputedStyle(previous).borderColor;
  try {
    // The whole assertion is that nothing changed, so a pointer that never arrived would pass it
    // vacuously. `:disabled` only drops opacity here (no `pointer-events: none`), so the button
    // still takes `:hover` -- wait for that before pressing, so the press lands on the target.
    await hoverUntilMatched(previous, 'the disabled previous button never registered :hover');
    await sendMouse({ type: 'down' });
    expect(previous.disabled).to.equal(true);
    // A press that must change nothing cannot be polled for; settle first so the read is real.
    await settlePointer();
    expect(getComputedStyle(previous).backgroundColor).to.equal(restBackground);
    expect(getComputedStyle(previous).borderColor).to.equal(restBorder);
  } finally {
    await resetMouse();
  }
});

it("silently skips a visibility-hidden slide with no visible override and no authored label", async () => {
  const el = await carousel(html`
    <lr-carousel>
      <div>One</div>
      <div style="visibility: hidden">Hidden text only</div>
    </lr-carousel>
  `);
  el.strings = { carouselSlidePosition: "Slide {index} of {total}" };
  await el.updateComplete;
  const sink = document.querySelector<HTMLElement>(
    `[${ANNOUNCEMENT_SINK_ATTRIBUTE}="polite"]`
  )!;

  el.next("instant");
  await el.updateComplete;
  expect(
    sink.childElementCount,
    "no position fallback and no content -- entirely silent"
  ).to.equal(0);
});

it("falls back to the owner document when a property change restarts autoplay while disconnected", async () => {
  const el = await carousel(html`
    <lr-carousel loop>
      <div>One</div>
      <div>Two</div>
      <div>Three</div>
    </lr-carousel>
  `);
  const parent = el.parentElement!;
  el.remove();
  expect((el as unknown as { visibilityDocument?: Document }).visibilityDocument).to.be.undefined;

  el.autoplay = true;
  await el.updateComplete;
  expect((el as unknown as { timer?: number }).timer, "still disconnected, so no timer starts").to
    .be.undefined;
  parent.append(el);
});

it("tolerates a removed scroll-hint probe by treating the padding as zero", async () => {
  const el = await carousel(html`
    <lr-carousel style="inline-size: 300px">
      <div style="block-size: 60px">One</div>
      <div style="block-size: 60px">Two</div>
    </lr-carousel>
  `);
  await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
  el.shadowRoot!.querySelector(".scroll-hint-probe")!.remove();
  expect(() => el.next("instant")).to.not.throw();
  await el.updateComplete;
  expect(el.currentSlide).to.equal(1);
});

it("treats a non-finite scroll-hint measurement as zero padding", async () => {
  const el = await carousel(html`
    <lr-carousel style="inline-size: 300px">
      <div style="block-size: 60px">One</div>
      <div style="block-size: 60px">Two</div>
    </lr-carousel>
  `);
  await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
  const probe = el.shadowRoot!.querySelector(".scroll-hint-probe") as HTMLElement;
  probe.getBoundingClientRect = (() => ({
    width: Number.NaN,
    height: Number.NaN,
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    x: 0,
    y: 0,
    toJSON: () => ({}),
  })) as typeof probe.getBoundingClientRect;

  expect(() => el.next("instant")).to.not.throw();
  await el.updateComplete;
  expect(el.currentSlide).to.equal(1);
});

it("no-ops loop-clone syncing if the endcap containers are missing from the shadow tree", async () => {
  const el = await carousel(html`
    <lr-carousel>
      <div>One</div>
      <div>Two</div>
      <div>Three</div>
    </lr-carousel>
  `);
  el.shadowRoot!.querySelector('[data-clone-set="before"]')!.remove();
  el.loop = true;
  await el.updateComplete;
  expect(el.loop).to.be.true;
});

it("moves to the very last slide index (not just the last full page) on End when looping", async () => {
  const el = await carousel(html`
    <lr-carousel loop slides-per-page="2" navigation>
      <lr-carousel-item>One</lr-carousel-item>
      <lr-carousel-item>Two</lr-carousel-item>
      <lr-carousel-item>Three</lr-carousel-item>
      <lr-carousel-item>Four</lr-carousel-item>
      <lr-carousel-item>Five</lr-carousel-item>
    </lr-carousel>
  `);
  const viewport = el.shadowRoot!.querySelector(
    '[part~="scroll-container"]'
  ) as HTMLElement;
  viewport.dispatchEvent(new KeyboardEvent("keydown", { key: "End", bubbles: true }));
  await el.updateComplete;
  expect(el.currentSlide).to.equal(4);
});

it("restores the declared numeric and orientation defaults when attributes are removed", async () => {
  const el = (await fixture(html`
    <lr-carousel
      autoplay-interval="9000"
      orientation="vertical"
      slides-per-page="3"
      slides-per-move="2"
    ></lr-carousel>
  `)) as LyraCarousel;
  for (const name of [
    "autoplay-interval",
    "orientation",
    "slides-per-page",
    "slides-per-move",
  ]) {
    el.removeAttribute(name);
  }
  await el.updateComplete;
  expect(el.autoplayInterval).to.equal(3000);
  expect(el.orientation).to.equal("horizontal");
  expect(el.slidesPerPage).to.equal(1);
  expect(el.slidesPerMove).to.equal(1);
});

it("fits a padded slide inside its own flex basis", async () => {
  const el = await carousel(html`
    <lr-carousel style="inline-size:480px">
      <div id="padded" style="padding:20px">One</div>
      <div>Two</div>
    </lr-carousel>
  `);
  const track = el.shadowRoot!.querySelector<HTMLElement>('[part="track"]')!;
  const slide = el.querySelector<HTMLElement>("#padded")!;
  // Each slide is given a definite percentage flex-basis; resolved against a content box, the
  // slide's own padding is added on top and the slide overruns the track it must scroll-snap in.
  expect(slide.getBoundingClientRect().width).to.be.closeTo(
    track.clientWidth,
    0.5
  );
});

describe('collecting already-slotted slides without relying on the initial slotchange', () => {
  function slotted(): { el: LyraCarousel; items: LyraCarouselItem[] } {
    const el = document.createElement('lr-carousel') as LyraCarousel;
    const items = [0, 1, 2].map((index) => {
      const item = document.createElement('lr-carousel-item') as LyraCarouselItem;
      item.textContent = `Slide ${index}`;
      return item;
    });
    el.append(...items);
    return { el, items };
  }

  it('populates slides and applies visibility state when the initial slotchange is suppressed (simulating happy-dom)', async () => {
    // happy-dom (through at least 20.14.5) never fires `slotchange` for a slot's INITIAL
    // assignment. This suite runs in a real browser, which DOES fire it -- so to reproduce the
    // happy-dom condition deterministically here, swallow that one event with a capture-phase
    // listener on the render root: capture-phase fires on the way down to the <slot> itself,
    // before the slot's own bubble-phase `@slotchange` binding ever sees it.
    const { el, items } = slotted();
    document.body.append(el);
    let intercepted = 0;
    el.renderRoot!.addEventListener(
      'slotchange',
      (e) => {
        intercepted++;
        e.stopImmediatePropagation();
      },
      { capture: true, once: true }
    );
    try {
      await el.updateComplete;
      await waitUntil(() => intercepted > 0, 'the initial slotchange never fired');
      expect(
        intercepted,
        "a real browser does fire the slot's initial slotchange -- this test suppresses it to reproduce happy-dom, which never fires it at all"
      ).to.equal(1);
      expect(
        el.slides,
        "firstUpdated() collected the already-slotted <lr-carousel-item> children, with no slotchange ever reaching the component's own listener"
      ).to.equal(3);
      expect(items[0]!.inert, 'the first slide is visible').to.equal(false);
      expect(items[0]!.hasAttribute('aria-hidden')).to.equal(false);
    } finally {
      el.remove();
    }
  });

  it('is idempotent: a real slotchange landing on top of the firstUpdated() collection does not double-count slides', async () => {
    // No interception here -- both firstUpdated()'s own call and the real, un-suppressed initial
    // slotchange fire for the same batch. The diagnostic listener below proves the second (real)
    // firing actually happened, so this test exercises the double-invocation path it claims to.
    const { el, items } = slotted();
    document.body.append(el);
    let realSlotchangeCount = 0;
    el.renderRoot!.addEventListener(
      'slotchange',
      () => realSlotchangeCount++,
      { capture: true }
    );
    try {
      await el.updateComplete;
      await waitUntil(() => realSlotchangeCount > 0, 'the initial slotchange never fired');
      expect(
        realSlotchangeCount,
        'the real initial slotchange must actually have fired for this to prove anything about double-invocation'
      ).to.be.greaterThan(0);
      expect(el.slides, 'the slide count is not doubled by a second, redundant sync').to.equal(3);
      expect(items[0]!.inert).to.equal(false);
    } finally {
      el.remove();
    }
  });
});

describe('lr-carousel: focus, observation and listeners', () => {
  const navButton = (el: LyraCarousel, side: 'next' | 'previous'): HTMLButtonElement =>
    el.shadowRoot!.querySelector<HTMLButtonElement>(`[part~="navigation-button-${side}"]`)!;

  it('keeps keyboard focus on an enabled control when the focused button reaches an end', async () => {
    const el = await carousel(html`
      <lr-carousel navigation>
        <lr-carousel-item>One</lr-carousel-item>
        <lr-carousel-item>Two</lr-carousel-item>
      </lr-carousel>
    `);
    await focusByKeyboard(navButton(el, 'next'));
    await sendKeys({ press: 'Enter' });
    await el.updateComplete;
    expect(navButton(el, 'next').disabled).to.equal(true);
    expect(el.shadowRoot!.activeElement === navButton(el, 'previous')).to.equal(true);
    await sendKeys({ press: 'Enter' });
    await el.updateComplete;
    expect(navButton(el, 'previous').disabled).to.equal(true);
    expect(el.shadowRoot!.activeElement === navButton(el, 'next')).to.equal(true);
  });

  it('does not rewrite slide semantics when content inside a slide changes without loop', async () => {
    const el = await carousel(html`
      <lr-carousel>
        <lr-carousel-item><span id="clock">0</span></lr-carousel-item>
        <lr-carousel-item>Two</lr-carousel-item>
      </lr-carousel>
    `);
    const slide = el.querySelector('lr-carousel-item')!;
    const clock = el.querySelector('#clock')!;
    let writes = 0;
    const observer = new MutationObserver((records) => { writes += records.length; });
    observer.observe(slide, { attributes: true });
    clock.setAttribute('data-tick', '1');
    clock.textContent = '1';
    // wait-reason: negative assertion, a slotted clock mutation must not write attributes to the slide
    await aTimeout(50);
    observer.disconnect();
    expect(writes).to.equal(0);
  });

  it('still refreshes loop clones when slide content changes', async () => {
    const el = await carousel(html`
      <lr-carousel loop>
        <div><span class="clock">0</span></div>
        <div>Two</div>
      </lr-carousel>
    `);
    el.querySelector('.clock')!.textContent = '1';
    await waitUntil(() => el.shadowRoot!.querySelector('[data-carousel-clone] .clock')?.textContent === '1');
  });

  it('listens for wheel and touchstart without blocking scrolling', async () => {
    const original = EventTarget.prototype.addEventListener;
    const seen: Array<{ type: string; passive: unknown }> = [];
    EventTarget.prototype.addEventListener = function (
      this: EventTarget,
      type: string,
      listener: EventListenerOrEventListenerObject | null,
      options?: boolean | AddEventListenerOptions,
    ): void {
      if ((type === 'wheel' || type === 'touchstart') && (this as Element).getAttribute?.('part') === 'scroll-container') {
        seen.push({ type, passive: typeof options === 'object' ? options.passive : undefined });
      }
      original.call(this, type, listener, options);
    } as typeof original;
    try {
      await carousel();
    } finally {
      EventTarget.prototype.addEventListener = original;
    }
    expect(seen.map((entry) => entry.type).sort()).to.deep.equal(['touchstart', 'wheel']);
    expect(seen.every((entry) => entry.passive === true)).to.equal(true);
  });
});

it('uses visible slide indices for pagination, navigation and live native visibility changes', async () => {
  const el = await carousel(html`<lr-carousel pagination navigation>
    <lr-carousel-item>A</lr-carousel-item><lr-carousel-item hidden>B</lr-carousel-item><lr-carousel-item>C</lr-carousel-item>
  </lr-carousel>`);
  const [a, b, c] = Array.from(el.children) as HTMLElement[];
  const pages = () => el.shadowRoot!.querySelectorAll('[part~="pagination-item"]').length;
  expect(el.slides).to.equal(2);
  expect(pages()).to.equal(2);
  expect(b!.getBoundingClientRect().width).to.equal(0);
  const moved = oneEvent(el, 'lr-slide-change');
  el.next('instant');
  expect((await moved).detail.slide === c).to.equal(true);
  expect(el.currentSlide).to.equal(1);
  b!.hidden = false;
  await waitUntil(() => el.slides === 3 && pages() === 3);
  expect(el.currentSlide).to.equal(2);
  expect(c!.inert).to.equal(false);
  el.previous('instant');
  await el.updateComplete;
  expect(el.currentSlide).to.equal(1);
  expect(b!.inert).to.equal(false);
  const replaced = oneEvent(el, 'lr-slide-change');
  b!.hidden = true;
  expect((await replaced).detail.slide === c).to.equal(true);
  await el.updateComplete;
  expect(el.currentSlide).to.equal(1);
  expect(a!.inert).to.equal(true);
  expect(c!.inert).to.equal(false);
});

it('parks focus on the viewport when the focused slide is hidden and restores an empty carousel', async () => {
  const el = await carousel(html`<lr-carousel pagination loop>
    <div><button type="button">Action</button></div><div hidden>Other</div>
  </lr-carousel>`);
  const first = el.firstElementChild as HTMLElement;
  await focusByKeyboard(first.querySelector('button')!);
  first.hidden = true;
  await waitUntil(() => el.slides === 0);
  const viewport = el.shadowRoot!.querySelector<HTMLElement>('[part~="scroll-container"]')!;
  expect(el.shadowRoot!.activeElement === viewport).to.equal(true);
  expect(el.shadowRoot!.querySelectorAll('[data-carousel-clone]').length).to.equal(0);
  el.next('instant');
  expect(el.currentSlide).to.equal(0);
  (el.lastElementChild as HTMLElement).hidden = false;
  await waitUntil(() => el.slides === 1);
  expect((el.lastElementChild as HTMLElement).inert).to.equal(false);
});

it('renders the multi-slide track basis without inline style attribute writes (style-src CSP)', async () => {
  let el!: LyraCarousel;
  const writes = await recordInlineStyleWrites(async () => {
    el = await fixture<LyraCarousel>(html`
      <lr-carousel slides-per-page="2"><div>One</div><div>Two</div><div>Three</div></lr-carousel>
    `);
    await el.updateComplete;
    el.slidesPerPage = 3;
    await el.updateComplete;
  });
  expect(writes).to.deep.equal([]);
  const track = el.shadowRoot!.querySelector<HTMLElement>('[part="track"]')!;
  expect(track.style.getPropertyValue('--_lr-carousel-computed-slide-basis')).to.contain('/ 3)');
});

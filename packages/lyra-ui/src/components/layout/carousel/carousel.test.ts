import { recordInlineStyleWrites } from '../../../../test/inline-style-writes.js';
import { resolvedInShadow } from '../../../../test/shadow-style.js';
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
import { readScrollbarWidth } from '../../../../test/scrollbar-reporting.js';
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

it('inherits independent navigation and pagination hover/pressed paint from an ancestor', async () => {
  const wrapper = await fixture<HTMLElement>(html`
    <div style="
      --lr-carousel-navigation-hover-bg: rgb(1, 2, 3);
      --lr-carousel-navigation-hover-border-color: rgb(4, 5, 6);
      --lr-carousel-navigation-active-bg: rgb(7, 8, 9);
      --lr-carousel-navigation-active-border-color: rgb(10, 11, 12);
      --lr-carousel-pagination-hover-bg: rgb(13, 14, 15);
      --lr-carousel-pagination-hover-border-color: rgb(16, 17, 18);
      --lr-carousel-pagination-active-bg: rgb(19, 20, 21);
      --lr-carousel-pagination-active-border-color: rgb(22, 23, 24);
    ">
      <lr-carousel navigation pagination><div>One</div><div>Two</div></lr-carousel>
    </div>
  `);
  const el = wrapper.querySelector('lr-carousel') as LyraCarousel;
  await el.updateComplete;
  const navigation = el.shadowRoot!.querySelector<HTMLElement>('[part~="navigation-button-next"]')!;
  try {
    // A single `sendMouse` move resolves when the synthesized command completes, not when the
    // browser has processed the resulting native pointer event -- and a late layout settle can move
    // the button out from under the already-dispatched position, so the poll below would then time
    // out on a pointer that never landed. hoverUntilMatched() re-reads the rect and re-dispatches
    // until `:hover` really matches; waitUntil() still measures the rendered paint, which the
    // button's own background/border transition can reach a frame later.
    await hoverUntilMatched(navigation, 'the next navigation button never registered :hover');
    await waitUntil(
      () => getComputedStyle(navigation).backgroundColor === 'rgb(1, 2, 3)' && getComputedStyle(navigation).borderTopColor === 'rgb(4, 5, 6)',
      'navigation hover paint must settle',
    );
    expect(getComputedStyle(navigation).backgroundColor).to.equal('rgb(1, 2, 3)');
    expect(getComputedStyle(navigation).borderTopColor).to.equal('rgb(4, 5, 6)');
    await sendMouse({ type: 'down' });
    await waitUntil(
      () => getComputedStyle(navigation).backgroundColor === 'rgb(7, 8, 9)' && getComputedStyle(navigation).borderTopColor === 'rgb(10, 11, 12)',
      'navigation pressed paint must settle',
    );
    expect(getComputedStyle(navigation).backgroundColor).to.equal('rgb(7, 8, 9)');
    expect(getComputedStyle(navigation).borderTopColor).to.equal('rgb(10, 11, 12)');
  } finally {
    await resetMouse();
  }

  const pagination = el.shadowRoot!.querySelector<HTMLElement>('[part~="pagination-item"]')!;
  const dot = pagination.querySelector<HTMLElement>('[part="indicator-dot"]')!;
  try {
    await hoverUntilMatched(pagination, 'the pagination indicator never registered :hover');
    await waitUntil(
      () => getComputedStyle(dot).backgroundColor === 'rgb(13, 14, 15)' && getComputedStyle(dot).borderTopColor === 'rgb(16, 17, 18)',
      'pagination hover paint must settle',
    );
    expect(getComputedStyle(dot).backgroundColor).to.equal('rgb(13, 14, 15)');
    expect(getComputedStyle(dot).borderTopColor).to.equal('rgb(16, 17, 18)');
    await sendMouse({ type: 'down' });
    await waitUntil(
      () => getComputedStyle(dot).backgroundColor === 'rgb(19, 20, 21)' && getComputedStyle(dot).borderTopColor === 'rgb(22, 23, 24)',
      'pagination pressed paint must settle',
    );
    expect(getComputedStyle(dot).backgroundColor).to.equal('rgb(19, 20, 21)');
    expect(getComputedStyle(dot).borderTopColor).to.equal('rgb(22, 23, 24)');
  } finally {
    await resetMouse();
  }
});

it('declares a non-zero transition on the navigation-button paint so hover/press ease like lr-button', async () => {
  const el = (await fixture(
    html`<lr-carousel navigation><div>One</div><div>Two</div></lr-carousel>`
  )) as LyraCarousel;
  const navigation = el.shadowRoot!.querySelector<HTMLElement>('[part~="navigation-button-next"]')!;
  const computed = getComputedStyle(navigation);
  expect(computed.transitionDuration).to.not.equal('0s');
  expect(computed.transitionProperty).to.include('background-color');
  expect(computed.transitionProperty).to.include('border-color');
});

it('leaves the resting navigation-button background and border unchanged (unset-regression)', async () => {
  const el = (await fixture(
    html`<lr-carousel navigation><div>One</div><div>Two</div></lr-carousel>`
  )) as LyraCarousel;
  const navigation = el.shadowRoot!.querySelector<HTMLElement>('[part~="navigation-button-next"]')!;
  const sharedSurface = getComputedStyle(el).getPropertyValue('--lr-color-surface').trim();
  const probe = document.createElement('div');
  probe.style.color = sharedSurface;
  el.shadowRoot!.appendChild(probe);
  const resolvedSurface = getComputedStyle(probe).color;
  probe.remove();
  expect(getComputedStyle(navigation).backgroundColor).to.equal(resolvedSurface);
});

it('lets each scroll-container hover-outline longhand be retinted independently and keeps them unchanged while pressed', async () => {
  const wrapper = await fixture<HTMLElement>(html`
    <div style="
      --lr-carousel-scroll-container-hover-outline-width: 3px;
      --lr-carousel-scroll-container-hover-outline-style: dashed;
      --lr-carousel-scroll-container-hover-outline-color: rgb(12, 34, 56);
      --lr-carousel-scroll-container-hover-outline-offset: -2px;
    ">
      <lr-carousel><div>One</div><div>Two</div></lr-carousel>
    </div>
  `);
  const el = wrapper.querySelector('lr-carousel') as LyraCarousel;
  await el.updateComplete;
  const scrollContainer = el.shadowRoot!.querySelector<HTMLElement>(
    '[part~="scroll-container"]'
  )!;
  try {
    // hoverUntilMatched() proves the pointer was PROCESSED, not merely sent -- a single move can
    // be dispatched at a stale rect and lose the hover entirely under a busy multi-page run.
    await hoverUntilMatched(
      scrollContainer,
      'the scroll-container never registered :hover for the scoped outline',
    );
    await waitUntil(
      () => getComputedStyle(scrollContainer).outlineColor === 'rgb(12, 34, 56)',
      'the scoped scroll-container hover outline color never rendered',
    );
    const hovered = getComputedStyle(scrollContainer);
    expect(hovered.outlineWidth).to.equal('3px');
    expect(hovered.outlineStyle).to.equal('dashed');
    expect(hovered.outlineColor).to.equal('rgb(12, 34, 56)');
    expect(hovered.outlineOffset).to.equal('-2px');

    await sendMouse({ type: 'down' });
    // A press that must change nothing cannot be polled for: "not processed yet" and "correctly
    // unchanged" read identically. Settle two frames first so the read is a real assertion.
    await settlePointer();
    const pressed = getComputedStyle(scrollContainer);
    expect(pressed.outlineWidth).to.equal('3px');
    expect(pressed.outlineStyle).to.equal('dashed');
    expect(pressed.outlineColor).to.equal('rgb(12, 34, 56)');
    expect(pressed.outlineOffset).to.equal('-2px');
  } finally {
    await resetMouse();
  }
});

it('paints the shared container hover outline when each scoped property is unset', async () => {
  const el = (await fixture(
    html`<lr-carousel><div>One</div><div>Two</div></lr-carousel>`,
  )) as LyraCarousel;
  await el.updateComplete;
  const scrollContainer = el.shadowRoot!.querySelector<HTMLElement>(
    '[part~="scroll-container"]'
  )!;

  const expectedWidth = resolvedInShadow(
    el,
    'outline-width: var(--lr-border-width-thin)',
    'outline-width',
  );
  const expectedColor = resolvedInShadow(
    el,
    // The same default the tab-group panel and scroller viewport previews use.
    'outline-color: var(--lr-color-border)',
    'outline-color',
  );
  const expectedOffset = resolvedInShadow(
    el,
    'outline-offset: var(--lr-focus-ring-offset)',
    'outline-offset',
  );

  try {
    await hoverUntilMatched(
      scrollContainer,
      'the scroll-container never registered :hover for its default outline',
    );
    await waitUntil(
      () => getComputedStyle(scrollContainer).outlineStyle === 'solid',
      'the scroll-container hover outline never rendered',
    );
    const hovered = getComputedStyle(scrollContainer);
    expect(hovered.outlineWidth).to.equal(expectedWidth);
    expect(hovered.outlineStyle).to.equal('solid');
    expect(hovered.outlineColor).to.equal(expectedColor);
    expect(hovered.outlineOffset).to.equal(expectedOffset);
  } finally {
    await resetMouse();
  }
});

it('reads the theme-level scrollbar hook on the scroll-container, defaulting to its own none/auto pair', async () => {
  const el = (await fixture(
    html`<lr-carousel><div>One</div><div>Two</div></lr-carousel>`,
  )) as LyraCarousel;
  await el.updateComplete;
  const scrollContainer = el.shadowRoot!.querySelector<HTMLElement>(
    '[part~="scroll-container"]'
  )!;
  const computed = getComputedStyle(scrollContainer);
  expect(readScrollbarWidth(scrollContainer, '[part~="scroll-container"]')).to.equal('none');
  expect(computed.scrollbarGutter).to.equal('auto');
});

it('lets a --lr-theme-scrollbar-width/-gutter ancestor override retune the scroll-container', async () => {
  const wrapper = await fixture<HTMLElement>(html`
    <div style="--lr-theme-scrollbar-width: thin; --lr-theme-scrollbar-gutter: stable">
      <lr-carousel><div>One</div><div>Two</div></lr-carousel>
    </div>
  `);
  const el = wrapper.querySelector('lr-carousel') as LyraCarousel;
  await el.updateComplete;
  const scrollContainer = el.shadowRoot!.querySelector<HTMLElement>(
    '[part~="scroll-container"]'
  )!;
  const computed = getComputedStyle(scrollContainer);
  expect(readScrollbarWidth(scrollContainer, '[part~="scroll-container"]')).to.equal('thin');
  expect(computed.scrollbarGutter).to.equal('stable');
});

// The scrollbar theme inputs are opt-in: importing theme.css must not itself introduce a global
// default that overrides a component's own literal fallback. This is the regression the wrong fix
// for CI.scrollbar-theme-bridge would have caused -- a `--lr-theme-scrollbar-width: auto` (or any
// other single value) declared in theme.css would retune EVERY wired component, including this
// scroll-container, whose own default is deliberately not 'auto' (it hides the scrollbar).
let scrollbarThemeSheetPromise: Promise<CSSStyleSheet> | undefined;

function loadScrollbarThemeSheet(): Promise<CSSStyleSheet> {
  scrollbarThemeSheetPromise ??= fetch(new URL('../../../theme.css', import.meta.url))
    .then((response) => response.text())
    .then((text) => {
      const sheet = new CSSStyleSheet();
      sheet.replaceSync(text);
      return sheet;
    });
  return scrollbarThemeSheetPromise;
}

async function withScrollbarThemeCss<T>(run: () => Promise<T>): Promise<T> {
  const sheet = await loadScrollbarThemeSheet();
  document.adoptedStyleSheets = [...document.adoptedStyleSheets, sheet];
  try {
    return await run();
  } finally {
    document.adoptedStyleSheets = document.adoptedStyleSheets.filter((adopted) => adopted !== sheet);
  }
}

it('leaves the scroll-container at its own none/auto default when theme.css is imported with no ancestor override', async () => {
  await withScrollbarThemeCss(async () => {
    const el = (await fixture(
      html`<lr-carousel><div>One</div><div>Two</div></lr-carousel>`,
    )) as LyraCarousel;
    await el.updateComplete;
    const scrollContainer = el.shadowRoot!.querySelector<HTMLElement>(
      '[part~="scroll-container"]'
    )!;
    const computed = getComputedStyle(scrollContainer);
    expect(readScrollbarWidth(scrollContainer, '[part~="scroll-container"]')).to.equal('none');
    expect(computed.scrollbarGutter).to.equal('auto');
  });
});

it('still lets an ancestor override retune the scroll-container with theme.css imported', async () => {
  await withScrollbarThemeCss(async () => {
    const wrapper = await fixture<HTMLElement>(html`
      <div style="--lr-theme-scrollbar-width: thin; --lr-theme-scrollbar-gutter: stable">
        <lr-carousel><div>One</div><div>Two</div></lr-carousel>
      </div>
    `);
    const el = wrapper.querySelector('lr-carousel') as LyraCarousel;
    await el.updateComplete;
    const scrollContainer = el.shadowRoot!.querySelector<HTMLElement>(
      '[part~="scroll-container"]'
    )!;
    const computed = getComputedStyle(scrollContainer);
    expect(readScrollbarWidth(scrollContainer, '[part~="scroll-container"]')).to.equal('thin');
    expect(computed.scrollbarGutter).to.equal('stable');
  });
});

it("exposes one active slide and localized navigation controls", async () => {
  const el = await carousel();
  const slides = [...el.children] as [HTMLElement, HTMLElement, HTMLElement];

  // Every slide stays laid out -- the scroll-snap track needs real boxes to scroll between, so
  // off-screen slides are neutralized with `inert`/`aria-hidden` rather than `hidden` (which
  // would remove their boxes and make swiping impossible).
  expect(slides[0].hidden).to.be.false;
  expect(slides[1].hidden).to.be.false;
  expect(slides[0].inert).to.be.false;
  expect(slides[1].inert).to.be.true;
  expect(slides[0].getAttribute("aria-hidden")).to.be.null;
  expect(slides[1].getAttribute("aria-hidden")).to.equal("true");
  expect(slides[0].hasAttribute("role")).to.be.false;
  expect(slides[0].hasAttribute("aria-roledescription")).to.be.false;
  expect(el.shadowRoot!.querySelectorAll('[part~="pagination-item"]').length).to.equal(
    3
  );
  // The indicators are a plain labelled button group, not a tablist -- there is no tabpanel for
  // them to control, so role="tab"/aria-selected would announce a broken relationship to AT.
  expect(
    el.shadowRoot!.querySelector('[part~="pagination"]')!.getAttribute("role")
  ).to.equal("group");
  expect(
    el.shadowRoot!.querySelector('[part~="pagination-item"]')!.getAttribute("role")
  ).to.be.null;
});

it("gives each indicator the shared minimum hit area without inflating the visible dot", async () => {
  const el = await carousel();
  const indicator = el.shadowRoot!.querySelector(
    '[part~="pagination-item"]'
  ) as HTMLElement;
  const dot = indicator.querySelector('[part="indicator-dot"]') as HTMLElement;
  expect(getComputedStyle(indicator).minInlineSize).to.equal("36px");
  expect(getComputedStyle(indicator).minBlockSize).to.equal("36px");
  // The visible dot itself stays compact (--lr-size-0-5rem = 8px), not blown up to 40px -- the
  // button's own box grows around it via flex centering instead.
  expect(getComputedStyle(dot).inlineSize).to.equal("8px");
  expect(getComputedStyle(dot).blockSize).to.equal("8px");
});

it("omits the indicator group entirely when pagination is false", async () => {
  const el = await carousel(html`
    <lr-carousel .pagination=${false}>
      <lr-carousel-item>One</lr-carousel-item>
      <lr-carousel-item>Two</lr-carousel-item>
    </lr-carousel>
  `);
  expect(el.shadowRoot!.querySelector('[part~="pagination"]') === null).to.be.true;
});

it("removing the pagination attribute restores the mapped false default", async () => {
  const el = await carousel(html`
    <lr-carousel pagination>
      <div>One</div>
      <div>Two</div>
    </lr-carousel>
  `);
  expect(el.pagination).to.be.true;
  el.removeAttribute("pagination");
  await el.updateComplete;
  expect(el.pagination).to.be.false;
  expect(el.shadowRoot!.querySelector('[part~="pagination"]') === null).to.be.true;
});

it("emits slide changes and supports keyboard navigation", async () => {
  const el = await carousel();
  const next = el.shadowRoot!.querySelector(
    '[part~="navigation-button-next"]'
  ) as HTMLButtonElement;
  const eventPromise = oneEvent(el, "lr-slide-change");
  next.click();
  const event = await eventPromise;

  expect(event.detail.index).to.equal(1);
  expect(event.detail.slide === el.children[1]).to.equal(true);
  expect(el.currentSlide).to.equal(1);

  const viewport = el.shadowRoot!.querySelector(
    '[part~="scroll-container"]'
  ) as HTMLElement;
  viewport.dispatchEvent(
    new KeyboardEvent("keydown", { key: "ArrowLeft", bubbles: true })
  );
  await el.updateComplete;
  expect(el.currentSlide).to.equal(0);
});

it("swaps ArrowLeft/ArrowRight under RTL so a key still moves toward the visually adjacent slide", async () => {
  const el = await carousel(html`
    <lr-carousel dir="rtl">
      <div>One</div>
      <div>Two</div>
      <div>Three</div>
    </lr-carousel>
  `);
  const viewport = el.shadowRoot!.querySelector(
    '[part~="scroll-container"]'
  ) as HTMLElement;

  // Under RTL, ArrowLeft is "forward" (matches the physically-mirrored next-button position).
  viewport.dispatchEvent(
    new KeyboardEvent("keydown", { key: "ArrowLeft", bubbles: true })
  );
  await el.updateComplete;
  expect(el.currentSlide).to.equal(1);

  // ArrowRight is "backward" under RTL -- must NOT also advance (the bug this regresses had both
  // arrows calling next(), leaving no keyboard way to go back).
  viewport.dispatchEvent(
    new KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true })
  );
  await el.updateComplete;
  expect(el.currentSlide).to.equal(0);
});

it("clamps a non-finite, negative, or oversized index to a valid slide instead of NaN/out-of-range", async () => {
  const el = await carousel();

  el.currentSlide = NaN;
  await el.updateComplete;
  expect(el.currentSlide).to.equal(0);
  expect(([...el.children] as HTMLElement[])[0]!.inert).to.be.false;

  el.currentSlide = Number.POSITIVE_INFINITY;
  await el.updateComplete;
  expect(el.currentSlide).to.equal(0);

  el.currentSlide = -5;
  await el.updateComplete;
  expect(el.currentSlide).to.equal(0);
  expect(
    (
      el.shadowRoot!.querySelectorAll('[part~="pagination-item"]')[0] as HTMLElement
    ).getAttribute("aria-current")
  ).to.equal("true");

  el.currentSlide = 999;
  await el.updateComplete;
  expect(el.currentSlide).to.equal(2);
  const indicators = el.shadowRoot!.querySelectorAll('[part~="pagination-item"]');
  expect(
    indicators[indicators.length - 1]!.getAttribute("aria-current")
  ).to.equal("true");
});

it("ignores non-finite goToSlide() requests without emitting or corrupting the active slide", async () => {
  const el = await carousel();
  let changes = 0;
  el.addEventListener("lr-slide-change", () => (changes += 1));

  el.goToSlide(Number.NaN);
  el.goToSlide(Number.POSITIVE_INFINITY);
  el.goToSlide(Number.NEGATIVE_INFINITY);
  await el.updateComplete;

  expect(el.currentSlide).to.equal(0);
  expect(changes).to.equal(0);
  expect(([...el.children] as HTMLElement[])[0]!.inert).to.be.false;
});

it("clamps invalid indices in the current update without scheduling a follow-up update", async () => {
  const globalWarnings = (globalThis as { litIssuedWarnings?: Set<string> })
    .litIssuedWarnings;
  globalWarnings?.forEach((warning) => {
    if (warning.includes("scheduled an update")) globalWarnings.delete(warning);
  });
  const originalWarn = console.warn;
  const calls: unknown[][] = [];
  console.warn = (...args: unknown[]) => calls.push(args);
  try {
    const el = await carousel();
    await nextFrame();
    el.currentSlide = NaN;
    expect(await el.updateComplete).to.be.true;
    el.currentSlide = 999;
    expect(await el.updateComplete).to.be.true;
  } finally {
    console.warn = originalWarn;
  }
  expect(
    calls
      .flat()
      .map(String)
      .some((message) => message.includes("scheduled an update"))
  ).to.be.false;
});

it("treats a non-finite autoplayInterval as its 3s default instead of NaN math", async () => {
  const el = await carousel(html`
    <lr-carousel autoplay autoplay-interval="NaN">
      <div>One</div>
      <div>Two</div>
    </lr-carousel>
  `);
  // A non-finite interval falling through to `setInterval` unguarded would either throw or fire
  // immediately/never; asserting a timer actually got scheduled is the observable proxy for "the
  // sanitized 3s default was used", since the internal numeric timer id isn't itself meaningful.
  expect((el as unknown as { timer?: number }).timer).to.not.be.undefined;
});

it("mirrors the previous/next chevron glyphs under RTL", async () => {
  const el = await carousel(html`
    <lr-carousel dir="rtl" navigation>
      <div>One</div>
      <div>Two</div>
    </lr-carousel>
  `);
  const glyph = el.shadowRoot!.querySelector(
    '[part="previous-glyph"]'
  ) as HTMLElement;
  expect(getComputedStyle(glyph).transform).to.contain("matrix(-1");
});

it("renders the default previous/next icons as one chevron pointing toward each control's side", async () => {
  // [a] of the effective matrix is the x-axis: 1 keeps the right-pointing chevron, -1 points it left.
  const pointsRight = (root: ShadowRoot, part: string) => {
    let matrix = new DOMMatrix();
    const wrapper = root.querySelector(`[part="${part}"]`) as HTMLElement;
    for (const node of [wrapper, wrapper.querySelector<HTMLElement>('.start-chevron')]) {
      const transform = node ? getComputedStyle(node).transform : 'none';
      if (transform !== 'none') matrix = matrix.multiply(new DOMMatrix(transform));
    }
    expect(wrapper.querySelector('svg') !== null, part).to.equal(true);
    expect(wrapper.textContent?.trim(), part).to.equal('');
    return matrix.a > 0;
  };
  for (const direction of ['ltr', 'rtl'] as const) {
    const el = await carousel(html`
      <lr-carousel dir=${direction} navigation><div>One</div><div>Two</div></lr-carousel>
    `);
    const root = el.shadowRoot!;
    expect(pointsRight(root, 'previous-glyph'), `${direction} previous`).to.equal(direction === 'rtl');
    expect(pointsRight(root, 'next-glyph'), `${direction} next`).to.equal(direction === 'ltr');
  }
});

it("disables autoplay under prefers-reduced-motion", async () => {
  const originalMatchMedia = window.matchMedia;
  window.matchMedia = ((query: string) => ({
    matches: query === "(prefers-reduced-motion: reduce)",
    media: query,
    addEventListener: () => {},
    removeEventListener: () => {},
  })) as unknown as typeof window.matchMedia;

  try {
    const el = await carousel(html`
      <lr-carousel autoplay autoplay-interval="1000">
        <div>One</div>
        <div>Two</div>
        <div>Three</div>
      </lr-carousel>
    `);
    // The reduced-motion branch must gate autoplay before any timer is ever
    // scheduled, not just shorten it -- so no interval should exist at all.
    expect((el as any).reduceMotion).to.be.true;
    expect((el as any).timer).to.be.undefined;
    expect(
      el
        .shadowRoot!.querySelector('[part~="scroll-container"]')!
        .hasAttribute("aria-live")
    ).to.be.false;
    const sink = document.querySelector<HTMLElement>(
      `[${ANNOUNCEMENT_SINK_ATTRIBUTE}="polite"]`
    );
    expect(
      sink !== null,
      "the light-DOM sink is mounted before any change"
    ).to.be.true;
    expect(sink!.childElementCount).to.equal(0);
    // wait-reason: negative assertion, reduced-motion autoplay must not advance the slide
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(el.currentSlide).to.equal(0);
  } finally {
    window.matchMedia = originalMatchMedia;
  }
});

it("announces manual slide changes through a pre-mounted light-DOM sink without replaying mount or reconnect state", async () => {
  const container = (await fixture(html`<div></div>`)) as HTMLDivElement;
  const el = document.createElement("lr-carousel") as LyraCarousel;
  el.strings = { carouselSlidePosition: "Slide {index} of {total}" };
  el.innerHTML = "<div>One</div><div>Two</div><div>Three</div>";
  container.append(el);
  await el.updateComplete;

  const viewport = el.shadowRoot!.querySelector<HTMLElement>(
    '[part~="scroll-container"]'
  )!;
  let sink = document.querySelector<HTMLElement>(
    `[${ANNOUNCEMENT_SINK_ATTRIBUTE}="polite"]`
  )!;
  expect(viewport.hasAttribute("aria-live")).to.be.false;
  expect(sink.childElementCount, "initial state stays silent").to.equal(0);

  el.next("instant");
  await el.updateComplete;
  el.previous("instant");
  await el.updateComplete;
  el.next("instant");
  await el.updateComplete;
  expect([...sink.children].map((node) => node.textContent)).to.deep.equal([
    "Slide 2 of 3: Two",
    "Slide 1 of 3: One",
    "Slide 2 of 3: Two",
  ]);

  el.remove();
  expect(sink.isConnected, "disconnect releases the old sink").to.be.false;
  container.append(el);
  await Promise.resolve();
  await el.updateComplete;
  sink = document.querySelector<HTMLElement>(
    `[${ANNOUNCEMENT_SINK_ATTRIBUTE}="polite"]`
  )!;
  expect(sink.childElementCount, "reconnect does not replay the active slide").to.equal(0);

  el.previous("instant");
  await el.updateComplete;
  expect(sink.lastElementChild?.textContent).to.equal("Slide 1 of 3: One");
});

it("lets instance strings control announcement composition and separation", async () => {
  const el = await carousel(html`
    <lr-carousel slides-per-page="2">
      <div>One</div>
      <div>Two</div>
      <div>Three</div>
    </lr-carousel>
  `);
  el.strings = {
    carouselSlideAnnouncement: "CONTENT={content}; POSITION={position}",
    carouselSlideAnnouncementSeparator: " / ",
  };
  await el.updateComplete;

  el.next("instant");
  await el.updateComplete;

  const sink = document.querySelector<HTMLElement>(
    `[${ANNOUNCEMENT_SINK_ATTRIBUTE}="polite"]`
  )!;
  expect(sink.lastElementChild?.textContent).to.equal(
    "CONTENT=Two; POSITION=Slide 2 of 3 / CONTENT=Three; POSITION=Slide 3 of 3"
  );
});

it("announces method, property, click, and key changes while autoplay is enabled", async () => {
  const el = await carousel(html`
    <lr-carousel autoplay autoplay-interval="10000" navigation pagination>
      <div>One</div>
      <div>Two</div>
      <div>Three</div>
    </lr-carousel>
  `);
  const sink = document.querySelector<HTMLElement>(
    `[${ANNOUNCEMENT_SINK_ATTRIBUTE}="polite"]`
  )!;
  expect(sink.childElementCount).to.equal(0);

  el.next("instant");
  await el.updateComplete;
  el.currentSlide = 2;
  await el.updateComplete;
  (
    el.shadowRoot!.querySelector(
      '[part~="navigation-button-previous"]'
    ) as HTMLButtonElement
  ).click();
  await el.updateComplete;
  el.shadowRoot!.querySelector<HTMLElement>('[part~="scroll-container"]')!
    .dispatchEvent(new KeyboardEvent("keydown", { key: "Home", bubbles: true }));
  await el.updateComplete;

  expect([...sink.children].map((node) => node.textContent)).to.deep.equal([
    "Slide 2 of 3: Two",
    "Slide 3 of 3: Three",
    "Slide 2 of 3: Two",
    "Slide 1 of 3: One",
  ]);
});

it("keeps manual page changes silent while the host or a composed ancestor is accessibility-hidden", async () => {
  const container = (await fixture(html`
    <div>
      <lr-carousel>
        <div>One</div>
        <div>Two</div>
      </lr-carousel>
    </div>
  `)) as HTMLDivElement;
  const el = container.querySelector("lr-carousel") as LyraCarousel;
  el.strings = { carouselSlidePosition: "Slide {index} of {total}" };
  await el.updateComplete;
  const sink = document.querySelector<HTMLElement>(
    `[${ANNOUNCEMENT_SINK_ATTRIBUTE}="polite"]`
  )!;

  const suppressedChanges: Array<{
    label: string;
    apply: () => void;
    reset: () => void;
  }> = [
    {
      label: "hidden host",
      apply: () => { el.hidden = true; },
      reset: () => { el.hidden = false; },
    },
    {
      label: "inert ancestor",
      apply: () => { container.inert = true; },
      reset: () => { container.inert = false; },
    },
    {
      label: "case-insensitive aria-hidden ancestor",
      apply: () => { container.setAttribute("aria-hidden", " TRUE "); },
      reset: () => { container.removeAttribute("aria-hidden"); },
    },
    ...[
      "display: none",
      "visibility: hidden",
      "visibility: collapse",
      "content-visibility: hidden",
    ].map((style) => ({
      label: style,
      apply: () => { container.setAttribute("style", style); },
      reset: () => { container.removeAttribute("style"); },
    })),
  ];

  for (const suppression of suppressedChanges) {
    suppression.apply();
    el.goToSlide(el.currentSlide === 0 ? 1 : 0, "instant");
    await el.updateComplete;
    expect(sink.childElementCount, suppression.label).to.equal(0);
    suppression.reset();
  }

  el.goToSlide(el.currentSlide === 0 ? 1 : 0, "instant");
  await el.updateComplete;
  expect(sink.lastElementChild?.textContent).to.match(/^Slide [12] of 2:/);
});

it("excludes accessibility-hidden slide roots and descendants from page announcements", async () => {
  const el = await carousel(html`
    <lr-carousel>
      <div>One</div>
      <div hidden aria-label="Hidden authored label">Hidden root content</div>
      <div>
        Visible content
        <span aria-hidden=" TRUE ">ARIA hidden</span>
        <span inert>Inert</span>
        <span style="display: none">Display hidden</span>
        <span style="visibility: hidden">Visibility hidden <span style="visibility: visible">Visibility override</span></span>
        <span style="visibility: collapse">Visibility collapsed</span>
        <span style="content-visibility: hidden">Content hidden</span>
      </div>
    </lr-carousel>
  `);
  el.strings = { carouselSlidePosition: "Slide {index} of {total}" };
  await el.updateComplete;
  const sink = document.querySelector<HTMLElement>(
    `[${ANNOUNCEMENT_SINK_ATTRIBUTE}="polite"]`
  )!;

  el.next("instant");
  await el.updateComplete;
  expect(sink.lastElementChild?.textContent).to.equal(
    "Slide 2 of 2: Visible content Visibility override"
  );
});

it("announces only a visible descendant that overrides a visibility-hidden slide root", async () => {
  const el = await carousel(html`
    <lr-carousel>
      <div>One</div>
      <div style="visibility: hidden">
        Hidden root text
        <span style="visibility: visible">Visible root override</span>
      </div>
    </lr-carousel>
  `);
  el.strings = { carouselSlidePosition: "Slide {index} of {total}" };
  await el.updateComplete;
  const sink = document.querySelector<HTMLElement>(
    `[${ANNOUNCEMENT_SINK_ATTRIBUTE}="polite"]`
  )!;

  el.next("instant");
  await el.updateComplete;
  expect(sink.lastElementChild?.textContent).to.equal(
    "Slide 2 of 2: Visible root override"
  );
  expect(sink.textContent).to.not.include("Hidden root text");
});

it("announces flattened assigned content from a nested forwarding slot without leaking its fallback", async () => {
  const host = (await fixture(html`
    <div><span id="forwarded-content">Assigned consumer text</span></div>
  `)) as HTMLDivElement;
  const shadow = host.attachShadow({ mode: "open" });
  shadow.innerHTML = `
    <lr-carousel>
      <div>First slide</div>
      <div><slot><span>Forwarding fallback</span></slot></div>
    </lr-carousel>
  `;
  const el = shadow.querySelector("lr-carousel") as LyraCarousel;
  const forwardingSlot = shadow.querySelector("slot")!;
  const assigned = host.querySelector("#forwarded-content") as HTMLSpanElement;
  el.strings = { carouselSlidePosition: "Slide {index} of {total}" };
  await el.updateComplete;
  expect(
    forwardingSlot.assignedNodes().some((node) => node === assigned),
    "precondition: the nested slot forwards the wrapper's consumer content"
  ).to.be.true;
  const sink = document.querySelector<HTMLElement>(
    `[${ANNOUNCEMENT_SINK_ATTRIBUTE}="polite"]`
  )!;
  expect(sink.childElementCount, "initial state remains silent").to.equal(0);

  const showForwardedSlide = async (): Promise<void> => {
    el.goToSlide(0, "instant");
    await el.updateComplete;
    el.goToSlide(1, "instant");
    await el.updateComplete;
  };

  await showForwardedSlide();
  expect(sink.lastElementChild?.textContent).to.equal(
    "Slide 2 of 2: Assigned consumer text"
  );
  expect(sink.lastElementChild?.textContent).to.not.include("Forwarding fallback");

  assigned.textContent = "Updated assigned text";
  await showForwardedSlide();
  expect(sink.lastElementChild?.textContent).to.equal(
    "Slide 2 of 2: Updated assigned text"
  );

  assigned.hidden = true;
  await showForwardedSlide();
  expect(sink.lastElementChild?.textContent).to.equal("Slide 2 of 2");
  expect(sink.lastElementChild?.textContent).to.not.include("Forwarding fallback");

  assigned.hidden = false;
  assigned.style.display = "none";
  await showForwardedSlide();
  expect(sink.lastElementChild?.textContent).to.equal("Slide 2 of 2");
  expect(sink.lastElementChild?.textContent).to.not.include("Forwarding fallback");

  assigned.remove();
  await Promise.resolve();
  await showForwardedSlide();
  expect(sink.lastElementChild?.textContent).to.equal(
    "Slide 2 of 2: Forwarding fallback"
  );
});

it("announces the rendered composed slide text, closed summary, and image alternative", async () => {
  const el = document.createElement("lr-carousel") as LyraCarousel;
  el.strings = { carouselSlidePosition: "Slide {index} of {total}" };
  const first = document.createElement("div");
  first.textContent = "First slide";
  const second = document.createElement("div");
  const shadowHost = document.createElement("div");
  const shadow = shadowHost.attachShadow({ mode: "open" });
  shadow.innerHTML = `<span>Rendered shadow slide</span><slot></slot>`;
  const assigned = document.createElement("span");
  assigned.textContent = "Rendered assigned slide";
  const unassigned = document.createElement("span");
  unassigned.slot = "missing";
  unassigned.textContent = "Unassigned slide leak";
  shadowHost.append(assigned, unassigned);
  const details = document.createElement("details");
  details.innerHTML = `<summary>Collapsed slide summary</summary><span>Collapsed slide body leak</span>`;
  const image = document.createElement("img");
  image.alt = "Slide diagram";
  second.append(shadowHost, details, image);
  el.append(first, second);
  document.body.append(el);
  await el.updateComplete;
  const sink = document.querySelector<HTMLElement>(
    `[${ANNOUNCEMENT_SINK_ATTRIBUTE}="polite"]`
  )!;

  el.next("instant");
  await el.updateComplete;

  expect(sink.lastElementChild?.textContent).to.equal(
    "Slide 2 of 2: Rendered shadow slide Rendered assigned slide Collapsed slide summary Slide diagram"
  );
  el.remove();
});

it("keeps only timer-driven autoplay advances silent", async () => {
  const originalSetInterval = window.setInterval;
  const originalClearInterval = window.clearInterval;
  let autoplayTick: (() => void) | undefined;
  let el: LyraCarousel | undefined;
  window.setInterval = ((handler: TimerHandler) => {
    if (typeof handler === "function") autoplayTick = () => handler();
    return 71;
  }) as typeof window.setInterval;
  window.clearInterval = (() => {}) as typeof window.clearInterval;

  try {
    el = await carousel(html`
      <lr-carousel autoplay loop autoplay-interval="1000">
        <div>One</div>
        <div>Two</div>
      </lr-carousel>
    `);
    const sink = document.querySelector<HTMLElement>(
      `[${ANNOUNCEMENT_SINK_ATTRIBUTE}="polite"]`
    )!;
    expect(typeof autoplayTick).to.equal("function");
    autoplayTick!();
    await el.updateComplete;

    expect(el.currentSlide).to.equal(1);
    expect(sink.childElementCount).to.equal(0);
  } finally {
    el?.remove();
    window.setInterval = originalSetInterval;
    window.clearInterval = originalClearInterval;
  }
});

it("rebinds carousel globals, timers, slides, and announcements to an adopted iframe document", async () => {
  const frame = document.createElement("iframe");
  const loaded = new Promise<void>((resolve) =>
    frame.addEventListener("load", () => resolve(), { once: true })
  );
  document.body.append(frame);
  await loaded;

  const frameDocument = frame.contentDocument!;
  const frameWindow = frame.contentWindow!;
  const originalFrameMatchMedia = frameWindow.matchMedia;
  const originalFrameSetInterval = frameWindow.setInterval;
  const originalFrameClearInterval = frameWindow.clearInterval;
  const visibilityDescriptor = Object.getOwnPropertyDescriptor(
    frameDocument,
    "visibilityState"
  );
  const frameMediaQueries: string[] = [];
  let frameMediaSubscriptions = 0;
  let frameIntervalSchedules = 0;
  let frameIntervalClears = 0;
  let autoplayTick: (() => void) | undefined;
  let el: LyraCarousel | undefined;

  frameWindow.matchMedia = ((query: string) => {
    frameMediaQueries.push(query);
    return {
      matches: false,
      media: query,
      addEventListener: () => { frameMediaSubscriptions++; },
      removeEventListener: () => { frameMediaSubscriptions--; },
    } as unknown as MediaQueryList;
  }) as typeof frameWindow.matchMedia;
  frameWindow.setInterval = ((handler: TimerHandler) => {
    frameIntervalSchedules += 1;
    if (typeof handler === "function") autoplayTick = () => handler();
    return 83;
  }) as typeof frameWindow.setInterval;
  frameWindow.clearInterval = (() => {
    frameIntervalClears += 1;
  }) as typeof frameWindow.clearInterval;
  Object.defineProperty(frameDocument, "visibilityState", {
    configurable: true,
    value: "visible",
  });

  try {
    el = document.createElement("lr-carousel") as LyraCarousel;
    el.strings = { carouselSlidePosition: "Slide {index} of {total}" };
    document.body.append(el);
    await el.updateComplete;

    frameDocument.body.append(el);
    const first = frameDocument.createElement("div");
    const second = frameDocument.createElement("div");
    first.textContent = "Frame one";
    second.textContent = "Frame two";
    el.append(first, second);
    await new Promise<void>((resolve) => frameWindow.requestAnimationFrame(() => resolve()));
    await el.updateComplete;

    expect(el.slides, "iframe-realm HTML elements remain valid slides").to.equal(2);
    expect(frameMediaQueries, "reconnect reads the adopted document's media query")
      .to.include('(prefers-reduced-motion: reduce)');
    expect(frameMediaSubscriptions, 'the adopted document watches motion preference changes').to.equal(1);
    expect(
      frameDocument.querySelector(
        `[${ANNOUNCEMENT_SINK_ATTRIBUTE}="polite"]`
      ) !== null,
      "the sink moves into the adopted document"
    ).to.be.true;

    el.loop = true;
    el.autoplay = true;
    await el.updateComplete;
    expect(frameIntervalSchedules, "autoplay uses the adopted window's timer").to.equal(1);

    const schedulesBeforeVisibility = frameIntervalSchedules;
    document.dispatchEvent(new Event("visibilitychange"));
    expect(
      frameIntervalSchedules,
      "the previous document no longer controls the adopted carousel"
    ).to.equal(schedulesBeforeVisibility);
    frameDocument.dispatchEvent(new frameWindow.Event("visibilitychange"));
    expect(
      frameIntervalSchedules,
      "the adopted document's visibility event restarts autoplay"
    ).to.equal(schedulesBeforeVisibility + 1);
    expect(frameIntervalClears).to.be.greaterThan(0);

    expect(typeof autoplayTick).to.equal("function");
    autoplayTick!();
    await el.updateComplete;
    const sink = frameDocument.querySelector<HTMLElement>(
      `[${ANNOUNCEMENT_SINK_ATTRIBUTE}="polite"]`
    )!;
    expect(el.currentSlide).to.equal(1);
    expect(sink.childElementCount, "iframe autoplay stays silent").to.equal(0);

    el.previous("instant");
    await el.updateComplete;
    expect(sink.lastElementChild?.textContent).to.equal(
      "Slide 1 of 2: Frame one"
    );

    el.remove();
    expect(frameMediaSubscriptions, 'disconnect releases the adopted motion watcher').to.equal(0);
    const schedulesAfterDisconnect = frameIntervalSchedules;
    frameDocument.dispatchEvent(new frameWindow.Event("visibilitychange"));
    expect(
      frameIntervalSchedules,
      "disconnect removes the adopted document's visibility listener"
    ).to.equal(schedulesAfterDisconnect);
  } finally {
    el?.remove();
    frameWindow.matchMedia = originalFrameMatchMedia;
    frameWindow.setInterval = originalFrameSetInterval;
    frameWindow.clearInterval = originalFrameClearInterval;
    if (visibilityDescriptor) {
      Object.defineProperty(frameDocument, "visibilityState", visibilityDescriptor);
    } else {
      Reflect.deleteProperty(frameDocument, 'visibilityState');
    }
    frame.remove();
  }
});

it("localizes every default string via .strings, proving the call sites are actually wired up", async () => {
  const el = await carousel(html`
    <lr-carousel
      navigation
      pagination
      .strings=${{
        carousel: "carrousel",
        carouselLabel: "Carrousel",
        carouselSlide: "diapositive",
        carouselSlidePosition: "Diapositive {index} sur {total}",
        carouselIndicators: "Diapositives du carrousel",
        carouselGoTo: "Aller à la diapositive {index}",
        previous: "Précédent",
        next: "Suivant",
      }}
    >
      <lr-carousel-item>One</lr-carousel-item>
      <lr-carousel-item>Two</lr-carousel-item>
    </lr-carousel>
  `);
  const base = el.shadowRoot!.querySelector('[part~="base"]') as HTMLElement;
  expect(base.getAttribute("aria-roledescription")).to.equal("carrousel");
  expect(base.getAttribute("aria-label")).to.equal("Carrousel");
  expect(
    el
      .shadowRoot!.querySelector('[part~="navigation-button-previous"]')!
      .getAttribute("aria-label")
  ).to.equal("Précédent");
  expect(
    el
      .shadowRoot!.querySelector('[part~="navigation-button-next"]')!
      .getAttribute("aria-label")
  ).to.equal("Suivant");
  expect(
    el
      .shadowRoot!.querySelector('[part~="pagination"]')!
      .getAttribute("aria-label")
  ).to.equal("Diapositives du carrousel");
  expect(
    el
      .shadowRoot!.querySelector('[part~="pagination-item"]')!
      .getAttribute("aria-label")
  ).to.equal("Aller à la diapositive 1");
  const slide = el.children[0] as HTMLElement;
  expect(slide.getAttribute("aria-roledescription")).to.equal("diapositive");
  expect(slide.getAttribute("aria-label")).to.equal("Diapositive 1 sur 2");
});

it("preserves author semantics on arbitrary slides instead of replacing them with generated group names", async () => {
  const el = await carousel(html`
    <lr-carousel>
      <img
        alt="Dashboard overview"
        src="data:image/gif;base64,R0lGODlhAQABAAD/ACwAAAAAAQABAAACADs="
      />
      <a href="#details" role="navigation" aria-label="Open detailed report"
        >Report</a
      >
    </lr-carousel>
  `);
  const [image, link] = [...el.children] as [HTMLElement, HTMLElement];
  expect(image.hasAttribute("role")).to.be.false;
  expect(image.hasAttribute("aria-label")).to.be.false;
  expect(image.getAttribute("alt")).to.equal("Dashboard overview");
  expect(link.getAttribute("role")).to.equal("navigation");
  expect(link.getAttribute("aria-label")).to.equal("Open detailed report");
});

it("restores wrapper-owned inertness and slide metadata when slides are removed or the carousel disconnects", async () => {
  const el = await carousel(html`
    <lr-carousel>
      <lr-carousel-item aria-label="Author label">One</lr-carousel-item>
      <lr-carousel-item aria-hidden="false">Two</lr-carousel-item>
    </lr-carousel>
  `);
  const [first, second] = [...el.children] as [HTMLElement, HTMLElement];
  expect(second.inert).to.be.true;

  second.remove();
  el.dispatchEvent(new Event("slotchange"));
  await el.updateComplete;
  expect(second.inert).to.be.false;
  expect(second.getAttribute("aria-hidden")).to.equal("false");

  const parent = el.parentElement!;
  el.remove();
  expect(first.inert).to.be.false;
  expect(first.getAttribute("aria-label")).to.equal("Author label");
  parent.append(el);
});

it("reapplies slide inertness after disconnect and reconnect", async () => {
  const el = await carousel(html`
    <lr-carousel>
      <lr-carousel-item>One</lr-carousel-item>
      <lr-carousel-item>Two</lr-carousel-item>
    </lr-carousel>
  `);
  const [first, second] = [...el.children] as [HTMLElement, HTMLElement];
  const parent = el.parentElement!;
  expect(second.inert).to.be.true;

  el.remove();
  expect(first.inert).to.be.false;
  expect(second.inert).to.be.false;
  parent.append(el);
  await el.updateComplete;
  await new Promise<void>((resolve) => queueMicrotask(resolve));

  expect(first.inert).to.be.false;
  expect(second.inert).to.be.true;
  expect(second.getAttribute("aria-hidden")).to.equal("true");
});

it("preserves an author's own inert slide across the carousel's own inert bookkeeping", async () => {
  const el = await carousel(html`
    <lr-carousel>
      <lr-carousel-item inert>One</lr-carousel-item>
      <lr-carousel-item>Two</lr-carousel-item>
    </lr-carousel>
  `);
  const [first] = [...el.children] as [HTMLElement, HTMLElement];
  expect(first.inert, "the active slide keeps the author's own inert").to.be.true;

  const parent = el.parentElement!;
  el.remove();
  expect(first.inert, "disconnect restores the author value, not `false`").to.be.true;
  parent.append(el);
});

it("refreshes generated carousel-item metadata after a live strings change", async () => {
  const el = await carousel(html`
    <lr-carousel>
      <lr-carousel-item>One</lr-carousel-item>
      <lr-carousel-item>Two</lr-carousel-item>
    </lr-carousel>
  `);
  const first = el.children[0] as HTMLElement;
  expect(first.getAttribute("aria-label")).to.equal("Slide 1 of 2");
  el.strings = { carouselSlidePosition: "Page {index}/{total}" };
  await el.updateComplete;
  expect(first.getAttribute("aria-label")).to.equal("Page 1/2");
});

it("retains late carousel-item semantics and falls back after author removal", async () => {
  const el = await carousel(html`
    <lr-carousel>
      <lr-carousel-item>One</lr-carousel-item>
      <lr-carousel-item>Two</lr-carousel-item>
    </lr-carousel>
  `);
  const second = el.children[1] as HTMLElement;
  const sink = document.querySelector<HTMLElement>(
    `[${ANNOUNCEMENT_SINK_ATTRIBUTE}="polite"]`
  )!;

  second.setAttribute("role", "article");
  second.setAttribute("aria-label", "Late author name");
  second.setAttribute("aria-roledescription", "report");
  el.strings = { carouselSlidePosition: "Page {index}/{total}" };
  await el.updateComplete;

  expect(second.getAttribute("role")).to.equal("article");
  expect(second.getAttribute("aria-label")).to.equal("Late author name");
  expect(second.getAttribute("aria-roledescription")).to.equal("report");

  el.next("instant");
  await el.updateComplete;
  expect(sink.lastElementChild?.textContent).to.equal("Late author name");

  second.setAttribute("aria-label", "");
  second.setAttribute("aria-roledescription", "chapter");
  el.strings = { carouselSlidePosition: "Position {index} of {total}" };
  await el.updateComplete;
  expect(second.getAttribute("aria-label")).to.equal("");
  expect(second.getAttribute("aria-roledescription")).to.equal("chapter");

  second.removeAttribute("role");
  second.removeAttribute("aria-label");
  second.removeAttribute("aria-roledescription");
  el.strings = { carouselSlidePosition: "Slide {index} / {total}" };
  await el.updateComplete;
  expect(second.getAttribute("role")).to.equal("group");
  expect(second.getAttribute("aria-label")).to.equal("Slide 2 / 2");
  expect(second.getAttribute("aria-roledescription")).to.equal("slide");
});

it("retains late arbitrary-slide semantics and their later removal", async () => {
  const el = await carousel(html`
    <lr-carousel>
      <div>One</div>
      <section>Two</section>
    </lr-carousel>
  `);
  const second = el.children[1] as HTMLElement;

  second.setAttribute("role", "region");
  second.setAttribute("aria-label", "Late arbitrary name");
  second.setAttribute("aria-roledescription", "report");
  el.strings = { carouselSlidePosition: "Page {index}/{total}" };
  await el.updateComplete;
  expect(second.getAttribute("role")).to.equal("region");
  expect(second.getAttribute("aria-label")).to.equal("Late arbitrary name");
  expect(second.getAttribute("aria-roledescription")).to.equal("report");

  second.removeAttribute("role");
  second.removeAttribute("aria-label");
  second.removeAttribute("aria-roledescription");
  el.strings = { carouselSlidePosition: "Slide {index} / {total}" };
  await el.updateComplete;
  expect(second.getAttribute("role")).to.equal(null);
  expect(second.getAttribute("aria-label")).to.equal(null);
  expect(second.getAttribute("aria-roledescription")).to.equal(null);
});

it("retains late off-page visibility metadata through activation and disconnect", async () => {
  const el = await carousel(html`
    <lr-carousel>
      <lr-carousel-item>One</lr-carousel-item>
      <lr-carousel-item>Two</lr-carousel-item>
    </lr-carousel>
  `);
  const second = el.children[1] as HTMLElement;

  second.hidden = true;
  second.inert = false;
  second.setAttribute("aria-hidden", "false");
  el.strings = { carouselSlidePosition: "Page {index}/{total}" };
  await el.updateComplete;
  expect(second.hidden).to.be.true;
  expect(second.inert).to.be.false;
  expect(second.getAttribute("aria-hidden")).to.equal("false");

  el.currentSlide = 1;
  await el.updateComplete;
  expect(second.hidden).to.be.true;
  expect(second.inert).to.be.false;
  expect(second.getAttribute("aria-hidden")).to.equal("false");

  el.remove();
  expect(second.hidden).to.be.true;
  expect(second.inert).to.be.false;
  expect(second.getAttribute("aria-hidden")).to.equal("false");
});

it("adopts author slide state changed immediately before disconnect", async () => {
  const el = await carousel(html`
    <lr-carousel>
      <lr-carousel-item>One</lr-carousel-item>
      <lr-carousel-item>Two</lr-carousel-item>
    </lr-carousel>
  `);
  const second = el.children[1] as HTMLElement;

  second.hidden = true;
  second.inert = false;
  second.setAttribute("role", "article");
  second.setAttribute("aria-label", "Late disconnect name");
  second.setAttribute("aria-roledescription", "report");
  second.setAttribute("aria-hidden", "false");
  el.remove();

  expect(second.hidden).to.be.true;
  expect(second.inert).to.be.false;
  expect(second.getAttribute("role")).to.equal("article");
  expect(second.getAttribute("aria-label")).to.equal("Late disconnect name");
  expect(second.getAttribute("aria-roledescription")).to.equal("report");
  expect(second.getAttribute("aria-hidden")).to.equal("false");
});

it("formats generated slide indices with the effective locale", async () => {
  // Reset warning deduplication so every attempt detects locale fallback.
  type LitWarningGlobal = { litIssuedWarnings?: Set<string> };
  const warningsGlobal = globalThis as LitWarningGlobal;
  const hadWarningsSignal = "litIssuedWarnings" in warningsGlobal;
  const previousWarningsSignal = warningsGlobal.litIssuedWarnings;
  const originalWarn = console.warn;
  const calls: unknown[][] = [];
  warningsGlobal.litIssuedWarnings = new Set<string>();
  console.warn = (...args: unknown[]) => calls.push(args);
  let el: LyraCarousel;
  try {
    el = await carousel(html`
      <lr-carousel locale="ar-EG" pagination .strings=${{ carouselViewport: 'الشرائح' }}>
        <lr-carousel-item>One</lr-carousel-item>
        <lr-carousel-item>Two</lr-carousel-item>
      </lr-carousel>
    `);
  } finally {
    console.warn = originalWarn;
    if (hadWarningsSignal) warningsGlobal.litIssuedWarnings = previousWarningsSignal;
    else delete warningsGlobal.litIssuedWarnings;
  }
  expect(
    calls
      .flat()
      .map(String)
      .some((message) => message.includes("message registered for locale"))
  ).to.be.false;
  const formattedOne = new Intl.NumberFormat("ar-EG").format(1);
  expect((el.children[0] as HTMLElement).getAttribute("aria-label")).to.include(
    formattedOne
  );
  expect(
    el
      .shadowRoot!.querySelector('[part~="pagination-item"]')!
      .getAttribute("aria-label")
  ).to.include(formattedOne);
});

it("is accessible and supports a consumer supplied accessible label", async () => {
  const el = await carousel(html`
    <lr-carousel aria-label="Product screenshots">
      <img
        alt="First screenshot"
        src="data:image/gif;base64,R0lGODlhAQABAAD/ACwAAAAAAQABAAACADs="
      />
      <img
        alt="Second screenshot"
        src="data:image/gif;base64,R0lGODlhAQABAAD/ACwAAAAAAQABAAACADs="
      />
    </lr-carousel>
  `);
  expect(
    el.shadowRoot!.querySelector('[part~="base"]')!.getAttribute("aria-label")
  ).to.equal("Product screenshots");
  await expect(el).to.be.accessible();
});

it("keeps an explicitly empty host aria-label distinct from an omitted one", async () => {
  const omitted = await carousel(html`
    <lr-carousel>
      <div>One</div>
      <div>Two</div>
    </lr-carousel>
  `);
  expect(
    omitted.shadowRoot!.querySelector('[part~="base"]')!.getAttribute("aria-label")
  ).to.equal("Carousel");

  const explicitEmpty = await carousel(html`
    <lr-carousel aria-label="">
      <div>One</div>
      <div>Two</div>
    </lr-carousel>
  `);
  expect(
    explicitEmpty.shadowRoot!.querySelector('[part~="base"]')!.getAttribute("aria-label")
  ).to.equal("");
});

it("keeps an explicitly empty host aria-label on the region but never leaves the focusable viewport unnamed", async () => {
  const el = await carousel(html`
    <lr-carousel aria-label="" accessible-label="Fallback name">
      <div>One</div>
      <div>Two</div>
    </lr-carousel>
  `);
  const base = el.shadowRoot!.querySelector('[part~="base"]') as HTMLElement;
  const viewport = el.shadowRoot!.querySelector(
    '[part~="scroll-container"]'
  ) as HTMLElement;
  expect(base.getAttribute("aria-label")).to.equal("");
  expect(viewport.getAttribute('aria-label')).to.equal('Slides');
});

it('gives the focusable slides viewport a distinct localized name', async () => {
  const el = await carousel(html`
    <lr-carousel>
      <div>Slide one</div>
      <div>Slide two</div>
    </lr-carousel>
  `);
  const viewport = el.shadowRoot!.querySelector(
    '[part~="scroll-container"]'
  ) as HTMLElement;
  expect(viewport.getAttribute("tabindex")).to.equal("0");
  expect(viewport.getAttribute("role")).to.equal("group");
  const region = el.shadowRoot!.querySelector('[role="region"]')!;
  expect(region.getAttribute('aria-label')).to.equal('Carousel');
  expect(viewport.getAttribute('aria-label')).to.equal('Slides');

  el.setAttribute("aria-label", "Product screenshots");
  await el.updateComplete;
  expect(region.getAttribute('aria-label')).to.equal('Product screenshots');
  expect(viewport.getAttribute('aria-label')).to.equal('Slides');

  el.setAttribute('aria-label', '');
  el.strings = { carouselViewport: 'Diapositives' };
  await el.updateComplete;
  expect(region.getAttribute('aria-label')).to.equal('');
  expect(viewport.getAttribute('aria-label')).to.equal('Diapositives');
});

it("outlines the keyboard-focusable viewport on :hover and recolors a pagination dot", async () => {
  const el = await carousel(html`
    <lr-carousel pagination>
      <div>One</div>
      <div>Two</div>
    </lr-carousel>
  `);
  const viewport = el.shadowRoot!.querySelector<HTMLElement>('[part~="scroll-container"]')!;
  const item = el.shadowRoot!.querySelectorAll<HTMLElement>('[part~="pagination-item"]')[1]!;
  const dot = item.querySelector<HTMLElement>('[part="indicator-dot"]')!;
  try {
    expect(getComputedStyle(viewport).outlineStyle).to.equal('none');
    await hoverUntilMatched(viewport, 'the carousel viewport never matched :hover');
    await waitUntil(
      () => getComputedStyle(viewport).outlineStyle === 'solid' && Number.parseFloat(getComputedStyle(viewport).outlineWidth) > 0,
      'the viewport hover outline never rendered'
    );
    const restDot = getComputedStyle(dot).backgroundColor;
    await hoverUntilMatched(item, 'the pagination item never matched :hover');
    await waitUntil(
      () => getComputedStyle(dot).backgroundColor !== restDot,
      'the pagination dot did not recolor on :hover'
    );
  } finally {
    await resetMouse();
  }
});

it("reacts to prefers-reduced-motion changing after mount", async () => {
  // The stub above deliberately no-ops addEventListener; this one captures the listener so the
  // preference can actually flip while the component is live, which is the only way to reach the
  // change handler (the media query itself can't be driven from inside the test page).
  const originalMatchMedia = window.matchMedia;
  const listeners = new Set<(e: MediaQueryListEvent) => void>();
  let matches = false;
  window.matchMedia = ((query: string) => ({
    get matches() {
      return query === "(prefers-reduced-motion: reduce)" ? matches : false;
    },
    media: query,
    addEventListener: (_t: string, fn: (e: MediaQueryListEvent) => void) => listeners.add(fn),
    removeEventListener: (_t: string, fn: (e: MediaQueryListEvent) => void) => listeners.delete(fn),
  })) as unknown as typeof window.matchMedia;

  try {
    const el = await carousel(html`
      <lr-carousel autoplay autoplay-interval="1000">
        <div>One</div>
        <div>Two</div>
        <div>Three</div>
      </lr-carousel>
    `);
    expect((el as any).reduceMotion).to.be.false;
    expect((el as any).timer, "autoplay is running while motion is allowed").to.not.be.undefined;

    matches = true;
    for (const fn of [...listeners]) fn({ matches: true } as MediaQueryListEvent);
    await el.updateComplete;
    expect((el as any).reduceMotion).to.be.true;
    expect((el as any).timer, "turning the preference on stops autoplay").to.be.undefined;

    matches = false;
    for (const fn of [...listeners]) fn({ matches: false } as MediaQueryListEvent);
    await el.updateComplete;
    expect((el as any).reduceMotion).to.be.false;
    expect((el as any).timer, "turning it back off resumes autoplay").to.not.be.undefined;
  } finally {
    window.matchMedia = originalMatchMedia;
  }
});

it("exposes slides as a readonly live composition count", async () => {
  const el = await carousel();
  const descriptor = Object.getOwnPropertyDescriptor(
    Object.getPrototypeOf(el),
    'slides',
  );
  expect(typeof descriptor?.get).to.equal('function');
  expect(descriptor?.set === undefined).to.equal(true);
  expect(el.slides).to.equal(3);

  el.append(document.createElement('div'));
  await waitUntil(() => el.slides === 4, 'the appended slide was never counted');
  await el.updateComplete;
  expect(el.slides).to.equal(4);
  el.lastElementChild!.remove();
  await waitUntil(() => el.slides === 3, 'the removed slide was never dropped');
  await el.updateComplete;
  expect(el.slides).to.equal(3);
});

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
  await waitUntil(() => (el as unknown as { timer?: number }).timer !== undefined, 'blurring never resumed autoplay');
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

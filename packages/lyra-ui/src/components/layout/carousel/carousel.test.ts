import { resolvedInShadow } from '../../../../test/shadow-style.js';
import { expectStaleAttribute } from '../../../../test/expected-stale-attributes.js';
import { expect, fixture, html, nextFrame, oneEvent, waitUntil } from '@open-wc/testing';
import '../../lr-carousel.js';
import '../../lr-carousel-item.js';
import type { LyraCarousel } from '../../lr-carousel.js';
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

it('reads viewport direction only for alignment when mounting without a loop', async () => {
  const host = await fixture<HTMLElement>(html`<div></div>`);
  const el = document.createElement('lr-carousel');
  el.dir = 'rtl';
  el.navigation = true;
  el.pagination = true;
  for (let index = 0; index < 6; index++) el.append(document.createElement('lr-carousel-item'));
  const original = window.getComputedStyle;
  let reads = 0;
  window.getComputedStyle = function (element, pseudo) {
    if (element.getRootNode() === el.shadowRoot && element.matches('[part~="scroll-container"]')) reads++;
    return original.call(window, element, pseudo);
  };
  try {
    host.append(el);
    await el.updateComplete;
    await el.updateComplete;
  } finally {
    window.getComputedStyle = original;
  }
  expect(el.shadowRoot!.querySelectorAll('[part~="pagination-item"]').length).to.equal(6);
  expect(reads).to.equal(1);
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

it('repairs post-mount invalid or blank current-slide attributes when the slide index does not change', async () => {
  const el = await carousel(html`
    <lr-carousel>
      <div>One</div>
      <div>Two</div>
    </lr-carousel>
  `);
  expect(el.currentSlide).to.equal(0);
  expect(el.getAttribute('current-slide')).to.equal('0');

  for (const raw of ['bogus', 'NaN', '', '0.9']) {
    el.setAttribute('current-slide', raw);
    await el.updateComplete;
    expect(el.currentSlide).to.equal(0);
    expect(el.getAttribute('current-slide')).to.equal('0');
  }
});

it('paints a forced-colors hover outline on navigation controls', async () => {
  const { setForcedColors } = await import('../../../../test/wtr-media.js');
  const { hoverUntilMatched, resetMouse } = await import('../../../../test/wtr-mouse.js');
  const el = await carousel(html`
    <lr-carousel navigation pagination>
      <div>One</div>
      <div>Two</div>
    </lr-carousel>
  `);
  const next = el.shadowRoot!.querySelector<HTMLButtonElement>('[part~="navigation-button-next"]')!;
  await setForcedColors('active');
  try {
    await hoverUntilMatched(next, 'carousel next button hover');
    expect(getComputedStyle(next).outlineStyle).to.equal('solid');
  } finally {
    await resetMouse();
    await setForcedColors('none');
  }
});

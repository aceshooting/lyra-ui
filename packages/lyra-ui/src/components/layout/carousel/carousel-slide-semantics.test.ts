import { expectStaleAttribute } from '../../../../test/expected-stale-attributes.js';
import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import '../../lr-carousel.js';
import '../../lr-carousel-item.js';
import type { LyraCarousel } from '../../lr-carousel.js';
import { ANNOUNCEMENT_SINK_ATTRIBUTE } from '../../../internal/announcer.js';
import { hoverUntilMatched, resetMouse } from '../../../../test/wtr-mouse.js';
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

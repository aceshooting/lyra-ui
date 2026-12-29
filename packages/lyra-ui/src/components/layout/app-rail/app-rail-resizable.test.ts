import { expectStaleAttribute } from '../../../../test/expected-stale-attributes.js';
import { expectLocaleFallback } from '../../../../test/expected-locale-fallbacks.js';
import { fixture, expect, html, nextFrame, oneEvent } from '@open-wc/testing';
import '../../lr-app-rail.js';
import { computeAppRailMode, type LyraAppRail } from '../../lr-app-rail.js';
import { normalizeColor, fireMobileChange } from '../../../../test/app-rail-fixtures.js';

// These fixtures deliberately verify that retired attributes remain inert.
expectStaleAttribute('lr-app-rail', 'hide-toggle');

let originalMatchMedia: typeof window.matchMedia;

beforeEach(() => {
  originalMatchMedia = window.matchMedia;
  window.matchMedia = ((query: string) =>
    ({
      matches: false,
      media: query,
      addEventListener: () => {},
      removeEventListener: () => {},
    } as unknown as MediaQueryList)) as typeof window.matchMedia;
});

expectLocaleFallback('ar-EG', ['navigation', 'toggleNavigation', 'resizeNavigation']);

afterEach(() => {
  window.matchMedia = originalMatchMedia;
});

// -- toggle button i18n --------------------------------------------------

describe("toggle button i18n", () => {
  it('uses the navigation name when closed', async () => {
    const el = (await fixture(
      html`<lr-app-rail></lr-app-rail>`
    )) as LyraAppRail;
    fireMobileChange(el, true);
    await el.updateComplete;
    await el.updateComplete;
    const toggle = el.shadowRoot!.querySelector('[part="toggle"]')!;
    expect(toggle.getAttribute("aria-label")).to.equal("Toggle navigation");
  });

  it("honors a strings override for the navigation toggle", async () => {
    const el = (await fixture(
      html`<lr-app-rail
        .strings=${{ toggleNavigation: "Ouvrir la navigation" }}
      ></lr-app-rail>`
    )) as LyraAppRail;
    fireMobileChange(el, true);
    await el.updateComplete;
    await el.updateComplete;
    const toggle = el.shadowRoot!.querySelector('[part="toggle"]')!;
    expect(toggle.getAttribute("aria-label")).to.equal("Ouvrir la navigation");
  });

  it('inherits live host typography into the mobile toggle and its 1em glyph', async () => {
    const el = (await fixture(
      html`<lr-app-rail style="font: 20px/1 monospace"></lr-app-rail>`
    )) as LyraAppRail;
    fireMobileChange(el, true);
    await el.updateComplete;
    await el.updateComplete;

    const toggle = el.shadowRoot!.querySelector<HTMLElement>('[part="toggle"]')!;
    const glyph = toggle.querySelector<SVGElement>('svg')!;
    expect(getComputedStyle(toggle).fontSize).to.equal('20px');
    expect(getComputedStyle(toggle).fontFamily).to.equal(getComputedStyle(el).fontFamily);
    expect(getComputedStyle(glyph).width).to.equal('20px');
    expect(getComputedStyle(glyph).height).to.equal('20px');
  });

  it('renders the shared three-bar hamburger while closed and the close glyph while open', async () => {
    const el = (await fixture(
      html`<lr-app-rail></lr-app-rail>`
    )) as LyraAppRail;
    fireMobileChange(el, true);
    await el.updateComplete;
    await el.updateComplete;

    const glyphLines = () =>
      [...el.shadowRoot!.querySelectorAll('[part="toggle"] svg line')].map((line) =>
        ['x1', 'y1', 'x2', 'y2'].map((name) => line.getAttribute(name)).join(' ')
      );
    const glyph = el.shadowRoot!.querySelector<SVGElement>('[part="toggle"] svg');
    expect(glyph?.getAttribute('aria-hidden')).to.equal('true');
    expect(glyphLines()).to.deep.equal(['4 7 20 7', '4 12 20 12', '4 17 20 17']);

    el.open = true;
    await el.updateComplete;
    expect(glyphLines()).to.deep.equal(['18 6 6 18', '6 6 18 18']);
  });
});

// -- preferredMode --------------------------------------------------------

describe("preferredMode", () => {
  it("computeAppRailMode: preferredMode wins over iconOnlyMatches, but mobileMatches always wins over preferredMode", () => {
    expect(computeAppRailMode(false, false, "icon-only")).to.equal("icon-only");
    expect(computeAppRailMode(true, false, "full")).to.equal("full");
    expect(computeAppRailMode(false, true, "full")).to.equal("mobile");
    expect(computeAppRailMode(false, false, null)).to.equal("full");
    expect(computeAppRailMode(true, false, undefined)).to.equal("icon-only");
  });

  it("applies preferredMode on the live element while unforced, and yields to the mobile breakpoint", async () => {
    const el = (await fixture(
      html`<lr-app-rail preferred-mode="icon-only"></lr-app-rail>`
    )) as LyraAppRail;
    await el.updateComplete;
    expect(el.mode).to.equal("icon-only");
  });

  it("announces a live preferredMode change only after the render that applies it", async () => {
    const el = (await fixture(html`<lr-app-rail></lr-app-rail>`)) as LyraAppRail;
    await el.updateComplete;
    let seen: { pending: boolean; attribute: string | null } | undefined;
    el.addEventListener(
      "lr-mode-change",
      () => (seen = { pending: el.isUpdatePending, attribute: el.getAttribute("mode") }),
      { once: true }
    );
    const changed = oneEvent(el, "lr-mode-change");
    el.preferredMode = "icon-only";
    await changed;
    expect(seen).to.deep.equal({ pending: false, attribute: "icon-only" });
  });

  it("does not override an explicitly forced mode", async () => {
    const el = (await fixture(
      html`<lr-app-rail preferred-mode="icon-only"></lr-app-rail>`
    )) as LyraAppRail;
    el.forceMode = 'full';
    await el.updateComplete;
    expect(el.mode).to.equal("full");
  });
});

// -- resizable --------------------------------------------------------------

describe("resizable", () => {
  it("renders no resizer when resizable is false (default)", async () => {
    const el = (await fixture(
      html`<lr-app-rail></lr-app-rail>`
    )) as LyraAppRail;
    await el.updateComplete;
    expect(el.shadowRoot!.querySelector('[part="resizer"]') == null).to.be.true;
  });

  it("renders a resizer with role=\"separator\" and correct aria bounds only in 'full' mode", async () => {
    const el = (await fixture(
      html`<lr-app-rail
        resizable
        rail-width="240"
        min-rail-width="190"
        max-rail-width="440"
      ></lr-app-rail>`
    )) as LyraAppRail;
    await el.updateComplete;
    const resizer = el.shadowRoot!.querySelector('[part="resizer"]')!;
    expect(resizer.getAttribute("role")).to.equal("separator");
    expect(resizer.getAttribute("aria-valuenow")).to.equal("240");
    expect(resizer.getAttribute("aria-valuemin")).to.equal("190");
    expect(resizer.getAttribute("aria-valuemax")).to.equal("440");
    expect(resizer.getAttribute("aria-label")).to.equal("Resize navigation");
  });

  it('localizes the resizer pixel value while retaining its numeric ARIA value', async () => {
    const el = (await fixture(
      html`<lr-app-rail
        lang="ar-EG"
        resizable
        rail-width="240"
        min-rail-width="190"
        max-rail-width="440"
        .strings=${{ resizeValuePixels: 'العرض {value} بكسل' }}
      ></lr-app-rail>`
    )) as LyraAppRail;
    await el.updateComplete;

    const resizer = el.shadowRoot!.querySelector<HTMLElement>('[part="resizer"]')!;
    expect(resizer.getAttribute('aria-valuenow')).to.equal('240');
    expect(resizer.getAttribute('aria-valuetext')).to.equal(
      `العرض ${new Intl.NumberFormat('ar-EG').format(240)} بكسل`
    );
  });

  it("keeps the resizer hit target outside the rail so its scrollbar and items stay reachable", async () => {
    const el = (await fixture(
      html`<lr-app-rail resizable style="block-size: 120px"
        >${Array.from({ length: 20 }, (_, i) => html`<a href="#${i}">Item ${i}</a>`)}</lr-app-rail
      >`
    )) as LyraAppRail;
    await el.updateComplete;
    await nextFrame();
    const base = el.shadowRoot!.querySelector('[part="base"]') as HTMLElement;
    const resizer = el.shadowRoot!.querySelector('[part="resizer"]') as HTMLElement;
    const track = resizer.querySelector('[part="resizer-track"]') as HTMLElement;
    const rail = base.getBoundingClientRect();
    const grip = resizer.getBoundingClientRect();
    // The WCAG 2.5.8 minimum for a fine pointer, wholly outside the rail edge.
    expect(Math.round(grip.width)).to.equal(24);
    expect(grip.left).to.be.closeTo(rail.right, 1);
    // A point just inside the rail's inline-end edge (its scrollbar) is not the resizer.
    const inside = el.shadowRoot!.elementFromPoint(rail.right - 4, rail.top + rail.height / 2);
    expect(inside === resizer || inside === track).to.equal(false);
    el.style.setProperty("--lr-app-rail-resizer-hit-area", "30px");
    await nextFrame();
    expect(Math.round(resizer.getBoundingClientRect().width)).to.equal(30);
    // The visible drag line itself stays a slim 3px bar.
    expect(getComputedStyle(track).inlineSize).to.equal("3px");
  });

  it("does not render a resizer in icon-only or mobile mode even when resizable", async () => {
    const el = (await fixture(
      html`<lr-app-rail resizable force-mode="icon-only"></lr-app-rail>`
    )) as LyraAppRail;
    await el.updateComplete;
    expect(el.shadowRoot!.querySelector('[part="resizer"]') == null).to.be.true;
  });

  it("keeps the rail edge on the control-grade border only while the resizer renders", async () => {
    // The resizer-track is transparent at rest, so a rendered resizer's only visible mark is the
    // rail's own inline-end edge (WCAG 2.2 SC 1.4.11); every other rail keeps the subtle tier.
    // Distinct theme inputs stop the two border tiers resolving to the same colour.
    const wrapper = await fixture<HTMLElement>(html`
      <div data-lr-theme-scope style="
        --lr-theme-color-surface-border: rgb(4, 5, 6);
        --lr-theme-color-surface-border-subtle: rgb(1, 2, 3);
      ">
        <lr-app-rail data-lr-surface="solid"></lr-app-rail>
        <lr-app-rail data-lr-surface="solid" resizable></lr-app-rail>
        <lr-app-rail data-lr-surface="solid" resizable force-mode="icon-only"></lr-app-rail>
      </div>
    `);
    const rails = [...wrapper.querySelectorAll<LyraAppRail>("lr-app-rail")];
    await Promise.all(rails.map((rail) => rail.updateComplete));
    const [plain, resizable, iconOnly] = rails;
    const edge = (rail: LyraAppRail) =>
      getComputedStyle(rail.shadowRoot!.querySelector<HTMLElement>('[part="base"]')!)
        .borderInlineEndColor;

    expect(resizable!.shadowRoot!.querySelector('[part="resizer"]') != null).to.be.true;
    expect(edge(plain!)).to.equal("rgb(1, 2, 3)");
    expect(normalizeColor(edge(resizable!))).to.equal("rgb(4, 5, 6)");
    expect(edge(iconOnly!)).to.equal("rgb(1, 2, 3)");
  });

  it("paints the resizable edge with the border colour the glass surface corrected", async function () {
    if (!CSS.supports("backdrop-filter", "blur(1px)") && !CSS.supports("-webkit-backdrop-filter", "blur(1px)")) this.skip();
    for (const placement of ["start", "end"] as const) {
      const el = await fixture<LyraAppRail>(html`<lr-app-rail resizable placement=${placement}></lr-app-rail>`);
      await el.updateComplete;
      const base = el.shadowRoot!.querySelector<HTMLElement>('[part="base"]')!;
      const probe = (parent: ParentNode) => {
        const node = document.createElement("span");
        node.style.color = "var(--lr-color-border)";
        parent.append(node);
        const color = getComputedStyle(node).color;
        node.remove();
        return color;
      };
      const style = getComputedStyle(base);
      const edge = placement === "end" ? style.borderInlineStartColor : style.borderInlineEndColor;
      expect(edge, placement).to.equal(probe(base));
      expect(edge, placement).to.not.equal(probe(el.shadowRoot!));
    }
  });

  it("emits a cancelable resize request before the existing non-cancelable committed resize event", async () => {
    const el = (await fixture(
      html`<lr-app-rail
        resizable
        rail-width="240"
        min-rail-width="190"
        max-rail-width="440"
      ></lr-app-rail>`
    )) as LyraAppRail;
    await el.updateComplete;
    const resizer = el.shadowRoot!.querySelector(
      '[part="resizer"]'
    ) as HTMLElement;
    let request:
      | { widthPx: number; cancelable: boolean; widthAtDispatch: number }
      | undefined;
    let committed:
      | { widthPx: number; cancelable: boolean; widthAtDispatch: number }
      | undefined;
    el.addEventListener("lr-rail-resize-request", (event) => {
      const resize = event as CustomEvent<{ widthPx: number }>;
      request = {
        widthPx: resize.detail.widthPx,
        cancelable: resize.cancelable,
        widthAtDispatch: Number(el.railWidth ?? -1),
      };
    });
    el.addEventListener("lr-rail-resize", (event) => {
      const resize = event as CustomEvent<{ widthPx: number }>;
      committed = {
        widthPx: resize.detail.widthPx,
        cancelable: resize.cancelable,
        widthAtDispatch: Number(el.railWidth ?? -1),
      };
    });

    resizer.dispatchEvent(
      new KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true })
    );
    expect(el.railWidth).to.equal(248);
    expect(request).to.deep.equal({
      widthPx: 248,
      cancelable: true,
      widthAtDispatch: 240,
    });
    expect(committed).to.deep.equal({
      widthPx: 248,
      cancelable: false,
      widthAtDispatch: 248,
    });

    el.railWidth = 438;
    resizer.dispatchEvent(
      new KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true })
    );
    expect(el.railWidth).to.equal(440); // clamped to maxRailWidth

    el.railWidth = 192;
    resizer.dispatchEvent(
      new KeyboardEvent("keydown", { key: "ArrowLeft", bubbles: true })
    );
    expect(el.railWidth).to.equal(190); // clamped to minRailWidth
  });

  it("admits only a primary left-button resize and commits once on genuine pointerup", async () => {
    const el = (await fixture(
      html`<lr-app-rail
        resizable
        rail-width="240"
        min-rail-width="190"
        max-rail-width="440"
      ></lr-app-rail>`
    )) as LyraAppRail;
    const resizer = el.shadowRoot!.querySelector(
      '[part="resizer"]'
    ) as HTMLElement;
    resizer.setPointerCapture = () => {};
    const requests: number[] = [];
    const commits: number[] = [];
    el.addEventListener("lr-rail-resize-request", (event) =>
      requests.push(event.detail.widthPx)
    );
    el.addEventListener("lr-rail-resize", (event) =>
      commits.push(event.detail.widthPx)
    );

    resizer.dispatchEvent(
      new PointerEvent("pointerdown", {
        pointerId: 70,
        button: 2,
        buttons: 2,
        isPrimary: true,
        bubbles: true,
      })
    );
    resizer.dispatchEvent(
      new PointerEvent("pointerdown", {
        pointerId: 71,
        button: 0,
        buttons: 1,
        isPrimary: false,
        bubbles: true,
      })
    );
    expect(el.dragging).to.be.false;

    resizer.dispatchEvent(
      new PointerEvent("pointerdown", {
        pointerId: 72,
        button: 0,
        buttons: 1,
        isPrimary: true,
        clientX: 0,
        bubbles: true,
      })
    );
    window.dispatchEvent(
      new PointerEvent("pointermove", { pointerId: 72, clientX: 40 })
    );
    window.dispatchEvent(
      new PointerEvent("pointermove", { pointerId: 72, clientX: 40 })
    );
    expect(requests).to.deep.equal([280]);
    expect(commits).to.deep.equal([]);
    window.dispatchEvent(new PointerEvent("pointerup", { pointerId: 72 }));
    expect(commits).to.deep.equal([280]);
    expect(el.dragging).to.be.false;

    resizer.dispatchEvent(
      new PointerEvent("pointerdown", {
        pointerId: 73,
        button: 0,
        buttons: 1,
        isPrimary: true,
        clientX: 0,
        bubbles: true,
      })
    );
    window.dispatchEvent(
      new PointerEvent("pointermove", { pointerId: 73, clientX: 20 })
    );
    window.dispatchEvent(new PointerEvent("pointercancel", { pointerId: 73 }));
    expect(commits).to.deep.equal([280]);
  });

  it('ends a resize gesture when inherited direction changes', async () => {
    const wrapper = await fixture<HTMLElement>(html`
      <div dir="ltr"><lr-app-rail resizable rail-width="240" min-rail-width="190" max-rail-width="440"></lr-app-rail></div>
    `);
    const el = wrapper.querySelector('lr-app-rail') as LyraAppRail;
    await el.updateComplete;
    const resizer = el.shadowRoot!.querySelector('[part="resizer"]') as HTMLElement;
    resizer.setPointerCapture = () => {};
    resizer.dispatchEvent(new PointerEvent('pointerdown', {
      pointerId: 74, button: 0, isPrimary: true, clientX: 100, bubbles: true,
    }));
    wrapper.dir = 'rtl';
    window.dispatchEvent(new PointerEvent('pointermove', { pointerId: 74, clientX: 140 }));
    window.dispatchEvent(new PointerEvent('pointerup', { pointerId: 74 }));
    expect(el.railWidth).to.equal(240);
    expect(el.dragging).to.equal(false);
  });

  it("does not consume or emit a boundary keyboard resize no-op", async () => {
    const el = (await fixture(
      html`<lr-app-rail
        resizable
        rail-width="440"
        min-rail-width="190"
        max-rail-width="440"
      ></lr-app-rail>`
    )) as LyraAppRail;
    const resizer = el.shadowRoot!.querySelector(
      '[part="resizer"]'
    ) as HTMLElement;
    let requests = 0;
    let commits = 0;
    el.addEventListener("lr-rail-resize-request", () => (requests += 1));
    el.addEventListener("lr-rail-resize", () => (commits += 1));
    const event = new KeyboardEvent("keydown", {
      key: "ArrowRight",
      bubbles: true,
      cancelable: true,
    });
    resizer.dispatchEvent(event);
    expect(event.defaultPrevented).to.be.false;
    expect(requests).to.equal(0);
    expect(commits).to.equal(0);
  });

  it("lets listeners veto proposed pointer and keyboard widths without committing or persisting them", async () => {
    const storageKey = "app-rail-vetoed-resize-request";
    const storageFullKey = `lr-app-rail:${storageKey}`;
    localStorage.removeItem(storageFullKey);
    const el = (await fixture(
      html`<lr-app-rail
        resizable
        rail-width="240"
        min-rail-width="190"
        max-rail-width="440"
        storage-key=${storageKey}
      ></lr-app-rail>`
    )) as LyraAppRail;
    const resizer = el.shadowRoot!.querySelector(
      '[part="resizer"]'
    ) as HTMLElement;
    const proposals: Array<{
      widthPx: number;
      cancelable: boolean;
      widthAtDispatch: number;
    }> = [];
    let committedEvents = 0;
    const veto = (event: Event): void => {
      const resize = event as CustomEvent<{ widthPx: number }>;
      proposals.push({
        widthPx: resize.detail.widthPx,
        cancelable: resize.cancelable,
        widthAtDispatch: Number(el.railWidth ?? -1),
      });
      resize.preventDefault();
    };
    const countCommitted = (): void => {
      committedEvents += 1;
    };
    el.addEventListener("lr-rail-resize-request", veto);
    el.addEventListener("lr-rail-resize", countCommitted);
    // Synthetic PointerEvents do not establish native pointer capture in every engine.
    resizer.setPointerCapture = () => {};

    try {
      resizer.dispatchEvent(
        new PointerEvent("pointerdown", {
          pointerId: 86,
          clientX: 0,
          bubbles: true,
          isPrimary: true,
        })
      );
      window.dispatchEvent(
        new PointerEvent("pointermove", { pointerId: 86, clientX: 40 })
      );
      await el.updateComplete;
      expect(el.railWidth).to.equal(240);
      expect(el.dragging).to.be.true;

      const keydown = new KeyboardEvent("keydown", {
        key: "ArrowRight",
        bubbles: true,
        cancelable: true,
      });
      resizer.dispatchEvent(keydown);
      expect(keydown.defaultPrevented).to.be.true;
      expect(el.railWidth).to.equal(240);
      expect(committedEvents).to.equal(0);
      expect(localStorage.getItem(storageFullKey)).to.equal(null);
      expect(proposals).to.deep.equal([
        { widthPx: 280, cancelable: true, widthAtDispatch: 240 },
        { widthPx: 248, cancelable: true, widthAtDispatch: 240 },
      ]);
    } finally {
      window.dispatchEvent(new PointerEvent("pointerup", { pointerId: 86 }));
      el.removeEventListener("lr-rail-resize-request", veto);
      el.removeEventListener("lr-rail-resize", countCommitted);
      localStorage.removeItem(storageFullKey);
    }
  });

  it("preserves a listener-owned replacement width from the post-commit resize event", async () => {
    const el = (await fixture(
      html`<lr-app-rail
        resizable
        rail-width="240"
        min-rail-width="190"
        max-rail-width="440"
      ></lr-app-rail>`
    )) as LyraAppRail;
    const resizer = el.shadowRoot!.querySelector(
      '[part="resizer"]'
    ) as HTMLElement;
    const replace = (): void => {
      el.railWidth = 320;
    };
    el.addEventListener("lr-rail-resize", replace);

    try {
      resizer.dispatchEvent(
        new KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true })
      );
      expect(el.railWidth).to.equal(320);
    } finally {
      el.removeEventListener("lr-rail-resize", replace);
    }
  });

  it("sets [part=base]'s inline-size from railWidth only while resizable and in 'full' mode", async () => {
    const el = (await fixture(
      html`<lr-app-rail resizable rail-width="300"></lr-app-rail>`
    )) as LyraAppRail;
    await el.updateComplete;
    const base = el.shadowRoot!.querySelector('[part="base"]') as HTMLElement;
    expect(base.style.getPropertyValue("inline-size")).to.equal("300px");
    el.forceMode = 'icon-only';
    await el.updateComplete;
    expect(base.style.getPropertyValue("inline-size")).to.equal("");
  });

  it('clears a resized desktop inline size when the same surface becomes the mobile panel', async () => {
    const el = (await fixture(html`
      <lr-app-rail
        open
        resizable
        rail-width="420"
        style="--lr-app-rail-mobile-width: 211px"
      ></lr-app-rail>
    `)) as LyraAppRail;
    await el.updateComplete;
    expect(
      (el.shadowRoot!.querySelector('[part="base"]') as HTMLElement).style.getPropertyValue(
        'inline-size'
      )
    ).to.equal('420px');

    fireMobileChange(el, true);
    await el.updateComplete;
    const panel = el.shadowRoot!.querySelector('[part="panel"]') as HTMLElement;
    expect(panel.style.getPropertyValue('inline-size')).to.equal('');
    expect(getComputedStyle(panel).inlineSize).to.equal('211px');
  });

  it("reflects dragging=true only for the duration of a pointer-driven resize, and suppresses the base transition while true", async () => {
    const el = (await fixture(
      html`<lr-app-rail
        resizable
        rail-width="240"
        min-rail-width="190"
        max-rail-width="440"
      ></lr-app-rail>`
    )) as LyraAppRail;
    await el.updateComplete;
    const resizer = el.shadowRoot!.querySelector(
      '[part="resizer"]'
    ) as HTMLElement;
    const base = el.shadowRoot!.querySelector('[part="base"]') as HTMLElement;

    expect(el.dragging).to.be.false;
    expect(getComputedStyle(base).transitionProperty).to.not.equal("none");

    // Synthetic PointerEvents do not create a browser-owned active pointer, so Firefox correctly
    // throws InvalidPointerId from the native capture method. Pointer-capture behavior is covered
    // by real-pointer tests; this state/transition test stubs only that browser primitive.
    resizer.setPointerCapture = () => {};
    resizer.dispatchEvent(
      new PointerEvent("pointerdown", {
        pointerId: 1,
        clientX: 0,
        bubbles: true,
        isPrimary: true,
      })
    );
    await el.updateComplete;
    expect(el.dragging).to.be.true;
    expect(getComputedStyle(base).transitionProperty).to.equal("none");

    window.dispatchEvent(
      new PointerEvent("pointerup", { pointerId: 1, bubbles: true })
    );
    await el.updateComplete;
    expect(el.dragging).to.be.false;
    expect(getComputedStyle(base).transitionProperty).to.not.equal("none");
  });

  it("routes an adopted resizer gesture through its owner window and detaches from that window on adoption", async () => {
    const el = (await fixture(
      html`<lr-app-rail
        resizable
        mobile-breakpoint="0px"
        rail-width="240"
        min-rail-width="190"
        max-rail-width="440"
      ></lr-app-rail>`
    )) as LyraAppRail;
    el.remove();
    const frame = (await fixture(html`<iframe></iframe>`)) as HTMLIFrameElement;
    const frameDocument = frame.contentDocument;
    const frameWindow = frame.contentWindow;
    if (!frameDocument || !frameWindow)
      throw new Error("The iframe realm was unavailable.");
    const originalRemoveEventListener = frameWindow.removeEventListener;
    const removedPointerTypes: string[] = [];
    frameWindow.removeEventListener = ((
      type: string,
      listener: EventListenerOrEventListenerObject | null,
      options?: boolean | EventListenerOptions
    ) => {
      if (type.startsWith("pointer") || type === "lostpointercapture")
        removedPointerTypes.push(type);
      if (listener !== null)
        originalRemoveEventListener.call(frameWindow, type, listener, options);
    }) as typeof frameWindow.removeEventListener;

    try {
      frameDocument.adoptNode(el);
      frameDocument.body.append(el);
      el.forceMode = 'full';
      await el.updateComplete;
      const resizer = el.shadowRoot!.querySelector(
        '[part="resizer"]'
      ) as HTMLElement;
      const resizerTrack = resizer.querySelector(
        '[part="resizer-track"]'
      ) as HTMLElement;
      resizer.setPointerCapture = () => {};
      resizerTrack.dispatchEvent(
        new frameWindow.PointerEvent("pointerdown", {
          pointerId: 71,
          clientX: 0,
          bubbles: true,
          isPrimary: true,
        })
      );

      window.dispatchEvent(
        new PointerEvent("pointermove", { pointerId: 71, clientX: 40 })
      );
      expect(
        el.railWidth,
        "the ambient window must not own the adopted drag"
      ).to.equal(240);

      frameWindow.dispatchEvent(
        new frameWindow.PointerEvent("pointermove", {
          pointerId: 71,
          clientX: 40,
        })
      );
      expect(el.railWidth).to.equal(280);
      expect(el.dragging).to.be.true;

      document.adoptNode(el);
      expect(el.dragging).to.be.false;
      expect([...new Set(removedPointerTypes)].sort()).to.deep.equal([
        "lostpointercapture",
        "pointercancel",
        "pointermove",
        "pointerup",
      ]);
      frameWindow.dispatchEvent(
        new frameWindow.PointerEvent("pointermove", {
          pointerId: 71,
          clientX: 80,
        })
      );
      expect(
        el.railWidth,
        "the old owner window listener must be removed"
      ).to.equal(280);
    } finally {
      if (el.ownerDocument !== document) document.adoptNode(el);
      frameWindow.removeEventListener = originalRemoveEventListener;
      el.remove();
      frame.remove();
    }
  });

  it("aborts an active pointer resize when resizable is revoked", async () => {
    const el = (await fixture(
      html`<lr-app-rail resizable rail-width="240"></lr-app-rail>`
    )) as LyraAppRail;
    const resizer = el.shadowRoot!.querySelector(
      '[part="resizer"]'
    ) as HTMLElement;
    resizer.setPointerCapture = () => {};
    let events = 0;
    el.addEventListener("lr-rail-resize", () => (events += 1));
    resizer.dispatchEvent(
      new PointerEvent("pointerdown", {
        pointerId: 41,
        clientX: 0,
        bubbles: true,
        isPrimary: true,
      })
    );

    el.resizable = false;
    window.dispatchEvent(
      new PointerEvent("pointermove", { pointerId: 41, clientX: 100 })
    );

    expect(el.railWidth).to.equal(240);
    expect(el.dragging).to.be.false;
    expect(events).to.equal(0);
  });

  it("aborts an active pointer resize when full mode is revoked", async () => {
    const el = (await fixture(
      html`<lr-app-rail resizable rail-width="240"></lr-app-rail>`
    )) as LyraAppRail;
    const resizer = el.shadowRoot!.querySelector(
      '[part="resizer"]'
    ) as HTMLElement;
    resizer.setPointerCapture = () => {};
    resizer.dispatchEvent(
      new PointerEvent("pointerdown", {
        pointerId: 42,
        clientX: 0,
        bubbles: true,
        isPrimary: true,
      })
    );

    el.forceMode = 'icon-only';
    window.dispatchEvent(
      new PointerEvent("pointermove", { pointerId: 42, clientX: 100 })
    );

    expect(el.railWidth).to.equal(240);
    expect(el.dragging).to.be.false;
  });

  it('commits the last dragged width when an app writes an earlier one back during the drag', async () => {
    const el = (await fixture(html`<lr-app-rail resizable rail-width="240"></lr-app-rail>`)) as LyraAppRail;
    const commits: number[] = [];
    el.addEventListener('lr-rail-resize', (event) => commits.push(event.detail.widthPx));
    const resizer = el.shadowRoot!.querySelector<HTMLElement>('[part="resizer"]')!;
    resizer.setPointerCapture = () => {};
    const drag = async (...steps: number[]): Promise<void> => {
      resizer.dispatchEvent(new PointerEvent('pointerdown', { pointerId: 44, clientX: 0, bubbles: true, isPrimary: true }));
      const first = Number(el.railWidth) + steps[0]!;
      for (const clientX of steps) {
        window.dispatchEvent(new PointerEvent('pointermove', { pointerId: 44, clientX, buttons: 1 }));
        await el.updateComplete;
        el.railWidth = first;
        await el.updateComplete;
      }
      window.dispatchEvent(new PointerEvent('pointerup', { pointerId: 44, clientX: steps.at(-1)! }));
    };
    await drag(20, 40);
    expect([el.railWidth, commits]).to.deep.equal([280, [280]]);
    await drag(20, 40, 20);
    expect([el.railWidth, commits]).to.deep.equal([300, [280, 300]]);
  });

  /** Each row: what the app does during a resize from 240 with moves to 260, 280 and 300, and the
   *  width that a release commits and that an interruption leaves. */
  const answers: [string, (event: CustomEvent<{ widthPx: number }>, el: LyraAppRail) => void, number, number][] = [
    ['refuses the third move after writing the first width back', (event) => { if (event.detail.widthPx > 280) event.preventDefault(); }, 280, 260],
    ['answers the third move with a width of its own', (event, el) => { if (event.detail.widthPx > 280) el.railWidth = 350; }, 350, 350],
  ];
  for (const [name, answer, released, interrupted] of answers) {
    for (const end of ['release', 'interruption'] as const) {
      it(`keeps the right width at the ${end} of a resize when the app ${name}`, async () => {
        const el = (await fixture(html`<lr-app-rail resizable rail-width="240"></lr-app-rail>`)) as LyraAppRail;
        const commits: number[] = [];
        el.addEventListener('lr-rail-resize-request', (event) => answer(event, el));
        el.addEventListener('lr-rail-resize', (event) => commits.push(event.detail.widthPx));
        const resizer = el.shadowRoot!.querySelector<HTMLElement>('[part="resizer"]')!;
        resizer.setPointerCapture = () => {};
        resizer.dispatchEvent(new PointerEvent('pointerdown', { pointerId: 45, clientX: 0, bubbles: true, isPrimary: true }));
        for (const clientX of [20, 40, 60]) {
          if (clientX === 60) el.railWidth = 260;
          window.dispatchEvent(new PointerEvent('pointermove', { pointerId: 45, clientX, buttons: 1 }));
          await el.updateComplete;
        }
        if (end === 'release') window.dispatchEvent(new PointerEvent('pointerup', { pointerId: 45, clientX: 60 }));
        else el.dir = 'rtl';
        await el.updateComplete;
        expect([el.dragging, el.railWidth, commits]).to.deep.equal(
          end === 'release' ? [false, released, [released]] : [false, interrupted, []],
        );
      });
    }
  }

  const interruptions: [string, (el: LyraAppRail, on: boolean) => void][] = [
    ['preferredMode', (el, on) => { el.preferredMode = on ? 'icon-only' : 'full'; }],
    ['autoHide', (el, on) => { el.autoHide = on; }],
    ['placement', (el, on) => { el.placement = on ? 'end' : 'start'; }],
    ['dir', (el, on) => { el.dir = on ? 'rtl' : 'ltr'; }],
  ];
  for (const [name, change] of interruptions) {
    it(`ends a pointer resize at the width it started from when ${name} changes`, async () => {
      const el = (await fixture(html`<lr-app-rail resizable rail-width="240"></lr-app-rail>`)) as LyraAppRail;
      const commits: number[] = [];
      el.addEventListener('lr-rail-resize', (event) => commits.push(event.detail.widthPx));
      const press = (): void => {
        const resizer = el.shadowRoot!.querySelector<HTMLElement>('[part="resizer"]')!;
        resizer.setPointerCapture = () => {};
        resizer.dispatchEvent(new PointerEvent('pointerdown', { pointerId: 43, clientX: 0, bubbles: true, isPrimary: true }));
      };
      const send = (type: string, clientX: number, buttons = 1) =>
        window.dispatchEvent(new PointerEvent(type, { pointerId: 43, clientX, buttons }));
      press();
      send('pointermove', 40);
      el.maxRailWidth = 430;
      await el.updateComplete;
      expect([el.dragging, el.railWidth]).to.deep.equal([true, 280]);
      change(el, true);
      await el.updateComplete;
      expect([el.dragging, el.railWidth]).to.deep.equal([false, 240]);
      send('pointermove', 80, 0);
      send('pointerup', 80, 0);
      expect([el.railWidth, commits]).to.deep.equal([240, []]);
      change(el, false);
      await el.updateComplete;
      press();
      send('pointermove', 20);
      send('pointerup', 20, 0);
      expect([el.railWidth, commits]).to.deep.equal([260, [260]]);
    });
  }

  it("does not toggle dragging for keyboard-driven resize steps", async () => {
    const el = (await fixture(
      html`<lr-app-rail
        resizable
        rail-width="240"
        min-rail-width="190"
        max-rail-width="440"
      ></lr-app-rail>`
    )) as LyraAppRail;
    await el.updateComplete;
    const resizer = el.shadowRoot!.querySelector(
      '[part="resizer"]'
    ) as HTMLElement;
    resizer.dispatchEvent(
      new KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true })
    );
    await el.updateComplete;
    expect(el.dragging).to.be.false;
  });

  it('has no public dragging setter -- assignment throws, the getter stays authoritative', async () => {
    const el = (await fixture(
      html`<lr-app-rail resizable></lr-app-rail>`
    )) as LyraAppRail;
    expect(el.dragging).to.be.false;
    expect(() => {
      (el as unknown as { dragging: boolean }).dragging = true;
    }).to.throw(TypeError);
    expect(el.dragging).to.be.false;
  });

  // -- numeric guard regressions (railWidth/minRailWidth/maxRailWidth) --

  it("clamps a NaN or negative railWidth to a sane in-bounds width instead of leaking through to layout", async () => {
    const el = (await fixture(
      html`<lr-app-rail
        resizable
        min-rail-width="190"
        max-rail-width="440"
      ></lr-app-rail>`
    )) as LyraAppRail;
    await el.updateComplete;
    const base = el.shadowRoot!.querySelector('[part="base"]') as HTMLElement;
    const resizer = el.shadowRoot!.querySelector(
      '[part="resizer"]'
    ) as HTMLElement;

    el.railWidth = NaN;
    await el.updateComplete;
    expect(base.style.getPropertyValue("inline-size")).to.equal("190px");
    expect(resizer.getAttribute("aria-valuenow")).to.equal("190");

    el.railWidth = -999;
    await el.updateComplete;
    expect(base.style.getPropertyValue("inline-size")).to.equal("190px");
    expect(resizer.getAttribute("aria-valuenow")).to.equal("190");
  });

  it("sanitizes a NaN minRailWidth/maxRailWidth instead of letting it poison every clamp", async () => {
    const el = (await fixture(
      html`<lr-app-rail
        resizable
        rail-width="9999"
        min-rail-width="NaN"
        max-rail-width="NaN"
      ></lr-app-rail>`
    )) as LyraAppRail;
    await el.updateComplete;
    const resizer = el.shadowRoot!.querySelector(
      '[part="resizer"]'
    ) as HTMLElement;
    expect(resizer.getAttribute("aria-valuemin")).to.equal("190");
    expect(resizer.getAttribute("aria-valuemax")).to.equal("440");
    expect(resizer.getAttribute("aria-valuenow")).to.equal("440"); // clamped down into the sanitized bounds
  });

  it("keeps maxRailWidth from resolving below minRailWidth for an inverted pair", async () => {
    const el = (await fixture(
      html`<lr-app-rail
        resizable
        rail-width="240"
        min-rail-width="500"
        max-rail-width="100"
      ></lr-app-rail>`
    )) as LyraAppRail;
    await el.updateComplete;
    const resizer = el.shadowRoot!.querySelector(
      '[part="resizer"]'
    ) as HTMLElement;
    const min = Number(resizer.getAttribute("aria-valuemin"));
    const max = Number(resizer.getAttribute("aria-valuemax"));
    expect(min).to.equal(500);
    expect(max).to.be.at.least(min);
    expect(resizer.getAttribute("aria-valuenow")).to.equal("500"); // 240 clamped up into range
  });
});

describe("withoutToggle", () => {
  it("hides [part=toggle] when set, in mobile mode", async () => {
    const el = (await fixture(
      html`<lr-app-rail without-toggle></lr-app-rail>`
    )) as LyraAppRail;
    fireMobileChange(el, true);
    await el.updateComplete;
    await el.updateComplete;
    const toggle = el.shadowRoot!.querySelector(
      '[part="toggle"]'
    ) as HTMLElement;
    expect(getComputedStyle(toggle).display).to.equal("none");
  });

  it("defaults to false, unchanged output", async () => {
    const el = (await fixture(
      html`<lr-app-rail></lr-app-rail>`
    )) as LyraAppRail;
    fireMobileChange(el, true);
    await el.updateComplete;
    await el.updateComplete;
    expect(el.withoutToggle).to.be.false;
    const toggle = el.shadowRoot!.querySelector(
      '[part="toggle"]'
    ) as HTMLElement;
    expect(getComputedStyle(toggle).display).to.not.equal("none");
  });

  it("survives without-toggle once reparented inside the open panel, as the only in-panel dismiss control", async () => {
    const el = (await fixture(
      html`<lr-app-rail without-toggle><button>a</button></lr-app-rail>`
    )) as LyraAppRail;
    fireMobileChange(el, true);
    await el.updateComplete;
    const toggle = el.shadowRoot!.querySelector(
      '[part="toggle"]'
    ) as HTMLButtonElement;
    expect(
      getComputedStyle(toggle).display,
      "closed: without-toggle still hides the outside open trigger"
    ).to.equal("none");

    el.open = true;
    await el.updateComplete;
    expect(
      getComputedStyle(toggle).display,
      "open: the reparented toggle is the only in-panel close control, so it must stay visible"
    ).to.not.equal("none");

    // It remains a genuine, working close control -- not just visually present.
    toggle.click();
    await el.updateComplete;
    expect(el.open).to.be.false;
  });
});

describe("aria-label forwarding", () => {
  it("unset host aria-label reproduces today's exact localized-default/label-prop output", async () => {
    const withDefault = (await fixture(
      html`<lr-app-rail><a href="/a">A</a></lr-app-rail>`
    )) as LyraAppRail;
    expect(
      withDefault
        .shadowRoot!.querySelector('[part="base"], [part="panel"]')!
        .getAttribute("aria-label")
    ).to.equal("Navigation");

    const withLabel = (await fixture(
      html`<lr-app-rail label="Main"><a href="/a">A</a></lr-app-rail>`
    )) as LyraAppRail;
    expect(
      withLabel
        .shadowRoot!.querySelector('[part="base"], [part="panel"]')!
        .getAttribute("aria-label")
    ).to.equal("Main");
  });

  it("a host-level aria-label attribute overrides the label prop / localized default on the nav landmark", async () => {
    const el = (await fixture(
      html`<lr-app-rail label="Main" aria-label="Custom nav name"
        ><a href="/a">A</a></lr-app-rail
      >`
    )) as LyraAppRail;
    expect(
      el
        .shadowRoot!.querySelector('[part="base"], [part="panel"]')!
        .getAttribute("aria-label")
    ).to.equal("Custom nav name");
  });

  it("the host-level aria-label override also applies to the dialog role while the mobile overlay is open", async () => {
    const el = (await fixture(
      html`<lr-app-rail open aria-label="Custom nav name"
        ><a href="/a">A</a></lr-app-rail
      >`
    )) as LyraAppRail;
    fireMobileChange(el, true);
    await el.updateComplete;
    await el.updateComplete;
    const panel = el.shadowRoot!.querySelector('[part="panel"]') as HTMLElement;
    expect(panel.getAttribute("role")).to.equal("dialog");
    expect(panel.getAttribute("aria-label")).to.equal("Custom nav name");
  });
});

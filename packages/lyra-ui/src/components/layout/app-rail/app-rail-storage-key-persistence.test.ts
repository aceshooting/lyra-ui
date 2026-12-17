import { expectStaleAttribute } from '../../../../test/expected-stale-attributes.js';
import { expectLocaleFallback } from '../../../../test/expected-locale-fallbacks.js';
import { resolvedInShadow } from '../../../../test/shadow-style.js';
import { fixture, expect, html } from '@open-wc/testing';
import '../../lr-app-rail.js';
import { type LyraAppRail, type LyraAppRailModeChangeDetail } from '../../lr-app-rail.js';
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

describe("storage-key persistence", () => {
  const keys: string[] = [];
  function uniqueKey(): string {
    const k = `test-${keys.length}-${window.location.pathname.length}`;
    keys.push(k);
    return k;
  }
  afterEach(() => {
    for (const k of keys) {
      try {
        localStorage.removeItem(`lr-app-rail:${k}`);
      } catch {
        /* ignore */
      }
    }
    keys.length = 0;
  });

  // A genuinely mobile-matching matchMedia, installed before the element is ever connected --
  // rather than fireMobileChange()'s post-mount fabricated callback -- so the mount's very first
  // update already settles into 'mobile', the one mode a persisted `open` is restorable onto.
  // Mirrors the "reparents the same toggle node into an already-open panel on first mount" stub;
  // the file-level afterEach puts the real matchMedia back.
  function matchMobileViewport(): void {
    window.matchMedia = ((query: string) =>
      ({
        matches: true,
        media: query,
        addEventListener: () => {},
        removeEventListener: () => {},
      } as unknown as MediaQueryList)) as typeof window.matchMedia;
  }

  it("persists railWidth and restores it on a fresh mount", async () => {
    const key = uniqueKey();
    const el = (await fixture(
      html`<lr-app-rail resizable storage-key=${key}
        ><a href="/a">A</a></lr-app-rail
      >`
    )) as LyraAppRail;
    await el.updateComplete;
    el.railWidth = 260;
    await el.updateComplete;

    const el2 = (await fixture(
      html`<lr-app-rail resizable storage-key=${key}
        ><a href="/a">A</a></lr-app-rail
      >`
    )) as LyraAppRail;
    await el2.updateComplete;
    expect(el2.railWidth).to.equal(260);
  });

  it("lets an explicit railWidth binding win over stale persisted state on mount, with default persist", async () => {
    const key = uniqueKey();
    localStorage.setItem(
      `lr-app-rail:${key}`,
      JSON.stringify({ open: false, railWidthPx: 260 })
    );

    const el = (await fixture(
      html`<lr-app-rail resizable storage-key=${key} .railWidth=${240}
        ><a href="/a">A</a></lr-app-rail
      >`
    )) as LyraAppRail;
    await el.updateComplete;

    expect(el.railWidth).to.equal(240);
  });

  it("does not touch localStorage when storage-key is unset", async () => {
    const el = (await fixture(
      html`<lr-app-rail resizable><a href="/a">A</a></lr-app-rail>`
    )) as LyraAppRail;
    await el.updateComplete;
    const before = localStorage.length;
    el.railWidth = 300;
    await el.updateComplete;
    expect(localStorage.length).to.equal(before);
  });

  it("does not persist mode (breakpoint-derived), only open and railWidthPx", async () => {
    const key = uniqueKey();
    const el = (await fixture(
      html`<lr-app-rail resizable storage-key=${key}
        ><a href="/a">A</a></lr-app-rail
      >`
    )) as LyraAppRail;
    await el.updateComplete;
    el.railWidth = 220;
    await el.updateComplete;
    const stored = JSON.parse(
      localStorage.getItem(`lr-app-rail:${key}`)!
    ) as Record<string, unknown>;
    expect(Object.keys(stored).sort()).to.deep.equal(["open", "railWidthPx"]);
  });

  it("persists only the fields selected by persist, including preferredMode", async () => {
    const key = uniqueKey();
    const el = (await fixture(
      html`<lr-app-rail storage-key=${key} persist="width preferred-mode"
        ><a href="/a">A</a></lr-app-rail
      >`
    )) as LyraAppRail;
    await el.updateComplete;

    el.open = true;
    el.railWidth = 275;
    el.preferredMode = "icon-only";
    await el.updateComplete;

    const stored = JSON.parse(
      localStorage.getItem(`lr-app-rail:${key}`)!
    ) as Record<string, unknown>;
    expect(stored).to.deep.equal({
      railWidthPx: 275,
      preferredMode: "icon-only",
    });
  });

  it("does not restore controlled open state when persist excludes open", async () => {
    const key = uniqueKey();
    localStorage.setItem(
      `lr-app-rail:${key}`,
      JSON.stringify({
        open: true,
        railWidthPx: 260,
        preferredMode: "icon-only",
      })
    );

    const el = (await fixture(
      html`<lr-app-rail
        storage-key=${key}
        persist="width preferred-mode"
        .open=${false}
        ><a href="/a">A</a></lr-app-rail
      >`
    )) as LyraAppRail;
    await el.updateComplete;

    expect(el.open).to.be.false;
    expect(el.railWidth).to.equal(260);
    expect(el.preferredMode).to.equal("icon-only");
    expect(el.mode).to.equal("icon-only");
  });

  // Regression: willUpdate()'s persisted-mode restoration used to write `_mode` directly, bypassing
  // setEffectiveMode() entirely -- so a consumer syncing app chrome to the rail's mode never learned
  // a persisted preference had been restored on mount. `fixture()` isn't used here: it can resolve
  // after the element's own first update (and thus the event) has already fired, so the listener is
  // attached before the element is ever connected.
  it("fires exactly one lr-mode-change carrying a persisted preferred-mode restored on mount", async () => {
    const key = uniqueKey();
    localStorage.setItem(
      `lr-app-rail:${key}`,
      JSON.stringify({ preferredMode: "icon-only" })
    );

    const el = document.createElement("lr-app-rail") as LyraAppRail;
    el.setAttribute("storage-key", key);
    el.setAttribute("persist", "preferred-mode");
    el.innerHTML = '<a href="/a">A</a>';
    const events: LyraAppRailModeChangeDetail[] = [];
    el.addEventListener("lr-mode-change", (e) => {
      events.push((e as CustomEvent<LyraAppRailModeChangeDetail>).detail);
    });
    try {
      document.body.append(el);
      await el.updateComplete;
      expect(el.mode).to.equal("icon-only");
      expect(el.getAttribute("mode")).to.equal("icon-only");
      expect(events).to.deep.equal([{ mode: "icon-only" }]);
    } finally {
      el.remove();
    }
  });

  // Regression: connectedCallback() -> setupMediaQueries() -> applyComputedMode() ->
  // setEffectiveMode() used to run synchronously, before this same mount's willUpdate() had a
  // chance to restore a persisted `preferredMode` -- so a listener could observe a real
  // lr-mode-change carrying the pre-restore breakpoint mode, immediately followed by a second,
  // correct one once the restore landed. Pre-matches only the icon-only breakpoint (not the
  // mobile one), so the pre-restore mode ('icon-only', computed with no preferredMode yet loaded)
  // genuinely differs from the persisted, higher-priority preferredMode restored on mount
  // ('full'). `fixture()` isn't used here: it can resolve after the element's own first update
  // (and thus the event) has already fired, so the listener is attached before the element is
  // ever connected.
  it("emits exactly one lr-mode-change carrying the restored mode, never the pre-restore breakpoint mode", async () => {
    const key = uniqueKey();
    localStorage.setItem(
      `lr-app-rail:${key}`,
      JSON.stringify({ preferredMode: "full" })
    );
    const savedMatchMedia = window.matchMedia;
    window.matchMedia = ((query: string) =>
      ({
        matches: query.includes("960px"),
        media: query,
        addEventListener: () => {},
        removeEventListener: () => {},
      } as unknown as MediaQueryList)) as typeof window.matchMedia;

    const el = document.createElement("lr-app-rail") as LyraAppRail;
    el.setAttribute("storage-key", key);
    el.setAttribute("persist", "preferred-mode");
    el.innerHTML = '<a href="/a">A</a>';
    const events: LyraAppRailModeChangeDetail[] = [];
    el.addEventListener("lr-mode-change", (e) => {
      events.push((e as CustomEvent<LyraAppRailModeChangeDetail>).detail);
    });
    try {
      document.body.append(el);
      await el.updateComplete;
      expect(el.mode).to.equal("full");
      expect(el.getAttribute("mode")).to.equal("full");
      expect(events).to.deep.equal([{ mode: "full" }]);
    } finally {
      el.remove();
      window.matchMedia = savedMatchMedia;
    }
  });

  it("fires no lr-mode-change on a mount with no persisted preferred mode", async () => {
    const key = uniqueKey(); // nothing ever written under this key

    const el = document.createElement("lr-app-rail") as LyraAppRail;
    el.setAttribute("storage-key", key);
    el.setAttribute("persist", "preferred-mode");
    el.innerHTML = '<a href="/a">A</a>';
    let count = 0;
    el.addEventListener("lr-mode-change", () => count++);
    try {
      document.body.append(el);
      await el.updateComplete;
      expect(el.mode).to.equal("full");
      expect(count).to.equal(0);
    } finally {
      el.remove();
    }
  });

  it("fires no lr-mode-change when the restored preferred mode equals the default mode", async () => {
    const key = uniqueKey();
    localStorage.setItem(
      `lr-app-rail:${key}`,
      JSON.stringify({ preferredMode: "full" })
    );

    const el = document.createElement("lr-app-rail") as LyraAppRail;
    el.setAttribute("storage-key", key);
    el.setAttribute("persist", "preferred-mode");
    el.innerHTML = '<a href="/a">A</a>';
    let count = 0;
    el.addEventListener("lr-mode-change", () => count++);
    try {
      document.body.append(el);
      await el.updateComplete;
      expect(el.mode).to.equal("full");
      expect(el.preferredMode).to.equal("full");
      expect(count).to.equal(0);
    } finally {
      el.remove();
    }
  });

  /**
   * Regression: the persisted `open` restore was guarded on `changed.has("open")`, which cannot
   * distinguish a consumer's binding from `open`'s own declared default -- Lit reports the default
   * in the very first batch too. The guard was therefore true on every mount, so a persisted
   * `open` was never restored at all, silently, for every consumer of the default `persist`
   * allowlist.
   */
  it("restores a persisted open state on a mobile mount that never binds open", async () => {
    const key = uniqueKey();
    localStorage.setItem(
      `lr-app-rail:${key}`,
      JSON.stringify({ open: true, railWidthPx: 260 })
    );
    matchMobileViewport();

    const el = (await fixture(
      html`<lr-app-rail resizable storage-key=${key}
        ><a href="/a">A</a></lr-app-rail
      >`
    )) as LyraAppRail;
    await el.updateComplete;

    // `open` is only meaningful here, so this is the mount the restore is for.
    expect(el.mode).to.equal("mobile");
    expect(el.open).to.be.true;
    // The restored value reflects, exactly as a directly assigned one does -- `[open]` is what
    // the mobile panel/toggle rules key off.
    expect(el.hasAttribute("open")).to.be.true;
    expect(el.railWidth).to.equal(260);
  });

  /**
   * Regression for the consequence of making the restore above actually run: it writes `open`
   * directly, bypassing `setOpen()`/`setEffectiveMode()`, and `setEffectiveMode()` -- the one
   * place that force-closes a non-mobile `open` -- has already run (silently, from
   * connectedCallback) by then and early-returns for an unchanged mode, so it never re-fires to
   * clean up after the restore. A stored `open: true` reopened at a desktop width would
   * otherwise sit `true` under `mode === 'full'`, the exact state `open`'s own doc says cannot
   * exist.
   */
  it("drops a persisted open state restored at a non-mobile breakpoint", async () => {
    const key = uniqueKey();
    localStorage.setItem(
      `lr-app-rail:${key}`,
      JSON.stringify({ open: true, railWidthPx: 260 })
    );

    const el = document.createElement("lr-app-rail") as LyraAppRail;
    el.setAttribute("storage-key", key);
    el.toggleAttribute("resizable", true);
    el.innerHTML = '<a href="/a">A</a>';
    let toggles = 0;
    el.addEventListener("lr-toggle", () => toggles++);
    try {
      document.body.append(el);
      await el.updateComplete;

      expect(el.mode).to.equal("full");
      expect(el.open).to.be.false;
      expect(el.hasAttribute("open")).to.be.false;
      // Only `open` carries the mobile-only invariant -- the width restore is untouched.
      expect(el.railWidth).to.equal(260);
      // Undoing a restore is as silent as the restore itself: neither is a user action.
      expect(toggles).to.equal(0);
      // Outside 'mobile' the landmark renders as [part="base"] (it becomes [part="panel"] only
      // in mobile) -- its presence is itself proof the rail did not render as an overlay.
      const nav = el.shadowRoot!.querySelector('[part="base"]')!;
      expect(nav.getAttribute("role")).to.equal("navigation");
      expect(nav.hasAttribute("aria-modal")).to.equal(false);
    } finally {
      el.remove();
    }
  });

  // The half of the same invariant that only shows up later: a dropped restore must stay dropped
  // when the viewport does reach the mobile breakpoint, because setEffectiveMode()'s force-close
  // is skipped on the way *into* 'mobile'. A surviving `open` would make willUpdate's overlay
  // branch activate a focus-trapping, scroll-locking modal with no user action at all.
  it("leaves the overlay closed when a mount that dropped a persisted open later narrows to mobile", async () => {
    const key = uniqueKey();
    localStorage.setItem(`lr-app-rail:${key}`, JSON.stringify({ open: true }));
    const outside = (await fixture(
      html`<button>outside</button>`
    )) as HTMLButtonElement;

    const el = document.createElement("lr-app-rail") as LyraAppRail;
    el.setAttribute("storage-key", key);
    el.innerHTML = '<a href="/a">A</a>';
    let toggles = 0;
    el.addEventListener("lr-toggle", () => toggles++);
    try {
      document.body.append(el);
      await el.updateComplete;
      outside.focus();
      expect(document.activeElement === outside).to.equal(true);

      fireMobileChange(el, true);
      await el.updateComplete;
      await el.updateComplete;

      expect(el.mode).to.equal("mobile");
      // Asserted before `open` itself: these are the user-visible harm -- a modal dialog role, a
      // focus trap and a scroll lock arriving with no user action at all.
      const panel = el.shadowRoot!.querySelector('[part="panel"]')!;
      expect(panel.getAttribute("role")).to.equal("navigation");
      expect(panel.hasAttribute("aria-modal")).to.equal(false);
      expect(
        document.activeElement === outside,
        "no overlay opened, so nothing pulled focus off the page"
      ).to.equal(true);
      expect(toggles).to.equal(0);
      expect(el.open).to.be.false;
    } finally {
      el.remove();
    }
  });

  // A restore is not a user dismissal/opening, so it announces nothing. `fixture()` isn't used
  // here: it can resolve after the element's first update has already run, so the listener is
  // attached before the element is ever connected.
  it("fires no lr-toggle for an open state restored on mount", async () => {
    const key = uniqueKey();
    localStorage.setItem(`lr-app-rail:${key}`, JSON.stringify({ open: true }));
    matchMobileViewport();

    const el = document.createElement("lr-app-rail") as LyraAppRail;
    el.setAttribute("storage-key", key);
    el.innerHTML = '<a href="/a">A</a>';
    let toggles = 0;
    el.addEventListener("lr-toggle", () => toggles++);
    try {
      document.body.append(el);
      await el.updateComplete;
      expect(el.open).to.be.true;
      expect(toggles).to.equal(0);
    } finally {
      el.remove();
    }
  });

  // The restored value must never win over a controlled binding -- including one that assigns
  // `open`'s own default value, which is exactly what a value-based ("still the default?") guard
  // cannot see.
  it("keeps an explicit open=false binding authoritative over a persisted open state", async () => {
    const key = uniqueKey();
    localStorage.setItem(
      `lr-app-rail:${key}`,
      JSON.stringify({ open: true, railWidthPx: 260 })
    );
    // Mobile, so the stored `open: true` is one the rail would otherwise genuinely apply -- at a
    // wider breakpoint it is dropped regardless, which would make this guard vacuous.
    matchMobileViewport();

    const el = (await fixture(
      html`<lr-app-rail resizable storage-key=${key} .open=${false}
        ><a href="/a">A</a></lr-app-rail
      >`
    )) as LyraAppRail;
    await el.updateComplete;

    expect(el.open).to.be.false;
    expect(el.railWidth).to.equal(260);
  });

  it("keeps a declared open attribute authoritative over a persisted closed state", async () => {
    const key = uniqueKey();
    localStorage.setItem(`lr-app-rail:${key}`, JSON.stringify({ open: false }));

    const el = (await fixture(
      html`<lr-app-rail storage-key=${key} open
        ><a href="/a">A</a></lr-app-rail
      >`
    )) as LyraAppRail;
    await el.updateComplete;

    // The non-mobile drop above is scoped to a value the restore itself wrote: a consumer's own
    // declared `open` is an explicit initial state for the overlay (the documented "mounts
    // directly into an already-open mobile overlay" pattern), not stale cross-session storage,
    // so it survives a mount at a wider breakpoint exactly as it always has.
    expect(el.mode).to.equal("full");
    expect(el.open).to.be.true;
  });

  // Reconnect: the restore belongs to the first update alone. Re-running it on every reconnect
  // would let storage written by another instance (or another tab) overwrite the live state a
  // user just chose, long after mount.
  it("does not re-apply persisted open state on reconnect", async () => {
    const key = uniqueKey();
    localStorage.setItem(`lr-app-rail:${key}`, JSON.stringify({ open: true }));
    matchMobileViewport();

    const el = (await fixture(
      html`<lr-app-rail storage-key=${key}><a href="/a">A</a></lr-app-rail>`
    )) as LyraAppRail;
    await el.updateComplete;
    expect(el.open).to.be.true;

    const parent = el.parentNode as ParentNode;
    el.open = false;
    await el.updateComplete;
    expect(el.hasAttribute("open")).to.be.false;
    // Re-arm storage behind the component's back, so a re-running restore would be visible.
    localStorage.setItem(`lr-app-rail:${key}`, JSON.stringify({ open: true }));

    el.remove();
    parent.append(el);
    await el.updateComplete;

    expect(el.open).to.be.false;
  });
});

describe("layout: resizer anchor, overflow, and mobile containing block", () => {
  it("anchors the resizer within the host, not the viewport", async () => {
    const el = (await fixture(
      html`<lr-app-rail resizable style="block-size: 300px;"
        ><a href="/a">A</a></lr-app-rail
      >`
    )) as LyraAppRail;
    await el.updateComplete;
    const resizer = el.shadowRoot!.querySelector(
      '[part="resizer"]'
    ) as HTMLElement;
    const hostRect = el.getBoundingClientRect();
    const resizerRect = resizer.getBoundingClientRect();
    // Before the fix (:host had no position) inset-block:0 resolved against the viewport, so the
    // resizer spanned the full viewport height -- far taller than the 300px host.
    expect(Math.round(resizerRect.height)).to.equal(
      Math.round(hostRect.height)
    );
  });

  it("sets overflow-x to clip on the scrollable base so no spurious horizontal scrollbar appears", async () => {
    const el = (await fixture(
      html`<lr-app-rail><a href="/a">A</a></lr-app-rail>`
    )) as LyraAppRail;
    await el.updateComplete;
    const base = el.shadowRoot!.querySelector('[part="base"]') as HTMLElement;
    // Chromium normalizes overflow-x:clip to 'hidden' when the cross axis is a scroll container;
    // either value pins the axis and prevents the auto-computed horizontal scrollbar. What matters
    // is that it is no longer 'visible'/'auto'.
    expect(["clip", "hidden"]).to.include(getComputedStyle(base).overflowX);
  });

  it("settles the open mobile panel at transform:none so fixed descendants are not trapped", async () => {
    const el = (await fixture(
      html`<lr-app-rail open><a href="/a">A</a></lr-app-rail>`
    )) as LyraAppRail;
    fireMobileChange(el, true);
    await el.updateComplete;
    await el.updateComplete;
    const panel = el.shadowRoot!.querySelector('[part="panel"]') as HTMLElement;
    // A non-none transform (even translateX(0) -> matrix(1,0,0,1,0,0)) establishes a containing
    // block for position:fixed. The open state must compute to 'none'.
    expect(getComputedStyle(panel).transform).to.equal("none");
  });

  it("contains long localized header, item, and footer content in an open 320px RTL mobile rail", async () => {
    const wrapper = await fixture<HTMLElement>(html`
      <div dir="rtl" style="inline-size: 320px; max-inline-size: 100%;">
        <lr-app-rail
          label="التنقل الرئيسي"
          open
          style="--lr-app-rail-mobile-width: 320px;"
        >
          <span slot="header"
            >عنوان-تطبيق-طويل-جداً-غير-قابل-للفصل-ويجب-أن-يلتف-داخل-اللوحة</span
          >
          <lr-app-rail-item href="#reports">
            <span slot="start" aria-hidden="true">📊</span>
            تقرير-تحليلي-طويل-جداً-غير-قابل-للفصل
          </lr-app-rail-item>
          <span slot="footer">حساب-مستخدم-طويل-جداً-غير-قابل-للفصل</span>
        </lr-app-rail>
      </div>
    `);
    const el = wrapper.querySelector("lr-app-rail") as LyraAppRail;
    fireMobileChange(el, true);
    await el.updateComplete;
    const panel = el.shadowRoot!.querySelector<HTMLElement>('[part="panel"]')!;
    const header =
      el.shadowRoot!.querySelector<HTMLElement>('[part="header"]')!;
    const nav = el.shadowRoot!.querySelector<HTMLElement>('[part="nav"]')!;
    const footer =
      el.shadowRoot!.querySelector<HTMLElement>('[part="footer"]')!;

    expect(Math.ceil(panel.getBoundingClientRect().width)).to.be.at.most(320);
    expect(header.scrollWidth).to.be.at.most(header.clientWidth);
    expect(nav.scrollWidth).to.be.at.most(nav.clientWidth);
    expect(footer.scrollWidth).to.be.at.most(footer.clientWidth);
    expect(getComputedStyle(panel).direction).to.equal("rtl");
  });
});

describe("panel/backdrop inset, radius, overflow, and background hooks", () => {
  async function openMobile(extra = ""): Promise<LyraAppRail> {
    const el = (await fixture(
      html`<lr-app-rail open style=${extra}><button>a</button></lr-app-rail>`
    )) as LyraAppRail;
    fireMobileChange(el, true);
    await el.updateComplete;
    await el.updateComplete;
    return el;
  }

  it("renders --lr-app-rail-panel-inset-block-start byte-identical to 0 when unset", async () => {
    const el = await openMobile();
    const panel = el.shadowRoot!.querySelector('[part="panel"]') as HTMLElement;
    const backdrop = el.shadowRoot!.querySelector(
      '[part="backdrop"]'
    ) as HTMLElement;
    expect(getComputedStyle(panel).top).to.equal("0px");
    expect(getComputedStyle(backdrop).top).to.equal("0px");
  });

  it("offsets both the panel and backdrop from a set --lr-app-rail-panel-inset-block-start", async () => {
    const el = await openMobile(
      "--lr-app-rail-panel-inset-block-start: 48px;"
    );
    const panel = el.shadowRoot!.querySelector('[part="panel"]') as HTMLElement;
    const backdrop = el.shadowRoot!.querySelector(
      '[part="backdrop"]'
    ) as HTMLElement;
    expect(getComputedStyle(panel).top).to.equal("48px");
    expect(getComputedStyle(backdrop).top).to.equal("48px");
    expect(Math.round(panel.getBoundingClientRect().top)).to.equal(48);
  });

  it("renders --lr-app-rail-panel-radius byte-identical to 0 when unset", async () => {
    const el = await openMobile();
    const panel = el.shadowRoot!.querySelector('[part="panel"]') as HTMLElement;
    expect(getComputedStyle(panel).borderTopLeftRadius).to.equal("0px");
    expect(getComputedStyle(panel).borderTopRightRadius).to.equal("0px");
  });

  it("rounds the panel's corners from a set --lr-app-rail-panel-radius", async () => {
    const el = await openMobile("--lr-app-rail-panel-radius: 12px;");
    const panel = el.shadowRoot!.querySelector('[part="panel"]') as HTMLElement;
    expect(getComputedStyle(panel).borderTopLeftRadius).to.equal("12px");
  });

  it("renders the four per-corner panel radius tokens byte-identical to 0 when unset", async () => {
    const el = await openMobile();
    const panel = el.shadowRoot!.querySelector('[part="panel"]') as HTMLElement;
    const computed = getComputedStyle(panel);
    expect(computed.borderTopLeftRadius).to.equal("0px");
    expect(computed.borderTopRightRadius).to.equal("0px");
    expect(computed.borderBottomLeftRadius).to.equal("0px");
    expect(computed.borderBottomRightRadius).to.equal("0px");
  });

  it("rounds only the two corners away from the flush inline-start edge from --lr-app-rail-panel-radius-start-end/-end-end", async () => {
    const el = await openMobile(
      "--lr-app-rail-panel-radius-start-end: 12px; --lr-app-rail-panel-radius-end-end: 12px;"
    );
    const panel = el.shadowRoot!.querySelector('[part="panel"]') as HTMLElement;
    const computed = getComputedStyle(panel);
    // LTR: inline-start is physical left (the panel's own flush edge -- inset-inline-start: 0),
    // so the -end corner tokens (inline-end, physical right) are the ones set here.
    expect(computed.borderTopLeftRadius).to.equal("0px");
    expect(computed.borderBottomLeftRadius).to.equal("0px");
    expect(computed.borderTopRightRadius).to.equal("12px");
    expect(computed.borderBottomRightRadius).to.equal("12px");
  });

  it('mirrors the same free-corner tokens to the opposite physical side under dir="rtl", with no second rule', async () => {
    const el = (await fixture(
      html`<lr-app-rail
        dir="rtl"
        open
        style="--lr-app-rail-panel-radius-start-end: 12px; --lr-app-rail-panel-radius-end-end: 12px;"
        ><button>a</button></lr-app-rail
      >`
    )) as LyraAppRail;
    fireMobileChange(el, true);
    await el.updateComplete;
    await el.updateComplete;
    const panel = el.shadowRoot!.querySelector('[part="panel"]') as HTMLElement;
    const computed = getComputedStyle(panel);
    // RTL: inline-start (the panel's still-flush edge) is now physical right, so the same
    // -end corner tokens now paint the physical LEFT corners instead -- proving the mirror without
    // touching the tokens or adding a :host(:dir(rtl)) rule of our own.
    expect(computed.borderTopRightRadius).to.equal("0px");
    expect(computed.borderBottomRightRadius).to.equal("0px");
    expect(computed.borderTopLeftRadius).to.equal("12px");
    expect(computed.borderBottomLeftRadius).to.equal("12px");
  });

  it("lets a per-corner token win over the uniform --lr-app-rail-panel-radius for just that corner", async () => {
    const el = await openMobile(
      "--lr-app-rail-panel-radius: 4px; --lr-app-rail-panel-radius-start-start: 20px;"
    );
    const panel = el.shadowRoot!.querySelector('[part="panel"]') as HTMLElement;
    const computed = getComputedStyle(panel);
    expect(computed.borderTopLeftRadius).to.equal("20px");
    expect(computed.borderTopRightRadius).to.equal("4px");
    expect(computed.borderBottomLeftRadius).to.equal("4px");
    expect(computed.borderBottomRightRadius).to.equal("4px");
  });

  it("renders --lr-app-rail-panel-overflow-inline/-block byte-identical to clip/auto when unset", async () => {
    const el = await openMobile();
    const panel = el.shadowRoot!.querySelector('[part="panel"]') as HTMLElement;
    // Chromium normalizes overflow-x:clip to 'hidden' when the cross axis is a scroll container
    // (see the sibling [part="base"] test above) -- either value pins the axis.
    expect(["clip", "hidden"]).to.include(getComputedStyle(panel).overflowX);
    expect(getComputedStyle(panel).overflowY).to.equal("auto");
  });

  it("setting only --lr-app-rail-panel-overflow-inline to visible still clips (the CSS overflow spec computes a lone visible axis as auto when its paired axis isn't)", async () => {
    const el = await openMobile("--lr-app-rail-panel-overflow-inline: visible;");
    const panel = el.shadowRoot!.querySelector('[part="panel"]') as HTMLElement;
    expect(getComputedStyle(panel).overflowX).to.equal("auto");
  });

  it("lets both --lr-app-rail-panel-overflow-inline and -block together opt a slotted fixed popup out of panel clipping", async () => {
    const el = await openMobile(
      "--lr-app-rail-panel-overflow-inline: visible; --lr-app-rail-panel-overflow-block: visible;"
    );
    const panel = el.shadowRoot!.querySelector('[part="panel"]') as HTMLElement;
    expect(getComputedStyle(panel).overflowX).to.equal("visible");
    expect(getComputedStyle(panel).overflowY).to.equal("visible");
  });

  it("renders --lr-app-rail-bg/--lr-app-rail-panel-bg byte-identical to their prior tokens when unset", async () => {
    const el = (await fixture(
      html`<lr-app-rail data-lr-surface="solid"><button>a</button></lr-app-rail>`
    )) as LyraAppRail;
    await el.updateComplete;
    const base = el.shadowRoot!.querySelector('[part="base"]') as HTMLElement;
    expect(normalizeColor(getComputedStyle(base).backgroundColor)).to.equal(
      normalizeColor(resolvedInShadow(el, "background: var(--lr-color-surface)", "background-color"))
    );

    fireMobileChange(el, true);
    await el.updateComplete;
    el.open = true;
    await el.updateComplete;
    const panel = el.shadowRoot!.querySelector('[part="panel"]') as HTMLElement;
    expect(normalizeColor(getComputedStyle(panel).backgroundColor)).to.equal(
      normalizeColor(resolvedInShadow(
        el,
        "background: var(--lr-color-surface-overlay)",
        "background-color"
      ))
    );
  });

  it("recolors the base and panel surfaces independently via --lr-app-rail-bg/--lr-app-rail-panel-bg", async () => {
    const el = (await fixture(
      html`<lr-app-rail data-lr-surface="solid"
        open
        style="--lr-app-rail-bg: rgb(10, 20, 30); --lr-app-rail-panel-bg: rgb(40, 50, 60);"
        ><button>a</button></lr-app-rail
      >`
    )) as LyraAppRail;
    const base = el.shadowRoot!.querySelector('[part="base"]') as HTMLElement;
    expect(normalizeColor(getComputedStyle(base).backgroundColor)).to.equal("rgb(10, 20, 30)");

    fireMobileChange(el, true);
    await el.updateComplete;
    await el.updateComplete;
    const panel = el.shadowRoot!.querySelector('[part="panel"]') as HTMLElement;
    expect(normalizeColor(getComputedStyle(panel).backgroundColor)).to.equal("rgb(40, 50, 60)");
  });

  it("renders --lr-app-rail-header-padding/--lr-app-rail-footer-padding byte-identical to --lr-space-m when unset", async () => {
    const el = (await fixture(html`
      <lr-app-rail>
        <span slot="header">Brand</span>
        <button>a</button>
        <span slot="footer">Account</span>
      </lr-app-rail>
    `)) as LyraAppRail;
    await el.updateComplete;
    const header = el.shadowRoot!.querySelector('[part="header"]') as HTMLElement;
    const footer = el.shadowRoot!.querySelector('[part="footer"]') as HTMLElement;
    const expected = resolvedInShadow(el, "padding: var(--lr-space-m)", "padding");
    expect(getComputedStyle(header).padding).to.equal(expected);
    expect(getComputedStyle(footer).padding).to.equal(expected);
  });

  it("retunes header/footer padding independently via --lr-app-rail-header-padding/--lr-app-rail-footer-padding", async () => {
    const el = (await fixture(html`
      <lr-app-rail
        style="--lr-app-rail-header-padding: 4px; --lr-app-rail-footer-padding: 20px;"
      >
        <span slot="header">Brand</span>
        <button>a</button>
        <span slot="footer">Account</span>
      </lr-app-rail>
    `)) as LyraAppRail;
    await el.updateComplete;
    const header = el.shadowRoot!.querySelector('[part="header"]') as HTMLElement;
    const footer = el.shadowRoot!.querySelector('[part="footer"]') as HTMLElement;
    expect(getComputedStyle(header).padding).to.equal("4px");
    expect(getComputedStyle(footer).padding).to.equal("20px");
  });

  it("renders --lr-app-rail-header-min-block-size byte-identical (auto) when not set", async () => {
    const el = (await fixture(html`
      <lr-app-rail>
        <span slot="header">Brand</span>
        <button>a</button>
      </lr-app-rail>
    `)) as LyraAppRail;
    await el.updateComplete;
    const header = el.shadowRoot!.querySelector('[part="header"]') as HTMLElement;
    expect(getComputedStyle(header).minBlockSize).to.equal("auto");
  });

  it("reserves a minimum header block size via --lr-app-rail-header-min-block-size", async () => {
    const el = (await fixture(html`
      <lr-app-rail style="--lr-app-rail-header-min-block-size: 96px;">
        <span slot="header">Brand</span>
        <button>a</button>
      </lr-app-rail>
    `)) as LyraAppRail;
    await el.updateComplete;
    const header = el.shadowRoot!.querySelector('[part="header"]') as HTMLElement;
    expect(getComputedStyle(header).minBlockSize).to.equal("96px");
  });

  it("renders [part=\"nav\"]'s padding/gap byte-identical to their prior hard-coded values when unset", async () => {
    const el = (await fixture(
      html`<lr-app-rail><button>a</button></lr-app-rail>`
    )) as LyraAppRail;
    await el.updateComplete;
    const nav = el.shadowRoot!.querySelector('[part="nav"]') as HTMLElement;
    expect(getComputedStyle(nav).padding).to.equal(
      resolvedInShadow(el, "padding: var(--lr-space-s)", "padding")
    );
    expect(getComputedStyle(nav).gap).to.equal(
      resolvedInShadow(el, "gap: var(--lr-space-xs)", "gap")
    );
  });

  it("retunes [part=\"nav\"]'s padding/gap from --lr-app-rail-nav-padding/--lr-app-rail-nav-gap", async () => {
    const el = (await fixture(html`
      <lr-app-rail
        style="--lr-app-rail-nav-padding: 20px; --lr-app-rail-nav-gap: 24px;"
      >
        <button>a</button>
      </lr-app-rail>
    `)) as LyraAppRail;
    await el.updateComplete;
    const nav = el.shadowRoot!.querySelector('[part="nav"]') as HTMLElement;
    expect(getComputedStyle(nav).padding).to.equal("20px");
    expect(getComputedStyle(nav).gap).to.equal("24px");
  });
});

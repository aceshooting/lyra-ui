import { expectStaleAttribute } from '../../../../test/expected-stale-attributes.js';
import { expectLocaleFallback } from '../../../../test/expected-locale-fallbacks.js';
import { fixture, expect, html, oneEvent, waitUntil } from '@open-wc/testing';
import '../../lr-app-rail.js';
import { computeAppRailMode, type LyraAppRail, type LyraAppRailModeChangeDetail } from '../../lr-app-rail.js';
import { resetMouse, sendMouse } from '../../../../test/wtr-mouse.js';
import { setForcedColors } from '../../../../test/wtr-media.js';
import { type PrivateMediaListener, fireMobileChange } from '../../../../test/app-rail-fixtures.js';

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

it("restores breakpoint, persistence, width, and automatic mode defaults after attribute removal", async () => {
  const automatic = (await fixture(
    html`<lr-app-rail></lr-app-rail>`
  )) as LyraAppRail;
  const el = (await fixture(html`
    <lr-app-rail
      force-mode="icon-only"
      icon-only-breakpoint="1200px"
      mobile-breakpoint="800px"
      persist="width"
      min-rail-width="240"
      max-rail-width="600"
    ></lr-app-rail>
  `)) as LyraAppRail;
  for (const name of [
    'force-mode',
    "icon-only-breakpoint",
    "mobile-breakpoint",
    "persist",
    "min-rail-width",
    "max-rail-width",
  ])
    el.removeAttribute(name);
  await el.updateComplete;
  expect(el.iconOnlyBreakpoint).to.equal("960px");
  expect(el.mobileBreakpoint).to.equal("600px");
  expect(el.persist).to.equal("open width");
  expect(el.minRailWidth).to.equal(190);
  expect(el.maxRailWidth).to.equal(440);
  expect(el.forceMode).to.be.undefined;
  expect(el.mode).to.equal(automatic.mode);
});

it("honors inherited sizing and overlay hooks while direct-host values remain authoritative", async () => {
  const wrapper = await fixture<HTMLElement>(html`
    <div
      style="
      --lr-app-rail-width: 201px;
      --lr-app-rail-icon-width: 81px;
      --lr-app-rail-mobile-width: 221px;
      --lr-app-rail-overlay-color: rgb(1, 2, 3);
    "
    >
      <lr-app-rail id="full"></lr-app-rail>
      <lr-app-rail id="icon" force-mode="icon-only"></lr-app-rail>
      <lr-app-rail id="mobile" open></lr-app-rail>
      <lr-app-rail
        id="direct"
        open
        style="--lr-app-rail-mobile-width: 211px; --lr-app-rail-overlay-color: rgb(7, 8, 9);"
      ></lr-app-rail>
    </div>
  `);
  const full = wrapper.querySelector("#full") as LyraAppRail;
  const icon = wrapper.querySelector("#icon") as LyraAppRail;
  const mobile = wrapper.querySelector("#mobile") as LyraAppRail;
  const direct = wrapper.querySelector("#direct") as LyraAppRail;
  fireMobileChange(mobile, true);
  fireMobileChange(direct, true);
  await Promise.all([
    full.updateComplete,
    icon.updateComplete,
    mobile.updateComplete,
    direct.updateComplete,
  ]);

  expect(
    getComputedStyle(full.shadowRoot!.querySelector('[part="base"]')!)
      .inlineSize
  ).to.equal("201px");
  expect(
    getComputedStyle(icon.shadowRoot!.querySelector('[part="base"]')!)
      .inlineSize
  ).to.equal("81px");
  expect(
    getComputedStyle(mobile.shadowRoot!.querySelector('[part="panel"]')!)
      .inlineSize
  ).to.equal("221px");
  expect(
    getComputedStyle(mobile.shadowRoot!.querySelector('[part="backdrop"]')!)
      .backgroundColor
  ).to.equal("rgb(1, 2, 3)");
  expect(
    getComputedStyle(direct.shadowRoot!.querySelector('[part="panel"]')!)
      .inlineSize
  ).to.equal("211px");
  expect(
    getComputedStyle(direct.shadowRoot!.querySelector('[part="backdrop"]')!)
      .backgroundColor
  ).to.equal("rgb(7, 8, 9)");
});

it("inherits independent toggle and resizer hover/pressed paint from an ancestor", async function () {
  this.timeout(15_000);
  const mobileWrapper = await fixture<HTMLElement>(html`
    <div
      style="
      --lr-app-rail-toggle-hover-bg: rgb(1, 2, 3);
      --lr-app-rail-toggle-hover-color: rgb(4, 5, 6);
      --lr-app-rail-toggle-active-bg: rgb(7, 8, 9);
      --lr-app-rail-toggle-active-color: rgb(10, 11, 12);
    "
    >
      <lr-app-rail></lr-app-rail>
    </div>
  `);
  const mobile = mobileWrapper.querySelector("lr-app-rail") as LyraAppRail;
  fireMobileChange(mobile, true);
  await mobile.updateComplete;
  const toggle =
    mobile.shadowRoot!.querySelector<HTMLElement>('[part="toggle"]')!;
  toggle.scrollIntoView();
  let rect = toggle.getBoundingClientRect();
  try {
    await sendMouse({
      type: "move",
      position: [
        Math.round(rect.left + rect.width / 2),
        Math.round(rect.top + rect.height / 2),
      ],
    });
    await waitUntil(
      () =>
        getComputedStyle(toggle).backgroundColor === "rgb(1, 2, 3)" &&
        getComputedStyle(toggle).color === "rgb(4, 5, 6)",
      "toggle hover paint did not settle"
    );
    expect(getComputedStyle(toggle).backgroundColor).to.equal("rgb(1, 2, 3)");
    expect(getComputedStyle(toggle).color).to.equal("rgb(4, 5, 6)");
    await sendMouse({ type: "down" });
    await waitUntil(
      () =>
        getComputedStyle(toggle).backgroundColor === "rgb(7, 8, 9)" &&
        getComputedStyle(toggle).color === "rgb(10, 11, 12)",
      "toggle pressed paint did not settle"
    );
    expect(getComputedStyle(toggle).backgroundColor).to.equal("rgb(7, 8, 9)");
    expect(getComputedStyle(toggle).color).to.equal("rgb(10, 11, 12)");
  } finally {
    await resetMouse();
  }
  mobileWrapper.remove();

  const fullWrapper = await fixture<HTMLElement>(html`
    <div data-lr-theme-scope
      style="
      --lr-transition-fast: 0ms;
      --lr-app-rail-resizer-hover-bg: rgb(13, 14, 15);
      --lr-app-rail-resizer-active-bg: rgb(16, 17, 18);
    "
    >
      <lr-app-rail
        resizable
        style="inline-size: var(--lr-app-rail-width); block-size: var(--lr-size-10rem);"
      ></lr-app-rail>
    </div>
  `);
  const full = fullWrapper.querySelector("lr-app-rail") as LyraAppRail;
  full.setAttribute('data-lr-theme-scope', '');
  full.style.setProperty("--lr-transition-fast", "0ms");
  const resizer =
    full.shadowRoot!.querySelector<HTMLElement>('[part="resizer"]')!;
  const track = full.shadowRoot!.querySelector<HTMLElement>(
    '[part="resizer-track"]'
  )!;
  resizer.scrollIntoView();
  rect = resizer.getBoundingClientRect();
  try {
    await sendMouse({
      type: "move",
      position: [
        Math.round(rect.left + 10),
        Math.round(rect.top + rect.height / 2),
      ],
    });
    await waitUntil(
      () => getComputedStyle(track).backgroundColor === "rgb(13, 14, 15)",
      "resizer hover paint did not settle"
    );
    expect(getComputedStyle(track).backgroundColor).to.equal("rgb(13, 14, 15)");
    await sendMouse({ type: "down" });
    await waitUntil(
      () => getComputedStyle(track).backgroundColor === "rgb(16, 17, 18)",
      "resizer pressed paint did not settle"
    );
    expect(getComputedStyle(track).backgroundColor).to.equal("rgb(16, 17, 18)");
  } finally {
    await resetMouse();
  }
});

afterEach(() => {
  window.matchMedia = originalMatchMedia;
});

function fireIconOnlyChange(el: LyraAppRail, matches: boolean): void {
  (
    el as unknown as { onIconOnlyChange: PrivateMediaListener }
  ).onIconOnlyChange({ matches });
}

it("paints mobile panel elevation only while open in LTR and RTL", async () => {
  for (const direction of ["ltr", "rtl"] as const) {
    const el = (await fixture<LyraAppRail>(html`
      <lr-app-rail dir=${direction}></lr-app-rail>
    `)) as LyraAppRail;
    fireMobileChange(el, true);
    await el.updateComplete;
    const panel = el.shadowRoot!.querySelector<HTMLElement>('[part="panel"]')!;

    expect(getComputedStyle(panel).boxShadow, `${direction}: closed panel`)
      .to.equal("none");
    el.open = true;
    await el.updateComplete;
    expect(getComputedStyle(panel).boxShadow, `${direction}: open panel`)
      .not.to.equal("none");
    el.open = false;
    await el.updateComplete;
    expect(getComputedStyle(panel).boxShadow, `${direction}: closed again`)
      .to.equal("none");
  }
});

// -- computeAppRailMode (pure) -----------------------------------------

it("computeAppRailMode resolves full when neither breakpoint matches", () => {
  expect(computeAppRailMode(false, false)).to.equal("full");
});

it("computeAppRailMode resolves icon-only when only the icon-only breakpoint matches", () => {
  expect(computeAppRailMode(true, false)).to.equal("icon-only");
});

it("computeAppRailMode resolves mobile when the mobile breakpoint matches", () => {
  expect(computeAppRailMode(false, true)).to.equal("mobile");
});

it("computeAppRailMode prefers mobile when both breakpoints match at once", () => {
  expect(computeAppRailMode(true, true)).to.equal("mobile");
});

// -- default state / reflection -----------------------------------------

it("defaults to full mode, reflected as an attribute, with the overlay closed", async () => {
  const el = (await fixture(
    html`<lr-app-rail><a href="/a">A</a></lr-app-rail>`
  )) as LyraAppRail;
  expect(el.mode).to.equal("full");
  expect(el.getAttribute("mode")).to.equal("full");
  expect(el.open).to.be.false;
  expect(
    el
      .shadowRoot!.querySelector('[part="base"], [part="panel"]')!
      .getAttribute("part")
  ).to.equal("base");
});

it("uses the label prop as the nav landmark accessible name", async () => {
  const el = (await fixture(
    html`<lr-app-rail label="Main"><a href="/a">A</a></lr-app-rail>`
  )) as LyraAppRail;
  expect(
    el
      .shadowRoot!.querySelector('[part="base"], [part="panel"]')!
      .getAttribute("aria-label")
  ).to.equal("Main");
});

it("honors every supplied label literally before consulting localization", async () => {
  const explicit = (await fixture(html`
    <lr-app-rail
      label="Navigation"
      .strings=${{ navigation: "Navigation localisée" }}
    ></lr-app-rail>
  `)) as LyraAppRail;
  expect(
    explicit
      .shadowRoot!.querySelector('[part="base"]')!
      .getAttribute("aria-label")
  ).to.equal("Navigation");

  const fallback = (await fixture(html`
    <lr-app-rail
      .strings=${{ navigation: "Navigation localisée" }}
    ></lr-app-rail>
  `)) as LyraAppRail;
  expect(
    fallback
      .shadowRoot!.querySelector('[part="base"]')!
      .getAttribute("aria-label")
  ).to.equal("Navigation localisée");

  fallback.setAttribute("aria-label", "");
  await fallback.updateComplete;
  expect(
    fallback
      .shadowRoot!.querySelector('[part="base"]')!
      .getAttribute("aria-label")
  ).to.equal("");
});

it("hides app-rail-item labels visually in icon-only mode while retaining their accessible names", async () => {
  const el = (await fixture(html`
    <lr-app-rail force-mode="icon-only">
      <lr-app-rail-item href="/inbox" aria-label="Inbox">
        <span slot="start" aria-hidden="true">📥</span>Inbox with a long
        localized label
      </lr-app-rail-item>
    </lr-app-rail>
  `)) as LyraAppRail;
  const item = el.querySelector("lr-app-rail-item")! as HTMLElement & {
    updateComplete: Promise<unknown>;
  };
  await item.updateComplete;

  expect(item.hasAttribute("icon-only")).to.be.true;
  const label = item.shadowRoot!.querySelector('[part="label"]') as HTMLElement;
  expect(getComputedStyle(label).position).to.equal("absolute");
  expect(
    item.shadowRoot!.querySelector('[part="base"]')!.getAttribute("aria-label")
  ).to.equal("Inbox");

  el.forceMode = 'full';
  await el.updateComplete;
  await item.updateComplete;
  expect(item.hasAttribute("icon-only")).to.be.false;
  expect(getComputedStyle(label).position).to.not.equal("absolute");
});

it("suppresses a current item's indicator bar while the rail-driven icon-only attribute is set, and restores it when the rail returns to full", async () => {
  const el = (await fixture(html`
    <lr-app-rail force-mode="icon-only">
      <lr-app-rail-item href="/inbox" current aria-label="Inbox">
        <span slot="start" aria-hidden="true">📥</span>Inbox
      </lr-app-rail-item>
    </lr-app-rail>
  `)) as LyraAppRail;
  const item = el.querySelector("lr-app-rail-item")! as HTMLElement & {
    updateComplete: Promise<unknown>;
  };
  await item.updateComplete;
  expect(item.hasAttribute("icon-only")).to.be.true;
  const indicator = item.shadowRoot!.querySelector(
    '[part="current-indicator"]'
  ) as HTMLElement;
  expect(getComputedStyle(indicator).display).to.equal("none");

  el.forceMode = "full";
  await el.updateComplete;
  await item.updateComplete;
  expect(item.hasAttribute("icon-only")).to.be.false;
  expect(getComputedStyle(indicator).display).to.not.equal("none");
});

it("releases parent-owned icon-only state when an item leaves the rail", async () => {
  const wrapper = (await fixture(html`
    <div>
      <lr-app-rail force-mode="icon-only">
        <lr-app-rail-item>Inbox</lr-app-rail-item>
      </lr-app-rail>
      <div id="outside"></div>
    </div>
  `)) as HTMLElement;
  const rail = wrapper.querySelector("lr-app-rail") as LyraAppRail;
  const item = wrapper.querySelector("lr-app-rail-item") as HTMLElement;
  expect(item.hasAttribute("icon-only")).to.be.true;

  const slot = rail.shadowRoot!.querySelector<HTMLSlotElement>('[part="nav"] > slot')!;
  const released = oneEvent(slot, 'slotchange');
  wrapper.querySelector("#outside")!.append(item);
  await released;
  await rail.updateComplete;

  expect(item.hasAttribute("icon-only")).to.be.false;
});

it('hands parent-owned icon-only state directly from one rail to another', async () => {
  const wrapper = await fixture<HTMLElement>(html`
    <div>
      <lr-app-rail id="compact" force-mode="icon-only">
        <lr-app-rail-item>Inbox</lr-app-rail-item>
      </lr-app-rail>
      <lr-app-rail id="wide" force-mode="full"></lr-app-rail>
    </div>
  `);
  const compact = wrapper.querySelector<LyraAppRail>('#compact')!;
  const wide = wrapper.querySelector<LyraAppRail>('#wide')!;
  const item = compact.querySelector<HTMLElement>('lr-app-rail-item')!;
  expect(item.hasAttribute('icon-only')).to.equal(true);

  const compactSlot = compact.shadowRoot!.querySelector<HTMLSlotElement>('[part="nav"] > slot')!;
  const wideSlot = wide.shadowRoot!.querySelector<HTMLSlotElement>('[part="nav"] > slot')!;
  const released = oneEvent(compactSlot, 'slotchange');
  const assigned = oneEvent(wideSlot, 'slotchange');
  wide.append(item);
  await Promise.all([released, assigned]);
  await Promise.all([compact.updateComplete, wide.updateComplete]);

  expect(item.parentElement === wide).to.equal(true);
  expect(item.hasAttribute('icon-only')).to.equal(false);
});

it("manages destination-realm app-rail items structurally after adoption", async () => {
  const rail = (await fixture(
    html`<lr-app-rail force-mode="icon-only" mobile-breakpoint="0px"></lr-app-rail>`
  )) as LyraAppRail;
  rail.remove();
  const frame = (await fixture(html`<iframe></iframe>`)) as HTMLIFrameElement;
  const frameDocument = frame.contentDocument;
  if (!frameDocument) throw new Error("The iframe document was unavailable.");

  try {
    frameDocument.adoptNode(rail);
    frameDocument.body.append(rail);
    await rail.updateComplete;
    const slot = rail.shadowRoot!.querySelector<HTMLSlotElement>(
      '[part="nav"] > slot'
    )!;
    const item = frameDocument.createElement("lr-app-rail-item");
    item.textContent = "Destination item";
    const assigned = oneEvent(slot, "slotchange");
    rail.append(item);
    await assigned;
    await rail.updateComplete;

    expect(item.hasAttribute("icon-only")).to.be.true;

    const released = oneEvent(slot, "slotchange");
    frameDocument.body.append(item);
    await released;
    await rail.updateComplete;
    expect(item.hasAttribute("icon-only")).to.be.false;
    item.remove();
  } finally {
    rail.remove();
    frame.remove();
  }
});

// -- breakpoint-driven mode wiring ---------------------------------------

it('stays in the full fallback mode when matchMedia is unavailable', async () => {
  window.matchMedia = undefined as unknown as typeof window.matchMedia;
  const el = await fixture<LyraAppRail>(html`<lr-app-rail resizable></lr-app-rail>`);

  expect(el.mode).to.equal('full');
  expect(el.shadowRoot!.querySelector('[part="base"]')?.getAttribute('role')).to.equal('navigation');
  expect(el.shadowRoot!.querySelectorAll('[part="resizer"]').length).to.equal(1);
});

it("resolves the correct mode on the first rendered frame, before any matchMedia change event", async () => {
  // Regression guard mirroring split.test.ts's first-paint collapse-state test: `mode` is derived
  // from `matchMedia().matches` synchronously in connectedCallback -> setupMediaQueries (there is
  // no ResizeObserver on this element), so the VERY FIRST render must already land on the correct
  // mode -- not 'full' first and the real mode only after a change event/second frame. The stub's
  // add/removeEventListener are no-ops, so the only path to a non-'full' mode here is that initial
  // synchronous `.matches` read; pre-matching every `max-width` query makes both breakpoints match,
  // and computeAppRailMode(true, true) resolves to 'mobile'.
  const savedMatchMedia = window.matchMedia;
  window.matchMedia = ((query: string) =>
    ({
      matches: query.includes("max-width"),
      media: query,
      addEventListener: () => {},
      removeEventListener: () => {},
    } as unknown as MediaQueryList)) as typeof window.matchMedia;
  try {
    const el = (await fixture(
      html`<lr-app-rail><a href="/a">A</a></lr-app-rail>`
    )) as LyraAppRail;
    // Assert on the very first update -- no second `await el.updateComplete` and no manual
    // matchMedia change-event dispatch between fixture creation and this assertion.
    expect(el.mode).to.equal("mobile");
    expect(el.getAttribute("mode"), "first frame, not a second frame").to.equal(
      "mobile"
    );
  } finally {
    window.matchMedia = savedMatchMedia;
  }
});

it("switches to icon-only and emits lr-mode-change when the icon-only query starts matching", async () => {
  const el = (await fixture(
    html`<lr-app-rail><a href="/a">A</a></lr-app-rail>`
  )) as LyraAppRail;
  const promise = oneEvent(el, "lr-mode-change");
  fireIconOnlyChange(el, true);
  const ev = await promise;

  expect(el.mode).to.equal("icon-only");
  expect((ev.detail as LyraAppRailModeChangeDetail).mode).to.equal('icon-only');
  await el.updateComplete;
  // `mode` has no Lit-managed accessor at all (see its getter doc), so its attribute
  // reflection is entirely manual -- an explicit, change-gated `setAttribute('mode', ...)` call
  // inside `updated()`. This confirms that manual reflection actually fires for a live
  // breakpoint-driven transition, not just for an attribute a consumer set before upgrade.
  expect(el.getAttribute("mode")).to.equal("icon-only");
});

it("switches to mobile when the mobile query matches, overriding a matching icon-only query", async () => {
  const el = (await fixture(
    html`<lr-app-rail><a href="/a">A</a></lr-app-rail>`
  )) as LyraAppRail;
  fireIconOnlyChange(el, true);
  await el.updateComplete;
  fireMobileChange(el, true);
  await el.updateComplete;

  expect(el.mode).to.equal("mobile");
});

it("does not emit lr-mode-change for a redundant reassignment to the current mode", async () => {
  const el = (await fixture(
    html`<lr-app-rail><a href="/a">A</a></lr-app-rail>`
  )) as LyraAppRail;
  let count = 0;
  el.addEventListener("lr-mode-change", () => count++);

  el.forceMode = 'full';
  await el.updateComplete;

  expect(count).to.equal(0);
});

it("detaches the old MediaQueryList listener and attaches a new one when icon-only-breakpoint changes", async () => {
  const created: Array<{
    query: string;
    addCalls: number;
    removeCalls: number;
  }> = [];
  window.matchMedia = ((query: string) => {
    const entry = { query, addCalls: 0, removeCalls: 0 };
    created.push(entry);
    return {
      matches: false,
      media: query,
      addEventListener: () => entry.addCalls++,
      removeEventListener: () => entry.removeCalls++,
    } as unknown as MediaQueryList;
  }) as typeof window.matchMedia;

  const el = (await fixture(
    html`<lr-app-rail><a href="/a">A</a></lr-app-rail>`
  )) as LyraAppRail;
  // One MediaQueryList per breakpoint on initial connect.
  expect(created.length).to.equal(2);
  expect(created[0]!.addCalls).to.equal(1);

  el.iconOnlyBreakpoint = "1200px";
  await el.updateComplete;

  // Both old lists are torn down together (teardownMediaQueries has no
  // per-query granularity) and two fresh ones created for the new pair.
  expect(created.length).to.equal(4);
  expect(created[0]!.removeCalls).to.equal(1);
  expect(created[1]!.removeCalls).to.equal(1);
  expect(created[2]!.query).to.equal("(max-width: 1200px)");
});

it("does not arm breakpoint listeners for updates while detached and uses the latest values on reconnect", async () => {
  const created: Array<{
    query: string;
    addCalls: number;
    removeCalls: number;
  }> = [];
  window.matchMedia = ((query: string) => {
    const entry = { query, addCalls: 0, removeCalls: 0 };
    created.push(entry);
    return {
      matches: false,
      media: query,
      addEventListener: () => entry.addCalls++,
      removeEventListener: () => entry.removeCalls++,
    } as unknown as MediaQueryList;
  }) as typeof window.matchMedia;

  const el = (await fixture(html`<lr-app-rail></lr-app-rail>`)) as LyraAppRail;
  expect(created.length).to.equal(2);
  el.remove();
  expect(created[0]!.removeCalls).to.equal(1);
  expect(created[1]!.removeCalls).to.equal(1);

  el.iconOnlyBreakpoint = "777px";
  el.mobileBreakpoint = "333px";
  await el.updateComplete;
  expect(
    created.length,
    "a detached update must not bind ambient listeners"
  ).to.equal(2);

  document.body.append(el);
  await el.updateComplete;
  expect(created.map(({ query }) => query)).to.deep.equal([
    "(max-width: 960px)",
    "(max-width: 600px)",
    "(max-width: 777px)",
    "(max-width: 333px)",
  ]);
  expect(created[2]!.addCalls).to.equal(1);
  expect(created[3]!.addCalls).to.equal(1);
  el.remove();
});

it("ignores a queued old-owner media-query callback after adoption while current callbacks still apply", async () => {
  type MediaRecord = {
    query: string;
    listeners: Set<(event: MediaQueryListEvent) => void>;
  };
  const install = (
    owner: Window
  ): { records: MediaRecord[]; restore(): void } => {
    const original = owner.matchMedia;
    const records: MediaRecord[] = [];
    owner.matchMedia = ((query: string) => {
      const record: MediaRecord = { query, listeners: new Set() };
      records.push(record);
      return {
        matches: false,
        media: query,
        addEventListener: (
          _type: string,
          listener: (event: MediaQueryListEvent) => void
        ) => record.listeners.add(listener),
        removeEventListener: (
          _type: string,
          listener: (event: MediaQueryListEvent) => void
        ) => record.listeners.delete(listener),
      } as unknown as MediaQueryList;
    }) as typeof owner.matchMedia;
    return {
      records,
      restore(): void {
        owner.matchMedia = original;
      },
    };
  };

  const ambient = install(window);
  const frame = (await fixture(html`<iframe></iframe>`)) as HTMLIFrameElement;
  const frameDocument = frame.contentDocument;
  const frameWindow = frame.contentWindow;
  if (!frameDocument || !frameWindow)
    throw new Error("The iframe realm was unavailable.");
  const destination = install(frameWindow);
  let el: LyraAppRail | undefined;

  try {
    el = (await fixture(html`<lr-app-rail></lr-app-rail>`)) as LyraAppRail;
    const stale = [...ambient.records[0]!.listeners][0]!;
    frameDocument.adoptNode(el);
    frameDocument.body.append(el);
    await el.updateComplete;
    expect(ambient.records[0]!.listeners.size).to.equal(0);
    expect(destination.records.length).to.equal(2);

    stale({
      matches: true,
      media: ambient.records[0]!.query,
    } as MediaQueryListEvent);
    await el.updateComplete;
    expect(
      el.mode,
      "a queued callback from the old owner must be inert"
    ).to.equal("full");

    const current = [...destination.records[0]!.listeners][0]!;
    current({
      matches: true,
      media: destination.records[0]!.query,
    } as MediaQueryListEvent);
    await el.updateComplete;
    expect(el.mode).to.equal("icon-only");

    const currentMobile = [...destination.records[1]!.listeners][0]!;
    currentMobile({
      matches: true,
      media: destination.records[1]!.query,
    } as MediaQueryListEvent);
    await el.updateComplete;
    expect(el.mode).to.equal("mobile");
  } finally {
    el?.remove();
    destination.restore();
    ambient.restore();
    frame.remove();
  }
});

// -- forcing / auto sentinel ----------------------------------------------

it("forcing mode pins only the full/icon-only axis, ignoring the icon-only breakpoint", async () => {
  const el = (await fixture(
    html`<lr-app-rail><a href="/a">A</a></lr-app-rail>`
  )) as LyraAppRail;
  el.forceMode = 'full';
  await el.updateComplete;

  fireIconOnlyChange(el, true);
  await el.updateComplete;

  expect(el.mode).to.equal("full");
});

for (const pinned of ['full', 'icon-only'] as const) {
  it(`force-mode="${pinned}" still reports mobile while the mobile breakpoint matches`, async () => {
    const el = (await fixture(
      html`<lr-app-rail force-mode=${pinned}><a href="/a">A</a></lr-app-rail>`
    )) as LyraAppRail;
    expect(el.mode).to.equal(pinned);

    fireMobileChange(el, true);
    await el.updateComplete;
    expect(el.mode).to.equal("mobile");
    expect(el.getAttribute("mode")).to.equal("mobile");

    fireMobileChange(el, false);
    await el.updateComplete;
    expect(el.mode, "leaving the breakpoint restores the pin").to.equal(pinned);
    expect(el.getAttribute("mode")).to.equal(pinned);
  });

  it(`pinning ${pinned} while the mobile breakpoint already matches keeps mobile`, async () => {
    const el = (await fixture(
      html`<lr-app-rail><a href="/a">A</a></lr-app-rail>`
    )) as LyraAppRail;
    fireMobileChange(el, true);
    await el.updateComplete;
    expect(el.mode).to.equal("mobile");

    el.forceMode = pinned;
    await el.updateComplete;
    expect(el.mode).to.equal("mobile");

    fireMobileChange(el, false);
    await el.updateComplete;
    expect(el.mode).to.equal(pinned);
  });
}

it("force-mode keeps mobile when the mobile breakpoint matches at mount", async () => {
  window.matchMedia = ((query: string) =>
    ({
      matches: query.includes("max-width: 99999px"),
      media: query,
      addEventListener: () => {},
      removeEventListener: () => {},
    } as unknown as MediaQueryList)) as typeof window.matchMedia;
  const el = (await fixture(
    html`<lr-app-rail force-mode="full" mobile-breakpoint="99999px"><a href="/a">A</a></lr-app-rail>`
  )) as LyraAppRail;
  expect(el.mode).to.equal("mobile");
  expect(el.getAttribute("mode")).to.equal("mobile");
  el.mobileBreakpoint = "1px";
  await el.updateComplete;
  expect(el.mode).to.equal("full");
});

it('assigning "auto" releases a forced mode and re-syncs to the live breakpoint state', async () => {
  const el = (await fixture(
    html`<lr-app-rail><a href="/a">A</a></lr-app-rail>`
  )) as LyraAppRail;
  fireIconOnlyChange(el, true);
  await el.updateComplete;
  expect(el.mode).to.equal("icon-only");

  el.forceMode = 'full'; // pin full despite the live icon-only match
  await el.updateComplete;
  expect(el.mode).to.equal("full");

  el.forceMode = 'auto';
  await el.updateComplete;
  expect(el.mode).to.equal("icon-only"); // resumes tracking, immediately re-reads the still-matching query
});

it('makes "currently auto-tracking" observable via forceMode, distinct from a pinned value', async () => {
  const el = (await fixture(
    html`<lr-app-rail></lr-app-rail>`
  )) as LyraAppRail;
  // Unset (never assigned) is auto-tracking.
  expect(el.forceMode).to.be.undefined;

  el.forceMode = 'icon-only';
  expect(el.forceMode).to.equal('icon-only');

  // Explicitly releasing the pin reads back as the literal "auto" sentinel, not just undefined --
  // this is the specific observable this accessor split was built for.
  el.forceMode = 'auto';
  expect(el.forceMode).to.equal('auto');
});

describe('lr-app-rail header suppression, peek radius, and forced-colors cues', () => {
  it('hides the header with without-header or when every slotted header child is hidden', async () => {
    const rail = await fixture<LyraAppRail>(html`
      <lr-app-rail collapsible>
        <span slot="header">Brand</span>
        <a href="/a">A</a>
      </lr-app-rail>
    `);
    await rail.updateComplete;
    const header = rail.shadowRoot!.querySelector<HTMLElement>('[part="header"]')!;
    expect(getComputedStyle(header).display).to.not.equal('none');

    rail.withoutHeader = true;
    await rail.updateComplete;
    expect(rail.hasAttribute('without-header')).to.equal(true);
    expect(getComputedStyle(header).display).to.equal('none');

    const hiddenSlotRail = await fixture<LyraAppRail>(html`
      <lr-app-rail>
        <span slot="header" hidden>Hidden Brand</span>
        <a href="/a">A</a>
      </lr-app-rail>
    `);
    await hiddenSlotRail.updateComplete;
    const hiddenHeader = hiddenSlotRail.shadowRoot!.querySelector<HTMLElement>('[part="header"]')!;
    expect(hiddenHeader.hidden).to.equal(true);
    expect(getComputedStyle(hiddenHeader).display).to.equal('none');
  });

  it('applies --lr-app-rail-peek-radius while peeking and preserves card frame radius when unset', async () => {
    const rail = await fixture<LyraAppRail>(html`
      <lr-app-rail auto-hide peek-open-delay="0" style="--lr-app-rail-peek-radius: 14px">
        <a href="/a">A</a>
      </lr-app-rail>
    `);
    await rail.updateComplete;
    const base = rail.shadowRoot!.querySelector<HTMLElement>('[part="base"]')!;
    base.dispatchEvent(new PointerEvent('pointerenter', { pointerType: 'mouse', clientX: 5, clientY: 5 }));
    base.dispatchEvent(new PointerEvent('pointermove', { pointerType: 'mouse', clientX: 12, clientY: 5, movementX: 7 }));
    await rail.updateComplete;
    expect(rail.peeking).to.equal(true);
    expect(getComputedStyle(base).borderStartEndRadius).to.equal('14px');

    const cardRail = await fixture<LyraAppRail>(html`
      <lr-app-rail auto-hide frame="card" peek-open-delay="0" style="--lr-app-rail-frame-radius: 10px">
        <a href="/a">A</a>
      </lr-app-rail>
    `);
    await cardRail.updateComplete;
    const cardBase = cardRail.shadowRoot!.querySelector<HTMLElement>('[part="base"]')!;
    cardBase.dispatchEvent(new PointerEvent('pointerenter', { pointerType: 'mouse', clientX: 5, clientY: 5 }));
    cardBase.dispatchEvent(new PointerEvent('pointermove', { pointerType: 'mouse', clientX: 12, clientY: 5, movementX: 7 }));
    await cardRail.updateComplete;
    expect(cardRail.peeking).to.equal(true);
    expect(getComputedStyle(cardBase).borderStartEndRadius).to.equal('10px');
  });

  it('paints a forced-colors hover outline on collapse-toggle', async () => {
    const rail = await fixture<LyraAppRail>(html`
      <lr-app-rail collapsible>
        <span slot="header">Brand</span>
        <a href="/a">A</a>
      </lr-app-rail>
    `);
    await rail.updateComplete;
    const toggle = rail.shadowRoot!.querySelector<HTMLButtonElement>('[part="collapse-toggle"]')!;
    try {
      await setForcedColors('active');
      await resetMouse();
      const rect = toggle.getBoundingClientRect();
      await sendMouse({ type: 'move', position: [Math.round(rect.left + rect.width / 2), Math.round(rect.top + rect.height / 2)] });
      await waitUntil(() => toggle.matches(':hover'));
      expect(getComputedStyle(toggle).outlineStyle).to.equal('solid');
    } finally {
      await resetMouse();
      await setForcedColors('none');
    }
  });
});

it('announces the mode it shows when forceMode replaces the breakpoint mode before the first render', async () => {
  const saved = window.matchMedia;
  window.matchMedia = ((query: string) => ({
    matches: query.includes('960px'), media: query,
    addEventListener: () => {}, removeEventListener: () => {},
  } as unknown as MediaQueryList)) as typeof window.matchMedia;
  const el = document.createElement('lr-app-rail');
  const modes: string[] = [];
  el.addEventListener('lr-mode-change', event => modes.push(event.detail.mode));
  try {
    document.body.append(el);
    expect(el.mode).to.equal('icon-only');
    el.forceMode = 'full';
    await el.updateComplete;
    expect([el.mode, el.getAttribute('mode'), modes.at(-1)]).to.deep.equal(['full', 'full', 'full']);
  } finally {
    el.remove();
    window.matchMedia = saved;
  }
});

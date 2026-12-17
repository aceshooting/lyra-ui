import { expectStaleAttribute } from '../../../../test/expected-stale-attributes.js';
import { expectLocaleFallback } from '../../../../test/expected-locale-fallbacks.js';
import { fixture, expect, html, oneEvent, waitUntil } from '@open-wc/testing';
import '../../lr-app-rail.js';
import { computeAppRailMode, type LyraAppRail, type LyraAppRailModeChangeDetail, type LyraAppRailToggleDetail } from '../../lr-app-rail.js';
import { resetMouse, sendMouse } from '../../../../test/wtr-mouse.js';
import { sendKeys } from '@web/test-runner-commands';
import { normalizeColor, type PrivateMediaListener, fireMobileChange } from '../../../../test/app-rail-fixtures.js';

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

it('ignores an invalid forceMode assignment', async () => {
  const el = (await fixture(
    html`<lr-app-rail><a href="/a">A</a></lr-app-rail>`
  )) as LyraAppRail;
  (el as unknown as { forceMode: string }).forceMode = 'bogus';
  await el.updateComplete;
  expect(el.mode).to.equal("full");
  // The invalid assignment must not corrupt forceMode's own readback either -- it stays
  // undefined (still auto-tracking), not the literal rejected string. Assigning a valid pin
  // afterward must still work normally, proving the rejected write left no residue behind.
  expect(el.forceMode).to.be.undefined;
  el.forceMode = 'icon-only';
  await el.updateComplete;
  expect(el.forceMode).to.equal('icon-only');
  expect(el.mode).to.equal('icon-only');
});

it('leaves a previously-pinned forceMode value unchanged after a later invalid assignment', async () => {
  const el = (await fixture(
    html`<lr-app-rail><a href="/a">A</a></lr-app-rail>`
  )) as LyraAppRail;
  el.forceMode = 'icon-only';
  await el.updateComplete;
  expect(el.forceMode).to.equal('icon-only');

  (el as unknown as { forceMode: string }).forceMode = 'bogus';
  await el.updateComplete;

  expect(el.forceMode, 'an invalid write must not overwrite the prior pinned value').to.equal(
    'icon-only'
  );
  expect(el.mode).to.equal('icon-only');
});

it('does not rewrite the reflected mode attribute on an update where mode did not change', async () => {
  const el = (await fixture(
    html`<lr-app-rail><a href="/a">A</a></lr-app-rail>`
  )) as LyraAppRail;
  await el.updateComplete;
  expect(el.getAttribute('mode')).to.equal('full');

  const mutations: MutationRecord[] = [];
  const observer = new MutationObserver((records) => mutations.push(...records));
  observer.observe(el, { attributes: true, attributeFilter: ['mode'] });
  try {
    // Two updates that never touch `mode` -- a same-value `mode` attribute rewrite here would
    // also fire once per pointermove tick during an active resize drag, which the component
    // does not need to do.
    el.withoutToggle = true;
    await el.updateComplete;
    el.withoutToggle = false;
    await el.updateComplete;
  } finally {
    observer.disconnect();
  }

  expect(
    mutations.length,
    'mode must not be rewritten when its resolved value did not change'
  ).to.equal(0);
});

it("force-closes an open overlay and emits lr-toggle when mode leaves mobile, ignoring preventDefault", async () => {
  const el = (await fixture(
    html`<lr-app-rail><a href="/a">A</a></lr-app-rail>`
  )) as LyraAppRail;
  fireMobileChange(el, true);
  await el.updateComplete;
  el.open = true;
  await el.updateComplete;
  // Unlike a user-initiated close, leaving 'mobile' while open is a forced consistency fix-up
  // (documented: "closes the overlay as a side effect... rather than leaving a now-invisible
  // overlay primed to reappear") -- it must not be vetoable, or `open` could get stuck `true`
  // while `mode` is no longer `'mobile'`, where `open` is documented as meaningless.
  el.addEventListener("lr-toggle", (e) => e.preventDefault());

  const promise = oneEvent(el, "lr-toggle");
  fireMobileChange(el, false);
  const ev = await promise;

  expect(el.open).to.be.false;
  expect((ev.detail as LyraAppRailToggleDetail).expanded).to.be.false;
  expect(ev.cancelable, "a forced mode-change close cannot be vetoed").to.be
    .false;
});

it("preserves a focused nav item when a responsive mode exit closes the mobile overlay", async () => {
  const el = (await fixture(
    html`<lr-app-rail><button>Inbox</button></lr-app-rail>`
  )) as LyraAppRail;
  const navItem = el.querySelector("button") as HTMLButtonElement;

  fireMobileChange(el, true);
  await el.updateComplete;
  const toggle = el.shadowRoot!.querySelector(
    '[part="toggle"]'
  ) as HTMLButtonElement;
  toggle.click();
  await el.updateComplete;
  expect(
    document.activeElement === navItem,
    "the open overlay focuses its surviving nav item"
  ).to.equal(true);

  fireMobileChange(el, false);
  await el.updateComplete;

  expect(el.mode).to.equal("full");
  expect(el.open).to.be.false;
  expect(getComputedStyle(toggle).display).to.equal("none");
  expect(
    document.activeElement === navItem,
    "focus must not return to the now-hidden mobile toggle"
  ).to.equal(true);
});

it("keeps the promoted navigation root focused when no nav item can receive focus after a responsive close", async () => {
  const el = (await fixture(
    html`<lr-app-rail><p>Navigation only</p></lr-app-rail>`
  )) as LyraAppRail;

  fireMobileChange(el, true);
  await el.updateComplete;
  const toggle = el.shadowRoot!.querySelector(
    '[part="toggle"]'
  ) as HTMLButtonElement;
  toggle.click();
  await el.updateComplete;
  const panel = el.shadowRoot!.querySelector('[part="panel"]') as HTMLElement;
  expect(el.shadowRoot!.activeElement?.id).to.equal(panel.id);

  fireMobileChange(el, false);
  await el.updateComplete;

  const base = el.shadowRoot!.querySelector('[part="base"]') as HTMLElement;
  expect(el.shadowRoot!.activeElement?.id).to.equal(base.id);
});

// -- mobile overlay: toggle button ----------------------------------------

it("the toggle button opens and closes the overlay, updating aria-expanded/aria-label", async () => {
  const el = (await fixture(
    html`<lr-app-rail><a href="/a">A</a></lr-app-rail>`
  )) as LyraAppRail;
  fireMobileChange(el, true);
  await el.updateComplete;
  const toggle = el.shadowRoot!.querySelector(
    '[part="toggle"]'
  ) as HTMLButtonElement;
  expect(toggle.getAttribute("aria-expanded")).to.equal("false");
  expect(toggle.getAttribute("aria-label")).to.equal("Toggle navigation");

  toggle.click();
  await el.updateComplete;
  expect(el.open).to.be.true;
  expect(toggle.getAttribute("aria-expanded")).to.equal("true");
  expect(toggle.getAttribute("aria-label")).to.equal("Toggle navigation");

  toggle.click();
  await el.updateComplete;
  expect(el.open).to.be.false;
});

it("keeps the close toggle above the open mobile panel", async () => {
  // Renders both parts and reads their real, resolved z-index rather than regexing the
  // stylesheet's source text -- a regression that broke the actual stacking (e.g. the panel
  // ending up above the toggle) would go undetected by a source-text-only check.
  const el = (await fixture(
    html`<lr-app-rail open><a href="/a">A</a></lr-app-rail>`
  )) as LyraAppRail;
  fireMobileChange(el, true);
  await el.updateComplete;
  await el.updateComplete;
  const toggle = el.shadowRoot!.querySelector('[part="toggle"]') as HTMLElement;
  const panel = el.shadowRoot!.querySelector('[part="panel"]') as HTMLElement;
  const toggleZ = Number(getComputedStyle(toggle).zIndex);
  const panelZ = Number(getComputedStyle(panel).zIndex);
  expect(Number.isNaN(toggleZ), "toggle must resolve to a real numeric z-index")
    .to.be.false;
  expect(Number.isNaN(panelZ), "panel must resolve to a real numeric z-index")
    .to.be.false;
  expect(toggleZ).to.be.greaterThan(panelZ);
});

it("reparents the toggle inside [part=panel] while open, and back to a sibling once closed", async () => {
  const el = (await fixture(
    html`<lr-app-rail><button>a</button></lr-app-rail>`
  )) as LyraAppRail;
  fireMobileChange(el, true);
  await el.updateComplete;
  const toggle = el.shadowRoot!.querySelector('[part="toggle"]') as HTMLElement;
  const panel = el.shadowRoot!.querySelector(
    '[part="base"], [part="panel"]'
  ) as HTMLElement;
  expect(
    toggle.parentElement === panel,
    "closed: the toggle stays a sibling ahead of the panel, not its child"
  ).to.equal(false);

  el.open = true;
  await el.updateComplete;
  expect(
    toggle.parentElement === panel,
    "open: the toggle becomes the panel's own first child"
  ).to.equal(true);
  expect(
    panel.firstElementChild === toggle,
    "the toggle is the FIRST child, ahead of header/nav/footer"
  ).to.equal(true);

  el.open = false;
  await el.updateComplete;
  expect(
    toggle.parentElement === panel,
    "closed again: the toggle moves back out of the panel"
  ).to.equal(false);
});

it("reparents the same toggle node into an already-open panel on first mount", async () => {
  // A real matchMedia mobile match (rather than fireMobileChange's post-mount fabricated
  // callback) so the very first render already settles into mobile+open together -- exercising
  // placeToggle()'s updated() catch-up call, since its own willUpdate() call runs before this
  // component's very first render, when its @query refs aren't resolvable yet.
  window.matchMedia = ((query: string) =>
    ({
      matches: true,
      media: query,
      addEventListener: () => {},
      removeEventListener: () => {},
    } as unknown as MediaQueryList)) as typeof window.matchMedia;
  const el = (await fixture(
    html`<lr-app-rail open><button>a</button></lr-app-rail>`
  )) as LyraAppRail;
  await el.updateComplete;
  expect(el.mode).to.equal("mobile");
  const toggle = el.shadowRoot!.querySelector('[part="toggle"]') as HTMLElement;
  const panel = el.shadowRoot!.querySelector('[part="panel"]') as HTMLElement;
  expect(toggle.parentElement === panel).to.equal(true);
});

it("reserves its own row ahead of the header slot instead of overlapping it", async () => {
  const el = (await fixture(html`
    <lr-app-rail open>
      <span slot="header" style="display:block;">Brand</span>
      <button>a</button>
    </lr-app-rail>
  `)) as LyraAppRail;
  fireMobileChange(el, true);
  await el.updateComplete;
  await el.updateComplete;
  const toggle = el.shadowRoot!.querySelector('[part="toggle"]') as HTMLElement;
  const header = el.shadowRoot!.querySelector('[part="header"]') as HTMLElement;
  const toggleRect = toggle.getBoundingClientRect();
  const headerRect = header.getBoundingClientRect();
  expect(
    toggleRect.bottom <= headerRect.top + 0.5,
    "the toggle occupies its own row above the header row, not an overlay on top of it"
  ).to.equal(true);
});

it("toggling emits lr-toggle with the new open state", async () => {
  const el = (await fixture(
    html`<lr-app-rail><a href="/a">A</a></lr-app-rail>`
  )) as LyraAppRail;
  fireMobileChange(el, true);
  await el.updateComplete;
  const toggle = el.shadowRoot!.querySelector(
    '[part="toggle"]'
  ) as HTMLButtonElement;

  const promise = oneEvent(el, "lr-toggle");
  toggle.click();
  const ev = await promise;

  expect((ev.detail as LyraAppRailToggleDetail).expanded).to.be.true;
});

it("fires lr-toggle-request as cancelable and keeps the overlay open when a host calls preventDefault()", async () => {
  const el = (await fixture(
    html`<lr-app-rail><a href="/a">A</a></lr-app-rail>`
  )) as LyraAppRail;
  fireMobileChange(el, true);
  await el.updateComplete;
  const toggle = el.shadowRoot!.querySelector(
    '[part="toggle"]'
  ) as HTMLButtonElement;
  el.addEventListener("lr-toggle-request", (e) => e.preventDefault());

  const listener = oneEvent(el, "lr-toggle-request");
  toggle.click();
  const ev = await listener;

  expect(ev.cancelable).to.be.true;
  expect(el.open).to.be.false;
});

it("keeps a re-entrant mode change from a cancelable lr-toggle-request listener closed", async () => {
  const el = (await fixture(
    html`<lr-app-rail><a href="/a">A</a></lr-app-rail>`
  )) as LyraAppRail;
  fireMobileChange(el, true);
  await el.updateComplete;
  const toggle = el.shadowRoot!.querySelector(
    '[part="toggle"]'
  ) as HTMLButtonElement;
  el.addEventListener("lr-toggle-request", () => {
    fireMobileChange(el, false);
  });

  toggle.click();
  await el.updateComplete;

  expect(el.mode).to.equal("full");
  expect(el.open).to.be.false;
});

it("setting open directly does not emit lr-toggle (mirrors lr-dialog open/close split)", async () => {
  const el = (await fixture(
    html`<lr-app-rail><a href="/a">A</a></lr-app-rail>`
  )) as LyraAppRail;
  fireMobileChange(el, true);
  await el.updateComplete;
  let fired = false;
  el.addEventListener("lr-toggle", () => (fired = true));

  el.open = true;
  await el.updateComplete;

  expect(fired).to.be.false;
});

// -- RTL mobile panel offset ------------------------------------------------

it('flips the mobile panel\'s offscreen transform under dir="rtl", mirroring the LTR closed-state transform', async () => {
  // Reaching mobile mode goes through fireMobileChange() (a post-connect breakpoint-match
  // mutation, since `mode` can no longer be forced via markup -- see forceMode's own doc), so the
  // panel's part flips from "base" to "panel" and its parked `transform` applies as a live style
  // change. The slide transition is scoped to a real open/close (`[data-sliding]`), so that flip
  // snaps rather than animates; app-rail-mobile-shadow.test.ts locks that. The token is zeroed
  // anyway so this read of the parked transform never depends on that guard.
  const ltrEl = (await fixture(
    html`<lr-app-rail style="--lr-transition-base: 0ms;"><button>a</button></lr-app-rail>`
  )) as LyraAppRail;
  fireMobileChange(ltrEl, true);
  await ltrEl.updateComplete;
  await ltrEl.updateComplete;
  const ltrPanel = ltrEl.shadowRoot!.querySelector(
    '[part="panel"]'
  ) as HTMLElement;
  const ltrTransform = getComputedStyle(ltrPanel).transform;

  // dir="rtl" is set on the fixture markup itself (not mutated after
  // connection) so the RTL computed style is this element's very first
  // style resolution. A post-connect direction flip on a closed panel no
  // longer animates either -- only a real open/close marks the panel
  // `data-sliding` -- but authoring it up front keeps this comparison about
  // the RTL rule alone, not about that transition scoping, which
  // app-rail-mobile-shadow.test.ts covers.
  const rtlEl = (await fixture(
    html`<lr-app-rail dir="rtl" style="--lr-transition-base: 0ms;"><button>a</button></lr-app-rail>`
  )) as LyraAppRail;
  fireMobileChange(rtlEl, true);
  await rtlEl.updateComplete;
  await rtlEl.updateComplete;
  const rtlPanel = rtlEl.shadowRoot!.querySelector(
    '[part="panel"]'
  ) as HTMLElement;
  const rtlTransform = getComputedStyle(rtlPanel).transform;

  expect(rtlPanel.matches(":dir(rtl)")).to.be.true;
  expect(rtlTransform).to.not.equal(ltrTransform);

  // Both resolve to a 2D matrix() whose tx component (m41) is the only
  // difference -- LTR slides fully offscreen to the left (negative), RTL's
  // :host(:dir(rtl)) override mirrors that to the right (positive), by the
  // exact same magnitude since only the sign of the translateX flips.
  const ltrTx = new DOMMatrixReadOnly(ltrTransform).m41;
  const rtlTx = new DOMMatrixReadOnly(rtlTransform).m41;
  expect(ltrTx).to.be.lessThan(0);
  expect(rtlTx).to.be.greaterThan(0);
  expect(rtlTx).to.equal(-ltrTx);
});

// -- mobile overlay: dismissal paths ---------------------------------------

it("closes on backdrop click", async () => {
  const el = (await fixture(
    html`<lr-app-rail open><a href="/a">A</a></lr-app-rail>`
  )) as LyraAppRail;
  fireMobileChange(el, true);
  await el.updateComplete;
  await el.updateComplete;
  (el.shadowRoot!.querySelector('[part="backdrop"]') as HTMLElement).click();
  await el.updateComplete;
  expect(el.open).to.be.false;
});

it("closes on Escape while open, ignores Escape while closed", async () => {
  const el = (await fixture(
    html`<lr-app-rail open><a href="/a">A</a></lr-app-rail>`
  )) as LyraAppRail;
  fireMobileChange(el, true);
  await el.updateComplete;
  await el.updateComplete;
  document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" }));
  await el.updateComplete;
  expect(el.open).to.be.false;

  let fired = false;
  el.addEventListener("lr-toggle", () => (fired = true));
  document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" }));
  await el.updateComplete;
  expect(fired).to.be.false;
});

it("closes when a nav item is clicked while open, but not while closed", async () => {
  const el = (await fixture(
    html`<lr-app-rail><button>Item</button></lr-app-rail>`
  )) as LyraAppRail;
  fireMobileChange(el, true);
  await el.updateComplete;
  const item = el.querySelector("button") as HTMLButtonElement;

  item.click();
  await el.updateComplete;
  expect(el.open).to.be.false; // no-op while already closed

  el.open = true;
  await el.updateComplete;
  item.click();
  await el.updateComplete;
  expect(el.open).to.be.false;
});

it("does not close on a click inside the header or footer slot while open", async () => {
  const el = (await fixture(
    html`<lr-app-rail open>
      <span slot="header"><button>header-btn</button></span>
      <button>nav-btn</button>
      <span slot="footer"><button>footer-btn</button></span>
    </lr-app-rail>`
  )) as LyraAppRail;
  fireMobileChange(el, true);
  await el.updateComplete;
  await el.updateComplete;
  (el.querySelector('[slot="header"] button') as HTMLButtonElement).click();
  await el.updateComplete;
  expect(el.open).to.be.true;
});

// -- focus trap -------------------------------------------------------------

it("moves focus to the first focusable nav item when the overlay opens", async () => {
  const el = (await fixture(
    html`<lr-app-rail
      ><button>first</button><button>second</button></lr-app-rail
    >`
  )) as LyraAppRail;
  fireMobileChange(el, true);
  await el.updateComplete;
  const first = el.querySelector("button") as HTMLButtonElement;

  el.open = true;
  await el.updateComplete;

  expect(document.activeElement === first).to.equal(true);
});

it("focuses the panel itself as a fallback when there is nothing focusable", async () => {
  const el = (await fixture(
    html`<lr-app-rail><p>no controls</p></lr-app-rail>`
  )) as LyraAppRail;
  fireMobileChange(el, true);
  await el.updateComplete;
  el.open = true;
  await el.updateComplete;
  const panel = el.shadowRoot!.querySelector('[part="panel"]') as HTMLElement;
  const active = el.shadowRoot!.activeElement as HTMLElement | null;
  // Compared by id, not `.to.equal(panel)` -- a live-DOM-node equality failure would carry two
  // Elements into @web/test-runner-mocha's session-finished message, which structuredClone can't
  // serialize, silently hanging the whole file until the per-file watchdog kills it.
  expect(active !== null, "the panel must be the focused element").to.equal(
    true
  );
  expect(active!.id).to.equal(panel.id);
  expect(active!.getAttribute("part")).to.equal("panel");
});

it("traps Tab focus across the toggle, header, nav, and footer, wrapping last->first and first->last", async () => {
  // The toggle is reparented inside [part="panel"] as its first child while open (see
  // placeToggle()), so it is now the true first stop in the shared focus trap's Tab cycle --
  // ahead of the header slot -- and Tab from the last stop must cycle to IT, not to header-btn.
  const el = (await fixture(
    html`<lr-app-rail open>
      <span slot="header"><button>header-btn</button></span>
      <button>nav-btn</button>
      <span slot="footer"><button>footer-btn</button></span>
    </lr-app-rail>`
  )) as LyraAppRail;
  fireMobileChange(el, true);
  await el.updateComplete;
  await el.updateComplete;
  const toggle = el.shadowRoot!.querySelector('[part="toggle"]') as HTMLButtonElement;
  const last = el.querySelector('[slot="footer"] button') as HTMLButtonElement;

  last.focus();
  const tabForward = new KeyboardEvent("keydown", {
    key: "Tab",
    bubbles: true,
    cancelable: true,
  });
  document.dispatchEvent(tabForward);
  expect(tabForward.defaultPrevented).to.be.true;
  expect(
    el.shadowRoot!.activeElement === toggle,
    "Tab from the last stop cycles to the in-panel close control, not header-btn"
  ).to.equal(true);

  const tabBackward = new KeyboardEvent("keydown", {
    key: "Tab",
    shiftKey: true,
    bubbles: true,
    cancelable: true,
  });
  document.dispatchEvent(tabBackward);
  expect(tabBackward.defaultPrevented).to.be.true;
  expect(document.activeElement === last).to.equal(true);
});

it("returns focus to the toggle button after closing", async () => {
  const el = (await fixture(
    html`<lr-app-rail><button>a</button></lr-app-rail>`
  )) as LyraAppRail;
  fireMobileChange(el, true);
  await el.updateComplete;
  const toggle = el.shadowRoot!.querySelector(
    '[part="toggle"]'
  ) as HTMLButtonElement;

  toggle.click();
  await el.updateComplete;
  toggle.click();
  await el.updateComplete;

  // The toggle button lives in this element's own shadow root (unlike the
  // slotted light-DOM nav items focused elsewhere in this file) -- focusing
  // it makes `document.activeElement` resolve to the *host*, not the button
  // itself, so the check has to look inside the shadow root directly.
  expect(el.shadowRoot!.activeElement === toggle).to.equal(true);
});

it("returns focus to whatever triggered it (via Escape) even when opened by setting `open` directly rather than clicking the built-in toggle", async () => {
  const el = (await fixture(
    html`<lr-app-rail><button>a</button></lr-app-rail>`
  )) as LyraAppRail;
  fireMobileChange(el, true);
  await el.updateComplete;
  const outsideTrigger = document.createElement("button");
  document.body.appendChild(outsideTrigger);
  outsideTrigger.focus();

  el.open = true;
  await el.updateComplete;
  document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" }));
  await el.updateComplete;

  expect(el.open).to.be.false;
  expect(document.activeElement === outsideTrigger).to.equal(true);
  outsideTrigger.remove();
});

// -- external trigger association (`trigger`/`for`) -------------------------

it("returns focus to a direct `trigger` reference on close, opened without any click", async () => {
  const el = (await fixture(
    html`<lr-app-rail without-toggle><button>a</button></lr-app-rail>`
  )) as LyraAppRail;
  fireMobileChange(el, true);
  await el.updateComplete;
  const external = document.createElement("button");
  document.body.appendChild(external);
  el.trigger = external;

  el.open = true;
  await el.updateComplete;
  el.open = false;
  await el.updateComplete;

  expect(document.activeElement === external).to.equal(true);
  external.remove();
});

it("resolves an external trigger by id via `for`, the label/htmlFor-style alternative to `trigger`", async () => {
  const external = document.createElement("button");
  external.id = "open-rail";
  document.body.appendChild(external);
  const el = (await fixture(
    html`<lr-app-rail without-toggle for="open-rail"><button>a</button></lr-app-rail>`
  )) as LyraAppRail;
  fireMobileChange(el, true);
  await el.updateComplete;

  el.open = true;
  await el.updateComplete;
  el.open = false;
  await el.updateComplete;

  expect(document.activeElement === external).to.equal(true);
  external.remove();
});

it("prefers a direct `trigger` over `for` when both resolve to different elements", async () => {
  const forTarget = document.createElement("button");
  forTarget.id = "open-rail-2";
  document.body.appendChild(forTarget);
  const direct = document.createElement("button");
  document.body.appendChild(direct);
  const el = (await fixture(
    html`<lr-app-rail without-toggle for="open-rail-2"><button>a</button></lr-app-rail>`
  )) as LyraAppRail;
  fireMobileChange(el, true);
  await el.updateComplete;
  el.trigger = direct;

  el.open = true;
  await el.updateComplete;
  el.open = false;
  await el.updateComplete;

  expect(document.activeElement === direct).to.equal(true);
  forTarget.remove();
  direct.remove();
});

it("prefers the built-in toggle's own click over a configured `trigger` when it was the click that opened it", async () => {
  const el = (await fixture(
    html`<lr-app-rail><button>a</button></lr-app-rail>`
  )) as LyraAppRail;
  fireMobileChange(el, true);
  await el.updateComplete;
  const external = document.createElement("button");
  document.body.appendChild(external);
  el.trigger = external;
  const toggle = el.shadowRoot!.querySelector('[part="toggle"]') as HTMLButtonElement;

  toggle.click();
  await el.updateComplete;
  toggle.click();
  await el.updateComplete;

  expect(el.shadowRoot!.activeElement === toggle).to.equal(true);
  external.remove();
});

// -- scroll lock --------------------------------------------------------

it("locks document scroll while the overlay is open and releases it on close", async () => {
  const el = (await fixture(
    html`<lr-app-rail><button>a</button></lr-app-rail>`
  )) as LyraAppRail;
  fireMobileChange(el, true);
  await el.updateComplete;
  el.open = true;
  await el.updateComplete;
  expect(document.documentElement.style.overflow).to.equal("hidden");

  el.open = false;
  await el.updateComplete;
  expect(document.documentElement.style.overflow).to.equal("");
});

it("releases the scroll lock on disconnect while the overlay is open", async () => {
  const el = (await fixture(
    html`<lr-app-rail open><button>a</button></lr-app-rail>`
  )) as LyraAppRail;
  fireMobileChange(el, true);
  await el.updateComplete;
  await el.updateComplete;
  expect(document.documentElement.style.overflow).to.equal("hidden");

  el.remove();

  expect(document.documentElement.style.overflow).to.equal("");
});

it("restores the scroll lock and keydown trap when reparented while the overlay is still open", async () => {
  // A real matchMedia mobile match (rather than fireMobileChange's fabricated callback) so the
  // mobile breakpoint keeps matching when the reparent below makes connectedCallback's
  // setupMediaQueries() re-derive mobileMatches from a freshly created MediaQueryList --
  // fireMobileChange's own {matches: true} would not survive that re-derivation, since it never
  // touched the (stubbed) matchMedia return value itself.
  window.matchMedia = ((query: string) =>
    ({
      matches: true,
      media: query,
      addEventListener: () => {},
      removeEventListener: () => {},
    } as unknown as MediaQueryList)) as typeof window.matchMedia;
  const el = (await fixture(
    html`<lr-app-rail open><button>a</button></lr-app-rail>`
  )) as LyraAppRail;
  await el.updateComplete;
  expect(document.documentElement.style.overflow).to.equal("hidden");

  const otherContainer = document.createElement("div");
  document.body.appendChild(otherContainer);
  otherContainer.appendChild(el); // reparenting an already-connected node fires disconnectedCallback then connectedCallback synchronously
  expect(el.open).to.be.true;
  expect(document.documentElement.style.overflow).to.equal("hidden");

  document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" }));
  await el.updateComplete;
  expect(el.open).to.be.false;
  expect(document.documentElement.style.overflow).to.equal("");

  otherContainer.remove();
});

// -- part swap / inert / aria semantics ------------------------------------

it('uses part="base" while inline and part="panel" while mobile -- never both', async () => {
  const el = (await fixture(
    html`<lr-app-rail><button>a</button></lr-app-rail>`
  )) as LyraAppRail;
  expect(
    el
      .shadowRoot!.querySelector('[part="base"], [part="panel"]')!
      .getAttribute("part")
  ).to.equal("base");

  fireMobileChange(el, true);
  await el.updateComplete;
  expect(
    el
      .shadowRoot!.querySelector('[part="base"], [part="panel"]')!
      .getAttribute("part")
  ).to.equal("panel");
});

it("marks the panel inert while mobile and closed, interactive once open", async () => {
  const el = (await fixture(
    html`<lr-app-rail><button>a</button></lr-app-rail>`
  )) as LyraAppRail;
  fireMobileChange(el, true);
  await el.updateComplete;
  const nav = el.shadowRoot!.querySelector(
    '[part="base"], [part="panel"]'
  ) as HTMLElement;
  expect(nav.inert).to.be.true;

  el.open = true;
  await el.updateComplete;
  expect(nav.inert).to.be.false;
});

it("is never inert outside mobile mode", async () => {
  const el = (await fixture(
    html`<lr-app-rail><button>a</button></lr-app-rail>`
  )) as LyraAppRail;
  expect(
    (
      el.shadowRoot!.querySelector(
        '[part="base"], [part="panel"]'
      ) as HTMLElement
    ).inert
  ).to.be.false;
});

it("only sets dialog role/aria-modal while the mobile overlay is actually open", async () => {
  const el = (await fixture(
    html`<lr-app-rail><button>a</button></lr-app-rail>`
  )) as LyraAppRail;
  fireMobileChange(el, true);
  await el.updateComplete;
  const nav = el.shadowRoot!.querySelector(
    '[part="base"], [part="panel"]'
  ) as HTMLElement;
  // A plain landmark role (not "dialog") while closed -- a literal <nav> tag
  // can't have its implicit role swapped for "dialog" without an
  // aria-allowed-role violation, so this is a <div role="navigation"> instead.
  expect(nav.getAttribute("role")).to.equal("navigation");
  expect(nav.hasAttribute("aria-modal")).to.be.false;

  el.open = true;
  await el.updateComplete;
  expect(nav.getAttribute("role")).to.equal("dialog");
  expect(nav.getAttribute("aria-modal")).to.equal("true");
});

// -- header/footer slot presence --------------------------------------------

it("hides the header/footer wrappers when nothing is slotted, shows them once slotted", async () => {
  const el = (await fixture(
    html`<lr-app-rail><button>a</button></lr-app-rail>`
  )) as LyraAppRail;
  const header = el.shadowRoot!.querySelector('[part="header"]') as HTMLElement;
  const footer = el.shadowRoot!.querySelector('[part="footer"]') as HTMLElement;
  expect(header.hasAttribute("hidden")).to.be.true;
  expect(footer.hasAttribute("hidden")).to.be.true;

  const logo = document.createElement("span");
  logo.slot = "header";
  el.appendChild(logo);
  el.shadowRoot!.querySelector('slot[name="header"]')!.dispatchEvent(
    new Event("slotchange")
  );
  await waitUntil(() => !header.hasAttribute("hidden"), "the header wrapper shows once slotted");
});

it("renders the header wrapper visible on first paint when header content is present before upgrade", async () => {
  const el = (await fixture(
    html`<lr-app-rail
      ><span slot="header">Brand</span><button>a</button></lr-app-rail
    >`
  )) as LyraAppRail;
  const header = el.shadowRoot!.querySelector('[part="header"]') as HTMLElement;
  expect(header.hasAttribute("hidden")).to.be.false;
});

// -- accessibility ------------------------------------------------------

it("is accessible in full mode, empty", async () => {
  const el = (await fixture(html`<lr-app-rail></lr-app-rail>`)) as LyraAppRail;
  await expect(el).to.be.accessible();
});

it("is accessible in full mode with header/nav/footer content", async () => {
  const el = (await fixture(html`
    <lr-app-rail>
      <span slot="header">Brand</span>
      <a href="/inbox" aria-label="Inbox">Inbox</a>
      <a href="/settings" aria-label="Settings">Settings</a>
      <span slot="footer">Account</span>
    </lr-app-rail>
  `)) as LyraAppRail;
  await el.updateComplete;
  await expect(el).to.be.accessible();
});

it("is accessible with the mobile overlay open", async () => {
  const el = (await fixture(html`
    <lr-app-rail open>
      <span slot="header">Brand</span>
      <a href="/inbox" aria-label="Inbox">Inbox</a>
      <span slot="footer">Account</span>
    </lr-app-rail>
  `)) as LyraAppRail;
  fireMobileChange(el, true);
  await el.updateComplete;
  await el.updateComplete;
  await expect(el).to.be.accessible();
});

// -- external trigger ARIA (aria-expanded / aria-controls) ------------------
// The resolved external trigger has to announce the overlay's expanded state and what it
// controls; `lr-popover` is the reference for the same association.

function expectControls(trigger: HTMLElement, rail: LyraAppRail, panel: HTMLElement): void {
  const reflected = trigger as HTMLElement & { ariaControlsElements?: Element[] | null };
  if (Reflect.has(reflected, 'ariaControlsElements')) {
    expect(reflected.ariaControlsElements?.length ?? 0).to.equal(
      1,
      'external trigger should control exactly one element'
    );
    // A light-DOM trigger cannot hold a raw reference into another element's shadow tree: the
    // engine retargets it to the nearest public shadow host, which is what `<lr-popover>`'s own
    // trigger wiring documents. Either resolution proves the relationship reached the trigger.
    const controlled = reflected.ariaControlsElements?.[0] ?? null;
    expect(controlled === rail || controlled === panel).to.equal(
      true,
      'external trigger should control the rail surface'
    );
    return;
  }
  expect(trigger.getAttribute('aria-controls')).to.equal(panel.id);
}

it('gives a direct `trigger` reference aria-expanded and aria-controls in mobile mode', async () => {
  const external = document.createElement('button');
  document.body.appendChild(external);
  const el = (await fixture(
    html`<lr-app-rail without-toggle><button>a</button></lr-app-rail>`
  )) as LyraAppRail;
  el.trigger = external;
  fireMobileChange(el, true);
  await el.updateComplete;

  expect(external.getAttribute('aria-expanded')).to.equal('false');
  expectControls(external, el, el.shadowRoot!.querySelector('[part="panel"]') as HTMLElement);

  el.open = true;
  await el.updateComplete;
  expect(external.getAttribute('aria-expanded')).to.equal('true');

  el.open = false;
  await el.updateComplete;
  expect(external.getAttribute('aria-expanded')).to.equal('false');
  external.remove();
});

it('gives a `for`-resolved trigger the same association', async () => {
  const external = document.createElement('button');
  external.id = 'rail-aria-for';
  document.body.appendChild(external);
  const el = (await fixture(
    html`<lr-app-rail without-toggle for="rail-aria-for"><button>a</button></lr-app-rail>`
  )) as LyraAppRail;
  fireMobileChange(el, true);
  await el.updateComplete;

  expect(external.getAttribute('aria-expanded')).to.equal('false');
  expectControls(external, el, el.shadowRoot!.querySelector('[part="panel"]') as HTMLElement);
  external.remove();
});

it('releases the external trigger ARIA when the rail leaves mobile mode', async () => {
  const external = document.createElement('button');
  document.body.appendChild(external);
  const el = (await fixture(
    html`<lr-app-rail without-toggle><button>a</button></lr-app-rail>`
  )) as LyraAppRail;
  el.trigger = external;
  fireMobileChange(el, true);
  await el.updateComplete;
  expect(external.getAttribute('aria-expanded')).to.equal('false');

  fireMobileChange(el, false);
  await el.updateComplete;
  expect(external.hasAttribute('aria-expanded')).to.equal(
    false,
    'a rail with no overlay to open leaves no stale disclosure state behind'
  );
  external.remove();
});

it('releases the external trigger ARIA when the rail disconnects', async () => {
  const external = document.createElement('button');
  document.body.appendChild(external);
  const el = (await fixture(
    html`<lr-app-rail without-toggle><button>a</button></lr-app-rail>`
  )) as LyraAppRail;
  el.trigger = external;
  fireMobileChange(el, true);
  await el.updateComplete;
  expect(external.getAttribute('aria-expanded')).to.equal('false');

  el.open = true;
  el.remove();
  expect(external.hasAttribute('aria-expanded')).to.equal(false);
  expect(external.hasAttribute('aria-controls')).to.equal(false);
  await el.updateComplete;
  expect(external.hasAttribute('aria-expanded')).to.equal(false);
  expect(external.hasAttribute('aria-controls')).to.equal(false);
  expect(external.ariaControlsElements?.length ?? 0).to.equal(0);
  external.remove();
});

// -- desktop collapse control ----------------------------------------------

it('renders no collapse toggle unless `collapsible` is set', async () => {
  const el = (await fixture(
    html`<lr-app-rail><button>a</button></lr-app-rail>`
  )) as LyraAppRail;
  await el.updateComplete;
  expect(el.shadowRoot!.querySelector('[part="collapse-toggle"]') === null).to.equal(true);
  expect(el.collapsible).to.equal(false);
});

it('flips preferredMode between full and icon-only from the collapse toggle', async () => {
  const el = (await fixture(
    html`<lr-app-rail collapsible><button>a</button></lr-app-rail>`
  )) as LyraAppRail;
  await el.updateComplete;
  const toggle = el.shadowRoot!.querySelector('[part="collapse-toggle"]') as HTMLButtonElement;
  expect(toggle.getAttribute('aria-expanded')).to.equal('true');

  toggle.click();
  await el.updateComplete;
  expect(el.preferredMode).to.equal('icon-only');
  expect(el.mode).to.equal('icon-only');
  const collapsed = el.shadowRoot!.querySelector('[part="collapse-toggle"]') as HTMLButtonElement;
  expect(collapsed.getAttribute('aria-expanded')).to.equal('false');

  collapsed.click();
  await el.updateComplete;
  expect(el.preferredMode).to.equal('full');
  expect(el.mode).to.equal('full');
});

it('points the collapse toggle at the nav list it re-presents, never at its own ancestor', async () => {
  const el = (await fixture(
    html`<lr-app-rail collapsible><button>a</button></lr-app-rail>`
  )) as LyraAppRail;
  await el.updateComplete;
  const toggle = el.shadowRoot!.querySelector('[part="collapse-toggle"]') as HTMLButtonElement;
  const controlled = toggle.getAttribute('aria-controls')!;
  const target = el.shadowRoot!.getElementById(controlled);
  // Ids, never the nodes themselves: a chai failure carrying a live DOM node hangs the whole file.
  expect(target === null).to.equal(false);
  expect(target!.getAttribute('part')).to.equal('nav');
  expect(target!.contains(toggle)).to.equal(false);
  const base = el.shadowRoot!.querySelector('[part="base"]') as HTMLElement;
  expect(controlled === base.id).to.equal(false);
});

it('persists the collapse preference through storage-key and persist="preferred-mode"', async () => {
  localStorage.removeItem('lr-app-rail:collapse-pref');
  const el = (await fixture(html`
    <lr-app-rail collapsible storage-key="collapse-pref" persist="preferred-mode">
      <button>a</button>
    </lr-app-rail>
  `)) as LyraAppRail;
  await el.updateComplete;
  el.toggleCollapse();
  await el.updateComplete;
  expect(el.preferredMode).to.equal('icon-only');
  expect(localStorage.getItem('lr-app-rail:collapse-pref')).to.contain('icon-only');

  const restored = (await fixture(html`
    <lr-app-rail collapsible storage-key="collapse-pref" persist="preferred-mode">
      <button>a</button>
    </lr-app-rail>
  `)) as LyraAppRail;
  await restored.updateComplete;
  expect(restored.mode).to.equal('icon-only');
  localStorage.removeItem('lr-app-rail:collapse-pref');
});

it('renders no collapse toggle in mobile mode and `toggleCollapse()` is inert there', async () => {
  const el = (await fixture(
    html`<lr-app-rail collapsible><button>a</button></lr-app-rail>`
  )) as LyraAppRail;
  fireMobileChange(el, true);
  await el.updateComplete;
  expect(el.shadowRoot!.querySelector('[part="collapse-toggle"]') === null).to.equal(true);

  el.toggleCollapse();
  await el.updateComplete;
  expect(el.preferredMode == null).to.equal(true);
  expect(el.mode).to.equal('mobile');
});

it('honors a strings override for the collapse toggle name', async () => {
  const el = (await fixture(html`
    <lr-app-rail
      collapsible
      .strings=${{ toggleNavigation: 'Basculer la navigation' }}
    >
      <button>a</button>
    </lr-app-rail>
  `)) as LyraAppRail;
  await el.updateComplete;
  const toggle = el.shadowRoot!.querySelector('[part="collapse-toggle"]') as HTMLButtonElement;
  expect(toggle.getAttribute('aria-label')).to.equal('Basculer la navigation');

  el.toggleCollapse();
  await el.updateComplete;
  const collapsed = el.shadowRoot!.querySelector('[part="collapse-toggle"]') as HTMLButtonElement;
  expect(collapsed.getAttribute('aria-label')).to.equal('Basculer la navigation');
});

it('activates the collapse toggle from the keyboard when it holds focus', async () => {
  const el = (await fixture(
    html`<lr-app-rail collapsible><button>a</button></lr-app-rail>`
  )) as LyraAppRail;
  await el.updateComplete;
  const toggle = el.shadowRoot!.querySelector('[part="collapse-toggle"]') as HTMLButtonElement;
  toggle.focus();
  expect(el.shadowRoot!.activeElement === toggle).to.equal(true);
  // A real key press, and no programmatic .click(): a synthetic KeyboardEvent never produces a
  // native click, so a dispatch-then-click pair asserts nothing about the keyboard -- it would
  // still pass with this button replaced by a <div role="button"> carrying no key handler.
  await sendKeys({ press: 'Enter' });
  await waitUntil(
    () => el.mode === 'icon-only',
    'Enter on the focused collapse toggle collapses the rail'
  );
});

it('keeps the collapse toggle reachable and accessible in a populated rail', async () => {
  const el = (await fixture(html`
    <lr-app-rail collapsible>
      <span slot="header">Brand</span>
      <lr-app-rail-item href="/a">Alpha</lr-app-rail-item>
      <span slot="footer">Account</span>
    </lr-app-rail>
  `)) as LyraAppRail;
  await el.updateComplete;
  await expect(el).to.be.accessible();
});

it('points the collapse glyph the opposite way under dir="rtl"', async () => {
  // Every reading is captured as a string the moment it is taken: getComputedStyle() returns a
  // LIVE declaration, so holding one across the toggle below would silently re-read the new state.
  const glyphTransform = (el: LyraAppRail): string =>
    getComputedStyle(el.shadowRoot!.querySelector('[part="collapse-icon"]') as HTMLElement)
      .transform;
  const ltr = (await fixture(
    html`<lr-app-rail collapsible><button>a</button></lr-app-rail>`
  )) as LyraAppRail;
  const rtl = (await fixture(
    html`<lr-app-rail dir="rtl" collapsible><button>a</button></lr-app-rail>`
  )) as LyraAppRail;
  await ltr.updateComplete;
  await rtl.updateComplete;
  const ltrExpanded = glyphTransform(ltr);
  const rtlExpanded = glyphTransform(rtl);

  ltr.toggleCollapse();
  rtl.toggleCollapse();
  await ltr.updateComplete;
  await rtl.updateComplete;
  const ltrCollapsed = glyphTransform(ltr);
  const rtlCollapsed = glyphTransform(rtl);

  expect(ltrExpanded).to.not.equal(ltrCollapsed);
  expect(rtlExpanded).to.equal(ltrCollapsed);
  expect(rtlCollapsed).to.equal(ltrExpanded);
});

it('restores the external trigger ARIA after the rail reconnects at an unchanged mode', async () => {
  // The mobile query matches for the whole test, so the reconnect below lands on the mode the rail
  // already held -- setEffectiveMode() early-returns, no update is scheduled, and updated() (the
  // only other caller of syncExternalTriggerA11y) never runs. Nothing but connectedCallback's own
  // catch-up can bring the lease back, which is exactly the regression this guards.
  window.matchMedia = ((query: string) =>
    ({
      matches: query.includes('600px'),
      media: query,
      addEventListener: () => {},
      removeEventListener: () => {},
    } as unknown as MediaQueryList)) as typeof window.matchMedia;
  const external = document.createElement('button');
  document.body.appendChild(external);
  const el = (await fixture(
    html`<lr-app-rail without-toggle><button>a</button></lr-app-rail>`
  )) as LyraAppRail;
  el.trigger = external;
  await el.updateComplete;
  expect(el.mode).to.equal('mobile');
  expect(external.getAttribute('aria-expanded')).to.equal('false');

  const parent = el.parentElement!;
  el.remove();
  await el.updateComplete;
  expect(external.hasAttribute('aria-expanded')).to.equal(false);

  parent.appendChild(el);
  await el.updateComplete;
  expect(el.mode).to.equal('mobile');
  await waitUntil(
    () => external.getAttribute('aria-expanded') === 'false',
    'the reconnected rail re-acquires the external trigger lease on its own'
  );
  external.remove();
});

it('re-acquires the external trigger ARIA when a reconnect is followed by a breakpoint change', async () => {
  const external = document.createElement('button');
  document.body.appendChild(external);
  const el = (await fixture(
    html`<lr-app-rail without-toggle><button>a</button></lr-app-rail>`
  )) as LyraAppRail;
  el.trigger = external;
  fireMobileChange(el, true);
  await el.updateComplete;
  const parent = el.parentElement!;
  el.remove();
  await el.updateComplete;
  expect(external.hasAttribute('aria-expanded')).to.equal(false);

  // The default stub reports every query unmatched, so this reconnect genuinely leaves mobile
  // mode: the association must stay off until the rail is back in mobile.
  parent.appendChild(el);
  await el.updateComplete;
  expect(el.mode).to.equal('full');
  expect(external.hasAttribute('aria-expanded')).to.equal(false);
  fireMobileChange(el, true);
  await el.updateComplete;
  expect(external.getAttribute('aria-expanded')).to.equal('false');
  external.remove();
});

describe("app-rail canonical names and the retired hide-toggle attribute", () => {
  const resizer = (el: LyraAppRail) =>
    el.shadowRoot!.querySelector('[part="resizer"]') as HTMLElement;
  const base = (el: LyraAppRail) =>
    el.shadowRoot!.querySelector('[part="base"]') as HTMLElement;

  it("keeps the mobile toggle visible when only hide-toggle is set", async () => {
    const hidden: string[] = [];
    for (let index = 0; index < 2; index += 1) {
      const el = (await fixture(html`<lr-app-rail hide-toggle></lr-app-rail>`)) as LyraAppRail;
      fireMobileChange(el, true);
      await el.updateComplete;
      await el.updateComplete;
      expect(el.withoutToggle).to.equal(false);
      expect(el.hasAttribute("without-toggle")).to.equal(false);
      hidden.push(getComputedStyle(el.shadowRoot!.querySelector('[part="toggle"]') as HTMLElement).display);
    }
    expect(hidden.every(display => display !== "none")).to.equal(true);
  });

  it("accepts CSS lengths on rail-width, min-rail-width and max-rail-width, resolved live", async () => {
    const el = (await fixture(html`
      <lr-app-rail force-mode="full" resizable rail-width="15rem" min-rail-width="12rem" max-rail-width="20rem"></lr-app-rail>
    `)) as LyraAppRail;
    await el.updateComplete;
    const rootSize = Number.parseFloat(getComputedStyle(document.documentElement).fontSize);
    expect(el.railWidth).to.equal("15rem");
    expect(resizer(el).getAttribute("aria-valuemin")).to.equal(String(12 * rootSize));
    expect(resizer(el).getAttribute("aria-valuemax")).to.equal(String(20 * rootSize));
    expect(resizer(el).getAttribute("aria-valuenow")).to.equal(String(15 * rootSize));
    expect(base(el).style.getPropertyValue("inline-size")).to.equal(`${15 * rootSize}px`);
    const previous = document.documentElement.style.fontSize;
    try {
      document.documentElement.style.fontSize = "20px";
      el.requestUpdate();
      await el.updateComplete;
      expect(resizer(el).getAttribute("aria-valuenow")).to.equal("300");
    } finally {
      document.documentElement.style.fontSize = previous;
    }
  });

  it("parses a plain number on the width attributes as pixels", async () => {
    const el = (await fixture(html`<lr-app-rail resizable rail-width="240" min-rail-width="200"></lr-app-rail>`)) as LyraAppRail;
    expect(el.railWidth).to.equal(240);
    expect(el.minRailWidth).to.equal(200);
  });

  it("ignores hide-toggle attribute changes after the first render", async () => {
    const el = (await fixture(html`<lr-app-rail hide-toggle></lr-app-rail>`)) as LyraAppRail;
    await el.updateComplete;
    expect(el.hasAttribute("without-toggle")).to.equal(false);
    el.removeAttribute("hide-toggle");
    await el.updateComplete;
    expect(el.withoutToggle).to.equal(false);
    expect(el.hasAttribute("without-toggle")).to.equal(false);
    el.setAttribute("hide-toggle", "");
    await el.updateComplete;
    expect(el.withoutToggle).to.equal(false);
  });

  it("does not recolor the base and panel through the retired -background custom properties", async () => {
    const el = (await fixture(
      html`<lr-app-rail data-lr-surface="solid"
        open
        style="--lr-app-rail-background: rgb(10, 20, 30); --lr-app-rail-panel-background: rgb(40, 50, 60);"
        ><button>a</button></lr-app-rail
      >`
    )) as LyraAppRail;
    expect(normalizeColor(getComputedStyle(base(el)).backgroundColor)).to.not.equal("rgb(10, 20, 30)");
    el.style.setProperty("--lr-app-rail-bg", "rgb(1, 2, 3)");
    expect(normalizeColor(getComputedStyle(base(el)).backgroundColor), "the canonical name wins").to.equal("rgb(1, 2, 3)");
    fireMobileChange(el, true);
    await el.updateComplete;
    await el.updateComplete;
    const panel = el.shadowRoot!.querySelector('[part="panel"]') as HTMLElement;
    expect(normalizeColor(getComputedStyle(panel).backgroundColor)).to.not.equal("rgb(40, 50, 60)");
  });

  it("reports the overlay state as expanded", async () => {
    const el = (await fixture(html`<lr-app-rail><button>a</button></lr-app-rail>`)) as LyraAppRail;
    fireMobileChange(el, true);
    await el.updateComplete;
    const details: string[] = [];
    el.addEventListener("lr-toggle", (event) => details.push(JSON.stringify((event as CustomEvent).detail)));
    const toggle = el.shadowRoot!.querySelector('[part="toggle"]') as HTMLButtonElement;
    toggle.click();
    await el.updateComplete;
    expect(details).to.deep.equal([JSON.stringify({ expanded: true })]);
    fireMobileChange(el, false);
    await el.updateComplete;
    expect(details.at(-1)).to.equal(JSON.stringify({ expanded: false }));
  });
});

it('themes the collapse control and stacks it beneath the brand in the icon rail', async () => {
  const rail = await fixture<LyraAppRail>(html`
    <lr-app-rail collapsible
      style="--lr-app-rail-collapse-toggle-size: 48px; --lr-app-rail-collapse-toggle-color: rgb(30, 40, 50);">
      <span slot="header">Brand</span>
    </lr-app-rail>
  `);
  const button = rail.shadowRoot!.querySelector<HTMLButtonElement>('[part="collapse-toggle"]')!;
  expect(getComputedStyle(button).inlineSize).to.equal('48px');
  expect(getComputedStyle(button).blockSize).to.equal('48px');
  expect(getComputedStyle(button).color).to.equal('rgb(30, 40, 50)');
  button.click();
  await rail.updateComplete;
  const brand = rail.querySelector('span')!.getBoundingClientRect();
  const control = button.getBoundingClientRect();
  expect(control.top).to.be.at.least(brand.bottom);
  expect(control.left + control.width / 2).to.be.closeTo(brand.left + brand.width / 2, 1);
});

it('lets the public collapse-icon part override the default chevron transform', async () => {
  const wrapper = await fixture(html`
    <div>
      <style>lr-app-rail::part(collapse-icon) { transform: none; }</style>
      <lr-app-rail collapsible><span slot="header">Brand</span></lr-app-rail>
    </div>
  `);
  const glyph = wrapper.querySelector('lr-app-rail')!.shadowRoot!.querySelector('[part="collapse-icon"]')!;
  expect(getComputedStyle(glyph).transform).to.equal('none');
});

it('keeps a custom collapse glyph upright and the toggle named in RTL', async () => {
  const rail = await fixture<LyraAppRail>(html`
    <lr-app-rail dir="rtl" collapsible>
      <span slot="collapse-icon">▣</span>
    </lr-app-rail>
  `);
  const button = rail.shadowRoot!.querySelector<HTMLButtonElement>('[part="collapse-toggle"]')!;
  const wrapper = button.querySelector<HTMLElement>('[part="collapse-icon"]')!;
  const slot = wrapper.querySelector('slot');
  expect(slot?.assignedElements().map(element => element.textContent)).to.deep.equal(['▣']);
  expect(wrapper.getAttribute('aria-hidden')).to.equal('true');
  expect(button.getAttribute('aria-label')).to.equal('Toggle navigation');
  expect(getComputedStyle(wrapper).transform).to.equal('none');
  button.click();
  await rail.updateComplete;
  expect(button.getAttribute('aria-expanded')).to.equal('false');
  expect(getComputedStyle(wrapper).transform).to.equal('none');

  const reassigned = oneEvent(slot!, 'slotchange');
  rail.querySelector('[slot="collapse-icon"]')!.remove();
  await reassigned;
  await waitUntil(() => getComputedStyle(wrapper).transform === 'matrix(-1, 0, 0, -1, 0, 0)',
    'the default chevron turns again once the custom glyph is gone');
});

it('applies separator shorthands to the logical edges in RTL', async () => {
  const rail = await fixture<LyraAppRail>(html`
    <lr-app-rail dir="rtl" style="--lr-app-rail-header-border: none;
      --lr-app-rail-footer-border: 2px dashed red; --lr-app-rail-edge-border: 3px solid blue;">
      <span slot="header">Brand</span>
      <span slot="footer">Settings</span>
    </lr-app-rail>
  `);
  const root = rail.shadowRoot!;
  expect(getComputedStyle(root.querySelector('[part="header"]')!).borderBottomStyle).to.equal('none');
  expect(getComputedStyle(root.querySelector('[part="footer"]')!).borderTop).to.equal('2px dashed rgb(255, 0, 0)');
  expect(getComputedStyle(root.querySelector('[part="base"]')!).borderLeft).to.equal('3px solid rgb(0, 0, 255)');
});

it('preserves the plain frame edge default when the resizer is present', async () => {
  const rail = await fixture<LyraAppRail>(html`<lr-app-rail frame="plain" resizable></lr-app-rail>`);
  const base = rail.shadowRoot!.querySelector('[part="base"]')!;
  expect(getComputedStyle(base).borderInlineEndWidth).to.equal('0px');
  rail.style.setProperty('--lr-app-rail-edge-border', '2px solid red');
  expect(getComputedStyle(base).borderInlineEndWidth).to.equal('2px');
});

it('keeps the declared default for a blank numeric attribute instead of coercing it to 0', async () => {
  const el = await fixture(html`<lr-app-rail peek-open-delay="" peek-close-delay=""></lr-app-rail>`);
  const props = el as unknown as Record<string, unknown>;
  expect(['peekOpenDelay', 'peekCloseDelay'].map((key) => props[key])).to.deep.equal([150, 300]);
});

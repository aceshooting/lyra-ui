import { expectStaleAttribute } from '../../../../test/expected-stale-attributes.js';
import { expectLocaleFallback } from '../../../../test/expected-locale-fallbacks.js';
import { fixture, expect, html, oneEvent } from '@open-wc/testing';
import '../../lr-app-rail.js';
import { type LyraAppRail, type LyraAppRailToggleDetail } from '../../lr-app-rail.js';
import { fireMobileChange } from '../../../../test/app-rail-fixtures.js';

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

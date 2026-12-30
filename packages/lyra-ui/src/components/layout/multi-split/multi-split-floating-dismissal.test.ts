import { recordInlineStyleWrites } from '../../../../test/inline-style-writes.js';
import { expectLocaleFallback } from '../../../../test/expected-locale-fallbacks.js';
import { fixture, expect, html, elementUpdated, waitUntil } from '@open-wc/testing';
import { resetMouse, sendMouse } from '../../../../test/wtr-mouse.js';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import { setForcedColors } from '../../../../test/wtr-media.js';
import '../../lr-multi-split.js';
import type { LyraMultiSplit, LyraMultiSplitToggleDetail } from '../../lr-multi-split.js';
import { mockWidth, installStubResizeObserver, fireCollapseResize } from '../../../../test/multi-split-fixtures.js';
import { installResizeObserverSpy } from '../../../../test/multi-split-fixtures.js';

// A press that fails mid-test must not leave the pointer down or hovering for the next test.
afterEach(() => resetMouse());

expectLocaleFallback('ar-EG', ['resizeDivider', 'resizeValuePercent']);

it("keeps the floating panel's default inline-size at its own live percent, unset regression", async () => {
  const spy = installResizeObserverSpy();
  try {
    // Fixed size: see the fixed-size comment on the "wide -> rail -> floating" test above.
    const el = (await fixture(
      html`<lr-multi-split
        collapse="start"
        style="inline-size: 300px; block-size: 200px"
        ><div>A</div>
        <div>B</div></lr-multi-split
      >`
    )) as LyraMultiSplit;
    await elementUpdated(el);
    fireCollapseResize(spy.callbacks[0]!, 300); // floating
    el.open = true;
    await elementUpdated(el);

    const [panelA] = [...el.children] as [HTMLElement];
    const percent = el.sizes[0]!;
    // The seam's fallback reproduces the pre-existing literal percent exactly when unset.
    expect(panelA.style.getPropertyValue("inline-size")).to.equal(
      `var(--lr-multi-split-floating-panel-inline-size, ${percent}%)`
    );
    expect(parseFloat(getComputedStyle(panelA).width)).to.be.closeTo(
      (percent / 100) * 300,
      0.5
    );
  } finally {
    spy.restore();
  }
});

it("lets a consumer override the floating panel's inline-size via --lr-multi-split-floating-panel-inline-size without !important", async () => {
  const spy = installResizeObserverSpy();
  try {
    const el = (await fixture(
      html`<lr-multi-split
        collapse="start"
        style="inline-size: 300px; block-size: 200px; --lr-multi-split-floating-panel-inline-size: 220px;"
        ><div>A</div>
        <div>B</div></lr-multi-split
      >`
    )) as LyraMultiSplit;
    await elementUpdated(el);
    fireCollapseResize(spy.callbacks[0]!, 300); // floating
    el.open = true;
    await elementUpdated(el);

    const [panelA] = [...el.children] as [HTMLElement];
    // No !important anywhere -- the override reaches the rendered box through the seam alone.
    expect(getComputedStyle(panelA).width).to.equal("220px");

    // The owned inline style is rewritten on every render (it mirrors the live sizes[i] percent
    // as its fallback) -- prove the override survives a subsequent re-render, not just first paint.
    el.open = false;
    await elementUpdated(el);
    el.open = true;
    await elementUpdated(el);
    expect(getComputedStyle(panelA).width).to.equal("220px");
  } finally {
    spy.restore();
  }
});

it("honors a custom rail-width for the rail state", async () => {
  const spy = installStubResizeObserver();
  try {
    const el = (await fixture(
      html`<lr-multi-split collapse="start" rail-width="4rem"
        ><div>A</div>
        <div>B</div></lr-multi-split
      >`
    )) as LyraMultiSplit;
    await elementUpdated(el);
    fireCollapseResize(spy.callbacks[0]!, 500);
    await elementUpdated(el);
    const [panelA] = [...el.children] as [HTMLElement];
    expect(panelA.style.flex).to.equal("0 0 4rem");
  } finally {
    spy.restore();
  }
});

it("honors custom rail-breakpoint/float-breakpoint attributes", async () => {
  const spy = installStubResizeObserver();
  try {
    const el = (await fixture(
      html`<lr-multi-split
        collapse="start"
        rail-breakpoint="900"
        float-breakpoint="600"
        ><div>A</div>
        <div>B</div></lr-multi-split
      >`
    )) as LyraMultiSplit;
    await elementUpdated(el);
    // Both properties accept a CSS length, so (like `orientationBreakpoint`) they use Lit's
    // default string converter -- an attribute-authored bare number arrives as the string the
    // author wrote and is resolved to px at comparison time.
    expect(el.railBreakpoint).to.equal("900");
    expect(el.floatBreakpoint).to.equal("600");

    fireCollapseResize(spy.callbacks[0]!, 700); // between 600 and 900 -> rail
    await elementUpdated(el);
    expect(el.getAttribute("data-collapse-state")).to.equal("rail");
  } finally {
    spy.restore();
  }
});

// -- numeric guard regressions (min / railBreakpoint / floatBreakpoint) ----

it("sanitizes a NaN min to its own declared default instead of letting NaN reach the percent-bounds clamp", async () => {
  const el = (await fixture(
    html`<lr-multi-split min="NaN"
      ><div>A</div>
      <div>B</div></lr-multi-split
    >`
  )) as LyraMultiSplit;
  await elementUpdated(el);
  el.sizes = [50, 50];
  await elementUpdated(el);
  const divider = el.shadowRoot!.querySelector(
    '[part="divider"]'
  ) as HTMLElement;
  // A NaN min must fall back to the property's own declared default (10), not propagate NaN through
  // aria-valuemin/percentBounds.
  expect(divider.getAttribute("aria-valuemin")).to.equal("10");
});

it("clamps a negative min to 0 rather than a nonsensical negative floor", async () => {
  const el = (await fixture(
    html`<lr-multi-split
      ><div>A</div>
      <div>B</div></lr-multi-split
    >`
  )) as LyraMultiSplit;
  await elementUpdated(el);
  el.sizes = [1, 99];
  await elementUpdated(el);
  (el as unknown as { min: number }).min = -20;
  await elementUpdated(el);
  const divider = el.shadowRoot!.querySelector(
    '[part="divider"]'
  ) as HTMLElement;
  expect(divider.getAttribute("aria-valuemin")).to.equal("0");

  divider.dispatchEvent(
    new KeyboardEvent("keydown", { key: "ArrowLeft", bubbles: true })
  );
  await elementUpdated(el);
  expect(el.sizes[0]!).to.be.at.least(0);
});

it('moves a divider directly to both achievable extremes with Home and End', async () => {
  const el = (await fixture(html`
    <lr-multi-split min="10"><div>A</div><div>B</div></lr-multi-split>
  `)) as LyraMultiSplit;
  await elementUpdated(el);
  el.sizes = [50, 50];
  await elementUpdated(el);
  const divider = el.shadowRoot!.querySelector('[part="divider"]') as HTMLElement;

  divider.dispatchEvent(new KeyboardEvent('keydown', { key: 'Home', bubbles: true }));
  await elementUpdated(el);
  expect(el.sizes.map(Math.round)).to.deep.equal([10, 90]);

  divider.dispatchEvent(new KeyboardEvent('keydown', { key: 'End', bubbles: true }));
  await elementUpdated(el);
  expect(el.sizes.map(Math.round)).to.deep.equal([90, 10]);
});

it("honors custom rail-breakpoint/float-breakpoint attributes with an invalid/inverted pair sanitized", async () => {
  const spy = installStubResizeObserver();
  try {
    const el = (await fixture(
      html`<lr-multi-split
        collapse="start"
        rail-breakpoint="NaN"
        float-breakpoint="600"
        ><div>A</div>
        <div>B</div></lr-multi-split
      >`
    )) as LyraMultiSplit;
    await elementUpdated(el);

    // railBreakpoint falls back to its own 640 default, still above the valid floatBreakpoint(600).
    fireCollapseResize(spy.callbacks[0]!, 620); // between 600 (float) and the sanitized 640 (rail) default
    await elementUpdated(el);
    expect(el.getAttribute("data-collapse-state")).to.equal("rail");

    fireCollapseResize(spy.callbacks[0]!, 300); // below floatBreakpoint(600)
    await elementUpdated(el);
    expect(el.getAttribute("data-collapse-state")).to.equal("floating");
  } finally {
    spy.restore();
  }
});

it("never gets permanently stuck in floating for an inverted rail/float pair -- reaches wide at a large width", async () => {
  const spy = installStubResizeObserver();
  try {
    const el = (await fixture(
      html`<lr-multi-split
        collapse="start"
        rail-breakpoint="100"
        float-breakpoint="600"
        ><div>A</div>
        <div>B</div></lr-multi-split
      >`
    )) as LyraMultiSplit;
    await elementUpdated(el);

    // railBreakpoint(100) is below floatBreakpoint(600) -- the sanitized rail breakpoint is raised to
    // match floatBreakpoint(600) rather than staying inverted, so a comfortably wide container still
    // resolves to 'wide' (never stuck reporting 'floating'/'rail' regardless of width). 'wide' has no
    // `data-collapse-state` attribute at all (only a genuinely collapsed state sets one).
    fireCollapseResize(spy.callbacks[0]!, 2000);
    await elementUpdated(el);
    expect(el.collapseState).to.equal("wide");
    expect(el.hasAttribute("data-collapse-state")).to.be.false;
  } finally {
    spy.restore();
  }
});

// -- collapseState: forceable accessor (mirrors lr-app-rail's `mode`) ----

it("pins a forced collapseState across a subsequent resize, ignoring measurement until released", async () => {
  const spy = installStubResizeObserver();
  try {
    const el = (await fixture(
      html`<lr-multi-split collapse="start"
        ><div>A</div>
        <div>B</div></lr-multi-split
      >`
    )) as LyraMultiSplit;
    await elementUpdated(el);
    fireCollapseResize(spy.callbacks[0]!, 500); // rail baseline
    await elementUpdated(el);
    expect(el.collapseState).to.equal("rail");

    el.collapseState = "wide"; // force, even though the container is still narrow
    await elementUpdated(el);
    expect(el.collapseState).to.equal("wide");

    fireCollapseResize(spy.callbacks[0]!, 300); // would normally -> floating
    await elementUpdated(el);
    expect(el.collapseState).to.equal("wide"); // still pinned
  } finally {
    spy.restore();
  }
});

it('releases a forced collapseState back to measurement-derived state via the "auto" sentinel', async () => {
  const spy = installStubResizeObserver();
  try {
    const el = (await fixture(
      html`<lr-multi-split collapse="start"
        ><div>A</div>
        <div>B</div></lr-multi-split
      >`
    )) as LyraMultiSplit;
    await elementUpdated(el);
    fireCollapseResize(spy.callbacks[0]!, 800); // wide baseline
    await elementUpdated(el);

    el.collapseState = "floating"; // force
    await elementUpdated(el);
    expect(el.collapseState).to.equal("floating");

    const base = el.shadowRoot!.querySelector('[part="base"]') as HTMLElement;
    mockWidth(base, 800); // measures back to 'wide'
    el.collapseState = "auto";
    await elementUpdated(el);
    expect(el.collapseState).to.equal("wide");

    // Automatic tracking resumed: a subsequent resize takes effect again.
    fireCollapseResize(spy.callbacks[0]!, 300);
    await elementUpdated(el);
    expect(el.collapseState).to.equal("floating");
  } finally {
    spy.restore();
  }
});

it("fires lr-multi-split-collapse-change on a forced assignment and on release-to-auto, only when the effective state actually changes", async () => {
  const spy = installStubResizeObserver();
  try {
    const el = (await fixture(
      html`<lr-multi-split collapse="start"
        ><div>A</div>
        <div>B</div></lr-multi-split
      >`
    )) as LyraMultiSplit;
    await elementUpdated(el);
    fireCollapseResize(spy.callbacks[0]!, 800); // wide baseline
    await elementUpdated(el);

    const events: string[] = [];
    el.addEventListener("lr-multi-split-collapse-change", (e) =>
      events.push((e as CustomEvent<{ state: string }>).detail.state)
    );

    el.collapseState = "floating"; // forced assignment: transition, fires
    await elementUpdated(el);
    el.collapseState = "floating"; // redundant reassignment: no transition, no event
    await elementUpdated(el);

    const base = el.shadowRoot!.querySelector('[part="base"]') as HTMLElement;
    mockWidth(base, 800); // measures to 'wide'
    el.collapseState = "auto"; // release: transitions back to 'wide', fires
    await elementUpdated(el);
    el.collapseState = "auto"; // already unforced and still measures to 'wide': no event
    await elementUpdated(el);

    expect(events).to.deep.equal(["floating", "wide"]);
  } finally {
    spy.restore();
  }
});

it("reflects collapseState to a collapse-state attribute", async () => {
  const spy = installStubResizeObserver();
  try {
    const el = (await fixture(
      html`<lr-multi-split collapse="start"
        ><div>A</div>
        <div>B</div></lr-multi-split
      >`
    )) as LyraMultiSplit;
    await elementUpdated(el);
    fireCollapseResize(spy.callbacks[0]!, 500); // rail
    await elementUpdated(el);
    expect(el.getAttribute("collapse-state")).to.equal("rail");

    el.collapseState = "floating";
    await elementUpdated(el);
    expect(el.getAttribute("collapse-state")).to.equal("floating");
  } finally {
    spy.restore();
  }
});

// -- 'floating' hidden-by-default drawer (open) ----------------------------

it("defaults open to false: the floating pane renders nothing (hidden, out of the accessibility tree) until opened", async () => {
  const spy = installStubResizeObserver();
  try {
    const el = (await fixture(
      html`<lr-multi-split collapse="start"
        ><div>A</div>
        <div>B</div></lr-multi-split
      >`
    )) as LyraMultiSplit;
    await elementUpdated(el);
    expect(el.open).to.be.false;

    fireCollapseResize(spy.callbacks[0]!, 300); // floating
    await elementUpdated(el);

    const [panelA] = [...el.children] as [HTMLElement];
    expect(panelA.hidden).to.be.true;
    expect(getComputedStyle(panelA).display).to.equal("none");
    expect(el.shadowRoot!.querySelector('[part="backdrop"]') === null).to.equal(
      true
    );
  } finally {
    spy.restore();
  }
});

it("keeps the closed floating panel display:none even against an author 'display' rule targeting it directly (regression)", async () => {
  const spy = installStubResizeObserver();
  const style = document.createElement("style");
  style.textContent = `[data-hostile-display] { display: flex; }`;
  document.head.append(style);
  try {
    const el = (await fixture(
      html`<lr-multi-split collapse="start"
        ><div data-hostile-display>A</div>
        <div>B</div></lr-multi-split
      >`
    )) as LyraMultiSplit;
    await elementUpdated(el);

    fireCollapseResize(spy.callbacks[0]!, 300); // floating, closed by default (open defaults false)
    await elementUpdated(el);

    const [panelA] = [...el.children] as [HTMLElement];
    expect(panelA.hidden).to.be.true;
    // Before the fix, this stylesheet's own author-origin 'display: flex' -- ordinary weight, no
    // !important -- silently defeated the UA's '[hidden] { display: none }' default.
    expect(getComputedStyle(panelA).display).to.equal("none");
  } finally {
    style.remove();
    spy.restore();
  }
});

it("reveals the floating pane and renders a backdrop once open is set to true", async () => {
  const spy = installResizeObserverSpy();
  try {
    // Fixed size: unhiding the floating pane/inserting the backdrop must not
    // perturb the host's own measured box, which would otherwise let a REAL
    // (unmocked) ResizeObserver notification race the synthetic one below.
    const el = (await fixture(
      html`<lr-multi-split
        collapse="start"
        style="inline-size: 300px; block-size: 200px"
        ><div>A</div>
        <div>B</div></lr-multi-split
      >`
    )) as LyraMultiSplit;
    await elementUpdated(el);
    fireCollapseResize(spy.callbacks[0]!, 300); // floating
    await elementUpdated(el);

    el.open = true;
    await elementUpdated(el);

    const [panelA] = [...el.children] as [HTMLElement];
    expect(panelA.hidden).to.be.false;
    // position is stylesheet-owned now (see multi-split.styles.ts) -- assert the
    // rendered result, not implementation.
    expect(getComputedStyle(panelA).position).to.equal("absolute");
    expect(el.shadowRoot!.querySelector('[part="backdrop"]') === null).to.equal(
      false
    );
  } finally {
    spy.restore();
  }
});

it('inerts sibling panes behind an open floating drawer while leaving the drawer interactive', async () => {
  const spy = installResizeObserverSpy();
  try {
    const el = (await fixture(html`
      <lr-multi-split
        collapse="start"
        style="inline-size: 300px; block-size: 200px"
      ><div><button>Drawer action</button></div><div><button>Behind action</button></div></lr-multi-split>
    `)) as LyraMultiSplit;
    await elementUpdated(el);
    fireCollapseResize(spy.callbacks[0]!, 300);
    await elementUpdated(el);
    el.open = true;
    await elementUpdated(el);

    const [drawer, behind] = [...el.children] as [HTMLElement, HTMLElement];
    expect(drawer.inert).to.equal(false);
    expect(behind.inert).to.equal(true);

    el.open = false;
    await elementUpdated(el);
    expect(behind.inert).to.equal(false);
  } finally {
    spy.restore();
  }
});

it("moves focus into the floating pane when opened", async () => {
  const spy = installResizeObserverSpy();
  try {
    // See the fixed-size comment on the previous test.
    const el = (await fixture(
      html`<lr-multi-split
        collapse="start"
        style="inline-size: 300px; block-size: 200px"
        ><div><button>first</button><button>second</button></div>
        <div>B</div></lr-multi-split
      >`
    )) as LyraMultiSplit;
    await elementUpdated(el);
    fireCollapseResize(spy.callbacks[0]!, 300); // floating
    await elementUpdated(el);
    const first = el.querySelector("button") as HTMLButtonElement;

    el.open = true;
    await elementUpdated(el);

    expect(document.activeElement === first).to.equal(true);
  } finally {
    spy.restore();
  }
});

it("traps Tab focus within the floating pane while open, wrapping last->first and first->last", async () => {
  const spy = installResizeObserverSpy();
  try {
    // See the fixed-size comment above.
    const el = (await fixture(
      html`<lr-multi-split
        collapse="start"
        style="inline-size: 300px; block-size: 200px"
        ><div><button>first</button><button>last</button></div>
        <div>B</div></lr-multi-split
      >`
    )) as LyraMultiSplit;
    await elementUpdated(el);
    fireCollapseResize(spy.callbacks[0]!, 300); // floating
    el.open = true;
    await elementUpdated(el);

    const [first, last] = [
      ...el.querySelectorAll("button"),
    ] as [HTMLButtonElement, HTMLButtonElement];
    last.focus();
    const tabForward = new KeyboardEvent("keydown", {
      key: "Tab",
      bubbles: true,
      cancelable: true,
    });
    document.dispatchEvent(tabForward);
    expect(tabForward.defaultPrevented).to.be.true;
    expect(document.activeElement === first).to.equal(true);

    const tabBackward = new KeyboardEvent("keydown", {
      key: "Tab",
      shiftKey: true,
      bubbles: true,
      cancelable: true,
    });
    document.dispatchEvent(tabBackward);
    expect(tabBackward.defaultPrevented).to.be.true;
    expect(document.activeElement === last).to.equal(true);
  } finally {
    spy.restore();
  }
});

it('proposes Escape dismissal before committing it and honors a veto', async () => {
  const spy = installResizeObserverSpy();
  try {
    // See the fixed-size comment above.
    const el = (await fixture(
      html`<lr-multi-split
        collapse="start"
        style="inline-size: 300px; block-size: 200px"
        ><div>A</div>
        <div>B</div></lr-multi-split
      >`
    )) as LyraMultiSplit;
    await elementUpdated(el);
    fireCollapseResize(spy.callbacks[0]!, 300); // floating
    el.open = true;
    await elementUpdated(el);

    const proposals: Array<{
      detail: LyraMultiSplitToggleDetail;
      cancelable: boolean;
      open: boolean;
      defaultPrevented: boolean;
    }> = [];
    const veto = (event: Event): void => {
      event.preventDefault();
      proposals.push({
        detail: (event as CustomEvent<LyraMultiSplitToggleDetail>).detail,
        cancelable: event.cancelable,
        open: el.open,
        defaultPrevented: event.defaultPrevented,
      });
    };
    el.addEventListener('lr-toggle-request', veto);
    document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" }));
    await elementUpdated(el);
    expect(el.open).to.be.true;
    expect(proposals).to.deep.equal([{
      detail: { expanded: false },
      cancelable: true,
      open: true,
      defaultPrevented: true,
    }]);

    el.removeEventListener('lr-toggle-request', veto);
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    await elementUpdated(el);
    expect(el.open).to.be.false;
  } finally {
    spy.restore();
  }
});

it('routes backdrop dismissal through the same cancelable proposal and keeps direct writes silent', async () => {
  const spy = installResizeObserverSpy();
  try {
    // See the fixed-size comment above.
    const el = (await fixture(
      html`<lr-multi-split
        collapse="start"
        style="inline-size: 300px; block-size: 200px"
        ><div>A</div>
        <div>B</div></lr-multi-split
      >`
    )) as LyraMultiSplit;
    await elementUpdated(el);
    fireCollapseResize(spy.callbacks[0]!, 300); // floating
    el.open = true;
    await elementUpdated(el);

    const proposals: Array<{
      detail: LyraMultiSplitToggleDetail;
      cancelable: boolean;
      open: boolean;
    }> = [];
    el.addEventListener('lr-toggle-request', (event) => {
      proposals.push({
        detail: (event as CustomEvent<LyraMultiSplitToggleDetail>).detail,
        cancelable: event.cancelable,
        open: el.open,
      });
    });
    (el.shadowRoot!.querySelector('[part="backdrop"]') as HTMLElement).click();
    await elementUpdated(el);
    expect(el.open).to.be.false;
    expect(proposals).to.deep.equal([{
      detail: { expanded: false },
      cancelable: true,
      open: true,
    }]);

    el.open = true;
    await elementUpdated(el);
    el.open = false;
    await elementUpdated(el);
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    await elementUpdated(el);
    expect(proposals).to.have.lengthOf(1);
  } finally {
    spy.restore();
  }
});

it('does not overwrite a synchronous effective-collapse change during dismissal proposal', async () => {
  const spy = installResizeObserverSpy();
  try {
    const el = (await fixture(
      html`<lr-multi-split
        collapse="start"
        style="inline-size: 300px; block-size: 200px"
        ><div>A</div>
        <div>B</div></lr-multi-split
      >`
    )) as LyraMultiSplit;
    await elementUpdated(el);
    fireCollapseResize(spy.callbacks[0]!, 300);
    el.open = true;
    await elementUpdated(el);

    const sequence: Array<{
      type: 'collapse' | 'toggle';
      state?: string;
      detail?: LyraMultiSplitToggleDetail;
      cancelable?: boolean;
      open: boolean;
    }> = [];
    el.addEventListener('lr-multi-split-collapse-change', (event) => {
      sequence.push({
        type: 'collapse',
        state: (event as CustomEvent<{ state: string }>).detail.state,
        open: el.open,
      });
    });
    const observeToggle = (event: Event): void => {
      sequence.push({
        type: 'toggle',
        detail: (event as CustomEvent<LyraMultiSplitToggleDetail>).detail,
        cancelable: event.cancelable,
        open: el.open,
      });
      if (event.cancelable) el.collapseState = 'rail';
    };
    el.addEventListener('lr-toggle-request', observeToggle);
    el.addEventListener('lr-toggle', observeToggle);

    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    await elementUpdated(el);

    expect(el.collapseState).to.equal('rail');
    expect(el.open).to.be.false;
    expect(sequence).to.deep.equal([
      { type: 'toggle', detail: { expanded: false }, cancelable: true, open: true },
      { type: 'collapse', state: 'rail', open: true },
      { type: 'toggle', detail: { expanded: false }, cancelable: false, open: false },
    ]);
  } finally {
    spy.restore();
  }
});

for (const [what, writes] of [['restores', [false, true]], ['confirms', [true]]] as const) it(`aborts dismissal when a toggle listener ${what} open in the same call stack`, async () => {
  const spy = installResizeObserverSpy();
  try {
    const el = (await fixture(html`
      <lr-multi-split
        collapse="start"
        style="inline-size: 300px; block-size: 200px"
      ><div>A</div><div>B</div></lr-multi-split>
    `)) as LyraMultiSplit;
    await elementUpdated(el);
    fireCollapseResize(spy.callbacks[0]!, 300);
    el.open = true;
    await elementUpdated(el);

    let proposals = 0;
    el.addEventListener('lr-toggle-request', (event) => {
      if (!event.cancelable) return;
      proposals += 1;
      for (const open of writes) el.open = open;
    });

    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    await elementUpdated(el);

    expect(proposals).to.equal(1);
    expect(el.open).to.be.true;
  } finally {
    spy.restore();
  }
});

it('aborts dismissal when a toggle listener restores the effective collapse state in the same call stack', async () => {
  const spy = installResizeObserverSpy();
  try {
    const el = (await fixture(html`
      <lr-multi-split
        collapse="start"
        style="inline-size: 300px; block-size: 200px"
      ><div>A</div><div>B</div></lr-multi-split>
    `)) as LyraMultiSplit;
    await elementUpdated(el);
    fireCollapseResize(spy.callbacks[0]!, 300);
    el.open = true;
    await elementUpdated(el);

    let proposals = 0;
    el.addEventListener('lr-toggle-request', (event) => {
      if (!event.cancelable) return;
      proposals += 1;
      el.collapse = 'none';
      el.collapse = 'start';
    });

    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    await elementUpdated(el);

    expect(proposals).to.equal(1);
    expect(el.collapseState).to.equal('floating');
    expect(el.open).to.be.true;
  } finally {
    spy.restore();
  }
});

it('closes the floating drawer when a real pointer targets its inert backdrop', async () => {
  const spy = installResizeObserverSpy();
  try {
    const el = (await fixture(html`
      <lr-multi-split
        collapse="start"
        style="inline-size: 300px; block-size: 200px"
      ><div>A</div><div>B</div></lr-multi-split>
    `)) as LyraMultiSplit;
    await elementUpdated(el);
    fireCollapseResize(spy.callbacks[0]!, 300);
    el.open = true;
    await elementUpdated(el);

    const rect = el.getBoundingClientRect();
    await sendMouse({
      type: 'click',
      position: [Math.floor(rect.right - 4), Math.floor(rect.top + rect.height / 2)],
    });
    await elementUpdated(el);
    expect(el.open).to.be.false;
  } finally {
    spy.restore();
  }
});

it("restores the still-active floating overlay and its scroll lock across a disconnect/reconnect (e.g. a drag-and-drop reparent)", async () => {
  const spy = installResizeObserverSpy();
  try {
    const el = (await fixture(
      html`<lr-multi-split
        collapse="start"
        style="inline-size: 300px; block-size: 200px"
        ><div>A</div>
        <div>B</div></lr-multi-split
      >`
    )) as LyraMultiSplit;
    await elementUpdated(el);
    fireCollapseResize(spy.callbacks[0]!, 300); // floating
    el.open = true;
    await elementUpdated(el);
    expect(el.shadowRoot!.querySelector('[part="backdrop"]') === null).to.equal(
      false
    );

    const parent = el.parentElement!;
    el.remove();
    parent.append(el); // synchronous disconnect + reconnect, no update in between
    await elementUpdated(el);

    // The drawer is still open and still rendered after the reconnect -- nothing was torn down.
    expect(el.open).to.be.true;
    expect(el.shadowRoot!.querySelector('[part="backdrop"]') === null).to.equal(
      false
    );
    const [panelA] = [...el.children] as [HTMLElement];
    // position is stylesheet-owned now (see multi-split.styles.ts) -- assert the
    // rendered result, not implementation.
    expect(getComputedStyle(panelA).position).to.equal("absolute");

    // Escape still dismisses it post-reconnect, proving the overlay's document-level listener was
    // actually restored (not just the DOM/style state).
    document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" }));
    await elementUpdated(el);
    expect(el.open).to.be.false;
  } finally {
    spy.restore();
  }
});

it("re-registers a fresh floating overlay on reconnect instead of resuming when no handle is active (e.g. already deactivated)", async () => {
  const spy = installResizeObserverSpy();
  try {
    const el = (await fixture(
      html`<lr-multi-split
        collapse="start"
        style="inline-size: 300px; block-size: 200px"
        ><div>A</div>
        <div>B</div></lr-multi-split
      >`
    )) as LyraMultiSplit;
    await elementUpdated(el);
    fireCollapseResize(spy.callbacks[0]!, 300); // floating
    el.open = true;
    await elementUpdated(el);

    const parent = el.parentElement!;
    el.remove();
    // Simulates the handle having already fully deactivated (e.g. its own suspend->deactivate
    // microtask already ran) by the time connectedCallback checks it -- `isActive()` on `undefined`
    // is falsy via optional chaining, taking the `activateFloatingOverlay()` branch, not `resume()`.
    (el as unknown as { overlayHandle?: unknown }).overlayHandle = undefined;
    parent.append(el);
    await elementUpdated(el);

    expect(el.open).to.be.true;
    expect(el.shadowRoot!.querySelector('[part="backdrop"]') === null).to.equal(
      false
    );
    // A fresh handle was registered: Escape still dismisses the drawer post-reconnect.
    document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" }));
    await elementUpdated(el);
    expect(el.open).to.be.false;
  } finally {
    spy.restore();
  }
});

it('rejects non-object, wrong-version, and non-record persisted panel layouts', async () => {
  const invalidLayouts: readonly unknown[] = [
    null,
    { version: 2, panels: [] },
    { version: 1, panels: [null] },
  ];

  for (const [index, layout] of invalidLayouts.entries()) {
    const storageKey = `test-split-invalid-layout-shape-${index}`;
    const fullKey = `lr-multi-split:${storageKey}:panels`;
    localStorage.setItem(fullKey, JSON.stringify(layout));
    try {
      const el = await fixture<LyraMultiSplit>(html`
        <lr-multi-split storage-key=${storageKey}>
          <div panel-id="first">A</div>
          <div panel-id="second">B</div>
        </lr-multi-split>
      `);
      await elementUpdated(el);
      expect(el.sizes).to.deep.equal([50, 50]);
    } finally {
      localStorage.removeItem(fullKey);
    }
  }
});

it('tints the focused divider hairline with the hover token, like the sibling splitters', async () => {
  const el = await fixture<LyraMultiSplit>(html`
    <lr-multi-split style="inline-size:400px;block-size:160px;--lr-multi-split-divider-hover-color:rgb(1, 2, 3)"
      ><div>A</div><div>B</div></lr-multi-split
    >
  `);
  await elementUpdated(el);
  const divider = el.shadowRoot!.querySelector<HTMLElement>('[part="divider"]')!;
  await focusByKeyboard(divider);
  await waitUntil(() => getComputedStyle(divider, '::before').backgroundColor === 'rgb(1, 2, 3)',
    'the focused hairline takes the hover colour');
});

it('keeps the divider hairline visible under forced colors', async () => {
  const el = await fixture<LyraMultiSplit>(html`
    <lr-multi-split style="inline-size:400px;block-size:160px"><div>A</div><div>B</div></lr-multi-split>
  `);
  await elementUpdated(el);
  try {
    await setForcedColors('active');
  } catch {
    return;
  }
  try {
    if (!matchMedia('(forced-colors: active)').matches) return;
    const divider = el.shadowRoot!.querySelector<HTMLElement>('[part="divider"]')!;
    const canvas = document.createElement('div');
    canvas.style.backgroundColor = 'Canvas';
    el.after(canvas);
    await waitUntil(() => getComputedStyle(divider, '::before').backgroundColor !== getComputedStyle(canvas).backgroundColor,
      'the hairline eases into a system colour');
    canvas.remove();
  } finally {
    await setForcedColors('none');
  }
});

it('orders dividers without inline style attribute writes (style-src CSP)', async () => {
  let el!: LyraMultiSplit;
  const writes = await recordInlineStyleWrites(async () => {
    el = await fixture<LyraMultiSplit>(html`<lr-multi-split><div>A</div><div>B</div><div>C</div></lr-multi-split>`);
    await elementUpdated(el);
  });
  expect(writes).to.deep.equal([]);
  const dividers = [...el.shadowRoot!.querySelectorAll<HTMLElement>('[part~="divider"]')];
  expect(dividers.map((divider) => divider.style.order)).to.deep.equal(['1', '3']);
});

it('clears pending close options when a collapse listener keeps a pinned floating drawer open', async () => {
  const wrapper = await fixture<HTMLDivElement>(html`<div>
    <button id="launcher">Open drawer</button>
    <lr-multi-split collapse="start" style="inline-size: 800px; block-size: 200px">
      <div><button id="drawer-btn">Drawer action</button></div>
      <div>Main</div>
    </lr-multi-split>
  </div>`);
  const launcher = wrapper.querySelector<HTMLButtonElement>('#launcher')!;
  const el = wrapper.querySelector<LyraMultiSplit>('lr-multi-split')!;
  el.trigger = launcher;
  await elementUpdated(el);

  el.collapseState = 'floating';
  launcher.focus();
  el.open = true;
  await elementUpdated(el);
  expect(document.activeElement?.id).to.equal('drawer-btn');

  // Re-pinning to floating inside the collapse-change listener keeps the drawer open, so the
  // { restoreFocus: false } option passed to collapsePane() must be cleared instead of sticking.
  el.addEventListener('lr-multi-split-collapse-change', () => {
    el.collapseState = 'floating';
  }, { once: true });
  el.collapsePane({ restoreFocus: false });
  await elementUpdated(el);
  expect(el.collapseState).to.equal('floating');
  expect(el.open).to.equal(true);

  el.open = false;
  await elementUpdated(el);
  expect(document.activeElement === launcher).to.equal(true);
});

it('uses explicit returnFocusTo when collapsing to rail and handles unfocusable fallback dividers cleanly', async () => {
  const wrapper = await fixture<HTMLDivElement>(html`<div>
    <button id="custom-return">Custom target</button>
    <lr-multi-split id="rail-split" collapse="start" style="inline-size: 800px; block-size: 200px">
      <div><button id="pane-a-btn">Pane A</button></div>
      <div><button id="pane-b-btn">Pane B</button></div>
    </lr-multi-split>
    <style>
      #hidden-dividers::part(divider) { display: none; }
    </style>
    <lr-multi-split id="hidden-dividers" collapse="start" style="inline-size: 800px; block-size: 200px">
      <div><button id="hidden-a-btn">Hidden A</button></div>
      <div inert>Inert B</div>
      <div inert>Inert C</div>
    </lr-multi-split>
  </div>`);
  const custom = wrapper.querySelector<HTMLButtonElement>('#custom-return')!;
  const railSplit = wrapper.querySelector<LyraMultiSplit>('#rail-split')!;
  const hiddenSplit = wrapper.querySelector<LyraMultiSplit>('#hidden-dividers')!;
  await Promise.all([elementUpdated(railSplit), elementUpdated(hiddenSplit)]);

  const paneABtn = railSplit.querySelector<HTMLButtonElement>('#pane-a-btn')!;
  paneABtn.focus();
  railSplit.collapsePane({ returnFocusTo: custom });
  await elementUpdated(railSplit);
  expect(railSplit.collapseState).to.equal('rail');
  expect(document.activeElement === custom).to.equal(true);

  const hiddenABtn = hiddenSplit.querySelector<HTMLButtonElement>('#hidden-a-btn')!;
  hiddenABtn.focus();
  hiddenSplit.collapseState = 'rail';
  await elementUpdated(hiddenSplit);
  expect(hiddenSplit.collapseState).to.equal('rail');
});

it('retargets an open floating drawer when opened without an HTML opener element', async () => {
  const spy = installResizeObserverSpy();
  try {
    const wrapper = await fixture<HTMLDivElement>(html`<div>
      <svg id="svg-opener" tabindex="0" width="20" height="20"><rect width="20" height="20"></rect></svg>
      <lr-multi-split collapse="start" style="inline-size: 300px; block-size: 200px">
        <div id="panel-a"><button id="btn-a">A</button></div>
        <div id="panel-b"><button id="btn-b">B</button></div>
      </lr-multi-split>
    </div>`);
    const svg = wrapper.querySelector<SVGSVGElement>('#svg-opener')!;
    const el = wrapper.querySelector<LyraMultiSplit>('lr-multi-split')!;
    await elementUpdated(el);
    fireCollapseResize(spy.callbacks[0]!, 300);
    await elementUpdated(el);

    svg.focus();
    el.open = true;
    await elementUpdated(el);
    expect(el.open).to.equal(true);

    // Switching collapse edge retargets the open drawer to the second panel with no HTML return target.
    el.collapse = 'end';
    await elementUpdated(el);
    const panelB = el.querySelector<HTMLElement>('#panel-b')!;
    expect(panelB.hidden).to.equal(false);
    expect(panelB.getAttribute('role')).to.equal('dialog');

    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    await elementUpdated(el);
    expect(el.open).to.equal(false);
  } finally {
    spy.restore();
  }
});

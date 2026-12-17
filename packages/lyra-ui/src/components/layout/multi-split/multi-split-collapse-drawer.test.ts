import { expectLocaleFallback } from '../../../../test/expected-locale-fallbacks.js';
import { fixture, expect, html, elementUpdated, oneEvent, waitUntil } from '@open-wc/testing';
import { hoverUntilMatched, resetMouse } from '../../../../test/wtr-mouse.js';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import '../../lr-multi-split.js';
import type { LyraMultiSplit, LyraMultiSplitToggleDetail } from '../../lr-multi-split.js';
import { mockWidth, installStubResizeObserver, fireCollapseResize } from '../../../../test/multi-split-fixtures.js';
import { installResizeObserverSpy } from '../../../../test/multi-split-fixtures.js';

// A press that fails mid-test must not leave the pointer down or hovering for the next test.
afterEach(() => resetMouse());

expectLocaleFallback('ar-EG', ['resizeDivider', 'resizeValuePercent']);

interface OwnerResizeObserverRecord {
  callback: ResizeObserverCallback;
  observed: Element[];
  disconnectCalls: number;
  observer: ResizeObserver;
}

function installOwnerResizeObserverStub(owner: Window): {
  records: OwnerResizeObserverRecord[];
  restore(): void;
} {
  const original = owner.ResizeObserver;
  const records: OwnerResizeObserverRecord[] = [];
  class OwnerResizeObserver implements ResizeObserver {
    private readonly record: OwnerResizeObserverRecord;

    constructor(callback: ResizeObserverCallback) {
      this.record = {
        callback,
        observed: [],
        disconnectCalls: 0,
        observer: this,
      };
      records.push(this.record);
    }

    observe(target: Element): void {
      this.record.observed.push(target);
    }

    unobserve(): void {}

    disconnect(): void {
      this.record.disconnectCalls += 1;
    }
  }
  (
    owner as unknown as { ResizeObserver: typeof ResizeObserver }
  ).ResizeObserver = OwnerResizeObserver;
  return {
    records,
    restore(): void {
      (
        owner as unknown as { ResizeObserver: typeof ResizeObserver }
      ).ResizeObserver = original;
    },
  };
}

it("reports an invalid percent range through lr-multi-split-constraints-invalid", async () => {
  const el = (await fixture(
    html`<lr-multi-split
      ><div>A</div>
      <div>B</div></lr-multi-split
    >`
  )) as LyraMultiSplit;
  const invalid = oneEvent(el, "lr-multi-split-constraints-invalid");
  el.panelConstraints = [{ minPercent: 60, maxPercent: 40 }, null];
  expect((await invalid).detail.reason).to.equal("minimum-exceeds-maximum");
});

it("reports minimum-exceeds-maximum for a genuinely invalid (negative) constraint value, independent of any min>max comparison", async () => {
  const el = (await fixture(
    html`<lr-multi-split
      ><div>A</div>
      <div>B</div></lr-multi-split
    >`
  )) as LyraMultiSplit;
  const invalid = oneEvent(el, "lr-multi-split-constraints-invalid");
  el.panelConstraints = [{ minPx: -10 }, null];
  expect((await invalid).detail.reason).to.equal("minimum-exceeds-maximum");
});

it("reports maximum-total when every panel has a finite max that together fall short of 100%", async () => {
  const el = (await fixture(
    html`<lr-multi-split
      ><div>A</div>
      <div>B</div></lr-multi-split
    >`
  )) as LyraMultiSplit;
  const invalid = oneEvent(el, "lr-multi-split-constraints-invalid");
  el.panelConstraints = [{ maxPercent: 40 }, { maxPercent: 40 }];
  const event = (await invalid) as CustomEvent<{
    reason: string;
    panelCount: number;
    minimumTotal: number;
    maximumTotal: number | null;
  }>;
  expect(event.detail.reason).to.equal("maximum-total");
  expect(event.detail.panelCount).to.equal(2);
  expect(event.detail.maximumTotal).to.equal(80);
});

it("keeps a constrained panel pinned between its px bounds when the container is resized", async () => {
  const el = (await fixture(
    html`<lr-multi-split
      ><div>A</div>
      <div>B</div></lr-multi-split
    >`
  )) as LyraMultiSplit;
  el.panelConstraints = [{ minPx: 60 }];
  await elementUpdated(el);
  const base = el.shadowRoot!.querySelector('[part="base"]') as HTMLElement;
  const divider = el.shadowRoot!.querySelector(
    '[part="divider"]'
  ) as HTMLElement;

  mockWidth(base, 200); // 60px -> 30% floor
  for (let i = 0; i < 20; i++) {
    divider.dispatchEvent(
      new KeyboardEvent("keydown", { key: "ArrowLeft", bubbles: true })
    );
  }
  await elementUpdated(el);
  expect(el.sizes[0]!).to.equal(30);

  // Container grows: the same fixed 60px is now a smaller share, so the
  // percent floor drops with it — the panel stays pinned to 60px, not 30%.
  mockWidth(base, 600); // 60px -> 10% floor
  divider.dispatchEvent(
    new KeyboardEvent("keydown", { key: "ArrowLeft", bubbles: true })
  );
  await elementUpdated(el);
  expect(el.sizes[0]!).to.equal(28);
});

it("does not overflow its container by the dividers' own width in the default (uncollapsed) state", async () => {
  const el = (await fixture(html`
    <lr-multi-split>
      <div>A</div>
      <div>B</div>
      <div>C</div>
    </lr-multi-split>
  `)) as LyraMultiSplit;
  const base = el.shadowRoot!.querySelector('[part="base"]') as HTMLElement;
  mockWidth(base, 900);
  await elementUpdated(el);
  const panels = [...el.children] as HTMLElement[];
  // flex-shrink (the second flex shorthand token) must be nonzero so the panels can absorb
  // the two dividers' combined width instead of the row overflowing by that fixed amount.
  for (const panel of panels) {
    const shrink = panel.style.flex.trim().split(/\s+/)[1];
    expect(shrink).to.not.equal("0");
  }
});

const unbrokenPanelToken =
  "unbrokenpanelcontentmustwrapinsideanarrowallocatedsplitwithoutcreatingahorizontalscrollbar";

for (const direction of ["ltr", "rtl"] as const) {
  it(`keeps long direct panels contained, horizontally unoverflowing, and independently scrollable in a fixed 320px block allocation (${direction})`, async () => {
    const wrapper = await fixture(html`
      <div style="inline-size: 320px; block-size: 200px">
        <lr-multi-split dir=${direction} style="block-size: 100%">
          <div data-panel="first">
            <div style="block-size: 40rem" data-token>
              ${unbrokenPanelToken}
            </div>
          </div>
          <div data-panel="second">
            <div style="block-size: 40rem" data-token>
              ${unbrokenPanelToken}
            </div>
          </div>
        </lr-multi-split>
      </div>
    `);
    const el = wrapper.querySelector("lr-multi-split") as LyraMultiSplit;
    await elementUpdated(el);
    const base = el.shadowRoot!.querySelector('[part="base"]') as HTMLElement;
    const panels = [...el.children] as HTMLElement[];
    const baseRect = base.getBoundingClientRect();

    expect(Math.round(base.clientWidth)).to.equal(320);
    expect(Math.round(base.scrollHeight)).to.equal(
      Math.round(base.clientHeight)
    );
    expect(base.scrollWidth).to.be.at.most(base.clientWidth + 1);
    for (const panel of panels) {
      const rect = panel.getBoundingClientRect();
      expect(rect.top).to.be.at.least(baseRect.top);
      expect(rect.bottom).to.be.at.most(baseRect.bottom);
      expect(panel.scrollWidth).to.be.at.most(panel.clientWidth + 1);
      expect(getComputedStyle(panel).overflowY).to.equal("auto");
      expect(panel.scrollHeight).to.be.greaterThan(panel.clientHeight);
      panel.scrollTop = 24;
      expect(panel.scrollTop).to.be.greaterThan(0);
    }
  });
}

it("paints a divider hover rule and a token-driven focus ring as separate states", async () => {
  const el = (await fixture(
    html`<lr-multi-split data-lr-theme-scope style="inline-size: 300px; --lr-focus-ring-width: 3px; --lr-focus-ring-color: rgb(1, 2, 3)"
      ><div>A</div><div>B</div></lr-multi-split
    >`
  )) as LyraMultiSplit;
  await elementUpdated(el);
  const divider = el.shadowRoot!.querySelector<HTMLElement>('[part="divider"]')!;
  const rest = getComputedStyle(divider, '::before').backgroundColor;
  try {
    await hoverUntilMatched(divider, 'the divider never matched :hover');
    await waitUntil(
      () => getComputedStyle(divider, '::before').backgroundColor !== rest,
      'the divider did not repaint on :hover'
    );
    expect(getComputedStyle(divider).outlineStyle, 'hover alone paints no focus ring').to.equal('none');
  } finally {
    await resetMouse();
  }
  await focusByKeyboard(divider);
  const style = getComputedStyle(divider);
  expect(style.outlineStyle).to.not.equal('none');
  expect(style.outlineWidth).to.equal('3px');
  expect(style.outlineColor).to.equal('rgb(1, 2, 3)');
});

// -- Responsive collapse (collapse="start"/"end") -------------------------

it('defaults collapse to "none", leaving dividers enabled with explicit aria-disabled="false"', async () => {
  const el = (await fixture(
    html`<lr-multi-split
      ><div>A</div>
      <div>B</div></lr-multi-split
    >`
  )) as LyraMultiSplit;
  await elementUpdated(el);
  expect(el.collapse).to.equal("none");
  expect(el.hasAttribute("data-collapse-state")).to.be.false;
  const [panelA, panelB] = [...el.children] as [HTMLElement, HTMLElement];
  expect(panelA.dataset["collapseState"]).to.equal(undefined);
  expect(panelB.dataset["collapseState"]).to.equal(undefined);
  const divider = el.shadowRoot!.querySelector(
    '[part="divider"]'
  ) as HTMLElement;
  expect(divider.getAttribute("aria-disabled")).to.equal("false");
  expect(divider.getAttribute("tabindex")).to.equal("0");
});

it("classifies collapseState correctly on the very first render under the default container basis, with no ResizeObserver round-trip needed", async () => {
  // Real (unmocked) width: [part="base"] spans the full host inline-size, and this narrow
  // inline style is applied before the element ever connects -- no fireCollapseResize needed to
  // prove the FIRST render already lands on 'floating', not the sentinel-derived 'wide'.
  const el = (await fixture(
    html`<lr-multi-split
      collapse="start"
      style="inline-size: 300px; block-size: 200px"
      ><div>A</div>
      <div>B</div></lr-multi-split
    >`
  )) as LyraMultiSplit;
  await elementUpdated(el);
  expect(el.collapseState).to.equal("floating");
  expect(el.getAttribute("data-collapse-state")).to.equal("floating");
});

it("classifies effectiveOrientation correctly on the very first render under the default container basis, with no ResizeObserver round-trip needed", async () => {
  const el = (await fixture(
    html`<lr-multi-split
      orientation-breakpoint="500"
      narrow-orientation="vertical"
      style="inline-size: 300px; block-size: 200px"
      ><div>A</div>
      <div>B</div></lr-multi-split
    >`
  )) as LyraMultiSplit;
  await elementUpdated(el);
  expect(el.effectiveOrientation).to.equal("vertical");
  expect(el.getAttribute("data-effective-orientation")).to.equal("vertical");
});

it("does not schedule a Lit update from the initial collapse observer setup", async () => {
  const globalWarnings = (globalThis as { litIssuedWarnings?: Set<string> })
    .litIssuedWarnings;
  globalWarnings?.forEach((warning) => {
    if (warning.includes("scheduled an update")) globalWarnings.delete(warning);
  });
  const originalWarn = console.warn;
  const calls: unknown[][] = [];
  console.warn = (...args: unknown[]) => calls.push(args);
  try {
    const el = (await fixture(
      html`<lr-multi-split collapse="start"
        ><div>A</div>
        <div>B</div></lr-multi-split
      >`
    )) as LyraMultiSplit;
    await el.updateComplete;
    // wait-reason: negative assertion: no late scheduled-update warning may surface after the first update
    await new Promise<void>((resolve) => setTimeout(resolve, 0));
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

it('clamps the collapse="start" panel (index 0) to rail-width and marks it via dataset + host attribute once the container narrows into the rail range', async () => {
  const spy = installStubResizeObserver();
  try {
    const el = (await fixture(
      html`<lr-multi-split collapse="start"
        ><div>A</div>
        <div>B</div></lr-multi-split
      >`
    )) as LyraMultiSplit;
    await elementUpdated(el);
    expect(spy.callbacks.length).to.equal(1);

    fireCollapseResize(spy.callbacks[0]!, 500); // between floatBreakpoint(400) and railBreakpoint(640)
    await elementUpdated(el);

    const [panelA, panelB] = [...el.children] as [HTMLElement, HTMLElement];
    expect(el.collapseState).to.equal("rail");
    expect(panelA.style.flex).to.equal("0 0 3.5rem");
    expect(panelA.dataset["collapseState"]).to.equal("rail");
    expect(panelB.dataset["collapseState"]).to.equal(undefined);
    // The other pane fills whatever room the rail-clamped pane no longer takes.
    expect(panelB.style.flex).to.include("1 0%");
    expect(el.getAttribute("data-collapse-state")).to.equal("rail");
  } finally {
    spy.restore();
  }
});

it("replaces the responsive observer with the destination owner constructor after adoption and ignores stale callbacks", async () => {
  const frame = (await fixture(html`<iframe></iframe>`)) as HTMLIFrameElement;
  const frameDocument = frame.contentDocument;
  const frameWindow = frame.contentWindow;
  if (!frameDocument || !frameWindow)
    throw new Error("The iframe realm was unavailable.");
  const ambient = installOwnerResizeObserverStub(window);
  const destination = installOwnerResizeObserverStub(frameWindow);
  let el: LyraMultiSplit | undefined;

  try {
    el = (await fixture(html`
      <lr-multi-split
        collapse="start"
        rail-breakpoint="600"
        float-breakpoint="300"
      >
        <div>A</div>
        <div>B</div>
      </lr-multi-split>
    `)) as LyraMultiSplit;
    await elementUpdated(el);
    expect(ambient.records.length).to.equal(1);
    expect(ambient.records[0]!.observed.length).to.equal(1);

    const stale = ambient.records[0]!;
    frameDocument.adoptNode(el);
    frameDocument.body.append(el);
    await elementUpdated(el);
    expect(stale.disconnectCalls).to.be.greaterThan(0);
    expect(destination.records.length).to.equal(1);
    expect(
      destination.records[0]!.observed[0]!.ownerDocument === frameDocument
    ).to.equal(true);

    fireCollapseResize(destination.records[0]!.callback, 500);
    await elementUpdated(el);
    expect(el.collapseState).to.equal("rail");

    fireCollapseResize(stale.callback, 1000);
    await elementUpdated(el);
    expect(
      el.collapseState,
      "a callback retained by the old realm must be inert"
    ).to.equal("rail");

    document.adoptNode(el);
    document.body.append(el);
    await elementUpdated(el);
    expect(destination.records[0]!.disconnectCalls).to.be.greaterThan(0);
    expect(ambient.records.length).to.equal(2);
  } finally {
    el?.remove();
    destination.restore();
    ambient.restore();
    frame.remove();
  }
});

it("honors a sibling panel's own panelConstraints while its neighbor is rail-collapsed instead of growing it unclamped", async () => {
  const spy = installStubResizeObserver();
  try {
    const el = (await fixture(
      html`<lr-multi-split collapse="start"
        ><div>A</div>
        <div>B</div></lr-multi-split
      >`
    )) as LyraMultiSplit;
    const base = el.shadowRoot!.querySelector('[part="base"]') as HTMLElement;
    mockWidth(base, 500);
    expect(spy.callbacks.length).to.equal(1);
    const collapseResize = spy.callbacks[0]!;
    el.panelConstraints = [null, { minPx: 40, maxPx: 120 }];
    await elementUpdated(el);

    fireCollapseResize(collapseResize, 500); // between floatBreakpoint(400) and railBreakpoint(640) -> rail
    await elementUpdated(el);

    const [panelA, panelB] = [...el.children] as [HTMLElement, HTMLElement];
    expect(el.collapseState).to.equal("rail");
    expect(panelA.style.flex).to.equal("0 0 3.5rem");
    // Panel B still honors its own [40px, 120px] constraint instead of
    // growing unclamped to fill the space panel A's rail-collapse freed up.
    expect(panelB.style.flex).to.equal("0 1 clamp(40px, 50%, 120px)");
  } finally {
    spy.restore();
  }
});

it('resolves collapse="end" to the LAST panel, including for 3+ panels', async () => {
  const spy = installStubResizeObserver();
  try {
    const el = (await fixture(
      html`<lr-multi-split collapse="end"
        ><div>A</div>
        <div>B</div>
        <div>C</div></lr-multi-split
      >`
    )) as LyraMultiSplit;
    await elementUpdated(el);
    fireCollapseResize(spy.callbacks[0]!, 500);
    await elementUpdated(el);

    const [panelA, panelB, panelC] = [...el.children] as [HTMLElement, HTMLElement, HTMLElement];
    expect(panelA.dataset["collapseState"]).to.equal(undefined);
    expect(panelB.dataset["collapseState"]).to.equal(undefined);
    expect(panelC.dataset["collapseState"]).to.equal("rail");
    expect(panelC.style.flex).to.equal("0 0 3.5rem");
  } finally {
    spy.restore();
  }
});

it('resolves collapse="start"/"end" to the same physical panel indices (0 / last) under a simulated RTL host, since panel 0 already renders at the logical inline-start edge regardless of direction (same as the existing pointer-drag RTL behavior above)', async () => {
  const spy = installStubResizeObserver();
  try {
    const el = (await fixture(
      html`<lr-multi-split dir="rtl" collapse="start"
        ><div>A</div>
        <div>B</div>
        <div>C</div></lr-multi-split
      >`
    )) as LyraMultiSplit;
    await elementUpdated(el);
    fireCollapseResize(spy.callbacks[0]!, 500);
    await elementUpdated(el);
    const [panelA, , panelC] = [...el.children] as [HTMLElement, HTMLElement, HTMLElement];
    expect(panelA.dataset["collapseState"]).to.equal("rail");
    expect(panelC.dataset["collapseState"]).to.equal(undefined);
  } finally {
    spy.restore();
  }

  const spyEnd = installStubResizeObserver();
  try {
    const el = (await fixture(
      html`<lr-multi-split dir="rtl" collapse="end"
        ><div>A</div>
        <div>B</div>
        <div>C</div></lr-multi-split
      >`
    )) as LyraMultiSplit;
    await elementUpdated(el);
    fireCollapseResize(spyEnd.callbacks[0]!, 500);
    await elementUpdated(el);
    const [panelA, , panelC] = [...el.children] as [HTMLElement, HTMLElement, HTMLElement];
    expect(panelA.dataset["collapseState"]).to.equal(undefined);
    expect(panelC.dataset["collapseState"]).to.equal("rail");
  } finally {
    spyEnd.restore();
  }
});

it("transitions collapseState across both breakpoints (wide -> rail -> floating) as the container width crosses them", async () => {
  const spy = installStubResizeObserver();
  try {
    // Fixed size: opening the floating drawer below must not perturb the
    // host's own measured box, which would otherwise let a REAL (unmocked)
    // ResizeObserver notification race the synthetic ones driving this test.
    const el = (await fixture(
      html`<lr-multi-split
        collapse="start"
        style="inline-size: 300px; block-size: 200px"
        ><div>A</div>
        <div>B</div></lr-multi-split
      >`
    )) as LyraMultiSplit;
    await elementUpdated(el);

    fireCollapseResize(spy.callbacks[0]!, 800); // >= railBreakpoint(640) -> wide
    await elementUpdated(el);
    expect(el.collapseState).to.equal("wide");
    expect(el.hasAttribute("data-collapse-state")).to.be.false;

    fireCollapseResize(spy.callbacks[0]!, 500); // floatBreakpoint(400) <= 500 < railBreakpoint(640) -> rail
    await elementUpdated(el);
    expect(el.collapseState).to.equal("rail");
    expect(el.getAttribute("data-collapse-state")).to.equal("rail");

    fireCollapseResize(spy.callbacks[0]!, 300); // < floatBreakpoint(400) -> floating
    await elementUpdated(el);
    expect(el.collapseState).to.equal("floating");
    expect(el.getAttribute("data-collapse-state")).to.equal("floating");

    // The 'floating' state is a hidden-by-default drawer (see multi-split.class.ts's
    // class doc) -- `open` must be set to reveal the geometry asserted below,
    // mirroring how a consumer would actually see this overlay card.
    el.open = true;
    await elementUpdated(el);

    const [panelA, panelB] = [...el.children] as [HTMLElement, HTMLElement];
    // position/inset-* are stylesheet-owned now (see multi-split.styles.ts's
    // `::slotted([data-collapse-state='floating'])` rule), not inline -- assert
    // the rendered result, not implementation.
    const computedA = getComputedStyle(panelA);
    expect(computedA.position).to.equal("absolute");
    // The browser normalizes a bare `0` length to `0px` in CSSOM.
    expect(computedA.insetInlineStart).to.equal("0px");
    expect(computedA.insetBlockStart).to.equal("0px");
    expect(computedA.insetBlockEnd).to.equal("0px");
    // The other pane takes the full split width once the collapsing pane is
    // lifted out of the flex flow entirely.
    expect(panelB.style.flex).to.include("1 0%");

    fireCollapseResize(spy.callbacks[0]!, 800); // back to wide
    await elementUpdated(el);
    expect(el.collapseState).to.equal("wide");
    expect(computedA.position).to.equal("static");
    expect(panelA.style.flex).to.include("%");
  } finally {
    spy.restore();
  }
});

it('marks the open floating drawer as a modal dialog and restores its prior role/aria-modal on close (regression)', async () => {
  const spy = installStubResizeObserver();
  try {
    const el = (await fixture(html`
      <lr-multi-split collapse="start" style="inline-size: 300px; block-size: 200px"
        ><div role="region" aria-modal="false">A</div>
        <div>B</div></lr-multi-split
      >
    `)) as LyraMultiSplit;
    await elementUpdated(el);

    fireCollapseResize(spy.callbacks[0]!, 300); // < floatBreakpoint(400) -> floating
    await elementUpdated(el);
    expect(el.collapseState).to.equal('floating');

    const [panelA] = [...el.children] as [HTMLElement];
    expect(panelA.getAttribute('role'), 'closed: no dialog role yet').to.equal('region');

    el.open = true;
    await elementUpdated(el);
    expect(panelA.getAttribute('role'), 'open: announced as a dialog').to.equal('dialog');
    expect(panelA.getAttribute('aria-modal'), 'open: announced as modal').to.equal('true');

    el.open = false;
    await elementUpdated(el);
    expect(panelA.getAttribute('role'), 'closed again: original role restored').to.equal('region');
    expect(panelA.getAttribute('aria-modal'), 'closed again: original aria-modal restored').to.equal('false');
  } finally {
    spy.restore();
  }
});

it('orders a forced responsive drawer exit after collapse-change and ignores a toggle veto', async () => {
  const spy = installStubResizeObserver();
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

    const sequence: Array<{
      type: 'collapse' | 'toggle';
      state?: string;
      detail?: LyraMultiSplitToggleDetail;
      cancelable?: boolean;
      open: boolean;
      defaultPrevented?: boolean;
    }> = [];
    el.addEventListener('lr-multi-split-collapse-change', (event) => {
      sequence.push({
        type: 'collapse',
        state: (event as CustomEvent<{ state: string }>).detail.state,
        open: el.open,
      });
    });
    el.addEventListener('lr-toggle', (event) => {
      event.preventDefault();
      sequence.push({
        type: 'toggle',
        detail: (event as CustomEvent<LyraMultiSplitToggleDetail>).detail,
        cancelable: event.cancelable,
        open: el.open,
        defaultPrevented: event.defaultPrevented,
      });
    });

    fireCollapseResize(spy.callbacks[0]!, 800);
    await elementUpdated(el);

    expect(el.collapseState).to.equal('wide');
    expect(el.open).to.be.false;
    expect(sequence).to.deep.equal([
      { type: 'collapse', state: 'wide', open: true },
      {
        type: 'toggle',
        detail: { expanded: false },
        cancelable: false,
        open: false,
        defaultPrevented: false,
      },
    ]);
  } finally {
    spy.restore();
  }
});

it('still emits one forced close when a collapse-change listener has already closed the drawer', async () => {
  const spy = installStubResizeObserver();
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

    const sequence: Array<{
      type: 'collapse' | 'toggle';
      cancelable?: boolean;
      detail?: LyraMultiSplitToggleDetail;
      open: boolean;
    }> = [];
    el.addEventListener('lr-multi-split-collapse-change', () => {
      sequence.push({ type: 'collapse', open: el.open });
      el.open = false;
    });
    el.addEventListener('lr-toggle', (event) => {
      sequence.push({
        type: 'toggle',
        detail: (event as CustomEvent<LyraMultiSplitToggleDetail>).detail,
        cancelable: event.cancelable,
        open: el.open,
      });
    });

    fireCollapseResize(spy.callbacks[0]!, 800);
    await elementUpdated(el);

    expect(el.collapseState).to.equal('wide');
    expect(el.open).to.be.false;
    expect(sequence).to.deep.equal([
      { type: 'collapse', open: true },
      { type: 'toggle', detail: { expanded: false }, cancelable: false, open: false },
    ]);
  } finally {
    spy.restore();
  }
});

it('keeps the drawer open when a collapse-change listener restores floating', async () => {
  const spy = installStubResizeObserver();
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

    const toggles: Array<{
      detail: LyraMultiSplitToggleDetail;
      cancelable: boolean;
      open: boolean;
    }> = [];
    el.addEventListener('lr-multi-split-collapse-change', (event) => {
      if ((event as CustomEvent<{ state: string }>).detail.state === 'rail') {
        el.collapseState = 'floating';
      }
    });
    el.addEventListener('lr-toggle', (event) => {
      toggles.push({
        detail: (event as CustomEvent<LyraMultiSplitToggleDetail>).detail,
        cancelable: event.cancelable,
        open: el.open,
      });
    });

    fireCollapseResize(spy.callbacks[0]!, 500);
    await elementUpdated(el);

    expect(el.collapseState).to.equal('floating');
    expect(el.open).to.be.true;
    expect(toggles).to.deep.equal([]);
  } finally {
    spy.restore();
  }
});

it("fires lr-multi-split-collapse-change only on an actual collapseState transition, not on every resize callback", async () => {
  const spy = installStubResizeObserver();
  try {
    const el = (await fixture(
      html`<lr-multi-split collapse="start"
        ><div>A</div>
        <div>B</div></lr-multi-split
      >`
    )) as LyraMultiSplit;
    await elementUpdated(el);
    // Establish a known baseline before attaching the listener, so this
    // assertion doesn't depend on whatever real width the fixture happened
    // to render at.
    fireCollapseResize(spy.callbacks[0]!, 800);
    await elementUpdated(el);

    const events: string[] = [];
    el.addEventListener("lr-multi-split-collapse-change", (e) =>
      events.push((e as CustomEvent<{ state: string }>).detail.state)
    );

    fireCollapseResize(spy.callbacks[0]!, 500); // wide -> rail: transition
    await elementUpdated(el);
    fireCollapseResize(spy.callbacks[0]!, 550); // still rail: no transition
    await elementUpdated(el);
    fireCollapseResize(spy.callbacks[0]!, 300); // rail -> floating: transition
    await elementUpdated(el);
    fireCollapseResize(spy.callbacks[0]!, 350); // still floating: no transition
    await elementUpdated(el);

    expect(events).to.deep.equal(["rail", "floating"]);
  } finally {
    spy.restore();
  }
});

it("disables dragging (pointer and keyboard) on the divider adjacent to the collapsed pane", async () => {
  const spy = installStubResizeObserver();
  try {
    const el = (await fixture(
      html`<lr-multi-split collapse="start"
        ><div>A</div>
        <div>B</div></lr-multi-split
      >`
    )) as LyraMultiSplit;
    await elementUpdated(el);
    fireCollapseResize(spy.callbacks[0]!, 300); // floating
    await elementUpdated(el);

    const divider = el.shadowRoot!.querySelector(
      '[part="divider"]'
    ) as HTMLElement;
    expect(divider.getAttribute("aria-disabled")).to.equal("true");
    expect(divider.getAttribute("tabindex")).to.equal("-1");

    const before = [...el.sizes];
    divider.setPointerCapture = () => {};
    divider.dispatchEvent(
      new PointerEvent("pointerdown", {
        bubbles: true,
        pointerId: 1,
        clientX: 100,
      })
    );
    window.dispatchEvent(
      new PointerEvent("pointermove", { pointerId: 1, clientX: 150 })
    );
    expect(el.sizes).to.deep.equal(before);
    window.dispatchEvent(new PointerEvent("pointerup", { pointerId: 1 }));

    divider.dispatchEvent(
      new KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true })
    );
    await elementUpdated(el);
    expect(el.sizes).to.deep.equal(before);
  } finally {
    spy.restore();
  }
});

it("leaves a non-adjacent divider fully draggable while a different pane is collapsed (3-panel case)", async () => {
  const spy = installStubResizeObserver();
  try {
    const el = (await fixture(
      html`<lr-multi-split collapse="start"
        ><div>A</div>
        <div>B</div>
        <div>C</div></lr-multi-split
      >`
    )) as LyraMultiSplit;
    await elementUpdated(el);
    fireCollapseResize(spy.callbacks[0]!, 300); // floating; panel 0 ("start") collapses
    await elementUpdated(el);

    const dividers = [
      ...el.shadowRoot!.querySelectorAll('[part="divider"]'),
    ] as HTMLElement[];
    // divider[0] sits between panel0/panel1 -- adjacent to the collapsed panel0.
    expect(dividers[0]!.getAttribute("aria-disabled")).to.equal("true");
    // divider[1] sits between panel1/panel2 -- not adjacent, stays enabled.
    expect(dividers[1]!.getAttribute("aria-disabled")).to.equal("false");

    const before = el.sizes[1]!;
    dividers[1]!.dispatchEvent(
      new KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true })
    );
    await elementUpdated(el);
    expect(el.sizes[1]!).to.be.greaterThan(before);
  } finally {
    spy.restore();
  }
});

it('reverts to plain wide/percent styling and clears data-collapse-state when collapse is switched back to "none" at runtime', async () => {
  const spy = installStubResizeObserver();
  try {
    const el = (await fixture(
      html`<lr-multi-split collapse="start"
        ><div>A</div>
        <div>B</div></lr-multi-split
      >`
    )) as LyraMultiSplit;
    await elementUpdated(el);
    fireCollapseResize(spy.callbacks[0]!, 300); // floating
    await elementUpdated(el);
    expect(el.getAttribute("data-collapse-state")).to.equal("floating");

    el.collapse = "none";
    await elementUpdated(el);

    expect(el.hasAttribute("data-collapse-state")).to.be.false;
    const [panelA] = [...el.children] as [HTMLElement];
    expect(panelA.dataset["collapseState"]).to.equal(undefined);
    expect(panelA.style.position).to.equal("");
    expect(panelA.style.flex).to.include("%");

    const divider = el.shadowRoot!.querySelector(
      '[part="divider"]'
    ) as HTMLElement;
    expect(divider.getAttribute("aria-disabled")).to.equal("false");
  } finally {
    spy.restore();
  }
});

it('resets collapseState to "wide" from willUpdate(), not updated(), so switching collapse back to "none" does not schedule a redundant extra render', async () => {
  const spy = installStubResizeObserver();
  try {
    const el = (await fixture(
      html`<lr-multi-split collapse="start"
        ><div>A</div>
        <div>B</div></lr-multi-split
      >`
    )) as LyraMultiSplit;
    await elementUpdated(el);
    fireCollapseResize(spy.callbacks[0]!, 300); // floating
    await elementUpdated(el);
    expect(el.collapseState).to.equal("floating");

    el.collapse = "none";
    // A property set from updated()/firstUpdated() (as opposed to
    // willUpdate()) leaves `isUpdatePending` true again the moment this
    // update's own updateComplete resolves, since Lit schedules the
    // follow-up update synchronously inside updated() but the follow-up
    // pass itself hasn't run yet -- exactly the condition Lit's own
    // dev-mode "scheduled an update ... after an update completed" warning
    // checks for. Resetting `collapseState` in willUpdate() instead means
    // it's folded into *this* render pass, so no second update is pending
    // once this one finishes.
    await el.updateComplete;
    expect(el.collapseState).to.equal("wide");
    expect((el as unknown as { isUpdatePending: boolean }).isUpdatePending).to
      .be.false;
  } finally {
    spy.restore();
  }
});

it("reconciles a directly-assigned sizes array of the wrong length from willUpdate(), not updated(), avoiding the same redundant-render pattern", async () => {
  const el = (await fixture(
    html`<lr-multi-split
      ><div>A</div>
      <div>B</div></lr-multi-split
    >`
  )) as LyraMultiSplit;
  await elementUpdated(el);

  // A consumer setting `sizes` directly to an array whose length doesn't
  // match panelCount (stale data, a race with a panel-count change, etc.)
  // makes `ensureSizes()` actually rewrite `sizes` from within the update
  // that observed the mismatch -- if that correction ran from updated()
  // instead of willUpdate() it would schedule a second update on top of the
  // one that just finished (same class of bug as the collapseState reset
  // above).
  el.sizes = [10, 20, 30, 40];
  await el.updateComplete;

  expect(el.sizes.length).to.equal(2);
  const sum = el.sizes.reduce((a, b) => a + b, 0);
  expect(sum).to.be.closeTo(100, 1e-9);
  expect((el as unknown as { isUpdatePending: boolean }).isUpdatePending).to.be
    .false;
});

it('anchors the floating overlay to inset-inline-end for collapse="end" (vs. inset-inline-start for collapse="start")', async () => {
  const spy = installResizeObserverSpy();
  try {
    // See the fixed-size comment on the "wide -> rail -> floating" test above.
    const el = (await fixture(
      html`<lr-multi-split
        collapse="end"
        style="inline-size: 300px; block-size: 200px"
        ><div>A</div>
        <div>B</div></lr-multi-split
      >`
    )) as LyraMultiSplit;
    await elementUpdated(el);
    fireCollapseResize(spy.callbacks[0]!, 300); // floating
    // Reveal the hidden-by-default drawer (see multi-split.class.ts's class doc) so its
    // geometry below is actually applied.
    el.open = true;
    await elementUpdated(el);

    const [panelA, panelB] = [...el.children] as [HTMLElement, HTMLElement];
    // position/inset-* are stylesheet-owned now (see multi-split.styles.ts), not
    // inline -- assert the rendered result, not implementation.
    expect(getComputedStyle(panelA).position).to.equal("static");
    const computedB = getComputedStyle(panelB);
    expect(computedB.position).to.equal("absolute");
    expect(computedB.insetInlineEnd).to.equal("0px");
    // inset-inline-start is never set (only the "end" edge is pinned for
    // collapse="end") -- getComputedStyle reports the browser's resolved used
    // value for the un-set (auto) inset on an absolutely positioned box, not
    // the literal keyword, so assert it's NOT also pinned to the start edge
    // rather than a specific resolved pixel value.
    expect(computedB.insetInlineStart).to.not.equal("0px");
  } finally {
    spy.restore();
  }
});

it('lets a consumer override the floating drawer\'s position/inset geometry with an ordinary (no !important) light-DOM rule', async () => {
  // Regression test for the reported defect: position/inset-block/inset-inline-*
  // used to be applied as owned inline styles, so a consumer's own plain
  // stylesheet rule -- lower cascade priority than any inline style, regardless
  // of specificity -- could never win without !important. They're stylesheet-
  // owned now (see multi-split.styles.ts), so an ordinary rule targeting the
  // panel wins at normal specificity.
  const spy = installResizeObserverSpy();
  const style = document.createElement("style");
  style.textContent = `
    [data-floating-override] { inset-block: 12px 34px; inset-inline-start: 56px; }
  `;
  document.head.append(style);
  try {
    const el = (await fixture(html`
      <lr-multi-split
        collapse="start"
        style="inline-size: 300px; block-size: 200px"
        ><div data-floating-override>A</div>
        <div>B</div></lr-multi-split
      >
    `)) as LyraMultiSplit;
    await elementUpdated(el);
    fireCollapseResize(spy.callbacks[0]!, 300); // floating
    el.open = true;
    await elementUpdated(el);

    const [panelA] = [...el.children] as [HTMLElement];
    expect(panelA.style.insetBlock, "no owned inline style to fight").to.equal(
      ""
    );
    expect(panelA.style.insetInlineStart, "no owned inline style to fight").to.equal(
      ""
    );
    const computed = getComputedStyle(panelA);
    expect(computed.position).to.equal("absolute");
    expect(computed.insetBlockStart).to.equal("12px");
    expect(computed.insetBlockEnd).to.equal("34px");
    expect(computed.insetInlineStart).to.equal("56px");
  } finally {
    style.remove();
    spy.restore();
  }
});

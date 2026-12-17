import { resolvedInShadow } from '../../../../test/shadow-style.js';
import { expectLocaleFallback } from '../../../../test/expected-locale-fallbacks.js';
import { fixture, expect, html, elementUpdated, oneEvent, waitUntil } from '@open-wc/testing';
import { hoverUntilMatched, resetMouse, sendMouse } from '../../../../test/wtr-mouse.js';
import '../../lr-multi-split.js';
import type { LyraMultiSplit } from '../../lr-multi-split.js';
import { installStubResizeObserver, fireCollapseResize } from '../../../../test/multi-split-fixtures.js';

// A press that fails mid-test must not leave the pointer down or hovering for the next test.
afterEach(() => resetMouse());

expectLocaleFallback('ar-EG', ['resizeDivider', 'resizeValuePercent']);

/** Older ResizeObserver implementations omit contentBoxSize. The component must still classify
 * the allocation from its observed base element's rendered geometry. */
function fireCollapseResizeWithoutContentBox(
  callback: ResizeObserverCallback
): void {
  callback([{} as ResizeObserverEntry], {} as ResizeObserver);
}

it("rejects invalid post-mount sizes and keeps the last valid public layout", async () => {
  const el = (await fixture(
    html`<lr-multi-split .sizes=${[30, 70]}
      ><div>A</div>
      <div>B</div></lr-multi-split
    >`
  )) as LyraMultiSplit;
  await elementUpdated(el);

  for (const invalid of [
    [Number.NaN, 100],
    [Number.POSITIVE_INFINITY, 0],
    [-10, 110],
    [5, 95],
    [60, 60],
  ]) {
    el.sizes = invalid;
    await elementUpdated(el);
    expect(el.sizes).to.deep.equal([30, 70]);
  }

  el.orientation = "vertical";
  el.sizes = [Number.NEGATIVE_INFINITY, Number.POSITIVE_INFINITY];
  await elementUpdated(el);
  expect(el.sizes).to.deep.equal([30, 70]);
  const panels = [...el.children] as HTMLElement[];
  expect(
    panels.every((panel) => !getComputedStyle(panel).flexBasis.includes("NaN"))
  ).to.be.true;
});

it("resets to an empty layout when an invalid sizes assignment has no valid previous state to fall back to (zero panels)", async () => {
  const el = (await fixture(
    html`<lr-multi-split></lr-multi-split>`
  )) as LyraMultiSplit;
  await elementUpdated(el);
  expect(el.sizes).to.deep.equal([]);

  // With zero panels, [] itself never satisfies validLiveSizes (its sum can never reach ~100), so
  // an invalid post-mount assignment has no valid previous layout to roll back to either -- unlike
  // the two-panel case above, where the last valid layout is always available to restore.
  el.sizes = [50, 50];
  await elementUpdated(el);
  expect(el.sizes).to.deep.equal([]);
});

it("re-checks an already-empty sizes array on any unrelated property update, not just a sizes assignment", async () => {
  const el = (await fixture(
    html`<lr-multi-split></lr-multi-split>`
  )) as LyraMultiSplit;
  await elementUpdated(el);
  expect(el.sizes).to.deep.equal([]);

  // Changing an unrelated property (not `sizes`) still runs willUpdate(); with zero panels the
  // `ensureSizes()` re-check on an already-empty array is a no-op, but it must run without
  // throwing and without changing `sizes`.
  el.min = 20;
  await elementUpdated(el);
  expect(el.sizes).to.deep.equal([]);
  expect(el.min).to.equal(20);
});

it("honors initialization-only properties assigned after connection but before the first update", async () => {
  const storageKey = "test-split-late-initialization-" + Math.random();
  localStorage.setItem(
    `lr-multi-split:${storageKey}:panels`,
    JSON.stringify({
      version: 1,
      panels: [
        { panelId: "first", size: 35 },
        { panelId: "second", size: 65 },
      ],
    })
  );
  const container = await fixture(html`<div></div>`);
  const el = document.createElement("lr-multi-split");
  const first = document.createElement("div");
  first.setAttribute("panel-id", "first");
  const second = document.createElement("div");
  second.setAttribute("panel-id", "second");
  el.append(first, second);

  // Connecting schedules the first Lit update. A parent renderer may commit property parts later
  // in this same turn, so initialization must not become final inside connectedCallback().
  container.append(el);
  el.defaultSizes = [20, 80];
  el.storageKey = storageKey;
  await el.updateComplete;

  // Persistence still has priority over defaultSizes, proving both late initialization inputs were
  // visible on the same first-update pass rather than the already-committed equal split winning.
  expect(el.sizes).to.deep.equal([35, 65]);
});

it("uses a late-bound defaultSizes value on the first update when no persisted layout exists", async () => {
  const container = await fixture(html`<div></div>`);
  const el = document.createElement("lr-multi-split");
  el.append(document.createElement("div"), document.createElement("div"));

  container.append(el);
  el.defaultSizes = [16.67, 83.33];
  await el.updateComplete;

  expect(el.sizes).to.deep.equal([16.67, 83.33]);
});

it("uses defaultSizes only for initialization, below valid persistence and above equal distribution", async () => {
  const firstVisitKey = "test-split-default-first-" + Math.random();
  const firstVisit = (await fixture(
    html`<lr-multi-split storage-key=${firstVisitKey} .defaultSizes=${[20, 80]}
      ><div>A</div>
      <div>B</div></lr-multi-split
    >`
  )) as LyraMultiSplit;
  await elementUpdated(firstVisit);
  expect(firstVisit.sizes).to.deep.equal([20, 80]);

  const restoredKey = "test-split-default-restored-" + Math.random();
  localStorage.setItem(
    `lr-multi-split:${restoredKey}:panels`,
    JSON.stringify({
      version: 1,
      panels: [
        { panelId: "first", size: 35 },
        { panelId: "second", size: 65 },
      ],
    })
  );
  const restored = (await fixture(
    html`<lr-multi-split storage-key=${restoredKey} .defaultSizes=${[20, 80]}
      ><div panel-id="first">A</div>
      <div panel-id="second">B</div></lr-multi-split
    >`
  )) as LyraMultiSplit;
  await elementUpdated(restored);
  expect(restored.sizes).to.deep.equal([35, 65]);

  restored.defaultSizes = [10, 90];
  await elementUpdated(restored);
  expect(restored.sizes).to.deep.equal([35, 65]);
});

it("falls back from invalid persisted sizes to defaultSizes through the initialization path", async () => {
  const storageKey = "test-split-default-invalid-" + Math.random();
  localStorage.setItem(
    `lr-multi-split:${storageKey}:panels`,
    JSON.stringify({
      version: 1,
      panels: [
        { panelId: "first", size: 5 },
        { panelId: "second", size: 95 },
      ],
    })
  );
  const el = (await fixture(
    html`<lr-multi-split
      storage-key=${storageKey}
      min="10"
      .defaultSizes=${[25, 75]}
      ><div panel-id="first">A</div>
      <div panel-id="second">B</div></lr-multi-split
    >`
  )) as LyraMultiSplit;
  await elementUpdated(el);
  expect(el.sizes).to.deep.equal([25, 75]);
});

it("resolves CSS-length defaultSizes entries against the measured container width", async () => {
  const el = await fixture<LyraMultiSplit>(html`
    <lr-multi-split
      style="display: block; inline-size: 500px;"
      .defaultSizes=${["200px", "300px"]}
    >
      <div>A</div>
      <div>B</div>
    </lr-multi-split>
  `);
  await el.updateComplete;
  expect(el.sizes[0]!).to.be.closeTo(40, 1);
  expect(el.sizes[1]!).to.be.closeTo(60, 1);
});

it("resolves mixed numeric and percent-string defaultSizes against its measured allocation", async () => {
  const el = await fixture<LyraMultiSplit>(html`
    <lr-multi-split
      style="display: block; inline-size: 400px;"
      .defaultSizes=${[25, "75%"]}
    >
      <div>A</div>
      <div>B</div>
    </lr-multi-split>
  `);
  await el.updateComplete;

  // A bare number is a percentage of the measured container, while a `%` string is resolved as
  // the same percentage in pixel space before the mixed list is normalized back to public sizes.
  expect(el.sizes[0]!).to.be.closeTo(25, 1e-6);
  expect(el.sizes[1]!).to.be.closeTo(75, 1e-6);
});

it("still accepts a pure-number defaultSizes array unchanged (unset-regression)", async () => {
  const el = await fixture<LyraMultiSplit>(html`
    <lr-multi-split
      style="display: block; inline-size: 500px;"
      .defaultSizes=${[30, 70]}
    >
      <div>A</div>
      <div>B</div>
    </lr-multi-split>
  `);
  await el.updateComplete;
  expect(el.sizes).to.deep.equal([30, 70]);
});

it("rejects a pure-number defaultSizes array that does not sum to 100 without normalizing it", async () => {
  const el = await fixture<LyraMultiSplit>(html`
    <lr-multi-split
      style="display: block; inline-size: 500px;"
      .defaultSizes=${[30, 60]}
    >
      <div>A</div>
      <div>B</div>
    </lr-multi-split>
  `);
  await el.updateComplete;
  // sum 90 -> rejected -> falls through to the equal split, unchanged from today.
  expect(el.sizes).to.deep.equal([50, 50]);
});

it("falls back to an equal split when the persisted localStorage value is malformed JSON, without throwing", async () => {
  const storageKey = "test-split-malformed-json-" + Math.random();
  localStorage.setItem(`lr-multi-split:${storageKey}:panels`, "not-json{");
  const el = (await fixture(
    html`<lr-multi-split storage-key=${storageKey}
      ><div panel-id="first">A</div>
      <div panel-id="second">B</div></lr-multi-split
    >`
  )) as LyraMultiSplit;
  await elementUpdated(el);
  expect(el.sizes).to.deep.equal([50, 50]);
});

it("switches the resize axis from its own inline-size breakpoint and reports the effective orientation", async () => {
  const spy = installStubResizeObserver();
  try {
    const el = (await fixture(
      html`<lr-multi-split
        orientation-breakpoint="500"
        narrow-orientation="vertical"
        ><div>A</div>
        <div>B</div></lr-multi-split
      >`
    )) as LyraMultiSplit;
    await elementUpdated(el);
    expect(spy.callbacks.length).to.equal(1);

    fireCollapseResize(spy.callbacks[0]!, 320);
    await elementUpdated(el);
    expect(el.effectiveOrientation).to.equal("vertical");
    expect(el.getAttribute("data-effective-orientation")).to.equal("vertical");
    const divider = el.shadowRoot!.querySelector(
      '[part="divider"]'
    ) as HTMLElement;
    expect(divider.getAttribute("aria-orientation")).to.equal("horizontal");
    const before = el.sizes[0]!;
    divider.dispatchEvent(
      new KeyboardEvent("keydown", { key: "ArrowDown", bubbles: true })
    );
    await elementUpdated(el);
    expect(el.sizes[0]!).to.be.greaterThan(before);

    const changed = oneEvent(el, "lr-multi-split-orientation-change");
    fireCollapseResize(spy.callbacks[0]!, 700);
    expect((await changed).detail).to.deep.equal({ orientation: "horizontal" });
    await elementUpdated(el);
    expect(el.effectiveOrientation).to.equal("horizontal");
    expect(divider.getAttribute("aria-orientation")).to.equal("vertical");
  } finally {
    spy.restore();
  }
});

it("falls back to observed base geometry when a ResizeObserver entry omits contentBoxSize", async () => {
  const spy = installStubResizeObserver();
  try {
    const el = (await fixture(
      html`<lr-multi-split
        collapse="start"
        style="display: block; inline-size: 800px;"
        ><div>A</div>
        <div>B</div></lr-multi-split
      >`
    )) as LyraMultiSplit;
    await elementUpdated(el);
    const base = el.shadowRoot!.querySelector('[part="base"]') as HTMLElement;
    Object.defineProperty(base, "getBoundingClientRect", {
      configurable: true,
      value: () => new DOMRect(0, 0, 500, 100),
    });

    // 500px is inside the default rail band (400px <= width < 640px). This deliberately omits
    // contentBoxSize, as older ResizeObserver implementations do.
    fireCollapseResizeWithoutContentBox(spy.callbacks[0]!);
    await elementUpdated(el);
    expect(el.collapseState).to.equal("rail");
  } finally {
    spy.restore();
  }
});

it("keeps each divider cursor tied to its effective axis and lets a disabled divider beat it", async () => {
  const el = (await fixture(
    html`<lr-multi-split orientation="vertical" style="block-size: 200px"
      ><div>A</div><div>B</div></lr-multi-split
    >`
  )) as LyraMultiSplit;
  await elementUpdated(el);
  const divider = el.shadowRoot!.querySelector<HTMLElement>('[part="divider"]')!;
  const cursor = (): string => getComputedStyle(divider).cursor;
  const cases: Array<[string, () => void, string]> = [
    ['authored vertical', () => el.removeAttribute('data-effective-orientation'), 'row-resize'],
    ['effective horizontal', () => el.setAttribute('data-effective-orientation', 'horizontal'), 'col-resize'],
    ['effective vertical', () => el.setAttribute('data-effective-orientation', 'vertical'), 'row-resize'],
  ];
  for (const [name, apply, expected] of cases) {
    apply();
    divider.removeAttribute('aria-disabled');
    expect(cursor(), name).to.equal(expected);
    divider.setAttribute('aria-disabled', 'true');
    expect(cursor(), `${name}, disabled`).to.equal('default');
  }
});

it("keeps the authored orientation and no effective marker when no breakpoint is configured", async () => {
  const el = (await fixture(
    html`<lr-multi-split orientation="vertical"
      ><div>A</div>
      <div>B</div></lr-multi-split
    >`
  )) as LyraMultiSplit;
  await elementUpdated(el);
  expect(el.effectiveOrientation).to.equal("vertical");
  expect(el.hasAttribute("data-effective-orientation")).to.be.false;
});

it("exposes the resolved container-basis orientation breakpoint in pixels via the private accessor", async () => {
  const el = (await fixture(
    html`<lr-multi-split orientation-breakpoint="500"
      ><div>A</div>
      <div>B</div></lr-multi-split
    >`
  )) as LyraMultiSplit;
  await elementUpdated(el);
  expect(
    (
      el as unknown as {
        orientationBreakpoints: { resolved: number | undefined };
      }
    ).orientationBreakpoints.resolved
  ).to.equal(500);

  el.orientationBreakpoint = "abc"; // unresolvable
  await elementUpdated(el);
  expect(
    (
      el as unknown as {
        orientationBreakpoints: { resolved: number | undefined };
      }
    ).orientationBreakpoints.resolved
  ).to.equal(undefined);
});

it("accepts a rem orientation breakpoint, crossing at the same width as the equivalent px number", async () => {
  const spy = installStubResizeObserver();
  const previousRootFontSize = document.documentElement.style.fontSize;
  try {
    // 31.25rem at a 16px root is exactly the 500px the sibling test above uses.
    document.documentElement.style.fontSize = "16px";
    const el = (await fixture(
      html`<lr-multi-split
        orientation-breakpoint="31.25rem"
        narrow-orientation="vertical"
        ><div>A</div>
        <div>B</div></lr-multi-split
      >`
    )) as LyraMultiSplit;
    await elementUpdated(el);
    // The attribute is no longer coerced to a number, so the CSS length survives intact.
    expect(el.orientationBreakpoint).to.equal("31.25rem");
    expect(spy.callbacks.length).to.equal(1);

    fireCollapseResize(spy.callbacks[0]!, 501);
    await elementUpdated(el);
    expect(el.effectiveOrientation).to.equal("horizontal");
    expect(el.getAttribute("data-effective-orientation")).to.equal(
      "horizontal"
    );

    fireCollapseResize(spy.callbacks[0]!, 499);
    await elementUpdated(el);
    expect(el.effectiveOrientation).to.equal("vertical");
    expect(el.getAttribute("data-effective-orientation")).to.equal("vertical");
  } finally {
    document.documentElement.style.fontSize = previousRootFontSize;
    spy.restore();
  }
});

it("keeps the bare-number orientation breakpoint working from both the attribute and the property", async () => {
  const spy = installStubResizeObserver();
  try {
    const el = (await fixture(
      html`<lr-multi-split
        orientation-breakpoint="900"
        narrow-orientation="vertical"
        ><div>A</div>
        <div>B</div></lr-multi-split
      >`
    )) as LyraMultiSplit;
    await elementUpdated(el);
    expect(spy.callbacks.length).to.equal(1);

    fireCollapseResize(spy.callbacks[0]!, 899);
    await elementUpdated(el);
    expect(el.effectiveOrientation).to.equal("vertical");
    fireCollapseResize(spy.callbacks[0]!, 901);
    await elementUpdated(el);
    expect(el.effectiveOrientation).to.equal("horizontal");

    // The same threshold assigned as a real number behaves identically.
    el.orientationBreakpoint = 900;
    await elementUpdated(el);
    expect(el.effectiveOrientation).to.equal("horizontal");
    fireCollapseResize(spy.callbacks[0]!, 899);
    await elementUpdated(el);
    expect(el.effectiveOrientation).to.equal("vertical");
    expect(el.getAttribute("data-effective-orientation")).to.equal("vertical");
    fireCollapseResize(spy.callbacks[0]!, 901);
    await elementUpdated(el);
    expect(el.effectiveOrientation).to.equal("horizontal");
  } finally {
    spy.restore();
  }
});

it("re-resolves a rem orientation breakpoint per measurement, so a root font-size change moves the crossing width", async () => {
  const spy = installStubResizeObserver();
  const previousRootFontSize = document.documentElement.style.fontSize;
  try {
    document.documentElement.style.fontSize = "16px";
    const el = (await fixture(
      html`<lr-multi-split
        orientation-breakpoint="20rem"
        narrow-orientation="vertical"
        ><div>A</div>
        <div>B</div></lr-multi-split
      >`
    )) as LyraMultiSplit;
    await elementUpdated(el);

    // 20rem === 320px here, so 400px is still above the breakpoint.
    fireCollapseResize(spy.callbacks[0]!, 400);
    await elementUpdated(el);
    expect(el.effectiveOrientation).to.equal("horizontal");

    // 20rem === 640px now: the *same* measured width is suddenly below it.
    document.documentElement.style.fontSize = "32px";
    fireCollapseResize(spy.callbacks[0]!, 400);
    await elementUpdated(el);
    expect(el.effectiveOrientation).to.equal("vertical");
    expect(el.getAttribute("data-effective-orientation")).to.equal("vertical");
  } finally {
    document.documentElement.style.fontSize = previousRootFontSize;
    spy.restore();
  }
});

it("treats an unparseable orientation breakpoint as unset (no observation, no effective marker)", async () => {
  const spy = installStubResizeObserver();
  try {
    const el = (await fixture(
      html`<lr-multi-split
        orientation-breakpoint="abc"
        narrow-orientation="vertical"
        ><div>A</div>
        <div>B</div></lr-multi-split
      >`
    )) as LyraMultiSplit;
    await elementUpdated(el);
    // Gated on the *resolved* length, not on the raw property being non-null: an
    // unresolvable value must not arm the observer it could never cross.
    expect(spy.callbacks.length).to.equal(0);
    expect(el.effectiveOrientation).to.equal("horizontal");
    expect(el.hasAttribute("data-effective-orientation")).to.be.false;

    // A viewport unit is deliberately unresolvable too (it would mix reference boxes).
    el.orientationBreakpoint = "80vw";
    await elementUpdated(el);
    expect(spy.callbacks.length).to.equal(0);
    expect(el.hasAttribute("data-effective-orientation")).to.be.false;

    // ...but a resolvable value assigned later still arms it normally.
    el.orientationBreakpoint = "500px";
    await elementUpdated(el);
    expect(spy.callbacks.length).to.equal(1);
    fireCollapseResize(spy.callbacks[0]!, 320);
    await elementUpdated(el);
    expect(el.effectiveOrientation).to.equal("vertical");
    expect(el.getAttribute("data-effective-orientation")).to.equal("vertical");
  } finally {
    spy.restore();
  }
});

it("supports vertical orientation with vertical arrow keys", async () => {
  const el = (await fixture(
    html`<lr-multi-split orientation="vertical"
      ><div>A</div>
      <div>B</div></lr-multi-split
    >`
  )) as LyraMultiSplit;
  await elementUpdated(el);
  expect(el.orientation).to.equal("vertical");

  const divider = el.shadowRoot!.querySelector(
    '[part="divider"]'
  ) as HTMLElement;
  const before = el.sizes[0]!;
  divider.dispatchEvent(
    new KeyboardEvent("keydown", { key: "ArrowDown", bubbles: true })
  );
  await elementUpdated(el);
  expect(el.sizes[0]!).to.be.greaterThan(before);
});

it("applies flex styles and interleaving order to panels", async () => {
  const el = (await fixture(
    html`<lr-multi-split
      ><div>A</div>
      <div>B</div>
      <div>C</div></lr-multi-split
    >`
  )) as LyraMultiSplit;
  await elementUpdated(el);

  const [panelA, panelB, panelC] = [...el.children] as [HTMLElement, HTMLElement, HTMLElement];
  expect(panelA.style.flex).to.include("%");
  // Panels sit at even order values (0, 2, 4…); dividers (rendered in the
  // shadow root) take the odd slots (1, 3…) in between, so flexbox
  // interleaves panel/divider/panel/divider/panel visually.
  expect(panelA.style.order).to.equal("0");
  expect(panelB.style.order).to.equal("2");
  expect(panelC.style.order).to.equal("4");
});

for (const direction of ["ltr", "rtl"] as const) {
  it(`reserves a contained horizontal divider gutter without stealing ${direction.toUpperCase()} panel input`, async () => {
    const el = (await fixture(html`
      <lr-multi-split
        dir=${direction}
        style="inline-size: 320px; block-size: 120px"
      >
        <button data-side="a" style="inline-size:100%; block-size:100%">
          A
        </button>
        <button data-side="b" style="inline-size:100%; block-size:100%">
          B
        </button>
      </lr-multi-split>
    `)) as LyraMultiSplit;
    await elementUpdated(el);
    const base = el.shadowRoot!.querySelector('[part="base"]') as HTMLElement;
    const divider = el.shadowRoot!.querySelector(
      '[part="divider"]'
    ) as HTMLElement;
    const [panelA, panelB] = [...el.children] as [HTMLElement, HTMLElement];
    const baseRect = base.getBoundingClientRect();
    const dividerRect = divider.getBoundingClientRect();
    const aRect = panelA.getBoundingClientRect();
    const bRect = panelB.getBoundingClientRect();

    expect(dividerRect.width).to.be.at.least(36);
    expect(dividerRect.left).to.be.at.least(baseRect.left - 0.5);
    expect(dividerRect.right).to.be.at.most(baseRect.right + 0.5);
    const overlapA =
      Math.min(dividerRect.right, aRect.right) -
      Math.max(dividerRect.left, aRect.left);
    const overlapB =
      Math.min(dividerRect.right, bRect.right) -
      Math.max(dividerRect.left, bRect.left);
    expect(overlapA).to.be.at.most(0.5);
    expect(overlapB).to.be.at.most(0.5);

    const paintedRule = getComputedStyle(divider, "::before");
    expect(parseFloat(paintedRule.width)).to.be.closeTo(3, 0.5);
    expect(parseFloat(paintedRule.left)).to.be.closeTo(
      (dividerRect.width - 3) / 2,
      0.75
    );

    for (const [panel, expected] of [
      [panelA, "a"],
      [panelB, "b"],
    ] as const) {
      const rect = panel.getBoundingClientRect();
      const edgeX =
        Math.abs(rect.right - dividerRect.left) < 1
          ? rect.right - 1
          : rect.left + 1;
      const hit = panel.ownerDocument.elementFromPoint(
        edgeX,
        rect.top + rect.height / 2
      );
      expect(
        (hit as HTMLElement | null)?.closest("button")?.dataset["side"]
      ).to.equal(expected);
    }
  });
}

it("reserves a contained vertical divider gutter and paints only its center", async () => {
  const el = (await fixture(html`
    <lr-multi-split
      orientation="vertical"
      style="inline-size: 320px; block-size: 240px"
    >
      <button data-side="a" style="inline-size:100%; block-size:100%">A</button>
      <button data-side="b" style="inline-size:100%; block-size:100%">B</button>
    </lr-multi-split>
  `)) as LyraMultiSplit;
  await elementUpdated(el);
  const base = el.shadowRoot!.querySelector('[part="base"]') as HTMLElement;
  const divider = el.shadowRoot!.querySelector(
    '[part="divider"]'
  ) as HTMLElement;
  const [panelA, panelB] = [...el.children] as [HTMLElement, HTMLElement];
  const baseRect = base.getBoundingClientRect();
  const dividerRect = divider.getBoundingClientRect();

  expect(dividerRect.height).to.be.at.least(36);
  expect(dividerRect.top).to.be.at.least(baseRect.top - 0.5);
  expect(dividerRect.bottom).to.be.at.most(baseRect.bottom + 0.5);
  for (const panel of [panelA, panelB]) {
    const rect = panel.getBoundingClientRect();
    const overlap =
      Math.min(dividerRect.bottom, rect.bottom) -
      Math.max(dividerRect.top, rect.top);
    expect(overlap).to.be.at.most(0.5);
  }

  const paintedRule = getComputedStyle(divider, "::before");
  expect(parseFloat(paintedRule.height)).to.be.closeTo(3, 0.5);
  expect(parseFloat(paintedRule.top)).to.be.closeTo(
    (dividerRect.height - 3) / 2,
    0.75
  );
  const panelRect = panelA.getBoundingClientRect();
  const hit = panelA.ownerDocument.elementFromPoint(
    panelRect.left + panelRect.width / 2,
    panelRect.bottom - 1
  );
  expect(
    (hit as HTMLElement | null)?.closest("button")?.dataset["side"]
  ).to.equal("a");
});

// -- Divider color/thickness cssprop hooks ---------------------------------

it("defaults the divider hairline to --lr-color-border/-brand/-brand+mix with none of the new color cssprops set (unset regression)", async () => {
  const el = (await fixture(html`
    <lr-multi-split style="inline-size: 320px; block-size: 120px"
      ><div>A</div>
      <div>B</div></lr-multi-split
    >`)) as LyraMultiSplit;
  await elementUpdated(el);
  const divider = el.shadowRoot!.querySelector(
    '[part="divider"]'
  ) as HTMLElement;

  const expectedResting = resolvedInShadow(
    el,
    "background-color: var(--lr-color-border)",
    "background-color"
  );
  const expectedHover = resolvedInShadow(
    el,
    "background-color: var(--lr-color-brand)",
    "background-color"
  );
  const expectedActive = resolvedInShadow(
    el,
    "background-color: color-mix(in oklab, var(--lr-color-brand), var(--lr-color-mix-partner) var(--lr-color-mix-active))",
    "background-color"
  );

  expect(getComputedStyle(divider, "::before").backgroundColor).to.equal(
    expectedResting
  );

  try {
    await hoverUntilMatched(divider, "the divider never reported :hover");
    await waitUntil(
      () =>
        getComputedStyle(divider, "::before").backgroundColor ===
        expectedHover,
      "the divider hairline never reached its default hover color"
    );
    await sendMouse({ type: "down" });
    await waitUntil(
      () =>
        getComputedStyle(divider, "::before").backgroundColor ===
        expectedActive,
      "the divider hairline never reached its default active color"
    );
  } finally {
    await resetMouse();
  }
});

it("lets a consumer retheme the divider hairline via --lr-multi-split-divider-color/-hover-color/-active-color", async () => {
  const el = (await fixture(html`
    <lr-multi-split
      style="inline-size: 320px; block-size: 120px;
        --lr-multi-split-divider-color: rgb(10, 20, 30);
        --lr-multi-split-divider-hover-color: rgb(40, 50, 60);
        --lr-multi-split-divider-active-color: rgb(70, 80, 90);"
      ><div>A</div>
      <div>B</div></lr-multi-split
    >`)) as LyraMultiSplit;
  await elementUpdated(el);
  const divider = el.shadowRoot!.querySelector(
    '[part="divider"]'
  ) as HTMLElement;

  expect(getComputedStyle(divider, "::before").backgroundColor).to.equal(
    "rgb(10, 20, 30)"
  );

  try {
    await hoverUntilMatched(divider, "the divider never reported :hover");
    await waitUntil(
      () =>
        getComputedStyle(divider, "::before").backgroundColor ===
        "rgb(40, 50, 60)",
      "the divider hairline never reached its overridden hover color"
    );
    await sendMouse({ type: "down" });
    await waitUntil(
      () =>
        getComputedStyle(divider, "::before").backgroundColor ===
        "rgb(70, 80, 90)",
      "the divider hairline never reached its overridden active color"
    );
  } finally {
    await resetMouse();
  }
});

it("separates the painted hairline's thickness (--lr-multi-split-divider-thickness) from the pointer target size, without shrinking the WCAG 2.5.8 target", async () => {
  const el = (await fixture(html`
    <lr-multi-split
      style="inline-size: 320px; block-size: 120px; --lr-multi-split-divider-thickness: 9px;"
      ><div>A</div>
      <div>B</div></lr-multi-split
    >`)) as LyraMultiSplit;
  await elementUpdated(el);
  const divider = el.shadowRoot!.querySelector(
    '[part="divider"]'
  ) as HTMLElement;
  const dividerRect = divider.getBoundingClientRect();
  const paintedRule = getComputedStyle(divider, "::before");

  // The painted line grew to the overridden thickness...
  expect(parseFloat(paintedRule.width)).to.be.closeTo(9, 0.5);
  // ...but the pointer target track is untouched -- it's still governed solely by
  // --lr-multi-split-divider-target-size (unset here, so its own default floor).
  expect(dividerRect.width).to.be.at.least(36);
});

it("never shrinks the divider's pointer target even when the painted thickness is set larger than the target track", async () => {
  const el = (await fixture(html`
    <lr-multi-split
      style="inline-size: 320px; block-size: 120px; --lr-multi-split-divider-thickness: 60px;"
      ><div>A</div>
      <div>B</div></lr-multi-split
    >`)) as LyraMultiSplit;
  await elementUpdated(el);
  const divider = el.shadowRoot!.querySelector(
    '[part="divider"]'
  ) as HTMLElement;
  const dividerRect = divider.getBoundingClientRect();

  // The default target-size floor (max(--lr-icon-button-size, --lr-size-3px), 36px today) is
  // unaffected by an oversized thickness hook -- the two are read by disjoint declarations.
  expect(dividerRect.width).to.be.at.least(36);
});

it("reconciles panelCount and sizes when a panel is added after connect (slotchange)", async () => {
  const el = (await fixture(
    html`<lr-multi-split
      ><div>A</div>
      <div>B</div></lr-multi-split
    >`
  )) as LyraMultiSplit;
  await elementUpdated(el);
  expect(el.sizes.length).to.equal(2);
  expect(el.shadowRoot!.querySelectorAll('[part="divider"]').length).to.equal(
    1
  );

  const slot = el.shadowRoot!.querySelector("slot") as HTMLSlotElement;
  const slotChanged = oneEvent(slot, "slotchange");
  const panelC = document.createElement("div");
  panelC.textContent = "C";
  el.appendChild(panelC);
  await slotChanged;
  await elementUpdated(el);

  expect(el.sizes.length).to.equal(3);
  expect(el.shadowRoot!.querySelectorAll('[part="divider"]').length).to.equal(
    2
  );
});

it("reconciles panelCount and sizes when a panel is removed after connect (slotchange)", async () => {
  const el = (await fixture(
    html`<lr-multi-split
      ><div>A</div>
      <div>B</div>
      <div>C</div></lr-multi-split
    >`
  )) as LyraMultiSplit;
  await elementUpdated(el);
  expect(el.sizes.length).to.equal(3);
  expect(el.shadowRoot!.querySelectorAll('[part="divider"]').length).to.equal(
    2
  );

  const slot = el.shadowRoot!.querySelector("slot") as HTMLSlotElement;
  const slotChanged = oneEvent(slot, "slotchange");
  el.removeChild(el.lastElementChild!);
  await slotChanged;
  await elementUpdated(el);

  expect(el.sizes.length).to.equal(2);
  expect(el.shadowRoot!.querySelectorAll('[part="divider"]').length).to.equal(
    1
  );
});

it("clears sizes to an empty array when every panel is removed (panelCount drops to 0)", async () => {
  const el = (await fixture(
    html`<lr-multi-split
      ><div>A</div>
      <div>B</div></lr-multi-split
    >`
  )) as LyraMultiSplit;
  await elementUpdated(el);
  expect(el.sizes.length).to.equal(2);

  const slot = el.shadowRoot!.querySelector("slot") as HTMLSlotElement;
  const slotChanged = oneEvent(slot, "slotchange");
  while (el.firstElementChild) el.removeChild(el.firstElementChild);
  await slotChanged;
  await elementUpdated(el);

  expect(el.sizes).to.deep.equal([]);
  expect(el.shadowRoot!.querySelectorAll('[part="divider"]').length).to.equal(
    0
  );
});

it("avoids a NaN redistribution divide-by-zero when every kept panel starts at 0% after a panel removal", async () => {
  const el = (await fixture(
    html`<lr-multi-split
      ><div>A</div>
      <div>B</div>
      <div>C</div></lr-multi-split
    >`
  )) as LyraMultiSplit;
  await elementUpdated(el);
  el.sizes = [0, 0, 100];
  await elementUpdated(el);

  const slot = el.shadowRoot!.querySelector("slot") as HTMLSlotElement;
  const slotChanged = oneEvent(slot, "slotchange");
  el.removeChild(el.lastElementChild!); // removes the one panel holding all the size
  await slotChanged;
  await elementUpdated(el);

  expect(el.sizes.length).to.equal(2);
  el.sizes.forEach((size) => expect(Number.isFinite(size)).to.be.true);
});

it("computes aria-valuemax per divider from its two adjacent panels for 3+ panels", async () => {
  const el = (await fixture(
    html`<lr-multi-split min="10"
      ><div>A</div>
      <div>B</div>
      <div>C</div></lr-multi-split
    >`
  )) as LyraMultiSplit;
  el.sizes = [50, 30, 20];
  await elementUpdated(el);
  const dividers = [
    ...el.shadowRoot!.querySelectorAll('[part="divider"]'),
  ] as HTMLElement[];
  expect(dividers.length).to.equal(2);
  // divider 0 sits between panels 0 and 1: max = 50 + 30 - 10 = 70 (not 100 - 10 = 90)
  expect(dividers[0]!.getAttribute("aria-valuemax")).to.equal("70");
  // divider 1 sits between panels 1 and 2: max = 30 + 20 - 10 = 40 (not 90)
  expect(dividers[1]!.getAttribute("aria-valuemax")).to.equal("40");
});

it("reports each divider's achievable ARIA range from both adjacent panel constraints", async () => {
  const el = (await fixture(
    html`<lr-multi-split
      ><div>A</div>
      <div>B</div>
      <div>C</div></lr-multi-split
    >`
  )) as LyraMultiSplit;
  el.sizes = [50, 30, 20];
  el.panelConstraints = [
    { minPercent: 20, maxPercent: 60 },
    { minPercent: 15, maxPercent: 35 },
    { minPercent: 10, maxPercent: 40 },
  ];
  await elementUpdated(el);
  const dividers = [
    ...el.shadowRoot!.querySelectorAll<HTMLElement>('[part="divider"]'),
  ];

  expect(
    dividers.map((divider) => [
      divider.getAttribute("aria-valuenow"),
      divider.getAttribute("aria-valuemin"),
      divider.getAttribute("aria-valuemax"),
    ])
  ).to.deep.equal([
    ["50", "45", "60"],
    ["30", "15", "35"],
  ]);
});

it("falls back to 0 for a divider's sizes-derived values when sizes is momentarily shorter than panelCount, without throwing", async () => {
  const el = (await fixture(
    html`<lr-multi-split
      ><div>A</div>
      <div>B</div></lr-multi-split
    >`
  )) as LyraMultiSplit;
  await elementUpdated(el);
  // Bypasses the normal willUpdate()->ensureSizes() reconciliation: render() is called directly
  // (below) before Lit's own update cycle has a chance to correct the mismatch.
  el.sizes = [];
  expect(() => el.render()).to.not.throw();
  await elementUpdated(el);
});

it("does not throw when localStorage.getItem/setItem are unavailable (e.g. blocked or quota-exceeded)", async () => {
  const originalGetItem = localStorage.getItem;
  const originalSetItem = localStorage.setItem;
  localStorage.getItem = () => {
    throw new DOMException("blocked", "SecurityError");
  };
  localStorage.setItem = () => {
    throw new DOMException("blocked", "SecurityError");
  };
  try {
    const el = (await fixture(
      html`<lr-multi-split storage-key="blocked-test"
        ><div panel-id="first">A</div>
        <div panel-id="second">B</div></lr-multi-split
      >`
    )) as LyraMultiSplit;
    await elementUpdated(el);
    const divider = el.shadowRoot!.querySelector(
      '[part="divider"]'
    ) as HTMLElement;
    divider.dispatchEvent(
      new KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true })
    );
    await elementUpdated(el);
  } finally {
    localStorage.getItem = originalGetItem;
    localStorage.setItem = originalSetItem;
  }
});

it("lets a keyboard resize climb out of a sub-min starting size instead of getting stuck", async () => {
  const el = (await fixture(
    html`<lr-multi-split min="0"
      ><div>A</div>
      <div>B</div></lr-multi-split
    >`
  )) as LyraMultiSplit;
  // Simulates the equal-split-across-many-panels case (e.g. 20 panels at 5%
  // each with the default min=10): a panel starts below `min`.
  el.sizes = [5, 95];
  await elementUpdated(el);
  el.min = 10;
  const divider = el.shadowRoot!.querySelector(
    '[part="divider"]'
  ) as HTMLElement;

  divider.dispatchEvent(
    new KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true })
  );
  await elementUpdated(el);
  // Clamps straight to `min` instead of leaving the panel stuck at 5+2=7.
  expect(el.sizes[0]!).to.equal(10);

  divider.dispatchEvent(
    new KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true })
  );
  await elementUpdated(el);
  expect(el.sizes[0]!).to.equal(12);
});

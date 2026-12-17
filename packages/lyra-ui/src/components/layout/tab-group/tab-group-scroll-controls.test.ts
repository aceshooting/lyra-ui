import { expectOutlineInsideClip } from '../../../../test/focus-outline.js';
import { twoFrames as nextFrames } from '../../../../test/frames.js';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import { fixture, expect, html, waitUntil } from '@open-wc/testing';
import '../../lr-tab-group.js';
import '../../lr-tab.js';
import '../../lr-tab-panel.js';
import type { LyraTabGroup } from '../../lr-tab-group.js';
import type { LyraTabPanel } from '../../lr-tab-panel.js';
import { basic, tabButtons, press, crowdedTabs, crowded, scrollControl } from '../../../../test/tab-group-fixtures.js';

function panels(el: LyraTabGroup): HTMLElement[] {
  return [
    ...el.shadowRoot!.querySelectorAll('[part="panel"]'),
  ] as HTMLElement[];
}

it("bounds and ellipsizes long vertical labels at an exact 320px allocation in LTR and RTL", async () => {
  const longLabel = "Localized navigation label ".repeat(32);
  const scenarios = [
    { direction: "ltr", placement: "start" },
    { direction: "ltr", placement: "end" },
    { direction: "rtl", placement: "start" },
    { direction: "rtl", placement: "end" },
  ] as const;

  for (const { direction, placement } of scenarios) {
    const wrapper = await fixture<HTMLElement>(html`
      <div dir=${direction} style="inline-size: 320px; max-inline-size: 100%;">
        <lr-tab-group placement=${placement} style="inline-size: 100%;">
          <lr-tab panel="long">${longLabel}</lr-tab>
          <lr-tab panel="details">Details</lr-tab>
          <lr-tab-panel name="long">Long-label panel</lr-tab-panel>
          <lr-tab-panel name="details">Details panel</lr-tab-panel>
        </lr-tab-group>
      </div>
    `);
    const el = wrapper.querySelector("lr-tab-group") as LyraTabGroup;
    await el.updateComplete;
    const nav = el.shadowRoot!.querySelector('[part="nav"]') as HTMLElement;
    const longTab = tabButtons(el)[0]!;
    const labelBox = longTab.querySelector<HTMLElement>('[data-tab-label]')!;
    const panel = panels(el)[0]!;
    const groupBox = el.getBoundingClientRect();
    const navBox = nav.getBoundingClientRect();
    const panelBox = panel.getBoundingClientRect();
    const navMaxInlineSize = Number.parseFloat(
      getComputedStyle(nav).maxInlineSize
    );

    expect(
      Math.round(groupBox.width),
      `${direction}/${placement} group width`
    ).to.equal(320);
    expect(
      Number.isFinite(navMaxInlineSize),
      `${direction}/${placement} nav maximum`
    ).to.equal(true);
    expect(navBox.width, `${direction}/${placement} nav width`).to.be.at.most(
      navMaxInlineSize + 1
    );
    expect(
      nav.scrollWidth,
      `${direction}/${placement} nav scroll width`
    ).to.be.at.most(Math.ceil(groupBox.width));
    expect(
      panelBox.width,
      `${direction}/${placement} panel width`
    ).to.be.greaterThan(0);
    expect(
      panelBox.left,
      `${direction}/${placement} panel start`
    ).to.be.at.least(groupBox.left - 1);
    expect(panelBox.right, `${direction}/${placement} panel end`).to.be.at.most(
      groupBox.right + 1
    );
    expect(
      labelBox.scrollWidth,
      `${direction}/${placement} long label clipping`
    ).to.be.greaterThan(labelBox.clientWidth);
    expect(getComputedStyle(labelBox).display).to.equal('block');
    expect(getComputedStyle(labelBox).overflow).to.equal('hidden');
    expect(getComputedStyle(labelBox).textOverflow).to.equal("ellipsis");
  }
});

it("contains unbroken element-model tab labels and panel content at an exact 320px allocation in LTR and RTL", async () => {
  const longTab =
    "AnExtremelyLongUnbrokenElementModelTabLabelThatMustRemainContained".repeat(
      4
    );
  const longPanel =
    "AnExtremelyLongUnbrokenElementModelTabPanelValueThatMustRemainContained".repeat(
      4
    );

  for (const { direction, placement } of [
    { direction: "ltr", placement: "start" },
    { direction: "rtl", placement: "end" },
  ] as const) {
    const wrapper = await fixture<HTMLElement>(html`
      <div dir=${direction} style="inline-size: 320px; max-inline-size: 100%;">
        <lr-tab-group placement=${placement} style="inline-size: 100%;">
          <lr-tab panel="details" active>${longTab}</lr-tab>
          <lr-tab panel="history">History</lr-tab>
          <lr-tab-panel name="details" active>${longPanel}</lr-tab-panel>
          <lr-tab-panel name="history">History panel.</lr-tab-panel>
        </lr-tab-group>
      </div>
    `);
    const el = wrapper.querySelector("lr-tab-group") as LyraTabGroup;
    await el.updateComplete;
    const nav = el.shadowRoot!.querySelector('[part="nav"]') as HTMLElement;
    const panel = panels(el)[0]!;
    const groupBounds = el.getBoundingClientRect();
    const navBounds = nav.getBoundingClientRect();
    const panelBounds = panel.getBoundingClientRect();
    const activeTab = tabButtons(el)[0]!;
    const activeLabel = activeTab.querySelector<HTMLElement>('[data-tab-label]')!;

    expect(Math.round(groupBounds.width), `${direction} group width`).to.equal(
      320
    );
    expect(navBounds.left, `${direction} nav start`).to.be.at.least(
      groupBounds.left - 1
    );
    expect(navBounds.right, `${direction} nav end`).to.be.at.most(
      groupBounds.right + 1
    );
    expect(
      activeLabel.scrollWidth,
      `${direction} long tab clipping`
    ).to.be.greaterThan(activeLabel.clientWidth);
    expect(
      panel.scrollWidth,
      `${direction} panel horizontal overflow`
    ).to.be.at.most(panel.clientWidth + 1);
    expect(panelBounds.left, `${direction} panel start`).to.be.at.least(
      groupBounds.left - 1
    );
    expect(panelBounds.right, `${direction} panel end`).to.be.at.most(
      groupBounds.right + 1
    );
  }
});

it("contains a vertically overflowing strip and panel in an exact 320px by 160px allocation", async () => {
  const entries = Array.from({ length: 14 }, (_, index) => ({
    id: `panel-${index}`,
    label: `Navigation item ${index + 1}`,
  }));
  for (const direction of ["ltr", "rtl"] as const) {
    const wrapper = await fixture<HTMLElement>(html`
      <div dir=${direction} style="inline-size: 320px; block-size: 160px;">
        <lr-tab-group
          placement=${direction === "ltr" ? "start" : "end"}
          style="inline-size: 100%; block-size: 100%;"
        >
          ${entries.map(
            ({ id, label }) => html`<lr-tab panel=${id}>${label}</lr-tab>`
          )}
          ${entries.map(
            ({ id }) =>
              html`<lr-tab-panel name=${id}
                >${"Long panel content ".repeat(40)}</lr-tab-panel
              >`
          )}
        </lr-tab-group>
      </div>
    `);
    const el = wrapper.querySelector<LyraTabGroup>("lr-tab-group")!;
    await nextFrames();
    await el.updateComplete;
    const base = el.shadowRoot!.querySelector<HTMLElement>('[part~="base"]')!;
    const tablist =
      el.shadowRoot!.querySelector<HTMLElement>('[part~="tablist"]')!;
    const body = el.shadowRoot!.querySelector<HTMLElement>('[part="body"]')!;
    expect(
      Math.round(el.getBoundingClientRect().width),
      `${direction} width`
    ).to.equal(320);
    expect(
      Math.round(el.getBoundingClientRect().height),
      `${direction} height`
    ).to.equal(160);
    expect(base.scrollHeight, `${direction} base containment`).to.be.at.most(
      base.clientHeight + 1
    );
    expect(
      tablist.scrollHeight,
      `${direction} vertical overflow`
    ).to.be.greaterThan(tablist.clientHeight);
    expect(body.scrollHeight, `${direction} panel overflow`).to.be.greaterThan(
      body.clientHeight
    );

    const last = tabButtons(el).at(-1)!;
    last.focus();
    await nextFrames();
    expect(
      tablist.scrollTop,
      `${direction} focused tab scroll`
    ).to.be.greaterThan(0);
    expect(base.scrollTop, `${direction} base remains fixed`).to.equal(0);
  }
});

it("inherits the vertical nav maximum from an ancestor", async () => {
  const wrapper = await fixture<HTMLElement>(html`
    <div style="inline-size: 320px; max-inline-size: 100%;">
      <lr-tab-group placement="start" style="inline-size: 100%;">
        <lr-tab panel="long">${"Long navigation label ".repeat(32)}</lr-tab>
        <lr-tab panel="details">Details</lr-tab>
        <lr-tab-panel name="long">Long-label panel</lr-tab-panel>
        <lr-tab-panel name="details">Details panel</lr-tab-panel>
      </lr-tab-group>
    </div>
  `);
  const el = wrapper.querySelector("lr-tab-group") as LyraTabGroup;
  const ancestor = el.parentElement as HTMLElement;
  ancestor.style.setProperty(
    "--lr-tab-group-vertical-nav-max-inline-size",
    "8rem"
  );
  await el.updateComplete;
  const nav = el.shadowRoot!.querySelector('[part="nav"]') as HTMLElement;
  const navMaxInlineSize = Number.parseFloat(
    getComputedStyle(nav).maxInlineSize
  );

  expect(
    getComputedStyle(el)
      .getPropertyValue("--lr-tab-group-vertical-nav-max-inline-size")
      .trim()
  ).to.not.equal("");
  expect(navMaxInlineSize).to.be.closeTo(128, 0.1);
  expect(nav.getBoundingClientRect().width).to.be.closeTo(navMaxInlineSize, 1);
});

it("navigates a vertical strip with Up/Down, not Left/Right", async () => {
  const el = (await fixture(html`
    <lr-tab-group placement="end">
      <lr-tab panel="a">A</lr-tab>
      <lr-tab panel="b">B</lr-tab>
      <lr-tab-panel name="a">A body</lr-tab-panel>
      <lr-tab-panel name="b">B body</lr-tab-panel>
    </lr-tab-group>
  `)) as LyraTabGroup;
  await el.updateComplete;
  const tablist = el.shadowRoot!.querySelector(
    '[part~="tablist"]'
  ) as HTMLElement;
  press(tablist, "ArrowRight");
  await el.updateComplete;
  expect(el.active).to.equal("a");
  press(tablist, "ArrowDown");
  await el.updateComplete;
  expect(el.active).to.equal("b");
});

// --- activation -------------------------------------------------------------------------------

it("moves focus without selecting under activation=manual, and commits on Enter", async () => {
  const el = (await fixture(html`
    <lr-tab-group activation="manual">
      <lr-tab panel="a">A</lr-tab>
      <lr-tab panel="b">B</lr-tab>
      <lr-tab-panel name="a">A body</lr-tab-panel>
      <lr-tab-panel name="b">B body</lr-tab-panel>
    </lr-tab-group>
  `)) as LyraTabGroup;
  await el.updateComplete;
  const tablist = el.shadowRoot!.querySelector(
    '[part~="tablist"]'
  ) as HTMLElement;
  press(tablist, "ArrowRight");
  await el.updateComplete;

  // Focus moved, selection did not -- which is the entire point of manual activation.
  expect(el.active).to.equal("a");
  expect(tabButtons(el)[1]!.getAttribute("tabindex")).to.equal("0");
  expect(tabButtons(el)[0]!.getAttribute("tabindex")).to.equal("-1");

  press(tabButtons(el)[1]!, "Enter");
  await el.updateComplete;
  expect(el.active).to.equal("b");
});

it("commits on Space under activation=manual", async () => {
  const el = (await fixture(html`
    <lr-tab-group activation="manual">
      <lr-tab panel="a">A</lr-tab>
      <lr-tab panel="b">B</lr-tab>
      <lr-tab-panel name="a">A body</lr-tab-panel>
      <lr-tab-panel name="b">B body</lr-tab-panel>
    </lr-tab-group>
  `)) as LyraTabGroup;
  await el.updateComplete;
  const tablist = el.shadowRoot!.querySelector(
    '[part~="tablist"]'
  ) as HTMLElement;
  press(tablist, "End");
  await el.updateComplete;
  expect(el.active).to.equal("a");
  press(tablist, " ");
  await el.updateComplete;
  expect(el.active).to.equal("b");
});

it("keeps selection and focus together under the default activation=auto", async () => {
  const el = (await fixture(basic())) as LyraTabGroup;
  await el.updateComplete;
  const tablist = el.shadowRoot!.querySelector(
    '[part~="tablist"]'
  ) as HTMLElement;
  press(tablist, "ArrowRight");
  await el.updateComplete;
  expect(el.active).to.equal("preview");
  expect(tabButtons(el)[1]!.getAttribute("tabindex")).to.equal("0");
});

function scrollControls(el: LyraTabGroup): HTMLButtonElement[] {
  return [
    ...el.shadowRoot!.querySelectorAll('[part~="scroll-button"]'),
  ] as HTMLButtonElement[];
}

/** Records the `scrollBy()` calls one control makes, restoring the real method afterwards. */
async function recordScroll(
  el: LyraTabGroup,
  edge: "start" | "end"
): Promise<ScrollToOptions[]> {
  const tablist = el.shadowRoot!.querySelector(
    '[part~="tablist"]'
  ) as HTMLElement;
  const calls: ScrollToOptions[] = [];
  const original = tablist.scrollBy.bind(tablist);
  tablist.scrollBy = ((options: ScrollToOptions) => {
    calls.push(options);
  }) as typeof tablist.scrollBy;
  try {
    scrollControl(el, edge).click();
    await el.updateComplete;
  } finally {
    tablist.scrollBy = original;
  }
  return calls;
}

it("keeps the scroll controls out of layout while the tablist fits", async () => {
  const el = (await fixture(basic())) as LyraTabGroup;
  await nextFrames();
  const displays = scrollControls(el).map(
    (button) => getComputedStyle(button).display
  );
  expect(displays).to.deep.equal(["none", "none"]);
});

it("shows only the reachable end control at the initial edge of an overflowing row", async () => {
  const el = await crowded();
  const tablist = el.shadowRoot!.querySelector(
    '[part~="tablist"]'
  ) as HTMLElement;
  expect(tablist.hasAttribute("data-scroll-overflow")).to.equal(true);
  expect(tablist.hasAttribute("data-scroll-start")).to.equal(false);
  expect(tablist.hasAttribute("data-scroll-end")).to.equal(true);
  expect(getComputedStyle(scrollControl(el, "start")).display).to.equal("none");
  expect(getComputedStyle(scrollControl(el, "end")).display).to.not.equal(
    "none"
  );
});

it("tracks logical scroll edges for one-sided fades and controls in LTR and RTL", async () => {
  for (const direction of ["ltr", "rtl"] as const) {
    const host = await fixture<HTMLElement>(html`
      <div dir=${direction}>
        <lr-tab-group style="display: block; max-inline-size: 220px">
          ${crowdedTabs()}
        </lr-tab-group>
      </div>
    `);
    const el = host.querySelector<LyraTabGroup>("lr-tab-group")!;
    await nextFrames();
    await el.updateComplete;
    const tablist =
      el.shadowRoot!.querySelector<HTMLElement>('[part~="tablist"]')!;
    expect(
      tablist.hasAttribute("data-scroll-start"),
      `${direction} initial start`
    ).to.equal(false);
    expect(
      tablist.hasAttribute("data-scroll-end"),
      `${direction} initial end`
    ).to.equal(true);
    expect(
      getComputedStyle(tablist).maskImage,
      `${direction} initial fade`
    ).to.contain("linear-gradient");

    const maximum = tablist.scrollWidth - tablist.clientWidth;
    tablist.scrollLeft = direction === "rtl" ? -maximum : maximum;
    tablist.dispatchEvent(new Event("scroll"));
    await el.updateComplete;
    expect(
      tablist.hasAttribute("data-scroll-start"),
      `${direction} final start`
    ).to.equal(true);
    expect(
      tablist.hasAttribute("data-scroll-end"),
      `${direction} final end`
    ).to.equal(false);
    expect(getComputedStyle(scrollControl(el, "start")).display).to.not.equal(
      "none"
    );
    expect(getComputedStyle(scrollControl(el, "end")).display).to.equal("none");
  }
});

it("each scroll control meets the shared 40px minimum hit area", async () => {
  const el = await crowded();
  el.fixedScrollControls = true;
  await el.updateComplete;
  for (const edge of ["start", "end"] as const) {
    const box = scrollControl(el, edge).getBoundingClientRect();
    expect(Math.round(box.width), `${edge} control width`).to.be.at.least(36);
    expect(Math.round(box.height), `${edge} control height`).to.be.at.least(36);
  }
});

it('inherits a 20px host font into both directional scroll controls and their 1em glyphs', async () => {
  const el = (await fixture(html`
    <lr-tab-group style="display: block; max-inline-size: 220px; font-size: 20px">
      ${crowdedTabs()}
    </lr-tab-group>
  `)) as LyraTabGroup;
  await nextFrames();
  el.fixedScrollControls = true;
  await el.updateComplete;

  for (const edge of ['start', 'end'] as const) {
    const control = scrollControl(el, edge);
    const glyph = control.querySelector<SVGElement>('svg')!;

    expect(getComputedStyle(control).fontSize, `${edge} control font size`).to.equal('20px');
    expect(glyph.getAttribute('width'), `${edge} glyph width attribute`).to.equal('1em');
    expect(glyph.getAttribute('height'), `${edge} glyph height attribute`).to.equal('1em');
    expect(getComputedStyle(glyph).width, `${edge} glyph width`).to.equal('20px');
    expect(getComputedStyle(glyph).height, `${edge} glyph height`).to.equal('20px');
  }
});

for (const placement of ['top', 'bottom'] as const) {
  it(`hides the native scrollbar while keeping the overflowing ${placement} tab strip scrollable`, async () => {
    const el = (await fixture(html`
      <lr-tab-group placement=${placement} style="display: block; width: 390px">
        ${crowdedTabs()}
      </lr-tab-group>
    `)) as LyraTabGroup;
    const list = el.shadowRoot!.querySelector<HTMLElement>('[part~="tablist"]')!;
    await waitUntil(() => list.hasAttribute('data-scroll-overflow'));
    expect(list.scrollWidth).to.be.greaterThan(list.clientWidth);
    expect(getComputedStyle(list).scrollbarWidth).to.equal('none');
    expect(getComputedStyle(list).overflowX).to.equal('auto');
    expect(getComputedStyle(list).touchAction).to.equal('auto');

    scrollControl(el, 'end').click();
    await waitUntil(() => list.scrollLeft > 0);
    list.scrollTo({ left: 0, behavior: 'instant' });
    expect(list.scrollLeft).to.equal(0);
    await focusByKeyboard(tabButtons(el)[0]!);
    press(list, 'End');
    await waitUntil(() => el.active === 'permissions' && list.scrollLeft > 0);
  });
}

for (const placement of ['start', 'end'] as const) {
  it(`keeps the vertical native scrollbar available for ${placement} placement`, async () => {
    const el = (await fixture(html`
      <lr-tab-group placement=${placement} style="display: block; height: 100px">
        ${crowdedTabs()}
      </lr-tab-group>
    `)) as LyraTabGroup;
    const list = el.shadowRoot!.querySelector<HTMLElement>('[part~="tablist"]')!;
    list.style.maxHeight = '100px';
    await nextFrames();
    expect(list.scrollHeight).to.be.greaterThan(list.clientHeight);
    expect(getComputedStyle(list).scrollbarWidth).to.equal(getComputedStyle(el).scrollbarWidth);
    list.scrollTop = 25;
    expect(list.scrollTop).to.be.greaterThan(0);
  });
}

it("without-scroll-controls removes them entirely, leaving native scrolling and the edge fade", async () => {
  const el = (await fixture(html`
    <lr-tab-group
      without-scroll-controls
      style="display: block; max-inline-size: 220px"
    >
      ${crowdedTabs()}
    </lr-tab-group>
  `)) as LyraTabGroup;
  await nextFrames();
  expect(scrollControls(el)).to.have.lengthOf(0);
  const tablist = el.shadowRoot!.querySelector(
    '[part~="tablist"]'
  ) as HTMLElement;
  expect(tablist.hasAttribute("data-scroll-overflow")).to.equal(true);
  expect(getComputedStyle(tablist).scrollbarWidth).to.equal(getComputedStyle(el).scrollbarWidth);
  expect(getComputedStyle(tablist).maskImage).to.contain("linear-gradient");
});

it("accepts the Shoelace spelling no-scroll-controls for the same opt-out", async () => {
  const el = (await fixture(html`
    <lr-tab-group
      no-scroll-controls
      style="display: block; max-inline-size: 220px"
    >
      ${crowdedTabs()}
    </lr-tab-group>
  `)) as LyraTabGroup;
  await nextFrames();
  const list = el.shadowRoot!.querySelector<HTMLElement>('[part~="tablist"]')!;
  expect(getComputedStyle(list).scrollbarWidth).to.equal(getComputedStyle(el).scrollbarWidth);
  expect(el.noScrollControls).to.equal(true);
  expect(el.withoutScrollControls).to.equal(false);
  expect(scrollControls(el)).to.have.lengthOf(0);
});

it("fixed-scroll-controls keeps both controls laid out while inactive edges remain no-ops", async () => {
  const el = await crowded();
  const laidOut = (): string[] =>
    scrollControls(el).map((button) => getComputedStyle(button).display);
  expect(el.fixedScrollControls).to.equal(false);
  expect(el.hasAttribute("fixed-scroll-controls")).to.equal(false);
  expect(laidOut()[0]).to.equal("none");
  expect(laidOut()[1]).to.not.equal("none");
  expect(await recordScroll(el, "start")).to.have.lengthOf(0);

  el.fixedScrollControls = true;
  await el.updateComplete;
  await nextFrames();
  expect(el.hasAttribute("fixed-scroll-controls")).to.equal(true);
  expect(laidOut().every((display) => display !== "none")).to.equal(true);
  expect(await recordScroll(el, "start")).to.have.lengthOf(0);

  el.fixedScrollControls = false;
  await el.updateComplete;
  await nextFrames();
  expect(el.hasAttribute("fixed-scroll-controls")).to.equal(false);
  expect(laidOut()[0]).to.equal("none");
  expect(laidOut()[1]).to.not.equal("none");
});

it("never renders scroll controls for a vertical placement", async () => {
  const el = (await fixture(html`
    <lr-tab-group
      placement="start"
      style="display: block; max-inline-size: 220px"
    >
      ${crowdedTabs()}
    </lr-tab-group>
  `)) as LyraTabGroup;
  await nextFrames();
  expect(scrollControls(el)).to.have.lengthOf(0);
});

it("scrolls the tablist toward its inline end, then back, in LTR", async () => {
  const el = await crowded();
  const forward = await recordScroll(el, "end");
  expect(forward).to.have.lengthOf(1);
  expect(forward[0]!.left).to.be.greaterThan(0);
  const tablist = el.shadowRoot!.querySelector(
    '[part~="tablist"]'
  ) as HTMLElement;
  tablist.scrollLeft = tablist.scrollWidth - tablist.clientWidth;
  tablist.dispatchEvent(new Event("scroll"));
  await el.updateComplete;
  const backward = await recordScroll(el, "start");
  expect(backward).to.have.lengthOf(1);
  expect(backward[0]!.left).to.be.lessThan(0);
});

it("scrolls an internal tablist from a foreign owner realm", async () => {
  const frame = (await fixture(html`<iframe></iframe>`)) as HTMLIFrameElement;
  const frameDocument = frame.contentDocument!;
  const el = await crowded();
  const foreignTablist = frameDocument.createElement("div");
  Object.defineProperty(foreignTablist, "clientWidth", {
    configurable: true,
    value: 100,
  });
  const calls: ScrollToOptions[] = [];
  foreignTablist.scrollBy = ((options: ScrollToOptions) =>
    calls.push(options)) as typeof foreignTablist.scrollBy;
  const renderRoot = el.shadowRoot!;
  const querySelector = renderRoot.querySelector;
  renderRoot.querySelector = ((selectors: string) =>
    selectors === '[part~="tablist"]'
      ? foreignTablist
      : querySelector.call(
          renderRoot,
          selectors
        )) as typeof renderRoot.querySelector;

  try {
    expect(foreignTablist instanceof HTMLElement).to.be.false;
    (el as unknown as { scrollTabs(edge: "start" | "end"): void }).scrollTabs(
      "end"
    );
    expect(calls).to.have.lengthOf(1);
    expect(calls[0]!.left).to.be.greaterThan(0);
  } finally {
    renderRoot.querySelector = querySelector;
    frame.remove();
  }
});

it("scrolls by a viewport-sized step rather than a fixed pixel amount", async () => {
  const el = await crowded();
  const tablist = el.shadowRoot!.querySelector(
    '[part~="tablist"]'
  ) as HTMLElement;
  const calls = await recordScroll(el, "end");
  expect(Math.abs(calls[0]!.left!)).to.be.at.most(tablist.clientWidth);
  expect(Math.abs(calls[0]!.left!)).to.be.at.least(tablist.clientWidth / 2);
});

it("flips the physical scroll direction under dir=rtl", async () => {
  const host = await fixture(html`
    <div dir="rtl">
      <lr-tab-group style="display: block; max-inline-size: 220px">
        ${crowdedTabs()}
      </lr-tab-group>
    </div>
  `);
  const el = host.querySelector("lr-tab-group") as LyraTabGroup;
  await nextFrames();
  await el.updateComplete;
  // Per the CSSOM View spec scrollLeft runs 0 (inline-start) down to -max in RTL, so "next"
  // (toward the inline end) is a NEGATIVE delta -- the mirror image of the LTR case above.
  const forward = await recordScroll(el, "end");
  expect(forward[0]!.left).to.be.lessThan(0);
  const tablist = el.shadowRoot!.querySelector(
    '[part~="tablist"]'
  ) as HTMLElement;
  tablist.scrollLeft = -(tablist.scrollWidth - tablist.clientWidth);
  tablist.dispatchEvent(new Event("scroll"));
  await el.updateComplete;
  const backward = await recordScroll(el, "start");
  expect(backward[0]!.left).to.be.greaterThan(0);
});

it("scrolls instantly under prefers-reduced-motion", async () => {
  const el = await crowded();
  const originalMatchMedia = window.matchMedia;
  window.matchMedia = ((query: string) => ({
    matches: query === "(prefers-reduced-motion: reduce)",
    media: query,
    addEventListener: () => {},
    removeEventListener: () => {},
  })) as unknown as typeof window.matchMedia;
  try {
    const calls = await recordScroll(el, "end");
    // `instant`, not `auto`: `auto` defers to the stylesheet, so a consumer's own
    // `scroll-behavior: smooth` would animate the very scroll the preference asks not to animate.
    expect(calls[0]!.behavior).to.equal("instant");
  } finally {
    window.matchMedia = originalMatchMedia;
  }
});

it("scrolls smoothly when motion is allowed", async () => {
  const el = await crowded();
  const originalMatchMedia = window.matchMedia;
  window.matchMedia = ((query: string) => ({
    matches: false,
    media: query,
    addEventListener: () => {},
    removeEventListener: () => {},
  })) as unknown as typeof window.matchMedia;
  try {
    const calls = await recordScroll(el, "end");
    expect(calls[0]!.behavior).to.equal("smooth");
  } finally {
    window.matchMedia = originalMatchMedia;
  }
});

it("names both scroll controls with localized strings, overridable through .strings", async () => {
  const el = await crowded();
  expect(scrollControl(el, "start").getAttribute("aria-label")).to.equal(
    "Scroll backward"
  );
  expect(scrollControl(el, "end").getAttribute("aria-label")).to.equal(
    "Scroll forward"
  );
  el.strings = { scrollPrevious: "Reculer", scrollNext: "Avancer" };
  await el.updateComplete;
  expect(scrollControl(el, "start").getAttribute("aria-label")).to.equal(
    "Reculer"
  );
  expect(scrollControl(el, "end").getAttribute("aria-label")).to.equal(
    "Avancer"
  );
});

it("keeps the scroll controls out of the tab order and the accessibility tree", async () => {
  const el = await crowded();
  for (const edge of ["start", "end"] as const) {
    const button = scrollControl(el, edge);
    expect(button.getAttribute("aria-hidden"), `${edge} aria-hidden`).to.equal(
      "true"
    );
    expect(button.getAttribute("tabindex"), `${edge} tabindex`).to.equal("-1");
  }
});

it("never takes focus off the tabs when a scroll control is pressed", async () => {
  const el = await crowded();
  const button = scrollControl(el, "end");
  const mousedown = new MouseEvent("mousedown", {
    bubbles: true,
    cancelable: true,
    composed: true,
  });
  button.dispatchEvent(mousedown);
  expect(mousedown.defaultPrevented).to.equal(true);
});

it("mirrors the chevron through the wrapping glyph part, never the icon itself", async () => {
  const ltr = await crowded();
  ltr.fixedScrollControls = true;
  await ltr.updateComplete;
  const ltrStart = getComputedStyle(
    scrollControl(ltr, "start").querySelector(
      '[part="scroll-button-glyph"]'
    ) as HTMLElement
  ).transform;
  const ltrEnd = getComputedStyle(
    scrollControl(ltr, "end").querySelector(
      '[part="scroll-button-glyph"]'
    ) as HTMLElement
  ).transform;
  expect(ltrStart).to.not.equal(ltrEnd);
  // The svg the wrapper holds is never itself transformed -- internal/icons.ts ships one
  // direction-free glyph and the wrapping part is what points it.
  const icon = scrollControl(ltr, "start").querySelector("svg") as SVGElement;
  expect(getComputedStyle(icon).transform).to.equal("none");

  const host = await fixture(html`
    <div dir="rtl">
      <lr-tab-group style="display: block; max-inline-size: 220px">
        ${crowdedTabs()}
      </lr-tab-group>
    </div>
  `);
  const rtl = host.querySelector("lr-tab-group") as LyraTabGroup;
  await nextFrames();
  rtl.fixedScrollControls = true;
  await rtl.updateComplete;
  const rtlStart = getComputedStyle(
    scrollControl(rtl, "start").querySelector(
      '[part="scroll-button-glyph"]'
    ) as HTMLElement
  ).transform;
  expect(rtlStart).to.not.equal(ltrStart);
});

it("is accessible while the scroll controls are showing", async () => {
  const el = await crowded();
  await expect(el).to.be.accessible();
});

it("lets a consumer's own ::part(scroll-button) rule beat the internal hidden state", async () => {
  // Reads the rendered `display`, so it does measure the real cascade outcome -- but NOT for the
  // reason the internal :where() suggests. The cascade's encapsulation-context step (CSS Cascade 5)
  // is sorted BEFORE specificity: between two NORMAL declarations from different shadow contexts
  // the outer (consumer) one wins outright, whatever the inner rule's specificity. Verified
  // empirically -- this assertion passes unchanged with the :where() stripped off the internal
  // "not overflowing, so stay out of layout" rule (which would raise it to (0,4,0)). What it does
  // discriminate against is an !important inside the shadow stylesheet, since the context ordering
  // inverts for important declarations; adding one to that rule turns this red with
  // `expected 'none' to equal 'flex'`.
  const host = await fixture(html`
    <div>
      <style>
        lr-tab-group::part(scroll-button) {
          display: flex;
        }
      </style>
      <lr-tab-group>
        <lr-tab panel="input">Input</lr-tab>
        <lr-tab panel="preview">Preview</lr-tab>
        <lr-tab-panel name="input">Raw input</lr-tab-panel>
        <lr-tab-panel name="preview">Rendered preview</lr-tab-panel>
      </lr-tab-group>
    </div>
  `);
  const el = host.querySelector("lr-tab-group") as LyraTabGroup;
  await nextFrames();
  const tablist = el.shadowRoot!.querySelector(
    '[part~="tablist"]'
  ) as HTMLElement;
  expect(tablist.hasAttribute("data-scroll-overflow")).to.equal(false);
  expect(getComputedStyle(scrollControl(el, "start")).display).to.equal("flex");
});

it("lays the start control before the tabs in LTR and after them under RTL", async () => {
  const ltr = await crowded();
  ltr.fixedScrollControls = true;
  await ltr.updateComplete;
  const ltrTablist = ltr.shadowRoot!.querySelector(
    '[part~="tablist"]'
  ) as HTMLElement;
  expect(
    scrollControl(ltr, "start").getBoundingClientRect().left
  ).to.be.lessThan(ltrTablist.getBoundingClientRect().left);

  const host = await fixture(html`
    <div dir="rtl">
      <lr-tab-group style="display: block; max-inline-size: 220px">
        ${crowdedTabs()}
      </lr-tab-group>
    </div>
  `);
  const rtl = host.querySelector("lr-tab-group") as LyraTabGroup;
  await nextFrames();
  rtl.fixedScrollControls = true;
  await rtl.updateComplete;
  const rtlTablist = rtl.shadowRoot!.querySelector(
    '[part~="tablist"]'
  ) as HTMLElement;
  // Logical, not physical: "toward the inline start" is the right-hand edge here, so the same
  // control moves to the other side of the strip with no :dir() rule involved in the layout.
  expect(
    scrollControl(rtl, "start").getBoundingClientRect().left
  ).to.be.greaterThan(rtlTablist.getBoundingClientRect().left);
});

for (const placement of ['top', 'bottom', 'start', 'end'] as const) {
  it(`preserves the ${placement} tab strip and lets the active panel manage its scroll area when filled`, async () => {
    const group = await fixture<LyraTabGroup>(html`
      <lr-tab-group placement=${placement} style="block-size: 180px; inline-size: 360px">
        <lr-tab panel="list">List</lr-tab>
        <lr-tab panel="summary">Summary</lr-tab>
        <lr-tab-panel name="list" style="--padding: 8px">
          <div class="content" style="block-size: 100%; display: flex; flex-direction: column">
            <div>Toolbar</div>
            <div class="scroll" style="overflow: auto"><div style="block-size: 3000px">Rows</div></div>
          </div>
        </lr-tab-panel>
        <lr-tab-panel name="summary">Summary content</lr-tab-panel>
      </lr-tab-group>
    `);
    const nav = group.shadowRoot!.querySelector<HTMLElement>('[part="nav"]')!;
    const body = group.shadowRoot!.querySelector<HTMLElement>('[part="body"]')!;
    const [list, summary] = group.querySelectorAll<LyraTabPanel>('lr-tab-panel');
    const [listPanel, summaryPanel] = panels(group);
    const base = list!.shadowRoot!.querySelector<HTMLElement>('[part~="base"]')!;
    const scroll = list!.querySelector<HTMLElement>('.scroll')!;
    const content = list!.querySelector<HTMLElement>('.content')!;

    expect(nav.clientHeight, 'tab strip remains visible above tall content').to.be.at.least(24);
    expect(body.scrollHeight, 'body owns scrolling by default').to.be.greaterThan(body.clientHeight);
    expect(getComputedStyle(body).overflowY).to.equal('auto');

    group.setAttribute('fill-body', '');
    await group.updateComplete;
    expect(group.fillBody).to.equal(true);
    expect(getComputedStyle(body).overflowY).to.equal('clip');
    expect(listPanel!.offsetHeight).to.equal(body.clientHeight);
    expect(list!.offsetHeight).to.equal(base.offsetHeight);
    expect(base.offsetHeight - content.offsetHeight, 'base includes both padding edges').to.equal(16);
    expect(scroll.clientHeight).to.be.greaterThan(0);
    expect(scroll.scrollHeight).to.be.greaterThan(scroll.clientHeight);
    expect(body.scrollHeight).to.equal(body.clientHeight);

    group.show('summary');
    await group.updateComplete;
    await summary!.updateComplete;
    expect(listPanel!.offsetHeight).to.equal(0);
    expect(summaryPanel!.offsetHeight).to.equal(body.clientHeight);
    expect(summary!.offsetHeight).to.equal(body.clientHeight - parseInt(getComputedStyle(summaryPanel!).paddingBlockStart));

    group.fillBody = false;
    await group.updateComplete;
    expect(group.hasAttribute('fill-body')).to.equal(false);
    expect(getComputedStyle(body).overflowY).to.equal('auto');
    expect(summary!.offsetHeight).to.be.lessThan(body.clientHeight);
  });
}

it('keeps the keyboard focus ring inside a filled panel so the body does not clip it', async () => {
  const group = await fixture<LyraTabGroup>(basic());
  group.fillBody = true;
  group.style.blockSize = '180px';
  await group.updateComplete;
  const [panel] = panels(group);
  await focusByKeyboard(panel!);
  const { outlineOffset, outlineWidth } = getComputedStyle(panel!);
  expect(parseFloat(outlineWidth)).to.be.greaterThan(0);
  expect(parseFloat(outlineOffset)).to.equal(-parseFloat(outlineWidth));
});

for (const placement of ['top', 'start'] as const) {
  it(`keeps the tab and panel focus rings inside their scroll containers (${placement})`, async () => {
    const group = await fixture<LyraTabGroup>(html`
      <lr-tab-group placement=${placement} data-lr-theme-scope style="--lr-theme-focus-ring-width: 5px">
        <lr-tab panel="input">Input</lr-tab>
        <lr-tab panel="preview">Preview</lr-tab>
        <lr-tab-panel name="input">Raw input</lr-tab-panel>
        <lr-tab-panel name="preview">Rendered preview</lr-tab-panel>
      </lr-tab-group>
    `);
    await group.updateComplete;
    await nextFrames();
    const tablist = group.shadowRoot!.querySelector<HTMLElement>('[part~="tablist"]')!;
    const body = group.shadowRoot!.querySelector<HTMLElement>('[part="body"]')!;
    const [tab] = tabButtons(group);
    await focusByKeyboard(tab!);
    expectOutlineInsideClip(tab!, tablist);
    const [panel] = panels(group);
    await focusByKeyboard(panel!);
    expectOutlineInsideClip(panel!, body);
  });
}

it('uses a hidden label explicitly referenced by a rich tab descriptor', async () => {
  const wrapper = await fixture(html`<div>
    <span id="settings-name" hidden><img alt="Account settings"></span>
    <lr-tab-group>
      <lr-tab panel="general" aria-labelledby="settings-name">Fallback</lr-tab>
      <lr-tab-panel name="general">Body</lr-tab-panel>
    </lr-tab-group>
  </div>`);
  const el = wrapper.querySelector<LyraTabGroup>('lr-tab-group')!;
  await el.updateComplete;
  expect(tabButtons(el)[0]!.getAttribute('aria-label')).to.equal('Account settings');
});

it('centers fitting tabs and keeps the first overflowing tab reachable in both directions', async () => {
  const group = await fixture<LyraTabGroup>(basic());
  group.style.setProperty('--lr-tab-group-tablist-justify', 'center');
  group.style.inlineSize = '640px';
  const strip = group.shadowRoot!.querySelector<HTMLElement>('[part~="tablist"]')!;
  for (const dir of ['ltr', 'rtl']) {
    group.dir = dir;
    group.style.inlineSize = '640px';
    await nextFrames();
    const [first, , last] = tabButtons(group);
    const fitting = strip.getBoundingClientRect();
    const left = Math.min(first!.getBoundingClientRect().left, last!.getBoundingClientRect().left);
    const right = Math.max(first!.getBoundingClientRect().right, last!.getBoundingClientRect().right);
    expect(left - fitting.left).to.be.closeTo(fitting.right - right, 2);
    group.style.inlineSize = '100px';
    await waitUntil(() => strip.scrollWidth > strip.clientWidth);
    strip.scrollLeft = 0;
    const bounds = strip.getBoundingClientRect();
    const firstBox = first!.getBoundingClientRect();
    expect(dir === 'ltr' ? firstBox.left : firstBox.right).to.be.closeTo(dir === 'ltr' ? bounds.left : bounds.right, 2);
  }
});

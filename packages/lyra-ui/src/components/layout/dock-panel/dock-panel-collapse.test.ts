import { recordInlineStyleWrites } from '../../../../test/inline-style-writes.js';

import { fixture, expect, html, elementUpdated } from "@open-wc/testing";
import "../../lr-dock-panel.js";
import type { LyraDockPanel, LyraDockPanelCollapseChangeDetail } from "../../lr-dock-panel.js";
import { expectStaleAttribute } from '../../../../test/expected-stale-attributes.js';
import { expectLocaleFallback } from '../../../../test/expected-locale-fallbacks.js';

// These fixtures deliberately verify that retired attributes remain inert.
expectStaleAttribute('lr-dock-panel', 'edge');
expectStaleAttribute('lr-dock-panel', 'resizable');

// Removed-attribute regression tests below deliberately author these; see the helper.
expectStaleAttribute('lr-dock-panel', 'size');
expectStaleAttribute('lr-dock-panel', 'min-size');
expectStaleAttribute('lr-dock-panel', 'max-size');
// The Arabic value-text fixture overrides only `resizeValuePixels`; the handle name stays English.
expectLocaleFallback('ar-EG', ['dockPanelResize']);

async function dockedFixture(attrs = "", edge = "end"): Promise<LyraDockPanel> {
  const wrapper = (await fixture(
    `<div style="position: relative; height: 20rem; display: flex;">
      <div style="flex: 1;">main</div>
      <lr-dock-panel placement="${edge}" ${attrs}>panel body</lr-dock-panel>
    </div>`
  )) as HTMLDivElement;
  return wrapper.querySelector("lr-dock-panel") as LyraDockPanel;
}

it("toggles collapsed via the collapse-toggle button and emits lr-toggle", async () => {
  const el = await dockedFixture('extent="280px" collapsible');
  await elementUpdated(el);
  const toggle = el.shadowRoot!.querySelector(
    '[part="collapse-toggle"]'
  ) as HTMLElement;
  expect(toggle !== null).to.equal(true);
  expect(toggle.getAttribute("aria-expanded")).to.equal("true");

  let requestDetail: LyraDockPanelCollapseChangeDetail | undefined;
  let detail: LyraDockPanelCollapseChangeDetail | undefined;
  el.addEventListener(
    "lr-toggle-request",
    (e) =>
      (requestDetail = (e as CustomEvent<LyraDockPanelCollapseChangeDetail>)
        .detail)
  );
  el.addEventListener(
    "lr-toggle",
    (e) =>
      (detail = (e as CustomEvent<LyraDockPanelCollapseChangeDetail>).detail)
  );
  toggle.click();
  await elementUpdated(el);

  expect(el.collapsed).to.equal(true);
  expect(requestDetail).to.deep.equal({ expanded: false });
  expect(detail).to.deep.equal({ expanded: false });
  expect(requestDetail).to.not.equal(detail);
  expect(Object.isFrozen(requestDetail)).to.equal(true);
  expect(Object.isFrozen(detail)).to.equal(true);
  expect(toggle.getAttribute("aria-expanded")).to.equal("false");
  const content = el.shadowRoot!.querySelector(
    '[part="content"]'
  ) as HTMLElement;
  expect(content.hidden).to.equal(true);
  // No drag handle while collapsed -- nothing meaningful to resize.
  expect(el.shadowRoot!.querySelector('[part="handle"]') === null).to.equal(
    true
  );
});

it('emits the canonical toggle pair once and lets its request veto a reentrant click', async () => {
  const el = await dockedFixture('extent="280px" collapsible');
  const button = el.shadowRoot!.querySelector('[part="collapse-toggle"]') as HTMLButtonElement;
  const seen: string[] = [];
  el.addEventListener('lr-toggle-request', (event) => {
    seen.push('request');
    button.click();
    event.preventDefault();
  });
  el.addEventListener('lr-toggle', () => seen.push('toggle'));
  button.click();
  expect(el.collapsed).to.equal(false);
  expect(seen).to.deep.equal(['request']);
});

it('does not overwrite an identical host collapsed write made in a toggle request', async () => {
  const el = await dockedFixture('extent="280px" collapsible');
  const button = el.shadowRoot!.querySelector('[part="collapse-toggle"]') as HTMLButtonElement;
  let accepted = 0;
  el.addEventListener('lr-toggle-request', () => { el.collapsed = false; });
  el.addEventListener('lr-toggle', () => { accepted += 1; });
  button.click();
  expect(el.collapsed).to.equal(false);
  expect(accepted).to.equal(0);
});

it("emits a cancelable lr-toggle-request before lr-toggle, vetoing the mutation when prevented", async () => {
  const el = await dockedFixture('extent="280px" collapsible');
  await elementUpdated(el);
  const toggle = el.shadowRoot!.querySelector(
    '[part="collapse-toggle"]'
  ) as HTMLElement;

  const order: string[] = [];
  el.addEventListener("lr-toggle-request", (e) => {
    order.push("lr-toggle-request");
    expect((e as CustomEvent).cancelable).to.equal(true);
    expect(
      el.collapsed,
      "collapsed must still be false while the request is pending"
    ).to.equal(false);
    e.preventDefault();
  });
  el.addEventListener("lr-toggle", () =>
    order.push("lr-toggle")
  );

  toggle.click();
  await elementUpdated(el);

  expect(
    order,
    "a prevented request must veto the mutation and skip lr-toggle"
  ).to.deep.equal(["lr-toggle-request"]);
  expect(el.collapsed).to.equal(false);
});

it("no longer emits the removed lr-collapse-request or lr-collapse-change events", async () => {
  const el = await dockedFixture('extent="280px" collapsible');
  await elementUpdated(el);
  const removed: string[] = [];
  el.addEventListener("lr-collapse-request", () => removed.push("lr-collapse-request"));
  el.addEventListener("lr-collapse-change", () => removed.push("lr-collapse-change"));
  const toggled: string[] = [];
  el.addEventListener("lr-toggle", () => toggled.push("lr-toggle"));
  (el.shadowRoot!.querySelector('[part="collapse-toggle"]') as HTMLElement).click();
  await elementUpdated(el);
  expect(toggled).to.have.length(1);
  expect(removed).to.have.length(0);
});

it("preserves the last expanded extent across a collapse/expand round trip", async () => {
  const el = await dockedFixture('extent="280px" collapsible');
  await elementUpdated(el);
  expect(el.extent).to.equal("280px");

  const toggle = el.shadowRoot!.querySelector(
    '[part="collapse-toggle"]'
  ) as HTMLElement;
  toggle.click();
  await elementUpdated(el);
  expect(el.collapsed).to.equal(true);
  expect(el.extent).to.equal("280px"); // untouched while collapsed

  toggle.click();
  await elementUpdated(el);
  expect(el.collapsed).to.equal(false);
  expect(el.extent).to.equal("280px");
  expect(el.getBoundingClientRect().width).to.be.closeTo(280, 1);
});

// The start/end chevron mirroring is a live CSS :dir(rtl) rule (dock-panel.styles.ts), not a
// JS-computed inline style, so it's read back through getComputedStyle's resolved transform
// matrix rather than the (now placement="top"/"bottom"-only) inline style attribute.
function chevronRotationDeg(el: LyraDockPanel): number {
  const span = el.shadowRoot!.querySelector(
    '[part="collapse-toggle"] .chevron'
  ) as HTMLElement;
  const matrix = new DOMMatrixReadOnly(getComputedStyle(span).transform);
  return Math.round(Math.atan2(matrix.b, matrix.a) * (180 / Math.PI));
}

it("rotates the collapse-toggle chevron toward the pinned edge when expanded, away when collapsed", async () => {
  // placement="end" in LTR is physically pinned to the right: expanded, the
  // chevron (which points right at 0deg by default) should point straight
  // at that pinned edge; collapsed, it should flip to point away (left).
  const endLtr = await dockedFixture("collapsible", "end");
  await elementUpdated(endLtr);
  expect(chevronRotationDeg(endLtr)).to.equal(0);
  endLtr.collapsed = true;
  await elementUpdated(endLtr);
  expect(Math.abs(chevronRotationDeg(endLtr))).to.equal(180);

  // Mirrored case: placement="start" under dir="rtl" is *also* physically pinned
  // to the right (the inline-start side flips to the right under RTL), so
  // it must match the placement="end" LTR case exactly.
  const rtlWrapper = (await fixture(
    html`<div
      dir="rtl"
      style="position: relative; height: 10rem; display: flex;"
    >
      <lr-dock-panel placement="start" collapsible></lr-dock-panel>
    </div>`
  )) as HTMLDivElement;
  const startRtl = rtlWrapper.querySelector("lr-dock-panel") as LyraDockPanel;
  await elementUpdated(startRtl);
  expect(chevronRotationDeg(startRtl)).to.equal(0);
  startRtl.collapsed = true;
  await elementUpdated(startRtl);
  expect(Math.abs(chevronRotationDeg(startRtl))).to.equal(180);
});

it("mirrors the collapse-toggle chevron immediately when an ancestor's dir flips post-mount, with no other reactive property changing", async () => {
  // Regression for the chevron staying stale after an ancestor dir flip: with the rotation baked
  // into a JS-computed inline style, nothing re-renders lr-dock-panel when an ancestor's `dir`
  // attribute changes after mount, so the glyph pointed the pre-switch physical way until an
  // unrelated re-render happened to refresh it. A live :dir(rtl) CSS rule needs no re-render at
  // all -- the browser re-evaluates it the instant the ancestor's `dir` changes.
  const wrapper = (await fixture(
    html`<div style="position: relative; height: 10rem; display: flex;">
      <lr-dock-panel placement="start" collapsible></lr-dock-panel>
    </div>`
  )) as HTMLDivElement;
  const el = wrapper.querySelector("lr-dock-panel") as LyraDockPanel;
  await elementUpdated(el);
  expect(chevronRotationDeg(el)).to.equal(180);

  // Flip the ancestor's dir -- no other reactive property of the panel changes.
  wrapper.dir = "rtl";
  expect(Math.abs(chevronRotationDeg(el))).to.equal(0);
});

it("points top and bottom collapse toggles toward their pinned edge until collapsed", async () => {
  for (const [edge, expanded, collapsed] of [
    ["top", -90, 90],
    ["bottom", 90, -90],
  ] as const) {
    const el = await dockedFixture("collapsible", edge);
    await elementUpdated(el);
    const chevron = el.shadowRoot!.querySelector(
      '[part="collapse-toggle"] .chevron'
    ) as HTMLElement;

    expect(chevron.style.transform, `${edge} while expanded`).to.equal(
      `rotate(${expanded}deg)`
    );
    el.collapsed = true;
    await elementUpdated(el);
    expect(chevron.style.transform, `${edge} while collapsed`).to.equal(
      `rotate(${collapsed}deg)`
    );
  }
});

it('flips the top/bottom collapse-toggle centering translate under dir="rtl"', async () => {
  const toggleTranslateX = async (dirAttr: string): Promise<number> => {
    const wrapper = (await fixture(
      `<div dir="${dirAttr}" style="position: relative; height: 10rem;">
        <lr-dock-panel placement="top" collapsible>panel body</lr-dock-panel>
      </div>`
    )) as HTMLDivElement;
    const el = wrapper.querySelector("lr-dock-panel") as LyraDockPanel;
    await elementUpdated(el);
    const toggle = el.shadowRoot!.querySelector(
      '[part="collapse-toggle"]'
    ) as HTMLElement;
    return new DOMMatrixReadOnly(getComputedStyle(toggle).transform).m41;
  };
  // The top/bottom toggles center on inset-inline-start: 50%, which anchors to the physical
  // right edge under RTL -- the centering translateX must resolve leftward (negative) in LTR
  // and rightward (positive) in RTL to keep the toggle at the horizontal center.
  expect(await toggleTranslateX("ltr")).to.be.lessThan(0);
  expect(await toggleTranslateX("rtl")).to.be.greaterThan(0);
});

it('renders the top-edge collapse chevron rotation without inline style attribute writes (style-src CSP)', async () => {
  let el!: LyraDockPanel;
  const writes = await recordInlineStyleWrites(async () => {
    el = await fixture<LyraDockPanel>(html`<lr-dock-panel placement="top" collapsible>panel body</lr-dock-panel>`);
    await el.updateComplete;
    el.collapsed = true;
    await el.updateComplete;
  });
  expect(writes).to.deep.equal([]);
  const glyph = el.shadowRoot!.querySelector<HTMLElement>('[part="collapse-toggle"] .chevron')!;
  expect(glyph.style.display).to.equal('inline-flex');
  expect(glyph.style.transform).to.equal('rotate(90deg)');
});

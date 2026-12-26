import { fixture, expect, html, elementUpdated } from "@open-wc/testing";
import "../../lr-dock-panel.js";
import type { LyraDockPanel, LyraDockPanelResizeDetail } from "../../lr-dock-panel.js";
import { expectStaleAttribute } from '../../../../test/expected-stale-attributes.js';
import { expectLocaleFallback } from '../../../../test/expected-locale-fallbacks.js';
import { expectDevWarning } from "../../../../test/expected-dev-warnings.js";

// A test below listens for the removed event to prove that it is not sent.
expectDevWarning("lyra-retired:lr-dock-panel:event:lr-resize-input");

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

it("treats each genuine keyboard step as a frozen resize/change transaction and never fires the retired lr-resize-input", async () => {
  const el = await dockedFixture(
    'extent="300px" min-extent="100px" max-extent="500px"'
  );
  await elementUpdated(el);
  const handle = el.shadowRoot!.querySelector('[part="handle"]') as HTMLElement;

  const order: string[] = [];
  const details: LyraDockPanelResizeDetail[] = [];
  el.addEventListener("lr-resize", (event) => {
    order.push(event.type);
    details.push((event as CustomEvent<LyraDockPanelResizeDetail>).detail);
  });
  el.addEventListener("lr-resize-input", (event) => {
    order.push(event.type);
    details.push((event as CustomEvent<LyraDockPanelResizeDetail>).detail);
  });
  el.addEventListener("lr-resize-change", (event) => {
    order.push(event.type);
    details.push((event as CustomEvent<LyraDockPanelResizeDetail>).detail);
  });
  // placement="end" in LTR: the panel's right edge is pinned, so ArrowLeft (moving
  // the draggable left edge further left) grows it.
  handle.dispatchEvent(
    new KeyboardEvent("keydown", { key: "ArrowLeft", bubbles: true })
  );
  await elementUpdated(el);
  expect(el.extent).to.equal("316px");
  expect(order).to.deep.equal(["lr-resize", "lr-resize-change"]);
  expect(details.map((detail) => detail.extent)).to.deep.equal([
    "316px",
    "316px",
  ]);
  expect(details[0]).to.not.equal(details[1]);
  expect(details.every((detail) => Object.isFrozen(detail))).to.equal(true);

  handle.dispatchEvent(
    new KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true })
  );
  await elementUpdated(el);
  expect(el.extent).to.equal("300px");
  expect(order).to.deep.equal([
    "lr-resize",
    "lr-resize-change",
    "lr-resize",
    "lr-resize-change",
  ]);
});

it("proposes a keyboard step through the cancelable lr-resize-request veto before applying it", async () => {
  const el = await dockedFixture(
    'extent="300px" min-extent="100px" max-extent="500px"'
  );
  await elementUpdated(el);
  const handle = el.shadowRoot!.querySelector('[part="handle"]') as HTMLElement;

  const requested: LyraDockPanelResizeDetail[] = [];
  el.addEventListener("lr-resize-request", (event) => {
    requested.push((event as CustomEvent<LyraDockPanelResizeDetail>).detail);
    event.preventDefault();
  });
  let inputs = 0;
  let changes = 0;
  el.addEventListener("lr-resize", () => (inputs += 1));
  el.addEventListener("lr-resize-change", () => (changes += 1));

  handle.dispatchEvent(
    new KeyboardEvent("keydown", { key: "ArrowLeft", bubbles: true })
  );
  await elementUpdated(el);

  expect(requested.map((detail) => detail.extent)).to.deep.equal(["316px"]);
  // A prevented request simply does not apply -- extent stays put and neither
  // lr-resize nor lr-resize-change fires for the rejected step.
  expect(el.extent).to.equal("300px");
  expect(inputs).to.equal(0);
  expect(changes).to.equal(0);
});

it('swaps ArrowLeft/ArrowRight for placement="end" under dir="rtl"', async () => {
  const el = await fixture(
    html`<div
      dir="rtl"
      style="position: relative; height: 10rem; display: flex;"
    >
      <lr-dock-panel
        placement="end"
        extent="300px"
        min-extent="100px"
        max-extent="500px"
      ></lr-dock-panel>
    </div>`
  );
  const panel = el.querySelector("lr-dock-panel") as LyraDockPanel;
  await elementUpdated(panel);
  const handle = panel.shadowRoot!.querySelector(
    '[part="handle"]'
  ) as HTMLElement;

  // Under RTL, placement="end" is physically pinned to the left, so ArrowRight now
  // grows it (the mirror image of the LTR case above).
  handle.dispatchEvent(
    new KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true })
  );
  await elementUpdated(panel);
  expect(panel.extent).to.equal("316px");
});

it('does not swap ArrowUp/ArrowDown for a top/bottom edge under dir="rtl"', async () => {
  const el = await fixture(
    html`<div
      dir="rtl"
      style="position: relative; height: 20rem; display: flex; flex-direction: column;"
    >
      <lr-dock-panel
        placement="top"
        extent="150px"
        min-extent="80px"
        max-extent="300px"
      ></lr-dock-panel>
    </div>`
  );
  const panel = el.querySelector("lr-dock-panel") as LyraDockPanel;
  await elementUpdated(panel);
  const handle = panel.shadowRoot!.querySelector(
    '[part="handle"]'
  ) as HTMLElement;
  handle.dispatchEvent(
    new KeyboardEvent("keydown", { key: "ArrowDown", bubbles: true })
  );
  await elementUpdated(panel);
  expect(panel.extent).to.equal("166px");
});

it('grows bottom and start edges with their physical backward/forward keys', async () => {
  const bottom = await dockedFixture(
    'extent="150px" min-extent="80px" max-extent="300px"',
    'bottom',
  );
  await elementUpdated(bottom);
  bottom.shadowRoot!.querySelector<HTMLElement>('[part="handle"]')!.dispatchEvent(
    new KeyboardEvent('keydown', { key: 'ArrowUp', bubbles: true }),
  );
  await elementUpdated(bottom);
  expect(bottom.extent).to.equal('166px');

  const start = await dockedFixture(
    'extent="200px" min-extent="80px" max-extent="300px"',
    'start',
  );
  await elementUpdated(start);
  start.shadowRoot!.querySelector<HTMLElement>('[part="handle"]')!.dispatchEvent(
    new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }),
  );
  await elementUpdated(start);
  expect(start.extent).to.equal('216px');

  const rtlWrapper = await fixture<HTMLElement>(html`
    <div dir="rtl" style="position:relative;display:flex;inline-size:500px;block-size:200px">
      <lr-dock-panel
        placement="start"
        extent="200px"
        min-extent="80px"
        max-extent="300px"
      ></lr-dock-panel>
    </div>
  `);
  const rtlStart = rtlWrapper.querySelector<LyraDockPanel>('lr-dock-panel')!;
  await elementUpdated(rtlStart);
  rtlStart.shadowRoot!.querySelector<HTMLElement>('[part="handle"]')!.dispatchEvent(
    new KeyboardEvent('keydown', { key: 'ArrowLeft', bubbles: true }),
  );
  await elementUpdated(rtlStart);
  expect(rtlStart.extent).to.equal('216px');
});

it("clamps keyboard resizing to min-extent and max-extent", async () => {
  const el = await dockedFixture(
    'extent="110px" min-extent="100px" max-extent="200px"'
  );
  await elementUpdated(el);
  const handle = el.shadowRoot!.querySelector('[part="handle"]') as HTMLElement;

  for (let i = 0; i < 10; i++) {
    handle.dispatchEvent(
      new KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true })
    );
  }
  await elementUpdated(el);
  expect(el.extent).to.equal("100px");

  for (let i = 0; i < 10; i++) {
    handle.dispatchEvent(
      new KeyboardEvent("keydown", { key: "ArrowLeft", bubbles: true })
    );
  }
  await elementUpdated(el);
  expect(el.extent).to.equal("200px");
});

import { fixture, expect, html, elementUpdated, waitUntil } from "@open-wc/testing";
import "../../lr-dock-panel.js";
import type { LyraDockPanel } from "../../lr-dock-panel.js";
import { resetMouse, sendMouse } from "../../../../test/wtr-mouse.js";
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

it("renders with defaults: docked to the end edge, a resizable handle, no collapse toggle", async () => {
  const el = await dockedFixture();
  await elementUpdated(el);
  expect(el.placement).to.equal("end");
  expect(el.withoutResize).to.equal(false);
  expect(el.collapsible).to.equal(false);
  const handle = el.shadowRoot!.querySelector('[part="handle"]');
  expect(handle !== null).to.equal(true);
  expect(handle!.getAttribute("role")).to.equal("separator");
  expect(handle!.getAttribute("aria-orientation")).to.equal("vertical");
  expect(
    el.shadowRoot!.querySelector('[part="collapse-toggle"]') === null
  ).to.equal(true);
});

it("floors the collapse toggle at the shared minimum hit target", async () => {
  const el = await dockedFixture("collapsible");
  await elementUpdated(el);
  const toggle = el.shadowRoot!.querySelector(
    '[part="collapse-toggle"]'
  ) as HTMLButtonElement;
  expect(toggle.getBoundingClientRect().width).to.be.at.least(36);
  expect(toggle.getBoundingClientRect().height).to.be.at.least(36);
});

it('keeps the resize handle hittable inside the clipped panel without covering content beyond its slop', async () => {
  for (const edge of ['end', 'top'] as const) {
    const el = await dockedFixture('extent="180px"', edge);
    await elementUpdated(el);
    const handle = el.shadowRoot!.querySelector('[part="handle"]') as HTMLElement;
    const rect = handle.getBoundingClientRect();
    const at = (inset: number) => [
      edge === 'end' ? rect.left + inset : rect.left + rect.width / 2,
      edge === 'top' ? rect.bottom - inset : rect.top + rect.height / 2,
    ] as const;
    expect(el.shadowRoot!.elementFromPoint(...at(6)) === handle).to.equal(true);
    expect(el.shadowRoot!.elementFromPoint(...at(20)) === handle).to.equal(false);
  }
});

it('keeps a control flush against the inner edge clickable', async () => {
  const el = await fixture<HTMLElement>(html`
    <lr-dock-panel placement="start" extent="200px" style="block-size:120px">
      <div style="display:flex;justify-content:flex-end">
        <button id="edge" style="inline-size:36px;block-size:36px">x</button>
      </div>
    </lr-dock-panel>
  `);
  await elementUpdated(el);
  const button = el.querySelector('#edge') as HTMLButtonElement;
  const rect = button.getBoundingClientRect();
  const hit = document.elementFromPoint(rect.left + rect.width / 2, rect.top + rect.height / 2);
  expect(hit === button).to.equal(true);
});

it('honours a hit area shrunk to the visible line on precise pointers', async () => {
  const el = await dockedFixture('extent="180px" style="--lr-dock-panel-handle-hit-area: 3px"', 'end');
  await elementUpdated(el);
  const handle = el.shadowRoot!.querySelector('[part="handle"]') as HTMLElement;
  const rect = handle.getBoundingClientRect();
  const y = rect.top + rect.height / 2;
  expect(el.shadowRoot!.elementFromPoint(rect.left + 1, y) === handle).to.equal(true);
  expect(el.shadowRoot!.elementFromPoint(rect.left + 5, y) === handle).to.equal(false);
});

it("contains long RTL dock and main content through collapse/expand in an exact 320px allocation", async () => {
  const longText = "UnbrokenLocalizedDockPanelContent".repeat(20);
  const wrapper = await fixture<HTMLElement>(html`
    <div
      dir="rtl"
      style="display:flex;inline-size:320px;max-inline-size:320px;block-size:12rem;overflow:hidden"
    >
      <main style="flex:1 1 0;min-inline-size:0;overflow:auto">
        ${longText}
      </main>
      <lr-dock-panel
        placement="end"
        extent="240px"
        min-extent="160px"
        max-extent="280px"
        collapsible
      >
        <div style="white-space:nowrap">${longText}</div>
      </lr-dock-panel>
    </div>
  `);
  const panel = wrapper.querySelector("lr-dock-panel") as LyraDockPanel;
  await elementUpdated(panel);
  const main = wrapper.querySelector("main")!;
  const toggle = panel.shadowRoot!.querySelector<HTMLButtonElement>(
    '[part="collapse-toggle"]'
  )!;

  const assertContained = (): void => {
    const wrapperRect = wrapper.getBoundingClientRect();
    const panelRect = panel.getBoundingClientRect();
    const mainRect = main.getBoundingClientRect();
    const baseRect = panel
      .shadowRoot!.querySelector<HTMLElement>('[part="base"]')!
      .getBoundingClientRect();
    const contentRect = panel
      .shadowRoot!.querySelector<HTMLElement>('[part="content"]')!
      .getBoundingClientRect();
    const containedRects: Array<readonly [string, DOMRect]> = [
      ["panel", panelRect],
      ["main", mainRect],
      ["base", baseRect],
    ];
    if (!panel.collapsed) containedRects.push(["content", contentRect]);
    for (const [label, rect] of containedRects) {
      expect(rect.left, `${label} left edge`).to.be.at.least(
        wrapperRect.left - 1
      );
      expect(rect.right, `${label} right edge`).to.be.at.most(
        wrapperRect.right + 1
      );
    }
    expect(
      panelRect.right,
      "RTL end panel stays physically before main"
    ).to.be.at.most(mainRect.left + 1);
    expect(wrapper.scrollWidth).to.be.at.most(wrapper.clientWidth);
  };

  expect(wrapper.clientWidth).to.equal(320);
  expect(panel.getBoundingClientRect().width).to.be.closeTo(240, 1);
  expect(main.scrollWidth).to.be.greaterThan(main.clientWidth);
  const content =
    panel.shadowRoot!.querySelector<HTMLElement>('[part="content"]')!;
  expect(content.scrollWidth).to.be.greaterThan(content.clientWidth);
  assertContained();

  toggle.click();
  await elementUpdated(panel);
  expect(panel.collapsed).to.equal(true);
  expect(panel.getBoundingClientRect().width).to.be.closeTo(36, 1);
  assertContained();

  toggle.click();
  await elementUpdated(panel);
  expect(panel.collapsed).to.equal(false);
  expect(panel.getBoundingClientRect().width).to.be.closeTo(240, 1);
  assertContained();
});

it("renders no drag handle at all when withoutResize is set", async () => {
  const el = await dockedFixture();
  el.withoutResize = true;
  await elementUpdated(el);
  expect(el.shadowRoot!.querySelector('[part="handle"]') === null).to.equal(
    true
  );
});

it('honors the plain without-resize attribute form, not just a property binding', async () => {
  const el = await dockedFixture('without-resize');
  await elementUpdated(el);
  expect(el.withoutResize).to.equal(true);
  expect(el.shadowRoot!.querySelector('[part="handle"]') === null).to.equal(
    true
  );
});

it("sets aria-orientation to horizontal for a top/bottom-docked handle", async () => {
  const el = await dockedFixture("", "bottom");
  await elementUpdated(el);
  const handle = el.shadowRoot!.querySelector('[part="handle"]')!;
  expect(handle.getAttribute("aria-orientation")).to.equal("horizontal");
});

it("applies the extent property as the host inline-size for a start/end edge", async () => {
  const el = await dockedFixture('extent="300px"');
  await elementUpdated(el);
  expect(el.getBoundingClientRect().width).to.be.closeTo(300, 1);
});

it("inherits the collapsed rail size while a direct host value remains authoritative", async () => {
  const wrapper = (await fixture(html`
    <div
      style="position:relative;display:flex;inline-size:300px;--lr-dock-panel-collapsed-size:52px"
    >
      <main style="flex:1 1 0">main</main>
      <lr-dock-panel collapsible collapsed>panel body</lr-dock-panel>
    </div>
  `)) as HTMLElement;
  const el = wrapper.querySelector("lr-dock-panel") as LyraDockPanel;
  await elementUpdated(el);
  expect(el.getBoundingClientRect().width).to.be.closeTo(52, 1);

  el.style.setProperty("--lr-dock-panel-collapsed-size", "44px");
  expect(el.getBoundingClientRect().width).to.be.closeTo(44, 1);
});

it("applies and clamps block-size extent for a top/bottom edge", async () => {
  const el = await dockedFixture('extent="150px"', "top");
  await elementUpdated(el);
  expect(el.extent).to.equal("160px");
  expect(el.getBoundingClientRect().height).to.be.closeTo(160, 1);
});

it("lets an explicit min-extent below the collapsed-rail token width render while expanded", async () => {
  // --lr-icon-button-size (the collapsed-rail token) is 2.5rem = 40px --
  // an unconditional CSS min-inline-size floor at that width used to win
  // over this smaller explicit extent/min-extent even though nothing here is
  // collapsed.
  const el = await dockedFixture(
    'extent="24px" min-extent="24px" max-extent="200px"'
  );
  await elementUpdated(el);
  expect(el.getBoundingClientRect().width).to.be.closeTo(24, 1);
});

it("atomically clamps an absolute panel on shrink without restoring or emitting on grow", async () => {
  const wrapper = (await fixture(
    `<div style="position: relative; width: 400px; height: 20rem;">
      <lr-dock-panel
        style="position:absolute;inset-block:0;inset-inline-end:0"
        placement="end"
        extent="350px"
        min-extent="50px"
      ></lr-dock-panel>
    </div>`
  )) as HTMLDivElement;
  const el = wrapper.querySelector("lr-dock-panel") as LyraDockPanel;
  await elementUpdated(el);
  const handle = () =>
    el.shadowRoot!.querySelector('[part="handle"]') as HTMLElement;
  const events: string[] = [];
  el.addEventListener("lr-resize-input", (event) => events.push(event.type));
  el.addEventListener("lr-resize-change", (event) => events.push(event.type));

  const expectRange = (expected: {
    min: number;
    now: number;
    max: number;
  }): void => {
    const values = {
      min: Number(handle().getAttribute("aria-valuemin")),
      now: Number(handle().getAttribute("aria-valuenow")),
      max: Number(handle().getAttribute("aria-valuemax")),
    };
    expect(values).to.deep.equal(expected);
    expect(values.min).to.be.at.most(values.now);
    expect(values.now).to.be.at.most(values.max);
  };

  expect(el.getBoundingClientRect().width).to.be.closeTo(350, 1);
  expectRange({ min: 50, now: 350, max: 400 });

  wrapper.style.width = "200px";
  await waitUntil(
    () =>
      el.extent === "200px" && handle().getAttribute("aria-valuemax") === "200",
    "the panel did not reconcile to the smaller containing block"
  );
  expect(el.getBoundingClientRect().width).to.be.closeTo(200, 1);
  expectRange({ min: 50, now: 200, max: 200 });

  wrapper.style.width = "400px";
  await waitUntil(
    () => handle().getAttribute("aria-valuemax") === "400",
    "the separator range did not follow the grown containing block"
  );
  expect(el.extent).to.equal("200px");
  expect(el.getBoundingClientRect().width).to.be.closeTo(200, 1);
  expectRange({ min: 50, now: 200, max: 400 });
  expect(events).to.deep.equal([]);
});

it("reconciles direct flex-layout writes, percentage/rem bounds, and inverted ranges silently", async () => {
  const wrapper = await fixture<HTMLDivElement>(html`
    <div style="display:flex;inline-size:400px;block-size:200px">
      <main style="flex:1 1 0;min-inline-size:0">main</main>
      <lr-dock-panel
        placement="end"
        extent="50%"
        min-extent="2rem"
        max-extent="90%"
      ></lr-dock-panel>
    </div>
  `);
  const el = wrapper.querySelector("lr-dock-panel") as LyraDockPanel;
  await elementUpdated(el);
  const handle = () =>
    el.shadowRoot!.querySelector('[part="handle"]') as HTMLElement;
  const rootFontPx = Number.parseFloat(
    getComputedStyle(document.documentElement).fontSize
  );
  let events = 0;
  el.addEventListener("lr-resize-input", () => (events += 1));
  el.addEventListener("lr-resize-change", () => (events += 1));

  expect(el.extent).to.equal("50%");
  expect(el.getBoundingClientRect().width).to.be.closeTo(200, 1);
  expect(Number(handle().getAttribute("aria-valuemin"))).to.equal(
    Math.round(2 * rootFontPx)
  );
  expect(handle().getAttribute("aria-valuenow")).to.equal("200");
  expect(handle().getAttribute("aria-valuemax")).to.equal("360");

  el.extent = "999px";
  await elementUpdated(el);
  expect(el.extent).to.equal("360px");
  expect(el.getBoundingClientRect().width).to.be.closeTo(360, 1);

  el.extent = "1px";
  await elementUpdated(el);
  expect(el.extent).to.equal(`${Math.round(2 * rootFontPx)}px`);

  el.minExtent = "500px";
  el.maxExtent = "200px";
  el.extent = "300px";
  await elementUpdated(el);
  expect(el.extent).to.equal("200px");
  expect(handle().getAttribute("aria-valuemin")).to.equal("200");
  expect(handle().getAttribute("aria-valuenow")).to.equal("200");
  expect(handle().getAttribute("aria-valuemax")).to.equal("200");
  expect(events).to.equal(0);
});

it("reconciles block-axis percentage, em, and viewport-unit bounds", async () => {
  const wrapper = await fixture<HTMLDivElement>(html`
    <div
      style="display:flex;flex-direction:column;inline-size:300px;block-size:300px"
    >
      <main style="flex:1 1 0;min-block-size:0">main</main>
      <lr-dock-panel
        style="font-size:10px"
        placement="bottom"
        extent="50%"
        min-extent="2em"
        max-extent="80%"
      ></lr-dock-panel>
    </div>
  `);
  const el = wrapper.querySelector("lr-dock-panel") as LyraDockPanel;
  await elementUpdated(el);
  const handle = () =>
    el.shadowRoot!.querySelector('[part="handle"]') as HTMLElement;

  expect(el.getBoundingClientRect().height).to.be.closeTo(150, 1);
  expect(handle().getAttribute("aria-valuemin")).to.equal("20");
  expect(handle().getAttribute("aria-valuenow")).to.equal("150");
  expect(handle().getAttribute("aria-valuemax")).to.equal("240");

  el.maxExtent = "10vh";
  el.extent = "999px";
  await elementUpdated(el);
  const expectedMax = Math.round(
    Math.min(wrapper.getBoundingClientRect().height, window.innerHeight * 0.1)
  );
  expect(el.extent).to.equal(`${expectedMax}px`);
  expect(handle().getAttribute("aria-valuemin")).to.equal(
    String(Math.min(20, expectedMax))
  );
  expect(handle().getAttribute("aria-valuenow")).to.equal(String(expectedMax));
  expect(handle().getAttribute("aria-valuemax")).to.equal(String(expectedMax));
});

it("is accessible in its default state (no collapsible, resizable handle only)", async () => {
  const el = await dockedFixture();
  await elementUpdated(el);
  await expect(el).to.be.accessible();
});

it("is accessible when collapsible and populated with content", async () => {
  const el = await dockedFixture('extent="280px" collapsible');
  await elementUpdated(el);
  await expect(el).to.be.accessible();
});

it("is accessible while collapsed", async () => {
  const el = await dockedFixture('extent="280px" collapsible collapsed');
  await elementUpdated(el);
  await expect(el).to.be.accessible();
});

describe("aria-label localization", () => {
  it("defaults to the built-in English aria-labels for handle and collapse-toggle", async () => {
    const el = await dockedFixture("collapsible");
    await elementUpdated(el);
    const handle = el.shadowRoot!.querySelector('[part="handle"]')!;
    const toggle = el.shadowRoot!.querySelector('[part="collapse-toggle"]')!;
    expect(handle.getAttribute("aria-label")).to.equal("Resize panel");
    expect(toggle.getAttribute("aria-label")).to.equal("Toggle panel");
    expect(toggle.getAttribute("aria-expanded")).to.equal("true");

    el.collapsed = true;
    await elementUpdated(el);
    expect(toggle.getAttribute("aria-label")).to.equal("Toggle panel");
    expect(toggle.getAttribute("aria-expanded")).to.equal("false");
  });

  it("qualifies the constant collapse-toggle name with the host's accessible name", async () => {
    const wrapper = (await fixture(
      html`<div style="position: relative; height: 20rem; display: flex;">
        <lr-dock-panel collapsible aria-label="Filters"></lr-dock-panel>
      </div>`
    )) as HTMLDivElement;
    const el = wrapper.querySelector("lr-dock-panel") as LyraDockPanel;
    await elementUpdated(el);
    const toggle = el.shadowRoot!.querySelector('[part="collapse-toggle"]')!;
    expect(toggle.getAttribute("aria-label")).to.equal("Toggle Filters");
    el.collapsed = true;
    await elementUpdated(el);
    expect(toggle.getAttribute("aria-label")).to.equal("Toggle Filters");
  });

  it("honors a strings override for dockPanelResize/panelToggle", async () => {
    const wrapper = (await fixture(
      html`<div style="position: relative; height: 20rem; display: flex;">
        <lr-dock-panel
          collapsible
          .strings=${{
            dockPanelResize: "Redimensionner le panneau",
            panelToggle: "Basculer le panneau",
          }}
        ></lr-dock-panel>
      </div>`
    )) as HTMLDivElement;
    const el = wrapper.querySelector("lr-dock-panel") as LyraDockPanel;
    await elementUpdated(el);
    const handle = el.shadowRoot!.querySelector('[part="handle"]')!;
    const toggle = el.shadowRoot!.querySelector('[part="collapse-toggle"]')!;
    expect(handle.getAttribute("aria-label")).to.equal(
      "Redimensionner le panneau"
    );
    expect(toggle.getAttribute("aria-label")).to.equal("Basculer le panneau");

    el.collapsed = true;
    await elementUpdated(el);
    expect(toggle.getAttribute("aria-label")).to.equal("Basculer le panneau");
  });

  it('localizes the handle pixel value while retaining its numeric ARIA value', async () => {
    const wrapper = (await fixture(html`
      <div style="position: relative; height: 20rem; display: flex;">
        <lr-dock-panel
          lang="ar-EG"
          extent="240px"
          min-extent="160px"
          max-extent="480px"
          .strings=${{ resizeValuePixels: 'العرض {value} بكسل' }}
        ></lr-dock-panel>
      </div>
    `)) as HTMLDivElement;
    const el = wrapper.querySelector<LyraDockPanel>('lr-dock-panel')!;
    await elementUpdated(el);

    const handle = el.shadowRoot!.querySelector<HTMLElement>('[part="handle"]')!;
    expect(handle.getAttribute('aria-valuenow')).to.equal('240');
    expect(handle.getAttribute('aria-valuetext')).to.equal(
      `العرض ${new Intl.NumberFormat('ar-EG').format(240)} بكسل`
    );
  });
});

it("no longer answers to the pre-8.0.0 size/min-size/max-size attributes — extent replaced them outright", async () => {
  const el = await dockedFixture(
    'size="300px" min-size="24px" max-size="500px"'
  );
  await elementUpdated(el);
  // `size` was a CSS length on a property name the rest of the library reserves for a tier on the
  // six-step ladder; the rename is clean, with no alias, so the old spellings are inert.
  expect(el.extent).to.equal("280px");
  expect(el.minExtent).to.equal("160px");
  expect(el.maxExtent).to.equal("");
  expect(el.getBoundingClientRect().width).to.be.closeTo(280, 1);
});

describe("collapse-toggle/handle hover and pressed theming cssprops", () => {
  // [part="collapse-toggle"] (unlike [part="handle"]) animates background/color across
  // --lr-transition-fast (120ms by default); reading getComputedStyle() synchronously right
  // after the hover/press pointer event would still see the *starting* value mid-transition, not
  // the settled target -- poll for the exact settled value with waitUntil (real timers, wtr does
  // not support @sinonjs/fake-timers) rather than a fixed delay, which either wastes time past the
  // token default or still races a slower run.

  it("lets --lr-dock-panel-collapse-toggle-hover-bg/-hover-color retint the collapse toggle on hover, and feeds the pressed state through color-mix()", async () => {
    const el = await fixture<HTMLDivElement>(html`
      <div style="position: relative; height: 20rem; display: flex;">
        <lr-dock-panel
          placement="end"
          extent="280px"
          collapsible
          style="--lr-dock-panel-collapse-toggle-hover-bg: rgb(10, 20, 30); --lr-dock-panel-collapse-toggle-hover-color: rgb(40, 50, 60);"
        ></lr-dock-panel>
      </div>
    `);
    const panel = el.querySelector("lr-dock-panel") as LyraDockPanel;
    await elementUpdated(panel);
    const toggle = panel.shadowRoot!.querySelector(
      '[part="collapse-toggle"]'
    ) as HTMLElement;
    const resting = getComputedStyle(toggle).backgroundColor;
    const rect = toggle.getBoundingClientRect();
    const position: [number, number] = [
      Math.round(rect.left + rect.width / 2),
      Math.round(rect.top + rect.height / 2),
    ];
    try {
      await sendMouse({ type: "move", position });
      await waitUntil(
        () => getComputedStyle(toggle).backgroundColor === "rgb(10, 20, 30)",
        'collapse-toggle hover background never settled at "rgb(10, 20, 30)"'
      );
      expect(getComputedStyle(toggle).color).to.equal("rgb(40, 50, 60)");
      await sendMouse({ type: "down" });
      await waitUntil(
        () => getComputedStyle(toggle).backgroundColor !== "rgb(10, 20, 30)",
        "collapse-toggle pressed background never moved off its hover color"
      );
      const pressedBg = getComputedStyle(toggle).backgroundColor;
      // The pressed state derives from the same hover-bg token via color-mix(), so an override
      // reaches it too -- but visibly mixed further toward --lr-color-mix-partner, not identical
      // to the flat hover override.
      expect(pressedBg).to.not.equal("rgb(10, 20, 30)");
      expect(pressedBg).to.not.equal(resting);
      expect(getComputedStyle(toggle).color).to.equal("rgb(40, 50, 60)");
      await sendMouse({ type: "up" });
    } finally {
      await resetMouse();
    }
  });

  it("defaults --lr-dock-panel-collapse-toggle-hover-bg/-hover-color to the previous hardcoded brand tokens, so hover repaints unchanged when unset", async () => {
    const el = await dockedFixture("collapsible");
    await elementUpdated(el);
    const toggle = el.shadowRoot!.querySelector(
      '[part="collapse-toggle"]'
    ) as HTMLElement;
    // A probe resolves what --lr-color-brand-quiet/--lr-color-brand actually paint as, so the
    // hovered/pressed colors below can be checked against the *exact* previous hardcoded values
    // rather than merely "changed from resting".
    const probe = document.createElement("div");
    probe.style.cssText =
      "background-color: var(--lr-color-brand-quiet); color: var(--lr-color-brand);";
    el.shadowRoot!.appendChild(probe);
    const expectedHoverBg = getComputedStyle(probe).backgroundColor;
    const expectedHoverColor = getComputedStyle(probe).color;
    probe.remove();

    const resting = getComputedStyle(toggle).backgroundColor;
    const rect = toggle.getBoundingClientRect();
    const position: [number, number] = [
      Math.round(rect.left + rect.width / 2),
      Math.round(rect.top + rect.height / 2),
    ];
    try {
      await sendMouse({ type: "move", position });
      await waitUntil(
        () => {
          const style = getComputedStyle(toggle);
          return style.backgroundColor === expectedHoverBg && style.color === expectedHoverColor;
        },
        'collapse-toggle hover colors never settled at the resolved brand colors'
      );
      const hovered = getComputedStyle(toggle).backgroundColor;
      expect(hovered).to.not.equal(resting);
      expect(getComputedStyle(toggle).color).to.equal(expectedHoverColor);
    } finally {
      await resetMouse();
    }
  });

  it("lets --lr-dock-panel-handle-hover-color/-active-color retint the resize handle independently of the collapse-toggle's own tokens", async () => {
    const el = await fixture<HTMLDivElement>(html`
      <div style="position: relative; height: 20rem; display: flex;">
        <lr-dock-panel
          placement="end"
          extent="280px"
          style="--lr-dock-panel-handle-hover-color: rgb(70, 80, 90); --lr-dock-panel-handle-active-color: rgb(100, 110, 120);"
        ></lr-dock-panel>
      </div>
    `);
    const panel = el.querySelector("lr-dock-panel") as LyraDockPanel;
    await elementUpdated(panel);
    const handle = panel.shadowRoot!.querySelector(
      '[part="handle"]'
    ) as HTMLElement;
    const resting = getComputedStyle(handle).backgroundColor;
    handle.setPointerCapture = () => {};
    const rect = handle.getBoundingClientRect();
    const position: [number, number] = [
      Math.round(rect.left + rect.width / 2),
      Math.round(rect.top + rect.height / 2),
    ];
    try {
      await sendMouse({ type: "move", position });
      await waitUntil(
        () => getComputedStyle(handle).backgroundColor === "rgb(70, 80, 90)",
        'handle background color never reached "rgb(70, 80, 90)"'
      );
      expect(getComputedStyle(handle).backgroundColor).to.not.equal(resting);
      await sendMouse({ type: "down" });
      await waitUntil(() => getComputedStyle(handle).backgroundColor === "rgb(100, 110, 120)", 'handle background color never reached "rgb(100, 110, 120)"');
      await sendMouse({ type: "up" });
    } finally {
      await resetMouse();
    }
  });

  it("derives the resize handle's pressed color from its own hover token via color-mix() when only the hover token is overridden", async () => {
    const el = await fixture<HTMLDivElement>(html`
      <div style="position: relative; height: 20rem; display: flex;">
        <lr-dock-panel
          placement="end"
          extent="280px"
          style="--lr-dock-panel-handle-hover-color: rgb(200, 0, 0);"
        ></lr-dock-panel>
      </div>
    `);
    const panel = el.querySelector("lr-dock-panel") as LyraDockPanel;
    await elementUpdated(panel);
    const handle = panel.shadowRoot!.querySelector(
      '[part="handle"]'
    ) as HTMLElement;
    handle.setPointerCapture = () => {};
    const rect = handle.getBoundingClientRect();
    const position: [number, number] = [
      Math.round(rect.left + rect.width / 2),
      Math.round(rect.top + rect.height / 2),
    ];
    try {
      await sendMouse({ type: "move", position });
      await waitUntil(
        () => getComputedStyle(handle).backgroundColor === "rgb(200, 0, 0)",
        'handle background color never reached "rgb(200, 0, 0)"'
      );
      const hovered = getComputedStyle(handle).backgroundColor;
      await sendMouse({ type: "down" });
      await waitUntil(
        () => getComputedStyle(handle).backgroundColor !== hovered,
        "handle pressed color never moved off its hover color"
      );
      const pressed = getComputedStyle(handle).backgroundColor;
      // No --lr-dock-panel-handle-active-color override here, so the pressed color must be a
      // color-mix() of the *overridden* hover color, not the original default brand token.
      expect(pressed).to.not.equal(hovered);
      expect(pressed).to.not.equal("rgb(200, 0, 0)");
      await sendMouse({ type: "up" });
    } finally {
      await resetMouse();
    }
  });
});

describe("lr-dock-panel canonical names and the retired edge and resizable attributes", () => {
  it('keeps the resize handle when only resizable="false" is set', async () => {
    const handles: boolean[] = [];
    for (let index = 0; index < 2; index += 1) {
      const el = await dockedFixture('resizable="false"');
      await elementUpdated(el);
      expect(el.withoutResize).to.equal(false);
      handles.push(el.shadowRoot!.querySelector('[part="handle"]') === null);
    }
    expect(handles).to.deep.equal([false, false]);
  });

  it("ignores edge and retains the default dock placement", async () => {
    const wrap = async (attr: string) =>
      ((await fixture(
        `<div style="position: relative; height: 20rem; display: flex;"><lr-dock-panel ${attr} extent="120px">x</lr-dock-panel></div>`
      )) as HTMLDivElement).querySelector("lr-dock-panel") as LyraDockPanel;
    const canonical = await wrap('placement="top"');
    await elementUpdated(canonical);
    const aliased: LyraDockPanel[] = [];
    for (let index = 0; index < 2; index += 1) {
      const el = await wrap('edge="top"');
      await elementUpdated(el);
      aliased.push(el);
    }
    for (const el of aliased) {
      expect(el.placement).to.equal("end");
      expect(el.getAttribute("placement")).to.not.equal("top");
      expect(el.shadowRoot!.querySelector('[part="handle"]')!.getAttribute("aria-orientation")).to.not.equal(
        canonical.shadowRoot!.querySelector('[part="handle"]')!.getAttribute("aria-orientation")
      );
      expect(getComputedStyle(el).blockSize).to.not.equal(getComputedStyle(canonical).blockSize);
    }
  });

  it("uses canonical placement and resize state in either attribute order", async () => {
    const results: string[] = [];
    for (const attrs of [
      'edge="start" placement="bottom" resizable without-resize',
      'placement="bottom" edge="start" without-resize resizable',
    ]) {
      const el = ((await fixture(
        `<div style="position: relative; height: 20rem; display: flex;"><lr-dock-panel ${attrs}>x</lr-dock-panel></div>`
      )) as HTMLDivElement).querySelector("lr-dock-panel") as LyraDockPanel;
      await elementUpdated(el);
      results.push(`${el.placement}:${el.withoutResize}`);
    }
    expect(results).to.deep.equal(["bottom:true", "bottom:true"]);
  });

  it("ignores removed placement and resize attributes after the first render", async () => {
    const el = ((await fixture(
      `<div style="position: relative; height: 20rem; display: flex;"><lr-dock-panel edge="start" resizable="false">x</lr-dock-panel></div>`
    )) as HTMLDivElement).querySelector("lr-dock-panel") as LyraDockPanel;
    await elementUpdated(el);
    expect(el.placement).to.equal("end");
    expect(el.hasAttribute("without-resize")).to.equal(false);
    el.setAttribute("edge", "top");
    el.removeAttribute("resizable");
    await elementUpdated(el);
    expect(el.placement).to.equal("end");
    expect(el.getAttribute("placement")).to.not.equal("top");
    expect(el.withoutResize).to.equal(false);
    expect(el.hasAttribute("without-resize")).to.equal(false);
    expect(el.shadowRoot!.querySelector('[part="handle"]') !== null).to.equal(true);
  });

  it('converts resize measurements and drag deltas across ancestor CSS scale', async () => {
    const wrapper = await fixture<HTMLDivElement>(html`
      <div style="position: relative; width: 1000px; height: 320px; display: flex; transform: scale(0.5); transform-origin: top left;">
        <lr-dock-panel placement="start" extent="280px" min-extent="160px">panel body</lr-dock-panel>
        <div style="flex: 1;">main</div>
      </div>
    `);
    const el = wrapper.querySelector<LyraDockPanel>('lr-dock-panel')!;
    await elementUpdated(el);
    const handle = el.shadowRoot!.querySelector<HTMLElement>('[part="handle"]')!;
    handle.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true, composed: true, cancelable: true }));
    await elementUpdated(el);
    expect(el.extent).to.equal('296px');

    const startRect = handle.getBoundingClientRect();
    const startX = startRect.left + startRect.width / 2;
    const startY = startRect.top + startRect.height / 2;
    handle.dispatchEvent(new PointerEvent('pointerdown', {
      pointerId: 11,
      button: 0,
      isPrimary: true,
      clientX: startX,
      clientY: startY,
      bubbles: true,
      composed: true,
    }));
    window.dispatchEvent(new PointerEvent('pointermove', {
      pointerId: 11,
      button: 0,
      isPrimary: true,
      clientX: startX + 50,
      clientY: startY,
      bubbles: true,
      composed: true,
    }));
    window.dispatchEvent(new PointerEvent('pointerup', {
      pointerId: 11,
      button: 0,
      isPrimary: true,
      clientX: startX + 50,
      clientY: startY,
      bubbles: true,
      composed: true,
    }));
    await elementUpdated(el);
    expect(el.extent).to.equal('396px');
  });
});

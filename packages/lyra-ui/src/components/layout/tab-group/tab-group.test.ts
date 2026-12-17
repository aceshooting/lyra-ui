import { twoFrames as nextFrames } from '../../../../test/frames.js';
import { fixture, expect, nextFrame, oneEvent, html, aTimeout, waitUntil } from '@open-wc/testing';
import '../../lr-tab-group.js';
import '../../lr-tab.js';
import '../../lr-tab-panel.js';
import type { LyraTabGroup } from '../../lr-tab-group.js';
import { hoverUntilMatched, resetMouse, sendMouse, settlePointer } from '../../../../test/wtr-mouse.js';
import { setForcedColors } from '../../../../test/wtr-media.js';
import { basic, tabButtons, press, moveMouseTo } from '../../../../test/tab-group-fixtures.js';

function panels(el: LyraTabGroup): HTMLElement[] {
  return [
    ...el.shadowRoot!.querySelectorAll('[part="panel"]'),
  ] as HTMLElement[];
}

it("never scrolls vertically -- overflow-x:auto alone lets the y axis compute to auto too, which can show a phantom scrollbar", async () => {
  const el = (await fixture(basic())) as LyraTabGroup;
  const tablist = el.shadowRoot!.querySelector(
    '[part~="tablist"]'
  ) as HTMLElement;
  expect(getComputedStyle(tablist).overflowY).to.equal("hidden");
});

it("actually renders no mask under forced colors, in both LTR and RTL, while only one logical edge is reachable", async () => {
  // The forced-colors override must WIN the cascade, not merely exist: a painted gradient mask
  // erases tab labels in exactly the high-contrast mode that exists to make them legible.
  try {
    await setForcedColors("active");
    for (const direction of ["ltr", "rtl"] as const) {
      const el = (await fixture(html`
        <lr-tab-group dir=${direction} style="display: block; max-inline-size: 90px">
          <lr-tab panel="input">Raw input document</lr-tab>
          <lr-tab panel="preview">Rendered preview pane</lr-tab>
          <lr-tab panel="settings">Settings and preferences</lr-tab>
          <lr-tab-panel name="input">Input</lr-tab-panel>
          <lr-tab-panel name="preview">Preview</lr-tab-panel>
          <lr-tab-panel name="settings">Settings</lr-tab-panel>
        </lr-tab-group>
      `)) as LyraTabGroup;
      const tablist = el.shadowRoot!.querySelector(
        '[part~="tablist"]'
      ) as HTMLElement;
      await nextFrames();
      expect(
        tablist.hasAttribute("data-scroll-overflow"),
        `${direction} sanity: tablist overflows`
      ).to.be.true;
      // Only one logical edge is reachable at the initial unscrolled position -- precisely the
      // state whose one-sided selector used to outrank the forced-colors override.
      expect(
        tablist.hasAttribute("data-scroll-end"),
        `${direction} sanity: one-sided scroll state`
      ).to.be.true;
      expect(
        getComputedStyle(tablist).maskImage,
        `${direction} forced-colors mask`
      ).to.equal("none");
    }
  } finally {
    await setForcedColors("none");
  }
});

it("applies the edge fade once the tablist actually overflows", async () => {
  const el = (await fixture(html`
    <lr-tab-group style="display: block; max-inline-size: 90px">
      <lr-tab panel="input">Raw input document</lr-tab>
      <lr-tab panel="preview">Rendered preview pane</lr-tab>
      <lr-tab panel="settings">Settings and preferences</lr-tab>
      <lr-tab-panel name="input">Raw input</lr-tab-panel>
      <lr-tab-panel name="preview">Rendered preview</lr-tab-panel>
      <lr-tab-panel name="settings">Settings form</lr-tab-panel>
    </lr-tab-group>
  `)) as LyraTabGroup;
  const tablist = el.shadowRoot!.querySelector(
    '[part~="tablist"]'
  ) as HTMLElement;
  await nextFrames();
  expect(tablist.scrollWidth).to.be.greaterThan(tablist.clientWidth);
  expect(getComputedStyle(tablist).maskImage).to.contain("linear-gradient");
});

it("leaves a tablist that fits completely unmasked", async () => {
  // The regression this guards: the fade used to be painted unconditionally, dimming the first
  // and last tab of a row with nothing to scroll to.
  const el = (await fixture(basic())) as LyraTabGroup;
  const tablist = el.shadowRoot!.querySelector(
    '[part~="tablist"]'
  ) as HTMLElement;
  await nextFrames();
  expect(tablist.scrollWidth - tablist.clientWidth).to.be.at.most(1);
  expect(getComputedStyle(tablist).maskImage).to.equal("none");
});

it("keeps the edge fade opaque when a consumer themes the shadow color translucent", async () => {
  // The regression this guards: the mask's opaque stops used to be var(--lr-color-shadow), a
  // documented consumer theming input. A mask reads alpha only, so a translucent shadow theme
  // dropped mask alpha across the whole tablist rather than just its edges.
  const el = (await fixture(html`
    <lr-tab-group data-lr-theme-scope
      style="display: block; max-inline-size: 90px; --lr-theme-color-shadow: rgb(0 0 0 / 0.25)"
    >
      <lr-tab panel="input">Raw input document</lr-tab>
      <lr-tab panel="preview">Rendered preview pane</lr-tab>
      <lr-tab panel="settings">Settings and preferences</lr-tab>
      <lr-tab-panel name="input">Raw input</lr-tab-panel>
      <lr-tab-panel name="preview">Rendered preview</lr-tab-panel>
      <lr-tab-panel name="settings">Settings form</lr-tab-panel>
    </lr-tab-group>
  `)) as LyraTabGroup;
  const tablist = el.shadowRoot!.querySelector(
    '[part~="tablist"]'
  ) as HTMLElement;
  await nextFrames();
  const mask = getComputedStyle(tablist).maskImage;
  expect(mask).to.contain("linear-gradient");
  expect(mask).to.not.contain("0.25");
});

it('lets a consumer ::part(tab):hover color win in the rendered cascade', async () => {
  const wrapper = await fixture<HTMLElement>(html`
    <div>
      <style>
        lr-tab-group::part(tab):hover { color: rgb(7, 8, 9); }
      </style>
      ${basic()}
    </div>
  `);
  const el = wrapper.querySelector('lr-tab-group') as LyraTabGroup;
  el.setAttribute('data-lr-theme-scope', '');
  el.style.setProperty('--lr-transition-fast', '0ms');
  const target = tabButtons(el)[1]!;
  try {
    await resetMouse();
    await moveMouseTo(target);
    await waitUntil(
      () => getComputedStyle(target).color === 'rgb(7, 8, 9)',
      'consumer tab hover color did not win'
    );
    expect(getComputedStyle(target).color).to.equal('rgb(7, 8, 9)');
  } finally {
    await resetMouse();
  }
});

it('paints the keyboard-focusable panel hover affordance in computed style', async () => {
  const el = (await fixture(basic())) as LyraTabGroup;
  const panel = panels(el)[0]!;
  try {
    await resetMouse();
    await moveMouseTo(panel);
    await waitUntil(
      () => getComputedStyle(panel).outlineStyle === 'solid',
      'panel hover outline did not paint'
    );
    expect(getComputedStyle(panel).outlineWidth).to.not.equal('0px');
  } finally {
    await resetMouse();
  }
});

it("lets each panel hover-outline longhand be retinted independently and keeps them unchanged while pressed", async () => {
  const el = (await fixture(basic())) as LyraTabGroup;
  el.style.setProperty("--lr-tab-group-panel-hover-outline-width", "3px");
  el.style.setProperty("--lr-tab-group-panel-hover-outline-style", "dashed");
  el.style.setProperty(
    "--lr-tab-group-panel-hover-outline-color",
    "rgb(12, 34, 56)"
  );
  el.style.setProperty("--lr-tab-group-panel-hover-outline-offset", "-2px");
  const panel = panels(el)[0]!;
  try {
    await hoverUntilMatched(panel, "the tab panel never registered :hover");
    await waitUntil(
      () => getComputedStyle(panel).outlineColor === "rgb(12, 34, 56)",
      "the scoped panel hover outline color never rendered"
    );
    const hovered = getComputedStyle(panel);
    expect(hovered.outlineWidth).to.equal("3px");
    expect(hovered.outlineStyle).to.equal("dashed");
    expect(hovered.outlineColor).to.equal("rgb(12, 34, 56)");
    expect(hovered.outlineOffset).to.equal("-2px");

    await sendMouse({ type: "down" });
    // A press that must change nothing cannot be polled for: "the press has not been processed
    // yet" and "the press was correctly inert" read identically. Settle two frames so the read
    // below is a real assertion rather than a vacuous one.
    await settlePointer();
    const pressed = getComputedStyle(panel);
    expect(pressed.outlineWidth).to.equal("3px");
    expect(pressed.outlineStyle).to.equal("dashed");
    expect(pressed.outlineColor).to.equal("rgb(12, 34, 56)");
    expect(pressed.outlineOffset).to.equal("-2px");
  } finally {
    await resetMouse();
  }
});

it("is accessible with no panel children (empty state)", async () => {
  const el = (await fixture(
    html`<lr-tab-group></lr-tab-group>`
  )) as LyraTabGroup;
  expect(tabButtons(el).length).to.equal(0);
  await expect(el).to.be.accessible();
});

it("is accessible with populated tabs", async () => {
  const el = (await fixture(basic())) as LyraTabGroup;
  await expect(el).to.be.accessible();
});

it("builds one tab per canonical descriptor, defaulting active to the first", async () => {
  const el = (await fixture(basic())) as LyraTabGroup;
  const buttons = tabButtons(el);
  expect(buttons.map((b) => b.getAttribute("aria-label"))).to.deep.equal([
    "Input",
    "Preview",
    "Settings",
  ]);
  expect(el.active).to.equal("input");
  expect(buttons[0]!.getAttribute("aria-selected")).to.equal("true");
  expect(buttons[1]!.getAttribute("aria-selected")).to.equal("false");
});

it("an unpaired panel never produces a tab or rendered panel", async () => {
  const el = (await fixture(html`
    <lr-tab-group>
      <lr-tab panel="input">Input</lr-tab>
      <lr-tab-panel name="input">Raw input</lr-tab-panel>
      <lr-tab-panel name="preview">Unpaired panel</lr-tab-panel>
    </lr-tab-group>
  `)) as LyraTabGroup;
  const buttons = tabButtons(el);
  expect(buttons.length).to.equal(1);
  expect(panels(el).length).to.equal(1);
  const unpaired = el.querySelector(
    'lr-tab-panel[name="preview"]'
  ) as HTMLElement;
  expect(unpaired.slot).to.equal("");
  expect(unpaired.assignedSlot?.name).to.equal("");
  expect(el.defaultSlot.hidden).to.equal(true);
});

it("a plain slot/label child produces no tab and no rendered panel", async () => {
  // The pre-9.0 `<div slot="x" label="…">` attribute model was removed in 9.0.0; only
  // `<lr-tab>`/`<lr-tab-panel>` pairs build tabs. This locks that truth so the removal cannot
  // drift back into being documented as supported (README once promised it still worked).
  const el = (await fixture(html`
    <lr-tab-group>
      <div slot="general" label="General">General settings</div>
      <div slot="danger" label="Danger">Danger zone</div>
    </lr-tab-group>
  `)) as LyraTabGroup;
  expect(tabButtons(el).length).to.equal(0);
  expect(panels(el).length).to.equal(0);
  await expect(el).to.be.accessible();
});

it("only the active panel is visible; the others are hidden", async () => {
  const el = (await fixture(basic())) as LyraTabGroup;
  const [input, preview, settings] = panels(el) as [
    HTMLElement,
    HTMLElement,
    HTMLElement,
  ];
  expect(input.hidden).to.be.false;
  expect(preview.hidden).to.be.true;
  expect(settings.hidden).to.be.true;
});

it('roving tabindex: only the active tab button is tabindex="0"', async () => {
  const el = (await fixture(basic())) as LyraTabGroup;
  const buttons = tabButtons(el);
  expect(buttons.map((b) => b.getAttribute("tabindex"))).to.deep.equal([
    "0",
    "-1",
    "-1",
  ]);
});

it("each tab button aria-controls its own panel, and each panel is aria-labelledby its tab", async () => {
  const el = (await fixture(basic())) as LyraTabGroup;
  const [inputTab, previewTab] = tabButtons(el) as [
    HTMLButtonElement,
    HTMLButtonElement,
    HTMLButtonElement,
  ];
  const [inputPanel, previewPanel] = panels(el) as [
    HTMLElement,
    HTMLElement,
    HTMLElement,
  ];
  expect(inputTab.getAttribute("aria-controls")).to.equal(inputPanel.id);
  expect(previewTab.getAttribute("aria-controls")).to.equal(previewPanel.id);
  expect(inputPanel.getAttribute("aria-labelledby")).to.equal(inputTab.id);
});

it("uses opaque ARIA ids when a public panel name contains whitespace or selector syntax", async () => {
  const panelName = 'tab with spaces"[data-hostile]';
  const el = (await fixture(html`
    <lr-tab-group>
      <lr-tab panel=${panelName}>Hostile</lr-tab>
      <lr-tab-panel name=${panelName}>Content</lr-tab-panel>
    </lr-tab-group>
  `)) as LyraTabGroup;
  const tab = tabButtons(el)[0]!;
  const panel = panels(el)[0]!;
  expect(tab.id).to.match(/^lr-tab-group-\d+-\d+-tab$/);
  expect(panel.id).to.match(/^lr-tab-group-\d+-\d+-panel$/);
  expect(tab.id).to.not.include(panelName);
  expect(tab.getAttribute("aria-controls")).to.equal(panel.id);
  expect(panel.getAttribute("aria-labelledby")).to.equal(tab.id);
});

it("clicking a tab activates it and fires lr-tab-show with only the canonical name", async () => {
  const el = (await fixture(basic())) as LyraTabGroup;
  const listener = oneEvent(el, "lr-tab-show");
  tabButtons(el)[1]!.click();
  const event = await listener;
  expect((event as CustomEvent<{ name: string }>).detail).to.deep.equal({
    name: "preview",
  });
  expect(el.active).to.equal("preview");
  await el.updateComplete;
  expect(panels(el)[1]!.hidden).to.be.false;
  expect(panels(el)[0]!.hidden).to.be.true;
});

it("clicking the already-active tab is a no-op: no event, no change", async () => {
  const el = (await fixture(basic())) as LyraTabGroup;
  let fired = false;
  el.addEventListener("lr-tab-show", () => (fired = true));
  tabButtons(el)[0]!.click();
  await el.updateComplete;
  expect(fired).to.be.false;
  expect(el.active).to.equal("input");
});

it("a disabled descriptor renders its tab, but clicking it never activates it", async () => {
  const el = (await fixture(html`
    <lr-tab-group>
      <lr-tab panel="input">Input</lr-tab>
      <lr-tab panel="preview" disabled>Preview</lr-tab>
      <lr-tab-panel name="input">Raw input</lr-tab-panel>
      <lr-tab-panel name="preview">Rendered preview</lr-tab-panel>
    </lr-tab-group>
  `)) as LyraTabGroup;
  const buttons = tabButtons(el);
  expect(buttons.length).to.equal(2);
  expect(buttons[1]!.getAttribute("aria-disabled")).to.equal("true");
  expect(buttons[1]!.getAttribute("tabindex")).to.equal("-1");

  let fired = false;
  el.addEventListener("lr-tab-show", () => (fired = true));
  buttons[1]!.click();
  await el.updateComplete;
  expect(fired).to.be.false;
  expect(el.active).to.equal("input");
});

it("active defaults to the first non-disabled tab when the first tab is disabled", async () => {
  const el = (await fixture(html`
    <lr-tab-group>
      <lr-tab panel="input" disabled>Input</lr-tab>
      <lr-tab panel="preview">Preview</lr-tab>
      <lr-tab-panel name="input">Raw input</lr-tab-panel>
      <lr-tab-panel name="preview">Rendered preview</lr-tab-panel>
    </lr-tab-group>
  `)) as LyraTabGroup;
  expect(el.active).to.equal("preview");
});

it("honors an explicit active attribute that points at a valid, enabled tab", async () => {
  const el = (await fixture(html`
    <lr-tab-group active="settings">
      <lr-tab panel="input">Input</lr-tab>
      <lr-tab panel="preview">Preview</lr-tab>
      <lr-tab panel="settings">Settings</lr-tab>
      <lr-tab-panel name="input">Raw input</lr-tab-panel>
      <lr-tab-panel name="preview">Rendered preview</lr-tab-panel>
      <lr-tab-panel name="settings">Settings form</lr-tab-panel>
    </lr-tab-group>
  `)) as LyraTabGroup;
  expect(el.active).to.equal("settings");
  expect(panels(el)[2]!.hidden).to.be.false;
});

it("falls back to the first enabled tab when active points at a disabled or unknown tab", async () => {
  const el = (await fixture(html`
    <lr-tab-group active="preview">
      <lr-tab panel="input">Input</lr-tab>
      <lr-tab panel="preview" disabled>Preview</lr-tab>
      <lr-tab panel="settings">Settings</lr-tab>
      <lr-tab-panel name="input">Raw input</lr-tab-panel>
      <lr-tab-panel name="preview">Rendered preview</lr-tab-panel>
      <lr-tab-panel name="settings">Settings form</lr-tab-panel>
    </lr-tab-group>
  `)) as LyraTabGroup;
  expect(el.active).to.equal("input");

  el.active = "does-not-exist";
  await el.updateComplete;
  expect(el.active).to.equal("input");
});

it("leaves an all-unavailable tablist without a roving target or keyboard side effects", async () => {
  const el = (await fixture(html`
    <lr-tab-group>
      <lr-tab panel="disabled" disabled>Disabled</lr-tab>
      <lr-tab panel="inert" inert>Inert</lr-tab>
      <lr-tab-panel name="disabled">Disabled panel</lr-tab-panel>
      <lr-tab-panel name="inert">Inert panel</lr-tab-panel>
    </lr-tab-group>
  `)) as LyraTabGroup;
  await el.updateComplete;
  const tablist =
    el.shadowRoot!.querySelector<HTMLElement>('[part~="tablist"]')!;
  const event = new KeyboardEvent("keydown", {
    key: "ArrowRight",
    bubbles: true,
    cancelable: true,
    composed: true,
  });
  let changes = 0;
  el.addEventListener("lr-tab-show", () => changes++);

  tablist.dispatchEvent(event);
  await el.updateComplete;

  expect(el.active).to.equal("");
  expect(tabButtons(el).map((button) => button.tabIndex)).to.deep.equal([
    -1, -1,
  ]);
  expect(event.defaultPrevented).to.equal(false);
  expect(changes).to.equal(0);
});

it("ArrowRight moves focus and selection to the next tab, wrapping from the last back to the first", async () => {
  const el = (await fixture(basic())) as LyraTabGroup;
  const buttons = tabButtons(el);

  press(buttons[0]!, "ArrowRight");
  await el.updateComplete;
  expect(el.active).to.equal("preview");
  expect(el.shadowRoot!.activeElement === tabButtons(el)[1]).to.equal(true);

  press(tabButtons(el)[1]!, "ArrowRight");
  await el.updateComplete;
  expect(el.active).to.equal("settings");

  press(tabButtons(el)[2]!, "ArrowRight");
  await el.updateComplete;
  expect(el.active).to.equal("input");
});

it("starts arrow navigation from the event-target tab after a controlled active change", async () => {
  const el = (await fixture(basic())) as LyraTabGroup;
  tabButtons(el)[1]!.focus();
  el.active = "settings";
  await el.updateComplete;

  press(tabButtons(el)[1]!, "ArrowRight");
  await el.updateComplete;

  expect(el.active).to.equal("settings");
  expect(el.shadowRoot!.activeElement === tabButtons(el)[2]).to.equal(true);
});

it("uses a directly dispatched tab event ahead of remembered roving state", async () => {
  const el = (await fixture(basic())) as LyraTabGroup;
  press(tabButtons(el)[2]!, "ArrowRight");
  await el.updateComplete;

  expect(el.active).to.equal("input");
  expect(el.shadowRoot!.activeElement === tabButtons(el)[0]).to.equal(true);
});

it("ArrowLeft moves focus and selection to the previous tab, wrapping from the first to the last", async () => {
  const el = (await fixture(basic())) as LyraTabGroup;
  press(tabButtons(el)[0]!, "ArrowLeft");
  await el.updateComplete;
  expect(el.active).to.equal("settings");
});

it("ArrowRight skips a disabled tab", async () => {
  const el = (await fixture(html`
    <lr-tab-group>
      <lr-tab panel="input">Input</lr-tab>
      <lr-tab panel="preview" disabled>Preview</lr-tab>
      <lr-tab panel="settings">Settings</lr-tab>
      <lr-tab-panel name="input">Raw input</lr-tab-panel>
      <lr-tab-panel name="preview">Rendered preview</lr-tab-panel>
      <lr-tab-panel name="settings">Settings form</lr-tab-panel>
    </lr-tab-group>
  `)) as LyraTabGroup;
  press(tabButtons(el)[0]!, "ArrowRight");
  await el.updateComplete;
  expect(el.active).to.equal("settings");
});

it('swaps ArrowLeft/ArrowRight under dir="rtl", matching lr-multi-split/lr-tree physical-direction handling', async () => {
  const el = (await fixture(html`
    <lr-tab-group dir="rtl">
      <lr-tab panel="input">Input</lr-tab>
      <lr-tab panel="preview">Preview</lr-tab>
      <lr-tab panel="settings">Settings</lr-tab>
      <lr-tab-panel name="input">Raw input</lr-tab-panel>
      <lr-tab-panel name="preview">Rendered preview</lr-tab-panel>
      <lr-tab-panel name="settings">Settings form</lr-tab-panel>
    </lr-tab-group>
  `)) as LyraTabGroup;
  const buttons = tabButtons(el);

  press(buttons[0]!, "ArrowLeft");
  await el.updateComplete;
  expect(el.active).to.equal("preview");

  press(tabButtons(el)[1]!, "ArrowRight");
  await el.updateComplete;
  expect(el.active).to.equal("input");
});

it("Home and End jump to the first and last enabled tabs", async () => {
  const el = (await fixture(basic())) as LyraTabGroup;
  const buttons = tabButtons(el);

  press(buttons[1]!, "End");
  await el.updateComplete;
  expect(el.active).to.equal("settings");

  press(tabButtons(el)[2]!, "Home");
  await el.updateComplete;
  expect(el.active).to.equal("input");
});

it("emits lr-tab-show on keyboard-driven activation too", async () => {
  const el = (await fixture(basic())) as LyraTabGroup;
  const listener = oneEvent(el, "lr-tab-show");
  press(tabButtons(el)[0]!, "ArrowRight");
  const event = await listener;
  expect((event as CustomEvent<{ name: string }>).detail).to.deep.equal({
    name: "preview",
  });
});

it("picks up a tab added dynamically after connect", async () => {
  const el = (await fixture(basic())) as LyraTabGroup;
  const extraTab = document.createElement("lr-tab");
  extraTab.panel = "extra";
  extraTab.textContent = "Extra";
  const extraPanel = document.createElement("lr-tab-panel");
  extraPanel.name = "extra";
  extraPanel.textContent = "Extra content";
  el.append(extraTab, extraPanel);

  await nextFrame();
  await el.updateComplete;

  expect(tabButtons(el).map((b) => b.dataset["slot"])).to.deep.equal([
    "input",
    "preview",
    "settings",
    "extra",
  ]);
});

it("picks up a disabled attribute toggled on an already-rendered child", async () => {
  const el = (await fixture(basic())) as LyraTabGroup;
  const child = el.querySelector('lr-tab[panel="preview"]')!;
  child.setAttribute("disabled", "");

  await nextFrame();
  await el.updateComplete;

  const buttons = tabButtons(el);
  expect(buttons[1]!.getAttribute("aria-disabled")).to.equal("true");
});

it("a mutation on a nested descendant (not a direct child) never forces a tabs recompute", async () => {
  const el = (await fixture(html`
    <lr-tab-group>
      <lr-tab panel="input">Input</lr-tab>
      <lr-tab panel="preview">Preview</lr-tab>
      <lr-tab-panel name="input"><button disabled>nested</button></lr-tab-panel>
      <lr-tab-panel name="preview">Rendered preview</lr-tab-panel>
    </lr-tab-group>
  `)) as LyraTabGroup;
  await el.updateComplete;

  let updateCount = 0;
  const originalUpdated = (
    el as unknown as { updated: (changed: Map<string, unknown>) => void }
  ).updated.bind(el);
  (
    el as unknown as { updated: (changed: Map<string, unknown>) => void }
  ).updated = (changed) => {
    updateCount++;
    originalUpdated(changed);
  };

  // Both mutations are in the observer's broad native coverage, but the
  // button is a panel grandchild, not a direct <lr-tab> child. A panel is
  // free to churn its own content without the tabs strip resyncing/re-
  // rendering on every unrelated mutation.
  const nested = el.querySelector("button")!;
  nested.removeAttribute("disabled");

  // wait-reason: negative assertion, no re-render may follow an unrelated nested mutation
  await aTimeout(50);
  expect(updateCount).to.equal(0);

  nested.firstChild!.textContent = "changed";
  // wait-reason: negative assertion, no re-render may follow a text mutation
  await aTimeout(50);
  expect(updateCount).to.equal(0);
});

it("reassigns active when the currently-active child is removed", async () => {
  const el = (await fixture(basic())) as LyraTabGroup;
  expect(el.active).to.equal("input");
  el.querySelector('lr-tab[panel="input"]')!.remove();

  await nextFrame();
  await el.updateComplete;

  expect(el.active).to.equal("preview");
  expect(tabButtons(el).length).to.equal(2);
});

it("rehomes focus when the focused active tab is removed", async () => {
  const el = (await fixture(basic())) as LyraTabGroup;
  tabButtons(el)[0]!.focus();
  el.querySelector('lr-tab[panel="input"]')!.remove();

  await nextFrame();
  await el.updateComplete;

  const focused = el.shadowRoot!.activeElement as HTMLElement | null;
  expect(el.active).to.equal("preview");
  expect(focused?.dataset["slot"]).to.equal("preview");
  expect(focused?.tabIndex).to.equal(0);
});

it("ArrowRight steps past an inert tab, which never holds the roving tabindex", async () => {
  const el = (await fixture(html`
    <lr-tab-group>
      <lr-tab panel="input">Input</lr-tab>
      <lr-tab panel="preview" inert>Preview</lr-tab>
      <lr-tab panel="settings">Settings</lr-tab>
      <lr-tab-panel name="input">Raw input</lr-tab-panel>
      <lr-tab-panel name="preview">Rendered preview</lr-tab-panel>
      <lr-tab-panel name="settings">Settings form</lr-tab-panel>
    </lr-tab-group>
  `)) as LyraTabGroup;
  const buttons = tabButtons(el);
  // The button standing in for inert content is itself inert, so it refuses focus outright --
  // which is exactly why arrow navigation must never step onto it.
  expect(buttons[0]!.inert).to.be.false;
  expect(buttons[1]!.inert).to.be.true;
  expect(buttons[1]!.getAttribute("tabindex")).to.equal("-1");

  press(buttons[0]!, "ArrowRight");
  await el.updateComplete;
  expect(el.active).to.equal("settings");

  press(tabButtons(el)[2]!, "ArrowLeft");
  await el.updateComplete;
  expect(el.active).to.equal("input");

  press(tabButtons(el)[0]!, "End");
  await el.updateComplete;
  expect(el.active).to.equal("settings");
});

it("recognizes an inert tab created in an adopted owner realm", async () => {
  const frame = (await fixture(html`<iframe></iframe>`)) as HTMLIFrameElement;
  const frameDocument = frame.contentDocument!;
  const el = (await fixture(html`
    <lr-tab-group>
      <lr-tab panel="first">First</lr-tab>
      <lr-tab panel="last">Last</lr-tab>
      <lr-tab-panel name="first">First panel</lr-tab-panel>
      <lr-tab-panel name="last">Last panel</lr-tab-panel>
    </lr-tab-group>
  `)) as LyraTabGroup;
  const inert = frameDocument.createElement("lr-tab");
  inert.setAttribute("panel", "inert");
  inert.textContent = "Inert";
  inert.inert = true;

  try {
    el.insertBefore(inert, el.querySelector('lr-tab[panel="last"]'));
    expect(inert.ownerDocument === el.ownerDocument).to.equal(true);
    await nextFrames();
    await el.updateComplete;
    const buttons = tabButtons(el);
    expect(buttons.map((button) => button.inert)).to.deep.equal([
      false,
      true,
      false,
    ]);
    press(buttons[0]!, "ArrowRight");
    await el.updateComplete;
    expect(el.active).to.equal("last");
  } finally {
    el.remove();
    frame.remove();
  }
});

it("binds its child observer to the adopted owner and rejects the retired callback", async () => {
  interface ObserverRecord {
    callback: MutationCallback;
    disconnects: number;
    watchesDescriptors: boolean;
  }
  const el = (await fixture(basic())) as LyraTabGroup;
  await el.updateComplete;
  el.remove();
  const frame = document.createElement("iframe");
  document.body.append(frame);
  const frameDocument = frame.contentDocument!;
  const frameWindow = frame.contentWindow!;
  const originalObserver = frameWindow.MutationObserver;
  const records: ObserverRecord[] = [];
  class OwnerMutationObserver implements MutationObserver {
    private readonly record: ObserverRecord;
    constructor(callback: MutationCallback) {
      this.record = { callback, disconnects: 0, watchesDescriptors: false };
      records.push(this.record);
    }
    observe(target: Node, options?: MutationObserverInit): void {
      if (target === el && options?.attributeFilter?.includes("panel")) this.record.watchesDescriptors = true;
    }
    disconnect(): void {
      this.record.disconnects += 1;
    }
    takeRecords(): MutationRecord[] {
      return [];
    }
  }
  frameWindow.MutationObserver = OwnerMutationObserver;

  try {
    frameDocument.body.append(frameDocument.adoptNode(el));
    const adoptedObserver = records.find(record => record.watchesDescriptors);
    expect(
      adoptedObserver !== undefined,
      "the destination window constructs the child observer"
    ).to.equal(true);
    let staleSyncs = 0;
    (el as unknown as { syncTabs: () => void }).syncTabs = () => {
      staleSyncs += 1;
    };

    el.remove();
    expect(
      adoptedObserver!.disconnects,
      "disconnect retires the destination observer"
    ).to.equal(1);
    adoptedObserver!.callback(
      [{ type: "childList", target: el } as unknown as MutationRecord],
      {} as MutationObserver
    );
    expect(
      staleSyncs,
      "a retired owner callback cannot resync while detached"
    ).to.equal(0);
  } finally {
    el.remove();
    frameWindow.MutationObserver = originalObserver;
    if (el.ownerDocument !== document) document.adoptNode(el);
    frame.remove();
  }
});

it("never activates an inert tab, and skips it when resolving the default active tab", async () => {
  const el = (await fixture(html`
    <lr-tab-group>
      <lr-tab panel="input" inert>Input</lr-tab>
      <lr-tab panel="preview">Preview</lr-tab>
      <lr-tab-panel name="input">Raw input</lr-tab-panel>
      <lr-tab-panel name="preview">Rendered preview</lr-tab-panel>
    </lr-tab-group>
  `)) as LyraTabGroup;
  expect(el.active).to.equal("preview");

  let fired = false;
  el.addEventListener("lr-tab-show", () => (fired = true));
  el.show("input");
  await el.updateComplete;
  expect(fired).to.be.false;
  expect(el.active).to.equal("preview");
});

it("rehomes focus when the focused active tab becomes inert", async () => {
  const el = (await fixture(basic())) as LyraTabGroup;
  tabButtons(el)[0]!.focus();
  (el.querySelector('lr-tab[panel="input"]') as HTMLElement).inert = true;

  await nextFrame();
  await el.updateComplete;

  const focused = el.shadowRoot!.activeElement as HTMLElement | null;
  expect(el.active).to.equal("preview");
  expect(focused?.dataset["slot"]).to.equal("preview");
  expect(focused?.tabIndex).to.equal(0);
});

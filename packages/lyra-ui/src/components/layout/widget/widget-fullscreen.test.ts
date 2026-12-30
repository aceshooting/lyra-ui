import '../../lr-button.js';
import { pageOverflow } from '../../../../test/scroll-lock-state.js';

import { resolvedInShadow } from '../../../../test/shadow-style.js';
import { expectStaleAttribute } from '../../../../test/expected-stale-attributes.js';
import { fixture, expect, oneEvent, html, waitUntil } from '@open-wc/testing';
import '../../lr-widget.js';
import '../../lr-switch.js';
import type { LyraWidget } from '../../lr-widget.js';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';

// These fixtures deliberately verify that retired attributes remain inert.
expectStaleAttribute('lr-widget', 'compact');

// A stand-in for a slotted component (e.g. lr-combobox) whose real
// focusable target lives inside its own shadow root rather than the host
// tag's light-DOM subtree.
class WidgetTestShadowInput extends HTMLElement {
  constructor() {
    super();
    const root = this.attachShadow({ mode: "open" });
    const input = document.createElement("input");
    input.type = "text";
    root.appendChild(input);
  }
}

customElements.define("widget-test-shadow-input", WidgetTestShadowInput);

it("toggles fullscreen on fullscreen-button click, locking scroll and adding a backdrop", async () => {
  const el = (await fixture(
    html`<lr-widget label="x" expandable>content</lr-widget>`
  )) as LyraWidget;

  (
    el.shadowRoot!.querySelector(
      '[part="fullscreen-button"]'
    ) as HTMLButtonElement
  ).click();
  await el.updateComplete;

  expect(el.fullscreen).to.be.true;
  expect(el.hasAttribute("fullscreen")).to.be.true;
  expect(pageOverflow()).to.equal("hidden");
  expect(el.shadowRoot!.querySelector('[part="backdrop"]')).to.exist;

  (
    el.shadowRoot!.querySelector(
      '[part="fullscreen-button"]'
    ) as HTMLButtonElement
  ).click();
  await el.updateComplete;

  expect(el.fullscreen).to.be.false;
  expect(pageOverflow()).to.equal("");
  expect(el.shadowRoot!.querySelectorAll('[part="backdrop"]').length).to.equal(
    0
  );
});

it("emits a cancelable lr-fullscreen-request before lr-fullscreen-change, vetoing the toggle when prevented", async () => {
  const el = (await fixture(
    html`<lr-widget label="x" expandable>content</lr-widget>`
  )) as LyraWidget;
  const order: string[] = [];
  el.addEventListener("lr-fullscreen-request", (e) => {
    order.push("lr-fullscreen-request");
    expect((e as CustomEvent).cancelable).to.equal(true);
    expect((e as CustomEvent).detail).to.deep.equal({ fullscreen: true });
    expect(
      el.fullscreen,
      "fullscreen must still be false while the request is pending"
    ).to.equal(false);
    e.preventDefault();
  });
  el.addEventListener("lr-fullscreen-change", () =>
    order.push("lr-fullscreen-change")
  );

  (
    el.shadowRoot!.querySelector(
      '[part="fullscreen-button"]'
    ) as HTMLButtonElement
  ).click();
  await el.updateComplete;

  expect(order).to.deep.equal(["lr-fullscreen-request"]);
  expect(el.fullscreen).to.equal(false);
});

it("names the fullscreen-button for the action it performs, without aria-pressed on the swapping name", async () => {
  const el = (await fixture(
    html`<lr-widget label="x" expandable>content</lr-widget>`
  )) as LyraWidget;
  const btn = el.shadowRoot!.querySelector(
    '[part="fullscreen-button"]'
  ) as HTMLButtonElement;
  expect(btn.hasAttribute("aria-pressed")).to.equal(false);
  expect(btn.getAttribute("aria-label")).to.equal("Expand x to fullscreen");

  btn.click();
  await el.updateComplete;

  expect(btn.hasAttribute("aria-pressed")).to.equal(false);
  expect(btn.getAttribute("aria-label")).to.equal("Exit fullscreen: x");
});

it("exits fullscreen on Escape and returns focus to the trigger button", async () => {
  const el = (await fixture(
    html`<lr-widget label="x" expandable>content</lr-widget>`
  )) as LyraWidget;
  const btn = el.shadowRoot!.querySelector(
    '[part="fullscreen-button"]'
  ) as HTMLButtonElement;
  btn.click();
  await el.updateComplete;
  expect(el.fullscreen).to.be.true;

  document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" }));
  await el.updateComplete;

  expect(el.fullscreen).to.be.false;
  expect(
    el.shadowRoot!.activeElement ===
      el.shadowRoot!.querySelector('[part="fullscreen-button"]')
  ).to.equal(true);
});

it("exits fullscreen on Escape even when entered by setting the fullscreen property directly (not via the button click)", async () => {
  const el = (await fixture(
    html`<lr-widget label="x" expandable>content</lr-widget>`
  )) as LyraWidget;
  el.fullscreen = true;
  await el.updateComplete;
  expect(el.fullscreen).to.be.true;

  document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" }));
  await el.updateComplete;

  expect(el.fullscreen).to.be.false;
});

it("returns focus to an opener the host re-shows only after fullscreen exits", async () => {
  const wrapper = await fixture(
    html`<div><button id="opener">Open</button><lr-widget label="x" expandable>content</lr-widget></div>`
  );
  const opener = wrapper.querySelector("#opener") as HTMLButtonElement;
  const el = wrapper.querySelector("lr-widget") as LyraWidget;
  await focusByKeyboard(opener);
  el.fullscreen = true;
  await el.updateComplete;
  opener.hidden = true;

  el.fullscreen = false;
  await el.updateComplete;
  opener.hidden = false;

  await waitUntil(() => document.activeElement === opener, "focus returned to the opener");
});

it("exits fullscreen on backdrop click", async () => {
  const el = (await fixture(
    html`<lr-widget label="x" expandable>content</lr-widget>`
  )) as LyraWidget;
  (
    el.shadowRoot!.querySelector(
      '[part="fullscreen-button"]'
    ) as HTMLButtonElement
  ).click();
  await el.updateComplete;

  (el.shadowRoot!.querySelector('[part="backdrop"]') as HTMLElement).click();
  await el.updateComplete;

  expect(el.fullscreen).to.be.false;
});

it("releases the scroll lock on disconnect while fullscreen", async () => {
  const el = (await fixture(
    html`<lr-widget label="x" expandable>content</lr-widget>`
  )) as LyraWidget;
  (
    el.shadowRoot!.querySelector(
      '[part="fullscreen-button"]'
    ) as HTMLButtonElement
  ).click();
  await el.updateComplete;
  expect(pageOverflow()).to.equal("hidden");

  el.remove();

  expect(pageOverflow()).to.equal("");
});

it("restores the scroll lock and keydown trap when reparented while still fullscreen", async () => {
  const el = (await fixture(
    html`<lr-widget label="x" expandable>content</lr-widget>`
  )) as LyraWidget;
  (
    el.shadowRoot!.querySelector(
      '[part="fullscreen-button"]'
    ) as HTMLButtonElement
  ).click();
  await el.updateComplete;
  expect(pageOverflow()).to.equal("hidden");

  const otherContainer = document.createElement("div");
  document.body.appendChild(otherContainer);
  otherContainer.appendChild(el); // reparenting an already-connected node fires disconnectedCallback then connectedCallback synchronously
  expect(el.fullscreen).to.be.true;
  expect(pageOverflow()).to.equal("hidden");

  document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" }));
  await el.updateComplete;

  expect(el.fullscreen).to.be.false;
  expect(pageOverflow()).to.equal("");

  otherContainer.remove();
});

it("is accessible in both default and fullscreen-expandable states", async () => {
  const el = (await fixture(
    html`<lr-widget label="Load profile" collapsible expandable
      >content</lr-widget
    >`
  )) as LyraWidget;
  await expect(el).to.be.accessible();

  (
    el.shadowRoot!.querySelector(
      '[part="fullscreen-button"]'
    ) as HTMLButtonElement
  ).click();
  await el.updateComplete;
  expect(el.fullscreen).to.be.true;

  await expect(el).to.be.accessible();
});

it("marks the fullscreen panel with dialog semantics and clears them on exit", async () => {
  const el = (await fixture(
    html`<lr-widget label="Load profile" expandable>content</lr-widget>`
  )) as LyraWidget;
  const base = el.shadowRoot!.querySelector('[part="base"]') as HTMLElement;
  expect(base.hasAttribute("role")).to.be.false;
  expect(base.hasAttribute("aria-modal")).to.be.false;

  (
    el.shadowRoot!.querySelector(
      '[part="fullscreen-button"]'
    ) as HTMLButtonElement
  ).click();
  await el.updateComplete;

  expect(base.getAttribute("role")).to.equal("dialog");
  expect(base.getAttribute("aria-modal")).to.equal("true");
  expect(base.getAttribute("aria-label")).to.equal("Load profile");

  (
    el.shadowRoot!.querySelector(
      '[part="fullscreen-button"]'
    ) as HTMLButtonElement
  ).click();
  await el.updateComplete;

  expect(base.hasAttribute("role")).to.be.false;
  expect(base.hasAttribute("aria-modal")).to.be.false;
});

it("falls back to a generic aria-label for the fullscreen dialog when no label is set", async () => {
  const el = (await fixture(
    html`<lr-widget expandable>content</lr-widget>`
  )) as LyraWidget;
  const base = el.shadowRoot!.querySelector('[part="base"]') as HTMLElement;

  (
    el.shadowRoot!.querySelector(
      '[part="fullscreen-button"]'
    ) as HTMLButtonElement
  ).click();
  await el.updateComplete;

  expect(base.getAttribute("aria-label")).to.equal("Fullscreen panel");
});

it("names the fullscreen dialog from a slotted label, not just the label attribute", async () => {
  const el = (await fixture(html`
    <lr-widget expandable
      ><span slot="label">Energy production</span>content</lr-widget
    >
  `)) as LyraWidget;
  const base = el.shadowRoot!.querySelector('[part="base"]') as HTMLElement;

  (
    el.shadowRoot!.querySelector(
      '[part="fullscreen-button"]'
    ) as HTMLButtonElement
  ).click();
  await el.updateComplete;

  expect(base.getAttribute("aria-label")).to.equal("Energy production");
});

it("derives a rich slotted dialog name from aria-labelledby and image alternatives", async () => {
  const el = (await fixture(html`
    <lr-widget expandable>
      <span slot="label" aria-labelledby="widget-semantic-name"
        >Visible fallback</span
      >
      <span id="widget-semantic-name" hidden><img alt="Energy diagram" /></span>
      content
    </lr-widget>
  `)) as LyraWidget;
  const base = el.shadowRoot!.querySelector('[part="base"]') as HTMLElement;
  (
    el.shadowRoot!.querySelector(
      '[part="fullscreen-button"]'
    ) as HTMLButtonElement
  ).click();
  await el.updateComplete;

  expect(base.getAttribute("aria-label")).to.equal("Energy diagram");
  el.querySelector("img")!.alt = "Updated energy diagram";
  await waitUntil(
    () => base.getAttribute("aria-label") === "Updated energy diagram",
    "the slotted alt observer renames the dialog"
  );
  await el.updateComplete;
  expect(base.getAttribute("aria-label")).to.equal("Updated energy diagram");
});

it("lets a host aria-label override both label and a slotted label for the fullscreen dialog name", async () => {
  const el = (await fixture(html`
    <lr-widget expandable aria-label="Override" label="attr"
      ><span slot="label">rich</span>content</lr-widget
    >
  `)) as LyraWidget;
  const base = el.shadowRoot!.querySelector('[part="base"]') as HTMLElement;

  (
    el.shadowRoot!.querySelector(
      '[part="fullscreen-button"]'
    ) as HTMLButtonElement
  ).click();
  await el.updateComplete;

  expect(base.getAttribute("aria-label")).to.equal("Override");
});

it("preserves explicit empty fullscreen labels before label, slotted, and localized fallbacks", async () => {
  const el = (await fixture(html`
    <lr-widget
      expandable
      aria-label=""
      label="Attribute title"
      .strings=${{ widgetFullscreenPanel: "Localized fallback" }}
    >
      <span slot="label">Slotted title</span>content
    </lr-widget>
  `)) as LyraWidget;
  const base = el.shadowRoot!.querySelector('[part="base"]') as HTMLElement;
  const fullscreenButton = el.shadowRoot!.querySelector(
    '[part="fullscreen-button"]'
  ) as HTMLButtonElement;

  fullscreenButton.click();
  await el.updateComplete;
  expect(base.hasAttribute("aria-label")).to.equal(true);
  expect(base.getAttribute("aria-label")).to.equal("");

  el.removeAttribute("aria-label");
  await el.updateComplete;
  expect(base.getAttribute("aria-label")).to.equal("Attribute title");

  el.label = "";
  await el.updateComplete;
  expect(base.getAttribute("aria-label")).to.equal("Slotted title");

  const labelSlot = el.shadowRoot!.querySelector(
    'slot[name="label"]'
  ) as HTMLSlotElement;
  const labelSlotChanged = oneEvent(labelSlot, "slotchange");
  el.querySelector('[slot="label"]')!.remove();
  await labelSlotChanged;
  await el.updateComplete;
  expect(base.getAttribute("aria-label")).to.equal("Localized fallback");

  el.accessibleLabel = "";
  await el.updateComplete;
  expect(base.getAttribute("aria-label")).to.equal("");

  el.accessibleLabel = null;
  await el.updateComplete;
  expect(base.getAttribute("aria-label")).to.equal("Localized fallback");
});

it("traps Tab focus inside the fullscreen panel, wrapping last->first and first->last", async () => {
  const el = (await fixture(
    html`<lr-widget label="x" collapsible expandable>content</lr-widget>`
  )) as LyraWidget;
  const collapseBtn = el.shadowRoot!.querySelector(
    '[part="collapse-button"]'
  ) as HTMLButtonElement;
  const fullscreenBtn = el.shadowRoot!.querySelector(
    '[part="fullscreen-button"]'
  ) as HTMLButtonElement;

  fullscreenBtn.click();
  await el.updateComplete;
  expect(el.fullscreen).to.be.true;

  // fullscreen-button is the last focusable (no slotted actions/body content
  // here); Tab from it must wrap to the first, collapse-button.
  fullscreenBtn.focus();
  const tabForward = new KeyboardEvent("keydown", {
    key: "Tab",
    bubbles: true,
    cancelable: true,
  });
  document.dispatchEvent(tabForward);
  await el.updateComplete;
  expect(tabForward.defaultPrevented).to.be.true;
  expect(el.shadowRoot!.activeElement === collapseBtn).to.equal(true);

  // Shift+Tab from the first focusable must wrap to the last.
  const tabBackward = new KeyboardEvent("keydown", {
    key: "Tab",
    shiftKey: true,
    bubbles: true,
    cancelable: true,
  });
  document.dispatchEvent(tabBackward);
  await el.updateComplete;
  expect(tabBackward.defaultPrevented).to.be.true;
  expect(el.shadowRoot!.activeElement === fullscreenBtn).to.equal(true);
});

it("traps Tab/Shift+Tab at a slotted element whose focusable target lives in its own shadow root", async () => {
  const el = (await fixture(
    html`<lr-widget label="x" expandable>
      <widget-test-shadow-input slot="actions"></widget-test-shadow-input>
      content
    </lr-widget>`
  )) as LyraWidget;
  const fullscreenBtn = el.shadowRoot!.querySelector(
    '[part="fullscreen-button"]'
  ) as HTMLButtonElement;
  fullscreenBtn.click();
  await el.updateComplete;

  const shadowHost = el.querySelector(
    "widget-test-shadow-input"
  ) as WidgetTestShadowInput;
  const input = shadowHost.shadowRoot!.querySelector(
    "input"
  ) as HTMLInputElement;

  // The shadow input is the first focusable element; Shift+Tab from it must
  // wrap to the last (the fullscreen button), not leak past the widget.
  input.focus();
  const shiftTab = new KeyboardEvent("keydown", {
    key: "Tab",
    shiftKey: true,
    bubbles: true,
    cancelable: true,
  });
  document.dispatchEvent(shiftTab);
  await el.updateComplete;
  expect(shiftTab.defaultPrevented).to.be.true;
  expect(el.shadowRoot!.activeElement === fullscreenBtn).to.equal(true);

  // Tab from the last focusable (fullscreen button) must wrap back to the
  // shadow input.
  fullscreenBtn.focus();
  const tabForward = new KeyboardEvent("keydown", {
    key: "Tab",
    bubbles: true,
    cancelable: true,
  });
  document.dispatchEvent(tabForward);
  await el.updateComplete;
  expect(tabForward.defaultPrevented).to.be.true;
  expect(shadowHost.shadowRoot!.activeElement === input).to.equal(true);
});

it("prevents Tab from doing anything when fullscreen has no focusable elements at all", async () => {
  const el = (await fixture(
    html`<lr-widget label="x">content</lr-widget>`
  )) as LyraWidget;
  el.fullscreen = true;
  await el.updateComplete;

  const tab = new KeyboardEvent("keydown", {
    key: "Tab",
    bubbles: true,
    cancelable: true,
  });
  document.dispatchEvent(tab);

  expect(tab.defaultPrevented).to.be.true;
});

it("does not intercept a forward Tab press that is not leaving the last focusable element", async () => {
  const el = (await fixture(
    html`<lr-widget label="x" collapsible expandable>content</lr-widget>`
  )) as LyraWidget;
  (
    el.shadowRoot!.querySelector(
      '[part="fullscreen-button"]'
    ) as HTMLButtonElement
  ).click();
  await el.updateComplete;

  const collapseBtn = el.shadowRoot!.querySelector(
    '[part="collapse-button"]'
  ) as HTMLButtonElement;
  collapseBtn.focus();
  const tab = new KeyboardEvent("keydown", {
    key: "Tab",
    bubbles: true,
    cancelable: true,
  });
  document.dispatchEvent(tab);

  expect(tab.defaultPrevented).to.be.false;
});

it("excludes a collapsed body's slotted focusable content from the fullscreen tab trap", async () => {
  const el = (await fixture(
    html`<lr-widget label="x" collapsible collapsed expandable
      ><button>inner</button></lr-widget
    >`
  )) as LyraWidget;
  const collapseBtn = el.shadowRoot!.querySelector(
    '[part="collapse-button"]'
  ) as HTMLButtonElement;
  const fullscreenBtn = el.shadowRoot!.querySelector(
    '[part="fullscreen-button"]'
  ) as HTMLButtonElement;

  fullscreenBtn.click();
  await el.updateComplete;
  expect(el.fullscreen).to.be.true;

  // The slotted button lives in the collapsed (display:none) body, so
  // fullscreen-button must be the last focusable element -- Tab from it
  // wraps to collapse-button, not to the hidden slotted button.
  fullscreenBtn.focus();
  const tabForward = new KeyboardEvent("keydown", {
    key: "Tab",
    bubbles: true,
    cancelable: true,
  });
  document.dispatchEvent(tabForward);
  await el.updateComplete;
  expect(tabForward.defaultPrevented).to.be.true;
  expect(el.shadowRoot!.activeElement === collapseBtn).to.equal(true);
});

it("reclaims focus inside the fullscreen panel when collapsing hides the currently focused body content", async () => {
  const el = (await fixture(
    html`<lr-widget label="x" collapsible expandable
      ><button id="inner">inner</button></lr-widget
    >`
  )) as LyraWidget;
  const fullscreenBtn = el.shadowRoot!.querySelector(
    '[part="fullscreen-button"]'
  ) as HTMLButtonElement;
  const collapseBtn = el.shadowRoot!.querySelector(
    '[part="collapse-button"]'
  ) as HTMLButtonElement;

  fullscreenBtn.click();
  await el.updateComplete;
  expect(el.fullscreen).to.be.true;

  const inner = el.querySelector("#inner") as HTMLButtonElement;
  inner.focus();
  expect((el.shadowRoot!.activeElement ?? document.activeElement) === inner).to
    .be.true;

  el.collapsed = true;
  await el.updateComplete;

  // Focus must land on a still-connected focusable element inside the
  // shadow root (the collapse-button, the first focusable in this case)
  // rather than escaping the modal focus trap out to document.body. (Boolean
  // comparisons rather than direct chai `.to.equal(domNode)` here -- this
  // test environment can hang trying to build a failure diff for two DOM
  // element references, so failures must resolve through a plain boolean.)
  expect(document.activeElement !== document.body).to.be.true;
  expect(el.shadowRoot!.activeElement === collapseBtn).to.be.true;
});

it("moves focus into the panel when fullscreen is entered", async () => {
  const el = (await fixture(
    html`<lr-widget label="x" collapsible expandable>content</lr-widget>`
  )) as LyraWidget;
  const collapseBtn = el.shadowRoot!.querySelector(
    '[part="collapse-button"]'
  ) as HTMLButtonElement;

  el.fullscreen = true;
  await el.updateComplete;

  // collapse-button is the first focusable element (no actions slotted);
  // entering fullscreen must move focus there even though nothing was
  // clicked to trigger it.
  expect(el.shadowRoot!.activeElement === collapseBtn).to.equal(true);
});

it("focuses the panel base as a fallback when fullscreen has no focusable elements", async () => {
  const el = (await fixture(
    html`<lr-widget label="x">content</lr-widget>`
  )) as LyraWidget;

  el.fullscreen = true;
  await el.updateComplete;

  expect(
    el.shadowRoot!.activeElement ===
      el.shadowRoot!.querySelector('[part="base"]')
  ).to.equal(true);
});

it("does not intercept Tab when not fullscreen", async () => {
  const el = (await fixture(
    html`<lr-widget label="x" collapsible>content</lr-widget>`
  )) as LyraWidget;
  const collapseBtn = el.shadowRoot!.querySelector(
    '[part="collapse-button"]'
  ) as HTMLButtonElement;
  collapseBtn.focus();

  const tab = new KeyboardEvent("keydown", {
    key: "Tab",
    bubbles: true,
    cancelable: true,
  });
  document.dispatchEvent(tab);

  expect(tab.defaultPrevented).to.be.false;
});

it("inherits the fullscreen scrim hook while a direct host value remains authoritative", async () => {
  const wrapper = await fixture<HTMLElement>(html`
    <div style="--lr-widget-overlay-color: rgb(1, 2, 3)">
      <lr-widget expandable fullscreen label="Inherited"><p>Body</p></lr-widget>
      <lr-widget
        expandable
        fullscreen
        label="Direct"
        style="--lr-widget-overlay-color: rgb(4, 5, 6)"
        ><p>Body</p></lr-widget
      >
    </div>
  `);
  const [inherited, direct] = Array.from(
    wrapper.querySelectorAll("lr-widget")
  ) as [LyraWidget, LyraWidget];
  const inheritedBackdrop = inherited.shadowRoot!.querySelector(
    '[part="backdrop"]'
  ) as HTMLElement;
  const directBackdrop = direct.shadowRoot!.querySelector(
    '[part="backdrop"]'
  ) as HTMLElement;
  expect(getComputedStyle(inheritedBackdrop).backgroundColor).to.equal(
    "rgb(1, 2, 3)"
  );
  expect(getComputedStyle(directBackdrop).backgroundColor).to.equal(
    "rgb(4, 5, 6)"
  );
});

it("actually paints the rendered fullscreen backdrop with the resolved --lr-widget-overlay-color", async () => {
  const el = (await fixture(
    html`<lr-widget expandable fullscreen label="x"><p>Body</p></lr-widget>`
  )) as LyraWidget;
  const backdrop = el.shadowRoot!.querySelector(
    '[part="backdrop"]'
  ) as HTMLElement;

  // Resolve --lr-color-overlay the same way the browser would, inside the
  // same shadow root the token cascades through -- avoids hardcoding a
  // specific color so this stays valid across themes.
  const probe = document.createElement("span");
  probe.style.color = "var(--lr-color-overlay)";
  el.shadowRoot!.appendChild(probe);
  const expected = getComputedStyle(probe).color;
  probe.remove();

  const actual = getComputedStyle(backdrop).backgroundColor;
  expect(actual).to.not.equal("rgba(0, 0, 0, 0)");
  expect(actual).to.equal(expected);
});

it("applies a custom fullscreen-inset while fullscreen", async () => {
  const el = (await fixture(
    html`<lr-widget expandable fullscreen fullscreen-inset="0 0 0 240px"
      ><p>Body</p></lr-widget
    >`
  )) as LyraWidget;
  const base = el.shadowRoot!.querySelector('[part="base"]') as HTMLElement;
  expect(base.style.getPropertyValue("--lr-widget-fullscreen-inset")).to.equal(
    "0 0 0 240px"
  );
});

it("falls back to the default inset when fullscreen-inset is unset", async () => {
  const el = (await fixture(
    html`<lr-widget expandable fullscreen><p>Body</p></lr-widget>`
  )) as LyraWidget;
  const base = el.shadowRoot!.querySelector('[part="base"]') as HTMLElement;
  expect(base.style.getPropertyValue("--lr-widget-fullscreen-inset")).to.equal(
    ""
  );
});

it("paints the fullscreen panel from the shared modal surface family", async () => {
  const el = (await fixture(html`<lr-widget fullscreen data-lr-surface="solid" style="--lr-overlay-surface: rgb(1, 2, 3); --lr-overlay-shadow-modal: 0 0 0 3px rgb(255, 0, 0);">content</lr-widget>`)) as LyraWidget;
  await el.updateComplete;
  const base = el.shadowRoot!.querySelector<HTMLElement>('[part="base"]')!;
  expect(getComputedStyle(base).backgroundColor).to.equal("rgb(1, 2, 3)");
  expect(getComputedStyle(base).boxShadow).to.equal(resolvedInShadow(el, "box-shadow: 0 0 0 3px rgb(255, 0, 0)", "box-shadow"));
});

it('resolves fullscreen safe areas, axis pairs, individual logical edges and the physical override', async () => {
  const widget = await fixture<LyraWidget>(html`<lr-widget fullscreen dir="rtl"
    style="--lr-space-l:1px;--lr-safe-area-inline-start:31px;--lr-safe-area-inline-end:17px">
    Chart
  </lr-widget>`);
  const base = widget.shadowRoot!.querySelector<HTMLElement>('[part="base"]')!;
  const sides = () => {
    const style = getComputedStyle(base);
    return [style.top, style.right, style.bottom, style.left];
  };
  expect(sides()[1]).to.equal('31px');
  expect(sides()[3]).to.equal('17px');
  widget.style.setProperty('--lr-widget-fullscreen-inset-block', '11px 22px');
  widget.style.setProperty('--lr-widget-fullscreen-inset-inline', '33px 44px');
  widget.style.setProperty('--lr-widget-fullscreen-inset-inline-end', '55px');
  expect(sides()).to.deep.equal(['11px', '33px', '22px', '55px']);
  widget.dir = 'ltr';
  expect(sides()).to.deep.equal(['11px', '55px', '22px', '33px']);
  widget.fullscreenInset = '1px 2px 3px 4px';
  await widget.updateComplete;
  expect(sides()).to.deep.equal(['1px', '2px', '3px', '4px']);
});

it('restores document scroll position when fullscreen exits after window scroll shifted', async () => {
  const spacer = await fixture<HTMLDivElement>(html`<div style="min-block-size: 3000px; padding-block-start: 400px">
    <lr-widget label="Scrollable" expandable>content</lr-widget>
  </div>`);
  const el = spacer.querySelector<LyraWidget>('lr-widget')!;
  await el.updateComplete;
  try {
    window.scrollTo({ top: 240, left: 0, behavior: 'instant' });
    await waitUntil(() => window.scrollY >= 100, 'document scrolled down');
    const savedY = window.scrollY;
    el.fullscreen = true;
    await el.updateComplete;
    window.scrollTo({ top: 0, left: 0, behavior: 'instant' });
    expect(window.scrollY).to.equal(0);

    el.fullscreen = false;
    await el.updateComplete;
    // Shift document scroll right after scroll lock releases, before the post-layout restoration frame runs.
    window.scrollTo({ top: 0, left: 0, behavior: 'instant' });
    await waitUntil(() => Math.abs(window.scrollY - savedY) <= 2, 'document scroll restored after fullscreen exit');
    expect(Math.abs(window.scrollY - savedY)).to.be.at.most(2);
  } finally {
    el.fullscreen = false;
    await el.updateComplete;
    window.scrollTo({ top: 0, left: 0, behavior: 'instant' });
  }
});

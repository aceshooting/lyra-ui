import { resolvedInShadow } from '../../../../test/shadow-style.js';
import { fixture, expect, nextFrame, oneEvent, html, waitUntil } from '@open-wc/testing';
import '../../lr-tab-group.js';
import '../../lr-tab.js';
import '../../lr-tab-panel.js';
import type { LyraTabGroup } from '../../lr-tab-group.js';
import type { LyraTab } from '../../lr-tab.js';
import type { LyraTabPanel } from '../../lr-tab-panel.js';
import { resetMouse, sendMouse } from '../../../../test/wtr-mouse.js';
import { basic, tabButtons, press, moveMouseTo, elementModel, crowded, scrollControl } from '../../../../test/tab-group-fixtures.js';

describe("selected/hover cssprops", () => {

  async function themed(style: string): Promise<LyraTabGroup> {
    const wrapper = (await fixture(
      html`<div style=${style}>${basic()}</div>`
    )) as HTMLElement;
    const el = wrapper.querySelector("lr-tab-group") as LyraTabGroup;
    el.setAttribute('data-lr-theme-scope', '');
    el.style.setProperty("--lr-transition-fast", "0ms");
    await el.updateComplete;
    return el;
  }

  const overrides =
    "--lr-tab-group-selected-color: rgb(0, 51, 102); --lr-tab-group-indicator-color: rgb(0, 102, 51);";

  it("recolors the selected tab and its indicator independently, from an ancestor", async () => {
    const el = await themed(overrides);
    const [selected, unselected] = tabButtons(el);
    expect(selected!.getAttribute("aria-selected")).to.equal("true");
    expect(getComputedStyle(selected!).color).to.equal("rgb(0, 51, 102)");
    expect(getComputedStyle(selected!).borderBlockEndColor).to.equal(
      "rgb(0, 102, 51)"
    );

    // Unselected tabs keep the quiet resting treatment and a transparent underline.
    expect(getComputedStyle(unselected!).color).to.equal(
      resolvedInShadow(el, "color: var(--lr-color-text-quiet)", "color")
    );
    expect(getComputedStyle(unselected!).borderBlockEndColor).to.equal(
      "rgba(0, 0, 0, 0)"
    );
  });

  it("leaves the hover treatment of an UNSELECTED tab untouched -- the coupling the props exist to break", async () => {
    const el = await themed(overrides);
    const [selected, unselected] = tabButtons(el);
    const expectedHover = resolvedInShadow(
      el,
      "color: var(--lr-color-text)",
      "color"
    );

    try {
      await resetMouse();
      await moveMouseTo(unselected!);
      await waitUntil(
        () => getComputedStyle(unselected!).color === expectedHover,
        "selected-state overrides leaked into the unselected tab hover"
      );
      expect(getComputedStyle(unselected!).color).to.equal(expectedHover);
      expect(getComputedStyle(selected!).color).to.equal("rgb(0, 51, 102)");
      expect(getComputedStyle(selected!).borderBlockEndColor).to.equal(
        "rgb(0, 102, 51)"
      );
    } finally {
      await resetMouse();
    }
  });

  it("recolors the hover treatment on its own, without touching the selected tab", async () => {
    const el = await themed("--lr-tab-group-hover-color: rgb(7, 8, 9);");
    const [selected, unselected] = tabButtons(el);
    const brand = resolvedInShadow(el, "color: var(--lr-color-brand)", "color");

    try {
      await resetMouse();
      await moveMouseTo(unselected!);
      await waitUntil(
        () => getComputedStyle(unselected!).color === "rgb(7, 8, 9)",
        "the tab-group hover token never reached the rendered unselected tab"
      );
      expect(getComputedStyle(unselected!).color).to.equal("rgb(7, 8, 9)");
      expect(getComputedStyle(selected!).color).to.equal(brand);
      expect(getComputedStyle(selected!).borderBlockEndColor).to.equal(brand);
    } finally {
      await resetMouse();
    }
  });

  it("renders identically to the pre-cssprop output when every prop is unset", async () => {
    const el = (await fixture(basic())) as LyraTabGroup;
    const selected = getComputedStyle(tabButtons(el)[0]!);
    const brand = resolvedInShadow(el, "color: var(--lr-color-brand)", "color");
    expect(selected.color).to.equal(brand);
    expect(selected.borderBlockEndColor).to.equal(brand);
  });

  it("is accessible with the selected-state props themed", async () => {
    const el = await themed(overrides);
    await expect(el).to.be.accessible();
  });

  it("inherits independent pressed-tab longhands without recoloring the selected sibling", async () => {
    const el = await themed(
      "--lr-tab-group-active-bg: rgb(1, 2, 3); --lr-tab-group-active-color: rgb(4, 5, 6);"
    );
    const [selected, pressed] = tabButtons(el);

    try {
      await resetMouse();
      await moveMouseTo(pressed!);
      await sendMouse({ type: "down" });
      await new Promise((resolve) => requestAnimationFrame(resolve));
      await waitUntil(() => getComputedStyle(pressed!).backgroundColor === "rgb(1, 2, 3)", 'pressed background color never reached "rgb(1, 2, 3)"');
      expect(getComputedStyle(pressed!).color).to.equal("rgb(4, 5, 6)");
      expect(getComputedStyle(selected!).backgroundColor).to.equal(
        "rgba(0, 0, 0, 0)"
      );
      expect(getComputedStyle(selected!).color).to.equal(
        resolvedInShadow(el, "color: var(--lr-color-brand)", "color")
      );
    } finally {
      await resetMouse();
    }
  });

  it("retains the existing pressed-tab rendering when its new props are unset", async () => {
    const el = await themed("");
    const pressed = tabButtons(el)[1]!;

    try {
      await resetMouse();
      await moveMouseTo(pressed);
      await sendMouse({ type: "down" });
      await new Promise((resolve) => requestAnimationFrame(resolve));
      await waitUntil(() => getComputedStyle(pressed).backgroundColor === resolvedInShadow( el, "background: color-mix(in oklab, transparent, var(--lr-color-mix-partner) var(--lr-color-mix-active))", "background-color" ), 'pressed background color never reached its pressed value');
      expect(getComputedStyle(pressed).color).to.equal(
        resolvedInShadow(
          el,
          "color: var(--lr-tab-group-hover-color, var(--lr-color-text))",
          "color"
        )
      );
    } finally {
      await resetMouse();
    }
  });

  it("themes scroll-control hover and pressed longhands independently from tabs", async () => {
    const el = await crowded(
      "--lr-tab-group-scroll-button-hover-color: rgb(7, 8, 9);" +
        "--lr-tab-group-scroll-button-active-bg: rgb(10, 11, 12);" +
        "--lr-tab-group-scroll-button-active-color: rgb(13, 14, 15);"
    );
    const control = scrollControl(el, "end");
    const tab = tabButtons(el)[0]!;

    try {
      await resetMouse();
      await moveMouseTo(control);
      await waitUntil(
        () => getComputedStyle(control).color === "rgb(7, 8, 9)",
        "scroll-control hover color did not settle"
      );
      expect(getComputedStyle(control).color).to.equal("rgb(7, 8, 9)");
      await sendMouse({ type: "down" });
      // A remote mouse command completing is not a DOM-event or paint barrier in Firefox.
      await waitUntil(() => {
        const computed = getComputedStyle(control);
        return (
          control.hasAttribute("data-pressed") &&
          computed.backgroundColor === "rgb(10, 11, 12)" &&
          computed.color === "rgb(13, 14, 15)"
        );
      }, "scroll-control pressed theme did not settle");
      expect(control.hasAttribute("data-pressed")).to.equal(true);
      expect(getComputedStyle(control).backgroundColor).to.equal(
        "rgb(10, 11, 12)"
      );
      expect(getComputedStyle(control).color).to.equal("rgb(13, 14, 15)");
      expect(getComputedStyle(tab).color).to.equal(
        resolvedInShadow(el, "color: var(--lr-color-brand)", "color")
      );
    } finally {
      await resetMouse();
    }
  });

  it("retains the existing scroll-control hover and pressed rendering when the new props are unset", async () => {
    const el = await crowded();
    const control = scrollControl(el, "end");
    const expectedColor = resolvedInShadow(
      el,
      "color: var(--lr-color-text)",
      "color"
    );
    const expectedBackground = resolvedInShadow(
      el,
      "background: color-mix(in oklab, transparent, var(--lr-color-mix-partner) var(--lr-color-mix-active))",
      "background-color"
    );

    try {
      await resetMouse();
      await moveMouseTo(control);
      await waitUntil(
        () => getComputedStyle(control).color === expectedColor,
        "default scroll-control hover color did not settle"
      );
      expect(getComputedStyle(control).color).to.equal(expectedColor);
      await sendMouse({ type: "down" });
      await waitUntil(() => {
        const computed = getComputedStyle(control);
        return (
          control.hasAttribute("data-pressed") &&
          computed.backgroundColor === expectedBackground &&
          computed.color === expectedColor
        );
      }, "default scroll-control pressed theme did not settle");
      expect(control.hasAttribute("data-pressed")).to.equal(true);
      expect(getComputedStyle(control).backgroundColor).to.equal(
        expectedBackground
      );
      expect(getComputedStyle(control).color).to.equal(expectedColor);
    } finally {
      await resetMouse();
    }
  });
});

describe('lr-tab host color inheritance from the themed tab button', () => {
  // Regression: <lr-tab>'s own stylesheet used to declare display: contents with no color/font, so
  // it inherited LyraElement's base color: var(--lr-color-text) (tokens.styles.ts) instead of the
  // real [part="tab"] button's computed color -- silently blocking
  // --lr-tab-group-selected-color/--lr-tab-group-hover-color from ever reaching a tab's label
  // text. Every prior selected/hover cssprop test above reads [part="tab"] itself, which was never
  // broken; these read the projected <lr-tab> element, which was.

  it("inherits the selected tab button's themed color onto the projected <lr-tab> element itself", async () => {
    const el = (await fixture(html`
      <lr-tab-group style="--lr-tab-group-selected-color: rgb(0, 51, 102);">
        <lr-tab panel="input">Input</lr-tab>
        <lr-tab panel="preview">Preview</lr-tab>
        <lr-tab-panel name="input">Raw input</lr-tab-panel>
        <lr-tab-panel name="preview">Rendered preview</lr-tab-panel>
      </lr-tab-group>
    `)) as LyraTabGroup;
    await el.updateComplete;
    const [selectedTab] = [...el.querySelectorAll("lr-tab")] as LyraTab[];
    const selectedButton = tabButtons(el)[0]!;
    expect(getComputedStyle(selectedButton).color).to.equal("rgb(0, 51, 102)");
    expect(getComputedStyle(selectedTab!).color).to.equal("rgb(0, 51, 102)");
  });

  it('inherits the hover color onto the projected <lr-tab> element while its real tab button is hovered', async () => {
    const el = (await fixture(html`
      <lr-tab-group style="--lr-tab-group-hover-color: rgb(7, 8, 9);">
        <lr-tab panel="input">Input</lr-tab>
        <lr-tab panel="preview">Preview</lr-tab>
        <lr-tab-panel name="input">Raw input</lr-tab-panel>
        <lr-tab-panel name="preview">Rendered preview</lr-tab-panel>
      </lr-tab-group>
    `)) as LyraTabGroup;
    el.setAttribute('data-lr-theme-scope', '');
    el.style.setProperty("--lr-transition-fast", "0ms");
    const tabs = [...el.querySelectorAll("lr-tab")] as LyraTab[];
    const unselectedTab = tabs[1]!;
    const unselectedButton = tabButtons(el)[1]!;
    try {
      await resetMouse();
      await moveMouseTo(unselectedButton);
      await waitUntil(
        () => getComputedStyle(unselectedTab).color === "rgb(7, 8, 9)",
        "the projected <lr-tab> element never inherited the hover color"
      );
      expect(getComputedStyle(unselectedTab).color).to.equal("rgb(7, 8, 9)");
    } finally {
      await resetMouse();
    }
  });

  it('never lets the LyraElement base color/font win over the real tab button when no cssprop is themed', async () => {
    const el = (await fixture(basic())) as LyraTabGroup;
    const [selectedTab] = [...el.querySelectorAll("lr-tab")] as LyraTab[];
    const selectedButton = tabButtons(el)[0]!;
    const buttonStyle = getComputedStyle(selectedButton);
    const tabStyle = getComputedStyle(selectedTab!);
    expect(tabStyle.color).to.equal(buttonStyle.color);
    expect(tabStyle.fontFamily).to.equal(buttonStyle.fontFamily);
    expect(tabStyle.fontWeight).to.equal(buttonStyle.fontWeight);
  });
});

describe("upstream tab surface", () => {
  it("exposes the mapped defaultSlot as the group's real unnamed slot", async () => {
    const el = await fixture<LyraTabGroup>(elementModel());
    await el.updateComplete;

    expect(el.defaultSlot instanceof HTMLSlotElement).to.equal(true);
    expect(el.defaultSlot.name).to.equal("");
    expect(el.defaultSlot.hidden).to.equal(true);
    expect(
      el.defaultSlot === el.shadowRoot!.querySelector("slot:not([name])")
    ).to.equal(true);
  });

  it("leaves the established tab content unchanged when closable is unset", async () => {
    const tab = await fixture<LyraTab>(
      html`<lr-tab panel="general">General</lr-tab>`
    );

    expect(tab.closable).to.equal(false);
    expect(
      tab.shadowRoot!.querySelectorAll('[part~="close-button"]').length
    ).to.equal(0);
    const content = tab.shadowRoot!.querySelector(
      '[part~="tab"]'
    ) as HTMLSlotElement;
    expect(content.part.contains("base")).to.equal(true);
    expect(content.assignedNodes({ flatten: true }).length).to.equal(1);
  });

  it("reflects closable and exposes both close-button part names on one localized control", async () => {
    const tab = await fixture<LyraTab>(html`
      <lr-tab panel="general" closable .strings=${{ close: "Close this tab" }}
        >General</lr-tab
      >
    `);

    expect(tab.closable).to.equal(true);
    expect(tab.hasAttribute("closable")).to.equal(true);
    const close = tab.shadowRoot!.querySelector(
      '[part~="close-button"]'
    ) as HTMLElement;
    expect(close.part.contains("close-button__base")).to.equal(true);
    expect(close.getAttribute("title")).to.equal("Close this tab");
    expect(close.getAttribute("aria-hidden")).to.equal("true");
    expect(close.hasAttribute("tabindex")).to.equal(false);
  });

  it("maps the upstream close notification to one bubbling, composed, noncancelable lr-close event", async () => {
    const host = await fixture<HTMLDivElement>(html`
      <div><lr-tab panel="general" closable>General</lr-tab></div>
    `);
    const tab = host.querySelector("lr-tab") as LyraTab;
    const close = tab.shadowRoot!.querySelector(
      '[part~="close-button"]'
    ) as HTMLElement;
    let rawUpstreamEvents = 0;
    tab.addEventListener("sl-close", () => rawUpstreamEvents++);
    const closed = oneEvent(host, "lr-close");

    close.click();
    const event = await closed;

    expect(event.type).to.equal("lr-close");
    expect(event.detail).to.equal(null);
    expect(event.bubbles).to.equal(true);
    expect(event.composed).to.equal(true);
    expect(event.cancelable).to.equal(false);
    expect(rawUpstreamEvents).to.equal(0);
  });

  it("contains and cancels pointerdown on the projected close affordance", async () => {
    const tab = await fixture<LyraTab>(html`
      <lr-tab panel="general" closable>General</lr-tab>
    `);
    const close = tab.shadowRoot!.querySelector('[part~="close-button"]')!;
    let leaked = 0;
    tab.addEventListener("pointerdown", () => leaked++);
    const event = new PointerEvent("pointerdown", {
      bubbles: true,
      composed: true,
      cancelable: true,
    });
    close.dispatchEvent(event);
    expect(event.defaultPrevented).to.equal(true);
    expect(leaked).to.equal(0);
  });

  it("does not select a different tab when its close control is clicked", async () => {
    const el = await fixture<LyraTabGroup>(html`
      <lr-tab-group aria-label="Workspace tabs">
        <lr-tab panel="general" active>General</lr-tab>
        <lr-tab panel="advanced" closable>Advanced</lr-tab>
        <lr-tab-panel name="general" active>General body</lr-tab-panel>
        <lr-tab-panel name="advanced">Advanced body</lr-tab-panel>
      </lr-tab-group>
    `);
    const advanced = el.querySelectorAll<LyraTab>("lr-tab")[1]!;
    const closed = oneEvent(el, "lr-close");

    (
      advanced.shadowRoot!.querySelector(
        '[part~="close-button"]'
      ) as HTMLElement
    ).click();
    await closed;
    await el.updateComplete;

    expect(el.active).to.equal("general");
    expect(el.querySelectorAll("lr-tab").length).to.equal(2);
    await expect(el).to.be.accessible();
  });

  it("advertises Delete only on enabled closable real tab buttons", async () => {
    const el = await fixture<LyraTabGroup>(html`
      <lr-tab-group aria-label="Workspace tabs">
        <lr-tab panel="general" active>General</lr-tab>
        <lr-tab panel="advanced" closable>Advanced</lr-tab>
        <lr-tab panel="locked" closable disabled>Locked</lr-tab>
        <lr-tab-panel name="general" active>General body</lr-tab-panel>
        <lr-tab-panel name="advanced">Advanced body</lr-tab-panel>
        <lr-tab-panel name="locked">Locked body</lr-tab-panel>
      </lr-tab-group>
    `);

    expect(
      tabButtons(el).map((button) => button.getAttribute("aria-keyshortcuts"))
    ).to.deep.equal([null, "Delete", null]);
  });

  it("routes Delete on the focused closable tab through the descriptor's lr-close emit path", async () => {
    const el = await fixture<LyraTabGroup>(html`
      <lr-tab-group aria-label="Workspace tabs">
        <lr-tab panel="general" active closable>General</lr-tab>
        <lr-tab panel="advanced" closable>Advanced</lr-tab>
        <lr-tab-panel name="general" active>General body</lr-tab-panel>
        <lr-tab-panel name="advanced">Advanced body</lr-tab-panel>
      </lr-tab-group>
    `);
    const button = tabButtons(el)[0]!;
    button.focus();
    const closed = oneEvent(el, "lr-close");

    press(button, "Delete");
    const event = await closed;

    expect((event.target as Element).localName).to.equal("lr-tab");
    expect((event.target as Element).getAttribute("panel")).to.equal("general");
    expect(event.detail).to.equal(null);
    expect(el.active).to.equal("general");
    expect(el.shadowRoot!.activeElement?.getAttribute("data-slot")).to.equal(
      "general"
    );
  });

  it("does not emit a close request from disabled tabs by pointer or Delete", async () => {
    const el = await fixture<LyraTabGroup>(html`
      <lr-tab-group aria-label="Workspace tabs">
        <lr-tab panel="general" active>General</lr-tab>
        <lr-tab panel="locked" closable disabled>Locked</lr-tab>
        <lr-tab-panel name="general" active>General body</lr-tab-panel>
        <lr-tab-panel name="locked">Locked body</lr-tab-panel>
      </lr-tab-group>
    `);
    const locked = el.querySelectorAll<LyraTab>("lr-tab")[1]!;
    let closeRequests = 0;
    el.addEventListener("lr-close", () => closeRequests++);

    (
      locked.shadowRoot!.querySelector('[part~="close-button"]') as HTMLElement
    ).click();
    press(tabButtons(el)[1]!, "Delete");
    await nextFrame();

    expect(closeRequests).to.equal(0);
    expect(el.active).to.equal("general");
  });

  it('inherits panel block-start padding and supports a local override', async () => {
    const wrapper = await fixture<HTMLElement>(html`<section>
      <lr-tab-group aria-label="Workspace tabs">
        <lr-tab panel="general">General</lr-tab>
        <lr-tab-panel name="general">General body</lr-tab-panel>
      </lr-tab-group>
    </section>`);
    const group = wrapper.querySelector('lr-tab-group')!;
    await group.updateComplete;
    const panel = group.shadowRoot!.querySelector('[part="panel"]')!;
    const padding = () => getComputedStyle(panel).paddingBlockStart;
    const token = '--lr-tab-group-panel-padding-block-start';
    expect(padding()).to.equal(resolvedInShadow(group, 'padding-block-start: var(--lr-space-xs)', 'padding-block-start'));
    wrapper.style.setProperty(token, '12px');
    expect(padding()).to.equal('12px');
    group.style.setProperty(token, '0px');
    expect(padding()).to.equal('0px');
    group.style.removeProperty(token);
    expect(padding()).to.equal('12px');
  });

  it("exposes reflected active hints on tab and panel, and auto-slots a standalone tab into nav", async () => {
    const tab = await fixture<LyraTab>(
      html`<lr-tab panel="general">General</lr-tab>`
    );
    expect(tab.active).to.be.false;
    expect(tab.slot).to.equal("nav");
    tab.active = true;
    await tab.updateComplete;
    expect(tab.hasAttribute("active")).to.be.true;

    const panel = await fixture<LyraTabPanel>(
      html`<lr-tab-panel name="general" active style="--padding: 9px"
        >Body</lr-tab-panel
      >`
    );
    expect(panel.active).to.be.true;
    const panelBase = panel.shadowRoot!.querySelector(
      '[part~="tab-panel"]'
    ) as HTMLElement;
    expect(getComputedStyle(panelBase).paddingInlineStart).to.equal("9px");
  });

  it("honors SSR active hints, then keeps tab and panel hints synchronized", async () => {
    const el = await fixture<LyraTabGroup>(html`<lr-tab-group>
      <lr-tab panel="general">General</lr-tab>
      <lr-tab panel="advanced" active>Advanced</lr-tab>
      <lr-tab-panel name="general">General body</lr-tab-panel>
      <lr-tab-panel name="advanced" active>Advanced body</lr-tab-panel>
    </lr-tab-group>`);
    expect(el.active).to.equal("advanced");

    el.show("general");
    await el.updateComplete;
    const tabs = [...el.querySelectorAll<LyraTab>("lr-tab")];
    const tabPanels = [...el.querySelectorAll<LyraTabPanel>("lr-tab-panel")];
    expect(tabs.map((tab) => tab.active)).to.deep.equal([true, false]);
    expect(tabPanels.map((panel) => panel.active)).to.deep.equal([true, false]);
  });

  it("emits only the canonical panel name from selection events", async () => {
    const el = await fixture<LyraTabGroup>(elementModel());
    const hidden = oneEvent(el, "lr-tab-hide");
    const shown = oneEvent(el, "lr-tab-show");
    el.show("advanced");
    expect((await hidden).detail).to.deep.equal({ name: "general" });
    expect((await shown).detail).to.deep.equal({ name: "advanced" });
  });

  it("exposes body/tabs/indicator and all scroll-button compatibility part names", async () => {
    const el = await crowded();
    const tabs = el.shadowRoot!.querySelector('[part~="tabs"]') as HTMLElement;
    expect(tabs.part.contains("tablist")).to.be.true;
    expect(el.shadowRoot!.querySelector('[part="body"]')).to.exist;
    expect(el.shadowRoot!.querySelector('[part="active-tab-indicator"]')).to
      .exist;
    const start = scrollControl(el, "start");
    expect(start.part.contains("scroll-button__base")).to.be.true;
    expect(start.part.contains("scroll-button-start")).to.be.true;
    expect(start.part.contains("scroll-button--start")).to.be.true;
  });

  it("consumes upstream indicator and track CSS properties", async () => {
    const el = await fixture<LyraTabGroup>(html`<lr-tab-group
      style="--indicator-color: rgb(1, 2, 3); --track-color: rgb(4, 5, 6); --track-width: 7px"
    >
      <lr-tab panel="general">General</lr-tab>
      <lr-tab-panel name="general">Body</lr-tab-panel>
    </lr-tab-group>`);
    const indicator = el.shadowRoot!.querySelector(
      '[part="active-tab-indicator"]'
    ) as HTMLElement;
    const tabs = el.shadowRoot!.querySelector('[part~="tabs"]') as HTMLElement;
    expect(getComputedStyle(indicator).backgroundColor).to.equal(
      "rgb(1, 2, 3)"
    );
    expect(getComputedStyle(tabs).borderBlockEndColor).to.equal("rgb(4, 5, 6)");
    expect(getComputedStyle(tabs).borderBlockEndWidth).to.equal("7px");
  });

  it("remains accessible with SSR hints and all public wrapper parts", async () => {
    const el = await fixture<LyraTabGroup>(html`<lr-tab-group
      aria-label="Settings"
    >
      <lr-tab panel="general" active>General</lr-tab>
      <lr-tab panel="advanced">Advanced</lr-tab>
      <lr-tab-panel name="general" active>General body</lr-tab-panel>
      <lr-tab-panel name="advanced">Advanced body</lr-tab-panel>
    </lr-tab-group>`);
    await expect(el).to.be.accessible();
  });
});

/**
 * Regression: an accessible name computed from slotted content must not depend on whether the
 * component currently sits inside a rendered container. A closed overlay popup, an inactive slide
 * or any `visibility: hidden` wrapper otherwise zeroes the name.
 *
 */
describe('lr-tab-group name stability inside a hidden container', () => {
  it('names a rich tab from its label rather than the panel id when the group is hidden', async () => {
    const el = await fixture<HTMLElement>(html`
      <div style="visibility: hidden">
        <lr-tab-group>
          <lr-tab slot="nav" panel="p1"><span>Wrapped Tab</span></lr-tab>
          <lr-tab-panel name="p1">Panel</lr-tab-panel>
        </lr-tab-group>
      </div>
    `);
    await nextFrame();
    await nextFrame();

    const name = el
      .querySelector('lr-tab-group')
      ?.shadowRoot?.querySelector('[part~="tab"]')
      ?.getAttribute('aria-label');
    expect(name).to.equal('Wrapped Tab');
  });
});

describe("lr-tab-group activation event", () => {
  it("fires lr-activate without lr-tab-show when the active tab is clicked again", async () => {
    const el = (await fixture(basic())) as LyraTabGroup;
    await el.updateComplete;
    expect(el.active).to.equal("input");
    let showCount = 0;
    let hideCount = 0;
    el.addEventListener("lr-tab-show", () => showCount++);
    el.addEventListener("lr-tab-hide", () => hideCount++);
    setTimeout(() => tabButtons(el)[0]!.click());
    const ev = await oneEvent(el, "lr-activate");
    await el.updateComplete;
    expect(ev.detail).to.deep.equal({ value: "input" });
    expect(el.active).to.equal("input");
    expect(showCount, "re-picking the active tab shows nothing new").to.equal(0);
    expect(hideCount, "and hides nothing").to.equal(0);
  });

  it("fires lr-activate without lr-tab-show when Home re-activates the already-first active tab", async () => {
    const el = (await fixture(basic())) as LyraTabGroup;
    await el.updateComplete;
    const first = tabButtons(el)[0]!;
    first.focus();
    expect(
      (el.shadowRoot!.activeElement as HTMLElement | null)?.getAttribute(
        "data-slot"
      ),
      "the keyboard case is driven from the genuinely focused tab"
    ).to.equal("input");
    let showCount = 0;
    el.addEventListener("lr-tab-show", () => showCount++);
    setTimeout(() => press(first, "Home"));
    const ev = await oneEvent(el, "lr-activate");
    await el.updateComplete;
    expect(ev.detail).to.deep.equal({ value: "input" });
    expect(showCount, "Home on the active tab moves nothing").to.equal(0);
  });

  it("emits lr-tab-hide and lr-tab-show before lr-activate for a moving pick, and bubbles composed and uncancelable", async () => {
    const el = (await fixture(basic())) as LyraTabGroup;
    await el.updateComplete;
    const order: string[] = [];
    const flags: Array<Record<string, boolean>> = [];
    el.addEventListener("lr-tab-hide", () => order.push("lr-tab-hide"));
    el.addEventListener("lr-tab-show", () => order.push("lr-tab-show"));
    const documentListener = (e: Event): void => {
      order.push("lr-activate");
      flags.push({
        bubbles: e.bubbles,
        cancelable: e.cancelable,
        composed: e.composed,
      });
    };
    document.addEventListener("lr-activate", documentListener);
    try {
      tabButtons(el)[1]!.click();
      await el.updateComplete;
    } finally {
      document.removeEventListener("lr-activate", documentListener);
    }
    expect(el.active).to.equal("preview");
    expect(order).to.deep.equal([
      "lr-tab-hide",
      "lr-tab-show",
      "lr-activate",
    ]);
    expect(flags).to.deep.equal([
      { bubbles: true, cancelable: false, composed: true },
    ]);
  });

  it("stays silent for a disabled tab, for the programmatic show() method and for an active assignment", async () => {
    const el = (await fixture(html`
      <lr-tab-group>
        <lr-tab panel="input">Input</lr-tab>
        <lr-tab panel="preview" disabled>Preview</lr-tab>
        <lr-tab-panel name="input">Raw input</lr-tab-panel>
        <lr-tab-panel name="preview">Rendered preview</lr-tab-panel>
      </lr-tab-group>
    `)) as LyraTabGroup;
    await el.updateComplete;
    let activateCount = 0;
    el.addEventListener("lr-activate", () => activateCount++);
    tabButtons(el)[1]!.click();
    await el.updateComplete;
    expect(el.active, "the disabled tab never activates").to.equal("input");
    expect(activateCount, "a disabled tab activates nothing").to.equal(0);

    const navigable = (await fixture(basic())) as LyraTabGroup;
    await navigable.updateComplete;
    let moves = 0;
    navigable.addEventListener("lr-activate", () => activateCount++);
    navigable.addEventListener("lr-tab-show", () => moves++);
    navigable.show("preview");
    await navigable.updateComplete;
    expect(navigable.active, "show() really did move the tab").to.equal(
      "preview"
    );
    expect(moves, "so lr-tab-show reported it").to.equal(1);
    expect(
      activateCount,
      "show() is a programmatic move, not a user activation"
    ).to.equal(0);

    navigable.active = "settings";
    await navigable.updateComplete;
    expect(navigable.active, "the assignment still lands").to.equal("settings");
    expect(
      activateCount,
      "a host writing `active` is not a user activation"
    ).to.equal(0);
  });
});

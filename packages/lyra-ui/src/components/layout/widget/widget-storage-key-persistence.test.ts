import '../../lr-button.js';
import { twoFrames as nextFrames } from '../../../../test/frames.js';
import { resolvedInShadow } from '../../../../test/shadow-style.js';
import { expectStaleAttribute } from '../../../../test/expected-stale-attributes.js';
import { fixture, expect, oneEvent, html, waitUntil } from '@open-wc/testing';
import '../../lr-widget.js';
import '../../lr-switch.js';
import type { LyraWidget } from '../../lr-widget.js';
import { hoverUntilMatched, resetMouse, sendMouse } from '../../../../test/wtr-mouse.js';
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

describe("storage-key persistence", () => {
  it("persists and restores collapsed via storage-key", async () => {
    const key = `lr-test-widget-${Math.random()}`;
    const el = await fixture<LyraWidget>(
      html`<lr-widget storage-key=${key} collapsible></lr-widget>`
    );
    el.collapsed = true;
    await el.updateComplete;
    el.remove();

    const restored = await fixture<LyraWidget>(
      html`<lr-widget storage-key=${key} collapsible></lr-widget>`
    );
    expect(restored.collapsed).to.be.true;
    localStorage.removeItem(`lr-widget:${key}`);
  });

  it("writes nothing to storage when storage-key is unset (unset-regression)", async () => {
    const before = localStorage.length;
    const el = await fixture<LyraWidget>(
      html`<lr-widget collapsible></lr-widget>`
    );
    el.collapsed = true;
    await el.updateComplete;
    expect(localStorage.length).to.equal(before);
  });

  /**
   * Regression: willUpdate() applied a stored `collapsed` preference unconditionally, so an
   * explicit `.collapsed=${…}` binding on the same mount was silently overwritten with no
   * `lr-toggle` event -- the exact bug shape already fixed once in lr-app-rail's
   * `loadPersisted()`, which this mirrors via a `changed.has('collapsed')` guard.
   */
  it("keeps an explicit collapsed binding authoritative over a stale persisted value", async () => {
    const key = `lr-test-widget-explicit-${Math.random()}`;
    const fullKey = `lr-widget:${key}`;
    localStorage.setItem(fullKey, JSON.stringify({ collapsed: false }));

    let changeEvents = 0;
    const el = document.createElement("lr-widget") as LyraWidget;
    el.addEventListener("lr-toggle", () => changeEvents++);
    el.setAttribute("storage-key", key);
    el.setAttribute("collapsible", "");
    el.collapsed = true;
    document.body.append(el);
    await el.updateComplete;

    expect(el.collapsed).to.be.true;
    expect(changeEvents).to.equal(0);

    el.remove();
    localStorage.removeItem(fullKey);
  });

  /**
   * The harder half of the same guarantee: a binding that assigns `collapsed`'s OWN default value
   * is still a binding. A guard keyed on the current value ("still `false`, so nobody set it")
   * cannot see it; only a record of whether the setter ever ran can.
   */
  it("keeps an explicit collapsed=false binding authoritative over a persisted collapsed state", async () => {
    const key = `lr-test-widget-explicit-false-${Math.random()}`;
    const fullKey = `lr-widget:${key}`;
    localStorage.setItem(fullKey, JSON.stringify({ collapsed: true }));

    let changeEvents = 0;
    const el = document.createElement("lr-widget") as LyraWidget;
    el.addEventListener("lr-toggle", () => changeEvents++);
    el.setAttribute("storage-key", key);
    el.setAttribute("collapsible", "");
    el.collapsed = false;
    document.body.append(el);
    await el.updateComplete;

    expect(el.collapsed).to.be.false;
    expect(el.hasAttribute("collapsed")).to.be.false;
    expect(changeEvents).to.equal(0);

    el.remove();
    localStorage.removeItem(fullKey);
  });

  /**
   * `collapsed`'s hand-written setter (the one `definePersistedProperty()` replaced) wrote the
   * reflected attribute synchronously, and `requestCollapse()` emits `lr-toggle` in the
   * same turn as the assignment -- so a listener reading `[collapsed]`, the ordinary way to
   * observe a reflecting boolean, read the post-toggle value. Lit's own `reflect: true` lands
   * during `update()` instead, which would silently leave such a listener (and whatever sibling
   * chrome it syncs) one state behind. Pinned here because nothing else in the suite reads the
   * attribute before `updateComplete`, so the regression was invisible.
   */
  it("reflects collapsed to the attribute synchronously, in step with lr-toggle", async () => {
    const el = (await fixture(
      html`<lr-widget label="x" collapsible>content</lr-widget>`
    )) as LyraWidget;
    const seenInListener: boolean[] = [];
    el.addEventListener("lr-toggle", () =>
      seenInListener.push(el.hasAttribute("collapsed"))
    );
    const button = el.shadowRoot!.querySelector(
      '[part="collapse-button"]'
    ) as HTMLButtonElement;

    button.click();
    expect(seenInListener).to.deep.equal([true]);
    button.click();
    expect(seenInListener).to.deep.equal([true, false]);

    // A direct property write reflects in the same turn too -- the old setter reflected on every
    // assignment, not just the toggle's.
    el.collapsed = true;
    expect(el.hasAttribute("collapsed")).to.be.true;
    el.collapsed = false;
    expect(el.hasAttribute("collapsed")).to.be.false;
    await el.updateComplete;
    expect(el.hasAttribute("collapsed")).to.be.false;
  });

  it("reflects a restored collapsed state to the collapsed attribute", async () => {
    const key = `lr-test-widget-reflect-${Math.random()}`;
    const fullKey = `lr-widget:${key}`;
    localStorage.setItem(fullKey, JSON.stringify({ collapsed: true }));

    const el = await fixture<LyraWidget>(
      html`<lr-widget storage-key=${key} collapsible></lr-widget>`
    );
    await el.updateComplete;

    expect(el.collapsed).to.be.true;
    expect(el.hasAttribute("collapsed")).to.be.true;

    localStorage.removeItem(fullKey);
  });
});

describe("view-toggle active-state cssprops", () => {
  const overrides =
    "--lr-widget-view-toggle-active-bg: rgb(0, 51, 102); --lr-widget-view-toggle-active-color: rgb(255, 255, 255); --lr-widget-view-toggle-active-border-color: rgb(10, 20, 30);";

  async function themed(style: string): Promise<LyraWidget> {
    const wrapper = (await fixture(html`
      <div style=${style}>
        <lr-widget
          label="Usage"
          .views=${[
            { viewId: "chart", label: "Chart" },
            { viewId: "table", label: "Table" },
          ]}
        >
          <div slot="view-chart">chart</div>
          <div slot="view-table">table</div>
        </lr-widget>
      </div>
    `)) as HTMLElement;
    const el = wrapper.querySelector("lr-widget") as LyraWidget;
    await el.updateComplete;
    return el;
  }

  it("recolors the pressed view toggle from an ancestor, not a :host-declared prop", async () => {
    const el = await themed(overrides);
    const pressed = el.shadowRoot!.querySelector(
      '[part="view-toggle"][aria-pressed="true"]'
    ) as HTMLElement;
    expect(pressed != null).to.equal(true);
    expect(getComputedStyle(pressed).backgroundColor).to.equal(
      "rgb(0, 51, 102)"
    );
    expect(getComputedStyle(pressed).color).to.equal("rgb(255, 255, 255)");
    expect(getComputedStyle(pressed).borderTopColor).to.equal(
      "rgb(10, 20, 30)"
    );
    // The unpressed toggle keeps its transparent resting treatment -- the props are scoped to
    // [aria-pressed='true'] only.
    const unpressed = el.shadowRoot!.querySelector(
      '[part="view-toggle"][aria-pressed="false"]'
    ) as HTMLElement;
    expect(getComputedStyle(unpressed).backgroundColor).to.equal(
      "rgba(0, 0, 0, 0)"
    );
    expect(getComputedStyle(unpressed).borderTopColor).to.equal(
      resolvedInShadow(
        el,
        "border-color: var(--lr-color-border)",
        "border-top-color"
      )
    );
  });

  it("renders byte-identically to the pre-cssprop output when the props are unset", async () => {
    const el = await themed("");
    const pressed = el.shadowRoot!.querySelector(
      '[part="view-toggle"][aria-pressed="true"]'
    ) as HTMLElement;
    expect(getComputedStyle(pressed).backgroundColor).to.equal(
      resolvedInShadow(
        el,
        "background: var(--lr-color-brand-quiet)",
        "background-color"
      )
    );
    expect(getComputedStyle(pressed).color).to.equal(
      resolvedInShadow(el, "color: var(--lr-color-brand)", "color")
    );
    expect(getComputedStyle(pressed).borderTopColor).to.equal(
      resolvedInShadow(el, "border-color: transparent", "border-top-color")
    );
  });

  it("is accessible with the active-state props themed", async () => {
    const el = await themed(overrides);
    await expect(el).to.be.accessible();
  });
});

describe("view-toggle pressed feedback", () => {
  async function moveMouseTo(target: HTMLElement): Promise<void> {
    target.scrollIntoView({ block: "center", inline: "center" });
    await nextFrames();
    const rect = target.getBoundingClientRect();
    await sendMouse({
      type: "move",
      position: [
        Math.round(rect.left + rect.width / 2),
        Math.round(rect.top + rect.height / 2),
      ],
    });
    await nextFrames();
  }

  async function themed(): Promise<LyraWidget> {
    const wrapper = (await fixture(html`
      <div
        style="--lr-widget-view-toggle-active-bg: rgb(0, 51, 102); --lr-widget-view-toggle-hover-bg: rgb(9, 121, 5);"
      >
        <lr-widget
          label="Usage"
          .views=${[
            { viewId: "chart", label: "Chart" },
            { viewId: "table", label: "Table" },
          ]}
        >
          <div slot="view-chart">chart</div>
          <div slot="view-table">table</div>
        </lr-widget>
      </div>
    `)) as HTMLElement;
    const el = wrapper.querySelector("lr-widget") as LyraWidget;
    await el.updateComplete;
    return el;
  }

  it("darkens the PRESSED view toggle while it is held", async function () {
    if (window.matchMedia("(hover: none), (pointer: coarse)").matches)
      this.skip();
    const el = await themed();
    const pressed = el.shadowRoot!.querySelector(
      '[part="view-toggle"][aria-pressed="true"]'
    ) as HTMLElement;
    expect(pressed != null, "expected a pressed view toggle").to.equal(true);
    expect(getComputedStyle(pressed).backgroundColor).to.equal(
      "rgb(0, 51, 102)"
    );

    const held = resolvedInShadow(
      el,
      "background: color-mix(in oklab, rgb(0, 51, 102), var(--lr-color-mix-partner) var(--lr-color-mix-active))",
      "background-color"
    );
    expect(held).to.not.equal("rgb(0, 51, 102)");

    try {
      await resetMouse();
      // Land the pointer with hoverUntilMatched() -- a single-shot sendMouse move followed by a
      // synchronous read is racy under a busy multi-page browser run (the pointer event may not
      // have been processed yet), so re-read the rect and re-dispatch until :hover actually
      // matches before trusting the rendered style.
      await hoverUntilMatched(pressed, "the pressed view toggle never reported :hover");
      // Hovering the pressed toggle deliberately keeps its own fill -- the hover rule sits below
      // the [aria-pressed='true'] rule on purpose, exactly like lr-tab-group's selected tab.
      await waitUntil(
        () => getComputedStyle(pressed).backgroundColor === "rgb(0, 51, 102)",
        "the pressed view toggle kept its resting fill while hovered"
      );
      await sendMouse({ type: "down" });
      await waitUntil(
        () => getComputedStyle(pressed).backgroundColor === held,
        "the pressed view toggle kept its resting fill while held"
      );
    } finally {
      await sendMouse({ type: "up" });
      await resetMouse();
    }
  });

  it("darkens an UNPRESSED view toggle while it is held -- the contrast case", async function () {
    if (window.matchMedia("(hover: none), (pointer: coarse)").matches)
      this.skip();
    const el = await themed();
    const unpressed = el.shadowRoot!.querySelector(
      '[part="view-toggle"][aria-pressed="false"]'
    ) as HTMLElement;
    const held = resolvedInShadow(
      el,
      "background: color-mix(in oklab, rgb(9, 121, 5), var(--lr-color-mix-partner) var(--lr-color-mix-active))",
      "background-color"
    );
    try {
      await resetMouse();
      // Same hoverUntilMatched() + waitUntil landing as the pressed-toggle case above -- a
      // single-shot move followed by a synchronous hover-dependent read is racy per engine.
      await hoverUntilMatched(unpressed, "the unpressed view toggle never reported :hover");
      await waitUntil(
        () => getComputedStyle(unpressed).backgroundColor === "rgb(9, 121, 5)",
        "the unpressed view toggle never picked up its hover fill"
      );
      await sendMouse({ type: "down" });
      await waitUntil(
        () => getComputedStyle(unpressed).backgroundColor === held,
        "the unpressed view toggle kept its hover fill while held"
      );
    } finally {
      await sendMouse({ type: "up" });
      await resetMouse();
    }
  });

  it("restores the pressed toggle's resting fill once the pointer is released", async function () {
    if (window.matchMedia("(hover: none), (pointer: coarse)").matches)
      this.skip();
    const el = await themed();
    const pressed = el.shadowRoot!.querySelector(
      '[part="view-toggle"][aria-pressed="true"]'
    ) as HTMLElement;
    try {
      await resetMouse();
      await moveMouseTo(pressed);
      await sendMouse({ type: "down" });
      await sendMouse({ type: "up" });
      await waitUntil(
        () =>
          getComputedStyle(pressed).backgroundColor === "rgb(0, 51, 102)",
        "the pressed view toggle never returned to its resting fill"
      );
    } finally {
      await resetMouse();
    }
  });
});

// `activeView` was this property's original public name, renamed to `activeViewId` with no
// changelog entry (the string "activeView" appears nowhere in CHANGELOG.md), no alias and no
// deprecation record. It was restored in 11.2.0 as a deprecated alias that SEEDS the canonical
// property, with `removalNotBefore: '13.0.0'`. That version is long past, so 16.0.0 removes it
// outright -- `activeView` is now a plain, unobserved expando: Lit no longer manages it as a
// reactive property, and setting it via a property binding no longer seeds `activeViewId`.
describe("activeView (removed 16.0.0; no longer an alias for activeViewId)", () => {
  const VIEWS = [
    { viewId: "chart", label: "Chart" },
    { viewId: "table", label: "Table" },
  ];

  it("is not registered as a Lit reactive property", async () => {
    const el = (await fixture(html`<lr-widget label="Usage"></lr-widget>`)) as LyraWidget;
    const ctor = el.constructor as unknown as { elementProperties: Map<string, unknown> };
    expect(ctor.elementProperties.has("activeView")).to.be.false;
  });

  it("does not seed activeViewId when set via property binding", async () => {
    const el = (await fixture(html`
      <lr-widget label="Usage" .views=${VIEWS} .activeView=${"table"}>
        <div slot="view-chart">chart content</div>
        <div slot="view-table">table content</div>
      </lr-widget>
    `)) as LyraWidget;
    await el.updateComplete;
    expect(el.activeViewId).to.equal("chart");
  });

  it("still honours the canonical property alone", async () => {
    const el = (await fixture(html`
      <lr-widget label="Usage" .views=${VIEWS} .activeViewId=${"table"}>
        <div slot="view-chart">chart content</div>
        <div slot="view-table">table content</div>
      </lr-widget>
    `)) as LyraWidget;
    await el.updateComplete;
    expect(el.activeViewId).to.equal("table");
  });
});

describe("lr-widget view activation event", () => {
  const widgetWithViews = async (): Promise<LyraWidget> => {
    const el = (await fixture(html`
      <lr-widget
        label="Usage"
        .views=${[
          { viewId: "chart", label: "Chart" },
          { viewId: "table", label: "Table" },
        ]}
      >
        <div slot="view-chart">chart content</div>
        <div slot="view-table">table content</div>
      </lr-widget>
    `)) as LyraWidget;
    await el.updateComplete;
    return el;
  };

  const toggleFor = (el: LyraWidget, viewId: string): HTMLButtonElement =>
    [...el.shadowRoot!.querySelectorAll('[part="view-toggle"]')].find(
      (toggle) => (toggle as HTMLElement).dataset["viewId"] === viewId
    ) as HTMLButtonElement;

  for (const replacement of ['views', 'selection'] as const) {
    it(`retires a requested view when the listener replaces the ${replacement}`, async () => {
      const el = await widgetWithViews();
      el.views = [...el.views, { viewId: 'details', label: 'Details' }];
      await el.updateComplete;
      const changed: string[] = [];
      const activated: string[] = [];
      el.addEventListener('lr-widget-view-change', event => changed.push(event.detail.viewId));
      el.addEventListener('lr-activate', event => activated.push(event.detail.value));
      el.addEventListener('lr-widget-view-change-request', () => {
        if (replacement === 'views') el.views = el.views.filter(view => view.viewId !== 'table');
        else el.activeViewId = 'details';
      }, { once: true });
      toggleFor(el, 'table').click();
      await el.updateComplete;
      expect(el.activeViewId).to.equal(replacement === 'views' ? 'chart' : 'details');
      expect(changed).to.deep.equal([]);
      expect(activated).to.deep.equal([]);
      toggleFor(el, el.activeViewId).click();
      expect(activated).to.deep.equal([el.activeViewId]);
    });
  }

  it('retires the activation notification if a change listener selects another view', async () => {
    const el = await widgetWithViews();
    const activated: string[] = [];
    el.addEventListener('lr-activate', event => activated.push(event.detail.value));
    el.addEventListener('lr-widget-view-change', () => { el.activeViewId = 'chart'; }, { once: true });
    toggleFor(el, 'table').click();
    expect(el.activeViewId).to.equal('chart');
    expect(activated).to.deep.equal([]);
  });

  it("fires lr-activate without lr-widget-view-change when the active view toggle is clicked again", async () => {
    const el = await widgetWithViews();
    expect(el.activeViewId).to.equal("chart");
    let changeCount = 0;
    let requestCount = 0;
    el.addEventListener("lr-widget-view-change", () => changeCount++);
    el.addEventListener("lr-widget-view-change-request", () => requestCount++);
    setTimeout(() => toggleFor(el, "chart").click());
    const ev = await oneEvent(el, "lr-activate");
    await el.updateComplete;
    expect(ev.detail).to.deep.equal({ value: "chart" });
    expect(el.activeViewId).to.equal("chart");
    expect(changeCount, "re-picking the active view is not a change").to.equal(0);
    expect(requestCount, "and proposes no change either").to.equal(0);
  });

  it("emits lr-widget-view-change before lr-activate for a moving pick, and bubbles composed and uncancelable", async () => {
    const el = await widgetWithViews();
    const order: string[] = [];
    const flags: Array<Record<string, boolean>> = [];
    el.addEventListener("lr-widget-view-change-request", () => order.push("lr-widget-view-change-request"));
    el.addEventListener("lr-widget-view-change", () => order.push("lr-widget-view-change"));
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
      toggleFor(el, "table").click();
      await el.updateComplete;
    } finally {
      document.removeEventListener("lr-activate", documentListener);
    }
    expect(el.activeViewId).to.equal("table");
    expect(order).to.deep.equal([
      "lr-widget-view-change-request",
      "lr-widget-view-change",
      "lr-activate",
    ]);
    expect(flags).to.deep.equal([
      { bubbles: true, cancelable: false, composed: true },
    ]);
  });

  it("stays silent for a vetoed pick and for a programmatic activeViewId assignment", async () => {
    const el = await widgetWithViews();
    let activateCount = 0;
    el.addEventListener("lr-activate", () => activateCount++);
    el.addEventListener("lr-widget-view-change-request", (e) => e.preventDefault());
    toggleFor(el, "table").click();
    await el.updateComplete;
    expect(el.activeViewId, "the veto held").to.equal("chart");
    expect(activateCount, "a vetoed pick activates nothing").to.equal(0);

    el.activeViewId = "table";
    await el.updateComplete;
    expect(el.activeViewId, "the assignment still lands").to.equal("table");
    expect(
      activateCount,
      "a host writing `activeViewId` is not a user activation"
    ).to.equal(0);
  });
});

describe("scrollable body", () => {
  it("is a named keyboard stop only while slotted content overflows the capped body", async () => {
    const el = await fixture<LyraWidget>(html`
      <lr-widget label="Revenue" style="display:block; block-size:8rem">
        <p style="margin:0; block-size:1rem">short</p>
      </lr-widget>
    `);
    const body = el.shadowRoot!.querySelector<HTMLElement>('[part="body"]')!;
    const content = el.querySelector("p")!;
    expect(body.hasAttribute("tabindex")).to.equal(false);
    content.style.blockSize = "30rem";
    await waitUntil(() => body.getAttribute("tabindex") === "0", "overflow adds the stop");
    expect([body.getAttribute("role"), body.getAttribute("aria-label")]).to.deep.equal(["region", "Revenue"]);
    await expect(el).to.be.accessible();
    await focusByKeyboard(body);
    content.style.blockSize = "1rem";
    await waitUntil(() => body.getAttribute("tabindex") === "-1", "a focused body keeps focus once it fits");
    expect(body.hasAttribute("role")).to.equal(false);
    expect(el.shadowRoot!.activeElement === body).to.equal(true);
    el.remove();
    expect(body.hasAttribute("tabindex")).to.equal(false);
  });
});

describe('heading level', () => {
  it('opts the visible title into the heading outline with its existing typography', async () => {
    const widget = await fixture<LyraWidget>(html`
      <lr-widget label="Energy production" sublabel="This month" expandable>Monthly totals</lr-widget>
    `);
    const root = widget.shadowRoot!;
    const title = root.querySelector('[part="label"]')!;
    const sublabel = root.querySelector('[part="sublabel"]')!;
    const font = getComputedStyle(title).font;
    expect(widget.headingLevel).to.equal(null);
    expect(title.getAttribute('role')).to.equal(null);

    widget.setAttribute('heading-level', '2');
    await widget.updateComplete;
    expect(widget.headingLevel).to.equal('2');
    expect([title.getAttribute('role'), title.getAttribute('aria-level')]).to.deep.equal(['heading', '2']);
    expect(title.getAttribute('title')).to.equal('Energy production');
    expect(getComputedStyle(title).font).to.equal(font);
    expect(sublabel.getAttribute('role')).to.equal(null);

    widget.fullscreen = true;
    await widget.updateComplete;
    expect(root.querySelector('[role="dialog"]')?.getAttribute('aria-label')).to.equal('Energy production');
    expect(title.getAttribute('aria-level')).to.equal('2');

    widget.headingLevel = 'none';
    await widget.updateComplete;
    expect([title.getAttribute('role'), title.getAttribute('aria-level')]).to.deep.equal([null, null]);
    widget.removeAttribute('heading-level');
    await widget.updateComplete;
    expect(widget.headingLevel).to.equal(null);
    expect(title.getAttribute('role')).to.equal(null);
  });

  it('heads rich label content and preserves a replacement heading’s own level', async () => {
    const widget = await fixture<LyraWidget>(html`
      <lr-widget heading-level="2" expandable>
        <span slot="label">Energy <strong>production</strong></span>
      </lr-widget>
    `);
    const root = widget.shadowRoot!;
    const title = root.querySelector('[part="label"]')!;
    await waitUntil(() => title.getAttribute('role') === 'heading');
    expect(title.getAttribute('aria-level')).to.equal('2');
    widget.fullscreen = true;
    await widget.updateComplete;
    expect(root.querySelector('[role="dialog"]')?.getAttribute('aria-label')).to.equal('Energy production');

    const heading = document.createElement('h3');
    heading.slot = 'label';
    heading.textContent = 'Output by source';
    widget.firstElementChild!.replaceWith(heading);
    await waitUntil(() => title.getAttribute('role') === null);
    expect(title.getAttribute('aria-level')).to.equal(null);
    expect(title.querySelector('slot')?.assignedElements().map((element) => element.localName))
      .to.deep.equal(['h3']);
    expect(root.querySelector('[role="dialog"]')?.getAttribute('aria-label')).to.equal('Output by source');
  });

  it('omits heading semantics when the label is empty', async () => {
    const widget = await fixture<LyraWidget>(html`
      <lr-widget heading-level="2" sublabel="This month">Energy production</lr-widget>
    `);
    expect(widget.shadowRoot!.querySelectorAll('[role="heading"]')).to.have.length(0);
  });
});

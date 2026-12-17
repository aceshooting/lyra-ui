import '../../lr-button.js';
import { expectStaleAttribute } from '../../../../test/expected-stale-attributes.js';
import { fixture, expect, oneEvent, html, waitUntil } from '@open-wc/testing';
import '../../lr-widget.js';
import '../../lr-switch.js';
import type { LyraWidget } from '../../lr-widget.js';
import { registerLyraLocale } from '../../../internal/localization.js';
import { resetMouse, sendMouse } from '../../../../test/wtr-mouse.js';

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

describe("start slot", () => {
  it("renders a leading icon from the start slot", async () => {
    const el = (await fixture(
      html`<lr-widget label="Load"
        ><svg slot="start" width="16" height="16"></svg>content</lr-widget
      >`
    )) as LyraWidget;
    const iconSlot = el.shadowRoot!.querySelector(
      'slot[name="start"]'
    ) as HTMLSlotElement;
    expect(iconSlot.assignedElements().length).to.equal(1);
  });

  it("no longer projects the removed icon slot", async () => {
    const el = (await fixture(
      html`<lr-widget label="Load"
        ><svg id="removed-icon-slot" slot="icon" width="16" height="16"></svg>content</lr-widget
      >`
    )) as LyraWidget;
    expect(el.shadowRoot!.querySelectorAll('slot[name="icon"]').length).to.equal(0);
    expect(
      el.shadowRoot!.querySelector<HTMLSlotElement>('slot[name="start"]')!.assignedElements().length
    ).to.equal(0);
    expect((el.querySelector("#removed-icon-slot") as HTMLElement).assignedSlot === null).to.equal(true);
  });

  it("keeps nested interactive title-icon content visible but inert", async () => {
    const root = await fixture<HTMLElement>(html`
      <div>
        <button id="outside-widget-title-icon" type="button">Outside</button>
        <lr-widget label="Load">
          <a
            id="nested-widget-title-icon"
            slot="start"
            href="#nested-widget-title-icon"
          >
            Decorative title icon
          </a>
          content
        </lr-widget>
      </div>
    `);
    const el = root.querySelector<LyraWidget>("lr-widget")!;
    const outside = root.querySelector<HTMLButtonElement>(
      "#outside-widget-title-icon"
    )!;
    const nested = root.querySelector<HTMLAnchorElement>(
      "#nested-widget-title-icon"
    )!;
    const slot =
      el.shadowRoot!.querySelector<HTMLSlotElement>('slot[name="start"]')!;

    expect(
      slot.closest<HTMLElement>("[inert]")?.getAttribute("aria-hidden")
    ).to.equal("true");
    expect(nested.getBoundingClientRect().width).to.be.greaterThan(0);
    outside.focus();
    nested.focus();
    expect(document.activeElement?.id).to.equal(outside.id);
    await expect(el).to.be.accessible();
  });
});

describe("collapse-icon slot override", () => {
  it("renders the default chevron icon when nothing is slotted (unchanged)", async () => {
    const el = (await fixture(
      html`<lr-widget label="x" collapsible>content</lr-widget>`
    )) as LyraWidget;
    const btn = el.shadowRoot!.querySelector(
      '[part="collapse-button"]'
    ) as HTMLButtonElement;
    const slot = btn.querySelector(
      'slot[name="collapse-icon"]'
    ) as HTMLSlotElement;
    expect(slot.assignedElements().length).to.equal(0);
    expect(slot.querySelector("svg") != null).to.equal(true);
  });

  it("renders a custom icon slotted into collapse-icon instead of the default chevron", async () => {
    const el = (await fixture(html`
      <lr-widget label="x" collapsible>
        <svg slot="collapse-icon" class="my-collapse-icon"></svg>
        content
      </lr-widget>
    `)) as LyraWidget;
    const btn = el.shadowRoot!.querySelector(
      '[part="collapse-button"]'
    ) as HTMLButtonElement;
    const slot = btn.querySelector(
      'slot[name="collapse-icon"]'
    ) as HTMLSlotElement;
    const assigned = slot.assignedElements({ flatten: true });
    expect(assigned.length).to.equal(1);
    expect((assigned[0] as HTMLElement).classList.contains("my-collapse-icon"))
      .to.be.true;
  });
});

describe("fullscreen-icon slot override", () => {
  it("renders the default expand/close icon when nothing is slotted (unchanged)", async () => {
    const el = (await fixture(
      html`<lr-widget label="x" expandable>content</lr-widget>`
    )) as LyraWidget;
    const btn = el.shadowRoot!.querySelector(
      '[part="fullscreen-button"]'
    ) as HTMLButtonElement;
    const slot = btn.querySelector(
      'slot[name="fullscreen-icon"]'
    ) as HTMLSlotElement;
    expect(slot.assignedElements().length).to.equal(0);
    expect(slot.querySelector("svg") != null).to.equal(true);
  });

  it("renders a custom icon slotted into fullscreen-icon instead of the default expand/close glyph", async () => {
    const el = (await fixture(html`
      <lr-widget label="x" expandable>
        <svg slot="fullscreen-icon" class="my-fullscreen-icon"></svg>
        content
      </lr-widget>
    `)) as LyraWidget;
    const btn = el.shadowRoot!.querySelector(
      '[part="fullscreen-button"]'
    ) as HTMLButtonElement;
    const slot = btn.querySelector(
      'slot[name="fullscreen-icon"]'
    ) as HTMLSlotElement;
    const assigned = slot.assignedElements({ flatten: true });
    expect(assigned.length).to.equal(1);
    expect(
      (assigned[0] as HTMLElement).classList.contains("my-fullscreen-icon")
    ).to.be.true;

    btn.click();
    await el.updateComplete;
    // Still overridden after the fullscreen state flips (which changes which
    // default icon *would* have rendered between expand/close).
    const slotAfter = btn.querySelector(
      'slot[name="fullscreen-icon"]'
    ) as HTMLSlotElement;
    expect(slotAfter.assignedElements({ flatten: true }).length).to.equal(1);
  });
});

describe("decorative icon slot isolation", () => {
  it("keeps interactive icon overrides inert and pointer-transparent", async () => {
    const root = await fixture(html`
      <div>
        <button id="outside-widget-icon" type="button">Outside</button>
        <lr-widget label="Panel" collapsible expandable>
          <button
            id="collapse-widget-glyph"
            slot="collapse-icon"
            type="button"
            aria-label="Custom collapse glyph"
          >
            C
          </button>
          <a
            id="fullscreen-widget-glyph"
            slot="fullscreen-icon"
            href="#widget-icon"
            >F</a
          >
          content
        </lr-widget>
      </div>
    `);
    const el = root.querySelector("lr-widget") as LyraWidget;
    const outside = root.querySelector(
      "#outside-widget-icon"
    ) as HTMLButtonElement;
    const collapseGlyph = root.querySelector(
      "#collapse-widget-glyph"
    ) as HTMLButtonElement;
    const fullscreenGlyph = root.querySelector(
      "#fullscreen-widget-glyph"
    ) as HTMLAnchorElement;

    for (const name of ["collapse-icon", "fullscreen-icon"]) {
      const slot = el.shadowRoot!.querySelector(
        `slot[name="${name}"]`
      ) as HTMLSlotElement;
      expect(
        slot.closest<HTMLElement>("[inert]")?.getAttribute("aria-hidden"),
        `${name} is decorative visual chrome`
      ).to.equal("true");
    }

    for (const glyph of [collapseGlyph, fullscreenGlyph]) {
      outside.focus();
      glyph.focus();
      expect(document.activeElement?.id).to.equal("outside-widget-icon");
    }

    let collapseGlyphClicks = 0;
    let fullscreenGlyphClicks = 0;
    collapseGlyph.addEventListener("click", () => collapseGlyphClicks++);
    fullscreenGlyph.addEventListener("click", () => fullscreenGlyphClicks++);
    const clickCenter = async (target: HTMLElement): Promise<void> => {
      const rect = target.getBoundingClientRect();
      await sendMouse({
        type: "click",
        position: [
          Math.round(rect.left + rect.width / 2),
          Math.round(rect.top + rect.height / 2),
        ],
      });
    };

    await expect(el).to.be.accessible();
    try {
      await resetMouse();
      await clickCenter(collapseGlyph);
      await el.updateComplete;
      expect(collapseGlyphClicks).to.equal(0);
      expect(el.collapsed).to.be.true;
      await expect(el).to.be.accessible();

      await clickCenter(fullscreenGlyph);
      await el.updateComplete;
      expect(fullscreenGlyphClicks).to.equal(0);
      expect(el.fullscreen).to.be.true;
      await expect(el).to.be.accessible();
    } finally {
      await resetMouse();
    }
  });
});

describe("rich label/sublabel", () => {
  it("lets the label slot override the label attribute instead of concatenating both", async () => {
    const el = (await fixture(
      html`<lr-widget label="attr"
        ><span slot="label">rich</span>content</lr-widget
      >`
    )) as LyraWidget;
    const slot = el.shadowRoot!.querySelector(
      'slot[name="label"]'
    ) as HTMLSlotElement;
    const assigned = slot.assignedElements({ flatten: true });
    expect(assigned.length).to.equal(1);
    expect(assigned[0]!.textContent).to.equal("rich");
  });

  it("renders label/sublabel as plain strings when no slot content is provided (unchanged default)", async () => {
    const el = (await fixture(
      html`<lr-widget label="Load" sublabel="Last 7 days">content</lr-widget>`
    )) as LyraWidget;
    expect(
      el.shadowRoot!.querySelector('[part="label"]')!.textContent
    ).to.equal("Load");
    expect(
      el.shadowRoot!.querySelector('[part="sublabel"]')!.textContent
    ).to.equal("Last 7 days");
  });

  it('detects a slot="label" child appended after connect even when label/sublabel start empty', async () => {
    // Regression: [part="label"]/[part="sublabel"] must always render their
    // <slot> (hidden via CSS, like [part="actions"]) so a slotchange fired by
    // a later-appended slotted child can still be observed -- when the wrapper
    // itself was conditionally omitted from the template, no <slot> ever
    // existed in the shadow DOM for a runtime-added child to trigger.
    const el = (await fixture(
      html`<lr-widget>content</lr-widget>`
    )) as LyraWidget;
    const labelPart = el.shadowRoot!.querySelector(
      '[part="label"]'
    ) as HTMLElement;
    const sublabelPart = el.shadowRoot!.querySelector(
      '[part="sublabel"]'
    ) as HTMLElement;
    expect(labelPart.hasAttribute("hidden")).to.be.true;
    expect(sublabelPart.hasAttribute("hidden")).to.be.true;

    const labelSlot = el.shadowRoot!.querySelector(
      'slot[name="label"]'
    ) as HTMLSlotElement;
    const span = document.createElement("span");
    span.slot = "label";
    span.textContent = "Runtime label";
    el.appendChild(span);
    // A real slotchange bubbles; the presence controller listens once on the render root.
    labelSlot.dispatchEvent(new Event("slotchange", { bubbles: true }));
    await el.updateComplete;
    // The presence reconcile runs in a microtask and schedules the corrective update.
    await el.updateComplete;

    expect(labelPart.hasAttribute("hidden")).to.be.false;
    const assigned = labelSlot.assignedElements({ flatten: true });
    expect(assigned.length).to.equal(1);
    expect(assigned[0]!.textContent).to.equal("Runtime label");
  });

  it("updates the fullscreen dialog name when text inside the assigned label mutates", async () => {
    const el = (await fixture(html`
      <lr-widget expandable
        ><span slot="label">Original</span>content</lr-widget
      >
    `)) as LyraWidget;
    (
      el.shadowRoot!.querySelector(
        '[part="fullscreen-button"]'
      ) as HTMLButtonElement
    ).click();
    await el.updateComplete;
    const base = el.shadowRoot!.querySelector('[part="base"]') as HTMLElement;
    expect(base.getAttribute("aria-label")).to.equal("Original");

    (el.querySelector('[slot="label"]') as HTMLElement).textContent =
      "Updated title";
    await waitUntil(
      () => base.getAttribute("aria-label") === "Updated title",
      "the slotted label observer renames the dialog"
    );
    await el.updateComplete;
    expect(base.getAttribute("aria-label")).to.equal("Updated title");
  });

  it("recreates its slotted-label observer in the adopted owner realm", async () => {
    const el = (await fixture(html`
      <lr-widget expandable
        ><span slot="label">Owner label</span>content</lr-widget
      >
    `)) as LyraWidget;
    await el.updateComplete;
    el.remove();
    const iframe = document.createElement("iframe");
    document.body.append(iframe);
    const frameDocument = iframe.contentDocument;
    const frameWindow = iframe.contentWindow;
    if (!frameDocument || !frameWindow) {
      iframe.remove();
      throw new Error("The iframe realm was unavailable.");
    }
    const originalMutationObserver = frameWindow.MutationObserver;
    let labelObservations = 0;
    let labelDisconnects = 0;
    class OwnerMutationObserver implements MutationObserver {
      private observesLabel = false;
      constructor(_callback: MutationCallback) {}
      observe(target: Node, options?: MutationObserverInit): void {
        if (target === el && options?.subtree && options.characterData) {
          this.observesLabel = true;
          labelObservations += 1;
        }
      }
      takeRecords(): MutationRecord[] {
        return [];
      }
      disconnect(): void {
        if (this.observesLabel) labelDisconnects += 1;
      }
    }
    frameWindow.MutationObserver = OwnerMutationObserver;

    try {
      frameDocument.body.append(frameDocument.adoptNode(el));
      await el.updateComplete;
      await Promise.resolve();
      expect(
        labelObservations,
        "the destination window observes the assigned label subtree"
      ).to.be.greaterThan(0);
      document.adoptNode(el);
      expect(
        labelDisconnects,
        "adoption disconnects the old owner observer"
      ).to.be.greaterThan(0);
    } finally {
      frameWindow.MutationObserver = originalMutationObserver;
      if (el.ownerDocument !== document) document.adoptNode(el);
      el.remove();
      iframe.remove();
    }
  });

  it("updates the fullscreen dialog name after a connected cross-document move", async () => {
    const el = (await fixture(html`
      <lr-widget expandable fullscreen
        ><span slot="label">Owner label</span>content</lr-widget
      >
    `)) as LyraWidget;
    await el.updateComplete;
    const base = el.shadowRoot!.querySelector('[part="base"]') as HTMLElement;
    expect(base.getAttribute("aria-label")).to.equal("Owner label");
    expect(Boolean(el.shadowRoot!.querySelector('[data-native-modal-carrier]'))).to.equal(false);

    const label = el.querySelector('[slot="label"]')!;
    const iframe = document.createElement("iframe");
    document.body.append(iframe);
    const frameDocument = iframe.contentDocument;
    if (!frameDocument) {
      iframe.remove();
      throw new Error("The iframe document was unavailable.");
    }

    try {
      frameDocument.body.append(el);
      await el.updateComplete;
      label.textContent = "Updated owner label";
      await waitUntil(
        () => base.getAttribute("aria-label") === "Updated owner label",
        "the adopted fullscreen label was not reflected in the dialog name"
      );
    } finally {
      if (el.ownerDocument !== document) document.adoptNode(el);
      el.remove();
      iframe.remove();
    }
  });

  it("updates its inherited fullscreen name after a connected cross-document move", async () => {
    const locale = "qab-x-wgadopt";
    registerLyraLocale(locale, {
      widgetFullscreenPanel: "Panneau plein écran adopté",
      widgetExitFullscreen: "Quitter le plein écran",
      widgetExpandToFullscreen: "Passer en plein écran",
    });
    const el = (await fixture(html`
      <lr-widget expandable fullscreen>Content</lr-widget>
    `)) as LyraWidget;
    await el.updateComplete;
    const base = el.shadowRoot!.querySelector('[part="base"]') as HTMLElement;
    expect(base.getAttribute("aria-label")).to.equal("Fullscreen panel");

    const iframe = document.createElement("iframe");
    document.body.append(iframe);
    const frameDocument = iframe.contentDocument;
    if (!frameDocument) {
      iframe.remove();
      throw new Error("The iframe document was unavailable.");
    }

    try {
      frameDocument.body.append(el);
      await el.updateComplete;
      frameDocument.body.lang = locale;
      await waitUntil(
        () => base.getAttribute("aria-label") === "Panneau plein écran adopté",
        "the destination language did not update the rendered fullscreen name"
      );
    } finally {
      if (el.ownerDocument !== document) document.adoptNode(el);
      el.remove();
      iframe.remove();
    }
  });
});

describe("views", () => {
  it("keeps its snapshot when the same views array is rebound", async () => {
    const source = [
      { viewId: "chart", label: "Chart" },
      { viewId: "table", label: "Table" },
    ];
    const el = (await fixture(
      html`<lr-widget label="Usage" .views=${source}></lr-widget>`
    )) as LyraWidget;
    const snapshot = el.views;
    el.views = source;
    expect(el.views === snapshot).to.equal(true);
    el.views = [...source];
    expect(el.views === snapshot).to.equal(false);
  });

  it("uses viewId for view identity and activeViewId for the controlled selection", async () => {
    const el = await fixture<LyraWidget>(html`
      <lr-widget
        label="Usage"
        .views=${[
          { viewId: "chart", label: "Chart" },
          { viewId: "table", label: "Table" },
        ] as unknown as LyraWidget["views"]}
      ></lr-widget>
    `);
    await el.updateComplete;

    expect(
      el.shadowRoot!.querySelectorAll('[part="view-toggle"]')
    ).to.have.length(2);
    expect((el as unknown as { activeViewId: string }).activeViewId).to.equal(
      "chart"
    );
  });

  it("defaults to a single unnamed body slot when views is unset (unchanged today)", async () => {
    const el = (await fixture(
      html`<lr-widget label="x">content</lr-widget>`
    )) as LyraWidget;
    const bodySlot = el.shadowRoot!.querySelector(
      '[part="body"] slot:not([name])'
    ) as HTMLSlotElement;
    expect(bodySlot != null).to.equal(true);
    expect(
      bodySlot
        .assignedNodes({ flatten: true })
        .map((n) => n.textContent)
        .join("")
    ).to.include("content");
  });

  it("renders a header toggle per view and a named slot per view when views is set", async () => {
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
    const toggles = [
      ...el.shadowRoot!.querySelectorAll('[part="view-toggle"]'),
    ];
    expect(toggles).to.have.length(2);
    expect(el.shadowRoot!.querySelector('slot[name="view-chart"]')).to.exist;
    expect(el.shadowRoot!.querySelector('slot[name="view-table"]')).to.exist;
  });

  it("switches the active view on click and emits lr-widget-view-change", async () => {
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
    expect(el.activeViewId).to.equal("chart");
    const toggles = [
      ...el.shadowRoot!.querySelectorAll('[part="view-toggle"]'),
    ] as HTMLButtonElement[];
    setTimeout(() => toggles[1]!.click());
    const ev = await oneEvent(el, "lr-widget-view-change");
    expect(ev.detail).to.deep.equal({ viewId: "table" });
    expect(el.activeViewId).to.equal("table");
  });

  it("emits a cancelable lr-widget-view-change-request before lr-widget-view-change, vetoing the switch when prevented", async () => {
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
    const order: string[] = [];
    el.addEventListener("lr-widget-view-change-request", (e) => {
      order.push("lr-widget-view-change-request");
      expect((e as CustomEvent).cancelable).to.equal(true);
      expect((e as CustomEvent).detail).to.deep.equal({ viewId: "table" });
      expect(
        el.activeViewId,
        "activeViewId must still be chart while the request is pending"
      ).to.equal("chart");
      e.preventDefault();
    });
    el.addEventListener("lr-widget-view-change", () => order.push("lr-widget-view-change"));

    const toggles = [
      ...el.shadowRoot!.querySelectorAll('[part="view-toggle"]'),
    ] as HTMLButtonElement[];
    toggles[1]!.click();
    await el.updateComplete;

    expect(order).to.deep.equal(["lr-widget-view-change-request"]);
    expect(el.activeViewId).to.equal("chart");
  });

  it("repairs an invalid controlled active view without emitting a user view change", async () => {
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
    let viewChanges = 0;
    el.addEventListener("lr-widget-view-change", () => viewChanges++);

    el.activeViewId = "missing";
    await el.updateComplete;

    const toggles = [
      ...el.shadowRoot!.querySelectorAll('[part="view-toggle"]'),
    ] as HTMLButtonElement[];
    const bodies = [
      ...el.shadowRoot!.querySelectorAll('[part="body"] > div'),
    ] as HTMLElement[];
    expect(el.activeViewId).to.equal("chart");
    expect(
      toggles.map((toggle) => toggle.getAttribute("aria-pressed"))
    ).to.deep.equal(["true", "false"]);
    expect(bodies.map((body) => body.hidden)).to.deep.equal([false, true]);
    expect(viewChanges).to.equal(0);
  });

  it("keeps rendering a label-only view toggle with no aria-label (unchanged today)", async () => {
    const el = (await fixture(html`
      <lr-widget label="Usage" .views=${[{ viewId: "chart", label: "Chart" }]}>
        <div slot="view-chart">chart content</div>
      </lr-widget>
    `)) as LyraWidget;
    const toggle = el.shadowRoot!.querySelector(
      '[part="view-toggle"]'
    ) as HTMLButtonElement;
    expect(toggle.textContent?.trim()).to.equal("Chart");
    expect(toggle.hasAttribute("aria-label")).to.be.false;
  });

  it("renders an icon-only view toggle (no label) using ariaLabel as its accessible name", async () => {
    const chartIcon = html`<svg class="chart-icon"></svg>`;
    const el = (await fixture(html`
      <lr-widget
        label="Usage"
        .views=${[
          { viewId: "chart", icon: chartIcon, ariaLabel: "Chart view" },
        ]}
      >
        <div slot="view-chart">chart content</div>
      </lr-widget>
    `)) as LyraWidget;
    const toggle = el.shadowRoot!.querySelector(
      '[part="view-toggle"]'
    ) as HTMLButtonElement;
    expect(toggle.textContent?.trim()).to.equal("");
    expect(toggle.querySelector("svg.chart-icon")).to.exist;
    expect(toggle.getAttribute("aria-label")).to.equal("Chart view");
  });

  it("centers the glyph of an icon-only view toggle", async () => {
    // The regression this guards: [part="view-toggle"] set align-items but no justify-content,
    // unlike its collapse-button/fullscreen-button siblings. min-inline-size floors the pill at
    // the square icon-button size, so a glyph narrower than that floor had all its slack dumped
    // on the trailing side by the default justify-content (normal => flex-start). Measured off
    // the rendered boxes rather than the stylesheet text, which would pass even if the rule
    // never matched.
    const chartIcon = html`<svg
      class="chart-icon"
      style="display: block; inline-size: 13px; block-size: 13px"
    ></svg>`;
    const el = (await fixture(html`
      <lr-widget
        label="Usage"
        .views=${[
          { viewId: "chart", icon: chartIcon, ariaLabel: "Chart view" },
        ]}
      >
        <div slot="view-chart">chart content</div>
      </lr-widget>
    `)) as LyraWidget;
    const toggle = el.shadowRoot!.querySelector(
      '[part="view-toggle"]'
    ) as HTMLButtonElement;
    const icon = toggle.querySelector('[part="view-icon"]') as HTMLElement;
    const pill = toggle.getBoundingClientRect();
    const glyph = icon.getBoundingClientRect();
    expect(
      pill.width,
      "the pill must actually be floored wider than its glyph for this to test anything"
    ).to.be.greaterThan(glyph.width + 2);
    const offset = Math.abs(
      glyph.left + glyph.width / 2 - (pill.left + pill.width / 2)
    );
    expect(offset, `glyph is ${offset}px off the pill's centre`).to.be.at.most(
      0.5
    );
  });

  it("is accessible with an icon-only view toggle (ariaLabel supplies the accessible name)", async () => {
    const chartIcon = html`<svg class="chart-icon"></svg>`;
    const el = (await fixture(html`
      <lr-widget
        label="Usage"
        .views=${[
          { viewId: "chart", icon: chartIcon, ariaLabel: "Chart view" },
        ]}
      >
        <div slot="view-chart">chart content</div>
      </lr-widget>
    `)) as LyraWidget;
    await expect(el).to.be.accessible();
  });

  it("falls back to the view ID as a last-resort accessible name when both label and ariaLabel are omitted", async () => {
    const el = (await fixture(html`
      <lr-widget label="Usage" .views=${[{ viewId: "chart" }]}>
        <div slot="view-chart">chart content</div>
      </lr-widget>
    `)) as LyraWidget;
    const toggle = el.shadowRoot!.querySelector(
      '[part="view-toggle"]'
    ) as HTMLButtonElement;
    expect(toggle.getAttribute("aria-label")).to.equal("chart");
  });

  it("hides arbitrary view icons from the toggle accessible name", async () => {
    const el = (await fixture(html`
      <lr-widget
        label="Usage"
        .views=${[
          { viewId: "chart", label: "Chart", icon: html`decorative icon text` },
        ]}
      ></lr-widget>
    `)) as LyraWidget;
    const icon = el.shadowRoot!.querySelector(
      '[part="view-icon"]'
    ) as HTMLElement;
    expect(icon.getAttribute("aria-hidden")).to.equal("true");
    expect(icon.textContent).to.equal("decorative icon text");
  });

  it("keeps an interactive view icon inert beneath the real toggle button", async () => {
    const nestedIcon = html`<widget-test-shadow-input></widget-test-shadow-input>`;
    const el = await fixture<LyraWidget>(html`
      <lr-widget
        label="Usage"
        .views=${[{ viewId: "chart", label: "Chart", icon: nestedIcon }]}
      ></lr-widget>
    `);
    const toggle = el.shadowRoot!.querySelector<HTMLButtonElement>(
      '[part="view-toggle"]'
    )!;
    const icon = toggle.querySelector<HTMLElement>('[part="view-icon"]')!;
    const custom = icon.querySelector<HTMLElement>("widget-test-shadow-input")!;
    const nested = custom.shadowRoot!.querySelector<HTMLInputElement>("input")!;

    expect(icon.getAttribute("aria-hidden")).to.equal("true");
    expect(icon.hasAttribute("inert")).to.be.true;
    toggle.focus();
    nested.focus();
    expect(el.shadowRoot!.activeElement === toggle).to.equal(true);
    await expect(el).to.be.accessible();
  });

  it('renders a plain-string view icon, not restricted to a TemplateResult (LyraWidgetView.icon: unknown)', async () => {
    const el = (await fixture(html`
      <lr-widget
        label="Usage"
        .views=${[
          { viewId: 'chart', label: 'Chart', icon: '📊' },
        ]}
      ></lr-widget>
    `)) as LyraWidget;
    const icon = el.shadowRoot!.querySelector('[part="view-icon"]') as HTMLElement;
    expect(icon.textContent).to.equal('📊');
    expect(icon.getAttribute('aria-hidden')).to.equal('true');
  });

  it("applies a first-occurrence policy to duplicate view IDs", async () => {
    const el = (await fixture(html`
      <lr-widget
        label="Usage"
        .views=${[
          { viewId: "same", label: "First" },
          { viewId: "same", label: "Duplicate" },
          { viewId: "other", label: "Other" },
        ]}
      ></lr-widget>
    `)) as LyraWidget;
    const toggles = [
      ...el.shadowRoot!.querySelectorAll('[part="view-toggle"]'),
    ] as HTMLButtonElement[];
    expect(toggles).to.have.length(2);
    expect(toggles.map((toggle) => toggle.textContent?.trim())).to.deep.equal([
      "First",
      "Other",
    ]);
    expect(
      toggles.filter((toggle) => toggle.getAttribute("aria-pressed") === "true")
    ).to.have.length(1);
  });

  it("keys view controls and panels by validated view ID and repairs focus only when that view ID disappears", async () => {
    const el = await fixture<LyraWidget>(html`
      <lr-widget
        label="Usage"
        .views=${[
          { viewId: "a", label: "A" },
          { viewId: "b", label: "B" },
          { viewId: "c", label: "C" },
        ]}
      ></lr-widget>
    `);
    el.activeViewId = "b";
    await el.updateComplete;
    const beforeToggle = el.shadowRoot!.querySelector<HTMLButtonElement>(
      '[part="view-toggle"][data-view-id="b"]'
    )!;
    const beforePanel = el.shadowRoot!.querySelector<HTMLElement>(
      '[part="body"] > [data-view-id="b"]'
    )!;
    beforeToggle.focus();

    el.views = [
      { viewId: "b", label: "B" },
      { viewId: "c", label: "C" },
    ];
    await el.updateComplete;
    expect(
      el.shadowRoot!.querySelector('[part="view-toggle"][data-view-id="b"]') ===
        beforeToggle
    ).to.equal(true);
    expect(
      el.shadowRoot!.querySelector('[part="body"] > [data-view-id="b"]') ===
        beforePanel
    ).to.equal(true);
    expect(el.shadowRoot!.activeElement === beforeToggle).to.equal(true);

    const pending = oneEvent(el, "lr-widget-view-change");
    el.views = [{ viewId: "c", label: "C" }];
    const event = await pending;
    expect(el.activeViewId).to.equal("c");
    expect(event.detail.viewId).to.equal("c");
    expect(
      el.shadowRoot!.activeElement ===
        el.shadowRoot!.querySelector('[part="view-toggle"][data-view-id="c"]')
    ).to.equal(true);
  });

  it("rejects malformed, empty, whitespace and hostile view records without rejecting updates", async () => {
    const hostile = Object.defineProperty({}, "viewId", {
      get(): never {
        throw new Error("hostile viewId");
      },
    });
    const el = await fixture<LyraWidget>(
      html`<lr-widget label="Usage"></lr-widget>`
    );
    el.views = [
      null,
      { viewId: "" },
      { viewId: " spaced " },
      hostile,
      { viewId: "valid", label: "Valid" },
    ] as unknown as readonly import("../../lr-widget.js").LyraWidgetView[];
    await el.updateComplete;
    const toggles = el.shadowRoot!.querySelectorAll('[part="view-toggle"]');
    expect(toggles.length).to.equal(1);
    expect(toggles[0]?.getAttribute("data-view-id")).to.equal("valid");
  });
});

describe("the retired compact attribute and size", () => {
  it("uses size in either attribute order with the removed compact spelling", async () => {
    const sizes: string[] = [];
    for (const markup of [
      html`<lr-widget compact size="l"><p>Body</p></lr-widget>`,
      html`<lr-widget size="l" compact><p>Body</p></lr-widget>`,
    ]) {
      const el = (await fixture(markup)) as LyraWidget;
      sizes.push(el.size);
    }
    expect(sizes).to.deep.equal(["l", "l"]);
  });

  it("ignores compact attribute changes after the first render", async () => {
    const el = (await fixture(
      html`<lr-widget compact><p>Body</p></lr-widget>`
    )) as LyraWidget;
    expect(el.size).to.equal("m");
    el.removeAttribute("compact");
    await el.updateComplete;
    expect(el.size).to.equal("m");
    expect(el.getAttribute("size")).to.not.equal("s");
    el.setAttribute("compact", "");
    await el.updateComplete;
    expect(el.size).to.equal("m");
  });
});

describe("backdrop-inset", () => {
  it("keeps the default backdrop viewport-filling when the panel is inset", async () => {
    const el = (await fixture(
      html`<lr-widget
        expandable
        fullscreen-inset="0px 0px 0px 240px"
        fullscreen
      ></lr-widget>`
    )) as LyraWidget;
    await el.updateComplete;
    const backdrop = el.shadowRoot!.querySelector(
      '[part="backdrop"]'
    ) as HTMLElement;
    const base = el.shadowRoot!.querySelector('[part="base"]') as HTMLElement;
    expect(getComputedStyle(backdrop).inset).to.equal("0px");
    expect(getComputedStyle(base).inset).to.equal("0px 0px 0px 240px");
  });

  it("decouples backdrop inset from fullscreen-inset when backdrop-inset is set", async () => {
    const el = (await fixture(
      html`<lr-widget
        expandable
        fullscreen-inset="0px 0px 0px 240px"
        backdrop-inset="0px"
        fullscreen
      ></lr-widget>`
    )) as LyraWidget;
    await el.updateComplete;
    const backdrop = el.shadowRoot!.querySelector(
      '[part="backdrop"]'
    ) as HTMLElement;
    const base = el.shadowRoot!.querySelector('[part="base"]') as HTMLElement;
    expect(getComputedStyle(backdrop).inset).to.not.equal(
      getComputedStyle(base).inset
    );
  });
});

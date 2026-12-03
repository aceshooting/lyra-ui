import '../../lr-button.js';
import { expectOutlineInsideClip } from '../../../../test/focus-outline.js';
import { twoFrames as nextFrames } from '../../../../test/frames.js';
import { resolvedInShadow } from '../../../../test/shadow-style.js';
import { expectStaleAttribute } from '../../../../test/expected-stale-attributes.js';
import {
  fixture,
  expect,
  oneEvent,
  html,
  waitUntil,
} from "@open-wc/testing";
import "../../lr-widget.js";
import '../../lr-switch.js';
import type { LyraWidget } from "../../lr-widget.js";
import { registerLyraLocale } from "../../../internal/localization.js";
import { hoverUntilMatched, resetMouse, sendMouse } from "../../../../test/wtr-mouse.js";
import { focusByKeyboard } from "../../../../test/wtr-focus.js";
import { sendKeys } from '@web/test-runner-commands';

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

it("validates fullscreen and backdrop inset values before assigning them", async () => {
  const el = await fixture<LyraWidget>(
    html`<lr-widget fullscreen></lr-widget>`
  );
  el.fullscreenInset = "1rem;position:fixed";
  el.backdropInset = 'url("data:image/svg+xml,<svg/>")';
  await el.updateComplete;
  const base = el.shadowRoot!.querySelector('[part="base"]') as HTMLElement;
  const backdrop = el.shadowRoot!.querySelector(
    '[part="backdrop"]'
  ) as HTMLElement;
  expect(base.style.position).to.equal("");
  expect(base.style.getPropertyValue("--lr-widget-fullscreen-inset")).to.equal(
    ""
  );
  expect(backdrop.style.backgroundImage).to.equal("");
  expect(
    backdrop.style.getPropertyValue("--lr-widget-backdrop-inset")
  ).to.equal("");

  el.fullscreenInset = "var(--lr-space-l) 0";
  el.backdropInset = "";
  await el.updateComplete;
  expect(base.style.getPropertyValue("--lr-widget-fullscreen-inset")).to.equal(
    "var(--lr-space-l) 0"
  );
  expect(
    backdrop.style.getPropertyValue("--lr-widget-backdrop-inset")
  ).to.equal("");
  expect(getComputedStyle(backdrop).inset).to.equal("0px");
});

it("renders label and sublabel in the header", async () => {
  const el = (await fixture(
    html`<lr-widget label="Load profile" sublabel="Last 7 days"
      >content</lr-widget
    >`
  )) as LyraWidget;
  expect(el.shadowRoot!.querySelector('[part="label"]')!.textContent).to.equal(
    "Load profile"
  );
  expect(
    el.shadowRoot!.querySelector('[part="sublabel"]')!.textContent
  ).to.equal("Last 7 days");
});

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

it('inherits a 20px host font at collapse and fullscreen controls and their 1em glyphs', async () => {
  const el = (await fixture(html`
    <lr-widget label="Typography" collapsible expandable style="font-size: 20px"
      >content</lr-widget
    >
  `)) as LyraWidget;

  for (const part of ['collapse-button', 'fullscreen-button']) {
    const control = el.shadowRoot!.querySelector(
      `[part="${part}"]`
    ) as HTMLButtonElement;
    const glyph = control.querySelector('svg') as SVGElement;

    expect(getComputedStyle(control).fontSize, `${part} inherits the host font`).to.equal(
      '20px'
    );
    expect(getComputedStyle(glyph).width, `${part} 1em glyph width`).to.equal('20px');
    expect(getComputedStyle(glyph).height, `${part} 1em glyph height`).to.equal('20px');
  }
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

it("keeps a constrained header fixed while the body owns deep-content scrolling", async () => {
  const el = await fixture<LyraWidget>(html`
    <lr-widget
      label="Scrollable"
      style="display:block; inline-size:320px; block-size:160px;"
    >
      <button style="display:block; margin-block-start:900px;">
        Deep action
      </button>
    </lr-widget>
  `);
  const base = el.shadowRoot!.querySelector<HTMLElement>('[part="base"]')!;
  const header = el.shadowRoot!.querySelector<HTMLElement>('[part="header"]')!;
  const body = el.shadowRoot!.querySelector<HTMLElement>('[part="body"]')!;
  expect(body.scrollHeight).to.be.greaterThan(body.clientHeight);
  expect(getComputedStyle(body).overflowY).to.equal("auto");
  const headerTop = header.getBoundingClientRect().top;
  body.scrollTop = body.scrollHeight;
  body.dispatchEvent(new Event("scroll"));
  expect(header.getBoundingClientRect().top).to.equal(headerTop);
  expect(base.scrollTop).to.equal(0);
});

it("contains long view labels in a narrow header and floors toggles at the shared hit size", async () => {
  const el = (await fixture(html`
    <lr-widget
      style="inline-size: 320px"
      label="Usage"
      .views=${[
        {
          viewId: "long",
          label:
            "AnExtremelyLongUnbrokenLocalizedViewLabelThatMustRemainContained",
        },
      ]}
    ></lr-widget>
  `)) as LyraWidget;
  const header = el.shadowRoot!.querySelector('[part="header"]') as HTMLElement;
  const toggle = el.shadowRoot!.querySelector(
    '[part="view-toggle"]'
  ) as HTMLButtonElement;
  expect(header.scrollWidth).to.be.at.most(header.clientWidth + 1);
  expect(toggle.getBoundingClientRect().height).to.be.at.least(36);
});

it("contains unbroken title, view-label, and action content at an exact 320px allocation in LTR and RTL", async () => {
  const longTitle =
    "AnExtremelyLongUnbrokenLocalizedWidgetTitleThatMustRemainContained".repeat(
      4
    );
  const longView =
    "AnExtremelyLongUnbrokenLocalizedViewLabelThatMustRemainContained".repeat(
      4
    );
  const longAction =
    "AnExtremelyLongUnbrokenHeaderActionLabelThatMustRemainScrollable".repeat(
      4
    );

  for (const direction of ["ltr", "rtl"] as const) {
    const wrapper = await fixture<HTMLElement>(html`
      <div dir=${direction} style="inline-size: 320px; max-inline-size: 100%;">
        <lr-widget
          style="inline-size: 100%;"
          label=${longTitle}
          collapsible
          expandable
          .views=${[{ viewId: "long", label: longView }]}
        >
          <button slot="actions" style="white-space: nowrap;">
            ${longAction}
          </button>
          Panel body.
        </lr-widget>
      </div>
    `);
    const widget = wrapper.querySelector("lr-widget") as LyraWidget;
    await widget.updateComplete;
    const header = widget.shadowRoot!.querySelector(
      '[part="header"]'
    ) as HTMLElement;
    const label = widget.shadowRoot!.querySelector(
      '[part="label"]'
    ) as HTMLElement;
    const actions = widget.shadowRoot!.querySelector(
      '[part="actions"]'
    ) as HTMLElement;
    const viewLabel = widget.shadowRoot!.querySelector(
      '[part="view-label"]'
    ) as HTMLElement;
    const headerBounds = header.getBoundingClientRect();
    const controls = [
      widget.shadowRoot!.querySelector(
        '[part="collapse-button"]'
      ) as HTMLButtonElement,
      widget.shadowRoot!.querySelector(
        '[part="fullscreen-button"]'
      ) as HTMLButtonElement,
      widget.shadowRoot!.querySelector(
        '[part="view-toggle"]'
      ) as HTMLButtonElement,
    ];

    expect(
      Math.round(widget.getBoundingClientRect().width),
      `${direction} widget width`
    ).to.equal(320);
    expect(
      header.scrollWidth,
      `${direction} header horizontal overflow`
    ).to.be.at.most(header.clientWidth + 1);
    expect(label.scrollWidth, `${direction} title clipping`).to.be.greaterThan(
      label.clientWidth
    );
    expect(
      viewLabel.scrollWidth,
      `${direction} view label clipping`
    ).to.be.greaterThan(viewLabel.clientWidth);
    expect(
      actions.scrollWidth,
      `${direction} action-strip scroll boundary`
    ).to.be.greaterThan(actions.clientWidth);
    for (const control of controls) {
      const bounds = control.getBoundingClientRect();
      expect(bounds.left, `${direction} control start`).to.be.at.least(
        headerBounds.left - 1
      );
      expect(bounds.right, `${direction} control end`).to.be.at.most(
        headerBounds.right + 1
      );
      expect(bounds.height, `${direction} control hit area`).to.be.at.least(36);
    }
  }
});

it('keeps a labeled slotted switch fully usable in narrow headers in LTR and RTL', async () => {
  for (const direction of ['ltr', 'rtl'] as const) {
    const root = await fixture<HTMLElement>(html`
      <div dir=${direction}>
        <lr-switch>Show details</lr-switch>
        <lr-widget label="Account overview" collapsible expandable
          style="inline-size: 320px;"
        >
          <lr-switch slot="actions">Show details</lr-switch>
          Panel body.
        </lr-widget>
        <lr-widget label="Account overview" collapsible expandable
          style="inline-size: 640px;"
        >
          <lr-switch slot="actions">Show details</lr-switch>
          Panel body.
        </lr-widget>
      </div>
    `);
    const intrinsic = root.querySelector('lr-switch') as HTMLElement;
    const [narrow, wide] = [...root.querySelectorAll<LyraWidget>('lr-widget')];
    const header = narrow!.shadowRoot!.querySelector('[part="header"]') as HTMLElement;
    const actions = narrow!.shadowRoot!.querySelector('[part="actions"]') as HTMLElement;
    const control = narrow!.querySelector('lr-switch[slot="actions"]') as HTMLElement & {
      checked: boolean;
    };
    const label = control.shadowRoot!.querySelector('[part="label"]') as HTMLElement;
    const wideHeader = wide!.shadowRoot!.querySelector('[part="header"]') as HTMLElement;
    const wideActions = wide!.shadowRoot!.querySelector('[part="actions"]') as HTMLElement;
    const controlBounds = control.getBoundingClientRect();
    const actionsBounds = actions.getBoundingClientRect();

    expect(controlBounds.width, `${direction} keeps the switch intrinsic width`).to.be.at.least(
      intrinsic.getBoundingClientRect().width - 1
    );
    expect(actionsBounds.width, `${direction} exposes the full switch`).to.be.at.least(
      controlBounds.width - 1
    );
    expect(actions.scrollWidth, `${direction} needs no action scroll for one switch`).to.be.at.most(
      actions.clientWidth + 1
    );
    expect(label.getBoundingClientRect().height, `${direction} label remains one line`).to.be.at.most(
      parseFloat(getComputedStyle(label).fontSize) * 2
    );
    expect(header.scrollWidth, `${direction} header stays contained`).to.be.at.most(
      header.clientWidth + 1
    );
    expect(wideHeader.getBoundingClientRect().height, `${direction} wide header stays one row`).to.be.lessThan(
      header.getBoundingClientRect().height
    );
    expect(wideActions.scrollWidth, `${direction} wide actions need no scroll`).to.be.at.most(
      wideActions.clientWidth + 1
    );

    await focusByKeyboard(control);
    await sendKeys({ press: 'Space' });
    expect(control.checked, `${direction} switch remains keyboard operable`).to.equal(true);
  }
});

it("stretches the panel base to each CSS grid allocation", async () => {
  const grid = await fixture(html`
    <div
      style="display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); grid-template-rows: 12rem 16rem; inline-size: 24rem; gap: 1rem;"
    >
      <lr-widget label="Summary">Short body.</lr-widget>
      <lr-widget label="Details">Another short body.</lr-widget>
      <lr-widget label="Activity">Third short body.</lr-widget>
      <lr-widget label="Notes">Fourth short body.</lr-widget>
    </div>
  `);
  const widgets = [...grid.querySelectorAll<LyraWidget>("lr-widget")];
  const hostHeights = widgets.map(
    (widget) => widget.getBoundingClientRect().height
  );

  expect(hostHeights[0]!).to.be.lessThan(hostHeights[2]!);
  for (const widget of widgets) {
    const base = widget.shadowRoot!.querySelector(
      '[part="base"]'
    ) as HTMLElement;
    expect(
      Math.abs(
        base.getBoundingClientRect().height -
          widget.getBoundingClientRect().height
      ),
      "the panel base fills its stretched grid item"
    ).to.be.lessThan(1);
  }
});

it("contains unbroken header actions without hiding built-in controls in LTR or RTL", async () => {
  const longActionLabel =
    "AnExtremelyLongUnbrokenHeaderActionLabelThatMustRemainScrollable".repeat(
      8
    );

  for (const direction of ["ltr", "rtl"] as const) {
    const root = await fixture(html`
      <div dir=${direction} style="inline-size: 20rem;">
        <lr-widget label="Usage" collapsible expandable>
          <button slot="actions" style="white-space: nowrap;">
            ${longActionLabel}
          </button>
          Panel body.
        </lr-widget>
      </div>
    `);
    const widget = root.querySelector("lr-widget") as LyraWidget;
    const header = widget.shadowRoot!.querySelector(
      '[part="header"]'
    ) as HTMLElement;
    const actions = widget.shadowRoot!.querySelector(
      '[part="actions"]'
    ) as HTMLElement;
    const controls = [
      widget.shadowRoot!.querySelector(
        '[part="collapse-button"]'
      ) as HTMLButtonElement,
      widget.shadowRoot!.querySelector(
        '[part="fullscreen-button"]'
      ) as HTMLButtonElement,
    ];
    const headerBounds = header.getBoundingClientRect();
    const actionBounds = actions.getBoundingClientRect();

    expect(
      header.scrollWidth,
      `${direction} header remains within its inline allocation`
    ).to.be.at.most(header.clientWidth + 1);
    expect(
      actions.scrollWidth,
      `${direction} action strip has its own horizontal overflow boundary`
    ).to.be.greaterThan(actions.clientWidth);
    expect(actionBounds.width).to.be.at.most(headerBounds.width + 1);
    for (const control of controls) {
      const bounds = control.getBoundingClientRect();
      expect(
        bounds.left,
        `${direction} built-in control begins inside the header`
      ).to.be.at.least(headerBounds.left - 1);
      expect(
        bounds.right,
        `${direction} built-in control ends inside the header`
      ).to.be.at.most(headerBounds.right + 1);
    }
  }
});

it("truncates long label/sublabel text instead of wrapping and growing the header", async () => {
  const longText =
    "A very long widget title that is guaranteed to overflow a narrow fixed-width panel and get ellipsis-truncated";
  const el = (await fixture(
    html`<lr-widget
      label=${longText}
      sublabel=${longText}
      style="max-inline-size: 8rem;"
      >content</lr-widget
    >`
  )) as LyraWidget;
  const label = el.shadowRoot!.querySelector('[part="label"]') as HTMLElement;
  const sublabel = el.shadowRoot!.querySelector(
    '[part="sublabel"]'
  ) as HTMLElement;
  const header = el.shadowRoot!.querySelector('[part="header"]') as HTMLElement;

  expect(
    label.scrollWidth,
    "sanity check: label text actually overflows its box"
  ).to.be.greaterThan(label.clientWidth);
  expect(
    sublabel.scrollWidth,
    "sanity check: sublabel text actually overflows its box"
  ).to.be.greaterThan(sublabel.clientWidth);
  expect(getComputedStyle(label).textOverflow).to.equal("ellipsis");
  expect(getComputedStyle(sublabel).textOverflow).to.equal("ellipsis");
  expect(getComputedStyle(label).whiteSpace).to.equal("nowrap");
  expect(getComputedStyle(sublabel).whiteSpace).to.equal("nowrap");

  // A single line per part (label + sublabel stacked) instead of the header
  // growing to wrap the long text -- each part's rendered height stays
  // within one line-height of its own font-size.
  expect(label.getBoundingClientRect().height).to.be.lessThanOrEqual(
    parseFloat(getComputedStyle(label).fontSize) * 2
  );
  expect(sublabel.getBoundingClientRect().height).to.be.lessThanOrEqual(
    parseFloat(getComputedStyle(sublabel).fontSize) * 2
  );
  expect(header != null).to.equal(true);
});

it("hides the actions wrapper when no actions content is slotted, shows it once slotted", async () => {
  const el = (await fixture(
    html`<lr-widget label="x">content</lr-widget>`
  )) as LyraWidget;
  const actions = el.shadowRoot!.querySelector(
    '[part="actions"]'
  ) as HTMLElement;
  const actionsSlot = el.shadowRoot!.querySelector(
    'slot[name="actions"]'
  ) as HTMLSlotElement;
  expect(actions.hasAttribute("hidden")).to.be.true;
  expect(actionsSlot.assignedElements().length).to.equal(0);

  const button = document.createElement("button");
  button.slot = "actions";
  el.appendChild(button);
  actionsSlot.dispatchEvent(new Event("slotchange"));
  await el.updateComplete;
  await el.updateComplete;

  expect(actions.hasAttribute("hidden")).to.be.false;
  expect(actionsSlot.assignedElements().length).to.equal(1);

  el.removeChild(button);
  actionsSlot.dispatchEvent(new Event("slotchange"));
  await el.updateComplete;
  await el.updateComplete;

  expect(actions.hasAttribute("hidden")).to.be.true;
});

it("renders the actions wrapper visible on first paint when actions content is present before upgrade", async () => {
  const el = (await fixture(
    html`<lr-widget label="x"
      ><button slot="actions">Refresh</button>content</lr-widget
    >`
  )) as LyraWidget;
  const actions = el.shadowRoot!.querySelector(
    '[part="actions"]'
  ) as HTMLElement;
  expect(actions.hasAttribute("hidden")).to.be.false;
});

it("does not render the collapse or fullscreen buttons unless opted in", async () => {
  const el = (await fixture(
    html`<lr-widget label="x">content</lr-widget>`
  )) as LyraWidget;
  expect(
    el.shadowRoot!.querySelectorAll('[part="collapse-button"]').length
  ).to.equal(0);
  expect(
    el.shadowRoot!.querySelectorAll('[part="fullscreen-button"]').length
  ).to.equal(0);
});

it("toggles collapsed on collapse-button click and emits lr-toggle", async () => {
  const el = (await fixture(
    html`<lr-widget label="x" collapsible>content</lr-widget>`
  )) as LyraWidget;
  let detail: unknown;
  el.addEventListener(
    "lr-toggle",
    (e) => (detail = (e as CustomEvent).detail)
  );

  (
    el.shadowRoot!.querySelector(
      '[part="collapse-button"]'
    ) as HTMLButtonElement
  ).click();
  await el.updateComplete;

  expect(el.collapsed).to.be.true;
  expect(detail).to.deep.equal({ expanded: false });
  expect(el.shadowRoot!.querySelector('[part="body"]')!.hasAttribute("hidden"))
    .to.be.true;
});

it("no longer emits the removed lr-collapse-request or lr-collapse-change events", async () => {
  const el = (await fixture(
    html`<lr-widget label="x" collapsible>content</lr-widget>`
  )) as LyraWidget;
  const removed: string[] = [];
  el.addEventListener("lr-collapse-request", () => removed.push("lr-collapse-request"));
  el.addEventListener("lr-collapse-change", () => removed.push("lr-collapse-change"));
  const toggled: string[] = [];
  el.addEventListener("lr-toggle", () => toggled.push("lr-toggle"));
  (el.shadowRoot!.querySelector('[part="collapse-button"]') as HTMLButtonElement).click();
  await el.updateComplete;
  expect(toggled).to.have.length(1);
  expect(removed).to.have.length(0);
});

it('emits canonical toggle with expanded polarity and guards request reentry', async () => {
  const el = (await fixture(html`<lr-widget label="x" collapsible>content</lr-widget>`)) as LyraWidget;
  const button = el.shadowRoot!.querySelector('[part="collapse-button"]') as HTMLButtonElement;
  const seen: boolean[] = [];
  el.addEventListener('lr-toggle-request', (event) => {
    seen.push((event as CustomEvent<{ expanded: boolean }>).detail.expanded);
    button.click();
  });
  el.addEventListener('lr-toggle', (event) => seen.push((event as CustomEvent<{ expanded: boolean }>).detail.expanded));
  button.click();
  expect(el.collapsed).to.equal(true);
  expect(seen).to.deep.equal([false, false]);
});

it('does not overwrite an identical host collapsed write made in a toggle request', async () => {
  const el = (await fixture(html`<lr-widget label="x" collapsible>content</lr-widget>`)) as LyraWidget;
  const button = el.shadowRoot!.querySelector('[part="collapse-button"]') as HTMLButtonElement;
  let accepted = 0;
  el.addEventListener('lr-toggle-request', () => { el.collapsed = false; });
  el.addEventListener('lr-toggle', () => { accepted += 1; });
  button.click();
  expect(el.collapsed).to.equal(false);
  expect(accepted).to.equal(0);
});

it("emits a cancelable collapse request before the committed event and keeps direct assignments silent", async () => {
  const el = (await fixture(
    html`<lr-widget label="x" collapsible>content</lr-widget>`
  )) as LyraWidget;
  const button = el.shadowRoot!.querySelector(
    '[part="collapse-button"]'
  ) as HTMLButtonElement;
  let requests = 0;
  let committed = 0;
  let request:
    | { expanded: boolean; cancelable: boolean; collapsedAtDispatch: boolean }
    | undefined;
  let change:
    | { expanded: boolean; cancelable: boolean; collapsedAtDispatch: boolean }
    | undefined;
  el.addEventListener("lr-toggle-request", (event) => {
    const requestEvent = event as CustomEvent<{ expanded: boolean }>;
    requests += 1;
    request = {
      expanded: requestEvent.detail.expanded,
      cancelable: requestEvent.cancelable,
      collapsedAtDispatch: el.collapsed,
    };
  });
  el.addEventListener("lr-toggle", (event) => {
    const changeEvent = event as CustomEvent<{ expanded: boolean }>;
    committed += 1;
    change = {
      expanded: changeEvent.detail.expanded,
      cancelable: changeEvent.cancelable,
      collapsedAtDispatch: el.collapsed,
    };
  });

  button.click();
  await el.updateComplete;

  expect(request).to.deep.equal({
    expanded: false,
    cancelable: true,
    collapsedAtDispatch: false,
  });
  expect(change).to.deep.equal({
    expanded: false,
    cancelable: false,
    collapsedAtDispatch: true,
  });

  el.collapsed = false;
  await el.updateComplete;
  expect(requests).to.equal(1);
  expect(committed).to.equal(1);
});

it("lets listeners veto a collapse request without changing or persisting the state", async () => {
  const storageKey = `widget-vetoed-collapse-${Math.random()}`;
  const fullKey = `lr-widget:${storageKey}`;
  localStorage.removeItem(fullKey);
  const el = (await fixture(
    html`<lr-widget label="x" collapsible storage-key=${storageKey}
      >content</lr-widget
    >`
  )) as LyraWidget;
  const button = el.shadowRoot!.querySelector(
    '[part="collapse-button"]'
  ) as HTMLButtonElement;
  let request:
    | { expanded: boolean; cancelable: boolean; collapsedAtDispatch: boolean }
    | undefined;
  let committed = 0;
  const veto = (event: Event): void => {
    const requestEvent = event as CustomEvent<{ expanded: boolean }>;
    request = {
      expanded: requestEvent.detail.expanded,
      cancelable: requestEvent.cancelable,
      collapsedAtDispatch: el.collapsed,
    };
    requestEvent.preventDefault();
  };
  const countCommitted = (): void => {
    committed += 1;
  };
  el.addEventListener("lr-toggle-request", veto);
  el.addEventListener("lr-toggle", countCommitted);

  try {
    button.click();
    await el.updateComplete;

    expect(request).to.deep.equal({
      expanded: false,
      cancelable: true,
      collapsedAtDispatch: false,
    });
    expect(el.collapsed).to.equal(false);
    expect(committed).to.equal(0);
    expect(localStorage.getItem(fullKey)).to.equal(null);
  } finally {
    el.removeEventListener("lr-toggle-request", veto);
    el.removeEventListener("lr-toggle", countCommitted);
    localStorage.removeItem(fullKey);
  }
});

it("keeps one collapse-button name in both states while aria-expanded carries the state", async () => {
  const el = (await fixture(
    html`<lr-widget label="x" collapsible>content</lr-widget>`
  )) as LyraWidget;
  const btn = el.shadowRoot!.querySelector(
    '[part="collapse-button"]'
  ) as HTMLButtonElement;
  expect(btn.getAttribute("aria-expanded")).to.equal("true");
  expect(btn.getAttribute("aria-label")).to.equal("Toggle x");

  btn.click();
  await el.updateComplete;

  expect(btn.getAttribute("aria-expanded")).to.equal("false");
  expect(btn.getAttribute("aria-label")).to.equal("Toggle x");
});

it("qualifies each widget's header controls with its own label, and keeps the generic names unlabeled", async () => {
  const host = await fixture(html`<div>
    <lr-widget label="Revenue" collapsible expandable>a</lr-widget>
    <lr-widget label="Costs" collapsible expandable>b</lr-widget>
    <lr-widget collapsible expandable>c</lr-widget>
  </div>`);
  const widgets = [...host.querySelectorAll("lr-widget")] as LyraWidget[];
  await Promise.all(widgets.map((widget) => widget.updateComplete));
  const names = (part: string) => widgets.map((widget) =>
    widget.shadowRoot!.querySelector(`[part="${part}"]`)!.getAttribute("aria-label"));
  expect(names("collapse-button")).to.deep.equal(["Toggle Revenue", "Toggle Costs", "Toggle panel"]);
  expect(names("fullscreen-button")).to.deep.equal([
    "Expand Revenue to fullscreen",
    "Expand Costs to fullscreen",
    "Expand to fullscreen",
  ]);
  (widgets[0]!.shadowRoot!.querySelector('[part="fullscreen-button"]') as HTMLButtonElement).click();
  await widgets[0]!.updateComplete;
  expect(names("fullscreen-button")[0]).to.equal("Exit fullscreen: Revenue");
  widgets[0]!.fullscreen = false;
  await widgets[0]!.updateComplete;
});

it("a registered locale supplies the constant collapse-button name", async () => {
  registerLyraLocale("fr-test-widget-collapse", {
    appRailItemToggle: "Basculer {label}",
  });
  const el = (await fixture(
    html`<lr-widget label="x" collapsible locale="fr-test-widget-collapse"
      >content</lr-widget
    >`
  )) as LyraWidget;
  await el.updateComplete;
  const btn = el.shadowRoot!.querySelector(
    '[part="collapse-button"]'
  ) as HTMLButtonElement;
  expect(btn.getAttribute("aria-label")).to.equal("Basculer x");

  btn.click();
  await el.updateComplete;
  expect(btn.getAttribute("aria-label")).to.equal("Basculer x");
});

it('rotates the wrapping [part="collapse-button"] itself, not the inner svg, per the icons.ts rotation contract', async () => {
  // internal/icons.ts documents: "callers needing 'up'/'left'/'open' etc.
  // rotate the wrapping part element via CSS transform: rotate(...), not the svg."
  const el = (await fixture(
    html`<lr-widget label="x" collapsible>content</lr-widget>`
  )) as LyraWidget;
  const btn = el.shadowRoot!.querySelector(
    '[part="collapse-button"]'
  ) as HTMLElement;
  const svgEl = btn.querySelector("svg") as unknown as HTMLElement;

  expect(getComputedStyle(btn).transform).to.not.equal("none");
  expect(getComputedStyle(svgEl).transform).to.equal("none");
});

it("animates the collapse-button rotation via the CSS transition, not an instant snap", async () => {
  const el = (await fixture(
    html`<lr-widget label="x" collapsible>content</lr-widget>`
  )) as LyraWidget;
  const btn = el.shadowRoot!.querySelector(
    '[part="collapse-button"]'
  ) as HTMLElement;

  expect(getComputedStyle(btn).transitionProperty).to.include("transform");
});

it("lets a consumer retint just the collapse-button hover fill without repainting the fullscreen-button (regression)", async () => {
  const el = (await fixture(html`
    <lr-widget
      label="x"
      collapsible
      expandable
      style="--lr-widget-collapse-button-hover-bg: rgb(0, 51, 102); --lr-widget-collapse-button-hover-color: rgb(255, 255, 255);"
      >content</lr-widget
    >
  `)) as LyraWidget;
  const collapseButton = el.shadowRoot!.querySelector(
    '[part="collapse-button"]'
  ) as HTMLElement;
  const fullscreenButton = el.shadowRoot!.querySelector(
    '[part="fullscreen-button"]'
  ) as HTMLElement;
  const fullscreenRestingBg = getComputedStyle(fullscreenButton).backgroundColor;
  try {
    await hoverUntilMatched(
      collapseButton,
      "collapse-button never reported :hover"
    );
    await waitUntil(
      () => getComputedStyle(collapseButton).backgroundColor === "rgb(0, 51, 102)",
      "collapse-button hover background never picked up the scoped cssprop"
    );
    expect(getComputedStyle(collapseButton).color).to.equal("rgb(255, 255, 255)");
  } finally {
    await resetMouse();
  }
  // The scoped token is per-button: hovering the collapse-button must not bleed into the
  // fullscreen-button's own (unset, still shared-token) resting paint.
  expect(getComputedStyle(fullscreenButton).backgroundColor).to.equal(
    fullscreenRestingBg
  );
});

it("lets a consumer retint the fullscreen-button hover fill, and mixes the pressed fill from that same scoped token, the same way view-toggle mixes its hover token", async () => {
  const el = (await fixture(html`
    <lr-widget
      label="x"
      collapsible
      expandable
      style="--lr-widget-fullscreen-button-hover-bg: rgb(0, 51, 102);"
      >content</lr-widget
    >
  `)) as LyraWidget;
  const fullscreenButton = el.shadowRoot!.querySelector(
    '[part="fullscreen-button"]'
  ) as HTMLElement;
  try {
    await hoverUntilMatched(
      fullscreenButton,
      "fullscreen-button never reported :hover"
    );
    await waitUntil(
      () => getComputedStyle(fullscreenButton).backgroundColor === "rgb(0, 51, 102)",
      "fullscreen-button hover background never picked up the scoped cssprop"
    );
    await sendMouse({ type: "down" });
    await waitUntil(
      () => getComputedStyle(fullscreenButton).backgroundColor !== "rgb(0, 51, 102)",
      "fullscreen-button pressed background never mixed away from the flat hover cssprop"
    );
  } finally {
    await sendMouse({ type: "up" });
    await resetMouse();
  }
});

it("exposes --lr-widget-collapse-button-hover-bg/-hover-color and --lr-widget-fullscreen-button-hover-bg/-hover-color, defaulting to the shared brand-quiet/brand tokens", async () => {
  const el = (await fixture(html`
    <lr-widget label="x" collapsible expandable>content</lr-widget>
  `)) as LyraWidget;
  const collapseButton = el.shadowRoot!.querySelector(
    '[part="collapse-button"]'
  ) as HTMLElement;
  const fullscreenButton = el.shadowRoot!.querySelector(
    '[part="fullscreen-button"]'
  ) as HTMLElement;
  const probe = document.createElement("span");
  probe.style.color = "var(--lr-color-brand-quiet)";
  el.shadowRoot!.append(probe);
  const sharedBrandQuiet = getComputedStyle(probe).color;
  probe.remove();
  try {
    await hoverUntilMatched(
      collapseButton,
      "collapse-button never reported :hover"
    );
    await waitUntil(
      () => getComputedStyle(collapseButton).backgroundColor === sharedBrandQuiet,
      "collapse-button hover background did not default to the shared brand-quiet token"
    );
  } finally {
    await resetMouse();
  }
  try {
    await hoverUntilMatched(
      fullscreenButton,
      "fullscreen-button never reported :hover"
    );
    await waitUntil(
      () => getComputedStyle(fullscreenButton).backgroundColor === sharedBrandQuiet,
      "fullscreen-button hover background did not default to the shared brand-quiet token"
    );
  } finally {
    await resetMouse();
  }
});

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
  expect(document.documentElement.style.overflow).to.equal("hidden");
  expect(el.shadowRoot!.querySelector('[part="backdrop"]')).to.exist;

  (
    el.shadowRoot!.querySelector(
      '[part="fullscreen-button"]'
    ) as HTMLButtonElement
  ).click();
  await el.updateComplete;

  expect(el.fullscreen).to.be.false;
  expect(document.documentElement.style.overflow).to.equal("");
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

it("localizes the collapse/fullscreen/view-group aria-labels and the fullscreen dialog fallback via .strings", async () => {
  const el = (await fixture(html`
    <lr-widget
      collapsible
      expandable
      .views=${[{ viewId: "chart", ariaLabel: "Chart view" }]}
      .strings=${{
        panelToggle: "Basculer le panneau",
        widgetExitFullscreen: "Quitter le plein écran",
        widgetExpandToFullscreen: "Passer en plein écran",
        widgetViewGroup: "Vue du panneau",
        widgetFullscreenPanel: "Panneau plein écran",
      }}
    >
      <div slot="view-chart">chart content</div>
    </lr-widget>
  `)) as LyraWidget;

  expect(
    el
      .shadowRoot!.querySelector('[part="view-toggles"]')!
      .getAttribute("aria-label")
  ).to.equal("Vue du panneau");

  const collapseBtn = el.shadowRoot!.querySelector(
    '[part="collapse-button"]'
  ) as HTMLButtonElement;
  expect(collapseBtn.getAttribute("aria-label")).to.equal("Basculer le panneau");
  collapseBtn.click();
  await el.updateComplete;
  expect(collapseBtn.getAttribute("aria-label")).to.equal("Basculer le panneau");

  const fullscreenBtn = el.shadowRoot!.querySelector(
    '[part="fullscreen-button"]'
  ) as HTMLButtonElement;
  expect(fullscreenBtn.getAttribute("aria-label")).to.equal(
    "Passer en plein écran"
  );
  fullscreenBtn.click();
  await el.updateComplete;
  expect(fullscreenBtn.getAttribute("aria-label")).to.equal(
    "Quitter le plein écran"
  );
  expect(
    el.shadowRoot!.querySelector('[part="base"]')!.getAttribute("aria-label")
  ).to.equal("Panneau plein écran");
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
  expect(document.documentElement.style.overflow).to.equal("hidden");

  el.remove();

  expect(document.documentElement.style.overflow).to.equal("");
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
  expect(document.documentElement.style.overflow).to.equal("hidden");

  const otherContainer = document.createElement("div");
  document.body.appendChild(otherContainer);
  otherContainer.appendChild(el); // reparenting an already-connected node fires disconnectedCallback then connectedCallback synchronously
  expect(el.fullscreen).to.be.true;
  expect(document.documentElement.style.overflow).to.equal("hidden");

  document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" }));
  await el.updateComplete;

  expect(el.fullscreen).to.be.false;
  expect(document.documentElement.style.overflow).to.equal("");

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

it("mirrors the collapsed collapse-button chevron under RTL", async () => {
  const el = (await fixture(html`
    <lr-widget dir="rtl" collapsible collapsed>content</lr-widget>
  `)) as LyraWidget;
  const button = el.shadowRoot!.querySelector(
    '[part="collapse-button"]'
  ) as HTMLElement;
  expect(getComputedStyle(button).transform).to.contain("matrix(-1");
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

it("links the collapse-button to the body region it controls via aria-controls", async () => {
  const el = (await fixture(
    html`<lr-widget label="x" collapsible>content</lr-widget>`
  )) as LyraWidget;
  const btn = el.shadowRoot!.querySelector(
    '[part="collapse-button"]'
  ) as HTMLButtonElement;
  const body = el.shadowRoot!.querySelector('[part="body"]') as HTMLElement;

  expect(btn.getAttribute("aria-controls")).to.equal(body.id);
  expect(body.id).to.not.equal("");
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

it("disables the rendered collapse/fullscreen icon rotate transition under reduced motion", async () => {
  const el = (await fixture(html`
    <lr-widget label="Motion" collapsible expandable>Body</lr-widget>
  `)) as LyraWidget;
  const controls = Array.from(
    el.shadowRoot!.querySelectorAll<HTMLElement>(
      '[part="collapse-button"], [part="fullscreen-button"]'
    )
  );
  expect(controls.length).to.equal(2);

  const reducedRule = el
    .shadowRoot!.adoptedStyleSheets.flatMap((sheet) => [...sheet.cssRules])
    .find(
      (rule): rule is CSSMediaRule =>
        rule instanceof CSSMediaRule &&
        rule.conditionText === "(prefers-reduced-motion: reduce)" &&
        [...rule.cssRules].some(
          (nested) =>
            nested instanceof CSSStyleRule &&
            nested.selectorText.includes('[part="collapse-button"]') &&
            nested.selectorText.includes('[part="fullscreen-button"]')
        )
    );
  expect(reducedRule?.conditionText).to.equal(
    "(prefers-reduced-motion: reduce)"
  );

  const originalCondition = reducedRule!.media.mediaText;
  try {
    reducedRule!.media.mediaText = "not all";
    await new Promise<void>((resolve) =>
      requestAnimationFrame(() => resolve())
    );
    for (const control of controls) {
      const computed = getComputedStyle(control);
      expect(computed.transitionProperty.split(", ")).to.include("transform");
      expect(parseFloat(computed.transitionDuration)).to.be.greaterThan(0);
    }

    reducedRule!.media.mediaText = "all";
    await new Promise<void>((resolve) =>
      requestAnimationFrame(() => resolve())
    );
    for (const control of controls) {
      const computed = getComputedStyle(control);
      expect(computed.transitionProperty).to.equal("none");
      expect(parseFloat(computed.transitionDuration)).to.equal(0);
    }
  } finally {
    reducedRule!.media.mediaText = originalCondition;
  }
});

it("lets a consumer ::part(view-toggle):hover override beat the internal hover rule without !important", async () => {
  const sheet = new CSSStyleSheet();
  sheet.replaceSync("lr-widget::part(view-toggle):hover { background-color: rgb(7, 8, 9); }");
  document.adoptedStyleSheets = [...document.adoptedStyleSheets, sheet];
  try {
    const el = (await fixture(html`
      <lr-widget label="Usage" .views=${[{ viewId: "chart", label: "Chart" }, { viewId: "table", label: "Table" }]}>
        <div slot="view-chart">chart</div>
        <div slot="view-table">table</div>
      </lr-widget>
    `)) as LyraWidget;
    await el.updateComplete;
    const toggle = el.shadowRoot!.querySelector<HTMLElement>('[part="view-toggle"][aria-pressed="false"]')!;
    await hoverUntilMatched(toggle, "the view-toggle never matched :hover");
    await waitUntil(
      () => getComputedStyle(toggle).backgroundColor === "rgb(7, 8, 9)",
      "the consumer hover override must win the cascade"
    );
  } finally {
    document.adoptedStyleSheets = document.adoptedStyleSheets.filter((adopted) => adopted !== sheet);
    await resetMouse();
  }
});

it("lets a consumer retint the view-toggle hover state via the scoped --lr-widget-view-toggle-hover-* cssprops (regression)", async () => {
  const el = (await fixture(html`
    <lr-widget
      label="Usage"
      style="--lr-widget-view-toggle-hover-bg: rgb(0, 51, 102); --lr-widget-view-toggle-hover-color: rgb(255, 255, 255);"
      .views=${[
        { viewId: "chart", label: "Chart" },
        { viewId: "table", label: "Table" },
      ]}
    >
      <div slot="view-chart">chart</div>
      <div slot="view-table">table</div>
    </lr-widget>
  `)) as LyraWidget;
  await el.updateComplete;
  // The resting (unpressed) toggle -- isolates the hover cssprop from the sibling
  // [aria-pressed='true'] rule's own, differently-scoped cssprops.
  const toggle = el.shadowRoot!.querySelector(
    '[part="view-toggle"][aria-pressed="false"]'
  ) as HTMLElement;
  expect(toggle != null, "expected an unpressed view-toggle").to.equal(true);
  const before = getComputedStyle(toggle).backgroundColor;
  try {
    await hoverUntilMatched(toggle, 'the view-toggle never matched :hover');
    await waitUntil(
      () =>
        getComputedStyle(toggle).backgroundColor === "rgb(0, 51, 102)" &&
        getComputedStyle(toggle).color === "rgb(255, 255, 255)",
      "the hover colours settle after the transition"
    );
    expect(getComputedStyle(toggle).backgroundColor).to.not.equal(before);
  } finally {
    await resetMouse();
  }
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

it("defaults size to m and reflects it", async () => {
  const el = (await fixture(
    html`<lr-widget><p>Body</p></lr-widget>`
  )) as LyraWidget;
  expect(el.size).to.equal("m");
  expect(el.getAttribute("size")).to.equal("m");
});

/** Header/body padding and the header gap, read from the rendered parts. */
function widgetDensity(el: LyraWidget): number[] {
  const header = getComputedStyle(
    el.shadowRoot!.querySelector('[part="header"]') as HTMLElement
  );
  const body = getComputedStyle(
    el.shadowRoot!.querySelector('[part="body"]') as HTMLElement
  );
  return [
    header.paddingBlockStart,
    header.paddingInlineStart,
    header.columnGap,
    body.paddingBlockStart,
    body.paddingInlineStart,
  ].map((value) => parseFloat(value));
}

it('applies tighter header/body padding at size="s" and smaller', async () => {
  const normal = (await fixture(
    html`<lr-widget label="x"><p>Body</p></lr-widget>`
  )) as LyraWidget;
  const dense = (await fixture(
    html`<lr-widget label="x" size="s"><p>Body</p></lr-widget>`
  )) as LyraWidget;
  const regular = widgetDensity(normal);
  const tight = widgetDensity(dense);
  // The dense `--lr-space-xs`/`--lr-space-s` padding renders strictly smaller than the default
  // `--lr-space-s`/`--lr-space-m` padding, and the header's icon-to-title gap shrinks alongside
  // it -- a dense header that kept the regular gap would look disproportionately loose.
  tight.forEach((value, index) => {
    expect(value, `density metric ${index}`).to.be.lessThan(regular[index]!);
  });
  for (const size of ["xs", "2xs", "small"] as const) {
    const el = (await fixture(
      html`<lr-widget label="x" size=${size}><p>Body</p></lr-widget>`
    )) as LyraWidget;
    expect(widgetDensity(el), `size="${size}"`).to.deep.equal(tight);
  }
  for (const size of ["m", "l", "medium"] as const) {
    const el = (await fixture(
      html`<lr-widget label="x" size=${size}><p>Body</p></lr-widget>`
    )) as LyraWidget;
    expect(widgetDensity(el), `size="${size}"`).to.deep.equal(regular);
  }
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

it("tracks slotted sublabel content through slotchange", async () => {
  const el = await fixture<LyraWidget>(html`
    <lr-widget label="Usage"
      ><span slot="sublabel">Last 7 days</span></lr-widget
    >
  `);
  await el.updateComplete;
  const sublabel = el.shadowRoot!.querySelector('[part="sublabel"]') as HTMLElement;
  expect(sublabel.hidden).to.be.false;
  el.querySelector('[slot="sublabel"]')!.remove();
  await new Promise((r) => requestAnimationFrame(() => r(null)));
  await el.updateComplete;
  expect(sublabel.hidden).to.be.true;
});

it("fades the edges of the header action and view-toggle rows only while they overflow", async () => {
  const settle = async (el: LyraWidget): Promise<void> => {
    for (let i = 0; i < 4; i += 1) {
      await new Promise((r) => requestAnimationFrame(() => r(null)));
      await el.updateComplete;
    }
  };
  const longAction =
    "AnExtremelyLongUnbrokenHeaderActionLabelThatMustRemainScrollable".repeat(
      4
    );
  const manyViews = Array.from({ length: 12 }, (_unused, index) => ({
    viewId: `v${index}`,
    label: String.fromCharCode(65 + index),
  }));

  const overflowing = await fixture<HTMLElement>(html`
    <div style="inline-size: 320px; max-inline-size: 100%;">
      <lr-widget style="inline-size: 100%;" label="Usage" .views=${manyViews}>
        <button slot="actions" style="white-space: nowrap;">
          ${longAction}
        </button>
        Panel body.
      </lr-widget>
    </div>
  `);
  const wide = overflowing.querySelector("lr-widget") as LyraWidget;
  await settle(wide);
  const actions = wide.shadowRoot!.querySelector(
    '[part="actions"]'
  ) as HTMLElement;
  const toggles = wide.shadowRoot!.querySelector(
    '[part="view-toggles"]'
  ) as HTMLElement;

  expect(
    actions.scrollWidth,
    "the fixture must actually overflow the action row"
  ).to.be.greaterThan(actions.clientWidth);
  expect(
    toggles.scrollWidth,
    "the fixture must actually overflow the toggle row"
  ).to.be.greaterThan(toggles.clientWidth);
  expect(getComputedStyle(actions).maskImage).to.contain("linear-gradient");
  expect(getComputedStyle(toggles).maskImage).to.contain("linear-gradient");

  const fitting = await fixture<HTMLElement>(html`
    <div style="inline-size: 640px;">
      <lr-widget
        style="inline-size: 100%;"
        label="Usage"
        .views=${[{ viewId: "a", label: "A" }]}
      >
        <button slot="actions">Go</button>
        Panel body.
      </lr-widget>
    </div>
  `);
  const narrow = fitting.querySelector("lr-widget") as LyraWidget;
  await settle(narrow);
  const fittingActions = narrow.shadowRoot!.querySelector(
    '[part="actions"]'
  ) as HTMLElement;
  const fittingToggles = narrow.shadowRoot!.querySelector(
    '[part="view-toggles"]'
  ) as HTMLElement;
  expect(fittingActions.scrollWidth - fittingActions.clientWidth).to.be.at.most(
    1
  );
  expect(getComputedStyle(fittingActions).maskImage).to.equal("none");
  expect(getComputedStyle(fittingToggles).maskImage).to.equal("none");
});

it("flips the actions-row edge fade on once a slotted action's own content grows, without any host update or [part=\"actions\"] resize/scroll", async () => {
  // The gap this guards: ScrollOverflowController's plain ResizeObserver only watches
  // [part="actions"]'s own border box. A slotted action's content (a consumer re-labeling their
  // own button, a web font finishing its swap, an icon loading) can grow scrollWidth without the
  // row's own border box changing at all. `scrollbar-width: none` removes the classic scrollbar's
  // own reserved block-axis space, so the fits -> overflows transition itself cannot change
  // clientHeight and spuriously re-trigger the existing plain ResizeObserver for an unrelated
  // reason. Leaving `scrollLeft` untouched at its default `0` avoids Chromium re-firing a genuine
  // native `scroll` event whenever an overflowing track's `scrollWidth` changes while scrolled
  // away from position `0` -- itself a real, useful side effect of this fix's new scroll
  // listener, but not the one this test targets. Growing the slotted button via an explicit
  // flex-basis (bypassing any widget property, so no Lit re-render/hostUpdated() run happens
  // either) gives a deterministic box growth and isolates the ResizeObserver path from the
  // synchronous hostUpdated() measurement.
  const settle = async (el: LyraWidget): Promise<void> => {
    for (let i = 0; i < 4; i += 1) {
      await new Promise((r) => requestAnimationFrame(() => r(null)));
      await el.updateComplete;
    }
  };
  const el = (await fixture(
    html`<lr-widget label="Usage">
      <button slot="actions">Go</button>
      Panel body.
    </lr-widget>`
  )) as LyraWidget;
  await settle(el);
  const actions = el.shadowRoot!.querySelector('[part="actions"]') as HTMLElement;
  actions.style.scrollbarWidth = "none";
  await settle(el);
  expect(
    actions.scrollWidth - actions.clientWidth,
    "sanity check: the row must fit before the content grows"
  ).to.be.at.most(1);
  expect(actions.hasAttribute("data-scroll-overflow")).to.be.false;

  // Pin the row's own border box to its current (naturally-fitting) size -- a real fixed-width
  // panel, so the row genuinely cannot grow its own box in response to the content change below.
  actions.style.inlineSize = `${actions.getBoundingClientRect().width}px`;
  const clientWidthBefore = actions.clientWidth;
  const clientHeightBefore = actions.clientHeight;

  const button = el.querySelector('button[slot="actions"]') as HTMLElement;
  button.style.flex = "0 0 400px";
  await settle(el);

  expect(
    actions.clientWidth,
    "sanity check: the row's own inline border box must not have changed"
  ).to.equal(clientWidthBefore);
  expect(
    actions.clientHeight,
    "sanity check: the row's own block border box must not have changed either"
  ).to.equal(clientHeightBefore);
  expect(actions.scrollLeft, "sanity check: never programmatically scrolled").to.equal(0);
  expect(actions.scrollWidth).to.be.greaterThan(actions.clientWidth);
  expect(actions.hasAttribute("data-scroll-overflow")).to.be.true;
  expect(getComputedStyle(actions).maskImage).to.contain("linear-gradient");
});

it("fades only the reachable logical edge of the actions row, RTL-aware, instead of dimming an edge already fully in view", async () => {
  const settle = async (el: LyraWidget): Promise<void> => {
    for (let i = 0; i < 4; i += 1) {
      await new Promise((r) => requestAnimationFrame(() => r(null)));
      await el.updateComplete;
    }
  };
  const longAction =
    "AnExtremelyLongUnbrokenHeaderActionLabelThatMustRemainScrollable".repeat(4);
  for (const direction of ["ltr", "rtl"] as const) {
    const wrapper = await fixture<HTMLElement>(html`
      <div dir=${direction} style="inline-size: 320px; max-inline-size: 100%;">
        <lr-widget style="inline-size: 100%;" label="Usage">
          <button slot="actions" style="white-space: nowrap;">${longAction}</button>
          Panel body.
        </lr-widget>
      </div>
    `);
    const el = wrapper.querySelector("lr-widget") as LyraWidget;
    await settle(el);
    const actions = el.shadowRoot!.querySelector('[part="actions"]') as HTMLElement;
    expect(actions.scrollWidth, `${direction} sanity: must overflow`).to.be.greaterThan(
      actions.clientWidth
    );
    expect(actions.hasAttribute("data-scroll-start"), `${direction} initial start`).to.be.false;
    expect(actions.hasAttribute("data-scroll-end"), `${direction} initial end`).to.be.true;

    const maximum = actions.scrollWidth - actions.clientWidth;
    actions.scrollLeft = direction === "rtl" ? -maximum : maximum;
    actions.dispatchEvent(new Event("scroll"));
    expect(actions.hasAttribute("data-scroll-start"), `${direction} final start`).to.be.true;
    expect(actions.hasAttribute("data-scroll-end"), `${direction} final end`).to.be.false;
  }
});

it("actually renders no mask under forced colors, in both LTR and RTL, while only one logical edge of the actions row is reachable", async () => {
  // Stylesheet-text substring checks cannot catch a specificity regression: the one-sided mask
  // rules use more attribute selectors (higher specificity) than the forced-colors override's
  // plain [part="actions"] selector, so without the :where()-wrapping that keeps their
  // specificity pinned to the [data-scroll-overflow]-only baseline, the gradient mask would keep
  // winning the cascade even under forced-colors. Assert the real computed style.
  const { setForcedColors } = await import("../../../../test/wtr-media.js");
  const settle = async (el: LyraWidget): Promise<void> => {
    for (let i = 0; i < 4; i += 1) {
      await new Promise((r) => requestAnimationFrame(() => r(null)));
      await el.updateComplete;
    }
  };
  const longAction =
    "AnExtremelyLongUnbrokenHeaderActionLabelThatMustRemainScrollable".repeat(4);
  try {
    await setForcedColors("active");
    for (const direction of ["ltr", "rtl"] as const) {
      const wrapper = await fixture<HTMLElement>(html`
        <div dir=${direction} style="inline-size: 320px; max-inline-size: 100%;">
          <lr-widget style="inline-size: 100%;" label="Usage">
            <button slot="actions" style="white-space: nowrap;">${longAction}</button>
            Panel body.
          </lr-widget>
        </div>
      `);
      const el = wrapper.querySelector("lr-widget") as LyraWidget;
      await settle(el);
      const actions = el.shadowRoot!.querySelector('[part="actions"]') as HTMLElement;
      expect(actions.hasAttribute("data-scroll-overflow"), `${direction} sanity: overflowing`).to
        .be.true;
      expect(actions.hasAttribute("data-scroll-end"), `${direction} sanity: one-sided state`).to
        .be.true;
      expect(getComputedStyle(actions).maskImage, `${direction} forced-colors mask`).to.equal(
        "none"
      );
    }
  } finally {
    await setForcedColors("none");
  }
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

it('keeps the focus rings of the first and last slotted actions inside the scrolling actions row', async () => {
  const el = await fixture<LyraWidget>(html`
    <lr-widget label="Revenue" data-lr-theme-scope style="--lr-theme-focus-ring-width: 5px">
      <lr-button slot="actions">Refresh</lr-button>
      <lr-button slot="actions">Export</lr-button>
      Panel body.
    </lr-widget>
  `);
  await el.updateComplete;
  const actions = el.shadowRoot!.querySelector<HTMLElement>('[part="actions"]')!;
  const buttons = [...el.querySelectorAll('lr-button')];
  await Promise.all(buttons.map((button) => (button as HTMLElement & { updateComplete: Promise<unknown> }).updateComplete));
  for (const button of [buttons[0]!, buttons[buttons.length - 1]!]) {
    const base = button.shadowRoot!.querySelector<HTMLElement>('[part~="base"]')!;
    await focusByKeyboard(base);
    expectOutlineInsideClip(base, actions);
  }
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

it("paints the fullscreen panel from the shared modal surface family", async () => {
  const el = (await fixture(html`<lr-widget fullscreen data-lr-surface="solid" style="--lr-overlay-surface: rgb(1, 2, 3); --lr-overlay-shadow-modal: 0 0 0 3px rgb(255, 0, 0);">content</lr-widget>`)) as LyraWidget;
  await el.updateComplete;
  const base = el.shadowRoot!.querySelector<HTMLElement>('[part="base"]')!;
  expect(getComputedStyle(base).backgroundColor).to.equal("rgb(1, 2, 3)");
  expect(getComputedStyle(base).boxShadow).to.equal(resolvedInShadow(el, "box-shadow: 0 0 0 3px rgb(255, 0, 0)", "box-shadow"));
});

it('reserves no header height for body-only widgets and no title space for action-only headers', async () => {
  const el = await fixture<LyraWidget>(html`<lr-widget><span>Body</span></lr-widget>`);
  const part = (name: string) => el.shadowRoot!.querySelector<HTMLElement>(`[part="${name}"]`)!;
  expect(part('header').getBoundingClientRect().height).to.equal(0);
  const action = document.createElement('button');
  action.slot = 'actions';
  action.textContent = 'Action';
  el.append(action);
  await waitUntil(() => part('header').getBoundingClientRect().height > 0);
  expect(part('title').getBoundingClientRect().width).to.equal(0);
  el.label = 'Title';
  await el.updateComplete;
  expect(part('title').getBoundingClientRect().width).to.be.greaterThan(0);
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

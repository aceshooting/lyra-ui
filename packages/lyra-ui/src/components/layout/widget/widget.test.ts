import '../../lr-button.js';
import { expectOutlineInsideClip } from '../../../../test/focus-outline.js';
import { resolvedInShadow } from '../../../../test/shadow-style.js';
import { expectStaleAttribute } from '../../../../test/expected-stale-attributes.js';
import { fixture, expect, oneEvent, html, waitUntil } from '@open-wc/testing';
import '../../lr-widget.js';
import '../../lr-switch.js';
import type { LyraWidget } from '../../lr-widget.js';
import { registerLyraLocale } from '../../../internal/localization.js';
import { hoverUntilMatched, resetMouse, sendMouse } from '../../../../test/wtr-mouse.js';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import { sendKeys } from '@web/test-runner-commands';
import { setReducedMotion } from '../../../../test/wtr-media.js';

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

  try {
    await setReducedMotion('no-preference');
    await new Promise<void>((resolve) =>
      requestAnimationFrame(() => resolve())
    );
    for (const control of controls) {
      const computed = getComputedStyle(control);
      expect(computed.transitionProperty.split(", ")).to.include("transform");
      expect(parseFloat(computed.transitionDuration)).to.be.greaterThan(0);
    }

    await setReducedMotion('reduce');
    await new Promise<void>((resolve) =>
      requestAnimationFrame(() => resolve())
    );
    for (const control of controls) {
      const computed = getComputedStyle(control);
      expect(computed.transitionProperty).to.equal("none");
      expect(parseFloat(computed.transitionDuration)).to.equal(0);
    }
  } finally {
    await setReducedMotion('no-preference');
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

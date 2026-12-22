import '../../lr-button.js';
import { expectStaleAttribute } from '../../../../test/expected-stale-attributes.js';
import { fixture, expect, html, waitUntil } from '@open-wc/testing';
import '../../lr-widget.js';
import '../../lr-switch.js';
import type { LyraWidget } from '../../lr-widget.js';
import { hoverUntilMatched, resetMouse } from '../../../../test/wtr-mouse.js';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import { sendKeys } from '@web/test-runner-commands';
import { setReducedMotion } from '../../../../test/wtr-media.js';

// These fixtures deliberately verify that retired attributes remain inert.
expectStaleAttribute('lr-widget', 'compact');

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

it('normalizes invalid heading-level attributes and property writes to null', async () => {
  const el = await fixture<LyraWidget>(html`<lr-widget label="Metrics" heading-level="bogus"></lr-widget>`);
  await el.updateComplete;
  expect(el.headingLevel).to.equal(null);
  expect(el.hasAttribute('heading-level')).to.equal(false);

  el.headingLevel = '3';
  await el.updateComplete;
  expect(el.getAttribute('heading-level')).to.equal('3');

  el.headingLevel = '9' as never;
  await el.updateComplete;
  expect(el.headingLevel).to.equal(null);
  expect(el.hasAttribute('heading-level')).to.equal(false);
});

it('supports fill-body flex-column layout and overflow-wrap on wrapped labels without affecting defaults', async () => {
  const el = await fixture<LyraWidget>(html`
    <lr-widget
      label="AnExtremelyLongUnbrokenWidgetLabelThatWrapsInsideNarrowHeaders"
      style="display: block; inline-size: 160px; block-size: 240px"
    >
      <div id="content" style="flex: 1 1 auto">Fill</div>
    </lr-widget>
  `);
  await el.updateComplete;
  const body = el.shadowRoot!.querySelector<HTMLElement>('[part="body"]')!;
  const label = el.shadowRoot!.querySelector<HTMLElement>('[part="label"]')!;
  // Unset regression: body stays block and label stays nowrap.
  expect(getComputedStyle(body).display).to.equal('block');
  expect(getComputedStyle(label).whiteSpace).to.equal('nowrap');

  el.fillBody = true;
  el.style.setProperty('--lr-widget-label-white-space', 'normal');
  await el.updateComplete;
  expect(el.hasAttribute('fill-body')).to.equal(true);
  expect(getComputedStyle(body).display).to.equal('flex');
  expect(getComputedStyle(body).flexDirection).to.equal('column');
  expect(getComputedStyle(body).minBlockSize).to.equal('0px');
  expect(getComputedStyle(label).overflowWrap).to.equal('anywhere');
  expect(label.scrollWidth).to.be.at.most(label.clientWidth + 1);
});

it('keeps fullscreen dismissal active on re-entrant reparent and clears scroll snapshots on cross-document adoption', async () => {
  const hostA = await fixture<HTMLDivElement>(html`<div></div>`);
  const hostB = await fixture<HTMLDivElement>(html`<div></div>`);
  const el = document.createElement('lr-widget') as LyraWidget;
  el.label = 'Live';
  el.expandable = true;
  el.fullscreen = true;
  hostA.append(el);
  await el.updateComplete;

  const surface = (el as unknown as { modalSurface: { disconnect: () => void } }).modalSurface;
  const origDisconnect = surface.disconnect.bind(surface);
  surface.disconnect = () => {
    origDisconnect();
    el.connectedCallback();
  };
  try {
    hostB.append(el);
    await el.updateComplete;
  } finally {
    surface.disconnect = origDisconnect;
  }

  // Adopting into another document clears cross-document scroll snapshots and openers.
  const iframe = document.createElement('iframe');
  document.body.append(iframe);
  try {
    const otherDoc = iframe.contentDocument!;
    const oldScroller = document.createElement('div');
    oldScroller.style.cssText = 'overflow:auto;height:50px';
    oldScroller.innerHTML = '<div style="height:400px"></div>';
    document.body.append(oldScroller);
    oldScroller.scrollTop = 120;
    (el as unknown as { savedScroll?: { doc: [number, number]; elements: Array<[Element, number, number]> } }).savedScroll = {
      doc: [0, 300],
      elements: [[oldScroller, 200, 0]],
    };
    otherDoc.body.append(el);
    el.fullscreen = false;
    await el.updateComplete;
    await new Promise((resolve) => requestAnimationFrame(() => resolve(undefined)));
    expect(oldScroller.scrollTop).to.equal(120);
    oldScroller.remove();
  } finally {
    iframe.remove();
  }
});

it('uses HighlightText for inset focus rings on pressed view toggles under forced colors', async () => {
  const { setForcedColors } = await import('../../../../test/wtr-media.js');
  const el = await fixture<LyraWidget>(html`
    <lr-widget label="Chart" .views=${[{ viewId: 'a', label: 'A' }, { viewId: 'b', label: 'B' }]}></lr-widget>
  `);
  await el.updateComplete;
  const active = el.shadowRoot!.querySelector<HTMLButtonElement>('[part="view-toggle"][aria-pressed="true"]')!;
  await setForcedColors('active');
  try {
    await focusByKeyboard(active);
    const probe = document.createElement('span');
    probe.style.outline = '1px solid HighlightText';
    el.parentElement!.append(probe);
    expect(getComputedStyle(active).outlineColor).to.equal(getComputedStyle(probe).outlineColor);
    probe.remove();
  } finally {
    await setForcedColors('none');
  }
});

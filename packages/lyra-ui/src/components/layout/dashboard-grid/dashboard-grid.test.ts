import { expectStaleAttribute } from '../../../../test/expected-stale-attributes.js';
import { expectLocaleFallback } from '../../../../test/expected-locale-fallbacks.js';
import { fixture, expect, html, waitUntil } from '@open-wc/testing';
import { sendKeys } from '@web/test-runner-commands';
import { LitElement, type PropertyValues } from 'lit';
import { ANNOUNCEMENT_SINK_ATTRIBUTE } from '../../../internal/announcer.js';
import '../../lr-dashboard-grid.js';
import type { LyraDashboardGrid } from '../../lr-dashboard-grid.js';
import type { LyraDashboardCell } from './layout.js';

// These fixtures deliberately verify that retired attributes remain inert.
expectStaleAttribute('lr-dashboard-grid', 'locked');

function twoCells(): LyraDashboardCell[] {
  return [
    { cellId: "a", x: 0, y: 0, w: 2, h: 1, label: "Alpha" },
    { cellId: "b", x: 2, y: 0, w: 2, h: 1, label: "Beta" },
  ];
}

async function settleChildReconciliation(el: LyraDashboardGrid): Promise<void> {
  await Promise.resolve();
  await Promise.resolve();
  await el.updateComplete;
  await Promise.resolve();
}

expectLocaleFallback('ar-EG', ['dashboardCellMoved', 'dashboardCellResized', 'dashboardGridLabel', 'noData']);

it('defaults to an empty layout, 12 columns, 80px rows, 8px gap, and collision="reject"', async () => {
  const el = (await fixture(
    html`<lr-dashboard-grid></lr-dashboard-grid>`
  )) as LyraDashboardGrid;
  expect(el.layout).to.deep.equal([]);
  expect(el.columns).to.equal(12);
  expect(el.rowHeight).to.equal(80);
  expect(el.gap).to.equal(8);
  expect(el.collision).to.equal("reject");
  expect(el.cellsDraggable).to.be.false;
  expect(el.cellsResizable).to.be.false;
  expect(el.readonly).to.be.false;
});

it("renders lr-empty with the noData message when layout is empty", async () => {
  const el = (await fixture(
    html`<lr-dashboard-grid></lr-dashboard-grid>`
  )) as LyraDashboardGrid;
  const empty = el.shadowRoot!.querySelector('[part="empty"]');
  expect(empty !== null).to.be.true;
  expect(empty!.tagName.toLowerCase()).to.equal("lr-empty");
  expect(empty!.getAttribute("heading")).to.equal("No data");
});

it("routes repeated announcements through a pre-mounted light-DOM sink and releases it", async () => {
  const el = (await fixture(
    html`<lr-dashboard-grid .layout=${twoCells()}></lr-dashboard-grid>`
  )) as LyraDashboardGrid;
  const selector = `[${ANNOUNCEMENT_SINK_ATTRIBUTE}="polite"]`;
  const sink = document.querySelector<HTMLElement>(selector)!;
  const mirror = el.shadowRoot!.querySelector<HTMLElement>(
    '[part="live-region"]'
  )!;

  expect(sink !== null, "the live region is mounted before interaction").to.be
    .true;
  expect(sink.childElementCount).to.equal(0);
  expect(mirror.getAttribute("aria-hidden")).to.equal("true");
  expect(mirror.hasAttribute("role")).to.be.false;
  expect(mirror.hasAttribute("aria-live")).to.be.false;

  const announcer = (
    el as unknown as {
      announcer: { announce(text: string, options: { force: boolean }): void };
    }
  ).announcer;
  announcer.announce("Alpha moved.", { force: true });
  announcer.announce("Alpha moved.", { force: true });
  await el.updateComplete;
  expect(Array.from(sink.children, (child) => child.textContent)).to.deep.equal(
    ["Alpha moved.", "Alpha moved."]
  );
  expect(mirror.textContent?.trim()).to.equal("Alpha moved.");

  el.remove();
  expect(document.querySelector(selector) === null).to.be.true;
  try {
    document.body.append(el);
    expect(
      document.querySelector<HTMLElement>(selector)?.childElementCount
    ).to.equal(0);
  } finally {
    el.remove();
  }
});

it("keeps keyboard-navigation feedback silent when the host or a composed ancestor is accessibility-excluded", async () => {
  const scenarios: Array<{
    label: string;
    exclude(host: LyraDashboardGrid, ancestor: HTMLElement): void;
  }> = [
    {
      label: "hidden host",
      exclude: (host) => {
        host.hidden = true;
      },
    },
    {
      label: "inert composed ancestor",
      exclude: (_host, ancestor) => {
        ancestor.setAttribute("inert", "");
      },
    },
    {
      label: "case-insensitive aria-hidden composed ancestor",
      exclude: (_host, ancestor) => {
        ancestor.setAttribute("aria-hidden", " TRUE ");
      },
    },
    {
      label: "display-none composed ancestor",
      exclude: (_host, ancestor) => {
        ancestor.style.display = "none";
      },
    },
  ];

  for (const scenario of scenarios) {
    const ancestor = document.createElement("div");
    const root = ancestor.attachShadow({ mode: "open" });
    root.append(document.createElement("slot"));
    const el = document.createElement("lr-dashboard-grid") as LyraDashboardGrid;
    el.layout = twoCells();
    ancestor.append(el);
    document.body.append(ancestor);

    try {
      await el.updateComplete;
      const sink = document.querySelector<HTMLElement>(
        `[${ANNOUNCEMENT_SINK_ATTRIBUTE}="polite"]`
      )!;
      const announcer = (
        el as unknown as {
          announcer: { throttleMs: number };
        }
      ).announcer;
      announcer.throttleMs = 0;
      scenario.exclude(el, ancestor);

      el.shadowRoot!.querySelector<HTMLElement>(
        '[data-cell-id="a"]'
      )!.dispatchEvent(
        new KeyboardEvent("keydown", {
          key: "ArrowRight",
          bubbles: true,
          cancelable: true,
        })
      );
      // wait-reason: negative assertion: the keystroke must not leak a child to the sink
      await new Promise<void>((resolve) => setTimeout(resolve, 20));

      expect(sink.childElementCount, scenario.label).to.equal(0);
    } finally {
      ancestor.remove();
    }
  }
});

it("is accessible in the empty state", async () => {
  const el = (await fixture(
    html`<lr-dashboard-grid></lr-dashboard-grid>`
  )) as LyraDashboardGrid;
  await expect(el).to.be.accessible();
});

it("themes collision state independently through --lr-dashboard-grid-collision-outline-color", async () => {
  const el = (await fixture(
    html`<lr-dashboard-grid .layout=${twoCells()}></lr-dashboard-grid>`
  )) as LyraDashboardGrid;
  await el.updateComplete;
  const cell = el.shadowRoot!.querySelector<HTMLElement>('[part="cell"]')!;
  const probe = document.createElement("span");
  probe.style.color = "var(--lr-color-danger)";
  el.shadowRoot!.append(probe);
  const danger = getComputedStyle(probe).color;
  probe.remove();
  cell.toggleAttribute("data-collision", true);
  expect(getComputedStyle(cell).outlineColor).to.equal(danger);
  el.style.setProperty("--lr-dashboard-grid-collision-outline-color", "rgb(11, 22, 33)");
  expect(getComputedStyle(cell).outlineColor).to.equal("rgb(11, 22, 33)");
});

it('cascades --lr-dashboard-grid-cell-hover-outline-color onto [part="cell"]', async () => {
  const el = (await fixture(
    html`<lr-dashboard-grid .layout=${twoCells()}></lr-dashboard-grid>`
  )) as LyraDashboardGrid;
  await el.updateComplete;
  el.style.setProperty(
    "--lr-dashboard-grid-cell-hover-outline-color",
    "rgb(21, 43, 65)"
  );
  const cell = el.shadowRoot!.querySelector('[part="cell"]') as HTMLElement;
  expect(
    getComputedStyle(cell)
      .getPropertyValue("--lr-dashboard-grid-cell-hover-outline-color")
      .trim()
  ).to.equal("rgb(21, 43, 65)");
});

it("themes the live drag elevation through a component-scoped interaction-shadow hook", async () => {
  const el = (await fixture(
    html`<lr-dashboard-grid
      cells-draggable
      style="--lr-dashboard-grid-interaction-shadow: rgb(21, 43, 65) 0 0 0 7px"
      .layout=${twoCells()}
    ></lr-dashboard-grid>`
  )) as LyraDashboardGrid;
  const cell = el.shadowRoot!.querySelector('[part="cell"]') as HTMLElement;
  cell.setPointerCapture = () => {};
  cell.dispatchEvent(
    new PointerEvent("pointerdown", {
      isPrimary: true,
      pointerId: 91,
      clientX: 0,
      clientY: 0,
      bubbles: true,
    })
  );

  expect(getComputedStyle(cell).boxShadow).to.include("rgb(21, 43, 65)");

  window.dispatchEvent(new PointerEvent("pointerup", { pointerId: 91 }));
});

it("chains willUpdate() to super.willUpdate() so a mixin layered under LyraElement would still run", async () => {
  // No shared mixin actually overrides willUpdate() today, so the only way to prove the chain is
  // live (rather than grepping source text for the call) is to patch the base-class hook itself
  // -- the exact hook a future mixin would extend -- and confirm it actually fires.
  const hadOwn = Object.prototype.hasOwnProperty.call(
    LitElement.prototype,
    "willUpdate"
  );
  const original = (
    LitElement.prototype as unknown as {
      willUpdate?: (changed: PropertyValues) => void;
    }
  ).willUpdate;
  const calledBy = new Set<string>();
  (
    LitElement.prototype as unknown as {
      willUpdate: (changed: PropertyValues) => void;
    }
  ).willUpdate = function (this: LitElement, changed: PropertyValues) {
    calledBy.add((this as unknown as Element).localName);
    original?.call(this, changed);
  };
  try {
    const el = (await fixture(
      html`<lr-dashboard-grid .layout=${twoCells()}></lr-dashboard-grid>`
    )) as LyraDashboardGrid;
    await el.updateComplete;
    expect(calledBy.has("lr-dashboard-grid")).to.be.true;
  } finally {
    if (hadOwn) {
      (LitElement.prototype as unknown as { willUpdate: unknown }).willUpdate =
        original;
    } else {
      delete (LitElement.prototype as unknown as { willUpdate?: unknown })
        .willUpdate;
    }
  }
});

it('formats move and resize announcement coordinates with the effective locale', async () => {
  const el = (await fixture(
    html`<lr-dashboard-grid
      lang="ar-EG"
      cells-draggable
      cells-resizable
    ></lr-dashboard-grid>`
  )) as LyraDashboardGrid;
  el.layout = [{ cellId: 'a', x: 0, y: 0, w: 1, h: 1, label: 'Alpha' }];
  await el.updateComplete;
  const cell = el.shadowRoot!.querySelector('[part="cell"]') as HTMLElement;
  const announcer = (
    el as unknown as {
      announcer: { pendingText?: string };
    }
  ).announcer;
  const number = new Intl.NumberFormat('ar-EG');
  let proposedLayout: readonly LyraDashboardCell[] | undefined;
  el.addEventListener('lr-layout-change', (event) => {
    proposedLayout = event.detail.layout;
  });

  cell.dispatchEvent(
    new KeyboardEvent('keydown', {
      key: 'ArrowRight',
      ctrlKey: true,
      bubbles: true,
      cancelable: true,
    })
  );
  el.layout = proposedLayout!;
  await el.updateComplete;
  expect(announcer.pendingText).to.include(number.format(2));
  expect(announcer.pendingText).to.include(number.format(1));

  proposedLayout = undefined;
  cell.dispatchEvent(
    new KeyboardEvent('keydown', {
      key: 'ArrowDown',
      ctrlKey: true,
      shiftKey: true,
      bubbles: true,
      cancelable: true,
    })
  );
  el.layout = proposedLayout!;
  await el.updateComplete;
  expect(announcer.pendingText).to.include(number.format(2));
  expect(announcer.pendingText).to.include(number.format(1));
});

it("does not start a cell drag from a pointerdown on an interactive control inside the cell", async () => {
  // Cell content is *slotted* light DOM (`<slot name="cell-{id}">`) while the drag listener sits on
  // a `[part="cell"]` wrapper inside the shadow root. `wrapper.contains(lightDomButton)` is
  // therefore always false -- `contains()` walks the node tree, not the flat tree -- so the
  // "don't drag when the user grabbed a control" guard could never fire, and every button/input
  // click inside a dashboard cell started a drag instead of activating the control.
  const el = (await fixture(html`
    <lr-dashboard-grid
      cells-draggable
      row-height="50"
      gap="8"
      .layout=${[{ cellId: "a", x: 0, y: 2, w: 1, h: 1 }]}
    >
      <div cell-id="a"><button type="button">Refresh</button></div>
    </lr-dashboard-grid>
  `)) as LyraDashboardGrid;
  await el.updateComplete;

  const wrapper = el.shadowRoot!.querySelector('[part="cell"]') as HTMLElement;
  wrapper.setPointerCapture = () => {};
  const button = el.querySelector("button") as HTMLButtonElement;

  let moved = 0;
  el.addEventListener("lr-cell-move", () => moved++);

  // Composed + bubbling, exactly as a real pointerdown on the slotted button reaches the wrapper.
  button.dispatchEvent(
    new PointerEvent("pointerdown", {
      isPrimary: true,
      pointerId: 7,
      clientX: 0,
      clientY: 0,
      bubbles: true,
      composed: true,
    })
  );
  window.dispatchEvent(
    new PointerEvent("pointermove", { pointerId: 7, clientX: 0, clientY: 116 })
  );
  window.dispatchEvent(
    new PointerEvent("pointerup", { pointerId: 7, clientX: 0, clientY: 116 })
  );
  await el.updateComplete;

  expect(
    moved,
    "grabbing a button inside a cell must not drag the cell"
  ).to.equal(0);
});

it("rejects drag admission through labels, disabled controls, editable content, links, and nested shadow controls", async () => {
  const nestedTag = "x-dashboard-grid-shadow-control";
  if (!customElements.get(nestedTag)) {
    customElements.define(
      nestedTag,
      class extends HTMLElement {
        constructor() {
          super();
          const root = this.attachShadow({ mode: "open" });
          const button = document.createElement("button");
          button.textContent = "Nested action";
          root.append(button);
        }
      }
    );
  }
  const el = (await fixture(html`
    <lr-dashboard-grid
      cells-draggable
      .layout=${[{ cellId: "a", x: 0, y: 0, w: 1, h: 1 }]}
    >
      <div cell-id="a"></div>
    </lr-dashboard-grid>
  `)) as LyraDashboardGrid;
  await el.updateComplete;
  const content = el.querySelector('[cell-id="a"]')!;
  const label = document.createElement("label");
  label.textContent = "Label";
  const disabledButton = document.createElement("button");
  disabledButton.disabled = true;
  const editable = document.createElement("div");
  editable.setAttribute("contenteditable", "true");
  const link = document.createElement("a");
  link.href = "#target";
  const nested = document.createElement(nestedTag);
  content.append(label, disabledButton, editable, link, nested);
  const nestedButton = nested.shadowRoot!.querySelector("button")!;
  const wrapper = el.shadowRoot!.querySelector('[part="cell"]') as HTMLElement;
  wrapper.setPointerCapture = () => {};

  const targets: Array<[string, Element]> = [
    ["label", label],
    ["disabled button", disabledButton],
    ["contenteditable", editable],
    ["link", link],
    ["nested shadow button", nestedButton],
  ];
  for (const [index, [name, target]] of targets.entries()) {
    target.dispatchEvent(
      new PointerEvent("pointerdown", {
        isPrimary: true,
        pointerId: 500 + index,
        button: 0,
        bubbles: true,
        composed: true,
      })
    );
    expect(wrapper.hasAttribute("data-dragging"), name).to.be.false;
  }
});

// Regression: [part="cell"][data-collision] and [part="cell"]:focus-visible are both (0,2,0) and
// both declare `outline`/`outline-offset`, and the collision rule is written later -- so a focused
// cell that entered the collision preview lost its focus indicator outright. The danger outline
// winning the OUTLINE channel is the right call (it is the more urgent signal, and it is the only
// channel that state has), so the fix does not reorder them; it gives focus a second channel
// instead. Collision is only ever set during a drag/resize preview, which is exactly when a
// keyboard user most needs to know which tile they are holding.
describe("collision preview must not erase the focus indicator", () => {
  async function focusedGrid(): Promise<{
    el: LyraDashboardGrid;
    cell: HTMLElement;
    other: HTMLElement;
  }> {
    const wrapper = (await fixture(html`
      <div style="--lr-dashboard-grid-collision-outline-color: rgb(9, 9, 9)">
        <button type="button">before</button>
        <lr-dashboard-grid cells-draggable></lr-dashboard-grid>
      </div>
    `)) as HTMLElement;
    const el = wrapper.querySelector(
      "lr-dashboard-grid"
    ) as LyraDashboardGrid;
    el.layout = twoCells();
    await el.updateComplete;
    const cells = el.shadowRoot!.querySelectorAll<HTMLElement>('[part="cell"]');
    const cell = cells[0]!;
    (wrapper.querySelector("button") as HTMLElement).focus();
    let guard = 0;
    while (guard++ < 8 && el.shadowRoot!.activeElement !== cell) {
      await sendKeys({ press: "Tab" });
    }
    expect(
      el.shadowRoot!.activeElement === cell,
      "Tab must reach the first cell"
    ).to.equal(true);
    return { el, cell, other: cells[1]! };
  }

  it("keeps the danger outline while a colliding cell is focused", async () => {
    const { cell } = await focusedGrid();
    const focusRing = getComputedStyle(cell).outlineColor;
    expect(focusRing, "sanity: a focused cell must draw a ring").to.not.equal(
      "rgb(9, 9, 9)"
    );
    cell.setAttribute("data-collision", "");
    expect(
      getComputedStyle(cell).outlineColor,
      "the collision outline is the more urgent signal and keeps the outline channel"
    ).to.equal("rgb(9, 9, 9)");
  });

  it("still renders a focus indicator on a colliding FOCUSED cell, on a second channel", async () => {
    const { cell, other } = await focusedGrid();
    const focusRing = getComputedStyle(cell).outlineColor;
    expect(
      getComputedStyle(cell).boxShadow,
      "sanity: a plain focused cell needs no second channel"
    ).to.equal("none");

    cell.setAttribute("data-collision", "");
    const shadow = getComputedStyle(cell).boxShadow;
    expect(
      shadow,
      "a focused colliding cell must still say it is focused somehow"
    ).to.not.equal("none");
    expect(
      shadow.includes(focusRing),
      `expected the focus ring colour ${focusRing} in ${shadow}`
    ).to.equal(true);

    // ...and it is the FOCUS that draws it, not the collision: an unfocused colliding cell stays
    // exactly as it was.
    other.setAttribute("data-collision", "");
    expect(getComputedStyle(other).boxShadow).to.equal("none");
    expect(getComputedStyle(other).outlineColor).to.equal("rgb(9, 9, 9)");
  });

  it("preserves the drag/resize lift shadow underneath that focus ring", async () => {
    const { cell } = await focusedGrid();
    cell.setAttribute("data-dragging", "");
    const lift = getComputedStyle(cell).boxShadow;
    expect(lift, "sanity: a dragged cell rides on the overlay shadow").to.not.equal(
      "none"
    );
    cell.setAttribute("data-collision", "");
    const combined = getComputedStyle(cell).boxShadow;
    expect(
      combined.includes(lift),
      `expected the lift shadow ${lift} to survive inside ${combined}`
    ).to.equal(true);
  });
});

it('reads the collision outline width from --lr-border-width-medium, not the generic --lr-size-2px scale (regression: theming purpose)', async () => {
  const el = (await fixture(html`
    <lr-dashboard-grid data-lr-theme-scope
      style="--lr-theme-border-width-medium: 12px; --lr-theme-size-2px: 22px;"
    ></lr-dashboard-grid>
  `)) as LyraDashboardGrid;
  el.layout = twoCells();
  await el.updateComplete;
  const cell = el.shadowRoot!.querySelector('[part="cell"]') as HTMLElement;
  cell.setAttribute('data-collision', '');
  // A consumer retuning the documented --lr-theme-border-width-medium input must move this
  // outline (matching the sibling [part='cell']:hover outline, which already tracks
  // --lr-border-width-thin); retuning the unrelated --lr-theme-size-2px sizing scale must not.
  expect(getComputedStyle(cell).outlineWidth).to.equal('12px');
  expect(getComputedStyle(cell).outlineOffset).to.equal('12px');
});

// box-sizing does not inherit across the slot boundary, so an adopted tile keeps the outer tree's
// value -- the UA's content-box unless the author set otherwise -- and the cell's three percentage
// allocations would then describe its CONTENT box. The flex cell plus min-inline-size: 0 shrinks a
// shrinkable tile back inside on its own; a tile the author pinned with flex-shrink: 0 has nothing
// to absorb the overshoot, which is what the border-box declaration in the rule guarantees.
it('keeps an adopted cell child inside its grid cell, padding and all', async () => {
  const layout: LyraDashboardCell[] = [
    { cellId: 'a', x: 0, y: 0, w: 4, h: 1, label: 'Alpha' },
    { cellId: 'b', x: 0, y: 1, w: 4, h: 1, label: 'Beta' },
  ];
  const el = (await fixture(
    html`<lr-dashboard-grid style="inline-size: 600px" .layout=${layout}>
      <div cell-id="a" style="padding: 16px; border: 2px solid">Alpha</div>
      <div cell-id="b" style="padding: 16px; border: 2px solid; flex-shrink: 0">Beta</div>
    </lr-dashboard-grid>`
  )) as LyraDashboardGrid;
  await settleChildReconciliation(el);

  for (const cellId of ['a', 'b']) {
    const cell = el.shadowRoot!.querySelector(
      `[part="cell"][data-cell-id="${cellId}"]`
    ) as HTMLElement;
    const tile = el.querySelector(`[cell-id="${cellId}"]`) as HTMLElement;
    expect(cell !== null && tile !== null, `cell ${cellId} and its tile both render`).to.be.true;
    expect(
      tile.getBoundingClientRect().width,
      `cell ${cellId}'s tile fills its allocation rather than overflowing it`
    ).to.be.closeTo(cell.getBoundingClientRect().width, 0.5);
  }
});

describe("readonly and the retired locked attribute", () => {
  /** Whether the single cell renders the pointer resize grip and its action floor. */
  const gestures = (el: LyraDashboardGrid): string => {
    const cell = el.shadowRoot!.querySelector('[part="cell"]') as HTMLElement;
    return JSON.stringify({
      handle: el.shadowRoot!.querySelector('[part="resize-handle"]') !== null,
      resizable: cell.hasAttribute("data-resizable"),
    });
  };
  async function grid(markup: ReturnType<typeof html>): Promise<LyraDashboardGrid> {
    const el = (await fixture(markup)) as LyraDashboardGrid;
    el.layout = [{ cellId: "a", x: 0, y: 0, w: 2, h: 2 }];
    await el.updateComplete;
    return el;
  }

  it("disables every gesture grid-wide through readonly, reflecting it", async () => {
    let el!: LyraDashboardGrid;
    let open!: LyraDashboardGrid;
    open = await grid(html`<lr-dashboard-grid cells-draggable cells-resizable></lr-dashboard-grid>`);
    el = await grid(
      html`<lr-dashboard-grid cells-draggable cells-resizable readonly></lr-dashboard-grid>`
    );
    expect(el.readonly).to.equal(true);
    expect('locked' in el).to.equal(false);
    expect(el.hasAttribute("readonly")).to.equal(true);
    expect(gestures(el)).to.not.equal(gestures(open));
    expect(JSON.parse(gestures(el)).handle).to.equal(false);
  });

  it("ignores locked while canonical readonly disables gestures", async () => {
    const canonical = await grid(
      html`<lr-dashboard-grid cells-draggable cells-resizable readonly></lr-dashboard-grid>`
    );
    const aliased: LyraDashboardGrid[] = [];
    for (let index = 0; index < 2; index += 1) {
      aliased.push(
        await grid(html`<lr-dashboard-grid cells-draggable cells-resizable locked></lr-dashboard-grid>`)
      );
    }
    for (const el of aliased) {
      expect(el.readonly).to.equal(false);
      expect(el.hasAttribute("readonly")).to.equal(false);
      expect(gestures(el)).to.not.equal(gestures(canonical));
    }
  });

  it("ignores locked attribute changes after the first render", async () => {
    const el = await grid(html`<lr-dashboard-grid locked cells-resizable></lr-dashboard-grid>`);
    expect(el.hasAttribute("readonly")).to.equal(false);
    el.removeAttribute("locked");
    await el.updateComplete;
    expect(el.readonly).to.equal(false);
    expect(el.hasAttribute("readonly")).to.equal(false);
    expect(JSON.parse(gestures(el)).handle).to.equal(true);
    el.setAttribute("locked", "");
    await el.updateComplete;
    expect(el.readonly).to.equal(false);
  });
});

describe("row-height and gap accept CSS lengths", () => {
  async function populated(markup: ReturnType<typeof html>): Promise<LyraDashboardGrid> {
    const el = (await fixture(markup)) as LyraDashboardGrid;
    el.layout = [{ cellId: "a", x: 0, y: 0, w: 1, h: 1 }];
    await el.updateComplete;
    return el;
  }
  const computed = (el: LyraDashboardGrid): string[] => {
    const base = el.shadowRoot!.querySelector('[part="base"]') as HTMLElement;
    return [
      base.style.getPropertyValue("--_lr-dashboard-grid-computed-row-height"),
      base.style.getPropertyValue("--_lr-dashboard-grid-computed-gap"),
    ];
  };

  it("keeps numeric attributes as numbers of pixels", async () => {
    const el = await populated(
      html`<lr-dashboard-grid row-height="40" gap="4"></lr-dashboard-grid>`
    );
    expect(el.rowHeight).to.equal(40);
    expect(el.gap).to.equal(4);
    expect(computed(el)).to.deep.equal(["40px", "4px"]);
  });

  it("resolves rem against the root and em against the grid's own font size", async () => {
    const rootPx = parseFloat(getComputedStyle(document.documentElement).fontSize);
    const el = await populated(
      html`<lr-dashboard-grid
        style="font-size: 20px"
        row-height="3rem"
        gap="0.5em"
      ></lr-dashboard-grid>`
    );
    expect(el.rowHeight).to.equal("3rem");
    expect(el.gap).to.equal("0.5em");
    expect(computed(el)).to.deep.equal([`${3 * rootPx}px`, "10px"]);
    el.rowHeight = "72px";
    await el.updateComplete;
    expect(computed(el)[0]).to.equal("72px");
  });

  it("falls back to the defaults for an unresolvable length, as for an invalid number", async () => {
    const el = await populated(
      html`<lr-dashboard-grid row-height="tall" gap="calc(1px + 1px)"></lr-dashboard-grid>`
    );
    expect(computed(el)).to.deep.equal(["80px", "8px"]);
    const empty = await populated(html`<lr-dashboard-grid gap=""></lr-dashboard-grid>`);
    expect(empty.gap, "a blank value gives the default, like a removed attribute").to.equal(8);
    expect(computed(empty)[1]).to.equal("8px");
  });
});

describe('populated accessibility', () => {
  it('is accessible with widget cells and during a colliding drag preview', async () => {
    const host = await fixture<HTMLDivElement>(html`<div style="inline-size: 640px">
      <lr-dashboard-grid cells-draggable cells-resizable collision="reject" columns="4"></lr-dashboard-grid>
    </div>`);
    const el = host.querySelector('lr-dashboard-grid') as LyraDashboardGrid;
    el.layout = [
      { cellId: 'a', x: 0, y: 0, w: 1, h: 1, label: 'Users', widget: { type: 'stat', props: { label: 'Users', value: '12' } } },
      { cellId: 'b', x: 1, y: 0, w: 1, h: 1, label: 'Revenue', widget: { type: 'stat', props: { label: 'Revenue', value: '40' } } },
    ];
    await settleChildReconciliation(el);
    const renderers = [...el.querySelectorAll('lr-widget, lr-widget-renderer')] as unknown as { updateComplete: Promise<unknown> }[];
    await Promise.all(renderers.map((node) => node.updateComplete));
    expect(el.querySelectorAll('lr-widget')).to.have.lengthOf(2);
    expect(el.shadowRoot!.querySelectorAll('[part="resize-handle"]')).to.have.lengthOf(2);
    // A one-row cell clips each stat, so each body becomes a keyboard scroll stop once measured.
    const bodies = [...el.querySelectorAll('lr-widget')].map((widget) => widget.shadowRoot?.querySelector('[part="body"]') ?? null);
    await waitUntil(() => bodies.every((body) => body?.getAttribute('tabindex') === '0'), 'each clipped widget body takes a tab stop');
    await expect(el).to.be.accessible();

    const cellA = el.shadowRoot!.querySelector<HTMLElement>('[data-cell-id="a"]')!;
    const cellB = el.shadowRoot!.querySelector<HTMLElement>('[data-cell-id="b"]')!;
    const offset = cellB.getBoundingClientRect().left - cellA.getBoundingClientRect().left;
    cellA.setPointerCapture = () => {};
    cellA.releasePointerCapture = () => {};
    cellA.dispatchEvent(new PointerEvent('pointerdown', { isPrimary: true, pointerId: 7, clientX: 0, clientY: 0, bubbles: true }));
    window.dispatchEvent(new PointerEvent('pointermove', { pointerId: 7, clientX: offset, clientY: 0 }));
    await waitUntil(() => cellA.hasAttribute('data-collision'), 'the drag preview reports a collision');
    expect(cellA.hasAttribute('data-dragging')).to.equal(true);
    await expect(el).to.be.accessible();
    window.dispatchEvent(new PointerEvent('pointercancel', { pointerId: 7 }));
    await el.updateComplete;
    expect(cellA.hasAttribute('data-dragging')).to.equal(false);
  });

  it('repairs focus when removing a cell whose slotted control holds focus or when emptying the layout', async () => {
    const runtime = globalThis as typeof globalThis & { litIssuedWarnings?: Set<string> };
    const originalWarnings = runtime.litIssuedWarnings;
    // The test intentionally shrinks layout while authored children remain connected to verify focus repair.
    runtime.litIssuedWarnings = new Set([...(originalWarnings ?? []), 'lyra-dashboard-grid-unmatched-authored-cell']);
    try {
      const el = await fixture<LyraDashboardGrid>(html`
        <lr-dashboard-grid columns="4">
          <div cell-id="a"><button id="del" type="button">Delete</button></div>
          <div cell-id="b">Beta content</div>
        </lr-dashboard-grid>
      `);
      el.layout = twoCells();
      await settleChildReconciliation(el);

      const button = el.querySelector<HTMLButtonElement>('#del')!;
      button.focus();
      expect(document.activeElement?.id).to.equal('del');

      el.layout = [twoCells()[1]!];
      await settleChildReconciliation(el);
      expect(el.shadowRoot!.activeElement?.getAttribute('data-cell-id')).to.equal('b');

      el.layout = [];
      await settleChildReconciliation(el);
      expect(el.shadowRoot!.activeElement?.getAttribute('part')).to.equal('base');
    } finally {
      runtime.litIssuedWarnings = originalWarnings;
    }
  });

  it('forwards and updates strings on generated default widgets and renderers', async () => {
    const el = await fixture<LyraDashboardGrid>(html`<lr-dashboard-grid columns="4"></lr-dashboard-grid>`);
    el.strings = { widgetExpandToFullscreen: 'Plein ecran', panelToggle: 'Basculer' };
    el.layout = [
      { cellId: 'a', x: 0, y: 0, w: 2, h: 1, label: 'Metrics', widget: { type: 'stat', props: { label: 'Metrics', value: '7' } } },
    ];
    await settleChildReconciliation(el);

    const widget = el.querySelector('lr-widget') as HTMLElement & { strings?: Record<string, string>; updateComplete?: Promise<unknown> };
    const renderer = el.querySelector('lr-widget-renderer') as HTMLElement & { strings?: Record<string, string>; updateComplete?: Promise<unknown> };
    await Promise.all([widget.updateComplete, renderer.updateComplete]);
    expect(widget.strings?.['widgetExpandToFullscreen']).to.equal('Plein ecran');
    expect(renderer.strings?.['panelToggle']).to.equal('Basculer');

    el.strings = { widgetExpandToFullscreen: 'Vollbild', panelToggle: 'Umschalten' };
    await el.updateComplete;
    await Promise.all([widget.updateComplete, renderer.updateComplete]);
    expect(widget.strings?.['widgetExpandToFullscreen']).to.equal('Vollbild');
    expect(renderer.strings?.['panelToggle']).to.equal('Umschalten');
  });
});

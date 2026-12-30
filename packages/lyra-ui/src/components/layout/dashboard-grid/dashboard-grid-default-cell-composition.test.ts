import { expectStaleAttribute } from '../../../../test/expected-stale-attributes.js';
import { expectDevWarning } from '../../../../test/expected-dev-warnings.js';
import { expectLocaleFallback } from '../../../../test/expected-locale-fallbacks.js';
import { fixture, expect, html } from '@open-wc/testing';
import { tag } from '../../../internal/prefix.js';
import '../../lr-dashboard-grid.js';
import type { LyraDashboardGrid } from '../../lr-dashboard-grid.js';
import type { LyraDashboardCell } from './layout.js';

// These fixtures deliberately verify that retired attributes remain inert.
expectStaleAttribute('lr-dashboard-grid', 'locked');
// A grid moved into a frame without Lyra builds its default cells there.
for (const name of ['widget', 'widget-renderer']) expectDevWarning(`lyra-other-window:${tag(name)}`);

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

function createRealmFrame(): {
  iframe: HTMLIFrameElement;
  frameDocument: Document;
  frameWindow: Window;
} {
  const iframe = document.createElement("iframe");
  document.body.append(iframe);
  const frameDocument = iframe.contentDocument;
  const frameWindow = iframe.contentWindow;
  if (!frameDocument || !frameWindow) {
    iframe.remove();
    throw new Error(
      "Could not create an iframe realm for the dashboard-grid test."
    );
  }
  return { iframe, frameDocument, frameWindow };
}

type CssEscapeHost = { escape?: (identifier: string) => string };

function replaceCssEscape(
  target: CssEscapeHost,
  replacement: CssEscapeHost["escape"]
): () => void {
  const previous = Object.getOwnPropertyDescriptor(target, "escape");
  Object.defineProperty(target, "escape", {
    configurable: true,
    writable: true,
    value: replacement,
  });
  return () => {
    if (previous) Object.defineProperty(target, "escape", previous);
    else Reflect.deleteProperty(target, "escape");
  };
}

expectLocaleFallback('ar-EG', ['dashboardCellMoved', 'dashboardCellResized', 'dashboardGridLabel', 'noData']);

describe("grid placement", () => {
  it("uses cellId as the public dashboard-cell identity", async () => {
    const el = await fixture<LyraDashboardGrid>(html`
      <lr-dashboard-grid></lr-dashboard-grid>
    `);
    el.layout = [
      { cellId: "revenue", x: 0, y: 0, w: 1, h: 1 },
    ] as unknown as LyraDashboardCell[];
    await el.updateComplete;

    expect(
      el.shadowRoot!.querySelector('[part="cell"]')?.getAttribute("data-cell-id")
    ).to.equal("revenue");
  });

  it("places a cell via grid-column/grid-row derived from x/y/w/h", async () => {
    const el = (await fixture(
      html`<lr-dashboard-grid></lr-dashboard-grid>`
    )) as LyraDashboardGrid;
    el.layout = [{ cellId: "a", x: 1, y: 2, w: 3, h: 4 }];
    await el.updateComplete;
    const cellEl = el.shadowRoot!.querySelector('[part="cell"]') as HTMLElement;
    expect(cellEl.style.gridColumn).to.equal("2 / span 3");
    expect(cellEl.style.gridRow).to.equal("3 / span 4");
  });

  it("keeps computed geometry private so author-facing CSS properties retain cascade authority", async () => {
    const el = (await fixture(
      html`<lr-dashboard-grid
        columns="6"
        row-height="40"
        gap="4"
      ></lr-dashboard-grid>`
    )) as LyraDashboardGrid;
    el.layout = [{ cellId: "a", x: 0, y: 0, w: 1, h: 1 }];
    await el.updateComplete;
    const base = el.shadowRoot!.querySelector('[part="base"]') as HTMLElement;
    expect(base.style.getPropertyValue("--lr-dashboard-grid-columns")).to.equal(
      ""
    );
    expect(
      base.style.getPropertyValue("--lr-dashboard-grid-row-height")
    ).to.equal("");
    expect(base.style.getPropertyValue("--lr-dashboard-grid-gap")).to.equal("");
    expect(
      base.style.getPropertyValue("--_lr-dashboard-grid-computed-columns")
    ).to.equal("6");
    expect(
      base.style.getPropertyValue("--_lr-dashboard-grid-computed-row-height")
    ).to.equal("40px");
    expect(
      base.style.getPropertyValue("--_lr-dashboard-grid-computed-gap")
    ).to.equal("4px");

    el.style.setProperty("--lr-dashboard-grid-columns", "3");
    el.style.setProperty("--lr-dashboard-grid-row-height", "31px");
    el.style.setProperty("--lr-dashboard-grid-gap", "7px");
    const computed = getComputedStyle(base);
    expect(computed.gridTemplateColumns.split(" ")).to.have.length(3);
    expect(computed.gridAutoRows).to.equal("31px");
    expect(computed.gap).to.equal("7px");
  });

  it("renders cells in row-major order regardless of layout array order", async () => {
    const el = (await fixture(
      html`<lr-dashboard-grid></lr-dashboard-grid>`
    )) as LyraDashboardGrid;
    el.layout = [
      { cellId: "second", x: 0, y: 1, w: 1, h: 1 },
      { cellId: "first", x: 0, y: 0, w: 1, h: 1 },
    ];
    await el.updateComplete;
    const ids = Array.from(
      el.shadowRoot!.querySelectorAll('[part="cell"]')
    ).map((c) => c.getAttribute("data-cell-id"));
    expect(ids).to.deep.equal(["first", "second"]);
  });

  it("normalizes non-finite public cell geometry before it reaches CSS layout", async () => {
    const el = (await fixture(
      html`<lr-dashboard-grid></lr-dashboard-grid>`
    )) as LyraDashboardGrid;
    el.layout = [
      {
        cellId: "bad",
        x: Number.NaN,
        y: Number.POSITIVE_INFINITY,
        w: Number.NEGATIVE_INFINITY,
        h: Number.NaN,
      },
    ];
    await el.updateComplete;
    const cell = el.shadowRoot!.querySelector('[part="cell"]') as HTMLElement;
    expect(cell.style.gridColumn).to.equal("1 / span 1");
    expect(cell.style.gridRow).to.equal("1 / span 1");
    expect(cell.getAttribute("style")).to.not.include("NaN");
    expect(cell.getAttribute("style")).to.not.include("Infinity");
  });

  it("admits a bounded unique schema snapshot while retaining valid records around malformed input", async () => {
    const el = (await fixture(
      html`<lr-dashboard-grid></lr-dashboard-grid>`
    )) as LyraDashboardGrid;
    const hostile = { cellId: "hostile", y: 1, w: 1, h: 1 };
    Object.defineProperty(hostile, "x", {
      get: () => {
        throw new Error("hostile x");
      },
    });
    (el as unknown as { layout: unknown }).layout = [
      { cellId: "a", x: 1, y: 0, w: 1, h: 1, label: "first" },
      null,
      { cellId: "a", x: 4, y: 4, w: 1, h: 1, label: "duplicate" },
      { cellId: 9, x: 0, y: 0, w: 1, h: 1 },
      hostile,
      { cellId: "tail", x: 2, y: 1, w: 1, h: 1 },
    ];
    await el.updateComplete;

    expect(el.layout.map((cell) => cell.cellId)).to.deep.equal(["a", "tail"]);
    expect(el.layout[0]).to.deep.include({ x: 1, label: "first" });
    expect(el.layout[1]).to.deep.include({ x: 2, y: 1 });
    expect(
      Array.from(el.shadowRoot!.querySelectorAll('[part="cell"]'), (cell) =>
        cell.getAttribute("data-cell-id")
      )
    ).to.deep.equal(["a", "tail"]);
    expect(el.querySelectorAll('[data-cell-id="a"]')).to.have.length(1);
  });

  it("normalizes foreign property and attribute collision values to reject", async () => {
    const el = (await fixture(
      html`<lr-dashboard-grid collision="push"></lr-dashboard-grid>`
    )) as LyraDashboardGrid;
    expect(el.collision).to.equal("push");

    (el as unknown as { collision: unknown }).collision = "pushy";
    expect(el.collision).to.equal("reject");
    el.setAttribute("collision", "foreign");
    await el.updateComplete;
    expect(el.collision).to.equal("reject");
  });

  it("normalizes non-finite geometry and constraints before placement events and layout snapshots", async () => {
    const el = (await fixture(
      html`<lr-dashboard-grid cells-draggable></lr-dashboard-grid>`
    )) as LyraDashboardGrid;
    el.layout = [
      {
        cellId: "bad",
        x: Number.NaN,
        y: Number.POSITIVE_INFINITY,
        w: Number.NaN,
        h: Number.NEGATIVE_INFINITY,
        minW: Number.NaN,
        maxW: Number.POSITIVE_INFINITY,
        minH: Number.NaN,
        maxH: Number.POSITIVE_INFINITY,
      },
    ];
    await el.updateComplete;
    const cell = el.shadowRoot!.querySelector('[part="cell"]') as HTMLElement;
    let move:
      | {
          position: { x: number; y: number };
          previous: { x: number; y: number };
        }
      | undefined;
    let snapshot: LyraDashboardCell[] | undefined;
    el.addEventListener(
      "lr-cell-move",
      (event) => (move = (event as CustomEvent).detail)
    );
    el.addEventListener(
      "lr-layout-change",
      (event) => (snapshot = (event as CustomEvent).detail.layout)
    );

    cell.dispatchEvent(
      new KeyboardEvent("keydown", {
        key: "ArrowRight",
        ctrlKey: true,
        bubbles: true,
        cancelable: true,
      })
    );

    expect(move).to.deep.equal({
      cellId: "bad",
      position: { x: 1, y: 0 },
      previous: { x: 0, y: 0 },
    });
    const proposed = snapshot![0]!;
    expect(
      [
        proposed.x,
        proposed.y,
        proposed.w,
        proposed.h,
        proposed.minW,
        proposed.maxW,
        proposed.minH,
        proposed.maxH,
      ].every((value) => value === undefined || Number.isFinite(value))
    ).to.be.true;
  });
});

describe("default cell composition", () => {
  it('seeds model-driven default cells when MutationObserver is unavailable', async () => {
    const descriptor = Object.getOwnPropertyDescriptor(window, 'MutationObserver');
    Object.defineProperty(window, 'MutationObserver', { configurable: true, value: undefined });
    try {
      const el = await fixture<LyraDashboardGrid>(html`
        <lr-dashboard-grid .layout=${[
          { cellId: 'a', x: 0, y: 0, w: 1, h: 1, label: 'Alpha' },
          { cellId: 'b', x: 1, y: 0, w: 1, h: 1, label: 'Beta' },
        ]}></lr-dashboard-grid>
      `);
      await settleChildReconciliation(el);

      expect([...el.querySelectorAll('[data-cell-id]')].map((cell) => cell.getAttribute('data-cell-id')))
        .to.deep.equal(['a', 'b']);
      expect(el.shadowRoot!.querySelectorAll('[part="cell"]').length).to.equal(2);
    } finally {
      if (descriptor) Object.defineProperty(window, 'MutationObserver', descriptor);
      else Reflect.deleteProperty(window, 'MutationObserver');
    }
  });

  it("adopts a default lr-widget/lr-widget-renderer pair for a layout entry with no matching child", async () => {
    const el = (await fixture(
      html`<lr-dashboard-grid></lr-dashboard-grid>`
    )) as LyraDashboardGrid;
    el.layout = [
      {
        cellId: "a",
        x: 0,
        y: 0,
        w: 2,
        h: 1,
        label: "Users",
        widget: { type: "stat", props: { label: "Users", value: "12" } },
      },
    ];
    await el.updateComplete;
    const widget = el.querySelector('[data-cell-id="a"]') as HTMLElement;
    expect(widget !== null).to.be.true;
    expect(widget.tagName.toLowerCase()).to.equal("lr-widget");
    expect(widget.getAttribute("slot")).to.equal("cell-a");
    expect((widget as unknown as { label: string }).label).to.equal("Users");
    const renderer = widget.querySelector("lr-widget-renderer") as unknown as {
      document: { version: "2"; root: unknown } | null;
    } & Element;
    expect(renderer !== null).to.be.true;
    expect(renderer.document).to.deep.equal({
      version: "2",
      root: { type: "stat", props: { label: "Users", value: "12" } },
    });
    expect(Object.isFrozen(renderer.document)).to.be.true;
    await (renderer as unknown as { updateComplete: Promise<unknown> })
      .updateComplete;
    expect(renderer.shadowRoot!.querySelector("lr-stat") !== null).to.be.true;
  });

  it("removes and recreates an owned default cell that has lost its data-cell-id bookkeeping attribute", async () => {
    const el = (await fixture(
      html`<lr-dashboard-grid></lr-dashboard-grid>`
    )) as LyraDashboardGrid;
    el.layout = [{ cellId: "a", x: 0, y: 0, w: 1, h: 1 }];
    await el.updateComplete;
    const defaultCell = el.querySelector('[data-cell-id="a"]') as HTMLElement;
    expect(defaultCell !== null).to.be.true;
    // Simulate the internal data-cell-id bookkeeping attribute being lost while the element
    // remains identity-tracked in ownedDefaultCells -- syncDefaultCells() can no longer recognize
    // which cell it belongs to, so it must be discarded and a fresh one created in its place.
    defaultCell.removeAttribute("data-cell-id");

    el.columns = 6;
    await el.updateComplete;

    expect(el.contains(defaultCell)).to.be.false;
    const replacement = el.querySelector('[data-cell-id="a"]');
    expect(replacement !== null).to.be.true;
    expect(replacement === defaultCell).to.be.false;
  });

  it("creates default cells in the adopted grid's owner realm", async () => {
    const { iframe, frameDocument, frameWindow } = createRealmFrame();
    const FrameHTMLElement = frameWindow.HTMLElement;
    frameWindow.customElements.define(
      tag("widget"),
      class extends FrameHTMLElement {}
    );
    frameWindow.customElements.define(
      tag("widget-renderer"),
      class extends FrameHTMLElement {}
    );
    // Render once in the defining realm so Lit attaches its constructed stylesheets before the
    // normal custom-element adoption lifecycle moves the existing shadow root to another document.
    const el = (await fixture(
      html`<lr-dashboard-grid></lr-dashboard-grid>`
    )) as LyraDashboardGrid;
    el.remove();
    frameDocument.adoptNode(el);
    el.layout = [
      {
        cellId: "realm-cell",
        x: 0,
        y: 0,
        w: 1,
        h: 1,
        widget: { type: "text", props: { text: "Realm content" } },
      },
    ];

    try {
      frameDocument.body.append(el);
      await el.updateComplete;

      const widget = el.querySelector<HTMLElement>(
        '[data-cell-id="realm-cell"]'
      );
      const renderer = widget?.querySelector<HTMLElement>(
        tag("widget-renderer")
      );
      expect(widget !== null).to.be.true;
      expect(renderer !== null && renderer !== undefined).to.be.true;
      expect(widget instanceof frameWindow.HTMLElement).to.be.true;
      expect(renderer instanceof frameWindow.HTMLElement).to.be.true;
      expect(widget?.ownerDocument === frameDocument).to.be.true;
      expect(renderer?.ownerDocument === frameDocument).to.be.true;
    } finally {
      iframe.remove();
    }
  });

  it("updates an already-adopted default cell in place when layout changes", async () => {
    const el = (await fixture(
      html`<lr-dashboard-grid></lr-dashboard-grid>`
    )) as LyraDashboardGrid;
    el.layout = [{ cellId: "a", x: 0, y: 0, w: 1, h: 1, label: "First" }];
    await el.updateComplete;
    const widget = el.querySelector('[data-cell-id="a"]') as HTMLElement;
    el.layout = [{ cellId: "a", x: 0, y: 0, w: 1, h: 1, label: "Renamed" }];
    await el.updateComplete;
    expect(el.querySelectorAll('[data-cell-id="a"]').length).to.equal(1);
    expect(
      (el.querySelector('[data-cell-id="a"]') as unknown as { label: string })
        .label
    ).to.equal("Renamed");
    expect(el.querySelector('[data-cell-id="a"]') === widget).to.be.true;
  });

  it("routes a user-authored child into its wrapper by cell-id instead of creating a default cell", async () => {
    const el = (await fixture(
      html`<lr-dashboard-grid .layout=${[{ cellId: "a", x: 0, y: 0, w: 1, h: 1 }]}
        ><div cell-id="a">Custom</div></lr-dashboard-grid
      >`
    )) as LyraDashboardGrid;
    await el.updateComplete;
    const custom = el.querySelector('[cell-id="a"]') as HTMLElement;
    expect(custom.tagName.toLowerCase()).to.equal("div");
    expect(custom.getAttribute("slot")).to.equal("cell-a");
    expect(el.querySelectorAll('[cell-id="a"]').length).to.equal(1);
  });

  it("uses one fixed development-only diagnostic for unmatched authored cells without exposing cell ids", async () => {
    const runtime = globalThis as typeof globalThis & {
      litIssuedWarnings?: Set<string>;
    };
    const originalIssuedWarnings = runtime.litIssuedWarnings;
    const originalWarn = console.warn;
    const messages: string[] = [];
    runtime.litIssuedWarnings = new Set();
    console.warn = (...args: unknown[]) => {
      messages.push(args.map(String).join(" "));
    };
    try {
      const el = (await fixture(
        html`<lr-dashboard-grid
          ><div cell-id="private-ghost-one">Gone</div><div cell-id="private-ghost-two">Also gone</div></lr-dashboard-grid
        >`
      )) as LyraDashboardGrid;
      el.layout = twoCells();
      await el.updateComplete;
      expect(el.querySelector('[cell-id="private-ghost-one"]')!.getAttribute("slot")).to.be
        .null;
      expect(el.querySelector('[cell-id="private-ghost-two"]')!.getAttribute("slot")).to.be
        .null;
      expect(messages).to.deep.equal([
        "<lr-dashboard-grid>: an authored child has a cell-id that matches no layout entry and will not render.",
      ]);
      expect(runtime.litIssuedWarnings!.has("lyra-dashboard-grid-unmatched-authored-cell")).to.be.true;
      expect(messages.join(" ")).to.not.contain("private-ghost-one");
      expect(messages.join(" ")).to.not.contain("private-ghost-two");

      messages.length = 0;
      delete runtime.litIssuedWarnings;
      const third = document.createElement("div");
      third.setAttribute("cell-id", "private-ghost-three");
      el.append(third);
      await settleChildReconciliation(el);
      expect(third.getAttribute("slot")).to.equal(null);
      expect(messages).to.deep.equal([]);
    } finally {
      if (originalIssuedWarnings === undefined) delete runtime.litIssuedWarnings;
      else runtime.litIssuedWarnings = originalIssuedWarnings;
      console.warn = originalWarn;
    }
  });

  it("removes a default cell once its layout entry disappears", async () => {
    const el = (await fixture(
      html`<lr-dashboard-grid></lr-dashboard-grid>`
    )) as LyraDashboardGrid;
    el.layout = [{ cellId: "a", x: 0, y: 0, w: 1, h: 1 }];
    await el.updateComplete;
    expect(el.querySelector('[data-cell-id="a"]') !== null).to.be.true;
    el.layout = [];
    await el.updateComplete;
    expect(el.querySelector('[data-cell-id="a"]') === null).to.be.true;
  });

  it("reconciles late authored insertion/removal and restores authored slot ownership across reconnect", async () => {
    const el = (await fixture(
      html`<lr-dashboard-grid></lr-dashboard-grid>`
    )) as LyraDashboardGrid;
    el.layout = [{ cellId: "a", x: 0, y: 0, w: 1, h: 1 }];
    await el.updateComplete;
    const initialDefault = el.querySelector('[data-cell-id="a"]')!;

    const authored = document.createElement("div");
    authored.setAttribute("cell-id", "a");
    authored.setAttribute("slot", "author-slot");
    el.append(authored);
    await settleChildReconciliation(el);

    expect(el.querySelectorAll('[cell-id="a"]')).to.have.length(1);
    expect(el.querySelector('[cell-id="a"]') === authored).to.be.true;
    expect(authored.getAttribute("slot")).to.equal("cell-a");
    expect(initialDefault.isConnected).to.be.false;

    el.remove();
    expect(authored.getAttribute("slot")).to.equal("author-slot");
    document.body.append(el);
    await settleChildReconciliation(el);
    expect(el.querySelector('[cell-id="a"]') === authored).to.be.true;
    expect(authored.getAttribute("slot")).to.equal("cell-a");

    authored.remove();
    await settleChildReconciliation(el);
    const restoredDefault = el.querySelector('[data-cell-id="a"]')!;
    expect(restoredDefault !== null).to.be.true;
    expect(restoredDefault !== authored).to.be.true;
    expect(restoredDefault.hasAttribute("data-dashboard-grid-default-cell")).to
      .be.true;
    expect(authored.getAttribute("slot")).to.equal("author-slot");
    el.remove();
  });

  it("uses first-authored ownership, preserves duplicate identities, and ignores a forged default marker", async () => {
    const el = (await fixture(
      html`<lr-dashboard-grid></lr-dashboard-grid>`
    )) as LyraDashboardGrid;
    const first = document.createElement("div");
    first.setAttribute("cell-id", "a");
    first.setAttribute("slot", "first-slot");
    first.setAttribute("data-dashboard-grid-default-cell", "");
    const second = document.createElement("div");
    second.setAttribute("cell-id", "a");
    second.setAttribute("slot", "second-slot");
    el.append(first, second);
    el.layout = [
      { cellId: "a", x: 0, y: 0, w: 1, h: 1 },
      { cellId: "b", x: 1, y: 0, w: 1, h: 1 },
    ];
    await settleChildReconciliation(el);

    expect(first.getAttribute("slot")).to.equal("cell-a");
    expect(second.getAttribute("slot")).to.equal("second-slot");
    expect(first.isConnected).to.be.true;
    expect(el.querySelectorAll('[cell-id="a"]')).to.have.length(2);

    first.remove();
    await settleChildReconciliation(el);
    expect(second.getAttribute("slot")).to.equal("cell-a");
    expect(first.getAttribute("slot")).to.equal("first-slot");

    second.setAttribute("cell-id", "b");
    await settleChildReconciliation(el);
    expect(second.getAttribute("slot")).to.equal("cell-b");
    expect(el.querySelector('[cell-id="b"]') === second).to.be.true;
    expect(
      el
        .querySelector('[data-cell-id="a"]')
        ?.hasAttribute("data-dashboard-grid-default-cell")
    ).to.be.true;
  });

  it("rebinds direct-child observation after cross-document adoption", async () => {
    const { iframe, frameDocument } = createRealmFrame();
    const el = (await fixture(
      html`<lr-dashboard-grid></lr-dashboard-grid>`
    )) as LyraDashboardGrid;
    el.remove();
    frameDocument.adoptNode(el);
    el.layout = [{ cellId: "a", x: 0, y: 0, w: 1, h: 1 }];

    try {
      frameDocument.body.append(el);
      await settleChildReconciliation(el);
      const defaultCell = el.querySelector('[data-cell-id="a"]')!;
      const authored = frameDocument.createElement("div");
      authored.setAttribute("cell-id", "a");
      el.append(authored);
      await settleChildReconciliation(el);

      expect(el.querySelector('[cell-id="a"]') === authored).to.be.true;
      expect(defaultCell.isConnected).to.be.false;
      expect(authored.ownerDocument === frameDocument).to.be.true;
    } finally {
      iframe.remove();
    }
  });
});

describe("owner-realm pointer interactions", () => {
  it("schedules and cancels announcement throttling in an adopted grid's owner window", async () => {
    const { iframe, frameDocument, frameWindow } = createRealmFrame();
    const scheduled = new Map<number, VoidFunction>();
    const delays: number[] = [];
    const cleared: number[] = [];
    let nextTimer = 700;
    const originalSetTimeout = frameWindow.setTimeout;
    const originalClearTimeout = frameWindow.clearTimeout;
    frameWindow.setTimeout = ((handler: TimerHandler, timeout = 0) => {
      if (typeof handler !== "function") {
        throw new TypeError(
          "The dashboard-grid test only accepts timer callbacks."
        );
      }
      const timer = nextTimer++;
      scheduled.set(timer, handler as VoidFunction);
      delays.push(timeout);
      return timer;
    }) as typeof frameWindow.setTimeout;
    frameWindow.clearTimeout = ((timer?: number) => {
      if (timer === undefined) return;
      cleared.push(timer);
      scheduled.delete(timer);
    }) as typeof frameWindow.clearTimeout;
    const el = (await fixture(
      html`<lr-dashboard-grid></lr-dashboard-grid>`
    )) as LyraDashboardGrid;
    el.remove();
    frameDocument.adoptNode(el);
    el.layout = twoCells();
    for (const cell of el.layout) {
      const content = frameDocument.createElement("div");
      content.setAttribute("cell-id", cell.cellId);
      el.append(content);
    }

    try {
      frameDocument.body.append(el);
      await el.updateComplete;
      el.shadowRoot!.querySelector<HTMLElement>(
        '[data-cell-id="a"]'
      )!.dispatchEvent(
        new frameWindow.KeyboardEvent("keydown", {
          key: "ArrowRight",
          bubbles: true,
          cancelable: true,
        })
      );

      expect(
        scheduled.size,
        "the frame schedules the pending announcement"
      ).to.equal(1);
      expect(delays).to.deep.equal([500]);
      const [timer] = scheduled.keys();
      el.remove();
      expect(
        cleared,
        "disconnect cancels through the same frame window"
      ).to.deep.equal([timer]);
    } finally {
      el.remove();
      frameWindow.setTimeout = originalSetTimeout;
      frameWindow.clearTimeout = originalClearTimeout;
      iframe.remove();
    }
  });

  it("listens for an adopted grid's gesture events on its owner window", async () => {
    const { iframe, frameDocument, frameWindow } = createRealmFrame();
    const el = (await fixture(
      html`<lr-dashboard-grid></lr-dashboard-grid>`
    )) as LyraDashboardGrid;
    el.remove();
    frameDocument.adoptNode(el);
    el.cellsDraggable = true;
    el.columns = 4;
    el.layout = [{ cellId: "a", x: 0, y: 0, w: 1, h: 1 }];
    const content = frameDocument.createElement("div");
    content.setAttribute("cell-id", "a");
    el.append(content);

    try {
      frameDocument.body.append(el);
      await el.updateComplete;
      const wrapper =
        el.shadowRoot!.querySelector<HTMLElement>('[part="cell"]')!;
      wrapper.setPointerCapture = () => {};
      let moveDetail: { position: { x: number; y: number } } | undefined;
      el.addEventListener("lr-cell-move", (event) => {
        moveDetail = (event as CustomEvent).detail;
      });

      wrapper.dispatchEvent(
        new frameWindow.PointerEvent("pointerdown", {
          isPrimary: true,
          pointerId: 17,
          button: 0,
          clientX: 0,
          clientY: 0,
          bubbles: true,
          composed: true,
        })
      );
      frameWindow.dispatchEvent(
        new frameWindow.PointerEvent("pointermove", {
          pointerId: 17,
          clientX: 10_000,
          clientY: 0,
        })
      );
      frameWindow.dispatchEvent(
        new frameWindow.PointerEvent("pointerup", {
          pointerId: 17,
          clientX: 10_000,
          clientY: 0,
        })
      );

      expect(moveDetail?.position).to.deep.equal({ x: 3, y: 0 });
    } finally {
      iframe.remove();
    }
  });

  it("does not start a drag from an iframe-realm interactive cell child", async () => {
    const { iframe, frameDocument, frameWindow } = createRealmFrame();
    const el = (await fixture(
      html`<lr-dashboard-grid></lr-dashboard-grid>`
    )) as LyraDashboardGrid;
    el.remove();
    frameDocument.adoptNode(el);
    el.cellsDraggable = true;
    el.layout = [{ cellId: "a", x: 0, y: 0, w: 1, h: 1 }];
    const button = frameDocument.createElement("button");
    button.setAttribute("cell-id", "a");
    el.append(button);

    try {
      frameDocument.body.append(el);
      await el.updateComplete;
      const wrapper =
        el.shadowRoot!.querySelector<HTMLElement>('[part="cell"]')!;
      wrapper.setPointerCapture = () => {};

      button.dispatchEvent(
        new frameWindow.PointerEvent("pointerdown", {
          isPrimary: true,
          pointerId: 23,
          button: 0,
          bubbles: true,
          composed: true,
        })
      );

      expect(wrapper.hasAttribute("data-dragging")).to.be.false;
    } finally {
      iframe.remove();
    }
  });

  it("listens for an adopted grid's resize events on its owner window", async () => {
    const { iframe, frameDocument, frameWindow } = createRealmFrame();
    const el = (await fixture(
      html`<lr-dashboard-grid></lr-dashboard-grid>`
    )) as LyraDashboardGrid;
    el.remove();
    frameDocument.adoptNode(el);
    el.cellsResizable = true;
    el.columns = 4;
    el.layout = [{ cellId: "a", x: 0, y: 0, w: 1, h: 1 }];
    const content = frameDocument.createElement("div");
    content.setAttribute("cell-id", "a");
    el.append(content);

    try {
      frameDocument.body.append(el);
      await el.updateComplete;
      const handle = el.shadowRoot!.querySelector<HTMLElement>(
        '[part="resize-handle"]'
      )!;
      handle.setPointerCapture = () => {};
      let resizeDetail: { size: { w: number; h: number } } | undefined;
      el.addEventListener("lr-cell-resize", (event) => {
        resizeDetail = (event as CustomEvent).detail;
      });

      handle.dispatchEvent(
        new frameWindow.PointerEvent("pointerdown", {
          isPrimary: true,
          pointerId: 29,
          button: 0,
          clientX: 0,
          clientY: 0,
          bubbles: true,
          composed: true,
        })
      );
      frameWindow.dispatchEvent(
        new frameWindow.PointerEvent("pointermove", {
          pointerId: 29,
          clientX: 10_000,
          clientY: 0,
        })
      );
      frameWindow.dispatchEvent(
        new frameWindow.PointerEvent("pointerup", {
          pointerId: 29,
          clientX: 10_000,
          clientY: 0,
        })
      );

      expect(resizeDetail?.size).to.deep.equal({ w: 4, h: 1 });
    } finally {
      iframe.remove();
    }
  });
});

describe("roving keyboard navigation", () => {
  it("moves the roving tabindex forward/backward through row-major order with arrow keys", async () => {
    const el = (await fixture(
      html`<lr-dashboard-grid></lr-dashboard-grid>`
    )) as LyraDashboardGrid;
    el.layout = twoCells();
    await el.updateComplete;
    const [a, b] = Array.from(
      el.shadowRoot!.querySelectorAll('[part="cell"]')
    ) as [HTMLElement, HTMLElement];
    expect(a.getAttribute("tabindex")).to.equal("0");
    expect(b.getAttribute("tabindex")).to.equal("-1");
    a.dispatchEvent(
      new KeyboardEvent("keydown", {
        key: "ArrowRight",
        bubbles: true,
        cancelable: true,
      })
    );
    await el.updateComplete;
    expect(a.getAttribute("tabindex")).to.equal("-1");
    expect(b.getAttribute("tabindex")).to.equal("0");
    expect(el.shadowRoot!.activeElement === b).to.equal(true);
  });

  it("uses the adopted owner realm CSS escape when keyboard focus targets a special cell id", async () => {
    const specialId = 'target"] [data-cell-id="decoy';
    const layout: LyraDashboardCell[] = [
      { cellId: "start", x: 0, y: 0, w: 1, h: 1 },
      { cellId: specialId, x: 1, y: 0, w: 1, h: 1 },
      { cellId: "decoy", x: 2, y: 0, w: 1, h: 1 },
    ];
    const { iframe, frameDocument, frameWindow } = createRealmFrame();
    const el = (await fixture(
      html`<lr-dashboard-grid .layout=${layout}></lr-dashboard-grid>`
    )) as LyraDashboardGrid;
    el.remove();
    frameDocument.adoptNode(el);
    frameDocument.body.append(el);
    await el.updateComplete;

    const ownerEscape = frameWindow.CSS.escape.bind(frameWindow.CSS);
    let ownerCalls = 0;
    const restoreOwner = replaceCssEscape(frameWindow.CSS, (identifier) => {
      ownerCalls += 1;
      return ownerEscape(identifier);
    });
    const restoreAmbient = replaceCssEscape(CSS, () => "decoy");
    try {
      el.shadowRoot!.querySelector<HTMLElement>(
        '[data-cell-id="start"]'
      )!.dispatchEvent(
        new frameWindow.KeyboardEvent("keydown", {
          key: "ArrowRight",
          bubbles: true,
          cancelable: true,
        })
      );
      await el.updateComplete;
      await Promise.resolve();

      expect(ownerCalls).to.equal(1);
      expect(
        (el.shadowRoot!.activeElement as HTMLElement | null)?.dataset["cellId"]
      ).to.equal(specialId);
    } finally {
      restoreAmbient();
      restoreOwner();
      el.remove();
      iframe.remove();
    }
  });

  it("falls back to an exact cell-id scan when adopted owner CSS escape is missing or throws", async () => {
    const specialId = 'target"] [data-cell-id="decoy';
    const layout: LyraDashboardCell[] = [
      { cellId: "start", x: 0, y: 0, w: 1, h: 1 },
      { cellId: specialId, x: 1, y: 0, w: 1, h: 1 },
      { cellId: "decoy", x: 2, y: 0, w: 1, h: 1 },
    ];
    for (const mode of ["missing", "throwing"] as const) {
      const { iframe, frameDocument, frameWindow } = createRealmFrame();
      const el = (await fixture(
        html`<lr-dashboard-grid .layout=${layout}></lr-dashboard-grid>`
      )) as LyraDashboardGrid;
      el.remove();
      frameDocument.adoptNode(el);
      frameDocument.body.append(el);
      await el.updateComplete;

      let ownerCalls = 0;
      const restoreOwner = replaceCssEscape(
        frameWindow.CSS,
        mode === "missing"
          ? undefined
          : () => {
              ownerCalls += 1;
              throw new Error("owner CSS escape unavailable");
            }
      );
      const restoreAmbient = replaceCssEscape(CSS, () => "decoy");
      try {
        el.shadowRoot!.querySelector<HTMLElement>(
          '[data-cell-id="start"]'
        )!.dispatchEvent(
          new frameWindow.KeyboardEvent("keydown", {
            key: "ArrowRight",
            bubbles: true,
            cancelable: true,
          })
        );
        await el.updateComplete;
        await Promise.resolve();

        expect(
          (el.shadowRoot!.activeElement as HTMLElement | null)?.dataset[
            "cellId"
          ]
        ).to.equal(specialId);
        expect(ownerCalls).to.equal(mode === "throwing" ? 1 : 0);
      } finally {
        restoreAmbient();
        restoreOwner();
        el.remove();
        iframe.remove();
      }
    }
  });

  it("Home/End jump to the first/last cell", async () => {
    const el = (await fixture(
      html`<lr-dashboard-grid></lr-dashboard-grid>`
    )) as LyraDashboardGrid;
    el.layout = [...twoCells(), { cellId: "c", x: 0, y: 1, w: 1, h: 1 }];
    await el.updateComplete;
    const cells = Array.from(
      el.shadowRoot!.querySelectorAll('[part="cell"]')
    ) as HTMLElement[];
    cells[0]!.dispatchEvent(
      new KeyboardEvent("keydown", {
        key: "End",
        bubbles: true,
        cancelable: true,
      })
    );
    await el.updateComplete;
    expect(cells[2]!.getAttribute("tabindex")).to.equal("0");
  });

  it("flips the forward-key direction under an RTL ancestor", async () => {
    const el = (
      await fixture(
        html`<div dir="rtl"><lr-dashboard-grid></lr-dashboard-grid></div>`
      )
    ).querySelector("lr-dashboard-grid") as LyraDashboardGrid;
    el.layout = twoCells();
    await el.updateComplete;
    const [a, b] = Array.from(
      el.shadowRoot!.querySelectorAll('[part="cell"]')
    ) as [HTMLElement, HTMLElement];
    a.dispatchEvent(
      new KeyboardEvent("keydown", {
        key: "ArrowLeft",
        bubbles: true,
        cancelable: true,
      })
    );
    await el.updateComplete;
    expect(b.getAttribute("tabindex")).to.equal("0");
  });

  it("keeps the active cell identity stable when the public layout is reordered", async () => {
    const el = (await fixture(
      html`<lr-dashboard-grid></lr-dashboard-grid>`
    )) as LyraDashboardGrid;
    el.layout = twoCells();
    await el.updateComplete;
    const first = el.shadowRoot!.querySelector(
      '[data-cell-id="a"]'
    ) as HTMLElement;
    first.dispatchEvent(
      new KeyboardEvent("keydown", {
        key: "ArrowRight",
        bubbles: true,
        cancelable: true,
      })
    );
    await el.updateComplete;
    expect(
      el
        .shadowRoot!.querySelector('[tabindex="0"]')!
        .getAttribute("data-cell-id")
    ).to.equal("b");

    el.layout = [
      { cellId: "b", x: 0, y: 0, w: 1, h: 1, label: "Beta" },
      { cellId: "a", x: 2, y: 0, w: 1, h: 1, label: "Alpha" },
    ];
    await el.updateComplete;
    expect(
      el
        .shadowRoot!.querySelector('[tabindex="0"]')!
        .getAttribute("data-cell-id")
    ).to.equal("b");
  });

  it("rehomes focus when the focused active cell is removed", async () => {
    const el = (await fixture(
      html`<lr-dashboard-grid></lr-dashboard-grid>`
    )) as LyraDashboardGrid;
    el.layout = twoCells();
    await el.updateComplete;
    const second = el.shadowRoot!.querySelector(
      '[data-cell-id="b"]'
    ) as HTMLElement;
    second.focus();
    el.layout = [twoCells()[0]!];
    await el.updateComplete;

    const focused = el.shadowRoot!.activeElement as HTMLElement | null;
    expect(focused?.dataset["cellId"]).to.equal("a");
    expect(focused?.tabIndex).to.equal(0);
  });

  it("leaves plain and modified arrow keys to a nested cell control", async () => {
    const el = (await fixture(html`
      <lr-dashboard-grid cells-draggable cells-resizable .layout=${twoCells()}>
        <div cell-id="a"><input aria-label="Cell editor" /></div>
        <div cell-id="b">Beta</div>
      </lr-dashboard-grid>
    `)) as LyraDashboardGrid;
    await el.updateComplete;
    const input = el.querySelector("input")!;
    let moves = 0;
    let resizes = 0;
    el.addEventListener("lr-cell-move", () => moves++);
    el.addEventListener("lr-cell-resize", () => resizes++);

    const plain = new KeyboardEvent("keydown", {
      key: "ArrowRight",
      bubbles: true,
      composed: true,
      cancelable: true,
    });
    input.dispatchEvent(plain);
    const modified = new KeyboardEvent("keydown", {
      key: "ArrowDown",
      ctrlKey: true,
      shiftKey: true,
      bubbles: true,
      composed: true,
      cancelable: true,
    });
    input.dispatchEvent(modified);
    await el.updateComplete;

    expect(plain.defaultPrevented).to.be.false;
    expect(modified.defaultPrevented).to.be.false;
    expect(moves).to.equal(0);
    expect(resizes).to.equal(0);
    expect(
      el
        .shadowRoot!.querySelector('[data-cell-id="a"]')!
        .getAttribute("tabindex")
    ).to.equal("0");
  });
});

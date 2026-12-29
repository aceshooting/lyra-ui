import { expectStaleAttribute } from '../../../../test/expected-stale-attributes.js';
import { expectLocaleFallback } from '../../../../test/expected-locale-fallbacks.js';
import { fixture, expect, html, waitUntil } from '@open-wc/testing';
import { hoverUntilMatched, resetMouse } from '../../../../test/wtr-mouse.js';
import '../../lr-dashboard-grid.js';
import type { LyraDashboardGrid } from '../../lr-dashboard-grid.js';
import type { LyraDashboardCell } from './layout.js';

// These fixtures deliberately verify that retired attributes remain inert.
expectStaleAttribute('lr-dashboard-grid', 'locked');

expectLocaleFallback('ar-EG', ['dashboardCellMoved', 'dashboardCellResized', 'dashboardGridLabel', 'noData']);

describe("keyboard move (Ctrl/Cmd+Arrow)", () => {
  it("moves the focused cell by one grid unit and emits lr-cell-move + lr-layout-change", async () => {
    const el = (await fixture(
      html`<lr-dashboard-grid cells-draggable></lr-dashboard-grid>`
    )) as LyraDashboardGrid;
    el.layout = [{ cellId: "a", x: 2, y: 2, w: 1, h: 1 }];
    await el.updateComplete;
    const cellEl = el.shadowRoot!.querySelector('[part="cell"]') as HTMLElement;
    let moveDetail: unknown;
    let layoutDetail: { layout: LyraDashboardCell[] } | undefined;
    el.addEventListener(
      "lr-cell-move",
      (e) => (moveDetail = (e as CustomEvent).detail)
    );
    el.addEventListener(
      "lr-layout-change",
      (e) => (layoutDetail = (e as CustomEvent).detail)
    );
    cellEl.dispatchEvent(
      new KeyboardEvent("keydown", {
        key: "ArrowRight",
        ctrlKey: true,
        bubbles: true,
        cancelable: true,
      })
    );
    expect(moveDetail).to.deep.equal({
      cellId: "a",
      position: { x: 3, y: 2 },
      previous: { x: 2, y: 2 },
    });
    expect(layoutDetail!.layout.find((c) => c.cellId === "a")).to.deep.include({
      x: 3,
      y: 2,
    });
    expect(Object.isFrozen(layoutDetail)).to.be.true;
    expect(Object.isFrozen(layoutDetail!.layout)).to.be.true;
    expect(Object.isFrozen(layoutDetail!.layout[0])).to.be.true;
    expect(Object.isFrozen(moveDetail)).to.be.true;
    expect(
      Object.isFrozen(
        (moveDetail as { position: object; previous: object }).position
      )
    ).to.be.true;
    expect(
      Object.isFrozen(
        (moveDetail as { position: object; previous: object }).previous
      )
    ).to.be.true;
    expect(Object.isFrozen(layoutDetail)).to.be.true;
    expect(Object.isFrozen(layoutDetail!.layout)).to.be.true;
    expect(Object.isFrozen(layoutDetail!.layout[0])).to.be.true;
  });

  it('announces successful move and resize only after the host applies each controlled layout request', async () => {
    const el = (await fixture(
      html`<lr-dashboard-grid cells-draggable cells-resizable></lr-dashboard-grid>`
    )) as LyraDashboardGrid;
    el.layout = [
      { cellId: 'a', x: 0, y: 0, w: 1, h: 1, label: 'Alpha' },
    ];
    await el.updateComplete;

    const announcer = (
      el as unknown as { announcer: { throttleMs: number } }
    ).announcer;
    announcer.throttleMs = 0;
    const mirror = el.shadowRoot!.querySelector<HTMLElement>(
      '[part="live-region"]'
    )!;
    let proposedLayout: readonly LyraDashboardCell[] | undefined;
    el.addEventListener('lr-layout-change', (event) => {
      proposedLayout = event.detail.layout;
    });

    const cell = el.shadowRoot!.querySelector<HTMLElement>('[part="cell"]')!;
    cell.dispatchEvent(
      new KeyboardEvent('keydown', {
        key: 'ArrowRight',
        ctrlKey: true,
        bubbles: true,
        cancelable: true,
      })
    );
    // wait-reason: negative assertion: nothing may be announced or applied before the host accepts the layout
    await new Promise<void>((resolve) => setTimeout(resolve, 20));
    expect(el.layout[0]!.x).to.equal(0);
    expect(mirror.textContent?.trim()).to.equal('');

    el.layout = proposedLayout!;
    await el.updateComplete;
    await waitUntil(
      () => mirror.textContent?.trim() === 'Alpha moved to column 2, row 1.',
      'the move is announced'
    );
    expect(mirror.textContent?.trim()).to.equal(
      'Alpha moved to column 2, row 1.'
    );

    proposedLayout = undefined;
    el.shadowRoot!.querySelector<HTMLElement>('[part="cell"]')!.dispatchEvent(
      new KeyboardEvent('keydown', {
        key: 'ArrowRight',
        ctrlKey: true,
        shiftKey: true,
        bubbles: true,
        cancelable: true,
      })
    );
    // wait-reason: negative assertion: nothing may be announced or applied before the host accepts the layout
    await new Promise<void>((resolve) => setTimeout(resolve, 20));
    expect(el.layout[0]!.w).to.equal(1);
    expect(mirror.textContent?.trim()).to.equal(
      'Alpha moved to column 2, row 1.'
    );

    el.layout = proposedLayout!;
    await el.updateComplete;
    await waitUntil(
      () => mirror.textContent?.trim() === 'Alpha resized to width 2, height 1.',
      'the resize is announced'
    );
    expect(mirror.textContent?.trim()).to.equal(
      'Alpha resized to width 2, height 1.'
    );
  });

  it("flips ArrowRight to decrease x under RTL, matching the roving-nav direction convention", async () => {
    const host = (await fixture(
      html`<div dir="rtl">
        <lr-dashboard-grid cells-draggable></lr-dashboard-grid>
      </div>`
    )) as HTMLElement;
    const el = host.querySelector("lr-dashboard-grid") as LyraDashboardGrid;
    el.layout = [{ cellId: "a", x: 2, y: 0, w: 1, h: 1 }];
    await el.updateComplete;
    const cellEl = el.shadowRoot!.querySelector('[part="cell"]') as HTMLElement;
    let detail: { position: { x: number; y: number } } | undefined;
    el.addEventListener(
      "lr-cell-move",
      (e) => (detail = (e as CustomEvent).detail)
    );
    cellEl.dispatchEvent(
      new KeyboardEvent("keydown", {
        key: "ArrowRight",
        ctrlKey: true,
        bubbles: true,
        cancelable: true,
      })
    );
    expect(detail!.position.x).to.equal(1);
  });

  it("does nothing when cells-draggable is unset", async () => {
    const el = (await fixture(
      html`<lr-dashboard-grid></lr-dashboard-grid>`
    )) as LyraDashboardGrid;
    el.layout = [{ cellId: "a", x: 2, y: 2, w: 1, h: 1 }];
    await el.updateComplete;
    const cellEl = el.shadowRoot!.querySelector('[part="cell"]') as HTMLElement;
    let fired = false;
    el.addEventListener("lr-cell-move", () => (fired = true));
    cellEl.dispatchEvent(
      new KeyboardEvent("keydown", {
        key: "ArrowRight",
        ctrlKey: true,
        bubbles: true,
        cancelable: true,
      })
    );
    expect(fired).to.be.false;
  });

  it("does nothing for a locked cell", async () => {
    const el = (await fixture(
      html`<lr-dashboard-grid cells-draggable></lr-dashboard-grid>`
    )) as LyraDashboardGrid;
    el.layout = [{ cellId: "a", x: 2, y: 2, w: 1, h: 1, locked: true }];
    await el.updateComplete;
    const cellEl = el.shadowRoot!.querySelector('[part="cell"]') as HTMLElement;
    let fired = false;
    el.addEventListener("lr-cell-move", () => (fired = true));
    cellEl.dispatchEvent(
      new KeyboardEvent("keydown", {
        key: "ArrowRight",
        ctrlKey: true,
        bubbles: true,
        cancelable: true,
      })
    );
    expect(fired).to.be.false;
  });
});

describe("keyboard resize (Ctrl/Cmd+Shift+Arrow)", () => {
  it("grows the focused cell by one column and emits lr-cell-resize + lr-layout-change", async () => {
    const el = (await fixture(
      html`<lr-dashboard-grid cells-resizable></lr-dashboard-grid>`
    )) as LyraDashboardGrid;
    el.layout = [{ cellId: "a", x: 0, y: 0, w: 2, h: 2 }];
    await el.updateComplete;
    const cellEl = el.shadowRoot!.querySelector('[part="cell"]') as HTMLElement;
    let resizeDetail: unknown;
    let layoutDetail: { layout: LyraDashboardCell[] } | undefined;
    el.addEventListener(
      "lr-cell-resize",
      (e) => (resizeDetail = (e as CustomEvent).detail)
    );
    el.addEventListener(
      "lr-layout-change",
      (e) => (layoutDetail = (e as CustomEvent).detail)
    );
    cellEl.dispatchEvent(
      new KeyboardEvent("keydown", {
        key: "ArrowRight",
        ctrlKey: true,
        shiftKey: true,
        bubbles: true,
        cancelable: true,
      })
    );
    expect(resizeDetail).to.deep.equal({
      cellId: "a",
      size: { w: 3, h: 2 },
      previous: { w: 2, h: 2 },
    });
    expect(layoutDetail!.layout.find((c) => c.cellId === "a")).to.deep.include({
      w: 3,
      h: 2,
    });
  });

  it("shrinks but never below 1 column/row", async () => {
    const el = (await fixture(
      html`<lr-dashboard-grid cells-resizable></lr-dashboard-grid>`
    )) as LyraDashboardGrid;
    el.layout = [{ cellId: "a", x: 0, y: 0, w: 1, h: 1 }];
    await el.updateComplete;
    const cellEl = el.shadowRoot!.querySelector('[part="cell"]') as HTMLElement;
    let resizeDetail: { size: { w: number; h: number } } | undefined;
    el.addEventListener(
      "lr-cell-resize",
      (e) => (resizeDetail = (e as CustomEvent).detail)
    );
    cellEl.dispatchEvent(
      new KeyboardEvent("keydown", {
        key: "ArrowLeft",
        ctrlKey: true,
        shiftKey: true,
        bubbles: true,
        cancelable: true,
      })
    );
    // Requested w=0 clamps to minW=1 -- an unchanged size never commits (no-op, not a spurious event).
    expect(resizeDetail).to.be.undefined;
  });

  it("follows the visual direction under RTL: Left grows and Right shrinks", async () => {
    const host = (await fixture(html`
      <div dir="rtl">
        <lr-dashboard-grid cells-resizable></lr-dashboard-grid>
      </div>
    `)) as HTMLElement;
    const el = host.querySelector("lr-dashboard-grid") as LyraDashboardGrid;
    el.layout = [{ cellId: "a", x: 0, y: 0, w: 2, h: 1 }];
    await el.updateComplete;
    const cell = el.shadowRoot!.querySelector('[part="cell"]')!;
    const widths: number[] = [];
    el.addEventListener("lr-cell-resize", (event) => {
      widths.push(
        (event as CustomEvent<{ size: { w: number } }>).detail.size.w
      );
    });

    cell.dispatchEvent(
      new KeyboardEvent("keydown", {
        key: "ArrowLeft",
        ctrlKey: true,
        shiftKey: true,
        bubbles: true,
        cancelable: true,
      })
    );
    cell.dispatchEvent(
      new KeyboardEvent("keydown", {
        key: "ArrowRight",
        ctrlKey: true,
        shiftKey: true,
        bubbles: true,
        cancelable: true,
      })
    );

    expect(widths).to.deep.equal([3, 1]);
  });

  it("does nothing when cells-resizable is unset", async () => {
    const el = (await fixture(
      html`<lr-dashboard-grid></lr-dashboard-grid>`
    )) as LyraDashboardGrid;
    el.layout = [{ cellId: "a", x: 0, y: 0, w: 2, h: 2 }];
    await el.updateComplete;
    const cellEl = el.shadowRoot!.querySelector('[part="cell"]') as HTMLElement;
    let fired = false;
    el.addEventListener("lr-cell-resize", () => (fired = true));
    cellEl.dispatchEvent(
      new KeyboardEvent("keydown", {
        key: "ArrowRight",
        ctrlKey: true,
        shiftKey: true,
        bubbles: true,
        cancelable: true,
      })
    );
    expect(fired).to.be.false;
  });
});

describe("collision policy", () => {
  it("reject: blocks a move onto an occupied cell, fires lr-collision, and leaves layout untouched", async () => {
    const el = (await fixture(
      html`<lr-dashboard-grid
        cells-draggable
        collision="reject"
      ></lr-dashboard-grid>`
    )) as LyraDashboardGrid;
    const layout: LyraDashboardCell[] = [
      { cellId: "a", x: 0, y: 0, w: 1, h: 1 },
      { cellId: "b", x: 1, y: 0, w: 1, h: 1 },
    ];
    el.layout = layout;
    await el.updateComplete;
    const cellA = el.shadowRoot!.querySelector(
      '[data-cell-id="a"]'
    ) as HTMLElement;
    let moveFired = false;
    let collisionDetail:
      | { cellId: string; collidedCellIds: string[]; accepted: boolean }
      | undefined;
    el.addEventListener("lr-cell-move", () => (moveFired = true));
    el.addEventListener(
      "lr-collision",
      (e) => (collisionDetail = (e as CustomEvent).detail)
    );
    cellA.dispatchEvent(
      new KeyboardEvent("keydown", {
        key: "ArrowRight",
        ctrlKey: true,
        bubbles: true,
        cancelable: true,
      })
    );
    expect(moveFired).to.be.false;
    expect(collisionDetail).to.deep.equal({
      cellId: "a",
      collidedCellIds: ["b"],
      policy: "reject",
      accepted: false,
    });
    expect(Object.isFrozen(collisionDetail)).to.be.true;
    expect(Object.isFrozen(collisionDetail!.collidedCellIds)).to.be.true;
    expect(
      Object.isFrozen(
        (collisionDetail as { collidedCellIds: readonly string[] }).collidedCellIds
      )
    ).to.be.true;
    expect(el.layout).to.not.equal(layout);
    expect(el.layout).to.deep.equal(layout);
  });

  it("push: displaces the occupying cell and reports the layout-change cascade", async () => {
    const el = (await fixture(
      html`<lr-dashboard-grid
        cells-draggable
        collision="push"
      ></lr-dashboard-grid>`
    )) as LyraDashboardGrid;
    el.layout = [
      { cellId: "a", x: 0, y: 0, w: 1, h: 1 },
      { cellId: "b", x: 1, y: 0, w: 1, h: 1 },
    ];
    await el.updateComplete;
    const cellA = el.shadowRoot!.querySelector(
      '[data-cell-id="a"]'
    ) as HTMLElement;
    let layoutDetail: { layout: LyraDashboardCell[] } | undefined;
    el.addEventListener(
      "lr-layout-change",
      (e) => (layoutDetail = (e as CustomEvent).detail)
    );
    cellA.dispatchEvent(
      new KeyboardEvent("keydown", {
        key: "ArrowRight",
        ctrlKey: true,
        bubbles: true,
        cancelable: true,
      })
    );
    const a = layoutDetail!.layout.find((c) => c.cellId === "a")!;
    const b = layoutDetail!.layout.find((c) => c.cellId === "b")!;
    expect(a).to.deep.include({ x: 1, y: 0 });
    expect(b).to.deep.include({ x: 1, y: 1 });
  });

  it("overlap: allows a colliding move while still reporting lr-collision", async () => {
    const el = (await fixture(
      html`<lr-dashboard-grid
        cells-draggable
        collision="overlap"
      ></lr-dashboard-grid>`
    )) as LyraDashboardGrid;
    el.layout = [
      { cellId: "a", x: 0, y: 0, w: 1, h: 1 },
      { cellId: "b", x: 1, y: 0, w: 1, h: 1 },
    ];
    await el.updateComplete;
    const cellA = el.shadowRoot!.querySelector(
      '[data-cell-id="a"]'
    ) as HTMLElement;
    let moveDetail: { position: { x: number; y: number } } | undefined;
    let collisionDetail: { accepted: boolean } | undefined;
    el.addEventListener(
      "lr-cell-move",
      (e) => (moveDetail = (e as CustomEvent).detail)
    );
    el.addEventListener(
      "lr-collision",
      (e) => (collisionDetail = (e as CustomEvent).detail)
    );
    cellA.dispatchEvent(
      new KeyboardEvent("keydown", {
        key: "ArrowRight",
        ctrlKey: true,
        bubbles: true,
        cancelable: true,
      })
    );
    expect(moveDetail!.position).to.deep.equal({ x: 1, y: 0 });
    expect(collisionDetail!.accepted).to.be.true;
  });
});

describe("pointer drag", () => {
  it("coalesces repeated pointermove previews into one owner-window animation frame", async () => {
    const el = (await fixture(
      html`<lr-dashboard-grid
        cells-draggable
        row-height="50"
        gap="8"
      ></lr-dashboard-grid>`
    )) as LyraDashboardGrid;
    el.layout = [{ cellId: "a", x: 0, y: 0, w: 1, h: 1 }];
    await el.updateComplete;
    const wrapper = el.shadowRoot!.querySelector(
      '[part="cell"]'
    ) as HTMLElement;
    wrapper.setPointerCapture = () => {};
    wrapper.releasePointerCapture = () => {};
    const originalRequest = window.requestAnimationFrame;
    const originalCancel = window.cancelAnimationFrame;
    const callbacks = new Map<number, FrameRequestCallback>();
    let nextFrame = 400;
    window.requestAnimationFrame = ((callback: FrameRequestCallback) => {
      const frame = nextFrame++;
      callbacks.set(frame, callback);
      return frame;
    }) as typeof window.requestAnimationFrame;
    window.cancelAnimationFrame = ((frame: number) => {
      callbacks.delete(frame);
    }) as typeof window.cancelAnimationFrame;

    try {
      const originalRow = wrapper.style.gridRow;
      wrapper.dispatchEvent(
        new PointerEvent("pointerdown", {
          isPrimary: true,
          pointerId: 301,
          button: 0,
          clientX: 0,
          clientY: 0,
          bubbles: true,
        })
      );
      for (const clientY of [58, 116, 174]) {
        window.dispatchEvent(
          new PointerEvent("pointermove", {
            pointerId: 301,
            clientX: 0,
            clientY,
          })
        );
      }

      expect(callbacks.size).to.equal(1);
      expect(wrapper.style.gridRow).to.equal(originalRow);
      const [callback] = callbacks.values();
      callbacks.clear();
      callback!(performance.now());
      expect(wrapper.style.gridRow).to.equal("4 / span 1");
      window.dispatchEvent(
        new PointerEvent("pointercancel", { pointerId: 301 })
      );
    } finally {
      window.requestAnimationFrame = originalRequest;
      window.cancelAnimationFrame = originalCancel;
    }
  });

  it("suppresses the synthetic click after movement but admits the next ordinary click", async () => {
    const el = (await fixture(
      html`<lr-dashboard-grid
        cells-draggable
        row-height="50"
        gap="8"
      ></lr-dashboard-grid>`
    )) as LyraDashboardGrid;
    el.layout = [{ cellId: "a", x: 0, y: 0, w: 1, h: 1 }];
    await el.updateComplete;
    const wrapper = el.shadowRoot!.querySelector(
      '[part="cell"]'
    ) as HTMLElement;
    wrapper.setPointerCapture = () => {};
    wrapper.releasePointerCapture = () => {};
    wrapper.dispatchEvent(
      new PointerEvent("pointerdown", {
        isPrimary: true,
        pointerId: 302,
        button: 0,
        clientX: 0,
        clientY: 0,
        bubbles: true,
      })
    );
    window.dispatchEvent(
      new PointerEvent("pointermove", {
        pointerId: 302,
        clientX: 0,
        clientY: 58,
      })
    );
    window.dispatchEvent(
      new PointerEvent("pointerup", {
        pointerId: 302,
        clientX: 0,
        clientY: 58,
      })
    );

    let bubbledClicks = 0;
    el.addEventListener("click", () => bubbledClicks++);
    const synthetic = new MouseEvent("click", {
      bubbles: true,
      composed: true,
      cancelable: true,
    });
    expect(wrapper.dispatchEvent(synthetic)).to.be.false;
    expect(synthetic.defaultPrevented).to.be.true;
    expect(bubbledClicks).to.equal(0);

    wrapper.click();
    expect(bubbledClicks).to.equal(1);
  });

  it("drags a cell vertically (grid-snapped) and emits lr-cell-move on release", async () => {
    const el = (await fixture(
      html`<lr-dashboard-grid
        cells-draggable
        row-height="50"
        gap="8"
      ></lr-dashboard-grid>`
    )) as LyraDashboardGrid;
    el.layout = [{ cellId: "a", x: 0, y: 2, w: 1, h: 1 }];
    await el.updateComplete;
    const wrapper = el.shadowRoot!.querySelector(
      '[part="cell"]'
    ) as HTMLElement;
    wrapper.setPointerCapture = () => {};
    wrapper.dispatchEvent(
      new PointerEvent("pointerdown", {
        isPrimary: true,
        pointerId: 1,
        clientX: 0,
        clientY: 0,
        bubbles: true,
      })
    );
    // rowPitch = rowHeight(50) + gap(8) = 58px; two full rows down.
    window.dispatchEvent(
      new PointerEvent("pointermove", {
        pointerId: 1,
        clientX: 0,
        clientY: 116,
      })
    );
    let detail:
      | {
          cellId: string;
          position: { x: number; y: number };
          previous: { x: number; y: number };
        }
      | undefined;
    el.addEventListener(
      "lr-cell-move",
      (e) => (detail = (e as CustomEvent).detail)
    );
    window.dispatchEvent(
      new PointerEvent("pointerup", { pointerId: 1, clientX: 0, clientY: 116 })
    );
    expect(detail).to.deep.equal({
      cellId: "a",
      position: { x: 0, y: 4 },
      previous: { x: 0, y: 2 },
    });
  });

  it("rolls back the live move preview without terminal events when the gesture is canceled", async () => {
    for (const [index, endType] of (
      ["pointercancel", "lostpointercapture"] as const
    ).entries()) {
      const el = (await fixture(
        html`<lr-dashboard-grid
          cells-draggable
          row-height="50"
          gap="8"
        ></lr-dashboard-grid>`
      )) as LyraDashboardGrid;
      el.layout = [{ cellId: "a", x: 0, y: 0, w: 1, h: 1 }];
      await el.updateComplete;
      const wrapper = el.shadowRoot!.querySelector(
        '[part="cell"]'
      ) as HTMLElement;
      wrapper.setPointerCapture = () => {};
      wrapper.releasePointerCapture = () => {};
      const originalGridRow = wrapper.style.gridRow;
      let moves = 0;
      let layouts = 0;
      el.addEventListener("lr-cell-move", () => moves++);
      el.addEventListener("lr-layout-change", () => layouts++);
      const pointerId = 80 + index;

      wrapper.dispatchEvent(
        new PointerEvent("pointerdown", {
          isPrimary: true,
          pointerId,
          clientX: 0,
          clientY: 0,
          bubbles: true,
        })
      );
      window.dispatchEvent(
        new PointerEvent("pointermove", {
          pointerId,
          clientX: 0,
          clientY: 116,
        })
      );
      await new Promise<void>((resolve) =>
        requestAnimationFrame(() => resolve())
      );
      expect(wrapper.style.gridRow, endType).to.not.equal(originalGridRow);

      window.dispatchEvent(new PointerEvent(endType, { pointerId }));
      await el.updateComplete;

      expect(moves, endType).to.equal(0);
      expect(layouts, endType).to.equal(0);
      expect(wrapper.style.gridRow, endType).to.equal(originalGridRow);
    }
  });

  it("clamps an extreme rightward drag to the last valid column", async () => {
    const el = (await fixture(
      html`<lr-dashboard-grid cells-draggable columns="4"></lr-dashboard-grid>`
    )) as LyraDashboardGrid;
    el.layout = [{ cellId: "a", x: 0, y: 0, w: 2, h: 1 }];
    await el.updateComplete;
    const wrapper = el.shadowRoot!.querySelector(
      '[part="cell"]'
    ) as HTMLElement;
    wrapper.setPointerCapture = () => {};
    wrapper.dispatchEvent(
      new PointerEvent("pointerdown", {
        isPrimary: true,
        pointerId: 1,
        clientX: 0,
        clientY: 0,
        bubbles: true,
      })
    );
    window.dispatchEvent(
      new PointerEvent("pointermove", {
        pointerId: 1,
        clientX: 999999,
        clientY: 0,
      })
    );
    let detail: { position: { x: number; y: number } } | undefined;
    el.addEventListener(
      "lr-cell-move",
      (e) => (detail = (e as CustomEvent).detail)
    );
    window.dispatchEvent(
      new PointerEvent("pointerup", {
        pointerId: 1,
        clientX: 999999,
        clientY: 0,
      })
    );
    // w=2 on a 4-column grid -- the furthest valid leading column is 2.
    expect(detail!.position.x).to.equal(2);
  });

  it("maps a physical leftward drag to increasing logical columns under RTL", async () => {
    const host = (await fixture(html`
      <div dir="rtl">
        <lr-dashboard-grid cells-draggable columns="4"></lr-dashboard-grid>
      </div>
    `)) as HTMLElement;
    const el = host.querySelector("lr-dashboard-grid") as LyraDashboardGrid;
    el.layout = [{ cellId: "a", x: 1, y: 0, w: 1, h: 1 }];
    await el.updateComplete;
    const wrapper = el.shadowRoot!.querySelector(
      '[part="cell"]'
    ) as HTMLElement;
    wrapper.setPointerCapture = () => {};
    let x: number | undefined;
    el.addEventListener("lr-cell-move", (event) => {
      x = (event as CustomEvent<{ position: { x: number } }>).detail.position.x;
    });
    wrapper.dispatchEvent(
      new PointerEvent("pointerdown", {
        isPrimary: true,
        pointerId: 303,
        button: 0,
        clientX: 0,
        clientY: 0,
        bubbles: true,
      })
    );
    window.dispatchEvent(
      new PointerEvent("pointermove", {
        pointerId: 303,
        clientX: -10_000,
        clientY: 0,
      })
    );
    window.dispatchEvent(
      new PointerEvent("pointerup", {
        pointerId: 303,
        clientX: -10_000,
        clientY: 0,
      })
    );

    expect(x).to.equal(3);
  });

  it("rejects the drop (and fires lr-collision, not lr-cell-move) when it would land on another cell", async () => {
    const el = (await fixture(
      html`<lr-dashboard-grid
        cells-draggable
        collision="reject"
        row-height="50"
        gap="8"
      ></lr-dashboard-grid>`
    )) as LyraDashboardGrid;
    const layout: LyraDashboardCell[] = [
      { cellId: "a", x: 0, y: 0, w: 1, h: 1 },
      { cellId: "b", x: 0, y: 2, w: 1, h: 1 },
    ];
    el.layout = layout;
    await el.updateComplete;
    const wrapper = el.shadowRoot!.querySelector(
      '[data-cell-id="a"]'
    ) as HTMLElement;
    wrapper.setPointerCapture = () => {};
    wrapper.dispatchEvent(
      new PointerEvent("pointerdown", {
        isPrimary: true,
        pointerId: 1,
        clientX: 0,
        clientY: 0,
        bubbles: true,
      })
    );
    window.dispatchEvent(
      new PointerEvent("pointermove", {
        pointerId: 1,
        clientX: 0,
        clientY: 116,
      })
    );
    let moveFired = false;
    let collisionDetail:
      | {
          cellId: string;
          collidedCellIds: string[];
          policy: string;
          accepted: boolean;
        }
      | undefined;
    el.addEventListener("lr-cell-move", () => (moveFired = true));
    el.addEventListener(
      "lr-collision",
      (e) => (collisionDetail = (e as CustomEvent).detail)
    );
    window.dispatchEvent(
      new PointerEvent("pointerup", { pointerId: 1, clientX: 0, clientY: 116 })
    );
    expect(moveFired).to.be.false;
    expect(collisionDetail).to.deep.equal({
      cellId: "a",
      collidedCellIds: ["b"],
      policy: "reject",
      accepted: false,
    });
    expect(el.layout).to.not.equal(layout);
    expect(el.layout).to.deep.equal(layout);
  });

  it("does not drag when cells-draggable is unset", async () => {
    const el = (await fixture(
      html`<lr-dashboard-grid></lr-dashboard-grid>`
    )) as LyraDashboardGrid;
    el.layout = [{ cellId: "a", x: 0, y: 0, w: 1, h: 1 }];
    await el.updateComplete;
    const wrapper = el.shadowRoot!.querySelector(
      '[part="cell"]'
    ) as HTMLElement;
    wrapper.setPointerCapture = () => {};
    let fired = false;
    el.addEventListener("lr-cell-move", () => (fired = true));
    wrapper.dispatchEvent(
      new PointerEvent("pointerdown", {
        isPrimary: true,
        pointerId: 1,
        clientX: 0,
        clientY: 0,
        bubbles: true,
      })
    );
    window.dispatchEvent(
      new PointerEvent("pointermove", {
        pointerId: 1,
        clientX: 0,
        clientY: 200,
      })
    );
    window.dispatchEvent(
      new PointerEvent("pointerup", { pointerId: 1, clientX: 0, clientY: 200 })
    );
    expect(fired).to.be.false;
  });

  it("aborts an active drag when grid or per-cell capability is revoked", async () => {
    const cases: Array<{
      name: string;
      revoke: (el: LyraDashboardGrid) => void;
    }> = [
      {
        name: "cells-draggable",
        revoke: (el) => {
          el.cellsDraggable = false;
        },
      },
      {
        name: "grid lock",
        revoke: (el) => {
          el.readonly = true;
        },
      },
      {
        name: "cell lock",
        revoke: (el) => {
          el.layout = [{ ...el.layout[0]!, locked: true }];
        },
      },
    ];

    for (const [index, testCase] of cases.entries()) {
      const el = (await fixture(
        html`<lr-dashboard-grid cells-draggable></lr-dashboard-grid>`
      )) as LyraDashboardGrid;
      el.layout = [{ cellId: "a", x: 0, y: 0, w: 1, h: 1 }];
      await el.updateComplete;
      const wrapper = el.shadowRoot!.querySelector(
        '[part="cell"]'
      ) as HTMLElement;
      wrapper.setPointerCapture = () => {};
      wrapper.hasPointerCapture = () => true;
      let releasedPointerId: number | undefined;
      wrapper.releasePointerCapture = (pointerId) => {
        releasedPointerId = pointerId;
      };
      let moves = 0;
      el.addEventListener("lr-cell-move", () => (moves += 1));
      const pointerId = 60 + index;
      wrapper.dispatchEvent(
        new PointerEvent("pointerdown", {
          isPrimary: true,
          pointerId,
          clientX: 0,
          clientY: 0,
          bubbles: true,
        })
      );

      testCase.revoke(el);
      window.dispatchEvent(
        new PointerEvent("pointermove", {
          pointerId,
          clientX: 100,
          clientY: 100,
        })
      );
      window.dispatchEvent(new PointerEvent("pointerup", { pointerId }));

      expect(moves, testCase.name).to.equal(0);
      expect(wrapper.hasAttribute("data-dragging"), testCase.name).to.be.false;
      expect(releasedPointerId, testCase.name).to.equal(pointerId);
    }
  });

  it("does not render a resize handle for a locked cell even when cells-resizable is set", async () => {
    const el = (await fixture(
      html`<lr-dashboard-grid cells-resizable></lr-dashboard-grid>`
    )) as LyraDashboardGrid;
    el.layout = [{ cellId: "a", x: 0, y: 0, w: 1, h: 1, locked: true }];
    await el.updateComplete;
    expect(el.shadowRoot!.querySelector('[part="resize-handle"]') === null).to
      .be.true;
  });

  it('clears (rather than sets) the collision-preview outline while dragging under collision="overlap"', async () => {
    const el = (await fixture(
      html`<lr-dashboard-grid
        cells-draggable
        collision="overlap"
        row-height="50"
        gap="8"
      ></lr-dashboard-grid>`
    )) as LyraDashboardGrid;
    el.layout = [
      { cellId: "a", x: 0, y: 0, w: 1, h: 1 },
      { cellId: "b", x: 0, y: 2, w: 1, h: 1 },
    ];
    await el.updateComplete;
    const wrapper = el.shadowRoot!.querySelector(
      '[data-cell-id="a"]'
    ) as HTMLElement;
    wrapper.setPointerCapture = () => {};
    // A stale marker from some earlier state -- the "overlap" branch must actively clear it, not
    // merely never set it.
    wrapper.setAttribute("data-collision", "");
    wrapper.dispatchEvent(
      new PointerEvent("pointerdown", {
        isPrimary: true,
        pointerId: 501,
        clientX: 0,
        clientY: 0,
        bubbles: true,
      })
    );
    window.dispatchEvent(
      new PointerEvent("pointermove", {
        pointerId: 501,
        clientX: 0,
        clientY: 116,
      })
    );
    let collisionDetail: { accepted: boolean } | undefined;
    el.addEventListener(
      "lr-collision",
      (e) => (collisionDetail = (e as CustomEvent).detail)
    );
    window.dispatchEvent(
      new PointerEvent("pointerup", {
        pointerId: 501,
        clientX: 0,
        clientY: 116,
      })
    );
    // Landed on cell "b" -- a real overlap -- but collision="overlap" clears the marker instead
    // of computing/toggling it.
    expect(wrapper.hasAttribute("data-collision")).to.be.false;
    expect(collisionDetail!.accepted).to.be.true;
  });
});

it('keeps the collision outline on a cell under the pointer', async () => {
  const el = await fixture<LyraDashboardGrid>(html`<lr-dashboard-grid cells-draggable .layout=${[{ cellId: 'a', x: 0, y: 0, w: 1, h: 1 }]}
    style="--lr-dashboard-grid-collision-outline-color: rgb(1, 2, 3)"></lr-dashboard-grid>`);
  const cell = el.shadowRoot!.querySelector<HTMLElement>('[data-cell-id="a"]')!;
  expect(cell.hasAttribute('data-draggable')).to.equal(true);
  cell.setAttribute('data-collision', '');
  try {
    await hoverUntilMatched(cell, 'the cell was never hovered');
    expect(getComputedStyle(cell).outlineColor).to.equal('rgb(1, 2, 3)');
  } finally {
    await resetMouse();
  }
});

it('moves and resizes toward the CSS inline end with both arrows and dragging', async () => {
  const grid = await fixture<LyraDashboardGrid>(html`
    <lr-dashboard-grid dir="ltr" style="direction:rtl;inline-size:720px;max-inline-size:none" columns="4" gap="0"
      cells-draggable cells-resizable .layout=${[{ cellId: 'a', x: 0, y: 0, w: 1, h: 1 }]}></lr-dashboard-grid>
  `);
  const cell = grid.shadowRoot!.querySelector<HTMLElement>('[part="cell"]')!;
  const changes: number[][] = [];
  grid.addEventListener('lr-layout-change', (event) => {
    const { x, w } = event.detail.layout[0]!;
    changes.push([x, w]);
  });
  for (const shiftKey of [false, true]) {
    cell.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft', ctrlKey: true, shiftKey, bubbles: true }));
    const target = shiftKey ? cell.querySelector<HTMLElement>('[part="resize-handle"]')! : cell;
    target.dispatchEvent(new PointerEvent('pointerdown', { isPrimary: true, pointerId: 31, bubbles: true }));
    window.dispatchEvent(new PointerEvent('pointermove', { pointerId: 31, clientX: -180 }));
    window.dispatchEvent(new PointerEvent('pointerup', { pointerId: 31, clientX: -180 }));
  }
  expect(changes).to.deep.equal([[1, 1], [1, 1], [0, 2], [0, 2]]);
});

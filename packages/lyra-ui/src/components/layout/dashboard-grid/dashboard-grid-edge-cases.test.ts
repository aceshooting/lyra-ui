import { expectStaleAttribute } from '../../../../test/expected-stale-attributes.js';
import { expectLocaleFallback } from '../../../../test/expected-locale-fallbacks.js';
import { fixture, expect, html, waitUntil } from '@open-wc/testing';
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

expectLocaleFallback('ar-EG', ['dashboardCellMoved', 'dashboardCellResized', 'dashboardGridLabel', 'noData']);

describe("pointer resize", () => {
  it("admits only primary-button primary pointers for both drag and resize", async () => {
    const el = (await fixture(
      html`<lr-dashboard-grid
        cells-draggable
        cells-resizable
      ></lr-dashboard-grid>`
    )) as LyraDashboardGrid;
    el.layout = [{ cellId: "a", x: 0, y: 0, w: 1, h: 1 }];
    await el.updateComplete;
    const wrapper = el.shadowRoot!.querySelector(
      '[part="cell"]'
    ) as HTMLElement;
    const handle = el.shadowRoot!.querySelector(
      '[part="resize-handle"]'
    ) as HTMLElement;
    wrapper.setPointerCapture = () => {};
    handle.setPointerCapture = () => {};

    for (const init of [
      { isPrimary: false, button: 0, pointerId: 311 },
      { isPrimary: true, button: 1, pointerId: 312 },
    ]) {
      wrapper.dispatchEvent(
        new PointerEvent("pointerdown", { ...init, bubbles: true })
      );
      expect(wrapper.hasAttribute("data-dragging")).to.be.false;

      handle.dispatchEvent(
        new PointerEvent("pointerdown", {
          ...init,
          pointerId: init.pointerId + 10,
          bubbles: true,
          composed: true,
        })
      );
      expect(wrapper.hasAttribute("data-resizing")).to.be.false;
    }
  });

  it("resizes a cell vertically (grid-snapped) and emits lr-cell-resize on release", async () => {
    const el = (await fixture(
      html`<lr-dashboard-grid
        cells-resizable
        row-height="50"
        gap="8"
      ></lr-dashboard-grid>`
    )) as LyraDashboardGrid;
    el.layout = [{ cellId: "a", x: 0, y: 0, w: 1, h: 1 }];
    await el.updateComplete;
    const handle = el.shadowRoot!.querySelector(
      '[part="resize-handle"]'
    ) as HTMLElement;
    handle.setPointerCapture = () => {};
    handle.dispatchEvent(
      new PointerEvent("pointerdown", {
        isPrimary: true,
        pointerId: 1,
        clientX: 0,
        clientY: 0,
        bubbles: true,
      })
    );
    // rowPitch = 50 + 8 = 58px; two full rows taller.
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
          size: { w: number; h: number };
          previous: { w: number; h: number };
        }
      | undefined;
    el.addEventListener(
      "lr-cell-resize",
      (e) => (detail = (e as CustomEvent).detail)
    );
    window.dispatchEvent(
      new PointerEvent("pointerup", { pointerId: 1, clientX: 0, clientY: 116 })
    );
    expect(detail).to.deep.equal({
      cellId: "a",
      size: { w: 1, h: 3 },
      previous: { w: 1, h: 1 },
    });
  });

  it("grows from the physical left-side inline-end handle under RTL", async () => {
    const host = (await fixture(html`
      <div dir="rtl">
        <lr-dashboard-grid cells-resizable columns="4"></lr-dashboard-grid>
      </div>
    `)) as HTMLElement;
    const el = host.querySelector("lr-dashboard-grid") as LyraDashboardGrid;
    el.layout = [{ cellId: "a", x: 0, y: 0, w: 1, h: 1 }];
    await el.updateComplete;
    const handle = el.shadowRoot!.querySelector(
      '[part="resize-handle"]'
    ) as HTMLElement;
    handle.setPointerCapture = () => {};
    let width: number | undefined;
    el.addEventListener("lr-cell-resize", (event) => {
      width = (event as CustomEvent<{ size: { w: number } }>).detail.size.w;
    });
    handle.dispatchEvent(
      new PointerEvent("pointerdown", {
        isPrimary: true,
        pointerId: 313,
        button: 0,
        clientX: 0,
        clientY: 0,
        bubbles: true,
      })
    );
    window.dispatchEvent(
      new PointerEvent("pointermove", {
        pointerId: 313,
        clientX: -10_000,
        clientY: 0,
      })
    );
    window.dispatchEvent(
      new PointerEvent("pointerup", {
        pointerId: 313,
        clientX: -10_000,
        clientY: 0,
      })
    );

    expect(width).to.equal(4);
  });

  it("rolls back the live resize preview without terminal events when the gesture is canceled", async () => {
    for (const [index, endType] of (
      ["pointercancel", "lostpointercapture"] as const
    ).entries()) {
      const el = (await fixture(
        html`<lr-dashboard-grid
          cells-resizable
          row-height="50"
          gap="8"
        ></lr-dashboard-grid>`
      )) as LyraDashboardGrid;
      el.layout = [{ cellId: "a", x: 0, y: 0, w: 1, h: 1 }];
      await el.updateComplete;
      const wrapper = el.shadowRoot!.querySelector(
        '[part="cell"]'
      ) as HTMLElement;
      const handle = el.shadowRoot!.querySelector(
        '[part="resize-handle"]'
      ) as HTMLElement;
      handle.setPointerCapture = () => {};
      handle.releasePointerCapture = () => {};
      const originalGridRow = wrapper.style.gridRow;
      let resizes = 0;
      let layouts = 0;
      el.addEventListener("lr-cell-resize", () => resizes++);
      el.addEventListener("lr-layout-change", () => layouts++);
      const pointerId = 90 + index;

      handle.dispatchEvent(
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

      expect(resizes, endType).to.equal(0);
      expect(layouts, endType).to.equal(0);
      expect(wrapper.style.gridRow, endType).to.equal(originalGridRow);
    }
  });

  it("aborts an active resize when grid or per-cell capability is revoked", async () => {
    const cases: Array<{
      name: string;
      revoke: (el: LyraDashboardGrid) => void;
    }> = [
      {
        name: "cells-resizable",
        revoke: (el) => {
          el.cellsResizable = false;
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
        html`<lr-dashboard-grid cells-resizable></lr-dashboard-grid>`
      )) as LyraDashboardGrid;
      el.layout = [{ cellId: "a", x: 0, y: 0, w: 1, h: 1 }];
      await el.updateComplete;
      const wrapper = el.shadowRoot!.querySelector(
        '[part="cell"]'
      ) as HTMLElement;
      const handle = el.shadowRoot!.querySelector(
        '[part="resize-handle"]'
      ) as HTMLElement;
      handle.setPointerCapture = () => {};
      handle.hasPointerCapture = () => true;
      let releasedPointerId: number | undefined;
      handle.releasePointerCapture = (pointerId) => {
        releasedPointerId = pointerId;
      };
      let resizes = 0;
      el.addEventListener("lr-cell-resize", () => (resizes += 1));
      const pointerId = 70 + index;
      handle.dispatchEvent(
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

      expect(resizes, testCase.name).to.equal(0);
      expect(wrapper.hasAttribute("data-resizing"), testCase.name).to.be.false;
      expect(releasedPointerId, testCase.name).to.equal(pointerId);
    }
  });

  it('clears (rather than sets) the collision-preview outline while resizing under collision="overlap"', async () => {
    const el = (await fixture(
      html`<lr-dashboard-grid
        cells-resizable
        collision="overlap"
        row-height="50"
        gap="8"
      ></lr-dashboard-grid>`
    )) as LyraDashboardGrid;
    el.layout = [
      { cellId: "a", x: 0, y: 0, w: 1, h: 1 },
      { cellId: "b", x: 0, y: 1, w: 1, h: 1 },
    ];
    await el.updateComplete;
    const wrapper = el.shadowRoot!.querySelector(
      '[data-cell-id="a"]'
    ) as HTMLElement;
    const handle = el.shadowRoot!.querySelector(
      '[part="resize-handle"]'
    ) as HTMLElement;
    handle.setPointerCapture = () => {};
    wrapper.setAttribute("data-collision", "");
    handle.dispatchEvent(
      new PointerEvent("pointerdown", {
        isPrimary: true,
        pointerId: 503,
        clientX: 0,
        clientY: 0,
        bubbles: true,
      })
    );
    window.dispatchEvent(
      new PointerEvent("pointermove", {
        pointerId: 503,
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
        pointerId: 503,
        clientX: 0,
        clientY: 116,
      })
    );
    // Growing "a" downward by two rows overlaps cell "b", but collision="overlap" clears the
    // marker instead of computing/toggling it.
    expect(wrapper.hasAttribute("data-collision")).to.be.false;
    expect(collisionDetail!.accepted).to.be.true;
  });

  it("commits nothing on pointerup when no pointermove ever preceded it (preview never applied)", async () => {
    const el = (await fixture(
      html`<lr-dashboard-grid cells-resizable></lr-dashboard-grid>`
    )) as LyraDashboardGrid;
    el.layout = [{ cellId: "a", x: 0, y: 0, w: 1, h: 1 }];
    await el.updateComplete;
    const handle = el.shadowRoot!.querySelector(
      '[part="resize-handle"]'
    ) as HTMLElement;
    handle.setPointerCapture = () => {};
    let resizes = 0;
    el.addEventListener("lr-cell-resize", () => resizes++);
    handle.dispatchEvent(
      new PointerEvent("pointerdown", {
        isPrimary: true,
        pointerId: 504,
        clientX: 0,
        clientY: 0,
        bubbles: true,
      })
    );
    window.dispatchEvent(new PointerEvent("pointerup", { pointerId: 504 }));
    expect(resizes).to.equal(0);
    expect(el.layout).to.deep.equal([{ cellId: "a", x: 0, y: 0, w: 1, h: 1 }]);
  });
});

describe("narrow allocation", () => {
  it("switches to a single stacked column inside a 320px container", async () => {
    const container = document.createElement("div");
    container.style.inlineSize = "320px";
    const el = (await fixture(
      html`<lr-dashboard-grid .layout=${twoCells()}>
        <div cell-id="a">A</div>
        <div cell-id="b">B</div>
      </lr-dashboard-grid>`,
      { parentNode: container }
    )) as LyraDashboardGrid;
    await el.updateComplete;
    const base = el.shadowRoot!.querySelector('[part="base"]') as HTMLElement;
    expect(getComputedStyle(base).display).to.equal("flex");
    expect(
      (el as unknown as HTMLElement).getBoundingClientRect().width
    ).to.be.at.most(320);
  });

  for (const direction of ["ltr", "rtl"] as const) {
    it(`keeps short resizable custom cells at least as tall as their 40px handle in ${direction.toUpperCase()}`, async () => {
      const wrapper = await fixture<HTMLElement>(html`
        <div
          dir=${direction}
          style="inline-size: 320px; max-inline-size: 100%;"
        >
          <lr-dashboard-grid
            cells-resizable
            style="inline-size: 100%;"
            .layout=${twoCells()}
          >
            <div cell-id="a">A</div>
            <div cell-id="b">B</div>
          </lr-dashboard-grid>
        </div>
      `);
      const el = wrapper.querySelector(
        "lr-dashboard-grid"
      ) as LyraDashboardGrid;
      await el.updateComplete;
      const cells = [
        ...el.shadowRoot!.querySelectorAll<HTMLElement>('[part="cell"]'),
      ];
      const handles = [
        ...el.shadowRoot!.querySelectorAll<HTMLElement>(
          '[part="resize-handle"]'
        ),
      ];

      expect(cells.length).to.equal(2);
      expect(handles.length).to.equal(2);
      for (let index = 0; index < cells.length; index += 1) {
        expect(cells[index]!.getBoundingClientRect().height).to.be.at.least(36);
        expect(cells[index]!.getBoundingClientRect().height).to.be.at.least(
          handles[index]!.getBoundingClientRect().height
        );
      }
      expect(cells[1]!.getBoundingClientRect().top).to.be.at.least(
        cells[0]!.getBoundingClientRect().bottom + Number(el.gap) - 1
      );
      expect(getComputedStyle(cells[0]!).direction).to.equal(direction);
    });

    it(`contains unbroken custom-cell text inside a 320px ${direction.toUpperCase()} stack`, async () => {
      const longText = "LocalizationWithoutBreakOpportunity".repeat(100);
      const wrapper = await fixture<HTMLElement>(html`
        <div
          dir=${direction}
          style="inline-size: 320px; max-inline-size: 100%;"
        >
          <lr-dashboard-grid style="inline-size: 100%;" .layout=${twoCells()}>
            <div cell-id="a">${longText}</div>
            <div cell-id="b">B</div>
          </lr-dashboard-grid>
        </div>
      `);
      const el = wrapper.querySelector(
        "lr-dashboard-grid"
      ) as LyraDashboardGrid;
      await el.updateComplete;
      const base = el.shadowRoot!.querySelector<HTMLElement>('[part="base"]')!;
      const cells = [
        ...el.shadowRoot!.querySelectorAll<HTMLElement>('[part="cell"]'),
      ];
      const custom = el.querySelector<HTMLElement>('[cell-id="a"]')!;

      expect(wrapper.scrollWidth).to.be.at.most(wrapper.clientWidth);
      expect(el.scrollWidth).to.be.at.most(el.clientWidth);
      expect(base.scrollWidth).to.be.at.most(base.clientWidth);
      expect(custom.scrollWidth).to.be.at.most(custom.clientWidth);
      expect(
        cells.every((cell) => cell.scrollWidth <= cell.clientWidth)
      ).to.equal(true);
      expect(getComputedStyle(custom).direction).to.equal(direction);
    });
  }

  it("preserves an explicit custom-cell scrollport while containing it inside the stack", async () => {
    const longText = "ChildOwnedHorizontalScrollContent".repeat(100);
    const wrapper = await fixture<HTMLElement>(html`
      <div style="inline-size: 320px; max-inline-size: 100%;">
        <lr-dashboard-grid
          style="inline-size: 100%;"
          .layout=${[twoCells()[0]!]}
        >
          <div cell-id="a" style="overflow: auto; white-space: nowrap;">
            ${longText}
          </div>
        </lr-dashboard-grid>
      </div>
    `);
    const el = wrapper.querySelector("lr-dashboard-grid") as LyraDashboardGrid;
    await el.updateComplete;
    const custom = el.querySelector<HTMLElement>('[cell-id="a"]')!;

    expect(wrapper.scrollWidth).to.be.at.most(wrapper.clientWidth);
    expect(custom.scrollWidth).to.be.greaterThan(custom.clientWidth);
    expect(getComputedStyle(custom).overflowX).to.equal("auto");
  });
});

describe("accessibility", () => {
  it("is accessible with populated, draggable, and resizable cells", async () => {
    // Rows tall enough for a rendered stat, so no widget body becomes a scroll region of its own.
    const el = (await fixture(
      html`<lr-dashboard-grid
        cells-draggable
        cells-resizable
        row-height="160"
      ></lr-dashboard-grid>`
    )) as LyraDashboardGrid;
    el.layout = [
      {
        cellId: "a",
        x: 0,
        y: 0,
        w: 2,
        h: 2,
        label: "Users",
        widget: { type: "stat", props: { label: "Users", value: "12" } },
      },
      {
        cellId: "b",
        x: 2,
        y: 0,
        w: 2,
        h: 2,
        label: "Errors",
        widget: { type: "stat", props: { label: "Errors", value: "0" } },
      },
    ];
    await el.updateComplete;
    const renderers = Array.from(el.querySelectorAll("lr-widget-renderer"));
    expect(renderers.map((renderer) => (renderer as unknown as { hasUpdated: boolean }).hasUpdated), "updateComplete covers the widget bodies")
      .to.deep.equal([true, true]);
    // The default cells render their stat after the grid's own update. Two 160px rows fit the stat,
    // so neither body is a scroll region (the clipped-body tab stop is covered by the populated
    // accessibility block below).
    const bodies = () =>
      [...el.querySelectorAll<HTMLElement>("[data-dashboard-grid-default-cell]")].map(
        (cell) => cell.shadowRoot?.querySelector<HTMLElement>('[part="body"]') ?? null
      );
    await waitUntil(
      () => bodies().length === 2 && bodies().every((body) => body !== null),
      "each stat body renders"
    );
    expect(bodies().map((body) => body!.scrollHeight > body!.clientHeight)).to.deep.equal([false, false]);
    expect(bodies().map((body) => body!.hasAttribute("tabindex"))).to.deep.equal([false, false]);
    await expect(el).to.be.accessible();
  });

  it("falls back to the localized default aria-label, overridable via a host aria-label", async () => {
    const el = (await fixture(
      html`<lr-dashboard-grid></lr-dashboard-grid>`
    )) as LyraDashboardGrid;
    el.layout = [{ cellId: "a", x: 0, y: 0, w: 1, h: 1 }];
    await el.updateComplete;
    expect(
      el.shadowRoot!.querySelector('[part="base"]')!.getAttribute("aria-label")
    ).to.equal("Dashboard grid");
    el.accessibleLabel = "Ops overview";
    await el.updateComplete;
    expect(
      el.shadowRoot!.querySelector('[part="base"]')!.getAttribute("aria-label")
    ).to.equal("Ops overview");
  });

  it("preserves an explicitly empty host aria-label instead of replacing it with the fallback", async () => {
    const el = (await fixture(
      html`<lr-dashboard-grid aria-label=""></lr-dashboard-grid>`
    )) as LyraDashboardGrid;
    el.layout = [{ cellId: "a", x: 0, y: 0, w: 1, h: 1 }];
    await el.updateComplete;

    expect(
      el.shadowRoot!.querySelector('[part="base"]')!.getAttribute("aria-label")
    ).to.equal("");
  });
});

describe("localized strings", () => {
  it("routes the grid label through this.localize with a .strings override", async () => {
    const el = (await fixture(
      html`<lr-dashboard-grid
        .strings=${{ dashboardGridLabel: "Tableau de bord" }}
      ></lr-dashboard-grid>`
    )) as LyraDashboardGrid;
    el.layout = [{ cellId: "a", x: 0, y: 0, w: 1, h: 1 }];
    await el.updateComplete;
    expect(
      el.shadowRoot!.querySelector('[part="base"]')!.getAttribute("aria-label")
    ).to.equal("Tableau de bord");
  });

  it("routes the collision-rejected announcement through this.localize with a .strings override", async () => {
    const el = (await fixture(
      html`<lr-dashboard-grid
        cells-draggable
        collision="reject"
        .strings=${{ dashboardCellCollisionRejected: "{label} bloqué" }}
      ></lr-dashboard-grid>`
    )) as LyraDashboardGrid;
    el.layout = [
      { cellId: "a", x: 0, y: 0, w: 1, h: 1, label: "Alpha" },
      { cellId: "b", x: 1, y: 0, w: 1, h: 1 },
    ];
    await el.updateComplete;
    const cellA = el.shadowRoot!.querySelector(
      '[data-cell-id="a"]'
    ) as HTMLElement;
    cellA.dispatchEvent(
      new KeyboardEvent("keydown", {
        key: "ArrowRight",
        ctrlKey: true,
        bubbles: true,
        cancelable: true,
      })
    );
    // The live-region text itself flushes on a throttled delay (see `Announcer`) -- rather than
    // wait out that timer, this asserts against the announcer's own synchronously-set pending
    // text, which `announce()` populates immediately regardless of when the throttle flushes it
    // into `liveText`/the DOM. Mirrors `lr-flow-canvas`'s choice to not test throttled live-region
    // text directly; this goes one step further to still prove the call site's key/interpolation.
    const announcer = (el as unknown as { announcer: { pendingText?: string } })
      .announcer;
    expect(announcer.pendingText).to.equal("Alpha bloqué");
  });

  it('provides English defaults for move, resize, and collision announcements', async () => {
    const el = (await fixture(
      html`<lr-dashboard-grid
        cells-draggable
        cells-resizable
      ></lr-dashboard-grid>`
    )) as LyraDashboardGrid;
    el.layout = [
      { cellId: 'a', x: 0, y: 0, w: 1, h: 1, label: 'Alpha' },
      { cellId: 'b', x: 2, y: 0, w: 1, h: 1, label: 'Beta' },
    ];
    await el.updateComplete;
    const cellA = el.shadowRoot!.querySelector(
      '[data-cell-id="a"]'
    ) as HTMLElement;
    const announcer = (
      el as unknown as {
        announcer: { pendingText?: string };
      }
    ).announcer;
    let proposedLayout: readonly LyraDashboardCell[] | undefined;
    el.addEventListener('lr-layout-change', (event) => {
      proposedLayout = event.detail.layout;
    });

    cellA.dispatchEvent(
      new KeyboardEvent('keydown', {
        key: 'ArrowRight',
        ctrlKey: true,
        bubbles: true,
        cancelable: true,
      })
    );
    expect(announcer.pendingText).to.equal(undefined);
    el.layout = proposedLayout!;
    await el.updateComplete;
    expect(announcer.pendingText).to.equal('Alpha moved to column 2, row 1.');

    proposedLayout = undefined;
    cellA.dispatchEvent(
      new KeyboardEvent('keydown', {
        key: 'ArrowDown',
        ctrlKey: true,
        shiftKey: true,
        bubbles: true,
        cancelable: true,
      })
    );
    expect(announcer.pendingText).to.equal('Alpha moved to column 2, row 1.');
    el.layout = proposedLayout!;
    await el.updateComplete;
    expect(announcer.pendingText).to.equal(
      'Alpha resized to width 1, height 2.'
    );

    el.layout = [
      { cellId: 'a', x: 0, y: 0, w: 1, h: 1, label: 'Alpha' },
      { cellId: 'b', x: 1, y: 0, w: 1, h: 1, label: 'Beta' },
    ];
    await el.updateComplete;
    const updatedCellA = el.shadowRoot!.querySelector(
      '[data-cell-id="a"]'
    ) as HTMLElement;
    updatedCellA.dispatchEvent(
      new KeyboardEvent('keydown', {
        key: 'ArrowRight',
        ctrlKey: true,
        bubbles: true,
        cancelable: true,
      })
    );
    expect(announcer.pendingText).to.equal(
      'Alpha cannot be placed there because it overlaps another cell.'
    );
  });
});

describe("defensive edge cases", () => {
  it("cancels an active drag through willUpdate when readonly flips true without a following pointer event", async () => {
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
    wrapper.dispatchEvent(
      new PointerEvent("pointerdown", {
        isPrimary: true,
        pointerId: 42,
        clientX: 0,
        clientY: 0,
        bubbles: true,
      })
    );
    expect(wrapper.hasAttribute("data-dragging")).to.be.true;

    // No pointermove/pointerup ever follows -- only the property change and the resulting
    // update cycle. If willUpdate() didn't proactively cancel the gesture here, the drag state
    // (and its window-level listeners) would leak indefinitely.
    el.readonly = true;
    await el.updateComplete;

    expect(
      wrapper.hasAttribute("data-dragging"),
      "canceled before any further pointer event"
    ).to.be.false;
    expect(releasedPointerId).to.equal(42);
  });

  it("cancels an active resize through willUpdate when readonly flips true without a following pointer event", async () => {
    const el = (await fixture(
      html`<lr-dashboard-grid cells-resizable></lr-dashboard-grid>`
    )) as LyraDashboardGrid;
    el.layout = [{ cellId: "a", x: 0, y: 0, w: 2, h: 2 }];
    await el.updateComplete;
    const wrapper = el.shadowRoot!.querySelector(
      '[part="cell"]'
    ) as HTMLElement;
    const handle = el.shadowRoot!.querySelector(
      '[part="resize-handle"]'
    ) as HTMLElement;
    handle.setPointerCapture = () => {};
    handle.hasPointerCapture = () => true;
    let releasedPointerId: number | undefined;
    handle.releasePointerCapture = (pointerId) => {
      releasedPointerId = pointerId;
    };
    handle.dispatchEvent(
      new PointerEvent("pointerdown", {
        isPrimary: true,
        pointerId: 43,
        clientX: 0,
        clientY: 0,
        bubbles: true,
      })
    );
    expect(wrapper.hasAttribute("data-resizing")).to.be.true;

    el.readonly = true;
    await el.updateComplete;

    expect(
      wrapper.hasAttribute("data-resizing"),
      "canceled before any further pointer event"
    ).to.be.false;
    expect(releasedPointerId).to.equal(43);
  });

  it("swallows a stale-pointer NotFoundError when releasing capture during a canceled drag", async () => {
    const el = (await fixture(
      html`<lr-dashboard-grid cells-draggable></lr-dashboard-grid>`
    )) as LyraDashboardGrid;
    el.layout = [{ cellId: "a", x: 0, y: 0, w: 1, h: 1 }];
    await el.updateComplete;
    const wrapper = el.shadowRoot!.querySelector(
      '[part="cell"]'
    ) as HTMLElement;
    wrapper.setPointerCapture = () => {};
    // A browser can report the capture as already gone (e.g. an implicit native release) by the
    // time cancellation runs; that must not surface as an uncaught error.
    wrapper.releasePointerCapture = () => {
      throw new DOMException("already released", "NotFoundError");
    };
    wrapper.dispatchEvent(
      new PointerEvent("pointerdown", {
        isPrimary: true,
        pointerId: 7,
        clientX: 0,
        clientY: 0,
        bubbles: true,
      })
    );
    expect(wrapper.hasAttribute("data-dragging")).to.be.true;

    expect(() =>
      window.dispatchEvent(new PointerEvent("pointercancel", { pointerId: 7 }))
    ).to.not.throw();
    expect(wrapper.hasAttribute("data-dragging")).to.be.false;
  });

  it("cancels a pending preview animation frame when a drag is aborted before the frame ever flushes", async () => {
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
    const originalRequest = window.requestAnimationFrame;
    const originalCancel = window.cancelAnimationFrame;
    const pending = new Set<number>();
    let nextFrame = 700;
    window.requestAnimationFrame = ((_callback: FrameRequestCallback) => {
      const frame = nextFrame++;
      pending.add(frame);
      return frame;
    }) as typeof window.requestAnimationFrame;
    window.cancelAnimationFrame = ((frame: number) => {
      pending.delete(frame);
    }) as typeof window.cancelAnimationFrame;
    try {
      wrapper.dispatchEvent(
        new PointerEvent("pointerdown", {
          isPrimary: true,
          pointerId: 601,
          clientX: 0,
          clientY: 0,
          bubbles: true,
        })
      );
      window.dispatchEvent(
        new PointerEvent("pointermove", {
          pointerId: 601,
          clientX: 0,
          clientY: 116,
        })
      );
      expect(pending.size).to.equal(1);
      // Revoked draggability is visible to the release handler immediately (a synchronous read, no
      // update cycle needed); the following pointerup aborts the gesture before its already-
      // queued frame ever flushes, so the frame must be canceled, not merely abandoned.
      el.cellsDraggable = false;
      window.dispatchEvent(
        new PointerEvent("pointerup", {
          pointerId: 601,
          clientX: 0,
          clientY: 116,
        })
      );
      expect(pending.size).to.equal(0);
    } finally {
      window.requestAnimationFrame = originalRequest;
      window.cancelAnimationFrame = originalCancel;
    }
  });

  it("cancels a pending preview animation frame when a resize is aborted before the frame ever flushes", async () => {
    const el = (await fixture(
      html`<lr-dashboard-grid
        cells-resizable
        row-height="50"
        gap="8"
      ></lr-dashboard-grid>`
    )) as LyraDashboardGrid;
    el.layout = [{ cellId: "a", x: 0, y: 0, w: 1, h: 1 }];
    await el.updateComplete;
    const handle = el.shadowRoot!.querySelector(
      '[part="resize-handle"]'
    ) as HTMLElement;
    handle.setPointerCapture = () => {};
    const originalRequest = window.requestAnimationFrame;
    const originalCancel = window.cancelAnimationFrame;
    const pending = new Set<number>();
    let nextFrame = 800;
    window.requestAnimationFrame = ((_callback: FrameRequestCallback) => {
      const frame = nextFrame++;
      pending.add(frame);
      return frame;
    }) as typeof window.requestAnimationFrame;
    window.cancelAnimationFrame = ((frame: number) => {
      pending.delete(frame);
    }) as typeof window.cancelAnimationFrame;
    try {
      handle.dispatchEvent(
        new PointerEvent("pointerdown", {
          isPrimary: true,
          pointerId: 602,
          clientX: 0,
          clientY: 0,
          bubbles: true,
        })
      );
      window.dispatchEvent(
        new PointerEvent("pointermove", {
          pointerId: 602,
          clientX: 0,
          clientY: 116,
        })
      );
      expect(pending.size).to.equal(1);
      el.cellsResizable = false;
      window.dispatchEvent(
        new PointerEvent("pointerup", {
          pointerId: 602,
          clientX: 0,
          clientY: 116,
        })
      );
      expect(pending.size).to.equal(0);
    } finally {
      window.requestAnimationFrame = originalRequest;
      window.cancelAnimationFrame = originalCancel;
    }
  });

  it("ignores a light-DOM child with no cell-id attribute while syncing default cells", async () => {
    const el = (await fixture(
      html`<lr-dashboard-grid
        ><p>Just some decorative content</p></lr-dashboard-grid
      >`
    )) as LyraDashboardGrid;
    const plain = el.querySelector("p") as HTMLElement;
    el.layout = [{ cellId: "a", x: 0, y: 0, w: 1, h: 1 }];
    await el.updateComplete;

    expect(plain.hasAttribute("slot")).to.be.false;
    expect(plain.hasAttribute("cell-id")).to.be.false;
    expect(el.querySelector('[data-cell-id="a"]') !== null).to.be.true;
  });

  it("safely no-ops focusing a cell that disappears before its scheduled focus microtask runs", async () => {
    const el = (await fixture(
      html`<lr-dashboard-grid></lr-dashboard-grid>`
    )) as LyraDashboardGrid;
    el.layout = twoCells();
    await el.updateComplete;
    const first = el.shadowRoot!.querySelector(
      '[data-cell-id="a"]'
    ) as HTMLElement;

    // Roving-nav focus onto "b" schedules `this.cellElement("b")?.focus()` for after the next
    // update completes. Remove "b" from the public layout before that microtask runs.
    first.dispatchEvent(
      new KeyboardEvent("keydown", {
        key: "ArrowRight",
        bubbles: true,
        cancelable: true,
      })
    );
    el.layout = [twoCells()[0]!];
    await el.updateComplete;
    await Promise.resolve();

    expect(
      el.shadowRoot!.querySelector('[data-cell-id="b"]') === null
    ).to.equal(true);
    expect(
      el.shadowRoot!.activeElement === null,
      'cellElement("b") found nothing, so the scheduled focus() was skipped'
    ).to.equal(true);
  });

  it("ignores a key that is neither an arrow, Home/End, nor part of a modified-arrow shortcut", async () => {
    const el = (await fixture(
      html`<lr-dashboard-grid></lr-dashboard-grid>`
    )) as LyraDashboardGrid;
    el.layout = twoCells();
    await el.updateComplete;
    const first = el.shadowRoot!.querySelector(
      '[data-cell-id="a"]'
    ) as HTMLElement;
    expect(first.getAttribute("tabindex")).to.equal("0");

    first.dispatchEvent(
      new KeyboardEvent("keydown", {
        key: "Enter",
        bubbles: true,
        cancelable: true,
      })
    );
    await el.updateComplete;

    expect(first.getAttribute("tabindex")).to.equal("0");
    expect(el.shadowRoot!.activeElement === null).to.equal(true);
  });

  it("moves the focused cell for the remaining Ctrl+Arrow directions (left/down/up)", async () => {
    const cases: Array<{ key: string; expected: { x: number; y: number } }> = [
      { key: "ArrowLeft", expected: { x: 1, y: 2 } },
      { key: "ArrowDown", expected: { x: 2, y: 3 } },
      { key: "ArrowUp", expected: { x: 2, y: 1 } },
    ];
    for (const { key, expected } of cases) {
      const el = (await fixture(
        html`<lr-dashboard-grid cells-draggable></lr-dashboard-grid>`
      )) as LyraDashboardGrid;
      el.layout = [{ cellId: "a", x: 2, y: 2, w: 1, h: 1 }];
      await el.updateComplete;
      const cellEl = el.shadowRoot!.querySelector(
        '[part="cell"]'
      ) as HTMLElement;
      let detail: { position: { x: number; y: number } } | undefined;
      el.addEventListener(
        "lr-cell-move",
        (e) => (detail = (e as CustomEvent).detail)
      );
      cellEl.dispatchEvent(
        new KeyboardEvent("keydown", {
          key,
          ctrlKey: true,
          bubbles: true,
          cancelable: true,
        })
      );
      expect(detail?.position, key).to.deep.equal(expected);
    }
  });

  it("shrinks height via Ctrl+Shift+ArrowUp", async () => {
    const el = (await fixture(
      html`<lr-dashboard-grid cells-resizable></lr-dashboard-grid>`
    )) as LyraDashboardGrid;
    el.layout = [{ cellId: "a", x: 0, y: 0, w: 2, h: 2 }];
    await el.updateComplete;
    const cellEl = el.shadowRoot!.querySelector('[part="cell"]') as HTMLElement;
    let detail: { size: { w: number; h: number } } | undefined;
    el.addEventListener(
      "lr-cell-resize",
      (e) => (detail = (e as CustomEvent).detail)
    );
    cellEl.dispatchEvent(
      new KeyboardEvent("keydown", {
        key: "ArrowUp",
        ctrlKey: true,
        shiftKey: true,
        bubbles: true,
        cancelable: true,
      })
    );
    expect(detail).to.deep.equal({
      cellId: "a",
      size: { w: 2, h: 1 },
      previous: { w: 2, h: 2 },
    });
  });

  it("isolates its immutable layout snapshot from caller mutation until a new value is assigned", async () => {
    const el = (await fixture(
      html`<lr-dashboard-grid></lr-dashboard-grid>`
    )) as LyraDashboardGrid;
    const authored = [
      { cellId: "a", x: 0, y: 0, w: 2, h: 1, label: "Alpha" },
      { cellId: "b", x: 2, y: 0, w: 2, h: 1, label: "Beta" },
    ];
    el.layout = authored;
    await el.updateComplete;
    const snapshot = el.layout;
    authored.splice(1, 1);
    authored[0]!.x = 9;
    el.columns = 6;
    await el.updateComplete;

    expect(el.layout).to.have.length(2);
    expect(el.layout[0]!.x).to.equal(0);
    expect(Object.isFrozen(snapshot)).to.be.true;
    expect(Object.isFrozen(snapshot[0])).to.be.true;

    el.layout = authored;
    await el.updateComplete;
    expect(el.layout, 'the same array is ignored').to.have.length(2);
    el.layout = [...authored];
    await el.updateComplete;
    expect(el.layout).to.have.length(1);
    expect(el.layout[0]!.x).to.equal(4);
  });
});

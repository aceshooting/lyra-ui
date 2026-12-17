import { expectLocaleFallback } from '../../../../test/expected-locale-fallbacks.js';
import { fixture, expect, html, elementUpdated, oneEvent, waitUntil } from '@open-wc/testing';
import { resetMouse } from '../../../../test/wtr-mouse.js';
import '../../lr-multi-split.js';
import type { LyraMultiSplit } from '../../lr-multi-split.js';
import { mockWidth, pointerDown, pointerMove, installStubResizeObserver, fireCollapseResize } from '../../../../test/multi-split-fixtures.js';

// A press that fails mid-test must not leave the pointer down or hovering for the next test.
afterEach(() => resetMouse());

expectLocaleFallback('ar-EG', ['resizeDivider', 'resizeValuePercent']);

/** A `window.matchMedia` stand-in whose `(max-width: <n>px)` queries are evaluated against a
 *  mutable pretend viewport width, so a test can cross a viewport-basis breakpoint on demand —
 *  the real viewport can't be resized from inside the test page. `px` is the only unit understood
 *  (the component serializes a bare number to `px` and hands any other unit to the browser
 *  verbatim), and the comparison is `<=`, matching real `max-width` semantics. Restore in a
 *  `finally`. */
function installMatchMediaStub(initialWidth: number): {
  setWidth(width: number): void;
  restore(): void;
} {
  const original = window.matchMedia;
  let width = initialWidth;
  const lists: Array<{
    media: string;
    max: number;
    listeners: Set<(e: MediaQueryListEvent) => void>;
  }> = [];

  window.matchMedia = ((query: string) => {
    const match = /\(max-width:\s*([\d.]+)px\)/.exec(query);
    const max = match ? Number.parseFloat(match[1]!) : Number.NaN;
    const entry = {
      media: query,
      max,
      listeners: new Set<(e: MediaQueryListEvent) => void>(),
    };
    lists.push(entry);
    return {
      media: query,
      get matches() {
        return width <= max;
      },
      addEventListener: (_type: string, fn: (e: MediaQueryListEvent) => void) =>
        entry.listeners.add(fn),
      removeEventListener: (
        _type: string,
        fn: (e: MediaQueryListEvent) => void
      ) => entry.listeners.delete(fn),
    } as unknown as MediaQueryList;
  }) as typeof window.matchMedia;

  return {
    setWidth(next: number): void {
      const before = lists.map((entry) => width <= entry.max);
      width = next;
      lists.forEach((entry, i) => {
        const matches = width <= entry.max;
        if (matches === before[i]) return;
        for (const fn of [...entry.listeners])
          fn({ matches, media: entry.media } as MediaQueryListEvent);
      });
    },
    restore(): void {
      window.matchMedia = original;
    },
  };
}

describe("dividerLabel", () => {
  it("overrides the divider aria-label template when set", async () => {
    const el = (await fixture(html`
      <lr-multi-split>
        <div>a</div>
        <div>b</div>
      </lr-multi-split>
    `)) as LyraMultiSplit;
    el.dividerLabel = (index: number, panelCount: number) =>
      `Diviseur ${index + 1} sur ${panelCount - 1}`;
    await el.updateComplete;
    const divider = el.shadowRoot!.querySelector('[part="divider"]')!;
    expect(divider.getAttribute("aria-label")).to.equal("Diviseur 1 sur 1");
  });

  it("falls back to the built-in English template when unset (regression)", async () => {
    const el = (await fixture(html`
      <lr-multi-split>
        <div>a</div>
        <div>b</div>
      </lr-multi-split>
    `)) as LyraMultiSplit;
    await el.updateComplete;
    const divider = el.shadowRoot!.querySelector('[part="divider"]')!;
    expect(divider.getAttribute("aria-label")).to.equal(
      "Resize divider between panel 1 and panel 2"
    );
  });
});

describe("orientationBreakpointBasis", () => {
  it('defaults to "container", leaving committed behavior unchanged', async () => {
    const el = (await fixture(
      html`<lr-multi-split
        ><div>a</div>
        <div>b</div></lr-multi-split
      >`
    )) as LyraMultiSplit;
    expect(el.orientationBreakpointBasis).to.equal("container");
    expect(el.effectiveOrientation).to.equal("horizontal");
    expect(el.hasAttribute("data-effective-orientation")).to.be.false;
  });

  it("reflects the basis to an attribute", async () => {
    const el = (await fixture(html`
      <lr-multi-split
        orientation-breakpoint="1px"
        orientation-breakpoint-basis="viewport"
      >
        <div>a</div>
        <div>b</div>
      </lr-multi-split>
    `)) as LyraMultiSplit;
    await elementUpdated(el);
    expect(el.getAttribute("orientation-breakpoint-basis")).to.equal(
      "viewport"
    );
  });

  it('goes narrow under basis="viewport" when an absurdly large breakpoint always matches', async () => {
    const el = (await fixture(html`
      <lr-multi-split
        orientation-breakpoint="99999px"
        orientation-breakpoint-basis="viewport"
      >
        <div>a</div>
        <div>b</div>
      </lr-multi-split>
    `)) as LyraMultiSplit;
    await elementUpdated(el);
    expect(el.effectiveOrientation).to.equal("vertical");
    expect(el.getAttribute("data-effective-orientation")).to.equal("vertical");
  });

  it('ignores the container width entirely under basis="viewport"', async () => {
    // The container is 120px wide, so a container-basis reading of a 1px breakpoint
    // would be "not below" anyway -- but a 99999px container-basis breakpoint WOULD be
    // below. Pairing a narrow container with a never-matching viewport query proves the
    // viewport path is the live one.
    const wrapper = (await fixture(html`
      <div style="inline-size: 120px">
        <lr-multi-split
          orientation-breakpoint="1px"
          orientation-breakpoint-basis="viewport"
        >
          <div>a</div>
          <div>b</div>
        </lr-multi-split>
      </div>
    `)) as HTMLElement;
    const split = wrapper.querySelector("lr-multi-split") as LyraMultiSplit;
    await elementUpdated(split);
    expect(split.effectiveOrientation).to.equal("horizontal");
  });

  it("re-queries matchMedia when the breakpoint changes at runtime", async () => {
    const el = (await fixture(html`
      <lr-multi-split
        orientation-breakpoint="1px"
        orientation-breakpoint-basis="viewport"
      >
        <div>a</div>
        <div>b</div>
      </lr-multi-split>
    `)) as LyraMultiSplit;
    await elementUpdated(el);
    expect(el.effectiveOrientation).to.equal("horizontal");
    el.orientationBreakpoint = "99999px";
    await elementUpdated(el);
    expect(
      el.effectiveOrientation,
      "a stale MediaQueryList would leave this horizontal"
    ).to.equal("vertical");
  });

  it("switches observation strategy when the basis changes at runtime", async () => {
    const el = (await fixture(html`
      <lr-multi-split
        orientation-breakpoint="99999px"
        orientation-breakpoint-basis="viewport"
      >
        <div>a</div>
        <div>b</div>
      </lr-multi-split>
    `)) as LyraMultiSplit;
    await elementUpdated(el);
    expect(el.effectiveOrientation).to.equal("vertical");
    el.orientationBreakpointBasis = "container";
    el.orientationBreakpoint = "1px";
    await elementUpdated(el);
    expect(
      el.effectiveOrientation,
      "container basis must consult the measured width"
    ).to.equal("horizontal");
  });

  it("emits lr-multi-split-orientation-change when a viewport-basis change flips the axis", async () => {
    const el = (await fixture(html`
      <lr-multi-split
        orientation-breakpoint="1px"
        orientation-breakpoint-basis="viewport"
      >
        <div>a</div>
        <div>b</div>
      </lr-multi-split>
    `)) as LyraMultiSplit;
    await elementUpdated(el);
    setTimeout(() => {
      el.orientationBreakpoint = "99999px";
    });
    const event = await oneEvent(el, "lr-multi-split-orientation-change");
    expect(event.detail.orientation).to.equal("vertical");
  });

  it('treats an unresolvable breakpoint as unset under basis="viewport"', async () => {
    const el = (await fixture(html`
      <lr-multi-split
        orientation-breakpoint="80vw"
        orientation-breakpoint-basis="viewport"
      >
        <div>a</div>
        <div>b</div>
      </lr-multi-split>
    `)) as LyraMultiSplit;
    await elementUpdated(el);
    expect(el.effectiveOrientation).to.equal("horizontal");
    expect(el.hasAttribute("data-effective-orientation")).to.be.false;
  });

  it("re-arms the media query after a disconnect/reconnect cycle", async () => {
    const el = (await fixture(html`
      <lr-multi-split
        orientation-breakpoint="1px"
        orientation-breakpoint-basis="viewport"
      >
        <div>a</div>
        <div>b</div>
      </lr-multi-split>
    `)) as LyraMultiSplit;
    await elementUpdated(el);
    el.remove();
    document.body.append(el);
    await elementUpdated(el);
    el.orientationBreakpoint = "99999px";
    await elementUpdated(el);
    expect(el.effectiveOrientation).to.equal("vertical");
    el.remove();
  });

  it("reports a breakpoint crossing that happened while it was detached", async () => {
    const media = installMatchMediaStub(1000);
    try {
      const el = (await fixture(html`
        <lr-multi-split
          orientation-breakpoint="600px"
          orientation-breakpoint-basis="viewport"
        >
          <div>a</div>
          <div>b</div>
        </lr-multi-split>
      `)) as LyraMultiSplit;
      await elementUpdated(el);
      expect(el.effectiveOrientation).to.equal("horizontal");

      // No `change` listener exists across this crossing (the controller tears it down on
      // disconnect) and a plain reconnect schedules no Lit update, so the reconnect itself is the
      // only chance to notice.
      el.remove();
      media.setWidth(500);
      document.body.append(el);
      await elementUpdated(el);

      expect(
        el.effectiveOrientation,
        "a stale axis would still read horizontal"
      ).to.equal("vertical");
      expect(el.getAttribute("data-effective-orientation")).to.equal(
        "vertical"
      );
      el.remove();
    } finally {
      media.restore();
    }
  });

  it("emits lr-multi-split-orientation-change for a crossing observed on reconnect", async () => {
    const media = installMatchMediaStub(1000);
    try {
      const el = (await fixture(html`
        <lr-multi-split
          orientation-breakpoint="600px"
          orientation-breakpoint-basis="viewport"
        >
          <div>a</div>
          <div>b</div>
        </lr-multi-split>
      `)) as LyraMultiSplit;
      await elementUpdated(el);
      el.remove();
      media.setWidth(500);

      let emitted: string | undefined;
      el.addEventListener("lr-multi-split-orientation-change", (e) => {
        emitted = (e as CustomEvent<{ orientation: string }>).detail
          .orientation;
      });
      document.body.append(el);
      await elementUpdated(el);
      expect(emitted).to.equal("vertical");
      el.remove();
    } finally {
      media.restore();
    }
  });

  it("stays silent on a reconnect that crossed nothing", async () => {
    const media = installMatchMediaStub(500);
    try {
      const el = (await fixture(html`
        <lr-multi-split
          orientation-breakpoint="600px"
          orientation-breakpoint-basis="viewport"
        >
          <div>a</div>
          <div>b</div>
        </lr-multi-split>
      `)) as LyraMultiSplit;
      await elementUpdated(el);
      expect(el.effectiveOrientation).to.equal("vertical");

      let emitted = 0;
      el.addEventListener("lr-multi-split-orientation-change", () => {
        emitted += 1;
      });
      el.remove();
      document.body.append(el);
      await elementUpdated(el);
      expect(el.effectiveOrientation).to.equal("vertical");
      expect(emitted, "nothing transitioned across the reconnect").to.equal(0);
      el.remove();
    } finally {
      media.restore();
    }
  });

  it("is accessible with a viewport-basis breakpoint set", async () => {
    const el = (await fixture(html`
      <lr-multi-split
        orientation-breakpoint="99999px"
        orientation-breakpoint-basis="viewport"
      >
        <div>a</div>
        <div>b</div>
      </lr-multi-split>
    `)) as LyraMultiSplit;
    await elementUpdated(el);
    await expect(el).to.be.accessible();
  });

  it("does not emit lr-multi-split-orientation-change on the initial render", async () => {
    // Lit's first `changed` map lists every set property, so a viewport breakpoint that
    // already matches at mount must not be announced as a transition -- the initial axis
    // is the starting state, not a change from anything.
    const el = document.createElement("lr-multi-split") as LyraMultiSplit;
    el.setAttribute("orientation-breakpoint", "99999px");
    el.setAttribute("orientation-breakpoint-basis", "viewport");
    el.append(document.createElement("div"), document.createElement("div"));
    let emitted = 0;
    el.addEventListener("lr-multi-split-orientation-change", () => {
      emitted += 1;
    });
    document.body.append(el);
    await elementUpdated(el);
    expect(el.effectiveOrientation, "still starts narrow").to.equal("vertical");
    expect(emitted, "initial render is not a transition").to.equal(0);
    el.remove();
  });
});

describe("collapse breakpoints as CSS lengths", () => {
  it("crosses at the same width for a rem rail breakpoint as for its px equivalent", async () => {
    // 68.75rem at the default 16px root font size is 1100px. Container basis compares strictly
    // `<`, so 1099 is rail and 1100 is not.
    const root = Number.parseFloat(
      getComputedStyle(document.documentElement).fontSize
    );
    const spy = installStubResizeObserver();
    try {
      const el = (await fixture(html`
        <lr-multi-split
          collapse="start"
          rail-breakpoint="68.75rem"
          float-breakpoint="200"
        >
          <div>A</div>
          <div>B</div>
        </lr-multi-split>
      `)) as LyraMultiSplit;
      await elementUpdated(el);

      fireCollapseResize(spy.callbacks[0]!, 68.75 * root + 1);
      await elementUpdated(el);
      expect(el.collapseState, "above the rem breakpoint").to.equal("wide");

      fireCollapseResize(spy.callbacks[0]!, 68.75 * root - 1);
      await elementUpdated(el);
      expect(el.collapseState, "below the rem breakpoint").to.equal("rail");
      expect(el.getAttribute("data-collapse-state")).to.equal("rail");
    } finally {
      spy.restore();
    }
  });

  it("crosses at the same width for a rem float breakpoint as for its px equivalent", async () => {
    const root = Number.parseFloat(
      getComputedStyle(document.documentElement).fontSize
    );
    const spy = installStubResizeObserver();
    try {
      const el = (await fixture(html`
        <lr-multi-split
          collapse="start"
          rail-breakpoint="1200px"
          float-breakpoint="20rem"
        >
          <div>A</div>
          <div>B</div>
        </lr-multi-split>
      `)) as LyraMultiSplit;
      await elementUpdated(el);

      // Deliberately not the 640/400 defaults, so a value that silently fell back would fail here.
      fireCollapseResize(spy.callbacks[0]!, 1000);
      await elementUpdated(el);
      expect(el.collapseState, "below the 1200px rail breakpoint").to.equal(
        "rail"
      );

      fireCollapseResize(spy.callbacks[0]!, 20 * root + 1);
      await elementUpdated(el);
      expect(el.collapseState).to.equal("rail");

      fireCollapseResize(spy.callbacks[0]!, 20 * root - 1);
      await elementUpdated(el);
      expect(el.collapseState).to.equal("floating");
    } finally {
      spy.restore();
    }
  });

  it("keeps bare numbers behaving exactly as before", async () => {
    const spy = installStubResizeObserver();
    try {
      const el = (await fixture(html`
        <lr-multi-split collapse="start"
          ><div>A</div>
          <div>B</div></lr-multi-split
        >
      `)) as LyraMultiSplit;
      await elementUpdated(el);
      // The documented 640/400 defaults, unchanged by the widening.
      fireCollapseResize(spy.callbacks[0]!, 641);
      await elementUpdated(el);
      expect(el.collapseState).to.equal("wide");
      fireCollapseResize(spy.callbacks[0]!, 639);
      await elementUpdated(el);
      expect(el.collapseState).to.equal("rail");
      fireCollapseResize(spy.callbacks[0]!, 399);
      await elementUpdated(el);
      expect(el.collapseState).to.equal("floating");

      // A numeric property assignment stays a plain number.
      el.railBreakpoint = 800;
      await elementUpdated(el);
      fireCollapseResize(spy.callbacks[0]!, 700);
      await elementUpdated(el);
      expect(el.collapseState).to.equal("rail");
    } finally {
      spy.restore();
    }
  });

  it("falls back to the documented 640/400 defaults for unparseable lengths", async () => {
    const spy = installStubResizeObserver();
    try {
      // `resolveCssLength` returns undefined (not the default) for both of these, so the
      // fallbacks have to be reapplied explicitly.
      const el = (await fixture(html`
        <lr-multi-split
          collapse="start"
          rail-breakpoint="80vw"
          float-breakpoint="calc(100% - 2rem)"
        >
          <div>A</div>
          <div>B</div>
        </lr-multi-split>
      `)) as LyraMultiSplit;
      await elementUpdated(el);

      fireCollapseResize(spy.callbacks[0]!, 700);
      await elementUpdated(el);
      expect(
        el.collapseState,
        "above the default 640 rail breakpoint"
      ).to.equal("wide");
      fireCollapseResize(spy.callbacks[0]!, 500);
      await elementUpdated(el);
      expect(
        el.collapseState,
        "below the default 640 rail breakpoint"
      ).to.equal("rail");
      fireCollapseResize(spy.callbacks[0]!, 300);
      await elementUpdated(el);
      expect(
        el.collapseState,
        "below the default 400 float breakpoint"
      ).to.equal("floating");
    } finally {
      spy.restore();
    }
  });
});

describe("collapseBreakpointBasis", () => {
  it('defaults to "container", leaving committed behavior unchanged', async () => {
    const el = (await fixture(
      html`<lr-multi-split collapse="start"
        ><div>A</div>
        <div>B</div></lr-multi-split
      >`
    )) as LyraMultiSplit;
    await elementUpdated(el);
    expect(el.collapseBreakpointBasis).to.equal("container");
    expect(el.collapseState).to.equal("wide");
  });

  it("reflects the basis to an attribute", async () => {
    const el = (await fixture(html`
      <lr-multi-split collapse="start" collapse-breakpoint-basis="viewport"
        ><div>A</div>
        <div>B</div></lr-multi-split
      >
    `)) as LyraMultiSplit;
    await elementUpdated(el);
    expect(el.getAttribute("collapse-breakpoint-basis")).to.equal("viewport");
  });

  it('reports data-collapse-state="rail" on the first paint, with no ResizeObserver round-trip and no event', async () => {
    const media = installMatchMediaStub(500); // between the 400 float and 640 rail defaults
    const spy = installStubResizeObserver(); // never delivers a measurement at all
    try {
      const el = document.createElement("lr-multi-split") as LyraMultiSplit;
      el.setAttribute("collapse", "start");
      el.setAttribute("collapse-breakpoint-basis", "viewport");
      el.append(document.createElement("div"), document.createElement("div"));
      let emitted = 0;
      el.addEventListener("lr-multi-split-collapse-change", () => {
        emitted += 1;
      });
      document.body.append(el);
      await elementUpdated(el);

      expect(el.collapseState).to.equal("rail");
      expect(
        el.getAttribute("data-collapse-state"),
        "first paint, not a second frame"
      ).to.equal("rail");
      expect(emitted, "the initial state is not a transition").to.equal(0);
      el.remove();
    } finally {
      spy.restore();
      media.restore();
    }
  });

  it('ignores the container width entirely under basis="viewport"', async () => {
    const media = installMatchMediaStub(1000); // above both defaults
    const spy = installStubResizeObserver();
    try {
      const el = (await fixture(html`
        <lr-multi-split collapse="start" collapse-breakpoint-basis="viewport"
          ><div>A</div>
          <div>B</div></lr-multi-split
        >
      `)) as LyraMultiSplit;
      await elementUpdated(el);
      fireCollapseResize(spy.callbacks[0]!, 100); // would be 'floating' under container basis
      await elementUpdated(el);
      expect(el.collapseState).to.equal("wide");
    } finally {
      spy.restore();
      media.restore();
    }
  });

  it("applies both thresholds together when a fast resize crosses them at once", async () => {
    const media = installMatchMediaStub(1000);
    const spy = installStubResizeObserver();
    try {
      const el = (await fixture(html`
        <lr-multi-split collapse="start" collapse-breakpoint-basis="viewport"
          ><div>A</div>
          <div>B</div></lr-multi-split
        >
      `)) as LyraMultiSplit;
      await elementUpdated(el);
      expect(el.collapseState).to.equal("wide");

      const states: string[] = [];
      el.addEventListener("lr-multi-split-collapse-change", (e) => {
        states.push((e as CustomEvent<{ state: string }>).detail.state);
      });
      // Both `MediaQueryList`s flip in one go; whichever `change` lands first must not be able to
      // apply a band the other one already contradicts.
      media.setWidth(300);
      await elementUpdated(el);
      expect(el.collapseState).to.equal("floating");
      expect(states, "exactly one transition, straight to floating").to.eql([
        "floating",
      ]);
    } finally {
      spy.restore();
      media.restore();
    }
  });

  it("transitions to rail and back as the viewport crosses the rail breakpoint", async () => {
    const media = installMatchMediaStub(1000);
    const spy = installStubResizeObserver();
    try {
      const el = (await fixture(html`
        <lr-multi-split collapse="start" collapse-breakpoint-basis="viewport"
          ><div>A</div>
          <div>B</div></lr-multi-split
        >
      `)) as LyraMultiSplit;
      await elementUpdated(el);

      media.setWidth(500);
      await elementUpdated(el);
      expect(el.collapseState).to.equal("rail");
      expect(el.getAttribute("data-collapse-state")).to.equal("rail");

      media.setWidth(900);
      await elementUpdated(el);
      expect(el.collapseState).to.equal("wide");
      expect(el.hasAttribute("data-collapse-state")).to.be.false;
    } finally {
      spy.restore();
      media.restore();
    }
  });

  it("matches inclusively at the breakpoint itself, unlike container basis", async () => {
    // `matchMedia('(max-width: 640px)')` is `<=`; the container-basis comparison is strictly `<`.
    const media = installMatchMediaStub(640);
    const spy = installStubResizeObserver();
    try {
      const el = (await fixture(html`
        <lr-multi-split collapse="start" collapse-breakpoint-basis="viewport"
          ><div>A</div>
          <div>B</div></lr-multi-split
        >
      `)) as LyraMultiSplit;
      await elementUpdated(el);
      expect(
        el.collapseState,
        "viewport basis includes the breakpoint itself"
      ).to.equal("rail");
    } finally {
      spy.restore();
      media.restore();
    }
  });

  it("raises an inverted rail breakpoint to the float breakpoint under viewport basis too", async () => {
    const media = installMatchMediaStub(2000);
    const spy = installStubResizeObserver();
    try {
      const el = (await fixture(html`
        <lr-multi-split
          collapse="start"
          collapse-breakpoint-basis="viewport"
          rail-breakpoint="100"
          float-breakpoint="600"
          ><div>A</div>
          <div>B</div></lr-multi-split
        >
      `)) as LyraMultiSplit;
      await elementUpdated(el);
      expect(
        el.collapseState,
        "a wide viewport is never stuck collapsed"
      ).to.equal("wide");

      media.setWidth(500);
      await elementUpdated(el);
      expect(
        el.collapseState,
        "the rail band collapses away, exactly as under container basis"
      ).to.equal("floating");
    } finally {
      spy.restore();
      media.restore();
    }
  });

  it("re-derives from the measured width when the basis switches back to container", async () => {
    const media = installMatchMediaStub(500);
    const spy = installStubResizeObserver();
    try {
      const el = (await fixture(html`
        <lr-multi-split collapse="start" collapse-breakpoint-basis="viewport"
          ><div>A</div>
          <div>B</div></lr-multi-split
        >
      `)) as LyraMultiSplit;
      await elementUpdated(el);
      expect(el.collapseState).to.equal("rail");

      fireCollapseResize(spy.callbacks[0]!, 1000);
      await elementUpdated(el);
      expect(el.collapseState, "still viewport-driven").to.equal("rail");

      el.collapseBreakpointBasis = "container";
      await elementUpdated(el);
      expect(
        el.collapseState,
        "container basis must consult the measured width"
      ).to.equal("wide");
    } finally {
      spy.restore();
      media.restore();
    }
  });

  it("is accessible in the rail state under viewport basis", async () => {
    const media = installMatchMediaStub(500);
    const spy = installStubResizeObserver();
    try {
      const el = (await fixture(html`
        <lr-multi-split collapse="start" collapse-breakpoint-basis="viewport">
          <div>Sidebar</div>
          <div>Main</div>
        </lr-multi-split>
      `)) as LyraMultiSplit;
      await elementUpdated(el);
      expect(el.collapseState).to.equal("rail");
      await expect(el).to.be.accessible();
    } finally {
      spy.restore();
      media.restore();
    }
  });
});

describe("ordered panel ownership", () => {
  it("reconciles same-count replacement/reorder and restores the latest authored panel state", async () => {
    const storageKey = `multi-split-membership-${Math.random()}`;
    const fullKey = `lr-multi-split:${storageKey}:panels`;
    localStorage.removeItem(fullKey);
    const el = (await fixture(html`
      <lr-multi-split
        storage-key=${storageKey}
        .sizes=${[30, 70]}
        .panelConstraints=${[{ minPx: 40 }, null]}
        style="inline-size:400px; block-size:120px"
      >
        <div data-panel="a" panel-id="a">A</div>
        <div data-panel="b" panel-id="b">B</div>
      </lr-multi-split>
    `)) as LyraMultiSplit;
    await elementUpdated(el);
    const slot = el.shadowRoot!.querySelector("slot")!;
    const [panelA, panelB] = [...el.children] as [HTMLElement, HTMLElement];

    // A framework can write while the panel is owned. The component adopts
    // that as the eventual release baseline, then reasserts its live layout.
    panelA.style.setProperty("flex", "9 9 9px", "important");
    panelA.style.setProperty("order", "17", "important");
    panelA.style.setProperty("position", "sticky");
    panelA.style.setProperty("inset-block", "4px");
    panelA.style.setProperty("inset-inline-start", "5px");
    panelA.style.setProperty("inset-inline-end", "6px");
    panelA.style.setProperty("inline-size", "77px");
    panelA.hidden = "until-found";
    panelA.setAttribute("data-collapse-state", "author-late");
    await waitUntil(
      () => panelA.style.order === "0",
      "the component reasserts its live layout over the late author write"
    );
    await elementUpdated(el);
    expect(panelA.style.order).to.equal("0");
    expect(panelA.style.getPropertyPriority("order")).to.equal("");
    expect(panelA.getAttribute("data-collapse-state")).to.equal(null);

    const replacement = el.ownerDocument.createElement("div");
    replacement.dataset["panel"] = "replacement";
    replacement.setAttribute("panel-id", "a");
    replacement.textContent = "Replacement";
    const replacementSlotChange = oneEvent(slot, "slotchange");
    panelA.replaceWith(replacement);
    await replacementSlotChange;
    await elementUpdated(el);

    expect(el.sizes).to.deep.equal([30, 70]);
    expect(replacement.style.order).to.equal("0");
    expect(replacement.style.flex).to.match(
      /^0 1 clamp\(40px, 30%, (?:1e\+06|1000000)px\)$/
    );
    expect(panelA.style.flex).to.equal("9 9 9px");
    expect(panelA.style.getPropertyPriority("flex")).to.equal("important");
    expect(panelA.style.order).to.equal("17");
    expect(panelA.style.getPropertyPriority("order")).to.equal("important");
    expect(panelA.style.position).to.equal("sticky");
    expect(panelA.style.getPropertyValue("inset-block")).to.equal("4px");
    expect(panelA.style.getPropertyValue("inset-inline-start")).to.equal("5px");
    expect(panelA.style.getPropertyValue("inset-inline-end")).to.equal("6px");
    expect(panelA.style.getPropertyValue("inline-size")).to.equal("77px");
    expect(panelA.hidden).to.equal("until-found");
    expect(panelA.getAttribute("data-collapse-state")).to.equal("author-late");

    const reorderSlotChange = oneEvent(slot, "slotchange");
    el.append(replacement);
    await reorderSlotChange;
    await elementUpdated(el);
    expect(
      [...el.children].map((panel) => (panel as HTMLElement).dataset["panel"])
    ).to.deep.equal(["b", "replacement"]);
    expect(panelB.style.order).to.equal("0");
    expect(replacement.style.order).to.equal("2");
    expect(panelB.style.flex).to.match(
      /^0 1 clamp\(40px, 70%, (?:1e\+06|1000000)px\)$/
    );
    expect(replacement.style.flex).to.equal("0 1 30%");
    expect(el.sizes).to.deep.equal([70, 30]);
    expect(localStorage.getItem(fullKey)).to.equal(null);

    const reuseHost = el.ownerDocument.createElement("div");
    reuseHost.append(panelA);
    expect(panelA.style.flex).to.equal("9 9 9px");
    expect(panelA.style.getPropertyPriority("flex")).to.equal("important");
    expect(panelA.getAttribute("data-collapse-state")).to.equal("author-late");
  });

  it("distributes an equal share when every panel identity is replaced at once, with no prior size to inherit", async () => {
    const el = (await fixture(html`
      <lr-multi-split
        .sizes=${[30, 70]}
        style="inline-size:400px; block-size:120px"
      >
        <div panel-id="a">A</div>
        <div panel-id="b">B</div>
      </lr-multi-split>
    `)) as LyraMultiSplit;
    await elementUpdated(el);
    expect(el.sizes).to.deep.equal([30, 70]);

    const replacementC = el.ownerDocument.createElement("div");
    replacementC.setAttribute("panel-id", "c");
    replacementC.textContent = "C";
    const replacementD = el.ownerDocument.createElement("div");
    replacementD.setAttribute("panel-id", "d");
    replacementD.textContent = "D";
    const slot = el.shadowRoot!.querySelector("slot")!;
    const slotChange = oneEvent(slot, "slotchange");
    el.replaceChildren(replacementC, replacementD);
    await slotChange;
    await elementUpdated(el);

    expect(
      [...el.children].map((panel) => panel.getAttribute("panel-id"))
    ).to.deep.equal(["c", "d"]);
    // Neither "c" nor "d" existed in the previous identity set, so there is no retained size to
    // scale from -- the reconciliation falls back to an equal split instead of a 0/0 or NaN result.
    expect(el.sizes[0]!).to.be.closeTo(50, 1e-6);
    expect(el.sizes[1]!).to.be.closeTo(50, 1e-6);
  });

  it("releases and reacquires exact panel state across disconnect/reconnect", async () => {
    const el = (await fixture(html`
      <lr-multi-split .sizes=${[40, 60]}>
        <div
          style="flex: 7 7 7px !important; order: 9 !important"
          data-collapse-state="author"
        >
          A
        </div>
        <div>B</div>
      </lr-multi-split>
    `)) as LyraMultiSplit;
    await elementUpdated(el);
    const panel = el.firstElementChild as HTMLElement;
    const parent = el.parentElement!;
    expect(panel.style.order).to.equal("0");

    el.remove();
    expect(panel.style.flex).to.equal("7 7 7px");
    expect(panel.style.getPropertyPriority("flex")).to.equal("important");
    expect(panel.style.order).to.equal("9");
    expect(panel.style.getPropertyPriority("order")).to.equal("important");
    expect(panel.getAttribute("data-collapse-state")).to.equal("author");

    parent.append(el);
    await elementUpdated(el);
    expect(panel.style.order).to.equal("0");
    expect(panel.style.flex).to.equal("0 1 40%");

    el.remove();
    expect(panel.style.flex).to.equal("7 7 7px");
    expect(panel.style.order).to.equal("9");
    parent.append(el);
  });
});

describe("effective collapse availability", () => {
  it("keeps forced collapse/open inert while disabled, then emits only real enable/disable transitions", async () => {
    const wrapper = await fixture<HTMLDivElement>(html`
      <div>
        <button id="multi-split-opener">Open</button>
        <lr-multi-split style="inline-size:300px; block-size:160px">
          <div><button id="multi-split-inside">Inside</button></div>
          <div>Main</div>
        </lr-multi-split>
      </div>
    `);
    const opener = wrapper.querySelector(
      "#multi-split-opener"
    ) as HTMLButtonElement;
    const el = wrapper.querySelector("lr-multi-split") as LyraMultiSplit;
    const root = el.ownerDocument.documentElement;
    const overflowBefore = root.style.getPropertyValue("overflow");
    const events: string[] = [];
    el.addEventListener("lr-multi-split-collapse-change", (event) => {
      events.push((event as CustomEvent<{ state: string }>).detail.state);
    });
    await elementUpdated(el);
    opener.focus();

    el.collapseState = "floating";
    el.open = true;
    await elementUpdated(el);
    expect(el.collapseState).to.equal("wide");
    expect(el.getAttribute("collapse-state")).to.equal("wide");
    expect(el.open).to.equal(true);
    expect(events).to.deep.equal([]);
    expect(el.hasAttribute("data-collapse-state")).to.equal(false);
    expect(el.shadowRoot!.querySelector('[part="backdrop"]') === null).to.equal(
      true
    );
    expect(root.style.getPropertyValue("overflow")).to.equal(overflowBefore);
    expect((el.ownerDocument.activeElement as HTMLElement | null)?.id).to.equal(
      "multi-split-opener"
    );

    el.collapse = "start";
    await elementUpdated(el);
    expect(el.collapseState).to.equal("floating");
    expect(events).to.deep.equal(["floating"]);
    expect(el.shadowRoot!.querySelector('[part="backdrop"]') === null).to.equal(
      false
    );
    expect(root.style.getPropertyValue("overflow")).to.equal("hidden");
    expect((el.ownerDocument.activeElement as HTMLElement | null)?.id).to.equal(
      "multi-split-inside"
    );

    el.collapse = "none";
    await elementUpdated(el);
    expect(el.collapseState).to.equal("wide");
    expect(el.open).to.equal(false);
    expect(events).to.deep.equal(["floating", "wide"]);
    expect(el.hasAttribute("data-collapse-state")).to.equal(false);
    expect(el.shadowRoot!.querySelector('[part="backdrop"]') === null).to.equal(
      true
    );
    expect(root.style.getPropertyValue("overflow")).to.equal(overflowBefore);
    expect((el.ownerDocument.activeElement as HTMLElement | null)?.id).to.equal(
      "multi-split-opener"
    );

    el.collapseState = "rail";
    el.collapseState = "rail";
    await elementUpdated(el);
    expect(el.collapseState).to.equal("wide");
    expect(events).to.deep.equal(["floating", "wide"]);
  });

  it("normalizes and cleans up when the active collapsing pane is removed", async () => {
    const wrapper = await fixture<HTMLDivElement>(html`
      <div>
        <button id="multi-split-remove-opener">Open</button>
        <lr-multi-split
          collapse="start"
          style="inline-size:300px; block-size:160px"
        >
          <div><button id="multi-split-remove-inside">Inside</button></div>
          <div>Main</div>
        </lr-multi-split>
      </div>
    `);
    const opener = wrapper.querySelector(
      "#multi-split-remove-opener"
    ) as HTMLButtonElement;
    const el = wrapper.querySelector("lr-multi-split") as LyraMultiSplit;
    const root = el.ownerDocument.documentElement;
    const overflowBefore = root.style.getPropertyValue("overflow");
    const states: string[] = [];
    el.addEventListener("lr-multi-split-collapse-change", (event) =>
      states.push((event as CustomEvent<{ state: string }>).detail.state)
    );
    await elementUpdated(el);
    opener.focus();
    el.collapseState = "floating";
    el.open = true;
    await elementUpdated(el);
    states.length = 0;

    const slot = el.shadowRoot!.querySelector("slot")!;
    const slotChange = oneEvent(slot, "slotchange");
    el.lastElementChild!.remove();
    await slotChange;
    await elementUpdated(el);

    expect(el.children.length).to.equal(1);
    expect(el.collapseState).to.equal("wide");
    expect(el.getAttribute("collapse-state")).to.equal("wide");
    expect(el.open).to.equal(false);
    expect(states).to.deep.equal(["wide"]);
    expect(el.shadowRoot!.querySelector('[part="backdrop"]') === null).to.equal(
      true
    );
    expect(root.style.getPropertyValue("overflow")).to.equal(overflowBefore);
    expect((el.ownerDocument.activeElement as HTMLElement | null)?.id).to.equal(
      "multi-split-remove-opener"
    );
  });

  it("ends an in-progress drag mid-gesture when a panel-count change makes its divider adjacent-disabled, without any collapse-state transition", async () => {
    const el = (await fixture(
      html`<lr-multi-split collapse="end" style="inline-size: 400px">
        <div>A</div>
        <div>B</div>
        <div>C</div>
        <div>D</div>
      </lr-multi-split>`
    )) as LyraMultiSplit;
    await elementUpdated(el);
    el.collapseState = "rail";
    await elementUpdated(el);
    expect(el.collapseState).to.equal("rail");

    const base = el.shadowRoot!.querySelector('[part="base"]') as HTMLElement;
    mockWidth(base, 400);
    const dividers = [
      ...el.shadowRoot!.querySelectorAll('[part="divider"]'),
    ] as HTMLElement[];
    // 4 panels, collapse="end" -> collapsingIndex 3, adjacent (disabled) divider index 2.
    expect(dividers[2]!.getAttribute("aria-disabled")).to.equal("true");
    expect(dividers[1]!.getAttribute("aria-disabled")).to.equal("false");
    dividers[1]!.setPointerCapture = () => {};

    const pointerId = 5301;
    pointerDown(dividers[1]!, pointerId, 100);
    pointerMove(pointerId, 130);
    expect(el.sizes.length).to.equal(4);

    // Removing a panel keeps collapseState pinned at "rail" throughout (it was force-pinned
    // above), so no wide<->rail transition fires and the transition-driven endDragGestures() call
    // never runs -- yet the divider this drag is on (index 1) becomes the new adjacent-disabled
    // divider once panelCount drops to 3 (adjacent = panelCount - 2).
    const slot = el.shadowRoot!.querySelector("slot")!;
    const slotChange = oneEvent(slot, "slotchange");
    el.lastElementChild!.remove();
    await slotChange;
    await elementUpdated(el);
    expect(el.collapseState).to.equal("rail");
    expect(el.children.length).to.equal(3);
    const sizesAfterRemoval = [...el.sizes];

    pointerMove(pointerId, 160);
    await elementUpdated(el);
    expect(
      el.sizes,
      "the divider became adjacent-disabled from the panel-count change alone, so this move must be a no-op"
    ).to.deep.equal(sizesAfterRemoval);

    // A further move on the same pointerId is also inert -- the gesture was fully torn down, not
    // merely ignored once.
    pointerMove(pointerId, 200);
    await elementUpdated(el);
    expect(el.sizes).to.deep.equal(sizesAfterRemoval);

    window.dispatchEvent(new PointerEvent("pointerup", { pointerId }));
  });
});

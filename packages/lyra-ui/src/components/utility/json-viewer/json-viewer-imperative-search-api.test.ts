import { setForcedColors } from '../../../../test/wtr-media.js';
import { twoFrames as nextFrames } from '../../../../test/frames.js';
import { expectLocaleFallback } from '../../../../test/expected-locale-fallbacks.js';
import { expectStaleAttribute } from '../../../../test/expected-stale-attributes.js';
import { fixture, expect, oneEvent, html, waitUntil } from '@open-wc/testing';
import { resetMouse, sendMouse } from '../../../../test/wtr-mouse.js';
import { renderedTemplateWhitespace } from '../../../../test/rendered-whitespace.js';
import { ANNOUNCEMENT_SINK_ATTRIBUTE } from '../../../internal/announcer.js';
import '../../lr-json-viewer.js';
import type { LyraJsonViewer } from '../../lr-json-viewer.js';
import { LyraElement } from '../../../internal/lyra-element.js';
import '../../../translations/ar.js';

// A press that fails mid-test must not leave the pointer down or hovering for the next test.
afterEach(() => resetMouse());

expectLocaleFallback('ar', ['jsonViewerLabel']);

expectLocaleFallback('ar-EG', ['jsonViewerLabel']);

// These fixtures deliberately verify that retired attributes remain inert.
expectStaleAttribute('lr-json-viewer', 'collapsed-depth');

expectStaleAttribute('lr-json-viewer', 'search');

const sample = {
  name: "Ada Lovelace",
  age: 36,
  active: true,
  bio: null,
  tags: ["mathematician", "writer"],
  address: { city: "London", country: "UK" },
};

let originalClipboard: PropertyDescriptor | undefined;

beforeEach(() => {
  originalClipboard = Object.getOwnPropertyDescriptor(navigator, "clipboard");
  Object.defineProperty(navigator, "clipboard", {
    configurable: true,
    value: { writeText: () => Promise.resolve() },
  });
});

afterEach(() => {
  if (originalClipboard)
    Object.defineProperty(navigator, "clipboard", originalClipboard);
  else Reflect.deleteProperty(navigator, "clipboard");
});

async function withData(data: unknown): Promise<LyraJsonViewer> {
  const el = (await fixture(
    html`<lr-json-viewer></lr-json-viewer>`
  )) as LyraJsonViewer;
  el.data = data;
  await el.updateComplete;
  return el;
}

describe("imperative search API", () => {
  const SAMPLE = {
    name: "Ada",
    role: "Mathematician",
    team: { name: "Analytical Engine", size: 3 },
  };

  // NB: the convenience method is `runSearch()`, not `search()` -- `search` is already this
  // component's pre-existing declarative `@property()` string (predating this quartet), and a
  // method can't share a class member name with a property. See the JSDoc on `runSearch()` in
  // json-viewer.class.ts for the full rationale.

  it("runSearch() resolves the count equal to the rendered data-match span count", async () => {
    const el = (await fixture(
      html`<lr-json-viewer .data=${SAMPLE}></lr-json-viewer>`
    )) as LyraJsonViewer;
    const count = await el.runSearch("name");
    await el.updateComplete;
    expect(count).to.equal(
      el.shadowRoot!.querySelectorAll("[data-match]").length
    );
    expect(count).to.equal(2); // "name" key at root and inside "team"
  });

  it("case-folds keys and values with the effective locale", async () => {
    // Turkish has no shipped lyra-ui catalog at all, so this deliberately falls back to the
    // English defaults for every key the render touches -- expected, not a bug -- while it
    // isolates the Turkish dotless-i case-folding behavior under test. Capture and assert the
    // one-time fallback warning rather than letting it escape under WTR_STRICT_CONSOLE.
    const originalWarn = console.warn;
    const warnings: string[] = [];
    console.warn = (...args: unknown[]) => warnings.push(args.map(String).join(" "));
    let el!: LyraJsonViewer;
    try {
      el = (await fixture(
        html`<lr-json-viewer
          lang="tr"
          .data=${{ city: "IĞDIR" }}
        ></lr-json-viewer>`
      )) as LyraJsonViewer;
    } finally {
      console.warn = originalWarn;
    }
    expect(warnings.some((message) => message.includes('locale "tr"'))).to.equal(true);
    expect(await el.runSearch("ığdır")).to.equal(1);
    expect(el.shadowRoot!.querySelector('[part="value"][data-match]')).to.exist;
  });

  it("searchNext/searchPrevious move the cursor in document walk order (key before value at one path)", async () => {
    const el = (await fixture(
      html`<lr-json-viewer .data=${{ ada: "ada" }}></lr-json-viewer>`
    )) as LyraJsonViewer;
    await el.runSearch("ada"); // matches the key "ada" AND its own value "ada" at the same path
    let detail: { activeIndex: number } | undefined;
    el.addEventListener(
      "lr-search-change",
      (e) => (detail = (e as CustomEvent).detail)
    );
    expect(await el.searchNext()).to.be.true;
    expect(detail!.activeIndex).to.equal(0);
    expect(await el.searchNext()).to.be.true;
    expect(detail!.activeIndex).to.equal(1);
    expect(await el.searchNext()).to.be.true;
    expect(detail!.activeIndex).to.equal(0); // wraps
    const active = el.shadowRoot!.querySelector("[data-active]");
    expect(active!.getAttribute("aria-current")).to.equal("true");
  });

  it("activeIndex starts at -1 before any navigation", async () => {
    const el = (await fixture(
      html`<lr-json-viewer .data=${SAMPLE}></lr-json-viewer>`
    )) as LyraJsonViewer;
    let detail: { activeIndex: number } | undefined;
    el.addEventListener(
      "lr-search-change",
      (e) => (detail = (e as CustomEvent).detail)
    );
    await el.runSearch("name");
    expect(detail!.activeIndex).to.equal(-1);
  });

  it("reveals, marks, announces, and scrolls to a selected match hidden by a collapsed ancestor", async () => {
    const el = (await fixture(
      html`<lr-json-viewer
        .data=${SAMPLE}
        expand-depth=${99}
      ></lr-json-viewer>`
    )) as LyraJsonViewer;
    const sinkSelector = `[${ANNOUNCEMENT_SINK_ATTRIBUTE}="polite"]`;
    const sink = document.querySelector<HTMLElement>(sinkSelector)!;
    expect(Boolean(sink), "the sink exists before search navigation").to.be
      .true;
    expect(sink.childElementCount).to.equal(0);
    await el.runSearch("name");
    const teamRow = [
      ...el.shadowRoot!.querySelectorAll<HTMLElement>(".row"),
    ].find(
      (row) => row.querySelector('[part="key"]')?.textContent === "team"
    )!;
    const teamToggle = teamRow.querySelector(
      '[part="toggle"]'
    ) as HTMLButtonElement;
    teamToggle.click();
    await el.updateComplete;
    expect(teamToggle.getAttribute("aria-expanded")).to.equal("false");

    expect(await el.searchNext()).to.be.true;
    expect(await el.searchNext()).to.be.true;

    const active = el.shadowRoot!.querySelector<HTMLElement>("[data-active]");
    expect(active?.getAttribute("aria-current")).to.equal("true");
    expect(teamToggle.getAttribute("aria-expanded")).to.equal("true");
    expect(
      el.shadowRoot!.querySelectorAll('[part="key"][data-match]').length
    ).to.equal(2);
    const mirror = el.shadowRoot!.querySelector<HTMLElement>("span.sr-only")!;
    expect(mirror.textContent).to.equal("Match 2 of 2");
    expect(mirror.getAttribute("aria-hidden")).to.equal("true");
    expect(mirror.hasAttribute("role")).to.be.false;
    expect(mirror.hasAttribute("aria-live")).to.be.false;
    expect(
      Array.from(sink.children, (child) => child.textContent)
    ).to.deep.equal(["Match 1 of 2", "Match 2 of 2"]);
    const base = el.shadowRoot!.querySelector<HTMLElement>('[part=base]')!;
    expect(active!.getBoundingClientRect().bottom).to.be.at.most(base.getBoundingClientRect().bottom + 1);


    el.remove();
    expect(document.querySelector(sinkSelector) === null).to.be.true;
    document.body.append(el);
    expect(
      document.querySelector<HTMLElement>(sinkSelector)?.childElementCount
    ).to.equal(0);
    el.remove();
  });

  it("keeps public search navigation silent while the viewer host is hidden", async () => {
    const el = (await fixture(
      html`<lr-json-viewer hidden .data=${SAMPLE}></lr-json-viewer>`
    )) as LyraJsonViewer;
    await el.runSearch("name");
    const sink = document.querySelector<HTMLElement>(
      `[${ANNOUNCEMENT_SINK_ATTRIBUTE}="polite"]`
    )!;

    expect(await el.searchNext()).to.be.true;
    expect(
      sink.childElementCount,
      "a hidden source must not speak through a document sink"
    ).to.equal(0);

    el.hidden = false;
    expect(await el.searchNext()).to.be.true;
    expect(sink.lastElementChild?.textContent).to.equal("Match 2 of 2");
  });

  it("treats a detached cursor update that flushes after reconnect as the new silent baseline", async () => {
    const el = (await fixture(
      html`<lr-json-viewer .data=${SAMPLE}></lr-json-viewer>`
    )) as LyraJsonViewer;
    await el.runSearch("name");
    await el.searchNext();
    el.remove();
    // A genuine disconnect disarms announcements a microtask later; a same-task move stays live.
    await Promise.resolve();

    const pendingMove = el.searchNext();
    document.body.append(el);
    await pendingMove;
    await el.updateComplete;
    const sink = document.querySelector<HTMLElement>(
      `[${ANNOUNCEMENT_SINK_ATTRIBUTE}="polite"]`
    )!;
    expect(
      sink.childElementCount,
      "the detached cursor becomes reconnect state"
    ).to.equal(0);

    await el.searchNext();
    expect(sink.lastElementChild?.textContent).to.equal("Match 1 of 2");
    el.remove();
  });

  it("uses the adopted document motion preference and clipboard", async () => {
    const frame = document.createElement("iframe");
    const loaded = oneEvent(frame, "load");
    frame.srcdoc = "<!doctype html><html><body></body></html>";
    document.body.append(frame);
    await loaded;

    const frameDocument = frame.contentDocument!;
    const frameWindow = frame.contentWindow!;
    const parentMatchMedia = window.matchMedia;
    const frameMatchMedia = frameWindow.matchMedia;
    const parentClipboard = Object.getOwnPropertyDescriptor(
      window.navigator,
      "clipboard"
    );
    const frameClipboard = Object.getOwnPropertyDescriptor(
      frameWindow.navigator,
      "clipboard"
    );
    let parentMediaQueries = 0;
    let frameMediaQueries = 0;
    const parentWrites: string[] = [];
    const frameWrites: string[] = [];
    const mediaResult = (query: string): MediaQueryList => ({
      matches: false,
      media: query,
      onchange: null,
      addListener() {},
      removeListener() {},
      addEventListener() {},
      removeEventListener() {},
      dispatchEvent: () => false,
    });

    window.matchMedia = ((query: string) => {
      parentMediaQueries += 1;
      return mediaResult(query);
    }) as typeof window.matchMedia;
    frameWindow.matchMedia = ((query: string) => {
      frameMediaQueries += 1;
      return mediaResult(query);
    }) as typeof frameWindow.matchMedia;
    Object.defineProperty(window.navigator, "clipboard", {
      configurable: true,
      value: {
        writeText: async (text: string) => {
          parentWrites.push(text);
        },
      },
    });
    Object.defineProperty(frameWindow.navigator, "clipboard", {
      configurable: true,
      value: {
        writeText: async (text: string) => {
          frameWrites.push(text);
        },
      },
    });

    let el: LyraJsonViewer | undefined;
    try {
      el = (await fixture(
        html` <lr-json-viewer copyable .data=${SAMPLE}></lr-json-viewer> `
      )) as LyraJsonViewer;
      await el.runSearch("name");
      el.remove();
      frameDocument.body.append(frameDocument.adoptNode(el));
      await el.updateComplete;

      await el.searchNext();
      expect(frameMediaQueries > 0).to.be.true;
      expect(parentMediaQueries).to.equal(0);

      const copied = oneEvent(el, "lr-copy");
      el.shadowRoot!.querySelector<HTMLButtonElement>(
        '[part="toolbar"] [part="copy-button"]'
      )!.click();
      const copyEvent = await copied;
      expect(frameWrites).to.deep.equal([JSON.stringify(SAMPLE, null, 2)]);
      expect(parentWrites).to.deep.equal([]);
      expect(copyEvent.detail.ok).to.equal(true);
    } finally {
      el?.remove();
      window.matchMedia = parentMatchMedia;
      frameWindow.matchMedia = frameMatchMedia;
      if (parentClipboard)
        Object.defineProperty(window.navigator, "clipboard", parentClipboard);
      else
        Reflect.deleteProperty(window.navigator, "clipboard");
      if (frameClipboard) {
        Object.defineProperty(
          frameWindow.navigator,
          "clipboard",
          frameClipboard
        );
      } else {
        Reflect.deleteProperty(frameWindow.navigator, "clipboard");
      }
      frame.remove();
    }
  });

  it("emits exactly one lr-search-change when data reshapes, resetting activeIndex to -1", async () => {
    const el = (await fixture(
      html`<lr-json-viewer .data=${SAMPLE}></lr-json-viewer>`
    )) as LyraJsonViewer;
    await el.runSearch("name");
    await el.searchNext();
    let callCount = 0;
    let lastDetail: { activeIndex: number } | undefined;
    let renderedMatches = -1;
    el.addEventListener("lr-search-change", (e) => {
      callCount++;
      lastDetail = (e as CustomEvent).detail;
      renderedMatches = el.shadowRoot!.querySelectorAll('[data-match]').length;
    });
    el.data = { other: "value" };
    await el.updateComplete;
    expect(callCount).to.equal(1);
    expect(lastDetail!.activeIndex).to.equal(-1);
    expect(renderedMatches).to.equal(0);
  });

  it("clearSearch() resets query/matchCount/activeIndex", async () => {
    const el = (await fixture(
      html`<lr-json-viewer .data=${SAMPLE}></lr-json-viewer>`
    )) as LyraJsonViewer;
    await el.runSearch("name");
    const listener = oneEvent(el, "lr-search-change");
    el.clearSearch();
    const event = (await listener) as CustomEvent<{
      query: string;
      matchCount: number;
      matchCountExact: boolean;
      activeIndex: number;
    }>;
    expect(event.detail).to.deep.equal({
      query: "",
      matchCount: 0,
      matchCountExact: true,
      activeIndex: -1,
    });
    expect(el.query).to.equal("");
  });

  it("marks search event counts as lower bounds when traversal is truncated", async () => {
    const broad: Record<string, string> = {};
    for (let index = 0; index < 6000; index += 1)
      broad[`key-${index}`] = `value-${index}`;
    const el = (await fixture(
      html`<lr-json-viewer .data=${broad}></lr-json-viewer>`
    )) as LyraJsonViewer;
    let detail: { matchCount: number; matchCountExact: boolean } | undefined;
    el.addEventListener("lr-search-change", (event) => {
      detail = (
        event as CustomEvent<{ matchCount: number; matchCountExact: boolean }>
      ).detail;
    });
    await el.runSearch("key-0");
    expect(detail!.matchCount).to.equal(1);
    expect(detail!.matchCountExact).to.be.false;
  });

  it("back-compat: rendered DOM is unchanged until a cursor exists", async () => {
    const before = (await fixture(
      html`<lr-json-viewer .data=${SAMPLE} query="name"></lr-json-viewer>`
    )) as LyraJsonViewer;
    await before.updateComplete;
    const after = (await fixture(
      html`<lr-json-viewer .data=${SAMPLE}></lr-json-viewer>`
    )) as LyraJsonViewer;
    await after.runSearch("name");
    await after.updateComplete;
    const beforeMatches = [
      ...before.shadowRoot!.querySelectorAll<HTMLElement>("[data-match]"),
    ];
    const afterMatches = [
      ...after.shadowRoot!.querySelectorAll<HTMLElement>("[data-match]"),
    ];
    expect(afterMatches.map((match) => match.textContent)).to.deep.equal(
      beforeMatches.map((match) => match.textContent)
    );
    expect(after.shadowRoot!.querySelector("[data-active]") == null).to.be.true;
    expect(
      afterMatches.every(
        (match) => match.getAttribute("aria-current") === "false"
      )
    ).to.be.true;
  });
});

describe("hover-rule specificity (::part() theming escape hatch)", () => {
  it("lets a consumer's ::part(toggle):hover override win under a real pointer", async () => {
    const style = document.createElement("style");
    style.textContent =
      "lr-json-viewer::part(toggle):hover { background: rgb(7, 8, 9); }";
    document.head.appendChild(style);
    try {
      const el = await withData(sample);
      const toggle = el.shadowRoot!.querySelector<HTMLElement>(
        '[part="toggle"]:not([hidden])'
      )!;
      toggle.scrollIntoView({ block: "center" });
      const rect = toggle.getBoundingClientRect();
      await sendMouse({
        type: "move",
        position: [
          Math.round(rect.left + rect.width / 2),
          Math.round(rect.top + rect.height / 2),
        ],
      });
      await waitUntil(
        () => getComputedStyle(toggle).backgroundColor === "rgb(7, 8, 9)",
        "the consumer JSON toggle hover background never won"
      );
    } finally {
      await resetMouse();
      style.remove();
    }
  });

  it("a ::part(copy-button):hover override actually wins over the internal reveal rule", async function () {
    if (window.matchMedia("(hover: none), (pointer: coarse)").matches)
      this.skip();
    // The reveal rule inside the shadow root is full-specificity ((0,3,0)) and this consumer
    // selector is (0,1,1) -- it still wins, because an outer tree's declarations sort ahead of the
    // shadow tree's regardless of specificity. Read off the rendered element under a real pointer,
    // never off the stylesheet text: the previous version of this test asserted the selector shape
    // instead and passed the whole time the reveal rule itself was being out-specificitied into
    // never applying.
    const style = document.createElement("style");
    style.textContent = `lr-json-viewer::part(copy-button):hover { opacity: 0.5; }`;
    document.head.appendChild(style);
    try {
      const el = await withData(sample);
      el.copyable = true;
      await el.updateComplete;
      const button = el.shadowRoot!.querySelector(
        '.row [part="copy-button"]'
      ) as HTMLElement;
      button.scrollIntoView({ block: "center", inline: "center" });
      await new Promise((resolve) =>
        requestAnimationFrame(() => requestAnimationFrame(resolve))
      );
      const rect = button.getBoundingClientRect();
      await resetMouse();
      await sendMouse({
        type: "move",
        position: [
          Math.round(rect.left + rect.width / 2),
          Math.round(rect.top + rect.height / 2),
        ],
      });
      await waitUntil(
        () => getComputedStyle(button).opacity === "0.5",
        "the consumer's ::part(copy-button):hover opacity never took effect"
      );
    } finally {
      await resetMouse();
      style.remove();
    }
  });
});

describe("search-match highlight cssprop indirection", () => {
  it("recolors the match highlight from --lr-json-viewer-match-bg on an ancestor, not a bare shared token", async () => {
    const el = await withData(sample);
    el.style.setProperty("--lr-json-viewer-match-bg", "rgb(10, 20, 30)");
    el.query = "ada";
    await el.updateComplete;
    const match = el.shadowRoot!.querySelector(
      '[part="value"][data-match]'
    ) as HTMLElement;
    expect(getComputedStyle(match).backgroundColor).to.equal("rgb(10, 20, 30)");
  });

  it("renders byte-identically to the pre-cssprop-indirection output when the prop is unset", async () => {
    const el = await withData(sample);
    el.query = "ada";
    await el.updateComplete;
    const match = el.shadowRoot!.querySelector(
      '[part="value"][data-match]'
    ) as HTMLElement;
    // The invariant is that the fallback arm still resolves to --lr-color-warning-quiet -- NOT that
    // the token holds any particular hex. Resolving it here rather than restating its value keeps
    // this honest across a palette regeneration, which is what broke the literal it replaced.
    const probe = document.createElement("span");
    probe.style.color = getComputedStyle(el)
      .getPropertyValue("--lr-color-warning-quiet")
      .trim();
    el.shadowRoot!.append(probe);
    const quiet = getComputedStyle(probe).color;
    probe.remove();
    expect(quiet).to.match(/^rgb/);
    expect(getComputedStyle(match).backgroundColor).to.equal(quiet);
  });
});

describe("lifecycle: willUpdate calls super", () => {
  it("calls super.willUpdate() so a future base-class hook is not silently skipped", async () => {
    let sawCall = false;
    const basePrototype = LyraElement.prototype as unknown as {
      willUpdate: (...args: unknown[]) => void;
    };
    const original = basePrototype.willUpdate;
    basePrototype.willUpdate = function (this: LyraElement, ...args: unknown[]) {
      sawCall = true;
      return (original as (...a: unknown[]) => void).apply(this, args);
    };
    try {
      const el = await withData(sample);
      el.query = "ada";
      await el.updateComplete;
      expect(sawCall).to.be.true;
    } finally {
      basePrototype.willUpdate = original;
    }
  });
});

describe("responsive: 320px allocation", () => {
  it("keeps a long unbroken key from forcing horizontal overflow instead of wrapping", async () => {
    // [part='value'] already wraps long unbroken text (overflow-wrap: anywhere +
    // min-inline-size: 0); this asserts the KEY -- flex: 0 0 auto in the row, with no
    // shrink/wrap handling of its own -- doesn't force the whole row (and with it, the
    // scrollable base part) wider than a 320px allocation.
    const longKey = `veryLongUnbrokenPropertyName${"Segment".repeat(20)}`;
    const wrapper = (await fixture(html`
      <div style="inline-size: 320px; max-inline-size: 320px;">
        <lr-json-viewer .data=${{ [longKey]: "x" }}></lr-json-viewer>
      </div>
    `)) as HTMLElement;
    const el = wrapper.querySelector("lr-json-viewer") as LyraJsonViewer;
    await el.updateComplete;

    const base = el.shadowRoot!.querySelector('[part="base"]') as HTMLElement;
    expect(base.scrollWidth).to.be.at.most(
      Math.ceil(base.getBoundingClientRect().width) + 1
    );
    const key = el.shadowRoot!.querySelector('[part="key"]') as HTMLElement;
    expect(key.textContent).to.equal(longKey);
    expect(key.scrollWidth).to.be.at.most(
      Math.ceil(key.getBoundingClientRect().width) + 1
    );
  });
});

describe("per-row copy-button reveal", () => {
  /** Two animation frames -- enough for a pointer move to have been dispatched and the
   *  resulting :hover state to have been applied and painted. */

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

  /** The `age` row -- a leaf row that carries both a hidden toggle and its own copy button. */
  async function ageRow(): Promise<{ row: HTMLElement; button: HTMLElement }> {
    const el = await withData(sample);
    el.copyable = true;
    await el.updateComplete;
    const row = Array.from(el.shadowRoot!.querySelectorAll(".row")).find(
      (candidate) =>
        candidate.querySelector('[part="key"]')?.textContent === "age"
    ) as HTMLElement;
    return {
      row,
      button: row.querySelector('[part="copy-button"]') as HTMLElement,
    };
  }

  it("holds a per-row copy button hidden at rest", async () => {
    const { button } = await ageRow();
    expect(getComputedStyle(button).opacity).to.equal("0");
  });

  it("reveals a per-row copy button while the pointer rests on its row", async function () {
    if (window.matchMedia("(hover: none), (pointer: coarse)").matches)
      this.skip();
    const { row, button } = await ageRow();
    expect(getComputedStyle(button).opacity).to.equal("0");
    try {
      await resetMouse();
      await moveMouseTo(row);
      await waitUntil(
        () => getComputedStyle(button).opacity === "1",
        "row :hover never revealed the per-row copy button"
      );
    } finally {
      await resetMouse();
    }
  });

  it("reveals a per-row copy button while focus is anywhere inside its row", async () => {
    const { row, button } = await ageRow();
    expect(getComputedStyle(button).opacity).to.equal("0");
    // Focus a DIFFERENT control in the row, so the reveal can only come from the row's
    // :focus-within arm -- never from the button's own :focus-visible rule.
    const sibling = row.querySelector('[part="toggle"]') as HTMLElement;
    sibling.removeAttribute("hidden");
    sibling.tabIndex = 0;
    sibling.focus();
    await waitUntil(
      () => getComputedStyle(button).opacity === "1",
      "row :focus-within never revealed the per-row copy button"
    );
  });

  it("leaves the toolbar copy button visible at rest -- it has no ancestor row", async () => {
    const el = await withData(sample);
    el.copyable = true;
    await el.updateComplete;
    const toolbarButton = el.shadowRoot!.querySelector(
      '[part="toolbar"] [part="copy-button"]'
    ) as HTMLElement;
    expect(getComputedStyle(toolbarButton).opacity).to.equal("1");
  });
});

describe('template whitespace', () => {
  const data = { name: 'Ada', spaced: 'a    b', tags: ['x', 'y'], nested: { ok: true } };

  async function mount(wrapperStyle: string): Promise<LyraJsonViewer> {
    const wrapper = await fixture<HTMLDivElement>(
      html`<div data-lr-theme-scope style=${wrapperStyle}><lr-json-viewer .data=${data}></lr-json-viewer></div>`,
    );
    const el = wrapper.querySelector('lr-json-viewer') as LyraJsonViewer;
    await el.updateComplete;
    return el;
  }

  it('renders no template whitespace under an inherited pre-wrap and keeps its normal height', async () => {
    const reference = await mount('');
    const el = await mount('white-space: pre-wrap');
    expect(renderedTemplateWhitespace(el.shadowRoot!)).to.deep.equal([]);
    expect(el.getBoundingClientRect().height).to.be.closeTo(reference.getBoundingClientRect().height, 1);
  });

  it('keeps pre-wrap on string values under the same wrapper', async () => {
    const el = await mount('white-space: pre-wrap');
    const value = Array.from(el.shadowRoot!.querySelectorAll<HTMLElement>('[part="value"]')).find(
      (candidate) => candidate.textContent === '"a    b"',
    )!;
    const style = getComputedStyle(value) as CSSStyleDeclaration & { whiteSpaceCollapse?: string };
    if (typeof style.whiteSpaceCollapse === 'string' && style.whiteSpaceCollapse !== '') {
      expect(style.whiteSpaceCollapse).to.equal('preserve');
    } else {
      expect(style.whiteSpace).to.equal('pre-wrap');
    }
    const control = document.createElement('span');
    control.style.whiteSpace = 'normal';
    control.style.font = style.font;
    control.textContent = '"a    b"';
    el.shadowRoot!.appendChild(control);
    const controlWidth = control.getBoundingClientRect().width;
    control.remove();
    expect(value.getBoundingClientRect().width).to.be.greaterThan(controlWidth);
  });
});

describe("retired collapsed-depth and search aliases", () => {
  const renderedKeys = (el: LyraJsonViewer): string[] =>
    Array.from(el.shadowRoot!.querySelectorAll('[part="key"]')).map((key) => key.textContent ?? "");
  const matchCount = (el: LyraJsonViewer): number => el.shadowRoot!.querySelectorAll("[data-match]").length;

  it("ignores retired attributes and properties while expand-depth and query retain nested behavior", async () => {
    const baseline = await fixture<LyraJsonViewer>(html`<lr-json-viewer .data=${sample}></lr-json-viewer>`);
    const legacy = await fixture<LyraJsonViewer>(html`
      <lr-json-viewer .data=${sample} collapsed-depth="0" search="ada"></lr-json-viewer>
    `);
    Reflect.set(legacy, "collapsedDepth", 0);
    Reflect.set(legacy, "search", "ada");
    await legacy.updateComplete;
    expect(legacy.expandDepth).to.equal(undefined);
    expect(legacy.query).to.equal("");
    expect(renderedKeys(legacy)).to.deep.equal(renderedKeys(baseline));
    expect(matchCount(legacy)).to.equal(0);
    legacy.expandDepth = 0;
    legacy.query = 'ada';
    await legacy.updateComplete;
    expect(legacy.expandDepth).to.equal(0);
    expect(legacy.query).to.equal('ada');
    expect(matchCount(legacy)).to.be.greaterThan(0);

    const canonical = await fixture<LyraJsonViewer>(html`
      <lr-json-viewer .data=${sample} expand-depth="0" query="ada"></lr-json-viewer>
    `);
    expect(canonical.expandDepth).to.equal(0);
    expect(canonical.query).to.equal("ada");
    expect(matchCount(canonical)).to.be.greaterThan(0);
    canonical.setAttribute('collapsed-depth', '8');
    canonical.setAttribute('search', 'ignored');
    Reflect.set(canonical, 'collapsedDepth', 8);
    Reflect.set(canonical, 'search', 'ignored');
    await canonical.updateComplete;
    expect(canonical.expandDepth).to.equal(0);
    expect(canonical.query).to.equal('ada');
    expect(matchCount(canonical)).to.be.greaterThan(0);
    expect(await canonical.runSearch("london")).to.be.greaterThan(0);
  });
});

describe('lr-json-viewer clipboard budgets, forced-colors, and search bookkeeping', () => {
  it('fails closed with RangeError when copying an exponentially expanding DAG or oversized payload', async () => {
    let dag: Record<string, unknown> = { leaf: 'x' };
    for (let depth = 0; depth < 25; depth += 1) dag = { a: dag, b: dag };
    const el = await fixture<LyraJsonViewer>(html`<lr-json-viewer copyable expand-depth="0"></lr-json-viewer>`);
    el.data = dag;
    await el.updateComplete;

    let copied = 0;
    el.addEventListener('lr-copy', () => { copied += 1; });
    const toolbarButton = el.shadowRoot!.querySelector<HTMLButtonElement>('[part="toolbar"] [part="copy-button"]')!;
    const dagFailed = oneEvent(el, 'lr-copy-error');
    toolbarButton.click();
    const dagEvent = await dagFailed;
    expect(copied).to.equal(0);
    expect(dagEvent.detail.ok).to.equal(false);
    expect(dagEvent.detail.text).to.equal('');
    expect(dagEvent.detail.error instanceof RangeError).to.equal(true);

    const chunk = 'x'.repeat(1024 * 1024);
    el.data = Array.from({ length: 26 }, () => chunk);
    await el.updateComplete;
    const sizeFailed = oneEvent(el, 'lr-copy-error');
    toolbarButton.click();
    const sizeEvent = await sizeFailed;
    expect(copied).to.equal(0);
    expect(sizeEvent.detail.ok).to.equal(false);
    expect(sizeEvent.detail.text).to.equal('');
    expect(sizeEvent.detail.error instanceof RangeError).to.equal(true);
  });

  it('outlines search matches and highlights the active match under forced-colors: active', async function () {
    try {
      await setForcedColors('active');
      if (!matchMedia('(forced-colors: active)').matches) this.skip();
      const el = await withData({ alpha: 'match one', beta: 'match two', gamma: 'other' });
      expect(await el.runSearch('match')).to.equal(2);
      expect(await el.searchNext()).to.equal(true);
      await el.updateComplete;
      const active = el.shadowRoot!.querySelector<HTMLElement>('[part="value"][data-active]')!;
      const inactive = el.shadowRoot!.querySelector<HTMLElement>('[part="value"][data-match]:not([data-active])')!;
      const plain = el.shadowRoot!.querySelector<HTMLElement>('[part="value"]:not([data-match])')!;
      expect(active !== null && inactive !== null && plain !== null).to.equal(true);
      const activeStyle = getComputedStyle(active);
      const inactiveStyle = getComputedStyle(inactive);
      const plainStyle = getComputedStyle(plain);
      expect(inactiveStyle.outlineStyle).to.equal('dashed');
      expect(parseFloat(inactiveStyle.outlineWidth)).to.be.greaterThan(0);
      expect(activeStyle.outlineStyle).to.equal('solid');
      expect(parseFloat(activeStyle.outlineWidth)).to.be.greaterThan(parseFloat(inactiveStyle.outlineWidth));
      expect(plainStyle.outlineStyle).to.equal('none');
    } finally {
      await setForcedColors('none');
    }
  });

  it('tracks refs only for matched nodes, expands shared deep ancestors, and drops activeMatchElement in source mode', async () => {
    const el = await fixture<LyraJsonViewer>(html`
      <lr-json-viewer
        expand-depth="0"
        .data=${{
          level1: {
            level2: {
              level3: {
                first: 'needle alpha',
                second: 'needle beta',
                plain: 'other',
              },
            },
          },
          unrelated: 'value',
        }}
      ></lr-json-viewer>
    `);
    const internal = el as unknown as {
      matchElements: Map<string, Element>;
      activeMatchElement?: Element;
    };
    expect(internal.matchElements.size).to.equal(0);

    expect(await el.runSearch('needle')).to.equal(2);
    await el.updateComplete;
    expect(internal.matchElements.size).to.equal(2);
    expect(el.shadowRoot!.querySelectorAll('[data-match]').length).to.equal(2);

    expect(await el.searchNext()).to.equal(true);
    expect(internal.activeMatchElement !== undefined).to.equal(true);

    const provider: NonNullable<LyraJsonViewer['treeSource']> = {
      revision: 1,
      async project() {
        return {
          state: 'empty',
          total: 0,
          rows: {
            count: 0,
            read: async () => [],
            indexOfKey: async () => null,
          },
        };
      },
    };
    el.treeSource = provider;
    await el.updateComplete;
    expect(internal.activeMatchElement === undefined).to.equal(true);
    expect(internal.matchElements.size).to.equal(0);
    el.treeSource = undefined;
    await el.updateComplete;
  });
});

import { twoFrames } from '../../../../test/frames.js';

import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import { resolvedInShadow } from '../../../../test/shadow-style.js';
import { fixture, expect, html, oneEvent, waitUntil } from "@open-wc/testing";
import "../../lr-document-preview.js";
import type { LyraDocumentPreview } from "../../lr-document-preview.js";
import { hoverUntilMatched, resetMouse, sendMouse } from "../../../../test/wtr-mouse.js";
import { IMAGE_DATA_URI } from '../../../../test/document-preview-fixtures.js';

it("filters invalid public region rectangles before rendering highlight geometry", async () => {
  const el = await fixture<LyraDocumentPreview>(
    html`<lr-document-preview mime-type="image/png" src=${IMAGE_DATA_URI}></lr-document-preview>`
  );
  el.highlights = [
    {
      id: "unsafe",
      anchor: {
        kind: "region",
        rect: { x: Number.NaN, y: 0, width: 10, height: 10 },
      },
    },
    {
      id: "safe",
      anchor: { kind: "region", rect: { x: 10, y: 20, width: 30, height: 40 } },
    },
  ];
  await el.updateComplete;
  const regions = el.shadowRoot!.querySelectorAll('[part="region-highlight"]');
  expect([...regions].map((region) => region.getAttribute('data-id'))).to.deep.equal(['safe']);
});

it('contains accessor-backed region geometry while retaining a later rendered highlight', async () => {
  let rectGetterCalls = 0;
  const hostileAnchor = Object.defineProperties(
    { kind: 'region' },
    {
      rect: {
        enumerable: true,
        get() {
          rectGetterCalls += 1;
          throw new Error('region geometry accessor must not run');
        },
      },
    },
  );
  const el = await fixture<LyraDocumentPreview>(html`
    <lr-document-preview mime-type="image/png" src=${IMAGE_DATA_URI}></lr-document-preview>
  `);
  el.highlights = [
    { id: 'unsafe', anchor: hostileAnchor as never },
    { id: 'safe', anchor: { kind: 'region', rect: { x: 10, y: 20, width: 30, height: 40 } } },
  ];
  await el.updateComplete;

  expect(
    [...el.shadowRoot!.querySelectorAll('[part="region-highlight"]')].map((region) =>
      region.getAttribute('data-id'),
    ),
  ).to.deep.equal(['safe']);
  expect(rectGetterCalls).to.equal(0);
});

it('paints the newer highlights assigned while reading a region rectangle', async () => {
  const el = await fixture<LyraDocumentPreview>(html`
    <lr-document-preview mime-type="image/png" src=${IMAGE_DATA_URI}></lr-document-preview>
  `);
  const anchor = { kind: 'region' as const, rect: { x: 10, y: 20, width: 15, height: 25 } };
  const replacement = [{ id: 'new', anchor: { ...anchor, rect: { ...anchor.rect, x: 70 } } }];
  const original = new Proxy(anchor, {
    getOwnPropertyDescriptor(target, key) {
      if (key === 'rect') el.highlights = replacement;
      return Reflect.getOwnPropertyDescriptor(target, key);
    },
  });
  el.highlights = [{ id: 'old', anchor: original }];
  await el.updateComplete;
  expect(el.highlights.map(({ id }) => id)).to.deep.equal(['new']);
  const regions = el.shadowRoot!.querySelectorAll<HTMLElement>('[part="region-highlight"]');
  expect([...regions].map((region) => [region.dataset['id'], region.style.left])).to.deep.equal([['new', '70%']]);
});

it('retains the public anchor identity but copies rendered region geometry once', async () => {
  const anchor = { kind: 'region' as const, rect: { x: 10, y: 20, width: 30, height: 40 } };
  const el = await fixture<LyraDocumentPreview>(html`
    <lr-document-preview mime-type="image/png" src=${IMAGE_DATA_URI}></lr-document-preview>
  `);
  el.highlights = [{ id: 'stable-region', anchor }];
  await el.updateComplete;
  expect(el.highlights[0]!.anchor === anchor).to.equal(true);

  anchor.rect.x = 80;
  el.activeHighlightId = 'stable-region';
  await el.updateComplete;

  const region = el.shadowRoot!.querySelector<HTMLElement>('[part="region-highlight"]')!;
  expect(region.style.left).to.equal('10%');
});

describe("region highlights (image format)", () => {
  it("keeps a small visual border while exposing a separate minimum activation target", async () => {
    const el = (await fixture(
      html`<lr-document-preview
        style="--lr-icon-button-size:44px"
        mime-type="image/png"
        src="https://example.test/photo.png"
      ></lr-document-preview>`
    )) as LyraDocumentPreview;
    el.highlights = [
      {
        id: "small",
        anchor: { kind: "region", rect: { x: 50, y: 50, width: 5, height: 5 } },
      },
    ];
    await el.updateComplete;
    const content = el.shadowRoot!.querySelector(
      ".zoom-content"
    ) as HTMLElement;
    content.style.width = "200px";
    content.style.height = "200px";
    const visual = el.shadowRoot!.querySelector(
      '[part="region-highlight"]'
    ) as HTMLElement;
    const target = el.shadowRoot!.querySelector(
      '[part="region-highlight-target"]'
    ) as HTMLElement;
    expect(target !== null).to.be.true;
    const visualBox = visual.getBoundingClientRect();
    const targetBox = target.getBoundingClientRect();
    expect(visualBox.width).to.be.lessThan(20);
    expect(visualBox.height).to.be.lessThan(20);
    expect(targetBox.width).to.be.at.least(44);
    expect(targetBox.height).to.be.at.least(44);
    expect(visualBox.width).to.be.lessThan(targetBox.width);
    expect(visualBox.height).to.be.lessThan(targetBox.height);
    const hit = el.shadowRoot!.elementFromPoint(
      targetBox.left + targetBox.width - 2,
      targetBox.top + targetBox.height / 2
    ) as HTMLElement | null;
    expect(hit?.dataset['highlightId']).to.equal("small");
  });

  it("renders a focusable region-highlight and emits lr-highlight-activate", async () => {
    const el = (await fixture(
      html`<lr-document-preview
        mime-type="image/png"
        src="https://example.test/photo.png"
      ></lr-document-preview>`
    )) as LyraDocumentPreview;
    el.highlights = [
      {
        id: "h1",
        anchor: { kind: "region", rect: { x: 0, y: 0, width: 20, height: 20 } },
      },
    ];
    await el.updateComplete;
    const listener = oneEvent(el, "lr-highlight-activate");
    (
      el.shadowRoot!.querySelector(
        '[part="region-highlight-target"]'
      ) as HTMLElement
    ).click();
    const event = (await listener) as CustomEvent<{ highlightId: string }>;
    expect(event.detail).to.deep.equal({ highlightId: "h1" });
  });

  it("retains the first unique nonempty region-highlight id across paint, active state, and events", async () => {
    const el = await fixture<LyraDocumentPreview>(html`
      <lr-document-preview
        mime-type="image/png"
        src=${IMAGE_DATA_URI}
      ></lr-document-preview>
    `);
    el.highlights = [
      {
        id: "",
        label: "Empty",
        anchor: { kind: "region", rect: { x: 1, y: 1, width: 2, height: 2 } },
      },
      {
        id: " same ",
        label: "First",
        anchor: { kind: "region", rect: { x: 10, y: 10, width: 2, height: 2 } },
      },
      {
        id: "same",
        label: "Duplicate",
        anchor: { kind: "region", rect: { x: 20, y: 20, width: 2, height: 2 } },
      },
    ];
    el.activeHighlightId = "same";
    await el.updateComplete;

    const visuals = [
      ...el.shadowRoot!.querySelectorAll('[part="region-highlight"]'),
    ];
    expect(visuals).to.have.length(1);
    expect(visuals[0]!.getAttribute("data-id")).to.equal("same");
    expect(visuals[0]!.hasAttribute("data-active")).to.be.true;

    const action = el.shadowRoot!.querySelector<HTMLElement>(
      '[part="region-highlight-target"]'
    )!;
    const activated = oneEvent(el, "lr-highlight-activate");
    action.click();
    expect((await activated).detail).to.deep.equal({ highlightId: "same" });
  });

  it("uses a non-overlapping action list when multiple minimum hit areas would be dense", async () => {
    const el = (await fixture(html`
      <lr-document-preview
        mime-type="image/png"
        src=${IMAGE_DATA_URI}
      ></lr-document-preview>
    `)) as LyraDocumentPreview;
    el.highlights = [
      {
        id: "a",
        label: "First",
        anchor: { kind: "region", rect: { x: 50, y: 50, width: 1, height: 1 } },
      },
      {
        id: "b",
        label: "Second",
        anchor: { kind: "region", rect: { x: 51, y: 50, width: 1, height: 1 } },
      },
    ];
    await el.updateComplete;
    expect(
      el.shadowRoot!.querySelectorAll('[part="region-highlight-target"]').length
    ).to.equal(0);
    const actions = [
      ...el.shadowRoot!.querySelectorAll('[part="region-highlight-action"]'),
    ] as HTMLElement[];
    expect(actions.length).to.equal(2);
    el.style.setProperty("--lr-document-preview-action-bg", "rgb(1, 2, 3)");
    // The scroll-region measurement has already resolved the resting fill, so the token change
    // runs the control's background transition before it settles.
    await waitUntil(() => getComputedStyle(actions[0]!).backgroundColor === "rgb(1, 2, 3)",
      "the action background token was not applied");
    el.style.removeProperty("--lr-document-preview-action-bg");
    el.style.fontFamily = 'Georgia, serif';
    expect(getComputedStyle(actions[0]!).fontFamily).to.equal(getComputedStyle(el).fontFamily);
    const first = actions[0]!.getBoundingClientRect();
    const second = actions[1]!.getBoundingClientRect();
    expect(first.bottom).to.be.at.most(second.top);
    const eventPromise = oneEvent(el, "lr-highlight-activate");
    actions[1]!.click();
    expect((await eventPromise).detail).to.deep.equal({ highlightId: "b" });
  });

  it('paints a hovered region highlight action from --lr-document-preview-action-hover-bg', async () => {
    const el = (await fixture(html`
      <lr-document-preview data-lr-theme-scope
        mime-type="image/png"
        src=${IMAGE_DATA_URI}
        style="--lr-transition-fast: 0s; --lr-document-preview-action-hover-bg: rgb(4, 5, 6)"
      ></lr-document-preview>
    `)) as LyraDocumentPreview;
    el.highlights = [
      { id: 'a', label: 'First', anchor: { kind: 'region', rect: { x: 50, y: 50, width: 1, height: 1 } } },
      { id: 'b', label: 'Second', anchor: { kind: 'region', rect: { x: 51, y: 50, width: 1, height: 1 } } },
    ];
    await el.updateComplete;
    const action = el.shadowRoot!.querySelector<HTMLElement>('[part="region-highlight-action"]')!;
    try {
      await hoverUntilMatched(action, 'region highlight action never registered :hover');
      await waitUntil(() => getComputedStyle(action).backgroundColor === 'rgb(4, 5, 6)', 'the hover token never painted');
    } finally {
      await resetMouse();
    }
  });

  it('uses on-image targets until their minimum hit areas overlap', async () => {
    const el = await fixture<LyraDocumentPreview>(html`
      <lr-document-preview mime-type="image/png" src=${IMAGE_DATA_URI}></lr-document-preview>
    `);
    const root = el.shadowRoot!;
    const imageFrame = root.querySelector<HTMLElement>('.zoom-content')!;
    imageFrame.style.inlineSize = '400px';
    imageFrame.style.blockSize = '200px';
    el.highlights = [
      { id: 'a', anchor: { kind: 'region', rect: { x: 10, y: 40, width: 2, height: 2 } } },
      { id: 'b', anchor: { kind: 'region', rect: { x: 80, y: 40, width: 2, height: 2 } } },
    ];
    const targets = () => root.querySelectorAll<HTMLButtonElement>('[part="region-highlight-target"]');
    const actions = () => root.querySelectorAll<HTMLButtonElement>('[part="region-highlight-action"]');
    await waitUntil(() => targets().length === 2, 'separate regions never gained on-image targets');
    expect(actions().length).to.equal(0);
    const second = targets()[1]!;
    await focusByKeyboard(second);
    const activated = oneEvent(el, 'lr-highlight-activate');
    second.click();
    expect((await activated).detail).to.deep.equal({ highlightId: 'b' });

    imageFrame.style.inlineSize = '40px';
    await waitUntil(() => actions().length === 2, 'overlapping targets never switched to separate actions');
    expect(targets().length).to.equal(0);
    expect(root.activeElement === actions()[1]).to.be.true;

    imageFrame.style.inlineSize = '400px';
    await waitUntil(() => targets().length === 2, 'expanding the frame did not restore on-image controls');
    expect(actions().length).to.equal(0);
    expect(root.activeElement === targets()[1]).to.be.true;

    el.style.setProperty('--lr-icon-button-size', 'auto');
    imageFrame.style.inlineSize = '40px';
    await twoFrames();
    expect(targets().length).to.equal(2);
    expect(actions().length).to.equal(0);
  });

  it("gives unlabeled dense highlight actions distinct ordinal names", async () => {
    const el = await fixture<LyraDocumentPreview>(
      html`<lr-document-preview
        mime-type="image/png"
        src=${IMAGE_DATA_URI}
      ></lr-document-preview>`
    );
    el.highlights = [
      {
        id: "a",
        anchor: { kind: "region", rect: { x: 10, y: 10, width: 2, height: 2 } },
      },
      {
        id: "b",
        anchor: { kind: "region", rect: { x: 20, y: 20, width: 2, height: 2 } },
      },
    ];
    await el.updateComplete;
    const names = [
      ...el.shadowRoot!.querySelectorAll('[part="region-highlight-action"]'),
    ].map((action) => action.getAttribute("aria-label"));
    expect(names).to.deep.equal(["Highlight 1 of 2", "Highlight 2 of 2"]);
  });

  it('positions region highlights with physical left/top under dir="rtl" so they stay over the non-mirroring image', async () => {
    const el = (await fixture(
      html`<lr-document-preview
        dir="rtl"
        mime-type="image/png"
        src="https://example.test/photo.png"
      ></lr-document-preview>`
    )) as LyraDocumentPreview;
    el.highlights = [
      {
        id: "h1",
        anchor: {
          kind: "region",
          rect: { x: 10, y: 20, width: 30, height: 40 },
        },
      },
    ];
    await el.updateComplete;
    const region = el.shadowRoot!.querySelector(
      '[part="region-highlight"]'
    ) as HTMLElement;
    expect(region.style.left).to.equal("10%");
    expect(region.style.top).to.equal("20%");
    expect(region.style.getPropertyValue("inset-inline-start")).to.equal("");
  });

  it("scrollToAnchor() by id scrolls the matching region, not just the first one, when several are rendered", async () => {
    const el = (await fixture(
      html`<lr-document-preview
        mime-type="image/png"
        src="https://example.test/photo.png"
      ></lr-document-preview>`
    )) as LyraDocumentPreview;
    el.highlights = [
      {
        id: "h1",
        anchor: { kind: "region", rect: { x: 0, y: 0, width: 10, height: 10 } },
      },
      {
        id: "h2",
        anchor: {
          kind: "region",
          page: 1,
          rect: { x: 50, y: 50, width: 10, height: 10 },
        },
      },
    ];
    await el.updateComplete;
    const regions = Array.from(
      el.shadowRoot!.querySelectorAll('[part="region-highlight"]')
    ) as HTMLElement[];
    const scrolled: string[] = [];
    for (const region of regions) {
      region.scrollIntoView = () => scrolled.push(region.dataset['id']!);
    }
    const ok = await el.scrollToAnchor("h2");
    expect(ok).to.be.true;
    expect(scrolled).to.deep.equal(["h2"]);
  });

  it("matches an equal region anchor structurally and returns false for an unmatched anchor", async () => {
    const el = (await fixture(
      html`<lr-document-preview
        mime-type="image/png"
        src="https://example.test/photo.png"
      ></lr-document-preview>`
    )) as LyraDocumentPreview;
    el.highlights = [
      {
        id: "h1",
        anchor: { kind: "region", rect: { x: 0, y: 0, width: 10, height: 10 } },
      },
      {
        id: "h2",
        anchor: {
          kind: "region",
          page: 1,
          rect: { x: 50, y: 50, width: 10, height: 10 },
        },
      },
    ];
    await el.updateComplete;
    const regions = Array.from(
      el.shadowRoot!.querySelectorAll('[part="region-highlight"]')
    ) as HTMLElement[];
    const scrolled: string[] = [];
    for (const region of regions)
      region.scrollIntoView = () => scrolled.push(region.dataset['id']!);

    expect(
      await el.scrollToAnchor({
        kind: "region",
        page: 1,
        rect: { x: 50, y: 50, width: 10, height: 10 },
      })
    ).to.be.true;
    expect(scrolled).to.deep.equal(["h2"]);
    scrolled.length = 0;
    expect(
      await el.scrollToAnchor({
        kind: "region",
        rect: { x: 90, y: 90, width: 5, height: 5 },
      })
    ).to.be.false;
    expect(scrolled).to.deep.equal([]);
    expect(
      await el.scrollToAnchor({
        kind: "region",
        page: 2,
        rect: { x: 50, y: 50, width: 10, height: 10 },
      })
    ).to.be.false;
    expect(scrolled).to.deep.equal([]);
  });

  it("maps each public highlight tone to its semantic border color", async () => {
    const el = (await fixture(
      html`<lr-document-preview
        mime-type="image/png"
        src="https://example.test/photo.png"
      ></lr-document-preview>`
    )) as LyraDocumentPreview;
    const tones = [
      "accent",
      "success",
      "warning",
      "danger",
      "neutral",
    ] as const;
    el.highlights = tones.map((tone, index) => ({
      id: tone,
      tone,
      anchor: {
        kind: "region",
        rect: { x: index * 10, y: 0, width: 5, height: 5 },
      },
    }));
    await el.updateComplete;
    const tokenByTone = {
      accent: "--lr-color-brand",
      success: "--lr-color-success",
      warning: "--lr-color-warning",
      danger: "--lr-color-danger",
      neutral: "--lr-color-neutral-border-normal",
    };
    for (const tone of tones) {
      const region = el.shadowRoot!.querySelector(
        `[data-id="${tone}"]`
      ) as HTMLElement;
      const probe = document.createElement("span");
      probe.style.color = `var(${tokenByTone[tone]})`;
      el.shadowRoot!.append(probe);
      expect(getComputedStyle(region).borderTopColor).to.equal(
        getComputedStyle(probe).color
      );
      probe.remove();
    }
  });

  it("paints a rendered hover treatment on the clickable region target", async () => {
    const el = (await fixture(html`
      <lr-document-preview
        mime-type="image/png"
        src=${IMAGE_DATA_URI}
      ></lr-document-preview>
    `)) as LyraDocumentPreview;
    el.highlights = [
      {
        id: "h1",
        anchor: {
          kind: "region",
          rect: { x: 0, y: 0, width: 100, height: 100 },
        },
      },
    ];
    await el.updateComplete;
    const target = el.shadowRoot!.querySelector(
      '[part="region-highlight-target"]'
    ) as HTMLElement;
    const region = el.shadowRoot!.querySelector(
      '[part="region-highlight"]'
    ) as HTMLElement;
    const before = getComputedStyle(region).backgroundColor;
    const rect = target.getBoundingClientRect();
    try {
      await sendMouse({
        type: "move",
        position: [
          Math.round(rect.left + rect.width / 2),
          Math.round(rect.top + rect.height / 2),
        ],
      });
      expect(getComputedStyle(region).backgroundColor).to.not.equal(before);
    } finally {
      await resetMouse();
    }
  });
});

describe("active-region cssprop escape hatch", () => {

  async function activeRegion(
    style = ""
  ): Promise<{ el: LyraDocumentPreview; region: HTMLElement }> {
    const wrapper = (await fixture(html`<div style=${style}>
      <lr-document-preview
        mime-type="image/png"
        src=${IMAGE_DATA_URI}
      ></lr-document-preview>
    </div>`)) as HTMLElement;
    const el = wrapper.querySelector(
      "lr-document-preview"
    ) as LyraDocumentPreview;
    el.highlights = [
      {
        id: "h1",
        anchor: { kind: "region", rect: { x: 0, y: 0, width: 20, height: 20 } },
      },
    ];
    el.activeHighlightId = "h1";
    await el.updateComplete;
    const region = el.shadowRoot!.querySelector(
      '[part="region-highlight"][data-active]'
    ) as HTMLElement;
    return { el, region };
  }

  it("marks the active region with an offset outline, not only a border colour", async () => {
    const { region } = await activeRegion();
    expect(getComputedStyle(region).outlineStyle).to.equal("solid");
    const width = parseFloat(getComputedStyle(region).outlineWidth);
    expect(width).to.be.greaterThan(0);
  });

  it("recolors the active region border from an ancestor via --lr-document-preview-active-border-color", async () => {
    const { region } = await activeRegion(
      "--lr-document-preview-active-border-color: rgb(0, 51, 102)"
    );
    expect(getComputedStyle(region).borderTopColor).to.equal("rgb(0, 51, 102)");
  });

  it("renders byte-identical to the warning-token fallback chain when unset", async () => {
    const { el, region } = await activeRegion();
    expect(getComputedStyle(region).borderTopColor).to.equal(
      resolvedInShadow(
        el,
        "border-top-color: var(--lr-color-warning, var(--lr-color-brand))",
        "border-top-color"
      )
    );
  });

  it("is accessible with the active-region prop themed", async () => {
    const { el } = await activeRegion(
      "--lr-document-preview-active-border-color: rgb(0, 51, 102)"
    );
    await expect(el).to.be.accessible();
  });
});

it("moves focus across region-highlight actions with ArrowDown/ArrowUp and clamps at the ends", async () => {
  // The colocated suite has to carry this: `document-preview.class.ts` owns a roving keydown
  // handler for its region-highlight action list, and `check:source-policy`'s keyboard-coverage
  // ratchet requires the component's own test file to simulate real keyboard input rather than
  // leaving it to a sibling remediation suite.
  const viewer = await fixture<LyraDocumentPreview>(
    html`<lr-document-preview mime-type="image/png" src=${IMAGE_DATA_URI}></lr-document-preview>`,
  );
  viewer.highlights = [
    { id: "a", anchor: { kind: "region", rect: { x: 10, y: 10, width: 2, height: 2 } } },
    { id: "b", anchor: { kind: "region", rect: { x: 20, y: 20, width: 2, height: 2 } } },
  ];
  await viewer.updateComplete;
  const actions = [
    ...viewer.shadowRoot!.querySelectorAll<HTMLElement>('[part="region-highlight-action"]'),
  ];
  expect(actions.length).to.equal(2);

  const press = (target: HTMLElement, key: string) =>
    target.dispatchEvent(
      new KeyboardEvent("keydown", { key, bubbles: true, composed: true, cancelable: true }),
    );

  await focusByKeyboard(actions[0]!);
  press(actions[0]!, "ArrowDown");
  expect((actions[0]!.getRootNode() as ShadowRoot).activeElement === actions[1]).to.be.true;
  // Clamps rather than wrapping past the last action.
  press(actions[1]!, "ArrowDown");
  expect((actions[0]!.getRootNode() as ShadowRoot).activeElement === actions[1]).to.be.true;
  press(actions[1]!, "ArrowUp");
  expect((actions[0]!.getRootNode() as ShadowRoot).activeElement === actions[0]).to.be.true;
  viewer.dir = 'rtl';
  await viewer.updateComplete;
  press(actions[0]!, 'ArrowLeft');
  expect(viewer.shadowRoot!.activeElement === actions[1]).to.be.true;
});

it('discards a pending region jump after highlights or image source change', async () => {
  const highlight = { id: 'reused', anchor: { kind: 'region' as const, rect: { x: 5, y: 15, width: 12, height: 15 } } };
  const viewer = await fixture<LyraDocumentPreview>(html`<lr-document-preview
    mime-type="image/png" src=${IMAGE_DATA_URI} .highlights=${[highlight]}></lr-document-preview>`);
  const replacement = { ...highlight, anchor: { ...highlight.anchor, rect: { ...highlight.anchor.rect, x: 75 } } };
  const first = viewer.scrollToAnchor(highlight.anchor);
  viewer.highlights = [replacement];
  expect(await first).to.equal(false);
  expect(await viewer.scrollToAnchor(replacement.anchor)).to.equal(true);

  const second = viewer.scrollToAnchor('reused');
  viewer.src = `${IMAGE_DATA_URI}#replacement`;
  expect(await second).to.equal(false);
});

it('leaves modified and composing arrow keys to the browser in the region action list', async () => {
  const viewer = await fixture<LyraDocumentPreview>(html`
    <lr-document-preview mime-type="image/png" src=${IMAGE_DATA_URI}></lr-document-preview>
  `);
  viewer.highlights = [
    { id: 'a', anchor: { kind: 'region', rect: { x: 10, y: 10, width: 2, height: 2 } } },
    { id: 'b', anchor: { kind: 'region', rect: { x: 10, y: 10, width: 2, height: 2 } } },
  ];
  await viewer.updateComplete;
  const root = viewer.shadowRoot!;
  const first = root.querySelector<HTMLButtonElement>('[part="region-highlight-action"]')!;
  await focusByKeyboard(first);

  for (const modifier of [{ altKey: true }, { ctrlKey: true }, { metaKey: true }, { shiftKey: true }, { isComposing: true }]) {
    const event = new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true, cancelable: true, ...modifier });
    expect(first.dispatchEvent(event)).to.be.true;
    expect(root.activeElement === first).to.be.true;
  }
});

describe("identity re-assignment", () => {
  it("does not re-project region highlights when the identical array is re-assigned", async () => {
    const prototype = customElements.get("lr-document-preview")!.prototype as unknown as {
      projectRegionHighlights(...args: unknown[]): unknown;
    };
    const original = prototype.projectRegionHighlights;
    let projections = 0;
    prototype.projectRegionHighlights = function (this: unknown, ...args: unknown[]) {
      projections++;
      return original.apply(this, args);
    };
    try {
      const highlights = [{ id: "h1", anchor: { kind: "region" as const, page: 1, rect: { x: 0, y: 0, width: 10, height: 10 } } }];
      const el = (await fixture(html`<lr-document-preview .highlights=${highlights}></lr-document-preview>`)) as LyraDocumentPreview;
      await el.updateComplete;
      const before = projections;
      el.highlights = highlights;
      el.highlights = el.highlights;
      await el.updateComplete;
      expect(projections).to.equal(before);
    } finally {
      prototype.projectRegionHighlights = original;
    }
  });
});

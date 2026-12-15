import { expectOutlineInsideClip } from '../../../../test/focus-outline.js';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import {
  aTimeout,
  expect,
  fixture,
  html,
  oneEvent,
  waitUntil,
} from "@open-wc/testing";
import "../../lr-selection-toolbar.js";
import type {
  LyraSelectionToolbar,
  SelectionActionDetail,
} from "./selection-toolbar.class.js";
import { ANNOUNCEMENT_SINK_ATTRIBUTE } from "../../../internal/announcer.js";

interface SelectionToolbarVisualViewportStub {
  readonly offsetLeft: number;
  readonly offsetTop: number;
  readonly width: number;
  readonly height: number;
  addEventListener(type: string, listener: EventListenerOrEventListenerObject): void;
  removeEventListener(type: string, listener: EventListenerOrEventListenerObject): void;
}

function visualViewportStub(
  magnitude: number,
): SelectionToolbarVisualViewportStub {
  return {
    offsetLeft: magnitude,
    offsetTop: magnitude,
    width: magnitude,
    height: magnitude,
    addEventListener(): void {},
    removeEventListener(): void {},
  };
}

it("renders a named toolbar at a supplied selection rectangle", async () => {
  const rect = new DOMRect(20, 30, 100, 20);
  const el = (await fixture(html`<lr-selection-toolbar
    open
    text="selected passage"
    .anchor=${{ kind: "page", page: 4 }}
    .rect=${rect}
    .strings=${{ selectionToolbarLabel: "Actions de sélection" }}
  ></lr-selection-toolbar>`)) as LyraSelectionToolbar;
  const toolbar = el.shadowRoot!.querySelector(
    '[part="toolbar"]'
  ) as HTMLElement;
  expect(toolbar.getAttribute("role")).to.equal("toolbar");
  expect(toolbar.getAttribute("aria-label")).to.equal("Actions de sélection");
  expect(
    toolbar.style.getPropertyValue("--_lr-selection-toolbar-inline-start")
  ).to.equal("70px");
  expect(
    toolbar.style.getPropertyValue("--_lr-selection-toolbar-block-start")
  ).to.equal("30px");
  expect(el.shadowRoot!.querySelectorAll('[part~="action"]')).to.have.lengthOf(
    4
  );
});

it("renders built-in English action labels when no locale is registered", async () => {
  const el = (await fixture(
    html`<lr-selection-toolbar open text="selected"></lr-selection-toolbar>`
  )) as LyraSelectionToolbar;
  const labels = [
    ...el.shadowRoot!.querySelectorAll<HTMLElement>("lr-button[data-action]"),
  ].map((button) => button.textContent?.trim());
  expect(labels).to.deep.equal(["Ask", "Quote", "Cite", "Copy"]);
});

it("normalizes duplicate built-in actions before rendering and activation", async () => {
  const el = (await fixture(html`<lr-selection-toolbar
    open
    text="selected"
    .actions=${["ask", "ask", "quote", "quote"]}
  ></lr-selection-toolbar>`)) as LyraSelectionToolbar;
  const actions = [...el.shadowRoot!.querySelectorAll<HTMLElement>("lr-button[data-action]")];
  expect(actions.map((action) => action.dataset["action"])).to.deep.equal(["ask", "quote"]);

  const selected = oneEvent(el, "lr-selection-action");
  actions[1]!.click();
  expect((await selected).detail.action).to.equal("quote");
});

it("treats rect as the sole coordinate input and ignores removed public coordinate hooks", async () => {
  const el = (await fixture(html`
    <lr-selection-toolbar
      open
      text="selected"
      style="--lr-selection-toolbar-inline-start: 321px; --lr-selection-toolbar-block-start: 222px"
      .rect=${new DOMRect(20, 100, 100, 20)}
    ></lr-selection-toolbar>
  `)) as LyraSelectionToolbar;
  const toolbar = el.shadowRoot!.querySelector(
    '[part="toolbar"]'
  ) as HTMLElement;
  await waitUntil(() => toolbar.hasAttribute("data-positioned"));

  expect(
    toolbar.style.getPropertyValue("--_lr-selection-toolbar-inline-start")
  ).to.equal("70px");
  expect(
    toolbar.style.getPropertyValue("--_lr-selection-toolbar-block-start")
  ).to.equal("100px");
  expect(getComputedStyle(toolbar).insetInlineStart).to.equal("70px");
});

it("preserves an explicitly empty accessible label", async () => {
  const el = (await fixture(html`
    <lr-selection-toolbar
      open
      text="selected"
      aria-label=""
    ></lr-selection-toolbar>
  `)) as LyraSelectionToolbar;
  expect(
    el.shadowRoot!.querySelector('[part="toolbar"]')!.getAttribute("aria-label")
  ).to.equal("");
});

it('uses the localized default label when label is omitted', async () => {
  const el = (await fixture(html`
    <lr-selection-toolbar open text="selected"></lr-selection-toolbar>
  `)) as LyraSelectionToolbar;
  expect(
    el.shadowRoot!.querySelector('[part="toolbar"]')!.getAttribute('aria-label'),
  ).to.equal('Selection actions');
});

it('reads back an omitted label as undefined, not the empty string', async () => {
  const el = (await fixture(html`
    <lr-selection-toolbar open text="selected"></lr-selection-toolbar>
  `)) as LyraSelectionToolbar;
  expect(el.label).to.equal(undefined);
});

it('suppresses the localized default label when label is explicitly empty', async () => {
  const el = (await fixture(html`
    <lr-selection-toolbar open text="selected" label=""></lr-selection-toolbar>
  `)) as LyraSelectionToolbar;
  expect(
    el.shadowRoot!.querySelector('[part="toolbar"]')!.getAttribute('aria-label'),
  ).to.equal('');
});

it("emits the selected text and document anchor for an action", async () => {
  const anchor = { kind: "text-quote" as const, quote: "selected passage" };
  const el = (await fixture(html`<lr-selection-toolbar
    open
    text="selected passage"
    .anchor=${anchor}
  ></lr-selection-toolbar>`)) as LyraSelectionToolbar;
  const activated = oneEvent(el, "lr-selection-action");
  (el.shadowRoot!.querySelector('[data-action="ask"]') as HTMLElement).click();
  const event = (await activated) as CustomEvent<SelectionActionDetail>;
  expect(event.detail.action).to.equal("ask");
  expect(event.detail.text).to.equal("selected passage");
  expect(event.detail.anchor).to.deep.equal(anchor);
});

it("dismisses on Escape through the shared overlay manager", async () => {
  const el = (await fixture(
    html`<lr-selection-toolbar open text="selected"></lr-selection-toolbar>`
  )) as LyraSelectionToolbar;
  await el.updateComplete;
  const dismissed = oneEvent(el, "lr-dismiss");
  document.dispatchEvent(
    new KeyboardEvent("keydown", { key: "Escape", bubbles: true })
  );
  await dismissed;
  expect(el.open).to.be.false;
});

it("is accessible in its open populated state", async () => {
  const el = await fixture(
    html`<lr-selection-toolbar
      open
      text="selected passage"
    ></lr-selection-toolbar>`
  );
  expect(el.shadowRoot!.querySelectorAll('[part~="action"]')).to.have.lengthOf(
    4
  );
  await expect(el).to.be.accessible();
});

it("applies per-instance localized strings", async () => {
  const el = (await fixture(html`<lr-selection-toolbar
    open
    text="selected"
    .strings=${{ selectionToolbarLabel: "Localized selection actions" }}
  ></lr-selection-toolbar>`)) as LyraSelectionToolbar;
  expect(
    el.shadowRoot!.querySelector('[part="toolbar"]')!.getAttribute("aria-label")
  ).to.equal("Localized selection actions");
});

it("keeps every viewport-edge placement inside the visible viewport", async () => {
  const el = (await fixture(html`
    <lr-selection-toolbar open text="selected"></lr-selection-toolbar>
  `)) as LyraSelectionToolbar;
  const toolbar = el.shadowRoot!.querySelector(
    '[part="toolbar"]'
  ) as HTMLElement;
  for (const rect of [
    new DOMRect(0, 0, 1, 1),
    new DOMRect(window.innerWidth - 1, 0, 1, 1),
    new DOMRect(0, window.innerHeight - 1, 1, 1),
    new DOMRect(window.innerWidth - 1, window.innerHeight - 1, 1, 1),
  ]) {
    el.rect = rect;
    await el.updateComplete;
    await waitUntil(() => toolbar.hasAttribute("data-positioned"));
    await aTimeout(0);
    const positioned = toolbar.getBoundingClientRect();
    expect(positioned.left).to.be.at.least(0);
    expect(positioned.top).to.be.at.least(0);
    expect(positioned.right).to.be.at.most(window.innerWidth);
    expect(positioned.bottom).to.be.at.most(window.innerHeight);
  }
});

it("uses visualViewport offsets and dimensions for LTR and RTL collision bounds", async () => {
  const originalVisualViewport = Object.getOwnPropertyDescriptor(
    window,
    "visualViewport"
  );
  const viewport = {
    offsetLeft: 100,
    offsetTop: 50,
    width: 320,
    height: 240,
    addEventListener: () => {},
    removeEventListener: () => {},
  } as unknown as VisualViewport;
  Object.defineProperty(window, "visualViewport", {
    configurable: true,
    value: viewport,
  });
  try {
    const el = (await fixture(html`
      <lr-selection-toolbar
        open
        text="selected"
        .rect=${new DOMRect(900, 700, 20, 20)}
      ></lr-selection-toolbar>
    `)) as LyraSelectionToolbar;
    const toolbar = el.shadowRoot!.querySelector(
      '[part="toolbar"]'
    ) as HTMLElement;
    const runtime = el as unknown as { updateToolbarPosition(): void };
    const clamp = (value: number, low: number, high: number): number =>
      Math.min(high, Math.max(low, value));

    for (const direction of ["ltr", "rtl"] as const) {
      el.dir = direction;
      await el.updateComplete;
      runtime.updateToolbarPosition();
      // The rect's inline centre (900 + 20 / 2) and block start (700) clamped into the viewport.
      const inlineAnchor = clamp(910, viewport.offsetLeft, viewport.offsetLeft + viewport.width);
      const blockAnchor = clamp(700, viewport.offsetTop, viewport.offsetTop + viewport.height);
      const desiredLeft = inlineAnchor - toolbar.offsetWidth / 2;
      const positionedLeft =
        desiredLeft +
        Number.parseFloat(
          toolbar.style.getPropertyValue("--_lr-selection-toolbar-inline-shift")
        );
      const positionedTop =
        blockAnchor -
        toolbar.offsetHeight +
        Number.parseFloat(
          toolbar.style.getPropertyValue("--_lr-selection-toolbar-block-shift")
        );

      expect(positionedLeft).to.be.at.least(108);
      expect(positionedLeft + toolbar.offsetWidth).to.be.at.most(412);
      expect(positionedTop).to.be.at.least(58);
      expect(positionedTop + toolbar.offsetHeight).to.be.at.most(282);
    }
  } finally {
    if (originalVisualViewport)
      Object.defineProperty(window, "visualViewport", originalVisualViewport);
    else Reflect.deleteProperty(window, "visualViewport");
  }
});

it("keeps the historical 8px placement gap when the themeable hook is unset", async () => {
  const el = (await fixture(html`
    <lr-selection-toolbar
      open
      text="selected"
      .rect=${new DOMRect(240, 200, 20, 20)}
    ></lr-selection-toolbar>
  `)) as LyraSelectionToolbar;
  const toolbar = el.shadowRoot!.querySelector(
    '[part="toolbar"]'
  ) as HTMLElement;
  await waitUntil(() => toolbar.hasAttribute("data-positioned"));
  await aTimeout(0);

  expect(Math.round(200 - toolbar.getBoundingClientRect().bottom)).to.equal(8);
});

it('uses the live --lr-space-s token when no public placement-gap override is valid', async () => {
  const wrapper = await fixture(html`
    <div data-lr-theme-scope style="--lr-theme-space-s: 20px">
      <lr-selection-toolbar
        open
        text="selected"
        .rect=${new DOMRect(240, 200, 20, 20)}
      ></lr-selection-toolbar>
    </div>
  `);
  const el = wrapper.querySelector('lr-selection-toolbar') as LyraSelectionToolbar;
  const toolbar = el.shadowRoot!.querySelector(
    '[part="toolbar"]'
  ) as HTMLElement;
  await waitUntil(() => toolbar.hasAttribute('data-positioned'));
  await aTimeout(0);

  expect(Math.round(200 - toolbar.getBoundingClientRect().bottom)).to.equal(20);
});

it("lets a valid public placement gap override the live token for anchor and viewport collisions", async () => {
  const gap =
    1.5 *
    Number.parseFloat(getComputedStyle(document.documentElement).fontSize);
  const wrapper = await fixture(html`
    <div data-lr-theme-scope style="--lr-theme-space-s: 20px">
      <lr-selection-toolbar
        open
        text="selected"
        style="--lr-selection-toolbar-placement-gap: 1.5rem"
        .rect=${new DOMRect(240, 200, 20, 20)}
      ></lr-selection-toolbar>
    </div>
  `);
  const el = wrapper.querySelector('lr-selection-toolbar') as LyraSelectionToolbar;
  const toolbar = el.shadowRoot!.querySelector(
    '[part="toolbar"]'
  ) as HTMLElement;
  await waitUntil(() => toolbar.hasAttribute("data-positioned"));
  await aTimeout(0);

  expect(Math.round(200 - toolbar.getBoundingClientRect().bottom)).to.equal(
    Math.round(gap)
  );

  el.rect = new DOMRect(0, 0, 1, 1);
  await el.updateComplete;
  await aTimeout(0);
  const edgePosition = toolbar.getBoundingClientRect();
  expect(Math.round(edgePosition.left)).to.be.at.least(Math.round(gap));
  expect(Math.round(edgePosition.top)).to.be.at.least(Math.round(gap));
});

it("inherits the placement gap hook from an ancestor", async () => {
  const wrapper = await fixture(html`
    <div style="--lr-selection-toolbar-placement-gap: 20px">
      <lr-selection-toolbar
        open
        text="selected"
        .rect=${new DOMRect(240, 200, 20, 20)}
      ></lr-selection-toolbar>
    </div>
  `);
  const el = wrapper.querySelector(
    "lr-selection-toolbar"
  ) as LyraSelectionToolbar;
  const toolbar = el.shadowRoot!.querySelector(
    '[part="toolbar"]'
  ) as HTMLElement;
  await waitUntil(() => toolbar.hasAttribute("data-positioned"));
  await aTimeout(0);
  expect(Math.round(200 - toolbar.getBoundingClientRect().bottom)).to.equal(20);
});

it('uses the live token after an invalid public placement gap', async () => {
  const wrapper = await fixture(html`
    <div data-lr-theme-scope style="--lr-theme-space-s: 20px">
      <lr-selection-toolbar
        open
        text="selected"
        style="--lr-selection-toolbar-placement-gap: calc(invalid)"
        .rect=${new DOMRect(240, 200, 20, 20)}
      ></lr-selection-toolbar>
    </div>
  `);
  const el = wrapper.querySelector('lr-selection-toolbar') as LyraSelectionToolbar;
  const toolbar = el.shadowRoot!.querySelector(
    '[part="toolbar"]'
  ) as HTMLElement;
  await waitUntil(() => toolbar.hasAttribute("data-positioned"));
  await aTimeout(0);

  expect(Math.round(200 - toolbar.getBoundingClientRect().bottom)).to.equal(20);
});

it('resolves a density-scaled token for the rendered placement gap', async () => {
  const wrapper = await fixture(html`
    <div data-lr-theme-scope style="--lr-theme-space-s: max(calc(20px * 0.75), 0px)">
      <lr-selection-toolbar open text="selected" .rect=${new DOMRect(240, 200, 20, 20)}></lr-selection-toolbar>
    </div>
  `);
  const el = wrapper.querySelector('lr-selection-toolbar') as LyraSelectionToolbar;
  const toolbar = el.shadowRoot!.querySelector('[part="toolbar"]') as HTMLElement;
  await waitUntil(() => toolbar.hasAttribute('data-positioned'));
  await aTimeout(0);
  expect(Math.round(200 - toolbar.getBoundingClientRect().bottom)).to.equal(15);
});

it('uses a public math expression before the shared placement token', async () => {
  const wrapper = await fixture(html`
    <div data-lr-theme-scope style="--lr-theme-space-s: 20px">
      <lr-selection-toolbar
        open text="selected" style="--lr-selection-toolbar-placement-gap: calc(10px + 2px)"
        .rect=${new DOMRect(240, 200, 20, 20)}
      ></lr-selection-toolbar>
    </div>
  `);
  const el = wrapper.querySelector('lr-selection-toolbar') as LyraSelectionToolbar;
  const toolbar = el.shadowRoot!.querySelector('[part="toolbar"]') as HTMLElement;
  await waitUntil(() => toolbar.hasAttribute('data-positioned'));
  await aTimeout(0);
  expect(Math.round(200 - toolbar.getBoundingClientRect().bottom)).to.equal(12);
});

it("clamps a negative placement gap at zero", async () => {
  const el = (await fixture(html`
    <lr-selection-toolbar
      open
      text="selected"
      style="--lr-selection-toolbar-placement-gap: -1rem"
      .rect=${new DOMRect(240, 200, 20, 20)}
    ></lr-selection-toolbar>
  `)) as LyraSelectionToolbar;
  const toolbar = el.shadowRoot!.querySelector(
    '[part="toolbar"]'
  ) as HTMLElement;
  await waitUntil(() => toolbar.hasAttribute("data-positioned"));
  await aTimeout(0);

  expect(Math.round(toolbar.getBoundingClientRect().bottom)).to.equal(200);
});

it("contains long localized action labels inside a 375px toolbar allocation", async () => {
  const token = "Supercalifragilisticexpialidocious".repeat(4);
  const el = (await fixture(html`
    <lr-selection-toolbar
      open
      text="selected"
      .strings=${{
        selectionAsk: token,
        selectionQuote: token,
        selectionCite: token,
        copy: token,
      }}
    ></lr-selection-toolbar>
  `)) as LyraSelectionToolbar;
  const toolbar = el.shadowRoot!.querySelector(
    '[part="toolbar"]'
  ) as HTMLElement;
  const layer = toolbar.querySelector<HTMLElement>('.glass-scroll-layer')!;
  toolbar.style.maxInlineSize = "375px";
  // Allocation changes reach the decorative layer through ResizeObserver.
  await waitUntil(() => {
    const paintedWidth = parseFloat(getComputedStyle(layer, '::before').inlineSize);
    return paintedWidth <= toolbar.clientWidth && toolbar.clientWidth - paintedWidth < 1;
  }, 'the decorative Glass layer did not resize to the toolbar allocation');

  expect(toolbar.scrollWidth).to.be.at.most(toolbar.clientWidth);
});

it("keeps an otherwise-fitting RTL edge toolbar in one row before collision shifting", async () => {
  const el = (await fixture(html`
    <lr-selection-toolbar
      dir="rtl"
      open
      text="selected"
      .rect=${new DOMRect(0, 200, 1, 20)}
    ></lr-selection-toolbar>
  `)) as LyraSelectionToolbar;
  const toolbar = el.shadowRoot!.querySelector(
    '[part="toolbar"]'
  ) as HTMLElement;
  await waitUntil(() => toolbar.hasAttribute("data-positioned"));
  const tops = [...toolbar.querySelectorAll<HTMLElement>("lr-button")].map(
    (button) => Math.round(button.getBoundingClientRect().top)
  );
  expect(new Set(tops).size).to.equal(1);
});

it("starts positioning when text becomes nonempty while open", async () => {
  const el = (await fixture(
    html` <lr-selection-toolbar open></lr-selection-toolbar> `
  )) as LyraSelectionToolbar;
  expect(el.shadowRoot!.querySelector('[part="toolbar"]') == null).to.be.true;

  el.text = "selected";
  await el.updateComplete;
  const toolbar = el.shadowRoot!.querySelector(
    '[part="toolbar"]'
  ) as HTMLElement;
  await waitUntil(() => toolbar.hasAttribute("data-positioned"));
  expect(toolbar.hasAttribute("data-positioned")).to.be.true;
});

it("deactivates overlay ownership when live text becomes empty", async () => {
  const el = (await fixture(html`
    <lr-selection-toolbar open text="selected"></lr-selection-toolbar>
  `)) as LyraSelectionToolbar;
  await el.updateComplete;
  let dismissed = 0;
  el.addEventListener("lr-dismiss", () => dismissed++);

  el.text = "";
  await el.updateComplete;
  document.dispatchEvent(
    new KeyboardEvent("keydown", { key: "Escape", bubbles: true })
  );

  expect(dismissed).to.equal(0);
  expect(el.open).to.be.true;
});

it("maintains one roving toolbar stop and moves it from the directly focused action", async () => {
  const el = (await fixture(html`
    <lr-selection-toolbar open text="selected"></lr-selection-toolbar>
  `)) as LyraSelectionToolbar;
  await aTimeout(0);
  const actions = [
    ...el.shadowRoot!.querySelectorAll("lr-button[data-action]"),
  ] as Array<HTMLElement & { updateComplete: Promise<unknown> }>;
  await Promise.all(actions.map((action) => action.updateComplete));
  const controls = actions.map(
    (action) =>
      action.shadowRoot!.querySelector('[part~="base"]') as HTMLButtonElement
  );
  expect(controls.map((control) => control.tabIndex)).to.deep.equal([
    0, -1, -1, -1,
  ]);

  actions[2]!.focus();
  await aTimeout(0);
  controls[2]!.dispatchEvent(
    new KeyboardEvent("keydown", {
      key: "ArrowRight",
      bubbles: true,
      composed: true,
    })
  );
  await aTimeout(0);
  expect(controls.map((control) => control.tabIndex)).to.deep.equal([
    -1, -1, -1, 0,
  ]);
  expect(actions[3]!.shadowRoot!.activeElement?.getAttribute("part")).to.equal(
    "base button"
  );
});

it('preserves external focus moved by a later toolbar key listener', async () => {
  const host = await fixture<HTMLDivElement>(html`
    <div>
      <button type="button">Outside</button>
      <lr-selection-toolbar open text="selected"></lr-selection-toolbar>
    </div>
  `);
  const toolbar = host.querySelector<LyraSelectionToolbar>('lr-selection-toolbar')!;
  const outside = host.querySelector('button')!;
  await toolbar.updateComplete;
  const actions = [...toolbar.shadowRoot!.querySelectorAll<HTMLElement & {
    updateComplete: Promise<unknown>;
  }>('lr-button[data-action]')];
  await Promise.all(actions.map(action => action.updateComplete));
  const first = actions[0]!.shadowRoot!.querySelector<HTMLButtonElement>('button')!;
  const next = actions[1]!.shadowRoot!.querySelector<HTMLButtonElement>('button')!;
  await focusByKeyboard(first);
  toolbar.addEventListener('keydown', () => outside.focus(), { once: true });
  first.dispatchEvent(new KeyboardEvent('keydown', {
    key: 'ArrowRight', bubbles: true, composed: true, cancelable: true,
  }));
  await waitUntil(() => next.tabIndex === 0, 'the navigation updated the roving stop');
  await aTimeout(0);
  expect(document.activeElement === outside).to.equal(true);
});

it("moves real focus to the nearest surviving action when the controlled action list shrinks", async () => {
  const el = (await fixture(html`
    <lr-selection-toolbar open text="selected"></lr-selection-toolbar>
  `)) as LyraSelectionToolbar;
  await aTimeout(0);
  const quote = el.shadowRoot!.querySelector<HTMLElement>(
    '[data-action="quote"]'
  )!;
  quote.focus();

  el.actions = ["ask"];
  await el.updateComplete;
  await aTimeout(0);

  const focused = el.shadowRoot!.activeElement as HTMLElement | null;
  expect(focused?.dataset["action"]).to.equal("ask");
  const controls = [
    ...el.shadowRoot!.querySelectorAll<HTMLElement>("lr-button[data-action]"),
  ].map(
    (button) =>
      button.shadowRoot!.querySelector<HTMLElement>('[part~="base"]')!.tabIndex
  );
  expect(controls).to.deep.equal([0]);
});

it("preserves a focused action by id when controlled actions reorder", async () => {
  const el = (await fixture(html`
    <lr-selection-toolbar open text="selected"></lr-selection-toolbar>
  `)) as LyraSelectionToolbar;
  await aTimeout(0);
  el.shadowRoot!.querySelector<HTMLElement>('[data-action="cite"]')!.focus();

  el.actions = ["cite", "ask"];
  await el.updateComplete;
  await aTimeout(0);

  expect(
    (el.shadowRoot!.activeElement as HTMLElement | null)?.dataset["action"]
  ).to.equal("cite");
});

it("focuses the stable toolbar when the focused final action is removed", async () => {
  const el = (await fixture(html`
    <lr-selection-toolbar
      open
      text="selected"
      .actions=${["ask"]}
    ></lr-selection-toolbar>
  `)) as LyraSelectionToolbar;
  await aTimeout(0);
  el.shadowRoot!.querySelector<HTMLElement>('[data-action="ask"]')!.focus();

  el.actions = [];
  await el.updateComplete;
  await aTimeout(0);

  expect(el.shadowRoot!.activeElement?.getAttribute("part")).to.equal(
    "toolbar"
  );
});

it('releases slotted tabindex leases on close without overwriting the authored baseline', async () => {
  const el = (await fixture(html`
    <lr-selection-toolbar open text="selected" .actions=${[]}>
      <button slot="actions" id="leased-selection-action" tabindex="7">
        Leased action
      </button>
    </lr-selection-toolbar>
  `)) as LyraSelectionToolbar;
  const action = el.querySelector<HTMLButtonElement>('#leased-selection-action')!;
  await waitUntil(() => action.tabIndex === 0);

  el.open = false;
  await el.updateComplete;
  await aTimeout(0);

  expect(action.getAttribute('tabindex')).to.equal('7');
});

it('preserves a consumer takeover of a slotted tabindex lease through close, disconnect, and adoption', async () => {
  const el = (await fixture(html`
    <lr-selection-toolbar open text="selected" .actions=${[]}>
      <button slot="actions" id="taken-selection-action" tabindex="7">Action</button>
    </lr-selection-toolbar>
  `)) as LyraSelectionToolbar;
  const action = el.querySelector<HTMLButtonElement>('#taken-selection-action')!;
  await waitUntil(() => action.tabIndex === 0);

  action.setAttribute('tabindex', '5');
  el.open = false;
  await el.updateComplete;
  expect(action.getAttribute('tabindex')).to.equal('5');

  el.open = true;
  await el.updateComplete;
  await waitUntil(() => action.tabIndex === 0);
  el.remove();
  expect(action.getAttribute('tabindex')).to.equal('5');

  const frame = document.createElement('iframe');
  document.body.append(frame);
  try {
    frame.contentDocument!.body.append(frame.contentDocument!.adoptNode(el));
    await el.updateComplete;
    expect(action.getAttribute('tabindex')).to.equal('5');
  } finally {
    el.remove();
    frame.remove();
  }
});

it('centers retained enlarged selection action hit floors', async () => {
  const el = (await fixture(
    html`<lr-selection-toolbar open text="selected"></lr-selection-toolbar>`,
  )) as LyraSelectionToolbar;
  const action = el.shadowRoot!.querySelector<HTMLElement>('[part~="action"]')!;
  const style = getComputedStyle(action);

  expect(style.alignItems).to.equal('center');
  expect(style.justifyContent).to.equal('center');
  expect(action.getBoundingClientRect().width).to.be.at.least(36);
  expect(action.getBoundingClientRect().height).to.be.at.least(36);
});

it('keeps every placement value finite and intersects the owner viewport for extreme rects in LTR and RTL', async () => {
  const el = (await fixture(
    html`<lr-selection-toolbar open text="selected"></lr-selection-toolbar>`,
  )) as LyraSelectionToolbar;
  const toolbar = el.shadowRoot!.querySelector<HTMLElement>('[part="toolbar"]')!;
  const access = el as unknown as {
    placementGapPx: () => number;
    updateToolbarPosition: () => void;
  };
  const originalPlacementGap = access.placementGapPx;
  access.placementGapPx = () => Number.MAX_VALUE;

  try {
    for (const direction of ['ltr', 'rtl'] as const) {
      for (const magnitude of [Number.MAX_VALUE, -Number.MAX_VALUE]) {
        el.dir = direction;
        el.rect = {
          left: magnitude,
          top: magnitude,
          width: magnitude,
          height: magnitude,
        } as DOMRectReadOnly;
        await el.updateComplete;
        access.updateToolbarPosition();

        for (const name of [
          '--_lr-selection-toolbar-inline-start',
          '--_lr-selection-toolbar-block-start',
          '--_lr-selection-toolbar-inline-shift',
          '--_lr-selection-toolbar-block-shift',
          '--_lr-selection-toolbar-max-inline-size',
          '--_lr-selection-toolbar-max-block-size',
        ]) {
          const value = toolbar.style.getPropertyValue(name);
          expect(value).to.match(/^-?\d+(?:\.\d+)?px$/);
          expect(Number.isFinite(Number.parseFloat(value))).to.be.true;
        }
        const positioned = toolbar.getBoundingClientRect();
        expect(positioned.right).to.be.at.least(0);
        expect(positioned.left).to.be.at.most(window.innerWidth);
        expect(positioned.bottom).to.be.at.least(0);
        expect(positioned.top).to.be.at.most(window.innerHeight);
      }
    }
  } finally {
    access.placementGapPx = originalPlacementGap;
  }
});

it('saturates extreme owner viewport geometry before collision placement in LTR and RTL', async () => {
  const el = (await fixture(
    html`<lr-selection-toolbar open text="selected"></lr-selection-toolbar>`,
  )) as LyraSelectionToolbar;
  const toolbar = el.shadowRoot!.querySelector<HTMLElement>('[part="toolbar"]')!;
  const access = el as unknown as {
    updateToolbarPosition(): void;
    viewportBounds(view: Window): {
      readonly left: number;
      readonly top: number;
      readonly right: number;
      readonly bottom: number;
      readonly layoutWidth: number;
    };
  };
  const innerWidth = Object.getOwnPropertyDescriptor(window, 'innerWidth');
  const innerHeight = Object.getOwnPropertyDescriptor(window, 'innerHeight');
  const originalVisualViewport = Object.getOwnPropertyDescriptor(window, 'visualViewport');
  const styleNames = [
    '--_lr-selection-toolbar-inline-start',
    '--_lr-selection-toolbar-block-start',
    '--_lr-selection-toolbar-inline-shift',
    '--_lr-selection-toolbar-block-shift',
    '--_lr-selection-toolbar-max-inline-size',
    '--_lr-selection-toolbar-max-block-size',
  ];

  try {
    for (const magnitude of [Number.MAX_VALUE, -Number.MAX_VALUE]) {
      Object.defineProperty(window, 'innerWidth', {
        configurable: true,
        value: magnitude,
      });
      Object.defineProperty(window, 'innerHeight', {
        configurable: true,
        value: magnitude,
      });
      Object.defineProperty(window, 'visualViewport', {
        configurable: true,
        value: visualViewportStub(magnitude),
      });

      for (const direction of ['ltr', 'rtl'] as const) {
        el.dir = direction;
        el.rect = {
          left: magnitude,
          top: magnitude,
          width: magnitude,
          height: magnitude,
        } as DOMRectReadOnly;
        await el.updateComplete;
        access.updateToolbarPosition();

        const bounds = access.viewportBounds(window);
        expect(Number.isFinite(bounds.left)).to.be.true;
        expect(Number.isFinite(bounds.top)).to.be.true;
        expect(Number.isFinite(bounds.right)).to.be.true;
        expect(Number.isFinite(bounds.bottom)).to.be.true;
        expect(Number.isFinite(bounds.layoutWidth)).to.be.true;

        for (const name of styleNames) {
          const value = toolbar.style.getPropertyValue(name);
          expect(value.endsWith('px')).to.be.true;
          expect(Number.isFinite(Number.parseFloat(value))).to.be.true;
        }

        const inlineStart = Number.parseFloat(
          toolbar.style.getPropertyValue('--_lr-selection-toolbar-inline-start'),
        );
        const blockStart = Number.parseFloat(
          toolbar.style.getPropertyValue('--_lr-selection-toolbar-block-start'),
        );
        const inlineShift = Number.parseFloat(
          toolbar.style.getPropertyValue('--_lr-selection-toolbar-inline-shift'),
        );
        const blockShift = Number.parseFloat(
          toolbar.style.getPropertyValue('--_lr-selection-toolbar-block-shift'),
        );
        const physicalInline =
          direction === 'rtl' ? bounds.layoutWidth - inlineStart : inlineStart;
        const left = physicalInline - toolbar.offsetWidth / 2 + inlineShift;
        const top = blockStart - toolbar.offsetHeight + blockShift;

        expect(left <= bounds.right && left + toolbar.offsetWidth >= bounds.left).to.be.true;
        expect(top <= bounds.bottom && top + toolbar.offsetHeight >= bounds.top).to.be.true;
      }
    }
  } finally {
    if (innerWidth) Object.defineProperty(window, 'innerWidth', innerWidth);
    else Reflect.deleteProperty(window, 'innerWidth');
    if (innerHeight) Object.defineProperty(window, 'innerHeight', innerHeight);
    else Reflect.deleteProperty(window, 'innerHeight');
    if (originalVisualViewport) {
      Object.defineProperty(window, 'visualViewport', originalVisualViewport);
    }
    else Reflect.deleteProperty(window, 'visualViewport');
  }
});

it("does not steal a newer external focus destination while actions shrink", async () => {
  const wrapper = await fixture(html`
    <div>
      <button id="outside-selection-toolbar">Outside</button>
      <lr-selection-toolbar open text="selected"></lr-selection-toolbar>
    </div>
  `);
  const el = wrapper.querySelector(
    "lr-selection-toolbar"
  ) as LyraSelectionToolbar;
  await aTimeout(0);
  el.shadowRoot!.querySelector<HTMLElement>('[data-action="quote"]')!.focus();

  el.actions = ["ask"];
  wrapper.querySelector<HTMLElement>("#outside-selection-toolbar")!.focus();
  await el.updateComplete;
  await aTimeout(0);

  expect(el.ownerDocument.activeElement?.id).to.equal(
    "outside-selection-toolbar"
  );
});

it("contains native focus and blur events relayed by a composed action button without silencing the button itself or the roving-focus bookkeeping", async () => {
  const wrapper = await fixture(html`<div>
    <lr-selection-toolbar open text="selected"></lr-selection-toolbar>
  </div>`);
  const el = wrapper.querySelector(
    "lr-selection-toolbar"
  ) as LyraSelectionToolbar;
  await aTimeout(0);
  const quote = el.shadowRoot!.querySelector<
    HTMLElement & { focus(): void; blur(): void }
  >('[data-action="quote"]')!;

  let childFocuses = 0;
  let childBlurs = 0;
  let leakedFocuses = 0;
  let leakedBlurs = 0;
  quote.addEventListener("focus", () => childFocuses++);
  quote.addEventListener("blur", () => childBlurs++);
  wrapper.addEventListener("focus", () => leakedFocuses++);
  wrapper.addEventListener("blur", () => leakedBlurs++);

  quote.focus();
  await aTimeout(0);
  // The existing focusin-driven roving-focus bookkeeping must still see the move (a different
  // event type from the focus/blur containment this test is verifying).
  expect(el.shadowRoot!.activeElement?.getAttribute("data-action")).to.equal(
    "quote"
  );
  quote.blur();

  expect(childFocuses, "the action's own focus listener still fires").to.equal(
    1
  );
  expect(childBlurs, "the action's own blur listener still fires").to.equal(1);
  expect(leakedFocuses, "no focus leaked past the host").to.equal(0);
  expect(leakedBlurs, "no blur leaked past the host").to.equal(0);
});

it("restarts positioning after a disconnect/reconnect while open", async () => {
  const rect = new DOMRect(20, 30, 100, 20);
  const el = (await fixture(html`<lr-selection-toolbar
    open
    text="selected"
    .rect=${rect}
  ></lr-selection-toolbar>`)) as LyraSelectionToolbar;
  const toolbar = el.shadowRoot!.querySelector(
    '[part="toolbar"]'
  ) as HTMLElement;
  await waitUntil(() => toolbar.hasAttribute("data-positioned"));

  // Simulate a same-instance reparent (e.g. drag-and-drop), which fires
  // disconnectedCallback then connectedCallback synchronously with no Lit
  // update in between -- `updated()`'s `changed.has('open')` branch never
  // reruns to notice `open` is still true.
  const parent = el.parentElement!;
  el.remove();
  parent.append(el);

  // Clear the previously stamped position so a stale value can't pass this
  // assertion by accident -- only a live resize-listener re-running
  // updateToolbarPosition() can restore it.
  toolbar.removeAttribute("data-positioned");
  toolbar.style.removeProperty("--_lr-selection-toolbar-inline-start");
  toolbar.style.removeProperty("--_lr-selection-toolbar-block-start");

  window.dispatchEvent(new Event("resize"));
  await waitUntil(() => toolbar.hasAttribute("data-positioned"));

  expect(
    toolbar.style.getPropertyValue("--_lr-selection-toolbar-inline-start")
  ).to.equal("70px");
  expect(
    toolbar.style.getPropertyValue("--_lr-selection-toolbar-block-start")
  ).to.equal("30px");
});

it("replaces an inactive overlay handle after a settled detach so Escape still dismisses on reconnect", async () => {
  const el = (await fixture(html`
    <lr-selection-toolbar open text="selected"></lr-selection-toolbar>
  `)) as LyraSelectionToolbar;
  const parent = el.parentElement!;
  el.remove();
  await aTimeout(0);
  parent.append(el);
  await el.updateComplete;

  let dismissals = 0;
  el.addEventListener("lr-dismiss", () => dismissals++);
  document.dispatchEvent(
    new KeyboardEvent("keydown", { key: "Escape", bubbles: true })
  );
  await el.updateComplete;

  expect(el.open).to.be.false;
  expect(dismissals).to.equal(1);
});

it("does not re-arm its former document during a detached update and reconnects to its new owner", async () => {
  const frame = document.createElement("iframe");
  document.body.append(frame);
  try {
    const frameDocument = frame.contentDocument!;
    const frameWindow = frame.contentWindow!;
    const el = (await fixture(html`
      <lr-selection-toolbar open text="selected"></lr-selection-toolbar>
    `)) as LyraSelectionToolbar;
    let dismissals = 0;
    el.addEventListener("lr-dismiss", () => dismissals++);

    el.remove();
    el.text = "changed while detached";
    await el.updateComplete;

    document.dispatchEvent(
      new KeyboardEvent("keydown", { key: "Escape", bubbles: true })
    );
    expect(el.open).to.be.true;
    expect(dismissals).to.equal(0);

    frameDocument.body.append(frameDocument.adoptNode(el));
    await el.updateComplete;
    document.dispatchEvent(
      new KeyboardEvent("keydown", { key: "Escape", bubbles: true })
    );
    expect(el.open).to.be.true;
    expect(dismissals).to.equal(0);

    frameDocument.dispatchEvent(
      new frameWindow.KeyboardEvent("keydown", { key: "Escape", bubbles: true })
    );
    await el.updateComplete;
    expect(el.open).to.be.false;
    expect(dismissals).to.equal(1);
  } finally {
    frame.remove();
  }
});

it("snapshots selection detail before awaiting clipboard writes", async () => {
  const originalWriteText = navigator.clipboard.writeText;
  let release: (() => void) | undefined;
  navigator.clipboard.writeText = () =>
    new Promise<void>((resolve) => {
      release = resolve;
    });
  try {
    const oldAnchor = { kind: "text-quote" as const, quote: "old text" };
    const el = (await fixture(html`
      <lr-selection-toolbar
        open
        text="old text"
        .anchor=${oldAnchor}
      ></lr-selection-toolbar>
    `)) as LyraSelectionToolbar;
    const activated = oneEvent(el, "lr-selection-action");
    const copied = oneEvent(el, "lr-copy");
    let copies = 0;
    el.addEventListener("lr-copy", () => copies++);
    (
      el.shadowRoot!.querySelector('[data-action="copy"]') as HTMLElement
    ).click();
    await waitUntil(() => release !== undefined);
    expect(copies).to.equal(0);
    el.text = "new text";
    el.anchor = { kind: "text-quote", quote: "new text" };
    release!();

    const copyEvent = await copied;
    const event = (await activated) as CustomEvent<SelectionActionDetail>;
    expect(copyEvent.detail).to.deep.equal({ ok: true, text: "old text" });
    expect(Object.isFrozen(copyEvent.detail)).to.be.true;
    expect(event.detail.text).to.equal("old text");
    expect(event.detail.anchor).to.deep.equal(oldAnchor);
  } finally {
    navigator.clipboard.writeText = originalWriteText;
  }
});

it("shows a localized failure and emits the full denied clipboard outcome without an action", async () => {
  const originalClipboard = Object.getOwnPropertyDescriptor(
    navigator,
    "clipboard"
  );
  const rejection = new DOMException(
    "private platform detail",
    "NotAllowedError"
  );
  Object.defineProperty(navigator, "clipboard", {
    configurable: true,
    value: { writeText: () => Promise.reject(rejection) },
  });
  try {
    const el = (await fixture(html`
      <lr-selection-toolbar
        open
        text="selected"
        .strings=${{ copyFailed: "Échec de la copie" }}
      ></lr-selection-toolbar>
    `)) as LyraSelectionToolbar;
    let actions = 0;
    let copies = 0;
    el.addEventListener("lr-selection-action", () => actions++);
    el.addEventListener("lr-copy", () => copies++);
    const genericError = oneEvent(el, "lr-error");
    const detailedError = oneEvent(el, "lr-copy-error");
    (
      el.shadowRoot!.querySelector('[data-action="copy"]') as HTMLElement
    ).click();

    await genericError;
    const event = await detailedError;
    await el.updateComplete;
    expect(event.detail).to.deep.equal({
      ok: false,
      text: "selected",
      reason: "denied",
      error: rejection,
    });
    expect(Object.isFrozen(event.detail)).to.be.true;
    expect(actions).to.equal(0);
    expect(copies).to.equal(0);
    expect(
      el.shadowRoot!.querySelector('[data-action="copy"]')!.textContent?.trim()
    ).to.equal("Échec de la copie");

    el.text = "new selection";
    await el.updateComplete;
    expect(
      el.shadowRoot!.querySelector('[data-action="copy"]')!.textContent?.trim()
    ).to.equal("Copy");

    const secondFailure = oneEvent(el, "lr-copy-error");
    (
      el.shadowRoot!.querySelector('[data-action="copy"]') as HTMLElement
    ).click();
    await secondFailure;
    await el.updateComplete;
    el.open = false;
    await el.updateComplete;
    el.open = true;
    await el.updateComplete;
    expect(
      el.shadowRoot!.querySelector('[data-action="copy"]')!.textContent?.trim()
    ).to.equal("Copy");
  } finally {
    if (originalClipboard)
      Object.defineProperty(navigator, "clipboard", originalClipboard);
    else Reflect.deleteProperty(navigator, "clipboard");
  }
});

it("announces a copy failure through the shared live region, not just the button label", async () => {
  const originalClipboard = Object.getOwnPropertyDescriptor(
    navigator,
    "clipboard"
  );
  const rejection = new DOMException(
    "private platform detail",
    "NotAllowedError"
  );
  Object.defineProperty(navigator, "clipboard", {
    configurable: true,
    value: { writeText: () => Promise.reject(rejection) },
  });
  try {
    const el = (await fixture(html`
      <lr-selection-toolbar open text="selected"></lr-selection-toolbar>
    `)) as LyraSelectionToolbar;
    const detailedError = oneEvent(el, "lr-copy-error");
    (
      el.shadowRoot!.querySelector('[data-action="copy"]') as HTMLElement
    ).click();
    await detailedError;
    await el.updateComplete;
    const sink = document.querySelector(
      `[${ANNOUNCEMENT_SINK_ATTRIBUTE}="assertive"]`
    );
    expect(sink, "an assertive announcement sink is mounted").to.exist;
    expect(sink!.textContent).to.contain("Copy failed");
  } finally {
    if (originalClipboard)
      Object.defineProperty(navigator, "clipboard", originalClipboard);
    else Reflect.deleteProperty(navigator, "clipboard");
  }
});

it("classifies an unavailable clipboard without reporting false copy success", async () => {
  const originalClipboard = Object.getOwnPropertyDescriptor(
    navigator,
    "clipboard"
  );
  Object.defineProperty(navigator, "clipboard", {
    configurable: true,
    value: undefined,
  });
  try {
    const el = (await fixture(html`
      <lr-selection-toolbar open text="selected"></lr-selection-toolbar>
    `)) as LyraSelectionToolbar;
    let actions = 0;
    let copies = 0;
    el.addEventListener("lr-selection-action", () => actions++);
    el.addEventListener("lr-copy", () => copies++);
    const failed = oneEvent(el, "lr-copy-error");
    (
      el.shadowRoot!.querySelector('[data-action="copy"]') as HTMLElement
    ).click();

    const event = await failed;
    expect(event.detail).to.deep.include({
      ok: false,
      text: "selected",
      reason: "unsupported",
    });
    expect(actions).to.equal(0);
    expect(copies).to.equal(0);
  } finally {
    if (originalClipboard)
      Object.defineProperty(navigator, "clipboard", originalClipboard);
    else Reflect.deleteProperty(navigator, "clipboard");
  }
});

it("uses owner-window geometry and observers, and retires an adopted positioning callback", async () => {
  interface ObserverRecord {
    callback: ResizeObserverCallback;
    observed: Element[];
    disconnects: number;
  }

  const recordsFor = (records: ObserverRecord[]): typeof ResizeObserver =>
    class implements ResizeObserver {
      private readonly record: ObserverRecord;

      constructor(callback: ResizeObserverCallback) {
        this.record = { callback, observed: [], disconnects: 0 };
        records.push(this.record);
      }

      observe(target: Element): void {
        this.record.observed.push(target);
      }

      unobserve(): void {}

      disconnect(): void {
        this.record.disconnects++;
      }
    };

  const frame = document.createElement("iframe");
  document.body.append(frame);
  const frameDocument = frame.contentDocument!;
  const frameWindow = frame.contentWindow!;
  const mainObserver = Object.getOwnPropertyDescriptor(
    window,
    "ResizeObserver"
  );
  const frameObserver = Object.getOwnPropertyDescriptor(
    frameWindow,
    "ResizeObserver"
  );
  const frameInnerWidth = Object.getOwnPropertyDescriptor(
    frameWindow,
    "innerWidth"
  );
  const frameVisualViewport = Object.getOwnPropertyDescriptor(
    frameWindow,
    "visualViewport"
  );
  const mainRecords: ObserverRecord[] = [];
  const frameRecords: ObserverRecord[] = [];
  Object.defineProperty(window, "ResizeObserver", {
    configurable: true,
    value: recordsFor(mainRecords),
  });
  Object.defineProperty(frameWindow, "ResizeObserver", {
    configurable: true,
    value: recordsFor(frameRecords),
  });
  Object.defineProperty(frameWindow, "innerWidth", {
    configurable: true,
    value: 420,
  });
  Object.defineProperty(frameWindow, "visualViewport", {
    configurable: true,
    value: undefined,
  });
  const el = (await fixture(html`
    <lr-selection-toolbar open text="selected"></lr-selection-toolbar>
  `)) as LyraSelectionToolbar;
  mainRecords.length = 0;

  try {
    frameDocument.body.append(frameDocument.adoptNode(el));
    // Force a re-render after adoption without creating fresh child custom elements in the
    // destination document (constructed stylesheets intentionally remain document-scoped).
    el.requestUpdate();
    await el.updateComplete;
    const toolbar = el.shadowRoot!.querySelector(
      '[part="toolbar"]'
    ) as HTMLElement;
    // Each built-in action is a real <lr-button>, which arms its own owner-window
    // ResizeObserver for live icon-only detection (see button.class.ts's
    // armIconOnlyResizeObserver()) and re-arms it on every reconnect -- including the
    // reconnect this adoption cascades onto every shadow-included descendant, not just the
    // toolbar host. That is correct, independent button behavior, not a toolbar leak, so
    // Count the positioner and stationary-glass size observers of the toolbar surface rather than
    // the window's raw construction count (mirrors the "attribute each call to a caller"
    // rule for a shared-global spy).
    const ownToolbarRecords = (records: ObserverRecord[]): ObserverRecord[] =>
      records.filter((record) => record.observed.includes(toolbar));

    expect(
      toolbar.style.getPropertyValue("--_lr-selection-toolbar-inline-start")
    ).to.equal("210px");
    expect(mainRecords.length).to.equal(0);
    const frameToolbarRecords = ownToolbarRecords(frameRecords);
    expect(frameToolbarRecords.length).to.equal(2);
    expect(frameToolbarRecords[0]!.observed.length).to.equal(1);
    expect(frameToolbarRecords[0]!.observed[0] === toolbar).to.be.true;

    document.body.append(document.adoptNode(el));
    await el.updateComplete;
    expect(frameToolbarRecords.every(record => record.disconnects === 1)).to.equal(true);
    const mainToolbarRecords = ownToolbarRecords(mainRecords);
    expect(mainToolbarRecords.length).to.equal(2);

    toolbar.removeAttribute("data-positioned");
    toolbar.style.removeProperty("--_lr-selection-toolbar-inline-start");
    for (const record of frameToolbarRecords) record.callback([], {} as ResizeObserver);
    await new Promise<void>((resolve) =>
      frameWindow.requestAnimationFrame(() => resolve())
    );
    expect(toolbar.hasAttribute("data-positioned")).to.be.false;
    expect(
      toolbar.style.getPropertyValue("--_lr-selection-toolbar-inline-start")
    ).to.equal("");

    for (const record of mainToolbarRecords) record.callback([], {} as ResizeObserver);
    await new Promise<void>((resolve) =>
      window.requestAnimationFrame(() => resolve())
    );
    expect(toolbar.hasAttribute("data-positioned")).to.be.true;
  } finally {
    el.remove();
    if (mainObserver)
      Object.defineProperty(window, "ResizeObserver", mainObserver);
    else Reflect.deleteProperty(window, "ResizeObserver");
    if (frameObserver)
      Object.defineProperty(frameWindow, "ResizeObserver", frameObserver);
    else Reflect.deleteProperty(frameWindow, "ResizeObserver");
    if (frameInnerWidth)
      Object.defineProperty(frameWindow, "innerWidth", frameInnerWidth);
    else Reflect.deleteProperty(frameWindow, "innerWidth");
    if (frameVisualViewport)
      Object.defineProperty(frameWindow, "visualViewport", frameVisualViewport);
    else Reflect.deleteProperty(frameWindow, "visualViewport");
    frame.remove();
  }
});

it("never lets a non-finite rect reach the toolbar coordinates (CSS injection/NaN hardening)", async () => {
  const el = (await fixture(
    html`<lr-selection-toolbar open text="selected"></lr-selection-toolbar>`
  )) as LyraSelectionToolbar;
  // `rect` is typed `DOMRectReadOnly`, but a caller passing a plain object (or a Range computed
  // over a collapsed/detached selection) can hand this a non-finite value at runtime; TS cannot
  // enforce the type across the property boundary.
  el.rect = {
    left: NaN,
    top: Infinity,
    width: -Infinity,
    height: 0,
    bottom: NaN,
  } as unknown as DOMRectReadOnly;
  await el.updateComplete;
  const toolbar = el.shadowRoot!.querySelector('[part="toolbar"]') as HTMLElement;
  expect(toolbar.style.getPropertyValue("--_lr-selection-toolbar-inline-start")).to.match(
    /^-?\d+(\.\d+)?px$/
  );
  expect(toolbar.style.getPropertyValue("--_lr-selection-toolbar-block-start")).to.match(
    /^-?\d+(\.\d+)?px$/
  );
});

it("renders ownerless without consulting ambient viewport geometry", async () => {
  const inertDocument =
    document.implementation.createHTMLDocument("ownerless toolbar");
  const innerWidth = Object.getOwnPropertyDescriptor(window, "innerWidth");
  const el = (await fixture(html`
    <lr-selection-toolbar open text="selected"></lr-selection-toolbar>
  `)) as LyraSelectionToolbar;

  try {
    el.remove();
    inertDocument.adoptNode(el);
    Object.defineProperty(window, "innerWidth", {
      configurable: true,
      get(): never {
        throw new Error("ambient viewport consulted");
      },
    });
    el.requestUpdate();
    await el.updateComplete;
  } finally {
    if (innerWidth) Object.defineProperty(window, "innerWidth", innerWidth);
    else Reflect.deleteProperty(window, "innerWidth");
    el.remove();
  }
});

it("uses the current owner clipboard and suppresses adopted or ownerless async completions", async () => {
  const frame = document.createElement("iframe");
  document.body.append(frame);
  const frameDocument = frame.contentDocument!;
  const frameWindow = frame.contentWindow!;
  const mainClipboard = Object.getOwnPropertyDescriptor(navigator, "clipboard");
  const frameClipboard = Object.getOwnPropertyDescriptor(
    frameWindow.navigator,
    "clipboard"
  );
  let rejectWrite!: (reason: unknown) => void;
  const pending = new Promise<void>((_resolve, reject) => {
    rejectWrite = reject;
  });
  let mainWrites = 0;
  let frameWrites = 0;
  Object.defineProperty(navigator, "clipboard", {
    configurable: true,
    value: {
      writeText: () => {
        mainWrites++;
        return pending;
      },
    },
  });
  Object.defineProperty(frameWindow.navigator, "clipboard", {
    configurable: true,
    value: {
      writeText: () => {
        frameWrites++;
        return pending;
      },
    },
  });
  const el = (await fixture(html`
    <lr-selection-toolbar open text="selected"></lr-selection-toolbar>
  `)) as LyraSelectionToolbar;
  let actions = 0;
  let errors = 0;
  el.addEventListener("lr-selection-action", () => actions++);
  el.addEventListener("lr-copy-error", () => errors++);

  try {
    frameDocument.body.append(frameDocument.adoptNode(el));
    await el.updateComplete;
    const copy = el.shadowRoot!.querySelector(
      '[data-action="copy"]'
    ) as HTMLElement;
    copy.click();
    await Promise.resolve();

    document.body.append(document.adoptNode(el));
    rejectWrite(new frameWindow.DOMException("Denied", "NotAllowedError"));
    await Promise.resolve();
    await Promise.resolve();
    expect(frameWrites).to.equal(1);
    expect(mainWrites).to.equal(0);
    expect(actions).to.equal(0);
    expect(errors).to.equal(0);

    const inertDocument =
      document.implementation.createHTMLDocument("ownerless toolbar");
    el.remove();
    inertDocument.adoptNode(el);
    copy.click();
    await Promise.resolve();
    await Promise.resolve();
    expect(mainWrites).to.equal(0);
  } finally {
    el.remove();
    if (mainClipboard)
      Object.defineProperty(navigator, "clipboard", mainClipboard);
    else Reflect.deleteProperty(navigator, "clipboard");
    if (frameClipboard)
      Object.defineProperty(frameWindow.navigator, "clipboard", frameClipboard);
    else Reflect.deleteProperty(frameWindow.navigator, "clipboard");
    frame.remove();
  }
});

it("does not mutate or focus stale roving buttons after adoption", async () => {
  const frame = document.createElement("iframe");
  document.body.append(frame);
  const frameDocument = frame.contentDocument!;
  const el = (await fixture(html`
    <lr-selection-toolbar open text="selected"></lr-selection-toolbar>
  `)) as LyraSelectionToolbar;
  await aTimeout(0);
  const actions = [
    ...el.shadowRoot!.querySelectorAll("lr-button[data-action]"),
  ] as Array<HTMLElement & { updateComplete: Promise<unknown> }>;
  await Promise.all(actions.map((action) => action.updateComplete));
  const controls = actions.map(
    (action) =>
      action.shadowRoot!.querySelector('[part~="base"]') as HTMLButtonElement
  );
  let release!: () => void;
  const pending = new Promise<void>((resolve) => {
    release = resolve;
  });
  actions.forEach((action) => {
    Object.defineProperty(action, "updateComplete", {
      configurable: true,
      value: pending,
    });
  });
  let focusCalls = 0;
  actions[1]!.focus = () => {
    focusCalls++;
  };

  try {
    const toolbar = el.shadowRoot!.querySelector(
      '[part="toolbar"]'
    ) as HTMLElement;
    toolbar.dispatchEvent(
      new KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true })
    );
    frameDocument.body.append(frameDocument.adoptNode(el));
    release();
    await Promise.resolve();
    await Promise.resolve();

    expect(controls.map((control) => control.tabIndex)).to.deep.equal([
      0, 0, 0, 0,
    ]);
    expect(focusCalls).to.equal(0);
  } finally {
    el.remove();
    frame.remove();
  }
});

it("renders an actions slot so a consumer can add a fifth action beyond the four built-ins", async () => {
  const el = (await fixture(html`
    <lr-selection-toolbar open text="selected">
      <button slot="actions" id="translate" type="button">Translate</button>
    </lr-selection-toolbar>
  `)) as LyraSelectionToolbar;
  await aTimeout(0);

  const slot = el.shadowRoot!.querySelector<HTMLSlotElement>(
    'slot[name="actions"]'
  );
  expect(slot === null, "the toolbar renders an actions slot").to.equal(false);
  const extra = el.querySelector<HTMLButtonElement>("#translate")!;
  expect(slot!.assignedElements({ flatten: true }).includes(extra)).to.equal(
    true
  );
  // It has to sit inside the role="toolbar" element, or it is not part of the toolbar at all.
  expect(slot!.closest('[part="toolbar"]') === null).to.equal(false);
  // ...and after the built-ins, so the shipped four keep their documented order.
  const toolbarChildren = [
    ...el.shadowRoot!.querySelector('[part="toolbar"]')!.children,
  ];
  expect(toolbarChildren.indexOf(slot!)).to.equal(toolbarChildren.length - 1);
});

it("includes a slotted action in the toolbar roving-tabindex group and its keyboard navigation", async () => {
  const el = (await fixture(html`
    <lr-selection-toolbar open text="selected">
      <button slot="actions" id="translate" type="button">Translate</button>
    </lr-selection-toolbar>
  `)) as LyraSelectionToolbar;
  await aTimeout(0);
  const actions = [
    ...el.shadowRoot!.querySelectorAll("lr-button[data-action]"),
  ] as Array<HTMLElement & { updateComplete: Promise<unknown> }>;
  await Promise.all(actions.map((action) => action.updateComplete));
  const extra = el.querySelector<HTMLButtonElement>("#translate")!;

  const stops = (): number[] => [
    ...actions.map(
      (action) =>
        (action.shadowRoot!.querySelector('[part~="base"]') as HTMLElement)
          .tabIndex
    ),
    extra.tabIndex,
  ];
  expect(stops(), "exactly one tab stop, on the first action").to.deep.equal([
    0, -1, -1, -1, -1,
  ]);

  const toolbar = el.shadowRoot!.querySelector(
    '[part="toolbar"]'
  ) as HTMLElement;
  toolbar.dispatchEvent(
    new KeyboardEvent("keydown", { key: "End", bubbles: true, composed: true })
  );
  await aTimeout(0);
  expect(
    stops(),
    "End lands on the slotted action, now the last stop"
  ).to.deep.equal([-1, -1, -1, -1, 0]);
  expect(el.ownerDocument.activeElement === extra).to.equal(true);
});

it("uses each real action inside a slotted wrapper as a separate roving stop", async () => {
  const el = (await fixture(html`
    <lr-selection-toolbar open text="selected">
      <div slot="actions" id="extra-action-wrapper">
        <button id="translate" type="button">Translate</button>
        <button id="define" type="button">Define</button>
      </div>
    </lr-selection-toolbar>
  `)) as LyraSelectionToolbar;
  await aTimeout(0);
  const toolbar =
    el.shadowRoot!.querySelector<HTMLElement>('[part="toolbar"]')!;
  const translate = el.querySelector<HTMLButtonElement>("#translate")!;
  const define = el.querySelector<HTMLButtonElement>("#define")!;

  toolbar.dispatchEvent(
    new KeyboardEvent("keydown", { key: "End", bubbles: true, composed: true })
  );
  await aTimeout(0);
  expect(el.ownerDocument.activeElement === define).to.equal(true);
  expect([translate.tabIndex, define.tabIndex]).to.deep.equal([-1, 0]);

  define.dispatchEvent(
    new KeyboardEvent("keydown", {
      key: "ArrowRight",
      bubbles: true,
      composed: true,
    })
  );
  await aTimeout(0);
  const firstBuiltIn = el.shadowRoot!.querySelector<HTMLElement>(
    'lr-button[data-action="ask"]'
  )!;
  expect(firstBuiltIn.shadowRoot!.activeElement?.localName).to.equal("button");
});

it("does not turn a decorative slotted root into a toolbar action merely because it can be focused", async () => {
  const el = (await fixture(html`
    <lr-selection-toolbar open text="selected">
      <span slot="actions" id="selection-decoration">Decoration</span>
      <span slot="actions" aria-hidden=" TRUE ">
        <button id="hidden-selection-action">Hidden</button>
      </span>
      <button slot="actions" id="visible-selection-action">Visible</button>
    </lr-selection-toolbar>
  `)) as LyraSelectionToolbar;
  await aTimeout(0);
  const access = el as unknown as { actionButtons(): HTMLElement[] };

  expect(
    access
      .actionButtons()
      .map((stop) => stop.id)
      .filter(Boolean)
  ).to.deep.equal(["visible-selection-action"]);
});

it("live-reconciles slotted action availability and clears stale roving stops", async () => {
  const el = (await fixture(html`
    <lr-selection-toolbar open text="selected" .actions=${[]}>
      <button slot="actions" id="first-live-selection-action">First</button>
      <button slot="actions" id="second-live-selection-action">Second</button>
      <span slot="actions" id="promoted-live-selection-action">Promoted</span>
    </lr-selection-toolbar>
  `)) as LyraSelectionToolbar;
  const first = el.querySelector<HTMLButtonElement>(
    "#first-live-selection-action"
  )!;
  const second = el.querySelector<HTMLButtonElement>(
    "#second-live-selection-action"
  )!;
  const promoted = el.querySelector<HTMLElement>(
    "#promoted-live-selection-action"
  )!;
  const access = el as unknown as { actionButtons(): HTMLElement[] };
  await waitUntil(() => first.tabIndex === 0);

  first.disabled = true;
  await waitUntil(() => second.tabIndex === 0);
  expect(first.getAttribute('tabindex')).to.equal(null);
  second.setAttribute("aria-disabled", "true");
  await waitUntil(() => second.getAttribute('tabindex') === null);
  expect(access.actionButtons()).to.have.lengthOf(0);
  expect(second.getAttribute('tabindex')).to.equal(null);

  first.disabled = false;
  second.removeAttribute("aria-disabled");
  await waitUntil(() => first.tabIndex === 0);
  first.hidden = true;
  await waitUntil(() => second.tabIndex === 0);
  second.inert = true;
  await waitUntil(() => second.getAttribute('tabindex') === null);
  expect(access.actionButtons()).to.have.lengthOf(0);
  expect(second.getAttribute('tabindex')).to.equal(null);

  promoted.setAttribute("tabindex", "-1");
  await waitUntil(() => promoted.tabIndex === 0);
  expect(access.actionButtons().includes(promoted)).to.equal(true);
  promoted.removeAttribute("tabindex");
  await waitUntil(() => !access.actionButtons().includes(promoted));
  expect(promoted.tabIndex).to.equal(-1);
});

it("drops a role-only slotted action when its authored actionability is removed", async () => {
  const el = (await fixture(html`
    <lr-selection-toolbar open text="selected" .actions=${[]}>
      <span slot="actions" id="role-only-selection-action" role="button"
        >Role action</span
      >
      <button slot="actions" id="native-selection-fallback">
        Native fallback
      </button>
    </lr-selection-toolbar>
  `)) as LyraSelectionToolbar;
  const roleAction = el.querySelector<HTMLElement>(
    "#role-only-selection-action"
  )!;
  const fallback = el.querySelector<HTMLButtonElement>(
    "#native-selection-fallback"
  )!;
  const access = el as unknown as { actionButtons(): HTMLElement[] };
  await waitUntil(() => roleAction.tabIndex === 0);

  roleAction.removeAttribute("role");
  await waitUntil(() => fallback.tabIndex === 0);

  expect(roleAction.tabIndex).to.equal(-1);
  expect(access.actionButtons().map((stop) => stop.id)).to.deep.equal([
    "native-selection-fallback",
  ]);
});

it("repairs focused slotted action removal to the nearest survivor, then the toolbar", async () => {
  const el = (await fixture(html`
    <lr-selection-toolbar open text="selected" .actions=${[]}>
      <button slot="actions" id="removed-live-selection-action">Removed</button>
      <button slot="actions" id="surviving-live-selection-action">
        Survivor
      </button>
    </lr-selection-toolbar>
  `)) as LyraSelectionToolbar;
  const removed = el.querySelector<HTMLButtonElement>(
    "#removed-live-selection-action"
  )!;
  const survivor = el.querySelector<HTMLButtonElement>(
    "#surviving-live-selection-action"
  )!;
  const toolbar =
    el.shadowRoot!.querySelector<HTMLElement>('[part="toolbar"]')!;
  await waitUntil(() => removed.tabIndex === 0);

  removed.focus();
  removed.remove();
  await waitUntil(() => el.ownerDocument.activeElement === survivor);
  expect(survivor.tabIndex).to.equal(0);

  survivor.setAttribute("inert", "");
  await waitUntil(() => el.shadowRoot!.activeElement === toolbar);
  expect(survivor.getAttribute('tabindex')).to.equal(null);
});

it("does not steal newer external focus during live slotted-action repair", async () => {
  const wrapper = await fixture(html`
    <div>
      <lr-selection-toolbar open text="selected" .actions=${[]}>
        <button slot="actions" id="invalidated-selection-action">Action</button>
      </lr-selection-toolbar>
      <button id="outside-selection-toolbar-live">Outside</button>
    </div>
  `);
  const el = wrapper.querySelector(
    "lr-selection-toolbar"
  ) as LyraSelectionToolbar;
  const action = wrapper.querySelector<HTMLButtonElement>(
    "#invalidated-selection-action"
  )!;
  const outside = wrapper.querySelector<HTMLButtonElement>(
    "#outside-selection-toolbar-live"
  )!;
  await waitUntil(() => action.tabIndex === 0);

  action.focus();
  action.setAttribute("aria-disabled", "true");
  outside.focus();
  await aTimeout(0);
  await aTimeout(0);

  expect(el.ownerDocument.activeElement === outside).to.equal(true);
});

it("manages built-in actions without relying on their private part name", async () => {
  const el = (await fixture(html`
    <lr-selection-toolbar open text="selected"></lr-selection-toolbar>
  `)) as LyraSelectionToolbar;
  await aTimeout(0);
  const hosts = [
    ...el.shadowRoot!.querySelectorAll("lr-button[data-action]"),
  ] as Array<HTMLElement & { updateComplete: Promise<unknown> }>;
  await Promise.all(hosts.map((host) => host.updateComplete));
  const controls = hosts.map(
    (host) => host.shadowRoot!.querySelector<HTMLButtonElement>("button")!
  );
  controls.forEach((control) => control.removeAttribute("part"));
  const access = el as unknown as {
    syncRovingStops(index: number): Promise<HTMLElement | undefined>;
  };

  const target = await access.syncRovingStops(2);
  expect(target === controls[2]).to.equal(true);
  expect(controls.map((control) => control.tabIndex)).to.deep.equal([
    -1, -1, 0, -1,
  ]);
});

it("rebinds live slotted-action observation to the current realm after adoption", async () => {
  const el = (await fixture(html`
    <lr-selection-toolbar open text="selected" .actions=${[]}>
      <button slot="actions" id="adopted-first-selection-action">First</button>
      <button slot="actions" id="adopted-second-selection-action">
        Second
      </button>
    </lr-selection-toolbar>
  `)) as LyraSelectionToolbar;
  const first = el.querySelector<HTMLButtonElement>(
    "#adopted-first-selection-action"
  )!;
  const second = el.querySelector<HTMLButtonElement>(
    "#adopted-second-selection-action"
  )!;
  await waitUntil(() => first.tabIndex === 0);
  const iframe = document.createElement("iframe");
  document.body.append(iframe);
  const frameWindow = iframe.contentWindow!;
  const NativeObserver = frameWindow.MutationObserver;
  let observerConstructions = 0;
  frameWindow.MutationObserver = class extends NativeObserver {
    constructor(callback: MutationCallback) {
      observerConstructions++;
      super(callback);
    }
  };
  try {
    iframe.contentDocument!.body.append(iframe.contentDocument!.adoptNode(el));
    await aTimeout(0);
    first.setAttribute("aria-disabled", "true");
    await waitUntil(() => second.tabIndex === 0);

    expect(observerConstructions).to.be.greaterThan(0);
    expect(first.getAttribute('tabindex')).to.equal(null);
  } finally {
    frameWindow.MutationObserver = NativeObserver;
    el.remove();
    iframe.remove();
  }
});

describe("top-layer escape", () => {
  async function toolbarIn(trapStyle: string) {
    const wrapper = await fixture<HTMLElement>(html`<div style=${trapStyle}>
      <lr-selection-toolbar open text="selected passage" .rect=${new DOMRect(40, 140, 120, 20)}></lr-selection-toolbar>
    </div>`);
    const el = wrapper.querySelector("lr-selection-toolbar") as LyraSelectionToolbar;
    await el.updateComplete;
    const toolbar = el.shadowRoot!.querySelector('[part="toolbar"]') as HTMLElement;
    return { wrapper, el, toolbar };
  }

  it("promotes a toolbar trapped by a transformed, clipping ancestor and keeps its geometry", async () => {
    const reference = await toolbarIn("");
    const referenceRect = reference.toolbar.getBoundingClientRect();
    expect(reference.toolbar.matches(":popover-open"), "outside any trap it is never promoted").to.equal(false);
    expect(reference.toolbar.hasAttribute("popover")).to.equal(false);
    reference.wrapper.remove();

    const { wrapper, el, toolbar } = await toolbarIn("transform: translateY(0); overflow: hidden; block-size: 20px; margin-block-start: 300px");
    await waitUntil(() => toolbar.matches(":popover-open"), "the trapped toolbar is promoted");
    const rect = toolbar.getBoundingClientRect();
    expect(rect.left + rect.width / 2).to.be.closeTo(referenceRect.left + referenceRect.width / 2, 1.5);
    expect(rect.top).to.be.closeTo(referenceRect.top, 1.5);
    const wrapperRect = wrapper.getBoundingClientRect();
    expect(rect.bottom <= wrapperRect.top || rect.top >= wrapperRect.bottom, "the toolbar lies outside the clipping wrapper").to.equal(true);
    const action = el.shadowRoot!.querySelector<HTMLElement>("lr-button[data-action]")!;
    const actionRect = action.getBoundingClientRect();
    const hit = el.shadowRoot!.elementFromPoint(actionRect.left + actionRect.width / 2, actionRect.top + actionRect.height / 2);
    expect(hit?.closest("lr-button")?.getAttribute("data-action")).to.equal(action.getAttribute("data-action"));

    el.open = false;
    await el.updateComplete;
    expect(el.shadowRoot!.querySelector('[part="toolbar"]') === null, "closing removes the toolbar").to.equal(true);
    expect(toolbar.matches(":popover-open"), "removal releases the top layer").to.equal(false);
  });

  it("re-promotes or releases an open promoted toolbar on a same-task reconnect", async () => {
    const { wrapper, el, toolbar } = await toolbarIn("transform: translateY(0); overflow: hidden; block-size: 20px; margin-block-start: 300px");
    await waitUntil(() => toolbar.matches(":popover-open"), "the trapped toolbar is promoted");

    // Detaching auto-hides the popover; no Lit update runs before the synchronous reconnect.
    el.remove();
    wrapper.append(el);
    expect(toolbar.matches(":popover-open"), "still trapped, so it is shown in the top layer again").to.equal(true);
    expect(toolbar.getBoundingClientRect().width).to.be.greaterThan(0);

    el.remove();
    wrapper.parentElement!.append(el);
    expect(toolbar.hasAttribute("popover"), "no longer trapped, so no stale manual popover remains").to.equal(false);
    expect(toolbar.getBoundingClientRect().width).to.be.greaterThan(0);
    el.remove();
  });
});

it("repairs roving stops when a slotted action's update has failed", async () => {
  const rejected = document.createElement("span");
  rejected.slot = "actions";
  Object.defineProperty(rejected, "updateComplete", { get: () => Promise.reject(new Error("update failed")) });
  const throwing = document.createElement("span");
  throwing.slot = "actions";
  Object.defineProperty(throwing, "updateComplete", { get: () => { throw new Error("getter failed"); } });
  const el = (await fixture(html`
    <lr-selection-toolbar open text="selected">${rejected}${throwing}
      <button slot="actions" id="after-failed-update" type="button">After</button>
    </lr-selection-toolbar>
  `)) as LyraSelectionToolbar;
  const extra = el.querySelector<HTMLButtonElement>("#after-failed-update")!;
  await waitUntil(() => extra.tabIndex === -1, "the slotted action joins the roving group");
  const actions = [...el.shadowRoot!.querySelectorAll<HTMLElement & { updateComplete: Promise<unknown> }>("lr-button[data-action]")];
  await Promise.all(actions.map((action) => action.updateComplete));
  const stops = actions.map((action) => action.shadowRoot!.querySelector<HTMLElement>('[part~="base"]')!.tabIndex);
  expect([...stops, extra.tabIndex]).to.deep.equal([0, -1, -1, -1, -1]);
});

it("detaches positioning from the visual viewport it subscribed to", async () => {
  const original = Object.getOwnPropertyDescriptor(window, "visualViewport");
  const subscribed: Array<[string, unknown]> = [];
  const viewport = {
    ...visualViewportStub(0),
    width: window.innerWidth,
    height: window.innerHeight,
    addEventListener(type: string, listener: unknown): void { subscribed.push([type, listener]); },
    removeEventListener(type: string, listener: unknown): void {
      const index = subscribed.findIndex(([t, l]) => t === type && l === listener);
      if (index >= 0) subscribed.splice(index, 1);
    },
  };
  let current: typeof viewport | null = viewport;
  Object.defineProperty(window, "visualViewport", { configurable: true, get: () => current });
  try {
    const el = (await fixture(html`<lr-selection-toolbar open text="selected"></lr-selection-toolbar>`)) as LyraSelectionToolbar;
    expect(subscribed.map(([type]) => type).sort()).to.deep.equal(["resize", "scroll"]);
    // The getter reports null once a document stops being fully active.
    current = null;
    el.open = false;
    await el.updateComplete;
    expect(subscribed).to.have.lengthOf(0);
  } finally {
    if (original) Object.defineProperty(window, "visualViewport", original);
    else Reflect.deleteProperty(window, "visualViewport");
  }
});

it("ignores keys a slotted control already handled or that come from a text field", async () => {
  const el = (await fixture(html`
    <lr-selection-toolbar open text="selected">
      <div slot="actions" id="handled" tabindex="0"></div>
      <input slot="actions" id="field" value="hello" />
    </lr-selection-toolbar>
  `)) as LyraSelectionToolbar;
  await aTimeout(0);
  const handled = el.querySelector<HTMLElement>("#handled")!;
  handled.addEventListener("keydown", (event) => event.preventDefault());
  handled.focus();
  handled.dispatchEvent(new KeyboardEvent("keydown", { key: "Home", bubbles: true, composed: true, cancelable: true }));
  await aTimeout(0);
  expect(document.activeElement === handled, "a handled key stays with its control").to.be.true;

  const field = el.querySelector<HTMLInputElement>("#field")!;
  field.focus();
  const event = new KeyboardEvent("keydown", { key: "ArrowLeft", bubbles: true, composed: true, cancelable: true });
  field.dispatchEvent(event);
  await aTimeout(0);
  expect(event.defaultPrevented).to.be.false;
  expect(document.activeElement === field).to.be.true;
});

it("resolves a host aria-describedby onto its toolbar owner", async () => {
  const wrapper = await fixture<HTMLDivElement>(html`<div>
    <p id="host-hint">Help text</p>
    <lr-selection-toolbar aria-describedby="host-hint" open text="selected"></lr-selection-toolbar>
  </div>`);
  const host = wrapper.querySelector<HTMLElement & { updateComplete: Promise<unknown> }>("lr-selection-toolbar")!;
  await host.updateComplete;
  const owner = () => host.shadowRoot!.querySelector<HTMLElement & { ariaDescribedByElements?: readonly Element[] | null }>('[part="toolbar"][role="toolbar"]')!;
  const ids = (): string[] =>
    Reflect.has(owner(), "ariaDescribedByElements")
      ? Array.from(owner().ariaDescribedByElements ?? []).map((node) => node.id)
      : owner().getAttribute("aria-describedby")?.match(/\S+/g) ?? [];
  await waitUntil(() => ids().includes("host-hint"), "the host description reaches the role owner");
  host.removeAttribute("aria-describedby");
  await waitUntil(() => !ids().includes("host-hint"), "removing it clears the owner");
});

it('announces the latest copy and ignores an earlier rejection', async () => {
  const original = navigator.clipboard.writeText;
  let rejectFirst!: (reason: Error) => void;
  let writes = 0;
  navigator.clipboard.writeText = () => ++writes === 1
    ? new Promise<void>((_, reject) => { rejectFirst = reject; }) : Promise.resolve();
  try {
    const el = await fixture<LyraSelectionToolbar>(html`<lr-selection-toolbar open text="selected"
      .strings=${{ copied: 'Selection copied' }}></lr-selection-toolbar>`);
    const outcomes: string[] = [];
    for (const name of ['lr-copy', 'lr-copy-error', 'lr-selection-action']) el.addEventListener(name, () => outcomes.push(name));
    const button = el.shadowRoot!.querySelector<HTMLElement>('[data-action="copy"]')!;
    button.click();
    const completed = oneEvent(el, 'lr-selection-action');
    button.click();
    await completed;
    rejectFirst(new Error('denied'));
    await new Promise(resolve => setTimeout(resolve, 0));
    expect(outcomes).to.deep.equal(['lr-copy', 'lr-selection-action']);
    const sink = document.querySelector(`[${ANNOUNCEMENT_SINK_ATTRIBUTE}="polite"]`);
    expect(sink?.textContent).to.contain('Selection copied');
  } finally { navigator.clipboard.writeText = original; }
});

it('announces a successful copy in the polite live region', async () => {
  const original = navigator.clipboard.writeText;
  navigator.clipboard.writeText = () => Promise.resolve();
  try {
    const el = await fixture<LyraSelectionToolbar>(html`<lr-selection-toolbar open text="excerpt"></lr-selection-toolbar>`);
    const copied = oneEvent(el, 'lr-copy');
    el.shadowRoot!.querySelector<HTMLElement>('[data-action="copy"]')!.click();
    await copied;
    expect(document.querySelector(`[${ANNOUNCEMENT_SINK_ATTRIBUTE}="polite"]`)?.textContent).to.contain('Copied!');
  } finally { navigator.clipboard.writeText = original; }
});

it('falls back to a localized name for whitespace-only overrides', async () => {
  const el = await fixture<HTMLElementTagNameMap['lr-selection-toolbar']>(html`<lr-selection-toolbar open text="sample"
    aria-label="  " label="   " .strings=${{ selectionToolbarLabel: 'Localized name' }}></lr-selection-toolbar>`);
  expect(el.shadowRoot!.querySelector('[role="toolbar"]')!.getAttribute('aria-label')).to.equal('Localized name');
  el.setAttribute('aria-label', '  Named control  ');
  await el.updateComplete;
  expect(el.shadowRoot!.querySelector('[role="toolbar"]')!.getAttribute('aria-label')?.trim()).to.equal('Named control');
});

it('does not emit a selection action if a copy listener removes the toolbar', async () => {
  const original = navigator.clipboard.writeText;
  navigator.clipboard.writeText = () => Promise.resolve();
  try {
    const el = await fixture<LyraSelectionToolbar>(html`<lr-selection-toolbar open text="excerpt"></lr-selection-toolbar>`);
    const actions: string[] = [];
    el.addEventListener('lr-selection-action', event => actions.push(event.detail.action));
    el.addEventListener('lr-copy', () => el.remove());
    const copied = oneEvent(el, 'lr-copy');
    el.shadowRoot!.querySelector<HTMLElement>('[data-action="copy"]')!.click();
    await copied;
    expect(actions).to.deep.equal([]);
  } finally { navigator.clipboard.writeText = original; }
});

it('coalesces viewport changes into one placement per frame', async () => {
  const el = await fixture<LyraSelectionToolbar>(html`<lr-selection-toolbar open text="select"></lr-selection-toolbar>`);
  const toolbar = el.shadowRoot!.querySelector<HTMLElement>('[part="toolbar"]')!;
  await new Promise<void>(resolve => requestAnimationFrame(() => resolve()));
  let placements = 0;
  const host = el as unknown as { updateToolbarPosition(): void };
  const place = host.updateToolbarPosition;
  host.updateToolbarPosition = () => { placements++; place(); };
  toolbar.removeAttribute('data-positioned');
  window.dispatchEvent(new Event('resize'));
  window.visualViewport?.dispatchEvent(new Event('scroll'));
  window.visualViewport?.dispatchEvent(new Event('resize'));
  expect(placements).to.equal(0);
  await new Promise<void>(resolve => requestAnimationFrame(() => resolve()));
  expect(placements).to.equal(1);
  expect(toolbar.hasAttribute('data-positioned')).to.equal(true);
});

it('leaves the keyboard focus ring on the native action', async () => {
  const el = await fixture<LyraSelectionToolbar>(html`<lr-selection-toolbar open text="select"></lr-selection-toolbar>`);
  const button = el.shadowRoot!.querySelector<HTMLElement>('[part~="action"]')!;
  const base = button.shadowRoot!.querySelector<HTMLElement>('[part~="base"]')!;
  await focusByKeyboard(base);
  expect(base.matches(':focus-visible')).to.equal(true);
  expect(getComputedStyle(base).outlineStyle).to.not.equal('none');
  expect(getComputedStyle(button).outlineStyle).to.equal('none');
});

it('keeps the edge actions focus rings inside the scrolling toolbar surface', async () => {
  const el = (await fixture(html`<lr-selection-toolbar
    open
    text="selected"
    data-lr-theme-scope style="--lr-theme-focus-ring-width: 5px"
    .rect=${new DOMRect(200, 200, 100, 20)}
  ></lr-selection-toolbar>`)) as LyraSelectionToolbar;
  await el.updateComplete;
  const toolbar = el.shadowRoot!.querySelector<HTMLElement>('[part="toolbar"]')!;
  const actions = [...el.shadowRoot!.querySelectorAll<HTMLElement & { updateComplete: Promise<unknown> }>('lr-button[data-action]')];
  await Promise.all(actions.map((action) => action.updateComplete));
  for (const action of [actions[0]!, actions[actions.length - 1]!]) {
    const base = action.shadowRoot!.querySelector<HTMLElement>('[part~="base"]')!;
    await focusByKeyboard(base);
    expectOutlineInsideClip(base, toolbar);
  }
});

it('lets slotted action relayed focus and blur events reach host and ancestor listeners while containing built-ins', async () => {
  const wrapper = await fixture<HTMLDivElement>(html`
    <div>
      <lr-selection-toolbar open text="selected">
        <lr-button slot="actions" id="slotted-action" size="xs">Translate</lr-button>
      </lr-selection-toolbar>
    </div>
  `);
  const el = wrapper.querySelector<LyraSelectionToolbar>('lr-selection-toolbar')!;
  const slotted = el.querySelector<
    HTMLElement & { focus(): void; blur(): void; updateComplete: Promise<unknown> }
  >('#slotted-action')!;
  await el.updateComplete;
  await slotted.updateComplete;
  const builtIn = el.shadowRoot!.querySelector<
    HTMLElement & { focus(): void; blur(): void; updateComplete: Promise<unknown> }
  >('[data-action="quote"]')!;
  await builtIn.updateComplete;

  const hostEvents: string[] = [];
  const ancestorEvents: string[] = [];
  for (const type of ['focus', 'blur']) {
    el.addEventListener(type, () => hostEvents.push(type));
    wrapper.addEventListener(type, () => ancestorEvents.push(type));
  }

  slotted.focus();
  slotted.blur();
  expect(hostEvents).to.deep.equal(['focus', 'blur']);
  expect(ancestorEvents).to.deep.equal(['focus', 'blur']);

  builtIn.focus();
  builtIn.blur();
  expect(hostEvents).to.deep.equal(['focus', 'blur']);
  expect(ancestorEvents).to.deep.equal(['focus', 'blur']);
});

it('repositions an open toolbar when host or ancestor direction changes dynamically', async () => {
  const wrapper = await fixture<HTMLDivElement>(html`
    <div>
      <lr-selection-toolbar
        open
        text="selected"
        .rect=${new DOMRect(120, 200, 40, 20)}
      ></lr-selection-toolbar>
    </div>
  `);
  const el = wrapper.querySelector<LyraSelectionToolbar>('lr-selection-toolbar')!;
  await el.updateComplete;
  const toolbar = el.shadowRoot!.querySelector<HTMLElement>('[part="toolbar"]')!;
  await waitUntil(() => toolbar.hasAttribute('data-positioned'));
  const centerX = (): number => {
    const box = toolbar.getBoundingClientRect();
    return box.left + box.width / 2;
  };
  expect(centerX()).to.be.closeTo(140, 2);

  el.dir = 'rtl';
  await el.updateComplete;
  expect(centerX()).to.be.closeTo(140, 2);

  el.removeAttribute('dir');
  await el.updateComplete;
  expect(centerX()).to.be.closeTo(140, 2);

  const expectedRtlStart = `${window.innerWidth - 140}px`;
  wrapper.dir = 'rtl';
  await waitUntil(
    () => toolbar.style.getPropertyValue('--_lr-selection-toolbar-inline-start') === expectedRtlStart,
    'ancestor dir change updates inline placement',
  );
  await el.updateComplete;
  expect(centerX()).to.be.closeTo(140, 2);

  wrapper.dir = 'ltr';
  await waitUntil(
    () => toolbar.style.getPropertyValue('--_lr-selection-toolbar-inline-start') === '140px',
    'ancestor dir change back to ltr restores inline placement',
  );
  await el.updateComplete;
  expect(centerX()).to.be.closeTo(140, 2);
});

it('does not steal focus into a reopened toolbar after closing while a built-in or slotted action had focus', async () => {
  const el = await fixture<LyraSelectionToolbar>(html`
    <lr-selection-toolbar open text="selected" .actions=${['ask', 'quote', 'copy']}>
      <span slot="actions" id="slotted-tab" role="button" tabindex="0">Custom</span>
    </lr-selection-toolbar>
  `);
  const slotted = el.querySelector<HTMLElement>('#slotted-tab')!;
  await waitUntil(() => slotted.getAttribute('tabindex') === '-1');

  const quote = el.shadowRoot!.querySelector<HTMLElement>('[data-action="quote"]')!;
  const quoteBase = quote.shadowRoot!.querySelector<HTMLElement>('[part~="base"]')!;
  await focusByKeyboard(quoteBase);
  await aTimeout(0);
  expect(el.shadowRoot!.activeElement === quote).to.equal(true);

  el.open = false;
  await el.updateComplete;
  expect(slotted.getAttribute('tabindex')).to.equal('0');

  el.actions = ['ask', 'copy'];
  el.open = true;
  await el.updateComplete;
  await waitUntil(() => slotted.getAttribute('tabindex') === '-1');
  await aTimeout(0);
  expect(el.shadowRoot!.activeElement === null).to.equal(true);
  expect(document.activeElement === el || el.contains(document.activeElement)).to.equal(false);

  await focusByKeyboard(slotted);
  await aTimeout(0);
  expect(document.activeElement === slotted).to.equal(true);

  el.open = false;
  await el.updateComplete;
  expect(slotted.getAttribute('tabindex')).to.equal('0');

  slotted.remove();
  el.actions = ['cite'];
  el.open = true;
  await el.updateComplete;
  await waitUntil(
    () =>
      el.shadowRoot!
        .querySelector('lr-button[data-action="cite"]')
        ?.shadowRoot?.querySelector<HTMLElement>('[part~="base"]')?.tabIndex === 0,
  );
  await aTimeout(0);
  expect(el.shadowRoot!.activeElement === null).to.equal(true);
  expect(document.activeElement === el || el.contains(document.activeElement)).to.equal(false);
});

it('disconnects roving observation while closed so light-DOM mutations and reconnects do not invoke syncRovingStops', async () => {
  const el = await fixture<LyraSelectionToolbar>(html`
    <lr-selection-toolbar open text="selected" .actions=${[]}>
      <span slot="actions" id="closed-slotted-action" role="button" tabindex="0">Action</span>
    </lr-selection-toolbar>
  `);
  const slotted = el.querySelector<HTMLElement>('#closed-slotted-action')!;
  await waitUntil(() => {
    const observer = (el as unknown as { actionObserver?: MutationObserver }).actionObserver;
    return observer !== undefined;
  });

  el.open = false;
  await el.updateComplete;
  expect(slotted.getAttribute('tabindex')).to.equal('0');

  const access = el as unknown as {
    syncRovingStops(index?: number): Promise<HTMLElement | undefined>;
  };
  const ownDescriptor = Object.getOwnPropertyDescriptor(el, 'syncRovingStops');
  const originalSync = access.syncRovingStops;
  let syncCalls = 0;
  Object.defineProperty(el, 'syncRovingStops', {
    configurable: true,
    value(index?: number): Promise<HTMLElement | undefined> {
      syncCalls += 1;
      return originalSync.call(el, index);
    },
  });
  try {
    slotted.setAttribute('aria-disabled', 'true');
    const extra = document.createElement('button');
    extra.slot = 'actions';
    extra.textContent = 'Extra';
    el.append(extra);
    const parent = el.parentElement!;
    el.remove();
    parent.append(el);
    await aTimeout(0);
    await aTimeout(0);

    expect(syncCalls).to.equal(0);
    expect(slotted.getAttribute('tabindex')).to.equal('0');
  } finally {
    if (ownDescriptor) Object.defineProperty(el, 'syncRovingStops', ownDescriptor);
    else Reflect.deleteProperty(el, 'syncRovingStops');
  }
});

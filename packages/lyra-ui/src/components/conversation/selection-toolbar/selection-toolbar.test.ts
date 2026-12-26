import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import { aTimeout, expect, fixture, html, oneEvent, waitUntil } from '@open-wc/testing';
import '../../lr-selection-toolbar.js';
import type { LyraSelectionToolbar, SelectionActionDetail } from './selection-toolbar.class.js';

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
    // Adopting an open, connected toolbar releases the active lease back to the taken-over value.
    document.body.append(el);
    await waitUntil(() => action.tabIndex === 0);
    const adopted = frame.contentDocument!.adoptNode(el);
    expect(action.getAttribute('tabindex')).to.equal('5');

    // Reconnecting in the destination document re-leases while open and restores '5' on close.
    frame.contentDocument!.body.append(adopted);
    await el.updateComplete;
    await waitUntil(() => action.tabIndex === 0);
    el.open = false;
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

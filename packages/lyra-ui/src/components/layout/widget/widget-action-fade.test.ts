import '../../lr-button.js';

import { expectOutlineInsideClip } from '../../../../test/focus-outline.js';
import { expectStaleAttribute } from '../../../../test/expected-stale-attributes.js';
import { fixture, expect, html } from '@open-wc/testing';
import { layoutPassDone } from '../../../../test/layout-pass.js';
import '../../lr-widget.js';
import '../../lr-switch.js';
import type { LyraWidget } from '../../lr-widget.js';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';

// These fixtures deliberately verify that retired attributes remain inert.
expectStaleAttribute('lr-widget', 'compact');

it("fades the edges of the header action and view-toggle rows only while they overflow", async () => {
  const settle = async (el: LyraWidget): Promise<void> => {
    for (let i = 0; i < 4; i += 1) {
      await new Promise((r) => requestAnimationFrame(() => r(null)));
      await el.updateComplete;
    }
  };
  const longAction =
    "AnExtremelyLongUnbrokenHeaderActionLabelThatMustRemainScrollable".repeat(
      4
    );
  const manyViews = Array.from({ length: 12 }, (_unused, index) => ({
    viewId: `v${index}`,
    label: String.fromCharCode(65 + index),
  }));

  const overflowing = await fixture<HTMLElement>(html`
    <div style="inline-size: 320px; max-inline-size: 100%;">
      <lr-widget style="inline-size: 100%;" label="Usage" .views=${manyViews}>
        <button slot="actions" style="white-space: nowrap;">
          ${longAction}
        </button>
        Panel body.
      </lr-widget>
    </div>
  `);
  const wide = overflowing.querySelector("lr-widget") as LyraWidget;
  await settle(wide);
  const actions = wide.shadowRoot!.querySelector(
    '[part="actions"]'
  ) as HTMLElement;
  const toggles = wide.shadowRoot!.querySelector(
    '[part="view-toggles"]'
  ) as HTMLElement;

  expect(
    actions.scrollWidth,
    "the fixture must actually overflow the action row"
  ).to.be.greaterThan(actions.clientWidth);
  expect(
    toggles.scrollWidth,
    "the fixture must actually overflow the toggle row"
  ).to.be.greaterThan(toggles.clientWidth);
  expect(getComputedStyle(actions).maskImage).to.contain("linear-gradient");
  expect(getComputedStyle(toggles).maskImage).to.contain("linear-gradient");

  const fitting = await fixture<HTMLElement>(html`
    <div style="inline-size: 640px;">
      <lr-widget
        style="inline-size: 100%;"
        label="Usage"
        .views=${[{ viewId: "a", label: "A" }]}
      >
        <button slot="actions">Go</button>
        Panel body.
      </lr-widget>
    </div>
  `);
  const narrow = fitting.querySelector("lr-widget") as LyraWidget;
  await settle(narrow);
  const fittingActions = narrow.shadowRoot!.querySelector(
    '[part="actions"]'
  ) as HTMLElement;
  const fittingToggles = narrow.shadowRoot!.querySelector(
    '[part="view-toggles"]'
  ) as HTMLElement;
  expect(fittingActions.scrollWidth - fittingActions.clientWidth).to.be.at.most(
    1
  );
  expect(getComputedStyle(fittingActions).maskImage).to.equal("none");
  expect(getComputedStyle(fittingToggles).maskImage).to.equal("none");
});

it("flips the actions-row edge fade on once a slotted action's own content grows, without any host update or [part=\"actions\"] resize/scroll", async () => {
  // The gap this guards: ScrollOverflowController's plain ResizeObserver only watches
  // [part="actions"]'s own border box. A slotted action's content (a consumer re-labeling their
  // own button, a web font finishing its swap, an icon loading) can grow scrollWidth without the
  // row's own border box changing at all. `scrollbar-width: none` removes the classic scrollbar's
  // own reserved block-axis space, so the fits -> overflows transition itself cannot change
  // clientHeight and spuriously re-trigger the existing plain ResizeObserver for an unrelated
  // reason. Leaving `scrollLeft` untouched at its default `0` avoids Chromium re-firing a genuine
  // native `scroll` event whenever an overflowing track's `scrollWidth` changes while scrolled
  // away from position `0` -- itself a real, useful side effect of this fix's new scroll
  // listener, but not the one this test targets. Growing the slotted button via an explicit
  // flex-basis (bypassing any widget property, so no Lit re-render/hostUpdated() run happens
  // either) gives a deterministic box growth and isolates the ResizeObserver path from the
  // synchronous hostUpdated() measurement.
  const settle = async (el: LyraWidget): Promise<void> => {
    for (let i = 0; i < 4; i += 1) {
      await new Promise((r) => requestAnimationFrame(() => r(null)));
      await el.updateComplete;
    }
  };
  const el = (await fixture(
    html`<lr-widget label="Usage">
      <button slot="actions">Go</button>
      Panel body.
    </lr-widget>`
  )) as LyraWidget;
  await settle(el);
  const actions = el.shadowRoot!.querySelector('[part="actions"]') as HTMLElement;
  actions.style.scrollbarWidth = "none";
  await settle(el);
  expect(
    actions.scrollWidth - actions.clientWidth,
    "sanity check: the row must fit before the content grows"
  ).to.be.at.most(1);
  expect(actions.hasAttribute("data-scroll-overflow")).to.be.false;

  // Pin the row's own border box to its current (naturally-fitting) size -- a real fixed-width
  // panel, so the row genuinely cannot grow its own box in response to the content change below.
  actions.style.inlineSize = `${actions.getBoundingClientRect().width}px`;
  const clientWidthBefore = actions.clientWidth;
  const clientHeightBefore = actions.clientHeight;

  const button = el.querySelector('button[slot="actions"]') as HTMLElement;
  button.style.flex = "0 0 400px";
  await settle(el);

  expect(
    actions.clientWidth,
    "sanity check: the row's own inline border box must not have changed"
  ).to.equal(clientWidthBefore);
  expect(
    actions.clientHeight,
    "sanity check: the row's own block border box must not have changed either"
  ).to.equal(clientHeightBefore);
  expect(actions.scrollLeft, "sanity check: never programmatically scrolled").to.equal(0);
  expect(actions.scrollWidth).to.be.greaterThan(actions.clientWidth);
  expect(actions.hasAttribute("data-scroll-overflow")).to.be.true;
  expect(getComputedStyle(actions).maskImage).to.contain("linear-gradient");
});

it("fades only the reachable logical edge of the actions row, RTL-aware, instead of dimming an edge already fully in view", async () => {
  const settle = async (el: LyraWidget): Promise<void> => {
    for (let i = 0; i < 4; i += 1) {
      await new Promise((r) => requestAnimationFrame(() => r(null)));
      await el.updateComplete;
    }
  };
  const longAction =
    "AnExtremelyLongUnbrokenHeaderActionLabelThatMustRemainScrollable".repeat(4);
  for (const direction of ["ltr", "rtl"] as const) {
    const wrapper = await fixture<HTMLElement>(html`
      <div dir=${direction} style="inline-size: 320px; max-inline-size: 100%;">
        <lr-widget style="inline-size: 100%;" label="Usage">
          <button slot="actions" style="white-space: nowrap;">${longAction}</button>
          Panel body.
        </lr-widget>
      </div>
    `);
    const el = wrapper.querySelector("lr-widget") as LyraWidget;
    await settle(el);
    const actions = el.shadowRoot!.querySelector('[part="actions"]') as HTMLElement;
    expect(actions.scrollWidth, `${direction} sanity: must overflow`).to.be.greaterThan(
      actions.clientWidth
    );
    expect(actions.hasAttribute("data-scroll-start"), `${direction} initial start`).to.be.false;
    expect(actions.hasAttribute("data-scroll-end"), `${direction} initial end`).to.be.true;

    const maximum = actions.scrollWidth - actions.clientWidth;
    actions.scrollLeft = direction === "rtl" ? -maximum : maximum;
    actions.dispatchEvent(new Event("scroll"));
    expect(actions.hasAttribute("data-scroll-start"), `${direction} final start`).to.be.true;
    expect(actions.hasAttribute("data-scroll-end"), `${direction} final end`).to.be.false;
  }
});

it("actually renders no mask under forced colors, in both LTR and RTL, while only one logical edge of the actions row is reachable", async () => {
  // Stylesheet-text substring checks cannot catch a specificity regression: the one-sided mask
  // rules use more attribute selectors (higher specificity) than the forced-colors override's
  // plain [part="actions"] selector, so without the :where()-wrapping that keeps their
  // specificity pinned to the [data-scroll-overflow]-only baseline, the gradient mask would keep
  // winning the cascade even under forced-colors. Assert the real computed style.
  const { setForcedColors } = await import("../../../../test/wtr-media.js");
  const settle = async (el: LyraWidget): Promise<void> => {
    for (let i = 0; i < 4; i += 1) {
      await new Promise((r) => requestAnimationFrame(() => r(null)));
      await el.updateComplete;
    }
  };
  const longAction =
    "AnExtremelyLongUnbrokenHeaderActionLabelThatMustRemainScrollable".repeat(4);
  try {
    await setForcedColors("active");
    for (const direction of ["ltr", "rtl"] as const) {
      const wrapper = await fixture<HTMLElement>(html`
        <div dir=${direction} style="inline-size: 320px; max-inline-size: 100%;">
          <lr-widget style="inline-size: 100%;" label="Usage">
            <button slot="actions" style="white-space: nowrap;">${longAction}</button>
            Panel body.
          </lr-widget>
        </div>
      `);
      const el = wrapper.querySelector("lr-widget") as LyraWidget;
      await settle(el);
      const actions = el.shadowRoot!.querySelector('[part="actions"]') as HTMLElement;
      expect(actions.hasAttribute("data-scroll-overflow"), `${direction} sanity: overflowing`).to
        .be.true;
      expect(actions.hasAttribute("data-scroll-end"), `${direction} sanity: one-sided state`).to
        .be.true;
      expect(getComputedStyle(actions).maskImage, `${direction} forced-colors mask`).to.equal(
        "none"
      );
    }
  } finally {
    await setForcedColors("none");
  }
});

it('keeps the focus rings of the first and last slotted actions inside the scrolling actions row', async () => {
  const el = await fixture<LyraWidget>(html`
    <lr-widget label="Revenue" data-lr-theme-scope style="--lr-theme-focus-ring-width: 5px">
      <lr-button slot="actions">Refresh</lr-button>
      <lr-button slot="actions">Export</lr-button>
      Panel body.
    </lr-widget>
  `);
  await el.updateComplete;
  const actions = el.shadowRoot!.querySelector<HTMLElement>('[part="actions"]')!;
  const buttons = [...el.querySelectorAll('lr-button')];
  await Promise.all(buttons.map((button) => (button as HTMLElement & { updateComplete: Promise<unknown> }).updateComplete));
  for (const button of [buttons[0]!, buttons[buttons.length - 1]!]) {
    const base = button.shadowRoot!.querySelector<HTMLElement>('[part~="base"]')!;
    await focusByKeyboard(base);
    expectOutlineInsideClip(base, actions);
  }
});

it('defers action-slot overflow measurement and batches ResizeObserver reads ahead of writes across widgets', async () => {
  const OriginalRO = window.ResizeObserver;
  const callbacks: ResizeObserverCallback[] = [];
  window.ResizeObserver = class StubResizeObserver {
    constructor(callback: ResizeObserverCallback) { callbacks.push(callback); }
    observe(): void {}
    unobserve(): void {}
    disconnect(): void {}
  } as unknown as typeof ResizeObserver;
  const scrollWidthDesc = Object.getOwnPropertyDescriptor(Element.prototype, 'scrollWidth')!;
  const tracks: HTMLElement[] = [];
  try {
    const wrapper = await fixture<HTMLElement>(html`<div style="inline-size:180px">
      ${Array.from({ length: 12 }, (_, index) => html`
        <lr-widget label="Widget ${index}" collapsible>
          <button slot="actions" type="button" style="min-inline-size:260px">Long action ${index}</button>
          Body ${index}
        </lr-widget>
      `)}
    </div>`);
    const widgets = Array.from(wrapper.querySelectorAll<LyraWidget>('lr-widget'));
    await Promise.all(widgets.map((widget) => widget.updateComplete));
    await layoutPassDone();

    // Dynamic slotchange must not synchronously read scrollWidth on the actions row.
    const first = widgets[0]!;
    const firstActions = first.shadowRoot!.querySelector<HTMLElement>('[part="actions"]')!;
    let syncReads = 0;
    Object.defineProperty(firstActions, 'scrollWidth', {
      configurable: true,
      get() {
        syncReads += 1;
        return scrollWidthDesc.get!.call(this) as number;
      },
    });
    const extra = document.createElement('button');
    extra.slot = 'actions';
    extra.textContent = 'Extra';
    first.append(extra);
    await new Promise<void>((resolve) => queueMicrotask(resolve));
    expect(syncReads, 'slotchange schedules a layout pass instead of reading synchronously').to.equal(0);
    delete (firstActions as Partial<Record<string, unknown>>)['scrollWidth'];
    await layoutPassDone();

    // Concurrent ResizeObserver deliveries across all widgets batch every read before the first write.
    const order: Array<'read' | 'write'> = [];
    for (const widget of widgets) {
      const actions = widget.shadowRoot!.querySelector<HTMLElement>('[part="actions"]')!;
      tracks.push(actions);
      actions.removeAttribute('data-scroll-overflow');
      actions.removeAttribute('data-scroll-end');
      Object.defineProperty(actions, 'scrollWidth', {
        configurable: true,
        get() {
          order.push('read');
          return scrollWidthDesc.get!.call(this) as number;
        },
      });
      const origToggle = actions.toggleAttribute.bind(actions);
      actions.toggleAttribute = (name: string, force?: boolean): boolean => {
        order.push('write');
        return origToggle(name, force);
      };
    }
    for (const cb of callbacks) cb([], {} as ResizeObserver);
    await layoutPassDone();
    expect(order.filter((step) => step === 'read').length).to.be.at.least(widgets.length);
    expect(order.filter((step) => step === 'write').length).to.be.at.least(widgets.length);
    expect(order.lastIndexOf('read')).to.be.lessThan(order.indexOf('write'));
    for (const actions of tracks) {
      expect(actions.hasAttribute('data-scroll-overflow')).to.equal(true);
    }

    first.collapsed = true;
    await first.updateComplete;
    await layoutPassDone();
    first.collapsed = false;
    await first.updateComplete;
    await layoutPassDone();
    expect(firstActions.hasAttribute('data-scroll-overflow')).to.equal(true);
  } finally {
    for (const actions of tracks) delete (actions as Partial<Record<string, unknown>>)['scrollWidth'];
    window.ResizeObserver = OriginalRO;
  }
});

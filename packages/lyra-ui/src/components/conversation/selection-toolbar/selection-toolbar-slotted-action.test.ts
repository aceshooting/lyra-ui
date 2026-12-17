import { expectOutlineInsideClip } from '../../../../test/focus-outline.js';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import { aTimeout, expect, fixture, html, oneEvent, waitUntil } from '@open-wc/testing';
import '../../lr-selection-toolbar.js';
import type { LyraSelectionToolbar } from './selection-toolbar.class.js';
import { ANNOUNCEMENT_SINK_ATTRIBUTE } from '../../../internal/announcer.js';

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

import { aTimeout, fixture, expect, html, waitUntil } from "@open-wc/testing";
import { sendKeys } from '@web/test-runner-commands';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import "../../lr-message-actions.js";
import "../../lr-branch-picker.js";
import type { LyraMessageActions } from "../../lr-message-actions.js";
import type { LyraToolbarAction } from "../../../internal/toolbar-actions.js";
import { ClosedToolbarProvider, composedControl, copyControl } from '../../../../test/message-actions-fixtures.js';

if (!customElements.get("test-closed-toolbar-provider")) {
  customElements.define("test-closed-toolbar-provider", ClosedToolbarProvider);
}

it("includes foreign-realm slotted controls and awaits their update promises", async () => {
  const el = (await fixture(
    html`<lr-message-actions .controls=${["regenerate"]}></lr-message-actions>`
  )) as LyraMessageActions;
  const iframe = document.createElement("iframe");
  document.body.append(iframe);
  try {
    const foreignWindow = iframe.contentWindow!;
    const control = iframe.contentDocument!.createElement("button");
    control.id = "foreign-action";
    el.append(control);
    await el.updateComplete;

    expect(
      control instanceof HTMLElement,
      "fixture really crosses constructor realms"
    ).to.equal(false);
    const access = el as unknown as {
      reconcileStopsAfterChildren(): Promise<void>;
    };
    const base = el.shadowRoot!.querySelector('[part="base"]')!;
    base.dispatchEvent(
      new KeyboardEvent("keydown", {
        key: "End",
        bubbles: true,
        composed: true,
      })
    );
    expect(control.tabIndex).to.equal(0);
    expect(el.ownerDocument.activeElement === control).to.be.true;

    let release!: () => void;
    const foreignUpdate = new foreignWindow.Promise<void>((resolve) => {
      release = resolve;
    });
    Object.defineProperty(control, "updateComplete", {
      configurable: true,
      value: foreignUpdate,
    });
    const reconciliation = access.reconcileStopsAfterChildren();
    const first = await Promise.race([
      reconciliation.then(() => "complete"),
      new Promise<"pending">((resolve) =>
        setTimeout(() => resolve("pending"), 0)
      ),
    ]);
    expect(first).to.equal("pending");
    release();
    await reconciliation;
  } finally {
    iframe.remove();
  }
});

it("rebinds live action observation to the current realm after adoption", async () => {
  const el = (await fixture(html`
    <lr-message-actions>
      <button id="adopted-first-message-action">First</button>
      <button id="adopted-second-message-action">Second</button>
    </lr-message-actions>
  `)) as LyraMessageActions;
  const first = el.querySelector<HTMLButtonElement>(
    "#adopted-first-message-action"
  )!;
  const second = el.querySelector<HTMLButtonElement>(
    "#adopted-second-message-action"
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
    first.disabled = true;
    await waitUntil(() => second.tabIndex === 0);

    expect(observerConstructions).to.be.greaterThan(0);
    expect(first.getAttribute('tabindex')).to.equal(null);
  } finally {
    frameWindow.MutationObserver = NativeObserver;
    el.remove();
    iframe.remove();
  }
});

it('fails hostile toolbar providers closed without stranding the roving tab stop', async () => {
  const el = await fixture<LyraMessageActions>(html`
    <lr-message-actions>
      <test-closed-toolbar-provider></test-closed-toolbar-provider>
      <button id="hostile-provider-fallback">Fallback</button>
    </lr-message-actions>
  `);
  const provider = el.querySelector('test-closed-toolbar-provider') as ClosedToolbarProvider;
  const fallback = el.querySelector<HTMLButtonElement>('#hostile-provider-fallback')!;
  await waitUntil(() => provider.actionTabIndex === 0);
  Object.defineProperty(provider.action, 'disabled', {
    configurable: true,
    get(): never {
      throw new Error('hostile disabled getter');
    },
  });
  provider.dispatchEvent(new CustomEvent('lr-toolbar-actions-change', {
    bubbles: true,
    composed: true,
  }));
  await waitUntil(() => fallback.tabIndex === 0);
  expect(provider.actionTabIndex).to.equal(0);

  provider.getToolbarActions = (): never => {
    throw new Error('hostile toolbar provider');
  };
  provider.dispatchEvent(new CustomEvent('lr-toolbar-actions-change', {
    bubbles: true,
    composed: true,
  }));
  await el.updateComplete;
  expect(fallback.tabIndex).to.equal(0);
});

it('projects provider actions from saved data descriptors and invokes the supported disabled accessor once', async () => {
  const el = (await fixture(
    html`<lr-message-actions></lr-message-actions>`,
  )) as LyraMessageActions;
  const provider = document.createElement('div');
  const providerPrototype = Object.create(Object.getPrototypeOf(provider));
  let providerCalls = 0;
  let disabledReads = 0;
  let savedSetTabIndexCalls = 0;
  const actionPrototype = {
    focus(): void {},
    setTabIndex(): void {
      savedSetTabIndexCalls += 1;
    },
    matchesEventPath(): boolean {
      return false;
    },
  };
  const action = Object.create(actionPrototype);
  Object.defineProperties(action, {
    id: { value: 'descriptor-action' },
    disabled: {
      get(): boolean {
        disabledReads += 1;
        return false;
      },
    },
  });
  Object.defineProperty(providerPrototype, 'getToolbarActions', {
    value(): readonly unknown[] {
      providerCalls += 1;
      return [action];
    },
  });
  Object.setPrototypeOf(provider, providerPrototype);
  el.append(provider);
  await aTimeout(0);

  providerCalls = 0;
  disabledReads = 0;
  savedSetTabIndexCalls = 0;
  const projected = (
    el as unknown as {
      logicalActions(): readonly { readonly action: LyraToolbarAction }[];
    }
  ).logicalActions();
  Object.defineProperty(actionPrototype, 'setTabIndex', {
    value(): never {
      throw new Error('projected action must use the saved callable');
    },
  });
  projected[0]!.action.setTabIndex(-1);

  expect(providerCalls).to.equal(1);
  expect(disabledReads).to.equal(1);
  expect(savedSetTabIndexCalls).to.equal(1);
});

it('inspects only own descriptors 0 through 99 of a huge sparse provider result and retains later valid siblings', async () => {
  const el = (await fixture(
    html`<lr-message-actions></lr-message-actions>`,
  )) as LyraMessageActions;
  const provider = document.createElement('div');
  const providerPrototype = Object.create(Object.getPrototypeOf(provider));
  const invalid = {};
  let invalidReads = 0;
  Object.defineProperty(invalid, 'id', {
    get(): never {
      invalidReads += 1;
      throw new Error('index accessor must not run');
    },
  });
  const valid: LyraToolbarAction = {
    id: 'later-valid',
    disabled: false,
    focus(): void {},
    setTabIndex(): void {},
    matchesEventPath(): boolean {
      return false;
    },
  };
  const backing = new Array<unknown>(1_000_000);
  backing[0] = invalid;
  backing[1] = valid;
  const touched: string[] = [];
  const valueReads: string[] = [];
  const actions = new Proxy(backing, {
    get(target, key, receiver): unknown {
      if (
        key === Symbol.iterator ||
        key === 'length' ||
        (typeof key === 'string' && /^\d+$/.test(key) && Number(key) < 100)
      ) {
        valueReads.push(String(key));
        return Reflect.get(target, key, receiver);
      }
      throw new Error('the sparse tail must never be materialized');
    },
    getOwnPropertyDescriptor(target, key): PropertyDescriptor | undefined {
      if (key === '100') throw new Error('the sparse tail must stay untouched');
      if (typeof key === 'string' && /^\d+$/.test(key)) touched.push(key);
      return Reflect.getOwnPropertyDescriptor(target, key);
    },
  });
  Object.defineProperty(providerPrototype, 'getToolbarActions', {
    value(): readonly LyraToolbarAction[] {
      return actions as unknown as readonly LyraToolbarAction[];
    },
  });
  Object.setPrototypeOf(provider, providerPrototype);
  el.append(provider);
  await aTimeout(0);

  touched.length = 0;
  const projected = (
    el as unknown as {
      logicalActions(): readonly { readonly action: LyraToolbarAction }[];
    }
  ).logicalActions();

  expect(invalidReads).to.equal(0);
  expect(projected.map(({ action }) => action.id)).to.deep.equal(['later-valid']);
  expect(touched).to.deep.equal(
    Array.from({ length: 100 }, (_value, index) => String(index)),
  );
  expect(valueReads).to.deep.equal([]);
});

it('does not invoke a provider getter while failing it closed', async () => {
  const el = (await fixture(html`
    <lr-message-actions><button id="provider-getter-fallback">Fallback</button></lr-message-actions>
  `)) as LyraMessageActions;
  const provider = document.createElement('div');
  let getterReads = 0;
  Object.defineProperty(provider, 'getToolbarActions', {
    get(): never {
      getterReads += 1;
      throw new Error('provider getter must not run');
    },
  });
  el.prepend(provider);
  await aTimeout(0);

  expect(getterReads).to.equal(0);
  expect(
    el.querySelector<HTMLButtonElement>('#provider-getter-fallback')!.tabIndex,
  ).to.equal(0);
});

it('continues releasing later provider actions when one optional lease release throws', async () => {
  const el = (await fixture(
    html`<lr-message-actions></lr-message-actions>`,
  )) as LyraMessageActions;
  const provider = document.createElement('div');
  let available = true;
  let laterReleases = 0;
  const action = (id: string, release: () => void): LyraToolbarAction => ({
    id,
    disabled: false,
    focus(): void {},
    setTabIndex(): void {},
    releaseTabIndex: release,
    matchesEventPath(): boolean {
      return false;
    },
  });
  const first = action('first', () => {
    throw new Error('first release failed');
  });
  const second = action('second', () => {
    laterReleases += 1;
  });
  Object.defineProperty(provider, 'getToolbarActions', {
    value: (): readonly LyraToolbarAction[] => (available ? [first, second] : []),
  });
  el.append(provider);
  await aTimeout(0);

  available = false;
  provider.dispatchEvent(
    new CustomEvent('lr-toolbar-actions-change', {
      bubbles: true,
      composed: true,
    }),
  );
  await aTimeout(0);

  expect(laterReleases).to.equal(1);
});

it('recognizes a callable toolbar provider structurally', async () => {
  const { isLyraToolbarActionProvider } = await import('../../../internal/toolbar-actions.js');
  const provider = (() => {}) as (() => void) & {
    getToolbarActions?: () => readonly LyraToolbarAction[];
  };
  provider.getToolbarActions = () => [];

  expect(isLyraToolbarActionProvider(provider)).to.equal(true);
});

describe('slotted provider availability and focus repair', () => {
  type UpdatingElement = HTMLElement & { updateComplete: Promise<unknown> };

  async function waitForProviders(elements: readonly HTMLElement[]): Promise<void> {
    await Promise.all(elements.map((element) => (element as UpdatingElement).updateComplete));
    const innerButtons = elements
      .map((element) => element.shadowRoot?.querySelector<UpdatingElement>('[part~="base"]'))
      .filter((element): element is UpdatingElement => element != null);
    await Promise.all(innerButtons.map((element) => element.updateComplete));
  }

  it('excludes inert, hidden, aria-hidden, aria-disabled, and closed-details providers from roving navigation', async () => {
    const el = await fixture<LyraMessageActions>(html`
      <lr-message-actions .controls=${[]}>
        <lr-copy-button id="inert-copy" inert value="a"></lr-copy-button>
        <div hidden><lr-icon-button id="hidden-icon" aria-label="Hidden"></lr-icon-button></div>
        <span aria-hidden="true"><lr-copy-button id="aria-hidden-copy" value="b"></lr-copy-button></span>
        <lr-icon-button id="aria-disabled-icon" aria-disabled="true" aria-label="Disabled"></lr-icon-button>
        <details id="closed-details"><lr-icon-button id="closed-icon" aria-label="Closed"></lr-icon-button></details>
        <div style="display: contents"><lr-copy-button id="visible-first" value="first"></lr-copy-button></div>
        <details id="closed-with-summary">
          <summary id="details-summary">More</summary>
          <lr-icon-button id="closed-body-icon" aria-label="Closed body"></lr-icon-button>
        </details>
        <button id="visible-last" type="button">Last</button>
      </lr-message-actions>
    `);

    const inertCopy = el.querySelector<HTMLElement>('#inert-copy')!;
    const hiddenIcon = el.querySelector<HTMLElement>('#hidden-icon')!;
    const ariaHiddenCopy = el.querySelector<HTMLElement>('#aria-hidden-copy')!;
    const ariaDisabledIcon = el.querySelector<HTMLElement>('#aria-disabled-icon')!;
    const closedIcon = el.querySelector<HTMLElement>('#closed-icon')!;
    const closedBodyIcon = el.querySelector<HTMLElement>('#closed-body-icon')!;
    const visibleFirst = el.querySelector<HTMLElement>('#visible-first')!;
    const summary = el.querySelector<HTMLElement>('#details-summary')!;
    const visibleLast = el.querySelector<HTMLButtonElement>('#visible-last')!;

    await waitForProviders([
      inertCopy,
      hiddenIcon,
      ariaHiddenCopy,
      ariaDisabledIcon,
      closedIcon,
      closedBodyIcon,
      visibleFirst,
    ]);

    await waitUntil(() => copyControl(visibleFirst).getAttribute('tabindex') === '0', 'first visible stop gets tabindex 0');
    expect(summary.getAttribute('tabindex')).to.equal('-1');
    expect(visibleLast.getAttribute('tabindex')).to.equal('-1');

    for (const control of [
      copyControl(inertCopy),
      composedControl(hiddenIcon),
      copyControl(ariaHiddenCopy),
      composedControl(ariaDisabledIcon),
      composedControl(closedIcon),
      composedControl(closedBodyIcon),
    ]) {
      expect(control.getAttribute('tabindex')).to.equal(null);
    }

    await focusByKeyboard(visibleFirst);
    expect(
      visibleFirst.shadowRoot!.querySelector('[part~="base"]')!.shadowRoot!.activeElement ===
        copyControl(visibleFirst),
    ).to.equal(true);

    await sendKeys({ press: 'ArrowRight' });
    expect(document.activeElement === summary).to.equal(true);
    expect(summary.getAttribute('tabindex')).to.equal('0');

    await sendKeys({ press: 'ArrowRight' });
    expect(document.activeElement === visibleLast).to.equal(true);
    expect(visibleLast.getAttribute('tabindex')).to.equal('0');

    await sendKeys({ press: 'ArrowRight' });
    expect(
      visibleFirst.shadowRoot!.querySelector('[part~="base"]')!.shadowRoot!.activeElement ===
        copyControl(visibleFirst),
    ).to.equal(true);
    expect(copyControl(visibleFirst).getAttribute('tabindex')).to.equal('0');
  });

  it('repairs focus to the surviving stop when inert or hidden is toggled on a focused slotted provider', async () => {
    const el = await fixture<LyraMessageActions>(html`
      <lr-message-actions .controls=${[]}>
        <lr-copy-button id="copy-a" value="a"></lr-copy-button>
        <div id="wrap-b"><lr-icon-button id="icon-b" aria-label="Action B"></lr-icon-button></div>
        <button id="survivor" type="button">Survivor</button>
      </lr-message-actions>
    `);

    const copyA = el.querySelector<HTMLElement>('#copy-a')!;
    const wrapB = el.querySelector<HTMLElement>('#wrap-b')!;
    const iconB = el.querySelector<HTMLElement>('#icon-b')!;
    const survivor = el.querySelector<HTMLButtonElement>('#survivor')!;

    await waitForProviders([copyA, iconB]);
    await waitUntil(() => copyControl(copyA).getAttribute('tabindex') === '0');
    await focusByKeyboard(copyA);
    expect(
      copyA.shadowRoot!.querySelector('[part~="base"]')!.shadowRoot!.activeElement ===
        copyControl(copyA),
    ).to.equal(true);

    copyA.inert = true;
    await waitUntil(
      () =>
        composedControl(iconB).getAttribute('tabindex') === '0' &&
        iconB.shadowRoot!.activeElement === composedControl(iconB),
      'focus repaired from inert copy button to surviving icon button',
    );
    expect(copyControl(copyA).getAttribute('tabindex')).to.equal(null);

    wrapB.hidden = true;
    await waitUntil(
      () =>
        survivor.getAttribute('tabindex') === '0' &&
        document.activeElement === survivor,
      'focus repaired from hidden wrapper to surviving button',
    );
    expect(composedControl(iconB).getAttribute('tabindex')).to.equal(null);
  });
});

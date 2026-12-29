import { aTimeout, fixture, expect, html, waitUntil } from "@open-wc/testing";
import "../../lr-message-actions.js";
import "../../lr-branch-picker.js";
import type { LyraMessageActions } from "../../lr-message-actions.js";
import { ClosedToolbarProvider, composedControl, copyControl } from '../../../../test/message-actions-fixtures.js';

if (!customElements.get("test-closed-toolbar-provider")) {
  customElements.define("test-closed-toolbar-provider", ClosedToolbarProvider);
}

it("roving tabindex: only the active plain-button stop is tabbable, and ArrowRight/ArrowLeft move it", async () => {
  const el = (await fixture(
    html`<lr-message-actions
      .controls=${["regenerate", "edit"]}
    ></lr-message-actions>`
  )) as LyraMessageActions;
  await el.updateComplete;
  const regenerate = el.shadowRoot!.querySelector(
    '[part~="regenerate-button"]'
  ) as HTMLButtonElement;
  const edit = el.shadowRoot!.querySelector(
    '[part~="edit-button"]'
  ) as HTMLButtonElement;
  expect(composedControl(regenerate).tabIndex).to.equal(0);
  expect(composedControl(edit).tabIndex).to.equal(-1);

  el.shadowRoot!.querySelector('[part="base"]')!.dispatchEvent(
    new KeyboardEvent("keydown", {
      key: "ArrowRight",
      bubbles: true,
      composed: true,
    })
  );
  await el.updateComplete;
  expect(composedControl(regenerate).tabIndex).to.equal(-1);
  expect(composedControl(edit).tabIndex).to.equal(0);
  expect(el.shadowRoot!.activeElement === edit).to.equal(true);
});

it("reconciles the roving stop when a non-active action receives direct focus without interaction reveal", async () => {
  const el = (await fixture(
    html`<lr-message-actions
      .controls=${["regenerate", "edit"]}
    ></lr-message-actions>`
  )) as LyraMessageActions;
  const regenerate = el.shadowRoot!.querySelector(
    '[part~="regenerate-button"]'
  ) as HTMLButtonElement;
  const edit = el.shadowRoot!.querySelector(
    '[part~="edit-button"]'
  ) as HTMLButtonElement;

  edit.focus();
  await el.updateComplete;

  expect(composedControl(edit).tabIndex).to.equal(0);
  expect(composedControl(regenerate).tabIndex).to.equal(-1);
  el.shadowRoot!.querySelector('[part="base"]')!.dispatchEvent(
    new KeyboardEvent("keydown", {
      key: "ArrowRight",
      bubbles: true,
      composed: true,
    })
  );
  expect(el.shadowRoot!.activeElement === regenerate).to.equal(true);
});

it("keeps one sequential Tab stop after composite children finish their own updates", async () => {
  const el = (await fixture(
    html`<lr-message-actions
      copy-text="hello"
      .controls=${["copy", "feedback", "regenerate"]}
    ></lr-message-actions>`
  )) as LyraMessageActions;
  const copy = el.shadowRoot!.querySelector("lr-copy-button") as HTMLElement & {
    updateComplete: Promise<unknown>;
  };
  const feedback = el.shadowRoot!.querySelector(
    "lr-message-feedback"
  ) as HTMLElement & {
    updateComplete: Promise<unknown>;
  };
  await Promise.all([copy.updateComplete, feedback.updateComplete]);
  await Promise.resolve();

  const controls = [
    copyControl(copy),
    ...(feedback.shadowRoot!.querySelectorAll(
      "button"
    ) as NodeListOf<HTMLButtonElement>),
    composedControl(
      el.shadowRoot!.querySelector('[part~="regenerate-button"]') as Element
    ),
  ];
  expect(controls.filter((control) => control.tabIndex === 0).length).to.equal(
    1
  );
});

it("treats every nested feedback action as its own toolbar stop", async () => {
  const el = (await fixture(
    html`<lr-message-actions
      .controls=${["feedback", "regenerate"]}
    ></lr-message-actions>`
  )) as LyraMessageActions;
  const feedback = el.shadowRoot!.querySelector(
    "lr-message-feedback"
  ) as HTMLElement & {
    updateComplete: Promise<unknown>;
  };
  await feedback.updateComplete;
  await Promise.resolve();
  const [up, down] = [
    ...feedback.shadowRoot!.querySelectorAll<HTMLButtonElement>("button"),
  ];
  const regenerate = el.shadowRoot!.querySelector<HTMLButtonElement>(
    '[part~="regenerate-button"]'
  )!;

  expect([
    up!.tabIndex,
    down!.tabIndex,
    composedControl(regenerate).tabIndex,
  ]).to.deep.equal([0, -1, -1]);
  up!.focus();
  up!.dispatchEvent(
    new KeyboardEvent("keydown", {
      key: "ArrowRight",
      bubbles: true,
      composed: true,
    })
  );
  expect(feedback.shadowRoot!.activeElement === down).to.equal(true);
  expect([
    up!.tabIndex,
    down!.tabIndex,
    composedControl(regenerate).tabIndex,
  ]).to.deep.equal([-1, 0, -1]);

  down!.dispatchEvent(
    new KeyboardEvent("keydown", {
      key: "ArrowRight",
      bubbles: true,
      composed: true,
    })
  );
  expect(el.shadowRoot!.activeElement === regenerate).to.equal(true);
  expect([
    up!.tabIndex,
    down!.tabIndex,
    composedControl(regenerate).tabIndex,
  ]).to.deep.equal([-1, -1, 0]);
});

it("treats both enabled controls inside a slotted composite as distinct toolbar stops", async () => {
  const el = (await fixture(html`
    <lr-message-actions .controls=${["regenerate"]}>
      <lr-branch-picker index="1" count="3"></lr-branch-picker>
    </lr-message-actions>
  `)) as LyraMessageActions;
  const picker = el.querySelector("lr-branch-picker") as HTMLElement & {
    updateComplete: Promise<unknown>;
  };
  await picker.updateComplete;
  await Promise.resolve();
  const [previous, next] = [
    ...picker.shadowRoot!.querySelectorAll<HTMLButtonElement>("button"),
  ];
  const regenerate = el.shadowRoot!.querySelector<HTMLButtonElement>(
    '[part~="regenerate-button"]'
  )!;

  regenerate.focus();
  regenerate.dispatchEvent(
    new KeyboardEvent("keydown", {
      key: "ArrowRight",
      bubbles: true,
      composed: true,
    })
  );
  expect(picker.shadowRoot!.activeElement === previous).to.equal(true);
  previous!.dispatchEvent(
    new KeyboardEvent("keydown", {
      key: "ArrowRight",
      bubbles: true,
      composed: true,
    })
  );
  expect(picker.shadowRoot!.activeElement === next).to.equal(true);
});

it("navigates a closed-shadow custom composite only through the logical-action protocol", async () => {
  const el = (await fixture(html`
    <lr-message-actions .controls=${["regenerate"]}>
      <test-closed-toolbar-provider></test-closed-toolbar-provider>
    </lr-message-actions>
  `)) as LyraMessageActions;
  const provider = el.querySelector(
    "test-closed-toolbar-provider"
  ) as ClosedToolbarProvider;
  const regenerate = el.shadowRoot!.querySelector<HTMLButtonElement>(
    '[part~="regenerate-button"]'
  )!;
  await waitUntil(
    () => composedControl(regenerate).tabIndex === 0 && provider.actionTabIndex === -1
  );

  regenerate.dispatchEvent(
    new KeyboardEvent("keydown", {
      key: "ArrowRight",
      bubbles: true,
      composed: true,
    })
  );
  expect(provider.actionFocused).to.be.true;
  expect(provider.actionTabIndex).to.equal(0);

  provider.setUnavailable(true);
  await waitUntil(() => composedControl(regenerate).tabIndex === 0);
  expect(provider.actionTabIndex).to.equal(0);
});

it('omits provider actions with blank identities before roving focus', async () => {
  const el = (await fixture(html`
    <lr-message-actions .controls=${['regenerate']}>
      <test-closed-toolbar-provider></test-closed-toolbar-provider>
    </lr-message-actions>
  `)) as LyraMessageActions;
  const provider = el.querySelector('test-closed-toolbar-provider') as ClosedToolbarProvider;
  (provider.action as { id: string }).id = '   ';
  provider.setUnavailable(false);
  await el.updateComplete;

  const regenerate = el.shadowRoot!.querySelector<HTMLButtonElement>('[part~="regenerate-button"]')!;
  regenerate.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true, composed: true }));
  expect(el.shadowRoot!.activeElement === regenerate).to.equal(true);
  expect(provider.actionFocused).to.equal(false);
});

it("ArrowLeft/ArrowRight swap under RTL", async () => {
  const el = (await fixture(
    html`<lr-message-actions
      dir="rtl"
      .controls=${["regenerate", "edit"]}
    ></lr-message-actions>`
  )) as LyraMessageActions;
  await el.updateComplete;
  const regenerate = el.shadowRoot!.querySelector(
    '[part~="regenerate-button"]'
  ) as HTMLButtonElement;
  const edit = el.shadowRoot!.querySelector(
    '[part~="edit-button"]'
  ) as HTMLButtonElement;
  el.shadowRoot!.querySelector('[part="base"]')!.dispatchEvent(
    new KeyboardEvent("keydown", {
      key: "ArrowLeft",
      bubbles: true,
      composed: true,
    })
  );
  await el.updateComplete;
  expect(composedControl(regenerate).tabIndex).to.equal(-1);
  expect(composedControl(edit).tabIndex).to.equal(0);
});

it("Home/End jump roving tabindex to the first/last stop", async () => {
  const el = (await fixture(
    html`<lr-message-actions
      copy-text="x"
      .controls=${["copy", "regenerate", "edit"]}
    ></lr-message-actions>`
  )) as LyraMessageActions;
  await el.updateComplete;
  const base = el.shadowRoot!.querySelector('[part="base"]')!;
  base.dispatchEvent(
    new KeyboardEvent("keydown", { key: "End", bubbles: true, composed: true })
  );
  await el.updateComplete;
  expect(
    composedControl(el.shadowRoot!.querySelector('[part~="edit-button"]')!).tabIndex
  ).to.equal(0);

  base.dispatchEvent(
    new KeyboardEvent("keydown", { key: "Home", bubbles: true, composed: true })
  );
  await el.updateComplete;
  const copy = el.shadowRoot!.querySelector("lr-copy-button") as HTMLElement;
  expect(copyControl(copy).tabIndex).to.equal(0);
  expect(
    composedControl(el.shadowRoot!.querySelector('[part~="regenerate-button"]')!).tabIndex
  ).to.equal(-1);
});

it("slotted controls participate in arrow-key navigation", async () => {
  const el = (await fixture(
    html`<lr-message-actions .controls=${["regenerate"]}
      ><lr-branch-picker index="0" count="3"></lr-branch-picker
    ></lr-message-actions>`
  )) as LyraMessageActions;
  await el.updateComplete;
  const base = el.shadowRoot!.querySelector('[part="base"]')!;
  base.dispatchEvent(
    new KeyboardEvent("keydown", {
      key: "ArrowRight",
      bubbles: true,
      composed: true,
    })
  );
  await el.updateComplete;
  const branchPicker = el.querySelector("lr-branch-picker")!;
  expect(branchPicker.shadowRoot!.activeElement != null).to.equal(true);
});

it("excludes inert slotted controls and keeps exactly one usable roving fallback", async () => {
  const el = (await fixture(html`
    <lr-message-actions>
      <button id="inert-message-action" inert>Unavailable</button>
      <button id="usable-message-action">Available</button>
    </lr-message-actions>
  `)) as LyraMessageActions;
  await el.updateComplete;
  await Promise.resolve();

  const usable = el.querySelector<HTMLButtonElement>("#usable-message-action")!;
  expect(usable.tabIndex).to.equal(0);
  el.shadowRoot!.querySelector('[part="base"]')!.dispatchEvent(
    new KeyboardEvent("keydown", { key: "Home", bubbles: true, composed: true })
  );
  expect(el.ownerDocument.activeElement === usable).to.be.true;
});

it("rejects decorative and aria-hidden slotted roots instead of accepting their focus method", async () => {
  const el = (await fixture(html`
    <lr-message-actions>
      <span id="decorative-message-action">Decoration</span>
      <span aria-hidden=" TRUE "
        ><button id="hidden-message-action">Hidden</button></span
      >
      <button id="visible-message-action">Visible</button>
    </lr-message-actions>
  `)) as LyraMessageActions;
  await el.updateComplete;
  await Promise.resolve();

  const visible = el.querySelector<HTMLButtonElement>(
    "#visible-message-action"
  )!;
  expect(visible.tabIndex).to.equal(0);
  el.shadowRoot!.querySelector('[part="base"]')!.dispatchEvent(
    new KeyboardEvent("keydown", { key: "End", bubbles: true, composed: true })
  );
  expect(el.ownerDocument.activeElement === visible).to.be.true;
});

it("live-reconciles every authored availability and actionability change without stale tab stops", async () => {
  const el = (await fixture(html`
    <lr-message-actions>
      <button id="first-live-message-action">First</button>
      <button id="second-live-message-action">Second</button>
      <span id="promoted-live-message-action">Promoted</span>
    </lr-message-actions>
  `)) as LyraMessageActions;
  const first = el.querySelector<HTMLButtonElement>(
    "#first-live-message-action"
  )!;
  const second = el.querySelector<HTMLButtonElement>(
    "#second-live-message-action"
  )!;
  const promoted = el.querySelector<HTMLElement>(
    "#promoted-live-message-action"
  )!;
  await waitUntil(() => first.tabIndex === 0);

  first.disabled = true;
  await waitUntil(() => second.tabIndex === 0);
  expect(first.getAttribute('tabindex')).to.equal(null);

  second.setAttribute("aria-disabled", " TRUE ");
  await waitUntil(() => second.getAttribute('tabindex') === null);

  first.disabled = false;
  second.removeAttribute("aria-disabled");
  await waitUntil(() => first.tabIndex === 0);
  first.hidden = true;
  await waitUntil(() => second.tabIndex === 0);
  second.inert = true;
  await waitUntil(() => second.getAttribute('tabindex') === null);

  promoted.setAttribute("tabindex", "-1");
  await waitUntil(() => promoted.tabIndex === 0);
  promoted.removeAttribute("tabindex");
  await waitUntil(() => promoted.tabIndex === -1);
  expect(
    promoted.tabIndex,
    "a node that stops being actionable is cleared"
  ).to.equal(-1);
});

it("drops a role-only action when its authored actionability is removed", async () => {
  const el = (await fixture(html`
    <lr-message-actions>
      <span id="role-only-message-action" role="button">Role action</span>
      <button id="native-message-fallback">Native fallback</button>
    </lr-message-actions>
  `)) as LyraMessageActions;
  const roleAction = el.querySelector<HTMLElement>(
    "#role-only-message-action"
  )!;
  const fallback = el.querySelector<HTMLButtonElement>(
    "#native-message-fallback"
  )!;
  await waitUntil(() => roleAction.tabIndex === 0);

  roleAction.removeAttribute("role");
  await waitUntil(() => fallback.tabIndex === 0);

  expect(roleAction.tabIndex).to.equal(-1);
  expect(fallback.tabIndex).to.equal(0);
});

it("repairs focus after a focused slotted action is removed or becomes unavailable", async () => {
  const el = (await fixture(html`
    <lr-message-actions>
      <button id="removed-live-message-action">Removed</button>
      <button id="surviving-live-message-action">Survivor</button>
    </lr-message-actions>
  `)) as LyraMessageActions;
  const removed = el.querySelector<HTMLButtonElement>(
    "#removed-live-message-action"
  )!;
  const survivor = el.querySelector<HTMLButtonElement>(
    "#surviving-live-message-action"
  )!;
  const base = el.shadowRoot!.querySelector<HTMLElement>('[part="base"]')!;
  await waitUntil(() => removed.tabIndex === 0);

  removed.focus();
  removed.remove();
  await waitUntil(() => el.ownerDocument.activeElement === survivor);
  expect(survivor.tabIndex).to.equal(0);

  survivor.setAttribute("aria-disabled", "true");
  await waitUntil(() => el.shadowRoot!.activeElement === base);
  expect(survivor.getAttribute('tabindex')).to.equal(null);
});

it("leaves the focus where a handler put it while a removed action hands it on", async () => {
  const wrapper = await fixture(html`
    <div><lr-message-actions><button>Removed</button><button>Survivor</button></lr-message-actions><input aria-label="Outside"></div>
  `);
  const el = wrapper.querySelector("lr-message-actions")!;
  const outside = wrapper.querySelector("input")!;
  const removed = el.querySelector("button")!;
  await waitUntil(() => removed.tabIndex === 0);
  removed.focus();
  let handled = 0;
  el.addEventListener("focusin", () => { handled += 1; outside.focus(); });
  removed.remove();
  await waitUntil(() => el.ownerDocument.activeElement === outside);
  await aTimeout(0);
  await aTimeout(0);
  expect(handled).to.equal(1);
  expect(el.ownerDocument.activeElement === outside).to.equal(true);
});

it("does not steal newer external focus while live action availability reconciles", async () => {
  const wrapper = await fixture(html`
    <div>
      <lr-message-actions
        ><button id="invalidated-message-action">
          Action
        </button></lr-message-actions
      >
      <button id="outside-message-actions">Outside</button>
    </div>
  `);
  const el = wrapper.querySelector("lr-message-actions") as LyraMessageActions;
  const action = wrapper.querySelector<HTMLButtonElement>(
    "#invalidated-message-action"
  )!;
  const outside = wrapper.querySelector<HTMLButtonElement>(
    "#outside-message-actions"
  )!;
  await waitUntil(() => action.tabIndex === 0);

  action.focus();
  action.hidden = true;
  outside.focus();
  await aTimeout(0);
  await aTimeout(0);

  expect(el.ownerDocument.activeElement === outside).to.equal(true);
});

it('preserves a consumer tabindex change while later plain toolbar actions remain navigable', async () => {
  const el = await fixture<LyraMessageActions>(html`<lr-message-actions>
    <button id="consumer-stop">Consumer</button><button id="surviving-stop">Survivor</button>
  </lr-message-actions>`);
  const consumer = el.querySelector<HTMLButtonElement>('#consumer-stop')!;
  const survivor = el.querySelector<HTMLButtonElement>('#surviving-stop')!;
  await waitUntil(() => consumer.tabIndex === 0);
  consumer.tabIndex = 4;
  await aTimeout(0);
  el.shadowRoot!.querySelector('[part="base"]')!.dispatchEvent(new KeyboardEvent('keydown', {
    key: 'End', bubbles: true, composed: true,
  }));
  expect(consumer.tabIndex).to.equal(4);
  expect(survivor.tabIndex).to.equal(0);
  expect(document.activeElement?.id).to.equal('surviving-stop');
});

it('continues navigation when a provider focus operation throws', async () => {
  const el = await fixture<LyraMessageActions>(html`<lr-message-actions>
    <test-closed-toolbar-provider></test-closed-toolbar-provider><button id="focus-fallback">Fallback</button>
  </lr-message-actions>`);
  const provider = el.querySelector('test-closed-toolbar-provider') as ClosedToolbarProvider;
  provider.action.focus = (): never => { throw new Error('provider focus unavailable'); };
  const base = el.shadowRoot!.querySelector('[part="base"]')!;
  base.dispatchEvent(new KeyboardEvent('keydown', { key: 'Home', bubbles: true, composed: true }));
  base.dispatchEvent(new KeyboardEvent('keydown', { key: 'End', bubbles: true, composed: true }));
  expect(document.activeElement?.id).to.equal('focus-fallback');
});

it("ignores keys a slotted control already handled, that come from a text field, or from an open menu", async () => {
  const el = (await fixture(html`
    <lr-message-actions .controls=${["regenerate"]}>
      <button id="handled" type="button">Handled</button>
      <input id="field" value="hello" />
      <div role="menu"><button id="menu-item" role="menuitem" type="button">Item</button></div>
    </lr-message-actions>
  `)) as LyraMessageActions;
  await el.updateComplete;
  await aTimeout(0);

  const handled = el.querySelector<HTMLElement>("#handled")!;
  handled.addEventListener("keydown", (event) => event.preventDefault());
  handled.focus();
  handled.dispatchEvent(new KeyboardEvent("keydown", { key: "Home", bubbles: true, composed: true, cancelable: true }));
  await aTimeout(0);
  expect(document.activeElement === handled, "a handled key stays with its control").to.be.true;

  const field = el.querySelector<HTMLInputElement>("#field")!;
  field.focus();
  const fieldKey = new KeyboardEvent("keydown", { key: "ArrowLeft", bubbles: true, composed: true, cancelable: true });
  field.dispatchEvent(fieldKey);
  await aTimeout(0);
  expect(fieldKey.defaultPrevented).to.be.false;
  expect(document.activeElement === field).to.be.true;

  const item = el.querySelector<HTMLElement>("#menu-item")!;
  item.focus();
  const menuKey = new KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true, composed: true, cancelable: true });
  item.dispatchEvent(menuKey);
  await aTimeout(0);
  expect(menuKey.defaultPrevented, "a menu item is not a roving stop").to.be.false;
  expect(document.activeElement === item).to.be.true;
});

it('reconciles toolbar stops even when a slotted child updateComplete throws or rejects', async () => {
  const el = await fixture<LyraMessageActions>(html`
    <lr-message-actions .controls=${['regenerate']}>
      <button id="throwing-child" type="button">Throwing</button>
      <button id="rejecting-child" type="button">Rejecting</button>
    </lr-message-actions>
  `);
  const throwing = el.querySelector<HTMLElement>('#throwing-child')!;
  const rejecting = el.querySelector<HTMLElement>('#rejecting-child')!;
  Object.defineProperty(throwing, 'updateComplete', {
    configurable: true,
    get() { throw new Error('getter failed'); },
  });
  Object.defineProperty(rejecting, 'updateComplete', {
    configurable: true,
    value: Promise.reject(new Error('rejected update')),
  });
  await (el as unknown as { reconcileStopsAfterChildren(): Promise<void> }).reconcileStopsAfterChildren();
  expect(throwing.tabIndex === 0 || throwing.tabIndex === -1).to.equal(true);
  expect(rejecting.tabIndex === 0 || rejecting.tabIndex === -1).to.equal(true);
});

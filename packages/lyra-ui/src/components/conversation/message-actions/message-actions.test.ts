import {
  aTimeout,
  fixture,
  expect,
  html,
  oneEvent,
  waitUntil,
} from "@open-wc/testing";
import { sendKeys } from '@web/test-runner-commands';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import "../../lr-message-actions.js";
import "../../lr-branch-picker.js";
import type { LyraMessageActions } from "../../lr-message-actions.js";
import type { LyraToolbarAction } from "../../../internal/toolbar-actions.js";
import { forceCoarsePointer } from '../../../../test/coarse-pointer-media.js';

it('projects a live host description onto the toolbar role owner', async function () {
  if (!('ariaDescribedByElements' in HTMLElement.prototype)) this.skip();
  const wrapper = await fixture<HTMLDivElement>(html`<div>
    <p id="message-actions-help">Choose an action</p>
    <lr-message-actions aria-describedby="message-actions-help"></lr-message-actions>
  </div>`);
  const host = wrapper.querySelector<LyraMessageActions>('lr-message-actions')!;
  const help = wrapper.querySelector<HTMLElement>('#message-actions-help')!;
  const toolbar = host.shadowRoot!.querySelector<HTMLElement>('[role="toolbar"]')!;
  const includesHelp = (): boolean =>
    toolbar.ariaDescribedByElements?.includes(help) === true ||
    (toolbar.getAttribute('aria-describedby')?.split(/\s+/).includes(help.id) ?? false);
  expect(includesHelp()).to.equal(true);
  host.removeAttribute('aria-describedby');
  await waitUntil(() => !includesHelp());
  expect(includesHelp()).to.equal(false);
});

class ClosedToolbarProvider extends HTMLElement {
  private readonly trigger: HTMLButtonElement;
  private unavailable = false;
  readonly action: LyraToolbarAction;

  constructor() {
    super();
    const root = this.attachShadow({ mode: "closed" });
    this.trigger = document.createElement("button");
    this.trigger.textContent = "Closed action";
    root.append(this.trigger);
    const host = this;
    this.action = {
      id: "closed-action",
      get disabled() {
        return host.unavailable;
      },
      focus(options) {
        host.trigger.focus(options);
      },
      setTabIndex(tabIndex) {
        host.trigger.tabIndex = tabIndex;
      },
      matchesEventPath(path) {
        return path.includes(host.trigger);
      },
    };
  }

  getToolbarActions(): readonly LyraToolbarAction[] {
    return [this.action];
  }

  get actionTabIndex(): number {
    return this.trigger.tabIndex;
  }

  get actionFocused(): boolean {
    return (
      this.trigger.getRootNode() instanceof ShadowRoot &&
      (this.trigger.getRootNode() as ShadowRoot).activeElement === this.trigger
    );
  }

  setUnavailable(value: boolean): void {
    this.unavailable = value;
    this.dispatchEvent(
      new CustomEvent("lr-toolbar-actions-change", {
        bubbles: true,
        composed: true,
      })
    );
  }
}

if (!customElements.get("test-closed-toolbar-provider")) {
  customElements.define("test-closed-toolbar-provider", ClosedToolbarProvider);
}

/** The native control inside a composed `<lr-icon-button>`: the node that actually paints and that
 *  the toolbar leases the roving tab stop of. `[part~="...-button"]` is the icon-button HOST, which
 *  owns the part names, the accessible name and the activation API but no tab stop of its own. */
const composedControl = (host: Element): HTMLButtonElement =>
  host.shadowRoot!.querySelector('[part~="button"]') as HTMLButtonElement;

/** `<lr-copy-button>`'s built-in trigger is likewise a composed `<lr-icon-button>`. */
const copyControl = (copy: Element): HTMLButtonElement =>
  composedControl(copy.shadowRoot!.querySelector('[part~="base"]') as Element);

it("does not apply inline-size containment that collapses intrinsic inline layout", async () => {
  const el = (await fixture(
    html`<lr-message-actions
      style="inline-size: 160px;"
      .controls=${["regenerate", "edit"]}
    ></lr-message-actions>`
  )) as LyraMessageActions;
  expect(getComputedStyle(el).containerType).to.equal("normal");
  const base = el.shadowRoot!.querySelector('[part="base"]') as HTMLElement;
  expect(base.scrollWidth).to.be.at.most(el.clientWidth);
});

it("normalizes duplicate built-in controls before rendering and activation", async () => {
  const el = (await fixture(html`<lr-message-actions
    .controls=${["edit", "edit", "regenerate", "regenerate"]}
  ></lr-message-actions>`)) as LyraMessageActions;
  expect(el.shadowRoot!.querySelectorAll('[part="edit-button"]')).to.have.lengthOf(1);
  expect(el.shadowRoot!.querySelectorAll('[part="regenerate-button"]')).to.have.lengthOf(1);

  let edits = 0;
  el.addEventListener("lr-edit", () => edits++);
  el.shadowRoot!.querySelector<HTMLButtonElement>('[part="edit-button"]')!.click();
  expect(edits).to.equal(1);
});

it("renders no built-ins by default and no copy button without copyText", async () => {
  const el = (await fixture(
    html`<lr-message-actions></lr-message-actions>`
  )) as LyraMessageActions;
  expect(
    el.shadowRoot!.querySelector('[part="base"]')!.children.length
  ).to.equal(1); // just the <slot>

  const withCopyControlOnly = (await fixture(
    html`<lr-message-actions .controls=${["copy"]}></lr-message-actions>`
  )) as LyraMessageActions;
  expect(
    withCopyControlOnly.shadowRoot!.querySelector("lr-copy-button") == null
  ).to.be.true;
});

it("renders built-ins in the order controls lists them", async () => {
  const el = (await fixture(
    html`<lr-message-actions
      copy-text="hello"
      .controls=${["feedback", "copy", "regenerate"]}
    ></lr-message-actions>`
  )) as LyraMessageActions;
  const base = el.shadowRoot!.querySelector('[part="base"]')!;
  const order = [...base.children].map((c) => c.tagName.toLowerCase());
  expect(order).to.deep.equal([
    "lr-message-feedback",
    "lr-copy-button",
    "lr-icon-button",
    "slot",
  ]);
});

it("lr-copy bubbles from the embedded copy button, exactly once", async () => {
  const el = (await fixture(
    html`<lr-message-actions
      copy-text="hi there"
      .controls=${["copy"]}
    ></lr-message-actions>`
  )) as LyraMessageActions;
  const originalClipboard = Object.getOwnPropertyDescriptor(
    navigator,
    "clipboard"
  );
  let count = 0;
  let detail: { ok: true; text: string } | undefined;
  el.addEventListener("lr-copy", (e) => {
    count++;
    detail = (e as CustomEvent).detail;
  });
  Object.defineProperty(navigator, "clipboard", {
    configurable: true,
    value: { writeText: () => Promise.resolve() },
  });
  try {
    const copied = oneEvent(el, "lr-copy");
    copyControl(el.shadowRoot!.querySelector("lr-copy-button")!).click();
    await copied;
    expect(count).to.equal(1);
    expect(detail).to.deep.equal({ ok: true, text: "hi there" });
    expect(Object.isFrozen(detail)).to.be.true;
  } finally {
    if (originalClipboard) {
      Object.defineProperty(navigator, "clipboard", originalClipboard);
    } else {
      Reflect.deleteProperty(navigator, "clipboard");
    }
  }
});

it("surfaces the embedded copy button's complete clipboard failure contract", async () => {
  const el = (await fixture(
    html`<lr-message-actions
      copy-text="restricted"
      .controls=${["copy"]}
    ></lr-message-actions>`
  )) as LyraMessageActions;
  const originalClipboard = Object.getOwnPropertyDescriptor(
    navigator,
    "clipboard"
  );
  const error = new DOMException("denied", "NotAllowedError");
  Object.defineProperty(navigator, "clipboard", {
    configurable: true,
    value: { writeText: () => Promise.reject(error) },
  });
  try {
    const genericFailure = oneEvent(el, "lr-error");
    const detailedFailure = oneEvent(el, "lr-copy-error");
    copyControl(el.shadowRoot!.querySelector("lr-copy-button")!).click();
    const [genericEvent, detailedEvent] = await Promise.all([
      genericFailure,
      detailedFailure,
    ]);
    expect(genericEvent.detail).to.equal(null);
    expect(detailedEvent.detail.ok).to.be.false;
    expect(detailedEvent.detail.text).to.equal("restricted");
    expect(detailedEvent.detail.reason).to.equal("denied");
    expect(detailedEvent.detail.error === error).to.be.true;
    expect(Object.isFrozen(detailedEvent.detail)).to.be.true;
  } finally {
    if (originalClipboard) {
      Object.defineProperty(navigator, "clipboard", originalClipboard);
    } else {
      Reflect.deleteProperty(navigator, "clipboard");
    }
  }
});

it("localizes the regenerate/edit buttons and the toolbar accessible name with the built-in English fallback and via .strings override", async () => {
  const el = (await fixture(
    html`<lr-message-actions
      .controls=${["regenerate", "edit"]}
    ></lr-message-actions>`
  )) as LyraMessageActions;
  const base = el.shadowRoot!.querySelector('[part="base"]')!;
  const regenerate = el.shadowRoot!.querySelector(
    '[part~="regenerate-button"]'
  )!;
  const edit = el.shadowRoot!.querySelector('[part~="edit-button"]')!;
  expect(base.getAttribute("aria-label")).to.equal("Message actions");
  expect(regenerate.getAttribute("aria-label")).to.equal("Regenerate response");
  expect(edit.getAttribute("aria-label")).to.equal("Edit message");

  el.strings = {
    messageActionsLabel: "Actions sur le message",
    regenerateResponse: "Régénérer la réponse",
    editMessage: "Modifier le message",
  };
  await el.updateComplete;
  expect(base.getAttribute("aria-label")).to.equal("Actions sur le message");
  expect(regenerate.getAttribute("aria-label")).to.equal(
    "Régénérer la réponse"
  );
  expect(edit.getAttribute("aria-label")).to.equal("Modifier le message");
});

it("fires lr-regenerate and lr-edit with no detail", async () => {
  const el = (await fixture(
    html`<lr-message-actions
      .controls=${["regenerate", "edit"]}
    ></lr-message-actions>`
  )) as LyraMessageActions;
  const regeneratePromise = oneEvent(el, "lr-regenerate");
  (
    el.shadowRoot!.querySelector(
      '[part~="regenerate-button"]'
    ) as HTMLButtonElement
  ).click();
  // CustomEventInit's `detail` defaults to null; passing `detail: undefined` through to the
  // constructor (this.emit()'s call site here passes no detail argument at all) is normalized to
  // that same default by the platform -- matches this codebase's existing no-detail-event
  // assertions (e.g. attachment-trigger.test.ts, menu-item.test.ts) rather than `undefined`.
  expect((await regeneratePromise).detail).to.be.null;

  const editPromise = oneEvent(el, "lr-edit");
  (
    el.shadowRoot!.querySelector('[part~="edit-button"]') as HTMLButtonElement
  ).click();
  expect((await editPromise).detail).to.be.null;
});

it("the feedback built-in is thumbs-only: no detail configuration is forwarded", async () => {
  const el = (await fixture(
    html`<lr-message-actions .controls=${["feedback"]}></lr-message-actions>`
  )) as LyraMessageActions;
  const feedback = el.shadowRoot!.querySelector(
    "lr-message-feedback"
  ) as HTMLElement & {
    detail?: unknown;
  };
  expect(feedback.detail).to.be.undefined;
  expect(feedback.shadowRoot!.querySelector('[part="panel"]') == null).to.be
    .true;
});

it("forwards feedbackRating to the embedded feedback built-in", async () => {
  const el = (await fixture(
    html`<lr-message-actions
      .controls=${["feedback"]}
      feedback-rating="up"
    ></lr-message-actions>`
  )) as LyraMessageActions;
  const feedback = el.shadowRoot!.querySelector(
    "lr-message-feedback"
  ) as HTMLElement & { rating: string };
  expect(feedback.rating).to.equal("up");
});

it("the built-in feedback owns wrapper-domain change and terminal submit events", async () => {
  const el = (await fixture(
    html`<lr-message-actions .controls=${["feedback"]}></lr-message-actions>`
  )) as LyraMessageActions;
  const changePromise = oneEvent(el, "lr-feedback-change");
  const submitPromise = oneEvent(el, "lr-feedback-submit-request");
  // `[part="down-button"]` lives inside the embedded lr-message-feedback's own shadow root, one
  // level deeper than lr-message-actions' -- a shadow-piercing part selector needs the extra hop.
  const feedback = el.shadowRoot!.querySelector(
    "lr-message-feedback"
  ) as HTMLElement;
  (
    feedback.shadowRoot!.querySelector(
      '[part="down-button"]'
    ) as HTMLButtonElement
  ).click();
  expect((await changePromise).detail).to.deep.equal({ rating: "down" });
  const submit = (await submitPromise).detail;
  expect({
    rating: submit.rating,
    reasonIds: submit.reasonIds,
    comment: submit.comment,
  }).to.deep.equal({
    rating: "down",
    reasonIds: [],
    comment: "",
  });
  expect(submit.submissionId).to.match(/^lr-message-feedback-submission-/);
});

it('proxies only the current built-in feedback transaction without re-emitting its one bubbled event', async () => {
  const el = (await fixture(html`
    <lr-message-actions .controls=${['feedback']}></lr-message-actions>
  `)) as LyraMessageActions;
  let events = 0;
  let pendingChangeEvents = 0;
  let submissionId = '';
  el.addEventListener('lr-feedback-pending-change', () => {
    pendingChangeEvents += 1;
  });
  el.addEventListener('lr-feedback-submit-request', (event) => {
    events += 1;
    event.preventDefault();
    submissionId = (event as CustomEvent<{ readonly submissionId: string }>).detail
      .submissionId;
  });
  const feedback = el.shadowRoot!.querySelector(
    'lr-message-feedback',
  ) as HTMLElement;
  const down = feedback.shadowRoot!.querySelector(
    '[part="down-button"]',
  ) as HTMLButtonElement;

  down.click();

  expect(events).to.equal(1);
  expect(el.feedbackPending).to.be.true;
  expect(el.hasAttribute('feedback-pending')).to.be.false;
  expect(pendingChangeEvents).to.equal(0);
  expect(el.finalizePendingSubmit('wrong')).to.be.false;
  expect(el.finalizePendingSubmit(submissionId)).to.be.true;
  await el.updateComplete;
  await aTimeout(0);

  down.click();
  expect(el.feedbackPending).to.be.true;
  el.controls = [];
  await el.updateComplete;

  expect(el.feedbackPending).to.be.false;
  expect(el.revertPendingSubmit(submissionId)).to.be.false;
});

it("contains colliding feedback events from slotted children at the slot boundary", async () => {
  const el = (await fixture(html`
    <lr-message-actions>
      <button id="custom-feedback-source">Custom action</button>
    </lr-message-actions>
  `)) as LyraMessageActions;
  const child = el.querySelector("#custom-feedback-source")!;
  let direct = 0;
  let wrapper = 0;
  child.addEventListener("lr-feedback-change", () => direct++);
  el.addEventListener("lr-feedback-change", () => wrapper++);
  child.dispatchEvent(
    new CustomEvent("lr-feedback-change", {
      detail: { unrelated: true },
      bubbles: true,
      composed: true,
    })
  );
  expect(direct).to.equal(1);
  expect(wrapper).to.equal(0);
});

it('is role="toolbar" with a localized default label, or a custom label override', async () => {
  const el = (await fixture(
    html`<lr-message-actions></lr-message-actions>`
  )) as LyraMessageActions;
  const base = el.shadowRoot!.querySelector('[part="base"]')!;
  expect(base.getAttribute("role")).to.equal("toolbar");
  expect(base.getAttribute("aria-label")).to.equal("Message actions");

  const labeled = (await fixture(
    html`<lr-message-actions
      label="Assistant reply actions"
    ></lr-message-actions>`
  )) as LyraMessageActions;
  expect(
    labeled
      .shadowRoot!.querySelector('[part="base"]')!
      .getAttribute("aria-label")
  ).to.equal("Assistant reply actions");
});

it('suppresses the localized default label when label is explicitly empty', async () => {
  const el = (await fixture(
    html`<lr-message-actions label=""></lr-message-actions>`
  )) as LyraMessageActions;
  expect(
    el.shadowRoot!.querySelector('[part="base"]')!.getAttribute("aria-label")
  ).to.equal("");
});

it('reads back an omitted label as undefined, not the empty string', async () => {
  const el = (await fixture(
    html`<lr-message-actions></lr-message-actions>`
  )) as LyraMessageActions;
  expect(el.label).to.equal(undefined);
});

it("forwards a host aria-label to the toolbar, winning over label", async () => {
  const el = (await fixture(
    html`<lr-message-actions
      aria-label="Reply toolbar"
      label="Assistant reply actions"
    ></lr-message-actions>`
  )) as LyraMessageActions;
  expect(el.accessibleLabel).to.equal("Reply toolbar");
  expect(
    el.shadowRoot!.querySelector('[role="toolbar"]')!.getAttribute("aria-label")
  ).to.equal("Reply toolbar");

  el.accessibleLabel = "";
  await el.updateComplete;
  expect(
    el.shadowRoot!.querySelector('[role="toolbar"]')!.getAttribute("aria-label")
  ).to.equal("");

  el.accessibleLabel = null;
  await el.updateComplete;
  expect(
    el.shadowRoot!.querySelector('[role="toolbar"]')!.getAttribute("aria-label")
  ).to.equal("Assistant reply actions");
});

it('restores a departed direct action’s authored tabindex unless a consumer took it over', async () => {
  const el = (await fixture(html`
    <lr-message-actions>
      <button id="leased-message-action" tabindex="7">Leased action</button>
      <button id="fallback-message-action">Fallback action</button>
    </lr-message-actions>
  `)) as LyraMessageActions;
  const leased = el.querySelector<HTMLButtonElement>('#leased-message-action')!;
  const fallback = el.querySelector<HTMLButtonElement>('#fallback-message-action')!;
  await waitUntil(() => leased.tabIndex === 0);

  leased.setAttribute('tabindex', '5');
  leased.hidden = true;
  await waitUntil(() => fallback.tabIndex === 0);

  expect(leased.getAttribute('tabindex')).to.equal('5');
});

it('inherits the host font for regenerate and edit controls and their one-em glyphs', async () => {
  const el = (await fixture(html`
    <lr-message-actions
      style="font-size: 20px"
      .controls=${['regenerate', 'edit']}
    ></lr-message-actions>
  `)) as LyraMessageActions;
  const controls = [
    ...el.shadowRoot!.querySelectorAll<HTMLButtonElement>(
      '[part~="regenerate-button"], [part~="edit-button"]'
    ),
  ];

  expect(controls).to.have.length(2);
  for (const control of controls) {
    expect(getComputedStyle(control).fontSize).to.equal('20px');
    expect(getComputedStyle(control.querySelector('svg')!).width).to.equal('20px');
  }
});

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

it("reveal-on-interaction binds to the closest lr-chat-message ancestor", async () => {
  const host = document.createElement("div");
  host.innerHTML =
    "<lr-chat-message><lr-message-actions reveal-on-interaction></lr-message-actions></lr-chat-message>";
  document.body.appendChild(host);
  try {
    const message = host.querySelector("lr-chat-message")!;
    const actions = host.querySelector(
      "lr-message-actions"
    ) as LyraMessageActions;
    await actions.updateComplete;
    expect(actions.hasAttribute("data-revealed")).to.be.false;
    expect(getComputedStyle(actions).opacity).to.equal("0");
    message.dispatchEvent(
      new PointerEvent("pointerenter", { bubbles: true, composed: true })
    );
    await actions.updateComplete;
    expect(actions.hasAttribute("data-revealed")).to.be.true;
    // The opacity change is driven by a CSS transition (--lr-transition-fast); reading
    // getComputedStyle() immediately after the triggering DOM mutation observes a mid-transition
    // value rather than the settled end value (the same class of race app-rail.test.ts documents
    // for its own transitioned transform), so wait past the transition duration first.
    await waitUntil(() => getComputedStyle(actions).opacity === "1", "the toolbar never finished fading in", { timeout: 3000 });
    expect(getComputedStyle(actions).opacity).to.equal("1");
    message.dispatchEvent(
      new PointerEvent("pointerleave", { bubbles: true, composed: true })
    );
    await actions.updateComplete;
    expect(actions.hasAttribute("data-revealed")).to.be.false;
    await waitUntil(() => getComputedStyle(actions).opacity === "0", "the toolbar never finished fading out", { timeout: 3000 });
    expect(getComputedStyle(actions).opacity).to.equal("0");
  } finally {
    host.remove();
  }
});

it("gives the regenerate/edit built-in buttons the shared minimum hit area", async () => {
  const el = (await fixture(
    html`<lr-message-actions
      .controls=${["regenerate", "edit"]}
    ></lr-message-actions>`
  )) as LyraMessageActions;
  const regenerate = el.shadowRoot!.querySelector(
    '[part~="regenerate-button"]'
  ) as HTMLElement;
  const edit = el.shadowRoot!.querySelector(
    '[part~="edit-button"]'
  ) as HTMLElement;

  for (const control of [composedControl(regenerate), composedControl(edit)]) {
    expect(getComputedStyle(control).minInlineSize).to.equal("36px");
    expect(getComputedStyle(control).minBlockSize).to.equal("36px");
  }
});

it("is accessible with every built-in enabled", async () => {
  const el = (await fixture(
    html`<lr-message-actions
      copy-text="hello"
      .controls=${["copy", "regenerate", "edit", "feedback"]}
    ></lr-message-actions>`
  )) as LyraMessageActions;
  await expect(el).to.be.accessible();
});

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

describe('dense-row hit-area override and its coarse-pointer safety net', () => {
  const regenerateButton = (el: LyraMessageActions): Element =>
    el.shadowRoot!.querySelector('[part~="regenerate-button"]')!;

  it('renders the ordinary 36px floor on a built-in action with no override', async () => {
    const el = (await fixture(
      html`<lr-message-actions .controls=${['regenerate']}></lr-message-actions>`,
    )) as LyraMessageActions;
    const control = composedControl(regenerateButton(el));
    expect(control.getBoundingClientRect().width).to.equal(36);
    expect(control.getBoundingClientRect().height).to.equal(36);
  });

  it('shrinks below the ordinary floor when an ancestor lowers --lr-theme-icon-button-size, for a dense toolbar', async () => {
    const wrapper = (await fixture(html`
      <div style="--lr-theme-icon-button-size: 1.5rem">
        <lr-message-actions .controls=${['regenerate']}></lr-message-actions>
      </div>
    `)) as HTMLElement;
    const el = wrapper.querySelector('lr-message-actions') as LyraMessageActions;
    const control = composedControl(regenerateButton(el));
    expect(control.getBoundingClientRect().width).to.equal(24);
    expect(control.getBoundingClientRect().height).to.equal(24);
  });

  it('reaches the same composed control directly through the forwarded regenerate-button-control part', async () => {
    const style = document.createElement('style');
    style.textContent =
      'lr-message-actions.dense::part(regenerate-button-control) { min-inline-size: 24px; min-block-size: 24px; }';
    document.head.append(style);
    try {
      const el = (await fixture(
        html`<lr-message-actions class="dense" .controls=${['regenerate']}></lr-message-actions>`,
      )) as LyraMessageActions;
      const control = composedControl(regenerateButton(el));
      expect(control.getBoundingClientRect().width).to.equal(24);
      expect(control.getBoundingClientRect().height).to.equal(24);
    } finally {
      style.remove();
    }
  });

  it('ignores the retired regenerate-button__control part', async () => {
    const style = document.createElement('style');
    style.textContent =
      'lr-message-actions.dense::part(regenerate-button__control) { min-inline-size: 24px; min-block-size: 24px; }';
    document.head.append(style);
    try {
      const el = (await fixture(
        html`<lr-message-actions class="dense" .controls=${['regenerate']}></lr-message-actions>`,
      )) as LyraMessageActions;
      const control = composedControl(regenerateButton(el));
      expect(control.getBoundingClientRect().width).to.not.equal(24);
      expect(control.getBoundingClientRect().height).to.not.equal(24);
    } finally {
      style.remove();
    }
  });

  it('grows a dense toolbar back to the platform touch-target floor under a coarse pointer', async () => {
    const wrapper = (await fixture(html`
      <div style="--lr-theme-icon-button-size: 1.5rem">
        <lr-message-actions .controls=${['regenerate']}></lr-message-actions>
      </div>
    `)) as HTMLElement;
    const el = wrapper.querySelector('lr-message-actions') as LyraMessageActions;
    const control = composedControl(regenerateButton(el));
    expect(control.getBoundingClientRect().width, 'shrunk on a fine pointer').to.equal(24);
    const restore = forceCoarsePointer(regenerateButton(el));
    try {
      await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
      expect(control.getBoundingClientRect().width, 'grown back under a coarse pointer').to.equal(44);
      expect(control.getBoundingClientRect().height, 'grown back under a coarse pointer').to.equal(44);
    } finally {
      restore();
    }
  });
});

// A slotted menu opened from a message in a virtualized transcript sits in the browser top layer,
// where Chromium and WebKit stop matching `:focus-within` on the toolbar while focus is inside the
// menu. `reveal-on-interaction` must not hide the trigger of a menu that is still open.
describe("reveal-on-interaction with a slotted menu", () => {
  afterEach(async () => {
    const { resetMouse } = await import("../../../../test/wtr-mouse.js");
    await resetMouse();
  });

  it("stays revealed while a menu opened from the toolbar is open, even after the pointer leaves the message", async () => {
    const { hoverUntilMatched, sendMouse } = await import("../../../../test/wtr-mouse.js");
    await import("../../lr-virtual-list.js");
    await import("../../lr-dropdown.js");
    await import("../../lr-menu.js");
    await import("../../lr-menu-item.js");
    const list = (await fixture(html`
      <lr-virtual-list style="--lr-virtual-list-height:300px; inline-size:420px"></lr-virtual-list>
    `)) as HTMLElement & {
      items: unknown[];
      renderItem: (item: unknown) => unknown;
      updateComplete: Promise<unknown>;
    };
    list.renderItem = (item: unknown) => html`
      <div class="message" data-id=${String(item)} style="padding:8px">
        Message ${String(item)}
        <lr-message-actions reveal-on-interaction>
          <lr-dropdown data-lr-theme-scope placement="bottom-start" style="--lr-transition-fast:0ms">
            <button slot="trigger" type="button" aria-label="More for ${String(item)}">⋮</button>
            <lr-menu label="More">
              <lr-menu-item value="share">Share</lr-menu-item>
              <lr-menu-item value="report">Report</lr-menu-item>
            </lr-menu>
          </lr-dropdown>
        </lr-message-actions>
      </div>`;
    list.items = ["a", "b"];
    await list.updateComplete;
    await waitUntil(() => list.shadowRoot!.querySelector('.message[data-id="a"] lr-message-actions'));
    const message = list.shadowRoot!.querySelector<HTMLElement>('.message[data-id="a"]')!;
    const actions = message.querySelector("lr-message-actions") as LyraMessageActions;
    await actions.updateComplete;
    const dropdown = actions.querySelector("lr-dropdown") as HTMLElement & {
      open: boolean;
      hide(options?: { focusTrigger?: boolean }): Promise<void>;
    };
    const trigger = dropdown.querySelector<HTMLElement>('[slot="trigger"]')!;
    const popup = dropdown.shadowRoot!.querySelector<HTMLElement>('[part~="popup"]')!;

    await hoverUntilMatched(message, "the pointer reached the message");
    await waitUntil(() => actions.hasAttribute("data-revealed"), "hovering the message reveals the toolbar");
    const triggerRect = trigger.getBoundingClientRect();
    await sendMouse({
      type: "click",
      position: [
        Math.round(triggerRect.left + triggerRect.width / 2),
        Math.round(triggerRect.top + triggerRect.height / 2),
      ],
    });
    await waitUntil(
      () => dropdown.open && popup.style.left !== "" && popup.getBoundingClientRect().height > 0,
      "the menu opened"
    );
    await sendMouse({ type: "move", position: [700, 580] });
    await waitUntil(() => !message.matches(":hover"), "the pointer left the message");
    // wait-reason: asserts the menu stays open after the pointer leaves; absence window
    await aTimeout(50);
    expect(dropdown.open, "moving the pointer away does not close the menu").to.equal(true);
    expect(
      actions.hasAttribute("data-revealed"),
      "the toolbar stays revealed while its menu is open"
    ).to.equal(true);

    await dropdown.hide({ focusTrigger: false });
    await waitUntil(
      () => actions.hasAttribute("data-revealed") === actions.matches(":focus-within"),
      "closing the menu hands the reveal back to hover and focus"
    );
  });
});

it('reverts a prevented built-in feedback request and fails closed after its control is removed', async () => {
  const el = await fixture<LyraMessageActions>(html`<lr-message-actions .controls=${['feedback']}></lr-message-actions>`);
  let submissionId = '';
  el.addEventListener('lr-feedback-submit-request', (event) => {
    event.preventDefault();
    submissionId = event.detail.submissionId;
  });
  const feedback = el.shadowRoot!.querySelector('lr-message-feedback')!;
  feedback.shadowRoot!.querySelector<HTMLButtonElement>('[part="down-button"]')!.click();
  expect(el.feedbackPending).to.equal(true);
  expect(el.revertPendingSubmit(submissionId)).to.equal(true);
  expect(el.feedbackPending).to.equal(false);
  el.controls = [];
  await el.updateComplete;
  expect(el.finalizePendingSubmit(submissionId)).to.equal(false);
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

it("binds reveal-on-interaction to the host when the toolbar is a direct child of a shadow root", async () => {
  const host = document.createElement("div");
  document.body.appendChild(host);
  try {
    const root = host.attachShadow({ mode: "open" });
    const actions = document.createElement("lr-message-actions") as LyraMessageActions;
    actions.revealOnInteraction = true;
    root.appendChild(actions);
    await actions.updateComplete;
    expect(actions.hasAttribute("data-revealed")).to.be.false;
    host.dispatchEvent(new PointerEvent("pointerenter"));
    await waitUntil(() => actions.hasAttribute("data-revealed"), "hovering the shadow host reveals the toolbar");
  } finally {
    host.remove();
  }
});

it('disables every built-in action and restores its toolbar stops', async () => {
  const el = await fixture<LyraMessageActions>(html`<lr-message-actions copy-text="Text" .controls=${['copy', 'regenerate', 'edit', 'feedback']}></lr-message-actions>`);
  const base = el.shadowRoot!.querySelector('[part="base"]')!;
  const states = () => [...base.children].filter(child => child.localName !== 'slot').map(child => child.hasAttribute('disabled'));
  let edits = 0;
  el.addEventListener('lr-edit', () => { edits++; });
  el.addEventListener('lr-regenerate', () => { edits++; });
  el.disabled = true;
  for (const part of ['edit-button', 'regenerate-button']) base.querySelector<HTMLElement>(`[part="${part}"]`)!.click();
  await el.updateComplete;
  expect(states()).to.deep.equal([true, true, true, true]);
  expect(base.querySelector('slot')!.inert).to.equal(true);
  el.disabled = false;
  await el.updateComplete;
  expect(states()).to.deep.equal([false, false, false, false]);
  for (const part of ['edit-button', 'regenerate-button']) base.querySelector<HTMLElement>(`[part="${part}"]`)!.click();
  expect(edits).to.equal(2);
});

it('resolves whitespace names on the role owner and preserves an explicitly empty override', async () => {
  const el = await fixture<LyraMessageActions>(html`<lr-message-actions aria-label="   " label="Inbox"
    .strings=${{ messageActionsLabel: 'Localized name' }}></lr-message-actions>`);
  const owner = () => el.shadowRoot!.querySelector('[role="toolbar"]')!.getAttribute('aria-label');
  expect(owner()).to.equal('Inbox');
  el.removeAttribute('aria-label');
  el.label = '   ';
  await el.updateComplete;
  expect(owner()).to.equal('Localized name');
  el.setAttribute('aria-label', '');
  await el.updateComplete;
  expect(owner()).to.equal('');
});

it('inherits the custom gap between actions from its theme scope', async () => {
  const wrapper = await fixture<HTMLElement>(html`
    <div style="--lr-message-actions-gap: 13px">
      <lr-message-actions .controls=${['regenerate', 'edit']}></lr-message-actions>
    </div>
  `);
  const toolbar = wrapper.querySelector('lr-message-actions')!.shadowRoot!.querySelector('[part="base"]')!;
  expect(getComputedStyle(toolbar).columnGap).to.equal('13px');
  wrapper.style.removeProperty('--lr-message-actions-gap');
  wrapper.style.setProperty('--lr-space-2xs', '4px');
  expect(getComputedStyle(toolbar).columnGap).to.equal('4px');
});

it('reveals immediately when reveal-on-interaction turns on while focus is already inside', async () => {
  const wrapper = await fixture<HTMLElement>(html`
    <div>
      <lr-message-actions .controls=${['regenerate', 'edit']}></lr-message-actions>
    </div>
  `);
  const el = wrapper.querySelector('lr-message-actions') as LyraMessageActions;
  await el.updateComplete;
  const button = el.shadowRoot!.querySelector<HTMLElement>('[part~="regenerate-button"]')!;
  button.focus();
  el.revealOnInteraction = true;
  await el.updateComplete;
  expect(el.hasAttribute('data-revealed')).to.equal(true);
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

it('unbinds hover-target listeners on document adoption and guards missing closest()', async () => {
  const host = document.createElement('div');
  document.body.append(host);
  try {
    const el = document.createElement('lr-message-actions') as LyraMessageActions;
    el.revealOnInteraction = true;
    host.append(el);
    await el.updateComplete;
    const other = document.implementation.createHTMLDocument('adopted');
    other.adoptNode(el);
    host.dispatchEvent(new PointerEvent('pointerenter'));
    expect(el.hasAttribute('data-revealed')).to.equal(false);

    // Server-rendering environments omit Element.prototype.closest.
    const probe = document.createElement('lr-message-actions') as LyraMessageActions;
    host.append(probe);
    await probe.updateComplete;
    Object.defineProperty(probe, 'closest', { configurable: true, value: undefined });
    expect(() => (probe as unknown as { bindHoverTarget(): void }).bindHoverTarget()).to.not.throw();
    expect((probe as unknown as { hoverTarget: HTMLElement | null }).hoverTarget === null).to.equal(true);
  } finally {
    host.remove();
  }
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

it('contains lr-toolbar-actions-change from built-in copy, feedback, and slotted controls', async () => {
  let documentEvents = 0;
  let hostEvents = 0;
  const onDocumentEvent = (): void => { documentEvents += 1; };
  const onHostEvent = (): void => { hostEvents += 1; };
  document.addEventListener('lr-toolbar-actions-change', onDocumentEvent);
  try {
    const el = await fixture<LyraMessageActions>(html`
      <lr-message-actions .controls=${['copy', 'feedback']} copy-text="hello">
        <lr-copy-button id="slotted-copy" value="world"></lr-copy-button>
      </lr-message-actions>
    `);
    el.addEventListener('lr-toolbar-actions-change', onHostEvent);
    const builtInCopy = el.shadowRoot!.querySelector<HTMLElement & { updateComplete: Promise<unknown> }>('[part="copy-button"]')!;
    const builtInFeedback = el.shadowRoot!.querySelector<HTMLElement & { updateComplete: Promise<unknown> }>('[part="feedback"]')!;
    const slottedCopy = el.querySelector<HTMLElement & { disabled: boolean; updateComplete: Promise<unknown> }>('#slotted-copy')!;
    await Promise.all([el.updateComplete, builtInCopy.updateComplete, builtInFeedback.updateComplete, slottedCopy.updateComplete]);

    el.disabled = true;
    await Promise.all([el.updateComplete, builtInCopy.updateComplete, builtInFeedback.updateComplete]);
    el.disabled = false;
    await Promise.all([el.updateComplete, builtInCopy.updateComplete, builtInFeedback.updateComplete]);

    slottedCopy.disabled = true;
    await slottedCopy.updateComplete;
    slottedCopy.disabled = false;
    await slottedCopy.updateComplete;
    await aTimeout(0);

    expect(hostEvents).to.equal(0);
    expect(documentEvents).to.equal(0);
  } finally {
    document.removeEventListener('lr-toolbar-actions-change', onDocumentEvent);
  }
});

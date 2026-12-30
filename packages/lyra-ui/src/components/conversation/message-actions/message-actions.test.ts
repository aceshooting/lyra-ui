import {
  aTimeout,
  fixture,
  expect,
  html,
  oneEvent,
  waitUntil,
} from "@open-wc/testing";
import "../../lr-message-actions.js";
import "../../lr-branch-picker.js";
import type { LyraMessageActions } from "../../lr-message-actions.js";
import { forceCoarsePointer } from '../../../../test/coarse-pointer-media.js';
import { composedControl, copyControl } from '../../../../test/message-actions-fixtures.js';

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
    let genericErrors = 0;
    el.addEventListener("lr-error", () => genericErrors++);
    // A capturing listener hears an event before any inner listener could stop it.
    el.parentElement!.addEventListener("lr-error", () => genericErrors++, true);
    const detailedFailure = oneEvent(el, "lr-copy-error");
    copyControl(el.shadowRoot!.querySelector("lr-copy-button")!).click();
    const detailedEvent = await detailedFailure;
    expect(genericErrors).to.equal(0);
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
  for (const blank of ['', ' ']) expect([el.finalizePendingSubmit(blank), el.revertPendingSubmit(blank)]).to.deep.equal([false, false]);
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

it('survives a throwing Proxy assigned to controls', async () => {
  const el = await fixture<LyraMessageActions>(html`<lr-message-actions></lr-message-actions>`);
  const hostile = new Proxy({}, {
    get() { throw new Error('hostile-getter'); },
    ownKeys() { throw new Error('hostile-own-keys'); },
    getOwnPropertyDescriptor() { throw new Error('hostile-descriptor'); },
    has() { throw new Error('hostile-has'); },
  });
  el.controls = hostile as unknown as LyraMessageActions['controls'];
  await el.updateComplete;
  expect(el.shadowRoot!.querySelectorAll('[part="copy-button"], [part="regenerate-button"], [part="edit-button"], [part="feedback"]').length).to.equal(0);
});

describe('forwarded feedback detail configuration', () => {
  it('forwards feedbackDetail, feedbackDetailFor, feedbackReasonIds, feedbackComment, and feedbackWithdrawable to the embedded feedback control', async () => {
    const detail = {
      reasons: [
        { id: 'inaccurate', label: 'Inaccurate' },
        { id: 'incomplete', label: 'Incomplete' },
      ],
      commentable: true,
    };
    const el = await fixture<LyraMessageActions>(html`
      <lr-message-actions
        .controls=${['copy', 'feedback']}
        copy-text="Answer text"
        feedback-rating="down"
        feedback-detail-for="both"
        feedback-comment="Needs sources"
        feedback-withdrawable
        .feedbackDetail=${detail}
        .feedbackReasonIds=${['inaccurate']}
      ></lr-message-actions>
    `);
    const feedback = el.shadowRoot!.querySelector<HTMLElement & {
      rating: string | null;
      detail?: { reasons?: readonly { id: string; label: string }[]; commentable?: boolean };
      detailFor: string;
      reasonIds: readonly string[];
      comment: string;
      withdrawable: boolean;
      updateComplete: Promise<boolean>;
    }>('lr-message-feedback')!;
    await feedback.updateComplete;

    expect(feedback.rating).to.equal('down');
    expect(feedback.detail?.commentable).to.equal(true);
    expect(feedback.detail?.reasons).to.have.lengthOf(2);
    expect(feedback.detailFor).to.equal('both');
    expect(feedback.reasonIds).to.deep.equal(['inaccurate']);
    expect(feedback.comment).to.equal('Needs sources');
    expect(feedback.withdrawable).to.equal(true);

    // Clicking the active down thumb opens the forwarded detail panel prefilled with controlled state.
    feedback.shadowRoot!.querySelector<HTMLButtonElement>('[part="down-button"]')!.click();
    await feedback.updateComplete;
    const panel = feedback.shadowRoot!.querySelector<HTMLElement>('[part="panel"]')!;
    expect(panel.hasAttribute('data-open')).to.equal(true);
    expect(feedback.shadowRoot!.querySelector<HTMLTextAreaElement>('[part="comment"]')!.value).to.equal('Needs sources');

    // Submitting bubbles lr-feedback-submit-request through lr-message-actions.
    const submitPromise = oneEvent(el, 'lr-feedback-submit-request');
    feedback.shadowRoot!.querySelector<HTMLButtonElement>('[part="submit-button"]')!.click();
    const submitEvent = await submitPromise;
    expect(submitEvent.detail.rating).to.equal('down');
    expect(submitEvent.detail.reasonIds).to.deep.equal(['inaccurate']);
    expect(submitEvent.detail.comment).to.equal('Needs sources');

    // Reopening and clicking withdraw bubbles lr-feedback-withdraw-request through lr-message-actions.
    feedback.shadowRoot!.querySelector<HTMLButtonElement>('[part="down-button"]')!.click();
    await feedback.updateComplete;
    const withdrawPromise = oneEvent(el, 'lr-feedback-withdraw-request');
    feedback.shadowRoot!.querySelector<HTMLButtonElement>('[part="withdraw-button"]')!.click();
    const withdrawEvent = await withdrawPromise;
    expect(withdrawEvent.detail.rating).to.equal('down');
    await expect(el).to.be.accessible();
  });

  it('contains slotted lr-feedback-withdraw-request events at the slot boundary', async () => {
    const el = await fixture<LyraMessageActions>(html`
      <lr-message-actions .controls=${['feedback']}>
        <lr-message-feedback id="slotted-fb" rating="up" withdrawable></lr-message-feedback>
      </lr-message-actions>
    `);
    const slotted = el.querySelector<HTMLElement>('#slotted-fb')!;
    let leaked = 0;
    el.addEventListener('lr-feedback-withdraw-request', () => { leaked += 1; });
    let direct = 0;
    slotted.addEventListener('lr-feedback-withdraw-request', () => { direct += 1; });

    slotted.shadowRoot!.querySelector<HTMLButtonElement>('[part="up-button"]')!.click();
    await el.updateComplete;
    expect(direct).to.equal(1);
    expect(leaked).to.equal(0);
  });
});

it('ignores edit and regenerate removed by a capture listener before the click reaches them', async () => {
  const el = await fixture<LyraMessageActions>(html`
    <lr-message-actions .controls=${['edit', 'regenerate']}></lr-message-actions>
  `);
  const actions: string[] = [];
  el.addEventListener('lr-edit', () => actions.push('edit'));
  el.addEventListener('lr-regenerate', () => actions.push('regenerate'));
  const click = (action: string) =>
    el.shadowRoot!.querySelector<HTMLElement>(`[part="${action}-button"]`)!.click();

  el.addEventListener('click', () => { el.controls = ['regenerate']; }, { capture: true, once: true });
  click('edit');
  click('regenerate');
  el.addEventListener('click', () => { el.controls = []; }, { capture: true, once: true });
  click('regenerate');
  expect(actions).to.deep.equal(['regenerate']);
});

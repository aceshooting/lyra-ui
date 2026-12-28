import { withClipboard } from '../../../../test/clipboard.js';
import { aTimeout, expect, fixture, html, oneEvent, waitUntil } from '@open-wc/testing';
import { layoutPassDone } from "../../../../test/layout-pass.js";
import '../../lr-selection-toolbar.js';
import type { LyraSelectionToolbar, SelectionActionDetail } from './selection-toolbar.class.js';
import { ANNOUNCEMENT_SINK_ATTRIBUTE } from '../../../internal/announcer.js';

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
    let genericErrors = 0;
    el.addEventListener("lr-error", () => genericErrors++);
    const detailedError = oneEvent(el, "lr-copy-error");
    (
      el.shadowRoot!.querySelector('[data-action="copy"]') as HTMLElement
    ).click();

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
    expect(genericErrors).to.equal(0);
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
    // The stationary glass layer attaches its observer in the layout pass.
    await layoutPassDone(frameDocument);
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
    await layoutPassDone();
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

it('skips clipboard writes and selection requests withdrawn during click capture', async () => {
  const effects: string[] = [];
  await withClipboard({ writeText: async (text: string) => { effects.push(text); } }, async () => {
    for (const change of [{ open: false }, { actions: [] }, { text: '' }]) {
      const el = await fixture<LyraSelectionToolbar>(html`<lr-selection-toolbar open text="selected"></lr-selection-toolbar>`);
      el.addEventListener('lr-selection-action', () => effects.push('action'));
      el.addEventListener('click', () => Object.assign(el, change), { capture: true, once: true });
      el.shadowRoot!.querySelector<HTMLElement>('[data-action="copy"]')!.click();
      await el.updateComplete;
    }
  });
  expect(effects).to.deep.equal([]);
});

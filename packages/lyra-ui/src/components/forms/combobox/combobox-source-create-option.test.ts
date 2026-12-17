import { fixture, expect, html, aTimeout, waitUntil } from '@open-wc/testing';
import { LitElement, type PropertyValues } from 'lit';
import '../../lr-combobox.js';
import '../../lr-option.js';
import '../../lr-input.js';
import '../../lr-select.js';
import '../../lr-button.js';
import '../../lr-token-input.js';
import '../../lr-color-picker.js';
import '../../lr-segmented.js';
import type { LyraCombobox } from '../../lr-combobox.js';
import { resetMouse, sendMouse } from '../../../../test/wtr-mouse.js';
import { readScrollbarColor, readScrollbarWidth } from '../../../../test/scrollbar-reporting.js';
import '../../../translations/ar/forms.js';
import '../../../translations/ar/shared.js';
import { settleComboboxSource } from '../../../../test/wtr-combobox.js';
import { rearmDevWarnings } from '../../../../test/expected-dev-warnings.js';
import { requiredItem, basic, typeQuery } from '../../../../test/combobox-fixtures.js';

beforeEach(() => rearmDevWarnings('lr-combobox-source-rejected'));

it("chains updated() to super.updated() so a mixin layered under LyraElement would still run", async () => {
  const hadOwn = Object.prototype.hasOwnProperty.call(
    LitElement.prototype,
    "updated"
  );
  const original = (
    LitElement.prototype as unknown as {
      updated?: (changed: PropertyValues) => void;
    }
  ).updated;
  let called = false;
  (
    LitElement.prototype as unknown as {
      updated: (changed: PropertyValues) => void;
    }
  ).updated = function (this: LitElement, changed: PropertyValues) {
    called = true;
    original?.call(this, changed);
  };
  try {
    // Deliberately no slotted `<lr-option>` children -- see the identical note in the
    // willUpdate() version of this test above.
    const el = (await fixture(
      html`<lr-combobox></lr-combobox>`
    )) as LyraCombobox;
    await el.updateComplete;
    expect(called).to.be.true;
  } finally {
    if (hadOwn) {
      (LitElement.prototype as unknown as { updated: unknown }).updated =
        original;
    } else {
      delete (LitElement.prototype as unknown as { updated?: unknown }).updated;
    }
  }
});

it("ArrowDown and ArrowUp open a closed list before moving within it", async () => {
  const el = (await fixture(basic())) as LyraCombobox;
  const input = el.shadowRoot!.querySelector(
    '[part="combobox-input"]'
  ) as HTMLInputElement;
  expect(el.open).to.be.false;
  input.dispatchEvent(
    new KeyboardEvent("keydown", {
      key: "ArrowDown",
      bubbles: true,
      cancelable: true,
    })
  );
  await el.updateComplete;
  expect(el.open).to.be.true;

  const second = (await fixture(basic())) as LyraCombobox;
  const secondInput = second.shadowRoot!.querySelector(
    '[part="combobox-input"]'
  ) as HTMLInputElement;
  secondInput.dispatchEvent(
    new KeyboardEvent("keydown", {
      key: "ArrowUp",
      bubbles: true,
      cancelable: true,
    })
  );
  await second.updateComplete;
  expect(second.open).to.be.true;
});

it("ignores a listbox click that lands on chrome rather than an option", async () => {
  const el = (await fixture(basic())) as LyraCombobox;
  el.open = true;
  await el.updateComplete;
  const listbox = el.shadowRoot!.querySelector(
    '[part="listbox"]'
  ) as HTMLElement;
  listbox.dispatchEvent(
    new MouseEvent("click", { bubbles: true, composed: true })
  );
  await el.updateComplete;
  expect(el.value).to.equal("");
  expect(el.open, "a click on listbox chrome neither selects nor closes").to.be
    .true;
});

it("ignores option activation entirely while disabled", async () => {
  const el = (await fixture(basic())) as LyraCombobox;
  el.open = true;
  await el.updateComplete;
  const option = el.shadowRoot!.querySelector('[part="option"]') as HTMLElement;
  el.disabled = true;
  await el.updateComplete;
  option.dispatchEvent(
    new MouseEvent("click", { bubbles: true, composed: true })
  );
  await el.updateComplete;
  expect(el.value).to.equal("");
});

it("mirrors the lowercase IDL aliases of the native input hints", async () => {
  const el = (await fixture(
    html`<lr-combobox label="City"
      ><lr-option value="paris">Paris</lr-option></lr-combobox
    >`
  )) as LyraCombobox;
  expect(el.inputmode).to.equal("");
  expect(el.enterkeyhint).to.equal("");

  el.inputmode = "numeric";
  el.enterkeyhint = "search";
  await el.updateComplete;
  expect(el.inputMode).to.equal("numeric");
  expect(el.enterKeyHint).to.equal("search");
  expect(el.inputmode).to.equal("numeric");
  expect(el.enterkeyhint).to.equal("search");
  // Assert what the component actually renders -- `inputmode=`/`enterkeyhint=` ATTRIBUTES on the
  // inner input (combobox.class.ts). The matching IDL properties are engine-dependent: Chromium
  // reflects both, WebKit implements the attributes but leaves `input.enterKeyHint` undefined, so
  // reading the IDL here would assert a browser feature rather than this component's contract.
  expect(el.input?.getAttribute("inputmode")).to.equal("numeric");
  expect(el.input?.getAttribute("enterkeyhint")).to.equal("search");
  if (el.input && "inputMode" in el.input)
    expect(el.input.inputMode).to.equal("numeric");
  if (el.input && "enterKeyHint" in el.input)
    expect(el.input.enterKeyHint).to.equal("search");

  el.inputmode = null as unknown as string;
  el.enterkeyhint = null as unknown as string;
  await el.updateComplete;
  expect(el.inputmode).to.equal("");
  expect(el.enterkeyhint).to.equal("");
});

it("honours preventDefault() on lr-show and lr-hide, keeping property and attribute in step", async () => {
  const el = (await fixture(basic())) as LyraCombobox;
  await el.updateComplete;

  el.addEventListener("lr-show", (event) => event.preventDefault(), {
    once: true,
  });
  await el.show();
  await el.updateComplete;
  // wait-reason: asserting a vetoed transition never applies; there is no event to await
  await aTimeout(60);
  expect(el.open, "a vetoed open never applies").to.be.false;
  expect(el.hasAttribute("open")).to.be.false;

  await el.show();
  await el.updateComplete;
  // wait-reason: asserting a vetoed transition never applies; there is no event to await
  await aTimeout(60);
  expect(el.open, "the veto was one-shot; the next request opens normally").to
    .be.true;

  el.addEventListener("lr-hide", (event) => event.preventDefault(), {
    once: true,
  });
  el.open = false;
  await el.updateComplete;
  // wait-reason: asserting a vetoed transition never applies; there is no event to await
  await aTimeout(60);
  expect(el.open, "a vetoed close stays open even for a direct property write")
    .to.be.true;
  expect(el.hasAttribute("open")).to.be.true;
});

it("preserves source query, rows, and active option when hide() is vetoed", async () => {
  const el = (await fixture(html`<lr-combobox></lr-combobox>`)) as LyraCombobox;
  el.source = async (query: string) =>
    query
      ? [
          { value: "one", label: `One ${query}` },
          { value: "two", label: `Two ${query}` },
        ]
      : [];
  await el.show();
  await typeQuery(el, "ban");
  await settleComboboxSource(el);
  await el.updateComplete;
  const input = el.shadowRoot!.querySelector<HTMLInputElement>(
    '[part="combobox-input"]'
  )!;
  input.dispatchEvent(
    new KeyboardEvent("keydown", { key: "ArrowDown", bubbles: true })
  );
  await el.updateComplete;
  const activeBefore = input.getAttribute("aria-activedescendant");
  const labelsBefore = [
    ...el.shadowRoot!.querySelectorAll<HTMLElement>('[part="option"]'),
  ].map((option) => option.textContent?.trim() ?? "");

  el.addEventListener("lr-hide", (event) => event.preventDefault(), {
    once: true,
  });
  await el.hide();
  await el.updateComplete;
  expect(el.open).to.equal(true);
  expect(input.value).to.equal("ban");
  expect(input.getAttribute("aria-activedescendant")).to.equal(activeBefore);
  expect(
    [...el.shadowRoot!.querySelectorAll<HTMLElement>('[part="option"]')].map(
      (option) => option.textContent?.trim() ?? ""
    )
  ).to.deep.equal(labelsBefore);

  await el.hide();
  await el.updateComplete;
  expect(el.open).to.equal(false);
});

it("makes lr-show/lr-hide cancelable and the settled after-events not", async () => {
  const el = (await fixture(basic())) as LyraCombobox;
  const seen: CustomEvent[] = [];
  for (const type of ["lr-show", "lr-after-show", "lr-hide", "lr-after-hide"]) {
    el.addEventListener(type, (event) => seen.push(event as CustomEvent));
  }
  el.open = true;
  await el.updateComplete;
  // wait-reason: bounded window; the after-events are optional for this cancelable-flag contract
  await aTimeout(80);
  el.open = false;
  await el.updateComplete;
  // wait-reason: bounded window; the after-events are optional for this cancelable-flag contract
  await aTimeout(80);

  const byType = new Map(seen.map((event) => [event.type, event.cancelable]));
  expect(byType.get("lr-show"), "lr-show is a veto point").to.equal(true);
  expect(byType.get("lr-hide"), "lr-hide is a veto point").to.equal(true);
  // Whichever after-events settled inside the window are pure notifications.
  for (const event of seen.filter((candidate) =>
    candidate.type.startsWith("lr-after")
  )) {
    expect(
      event.cancelable,
      `${event.type} is a notification, not a veto point`
    ).to.equal(false);
  }
});

// -- Reconnect lifecycle, source edge cases, and keyboard/mouse edge paths ---------------------
it("re-runs source on reconnect while closed with a stale selection and empty async rows", async () => {
  const el = document.createElement("lr-combobox") as LyraCombobox;
  const queries: string[] = [];
  el.source = (q: string) => {
    queries.push(q);
    return new Promise(() => {
      /* never resolves -- keeps asyncRows empty so the reconnect guard stays satisfied */
    });
  };
  document.body.appendChild(el);
  await el.updateComplete;

  el.value = "x"; // selects without ever opening -- triggers willUpdate()'s one-shot warm-up
  await el.updateComplete;
  await settleComboboxSource(el);
  expect(queries, "the initial warm-up fetch fired once").to.deep.equal([""]);

  el.remove();
  await el.updateComplete;
  document.body.appendChild(el); // reconnect while still closed
  await new Promise<void>((resolve) => queueMicrotask(resolve));
  await el.updateComplete;
  await settleComboboxSource(el);

  expect(
    queries,
    "reconnecting while closed refreshes the stale empty async rows again"
  ).to.deep.equal(["", ""]);
  el.remove();
});

it("rebinds positioning and refreshes empty async rows when reconnected while open", async () => {
  const el = (await fixture(
    html`<lr-combobox open><lr-option value="x">X</lr-option></lr-combobox>`
  )) as LyraCombobox;
  await el.updateComplete;
  const parent = el.parentElement!;

  el.remove();
  await el.updateComplete;
  expect(el.open, "disconnectedCallback() forces the listbox closed").to.be
    .false;

  let sourceCalls = 0;
  el.source = () => {
    sourceCalls++;
    return new Promise(() => {});
  };
  el.open = true; // simulate a consumer (e.g. a drag-drop reparent) reopening it while detached
  await el.updateComplete;
  expect(
    sourceCalls,
    "setting open/source while disconnected must not itself fetch"
  ).to.equal(0);

  parent.appendChild(el);
  await new Promise<void>((resolve) => queueMicrotask(resolve));
  await el.updateComplete;

  const listbox = el.shadowRoot!.querySelector(
    '[part="listbox"]'
  ) as HTMLElement;
  expect(
    listbox.style.position,
    "reconnectOpenPopup() re-positions the listbox"
  ).to.not.equal("");
  await settleComboboxSource(el);
  expect(
    sourceCalls,
    "reconnecting while open with empty async rows refreshes them"
  ).to.equal(1);
});

it("aborts an in-flight source request when adopted into a new document", async () => {
  const el = (await fixture(html`<lr-combobox></lr-combobox>`)) as LyraCombobox;
  let captured!: AbortSignal;
  el.source = (_query: string, { signal }: { signal: AbortSignal }) => {
    captured = signal;
    return new Promise(() => {});
  };
  el.open = true;
  await el.updateComplete;
  await settleComboboxSource(el);
  expect(captured.aborted).to.equal(false);

  const iframe = document.createElement("iframe");
  document.body.append(iframe);
  const frameDocument = iframe.contentDocument;
  if (!frameDocument) {
    iframe.remove();
    throw new Error("The iframe realm was unavailable.");
  }
  try {
    frameDocument.body.append(frameDocument.adoptNode(el));
    expect(
      captured.aborted,
      "adoptedCallback() aborts the stale in-flight request"
    ).to.equal(true);
  } finally {
    if (el.ownerDocument !== document) document.adoptNode(el);
    el.remove();
    iframe.remove();
  }
});

it("merges multiple lazily-appended live-selected options in multiple mode", async () => {
  const el = (await fixture(html`
    <lr-combobox multiple>
      <lr-option value="a" selected>Apple</lr-option>
    </lr-combobox>
  `)) as LyraCombobox;
  await el.updateComplete;
  expect(el.value).to.deep.equal(["a"]);

  const b = document.createElement("lr-option");
  b.setAttribute("value", "b");
  b.textContent = "Banana";
  b.selected = true; // live property write, not the declarative attribute
  const c = document.createElement("lr-option");
  c.setAttribute("value", "c");
  c.textContent = "Cherry";
  c.selected = true;
  el.appendChild(b);
  el.appendChild(c);
  await aTimeout(0);
  await el.updateComplete;

  expect(el.value).to.deep.equal(["a", "b", "c"]);
});

it("suppresses the create row on an exact case-insensitive match against a local option", async () => {
  const el = (await fixture(html`
    <lr-combobox allow-create>
      <lr-option value="existing">Existing</lr-option>
    </lr-combobox>
  `)) as LyraCombobox;
  await typeQuery(el, "EXISTING");
  expect(el.shadowRoot!.querySelector("[data-create]") === null).to.equal(true);
});

it("checks async source rows, not local options, for an exact match when allow-create is combined with source", async () => {
  const el = (await fixture(
    html`<lr-combobox allow-create></lr-combobox>`
  )) as LyraCombobox;
  el.source = async (q: string) =>
    q ? [{ value: "known", label: "Known Row" }] : [];
  el.open = true;
  await el.updateComplete;

  await typeQuery(el, "known row");
  await settleComboboxSource(el);
  await el.updateComplete;
  expect(
    el.shadowRoot!.querySelector("[data-create]") === null,
    "an exact async-row label match suppresses the create row"
  ).to.equal(true);

  await typeQuery(el, "brand new");
  await settleComboboxSource(el);
  await el.updateComplete;
  expect(
    el.shadowRoot!.querySelector("[data-create]"),
    "a nonmatching query still offers to create"
  ).to.exist;
});

it("clears stale async rows when hide() dismisses a non-empty query in source mode", async () => {
  const el = (await fixture(html`<lr-combobox></lr-combobox>`)) as LyraCombobox;
  el.source = async (q: string) =>
    q ? [{ value: "x", label: `Result ${q}` }] : [];
  el.open = true;
  await el.updateComplete;
  await typeQuery(el, "ban");
  await settleComboboxSource(el);
  await el.updateComplete;
  expect(el.shadowRoot!.querySelectorAll('[part="option"]')).to.have.length(1);

  el.hide();
  await el.updateComplete;

  el.open = true;
  await el.updateComplete;
  await settleComboboxSource(el);
  await el.updateComplete;
  // Without the fix, the stale row would still be sitting in `asyncRows` and the reopen guard
  // (`asyncRows.length === 0`) would never even re-run source() to replace it.
  expect(
    el.shadowRoot!.querySelectorAll('[part="option"]'),
    "the stale row must not linger"
  ).to.have.length(0);
});

it("clamps a stale activeIndex when a fresh source response has fewer navigable rows", async () => {
  // Multiple mode + a mouse pick (not a keyboard/typing path) is deliberate: both `onInput()` and
  // `hide()` already reset `activeIndex` themselves, which would mask the clamp this test targets.
  // Picking a row by mouse leaves `activeIndex` untouched while still re-running source() with the
  // now-blank query, so a stale, now-out-of-range index is exactly what the next response sees.
  const el = (await fixture(
    html`<lr-combobox multiple></lr-combobox>`
  )) as LyraCombobox;
  let callCount = 0;
  el.source = async () => {
    callCount++;
    return callCount === 1
      ? [
          { value: "a", label: "A" },
          { value: "b", label: "B" },
          { value: "c", label: "C" },
        ]
      : [{ value: "a", label: "A" }];
  };
  el.open = true;
  await el.updateComplete;
  await settleComboboxSource(el);
  await el.updateComplete;
  expect(el.shadowRoot!.querySelectorAll('[part="option"]')).to.have.length(3);

  const input = el.shadowRoot!.querySelector(
    '[part="combobox-input"]'
  ) as HTMLInputElement;
  const arrowDown = () =>
    input.dispatchEvent(
      new KeyboardEvent("keydown", {
        key: "ArrowDown",
        bubbles: true,
        cancelable: true,
      })
    );
  arrowDown();
  arrowDown();
  arrowDown();
  await el.updateComplete;
  expect(
    el
      .shadowRoot!.querySelector('[part="option"][data-active]')
      ?.getAttribute("data-value")
  ).to.equal("c");

  (el.shadowRoot!.querySelector('[part="option"]') as HTMLElement).click();
  await el.updateComplete;
  await settleComboboxSource(el);
  await el.updateComplete;

  const active = el.shadowRoot!.querySelector('[part="option"][data-active]');
  expect(
    active?.getAttribute("data-value"),
    "the out-of-range index clamps to the last remaining row"
  ).to.equal("a");
});

it("silently drops a source rejection that arrives after disconnect", async () => {
  const el = (await fixture(html`<lr-combobox></lr-combobox>`)) as LyraCombobox;
  let reject!: (err: unknown) => void;
  el.source = () =>
    new Promise((_resolve, rej) => {
      reject = rej;
    });
  el.open = true;
  await el.updateComplete;
  await settleComboboxSource(el);

  el.remove();
  await el.updateComplete;
  const originalWarn = console.warn;
  let warned = false;
  console.warn = () => {
    warned = true;
  };
  try {
    reject(new Error("boom"));
    await aTimeout(0);
    expect(
      warned,
      "a stale rejection after disconnect must not be warned about"
    ).to.be.false;
    expect(
      el.shadowRoot!.querySelector(".source-error") === null,
      "a stale rejection must not surface the error state"
    ).to.equal(true);
  } finally {
    console.warn = originalWarn;
  }
});

it("reports an independent AbortError for the current source request as a source failure", async () => {
  const el = (await fixture(html`<lr-combobox></lr-combobox>`)) as LyraCombobox;
  let reject!: (err: unknown) => void;
  el.source = () =>
    new Promise((_resolve, rej) => {
      reject = rej;
    });
  el.open = true;
  await el.updateComplete;
  await settleComboboxSource(el);

  const originalWarn = console.warn;
  let warned = false;
  console.warn = () => {
    warned = true;
  };
  try {
    const error = new DOMException("aborted", "AbortError");
    const failures: unknown[] = [];
    el.addEventListener('lr-source-error', event => failures.push(event.detail.error));
    reject(error);
    await aTimeout(0);
    await el.updateComplete;
    expect(failures.length === 1 && failures[0] === error).to.equal(true);
    expect(warned).to.equal(true);
    expect(el.shadowRoot!.querySelector('[part="source-error-row"]') !== null).to.equal(true);
  } finally {
    console.warn = originalWarn;
  }
});

it("does not keep an earlier query's rows as the answer to a query its source aborted itself", async () => {
  const el = (await fixture(html`<lr-combobox></lr-combobox>`)) as LyraCombobox;
  const calls: Array<{ resolve: (rows: { value: string; label: string }[]) => void; reject: (err: unknown) => void }> = [];
  el.source = () => new Promise((resolve, reject) => calls.push({ resolve, reject }));
  el.open = true;
  await el.updateComplete;
  await settleComboboxSource(el);
  requiredItem(calls, 0, 'first source call').resolve([{ value: "old", label: "Old result" }]);
  await aTimeout(0);
  await el.updateComplete;
  expect(el.shadowRoot!.querySelectorAll('[part="option"]').length).to.equal(1);

  await typeQuery(el, "second");
  await settleComboboxSource(el);
  const failures: unknown[] = [];
  el.addEventListener('lr-source-error', event => failures.push(event.detail.error));
  const originalWarn = console.warn;
  console.warn = () => {};
  try {
    requiredItem(calls, 1, 'second source call').reject(new DOMException("aborted", "AbortError"));
    await aTimeout(0);
    await el.updateComplete;
  } finally {
    console.warn = originalWarn;
  }

  expect(failures).to.have.length(1);
  expect(el.shadowRoot!.querySelectorAll('[part="option"][data-value="old"]').length).to.equal(0);
  expect(el.shadowRoot!.querySelector('[part="source-error-row"]') !== null).to.equal(true);
});

it("moves the active option up with ArrowUp while the listbox is already open", async () => {
  const el = (await fixture(basic())) as LyraCombobox;
  const input = el.shadowRoot!.querySelector(
    '[part="combobox-input"]'
  ) as HTMLInputElement;
  input.focus();
  el.open = true;
  await el.updateComplete;

  const dispatch = (key: string) =>
    input.dispatchEvent(
      new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true })
    );
  dispatch("ArrowDown");
  dispatch("ArrowDown");
  await el.updateComplete;
  expect(
    el
      .shadowRoot!.querySelector('[part="option"][data-active]')
      ?.getAttribute("data-value")
  ).to.equal("b");

  dispatch("ArrowUp");
  await el.updateComplete;
  expect(
    el
      .shadowRoot!.querySelector('[part="option"][data-active]')
      ?.getAttribute("data-value")
  ).to.equal("a");
});

it("creates a new option via Enter when the create row is showing but not keyboard-highlighted", async () => {
  const el = (await fixture(html`
    <lr-combobox allow-create>
      <lr-option value="existing">Existing</lr-option>
    </lr-combobox>
  `)) as LyraCombobox;
  const input = await typeQuery(el, "Brand new");
  input.dispatchEvent(
    new KeyboardEvent("keydown", {
      key: "Enter",
      bubbles: true,
      composed: true,
      cancelable: true,
    })
  );
  await el.updateComplete;

  expect(el.value).to.equal("Brand new");
  expect(
    [...el.querySelectorAll("lr-option")].some(
      (option) => option.getAttribute("value") === "Brand new"
    )
  ).to.be.true;
});

it("focuses the input and opens the listbox on a mousedown inside the trigger row that is not on a button, without stealing caret placement from the input itself", async () => {
  const el = (await fixture(basic())) as LyraCombobox;
  await el.updateComplete;
  const container = el.shadowRoot!.querySelector(
    '[part="combobox"]'
  ) as HTMLElement;
  const input = el.shadowRoot!.querySelector(
    '[part="combobox-input"]'
  ) as HTMLInputElement;

  // A mousedown on the chrome around the input (not the input itself, not a button) must still be
  // cancelled -- the browser's default action there would otherwise leave focus wherever the press
  // landed instead of on the input.
  const containerEvent = new MouseEvent("mousedown", {
    bubbles: true,
    cancelable: true,
    composed: true,
  });
  container.dispatchEvent(containerEvent);
  await el.updateComplete;

  expect(containerEvent.defaultPrevented).to.be.true;
  expect(el.open).to.be.true;
  expect(el.shadowRoot!.activeElement === input).to.equal(true);

  // A mousedown ON the free-text input itself must remain uncancelled -- preventing it strips the
  // browser's native caret-placement/shift-click-selection behavior from the combobox's own text
  // field, which is basic text editing.
  const inputEvent = new MouseEvent("mousedown", {
    bubbles: true,
    cancelable: true,
    composed: true,
  });
  input.dispatchEvent(inputEvent);
  await el.updateComplete;

  expect(inputEvent.defaultPrevented).to.be.false;
});

// command available here can hold a modifier, so shift-extension has to be synthesized instead.
it("places the caret where a real pointer press lands inside the free-text input", async () => {
  const el = (await fixture(basic())) as LyraCombobox;
  await el.updateComplete;
  const input = await typeQuery(el, "Ban");
  input.focus();
  await el.updateComplete;
  el.setSelectionRange(0, 0);

  const presses: MouseEvent[] = [];
  el.addEventListener("mousedown", (event) => presses.push(event as MouseEvent), {
    once: true,
  });

  const rect = input.getBoundingClientRect();
  try {
    await sendMouse({
      type: "click",
      position: [
        Math.round(rect.right - 4),
        Math.round(rect.top + rect.height / 2),
      ],
    });
    // Pointer-driven state settles at its own pace per engine -- poll for the caret rather than
    // reading it once on whichever tick the command happens to resolve on.
    await waitUntil(
      () => presses.length > 0 && (el.selectionStart ?? 0) > 0,
      "the pointer press never moved the caret off position 0"
    );
  } finally {
    await resetMouse();
  }

  expect(
    presses[0]?.defaultPrevented,
    "cancelling the input's own mousedown is exactly what strips caret placement"
  ).to.be.false;
  expect(el.selectionStart).to.equal(el.selectionEnd);
});

it("leaves a shift-click on the free-text input uncancelled so its selection can be extended", async () => {
  const el = (await fixture(basic())) as LyraCombobox;
  await el.updateComplete;
  const input = await typeQuery(el, "Banana");
  input.focus();
  await el.updateComplete;
  el.setSelectionRange(1, 3);

  const shiftPress = new MouseEvent("mousedown", {
    bubbles: true,
    cancelable: true,
    composed: true,
    shiftKey: true,
  });
  input.dispatchEvent(shiftPress);
  await el.updateComplete;

  expect(
    shiftPress.defaultPrevented,
    "the browser extends a selection only while the shift-click's own mousedown stays uncancelled"
  ).to.be.false;
  expect(el.selectionStart, "the handler must leave the anchor alone").to.equal(
    1
  );
  expect(el.selectionEnd).to.equal(3);
});

it("sets an inputValue programmatically while source is configured, triggering a fresh fetch", async () => {
  const el = (await fixture(html`<lr-combobox></lr-combobox>`)) as LyraCombobox;
  const queries: string[] = [];
  el.source = async (q: string) => {
    queries.push(q);
    return [];
  };
  // Let the source-changed willUpdate() branch (which clears any in-flight timer) settle first --
  // otherwise it would run *after* inputValue's own runSource() call in the same microtask batch
  // and cancel the very timer that call just armed.
  await el.updateComplete;
  el.inputValue = "typed";
  await el.updateComplete;
  await settleComboboxSource(el);

  expect(el.inputValue).to.equal("typed");
  expect(queries).to.deep.equal(["typed"]);
});

it("runs source again after setRangeText() while source is configured", async () => {
  const el = (await fixture(basic())) as LyraCombobox;
  const queries: string[] = [];
  el.source = async (q: string) => {
    queries.push(q);
    return [];
  };
  await el.updateComplete; // let the source-changed willUpdate() branch settle first (see above)
  const input = el.shadowRoot!.querySelector(
    '[part="combobox-input"]'
  ) as HTMLInputElement;
  input.value = "Apple";
  el.setRangeText("X", 0, 1);
  await el.updateComplete;
  await settleComboboxSource(el);

  expect(el.inputValue).to.equal("Xpple");
  expect(queries).to.deep.equal(["Xpple"]);
});

it("contains the internal lr-option-change notification instead of leaking it past the host", async () => {
  const el = (await fixture(html`
    <lr-combobox><lr-option value="a">Apple</lr-option></lr-combobox>
  `)) as LyraCombobox;
  el.open = true;
  await el.updateComplete;
  const option = el.querySelector("lr-option")!;

  let atOption = 0;
  let pastHost = 0;
  let pastDocument = 0;
  option.addEventListener("lr-option-change", () => atOption++);
  el.addEventListener("lr-option-change", () => pastHost++);
  const onDocument = (): void => {
    pastDocument++;
  };
  document.addEventListener("lr-option-change", onDocument);

  try {
    // A real option-data mutation, not a synthetic dispatch: `updated()` on
    // `<lr-option>` emits `lr-option-change` for a `group` change, so this
    // proves the event genuinely fires before asserting where it stops.
    option.group = "Fruit";
    await option.updateComplete;
    await aTimeout(0);
    await el.updateComplete;
  } finally {
    document.removeEventListener("lr-option-change", onDocument);
  }

  expect(atOption, "the option still emits its own notification").to.equal(1);
  expect(
    pastHost,
    "lr-option-change is <lr-combobox> implementation detail and must not reach a host listener"
  ).to.equal(0);
  expect(pastDocument, "and must not reach the document either").to.equal(0);
  // Containment must not disable the refresh the notification exists to drive.
  const groupLabels = Array.from(
    el.shadowRoot!.querySelectorAll('[part="group-label"]')
  ).map((node) => node.textContent?.trim() ?? "");
  expect(
    groupLabels,
    "the contained notification still refreshes the rendered rows"
  ).to.deep.equal(["Fruit"]);
});

it('leaves browser-modified navigation keys available while closed and open', async () => {
  const el = await fixture<LyraCombobox>(basic());
  const control = el.shadowRoot!.querySelector<HTMLElement>('[part="combobox-input"]')!;
  for (const open of [false, true]) {
    if (open) await el.show();
    const previous = control.getAttribute('aria-activedescendant');
    for (const modifier of [{ ctrlKey: true }, { metaKey: true }, { altKey: true }]) {
      const event = new KeyboardEvent('keydown', { key: 'ArrowDown', cancelable: true, ...modifier });
      control.dispatchEvent(event);
      await el.updateComplete;
      expect(event.defaultPrevented).to.equal(false);
      expect(el.open).to.equal(open);
      expect(control.getAttribute('aria-activedescendant')).to.equal(previous);
    }
  }
  await el.hide();
});

it('rechecks creation policy after the synchronous create listener returns', async () => {
  for (const policy of ['readonly', 'disabled', 'allowCreate'] as const) {
    const el = await fixture<LyraCombobox>(html`<lr-combobox allow-create></lr-combobox>`);
    await typeQuery(el, 'New tag');
    let changes = 0;
    el.addEventListener('lr-change', () => changes++);
    el.addEventListener('lr-create', () => { el[policy] = policy !== 'allowCreate'; }, { once: true });
    el.shadowRoot!.querySelector<HTMLElement>('[data-create]')!.click();
    await el.updateComplete;
    expect(el.querySelectorAll('lr-option').length).to.equal(0);
    expect(el.value).to.equal('');
    expect(changes).to.equal(0);
  }
});

it('retunes the select and combobox listbox scrollbars from the theme-level hooks, defaulting to auto', async () => {
  const wrapper = await fixture<HTMLElement>(html`<div>
    <lr-combobox label="Fruit"><lr-option value="a">Apple</lr-option></lr-combobox>
    <lr-select label="Fruit"><lr-option value="a">Apple</lr-option></lr-select>
  </div>`);
  const hosts = [...wrapper.children] as (HTMLElement & { updateComplete: Promise<unknown> })[];
  await Promise.all(hosts.map((host) => host.updateComplete));
  const listboxes = hosts.map((host) => host.shadowRoot!.querySelector<HTMLElement>('[part="listbox"]')!);
  for (const listbox of listboxes) {
    expect(readScrollbarWidth(listbox, '[part="listbox"]')).to.equal('auto');
    expect(getComputedStyle(listbox).scrollbarGutter).to.equal('auto');
    expect(readScrollbarColor(listbox) ?? 'auto').to.equal('auto');
  }
  wrapper.style.setProperty('--lr-theme-scrollbar-width', 'thin');
  wrapper.style.setProperty('--lr-theme-scrollbar-gutter', 'stable');
  wrapper.style.setProperty('--lr-theme-scrollbar-color', 'rgb(255, 0, 0) rgb(0, 0, 255)');
  for (const listbox of listboxes) {
    expect(readScrollbarWidth(listbox, '[part="listbox"]')).to.equal('thin');
    expect(getComputedStyle(listbox).scrollbarGutter).to.equal('stable');
    const color = readScrollbarColor(listbox);
    if (color === null) expect(CSS.supports('scrollbar-color', 'red blue')).to.equal(false);
    else expect(color).to.equal('rgb(255, 0, 0) rgb(0, 0, 255)');
  }
});

it('does not render an unknown chip for an unmatched empty string in multiple mode', async () => {
  const el = await fixture<LyraCombobox>(html`
    <lr-combobox multiple .value=${['']}>
      <lr-option value="a">Apple</lr-option>
    </lr-combobox>
  `);
  await el.updateComplete;
  expect(el.shadowRoot!.querySelectorAll('[part~="tag"]').length).to.equal(0);
  expect(el.matches(':state(blank)')).to.equal(true);
});

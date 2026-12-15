import '../../lr-button.js';
import { expectOutlineInsideClip } from '../../../../test/focus-outline.js';
import { fixture, expect, html, oneEvent, waitUntil } from "@open-wc/testing";
import {
  hoverUntilMatched,
  resetMouse,
  sendMouse,
} from "../../../../test/wtr-mouse.js";
import { focusByKeyboard } from "../../../../test/wtr-focus.js";
import { CHAT_COMPOSER_STATUSES } from "../../lr-chat-composer.js";
import type { LyraChatComposer } from "../../lr-chat-composer.js";

function textareaOf(el: LyraChatComposer): HTMLTextAreaElement {
  return el.shadowRoot!.querySelector(
    '[part="textarea"]'
  ) as HTMLTextAreaElement;
}

it('lets the draft determine paragraph direction and inherits the shell when empty', async () => {
  const el = await fixture<LyraChatComposer>(html`<lr-chat-composer dir="rtl"></lr-chat-composer>`);
  for (const [value, direction] of [['', 'rtl'], ['Latin.', 'ltr'], ['שלום!', 'rtl'], ['', 'rtl']] as const) {
    el.value = value;
    await el.updateComplete;
    expect(getComputedStyle(textareaOf(el)).direction).to.equal(direction);
  }
});

function actionButtonOf(el: LyraChatComposer): HTMLButtonElement | null {
  return el.shadowRoot!.querySelector(
    '[part="action-button"]'
  ) as HTMLButtonElement | null;
}

/** The rendered color of the textarea's `::placeholder` pseudo-element -- read via
 *  `getComputedStyle`'s pseudo-element argument rather than the stylesheet source text, since a
 *  regression that decouples the two tokens (or a broken `var()` fallback) has to show up here to
 *  be caught. */
function renderedPlaceholderColor(el: LyraChatComposer): string {
  return getComputedStyle(textareaOf(el), "::placeholder").color;
}

function typeInto(el: LyraChatComposer, value: string): void {
  const ta = textareaOf(el);
  ta.value = value;
  ta.dispatchEvent(new Event("input", { bubbles: true }));
}

function enterKeydown(init: KeyboardEventInit = {}): KeyboardEvent {
  return new KeyboardEvent("keydown", {
    key: "Enter",
    bubbles: true,
    cancelable: true,
    ...init,
  });
}

it('defaults to status="idle", min-rows=1, max-rows=8, Enter-to-send on, and submitDisabled=false', async () => {
  const el = (await fixture(
    html`<lr-chat-composer></lr-chat-composer>`
  )) as LyraChatComposer;
  expect(el.status).to.equal("idle");
  expect(el.minRows).to.equal(1);
  expect(el.maxRows).to.equal(8);
  expect(el.withoutEnterSubmit).to.be.false;
  expect(el.hasAttribute("without-enter-submit")).to.be.false;
  expect(el.submitDisabled).to.be.false;
});

it('exposes an immutable status literal set for shared normalizers', () => {
  expect(Object.isFrozen(CHAT_COMPOSER_STATUSES)).to.equal(true);
  expect([...CHAT_COMPOSER_STATUSES]).to.deep.equal([
    'idle',
    'sending',
    'streaming',
  ]);
});

it('normalizes hostile status values to idle and reflects that canonical value even when already idle', async () => {
  const el = (await fixture(
    html`<lr-chat-composer status="busy"></lr-chat-composer>`
  )) as LyraChatComposer;
  await el.updateComplete;

  expect(el.status).to.equal('idle');
  expect(el.getAttribute('status')).to.equal('idle');

  (el as unknown as { status: unknown }).status = 'busy';
  await el.updateComplete;

  expect(el.status).to.equal('idle');
  expect(el.getAttribute('status')).to.equal('idle');
});

it('uses placeholder as the textarea accessible name, falling back to "Message"', async () => {
  const noPlaceholder = (await fixture(
    html`<lr-chat-composer></lr-chat-composer>`
  )) as LyraChatComposer;
  expect(textareaOf(noPlaceholder).getAttribute("aria-label")).to.equal(
    "Message"
  );

  const withPlaceholder = (await fixture(
    html`<lr-chat-composer placeholder="Ask anything…"></lr-chat-composer>`
  )) as LyraChatComposer;
  expect(textareaOf(withPlaceholder).getAttribute("aria-label")).to.equal(
    "Ask anything…"
  );
  expect(textareaOf(withPlaceholder).getAttribute("placeholder")).to.equal(
    "Ask anything…"
  );
});

it("forwards a host aria-label to the textarea ahead of the placeholder-derived name", async () => {
  const el = (await fixture(html`
    <lr-chat-composer
      aria-label="Compose support request"
      placeholder="Ask anything…"
    ></lr-chat-composer>
  `)) as LyraChatComposer;

  expect(textareaOf(el).getAttribute("aria-label")).to.equal(
    "Compose support request"
  );

  el.accessibleLabel = "";
  await el.updateComplete;
  expect(textareaOf(el).getAttribute("aria-label")).to.equal("");

  el.accessibleLabel = null;
  await el.updateComplete;
  expect(textareaOf(el).getAttribute("aria-label")).to.equal("Ask anything…");
});

it("keeps the internal textarea value in sync with the value property in both directions", async () => {
  const el = (await fixture(
    html`<lr-chat-composer></lr-chat-composer>`
  )) as LyraChatComposer;
  el.value = "set programmatically";
  await el.updateComplete;
  expect(textareaOf(el).value).to.equal("set programmatically");

  typeInto(el, "typed by the user");
  await el.updateComplete;
  expect(el.value).to.equal("typed by the user");
});

it("fires lr-input with detail.value on user typing, but not on a programmatic .value assignment", async () => {
  const el = (await fixture(
    html`<lr-chat-composer></lr-chat-composer>`
  )) as LyraChatComposer;

  let fired = false;
  el.addEventListener("lr-input", () => (fired = true));
  el.value = "programmatic";
  await el.updateComplete;
  expect(fired, "lr-input must not fire for a programmatic .value assignment")
    .to.be.false;

  const listening = oneEvent(el, "lr-input");
  typeInto(el, "hello");
  const ev = await listening;
  expect(ev.detail.value).to.equal("hello");
});

it("plain Enter submits and prevents the default newline insertion", async () => {
  const el = (await fixture(
    html`<lr-chat-composer value="hello"></lr-chat-composer>`
  )) as LyraChatComposer;
  const ta = textareaOf(el);

  const listening = oneEvent(el, "lr-submit");
  const ev = enterKeydown();
  ta.dispatchEvent(ev);
  const submitEvent = await listening;
  expect(submitEvent.detail.value).to.equal("hello");
  expect(ev.defaultPrevented).to.be.true;
});

it("leaves non-Enter keys alone and rejects synthetic action clicks once disabled", async () => {
  const el = (await fixture(
    html`<lr-chat-composer value="hello"></lr-chat-composer>`
  )) as LyraChatComposer;
  let submissions = 0;
  el.addEventListener("lr-submit", () => submissions++);

  const escape = new KeyboardEvent("keydown", {
    key: "Escape",
    bubbles: true,
    cancelable: true,
  });
  textareaOf(el).dispatchEvent(escape);
  expect(escape.defaultPrevented).to.be.false;

  el.disabled = true;
  await el.updateComplete;
  actionButtonOf(el)!.dispatchEvent(
    new MouseEvent("click", { bubbles: true, composed: true })
  );
  expect(submissions).to.equal(0);
});

it("does not clear the value when submitting", async () => {
  const el = (await fixture(
    html`<lr-chat-composer value="hello"></lr-chat-composer>`
  )) as LyraChatComposer;
  const listening = oneEvent(el, "lr-submit");
  textareaOf(el).dispatchEvent(enterKeydown());
  await listening;
  expect(el.value).to.equal("hello");
});

it("Shift+Enter always inserts a newline and never submits, even with Enter-to-send on", async () => {
  const el = (await fixture(
    html`<lr-chat-composer></lr-chat-composer>`
  )) as LyraChatComposer;
  const ta = textareaOf(el);

  let submitted = false;
  el.addEventListener("lr-submit", () => (submitted = true));
  const ev = enterKeydown({ shiftKey: true });
  ta.dispatchEvent(ev);
  await el.updateComplete;
  expect(submitted).to.be.false;
  expect(ev.defaultPrevented).to.be.false;
});

it("never submits on Enter while without-enter-submit is set, leaving the default newline behavior alone", async () => {
  const el = (await fixture(
    html`<lr-chat-composer without-enter-submit></lr-chat-composer>`
  )) as LyraChatComposer;
  expect(el.withoutEnterSubmit, "sanity-check the property actually ended up true")
    .to.be.true;
  const ta = textareaOf(el);

  let submitted = false;
  el.addEventListener("lr-submit", () => (submitted = true));
  const ev = enterKeydown();
  ta.dispatchEvent(ev);
  await el.updateComplete;
  expect(submitted).to.be.false;
  expect(ev.defaultPrevented).to.be.false;
});

it("never treats an IME composition Enter as a submit trigger (isComposing)", async () => {
  const el = (await fixture(
    html`<lr-chat-composer></lr-chat-composer>`
  )) as LyraChatComposer;
  const ta = textareaOf(el);

  let submitted = false;
  el.addEventListener("lr-submit", () => (submitted = true));
  const ev = enterKeydown({ isComposing: true });
  ta.dispatchEvent(ev);
  await el.updateComplete;
  expect(submitted).to.be.false;
  expect(ev.defaultPrevented).to.be.false;
});

it("never treats an IME composition Enter as a submit trigger (keyCode 229 fallback)", async () => {
  // Regression-style coverage for the defense-in-depth fallback: some
  // browsers report isComposing inconsistently on the compositionend-
  // adjacent keydown, so keyCode 229 is checked too. `keyCode` isn't a
  // constructible KeyboardEventInit member, so it's forced as an own
  // property on the synthetic event instance (shadows the inherited getter).
  const el = (await fixture(
    html`<lr-chat-composer></lr-chat-composer>`
  )) as LyraChatComposer;
  const ta = textareaOf(el);

  let submitted = false;
  el.addEventListener("lr-submit", () => (submitted = true));
  const ev = enterKeydown();
  Object.defineProperty(ev, "keyCode", { value: 229 });
  ta.dispatchEvent(ev);
  await el.updateComplete;
  expect(submitted).to.be.false;
  expect(ev.defaultPrevented).to.be.false;
});

it("does not submit again on Enter while status is sending/streaming, leaving the newline default alone", async () => {
  for (const status of ["sending", "streaming"] as const) {
    const el = (await fixture(
      html`<lr-chat-composer status=${status}></lr-chat-composer>`
    )) as LyraChatComposer;
    const ta = textareaOf(el);

    let submitted = false;
    el.addEventListener("lr-submit", () => (submitted = true));
    const ev = enterKeydown();
    ta.dispatchEvent(ev);
    await el.updateComplete;
    expect(submitted, `status=${status}`).to.be.false;
    expect(ev.defaultPrevented, `status=${status}`).to.be.false;
  }
});

it("does not disable the textarea while sending/streaming, only changes what Enter/the button do", async () => {
  const el = (await fixture(
    html`<lr-chat-composer status="streaming"></lr-chat-composer>`
  )) as LyraChatComposer;
  expect(textareaOf(el).disabled).to.be.false;
});

it("clicking the built-in button while idle fires lr-submit and does not clear the value", async () => {
  const el = (await fixture(
    html`<lr-chat-composer value="hi there"></lr-chat-composer>`
  )) as LyraChatComposer;
  const button = actionButtonOf(el)!;
  expect(button.getAttribute("aria-label")).to.equal("Send message");

  const listening = oneEvent(el, "lr-submit");
  button.click();
  const ev = await listening;
  expect(ev.detail.value).to.equal("hi there");
  expect(el.value).to.equal("hi there");
});

it("submit-disabled blocks idle Enter and button submission without disabling editing", async () => {
  const el = (await fixture(
    html`<lr-chat-composer submit-disabled value="   "></lr-chat-composer>`
  )) as LyraChatComposer;
  const textarea = textareaOf(el);
  const button = actionButtonOf(el)!;
  expect(el.submitDisabled).to.be.true;
  expect(button.disabled).to.be.true;
  expect(textarea.disabled).to.be.false;

  let submitted = false;
  let inputValue = "";
  el.addEventListener("lr-submit", () => (submitted = true));
  el.addEventListener("lr-input", (event) => (inputValue = event.detail.value));

  const enter = enterKeydown();
  textarea.dispatchEvent(enter);
  button.click();
  typeInto(el, "next message");
  await el.updateComplete;

  expect(enter.defaultPrevented).to.be.true;
  expect(submitted).to.be.false;
  expect(inputValue).to.equal("next message");
  expect(el.value).to.equal("next message");
});

it("submit-disabled does not disable or replace the busy Stop action", async () => {
  const el = (await fixture(
    html`<lr-chat-composer
      status="streaming"
      submit-disabled
    ></lr-chat-composer>`
  )) as LyraChatComposer;
  const button = actionButtonOf(el)!;
  expect(button.disabled).to.be.false;
  expect(button.getAttribute("aria-label")).to.equal("Stop generating");

  const listening = oneEvent(el, "lr-stop");
  button.click();
  await listening;
});

it("clicking the built-in button while sending/streaming fires lr-stop instead of lr-submit", async () => {
  const el = (await fixture(
    html`<lr-chat-composer status="streaming"></lr-chat-composer>`
  )) as LyraChatComposer;
  const button = actionButtonOf(el)!;
  expect(button.getAttribute("aria-label")).to.equal("Stop generating");

  let submitted = false;
  el.addEventListener("lr-submit", () => (submitted = true));
  const listening = oneEvent(el, "lr-stop");
  button.click();
  const ev = await listening;
  // CustomEventInit's `detail` member defaults to `null` (not `undefined`)
  // per the WebIDL dictionary-conversion algorithm, the same as every other
  // no-detail `emit()` call in this library (e.g. lr-chat-message's
  // `lr-retry`).
  expect(ev.detail).to.equal(null);
  expect(submitted).to.be.false;
});

it("localizes the action button labels via this.localize(), not hardcoded English", async () => {
  const el = (await fixture(
    html`<lr-chat-composer
      .strings=${{ sendMessage: "Envoyer", stopGenerating: "Arrêter" }}
    ></lr-chat-composer>`
  )) as LyraChatComposer;
  expect(actionButtonOf(el)!.getAttribute("aria-label")).to.equal("Envoyer");
  el.status = "streaming";
  await el.updateComplete;
  expect(actionButtonOf(el)!.getAttribute("aria-label")).to.equal("Arrêter");
});

it('defaults to English "Send message"/"Stop generating" when no strings override is set', async () => {
  const el = (await fixture(
    html`<lr-chat-composer></lr-chat-composer>`
  )) as LyraChatComposer;
  expect(actionButtonOf(el)!.getAttribute("aria-label")).to.equal(
    "Send message"
  );
  el.status = "streaming";
  await el.updateComplete;
  expect(actionButtonOf(el)!.getAttribute("aria-label")).to.equal(
    "Stop generating"
  );
});

it("without-stop defaults to false, preserving the existing Stop-button behavior", async () => {
  const el = (await fixture(
    html`<lr-chat-composer status="streaming"></lr-chat-composer>`
  )) as LyraChatComposer;
  expect(el.withoutStop).to.be.false;
  expect(actionButtonOf(el)!.disabled).to.be.false;
  expect(actionButtonOf(el)!.getAttribute("aria-label")).to.equal(
    "Stop generating"
  );
});

it("without-stop renders a disabled Send button instead of Stop while busy, and does not fire lr-stop", async () => {
  const el = (await fixture(
    html`<lr-chat-composer
      status="streaming"
      without-stop
    ></lr-chat-composer>`
  )) as LyraChatComposer;
  const button = actionButtonOf(el)!;
  expect(button.getAttribute("aria-label")).to.equal("Send message");
  expect(button.disabled).to.be.true;

  let stopped = false;
  el.addEventListener("lr-stop", () => (stopped = true));
  button.click();
  await el.updateComplete;
  expect(stopped).to.be.false;
});

it("hides the chips wrapper when the chips slot is empty, shows it once populated", async () => {
  const el = (await fixture(
    html`<lr-chat-composer></lr-chat-composer>`
  )) as LyraChatComposer;
  const chips = el.shadowRoot!.querySelector('[part="chips"]') as HTMLElement;
  const slot = el.shadowRoot!.querySelector(
    'slot[name="chips"]'
  ) as HTMLSlotElement;
  expect(chips.hidden).to.be.true;

  const chip = document.createElement("span");
  chip.slot = "chips";
  chip.textContent = "file.pdf";
  const slotChanged = oneEvent(slot, "slotchange");
  el.appendChild(chip);
  await slotChanged;
  await el.updateComplete;
  expect(chips.hidden).to.be.false;
});

it("re-hides the chips wrapper once its slot becomes empty again", async () => {
  // The empty-to-populated direction above is covered; a regression that
  // fails to re-hide once the slot empties back out (e.g. a naive
  // `.length > 0` check that never re-runs, or one that only ever flips
  // true) would go uncaught without this round trip -- mirrors the
  // end slot's own append-then-remove round trip below.
  const el = (await fixture(
    html`<lr-chat-composer></lr-chat-composer>`
  )) as LyraChatComposer;
  const chips = el.shadowRoot!.querySelector('[part="chips"]') as HTMLElement;
  const slot = el.shadowRoot!.querySelector(
    'slot[name="chips"]'
  ) as HTMLSlotElement;

  const chip = document.createElement("span");
  chip.slot = "chips";
  chip.textContent = "file.pdf";
  let slotChanged = oneEvent(slot, "slotchange");
  el.appendChild(chip);
  await slotChanged;
  await el.updateComplete;
  expect(chips.hidden).to.be.false;

  slotChanged = oneEvent(slot, "slotchange");
  el.removeChild(chip);
  await slotChanged;
  await el.updateComplete;
  expect(chips.hidden).to.be.true;
});

it("uses only canonical start/end adornment slots and suppresses the built-in action while end is populated", async () => {
  const el = (await fixture(html`
    <lr-chat-composer>
      <button id="start" slot="start">Start</button>
      <button id="end" slot="end">End</button>
    </lr-chat-composer>
  `)) as LyraChatComposer;
  const start = el.shadowRoot!.querySelector<HTMLElement>('[part="start"]')!;
  const startSlot =
    el.shadowRoot!.querySelector<HTMLSlotElement>('slot[name="start"]')!;
  const endSlot =
    el.shadowRoot!.querySelector<HTMLSlotElement>('slot[name="end"]')!;
  expect(start.hidden).to.be.false;
  expect(startSlot.assignedElements().map((item) => item.id)).to.deep.equal([
    "start",
  ]);
  expect(endSlot.assignedElements().map((item) => item.id)).to.deep.equal([
    "end",
  ]);
  expect(actionButtonOf(el) === null).to.be.true;

  const slotChanged = oneEvent(endSlot, "slotchange");
  el.querySelector("#end")!.remove();
  await slotChanged;
  await el.updateComplete;
  expect(actionButtonOf(el) !== null).to.be.true;
});

it("hides the start wrapper when the start slot is empty, shows it once populated", async () => {
  const el = (await fixture(
    html`<lr-chat-composer></lr-chat-composer>`
  )) as LyraChatComposer;
  const start = el.shadowRoot!.querySelector('[part="start"]') as HTMLElement;
  const slot = el.shadowRoot!.querySelector(
    'slot[name="start"]'
  ) as HTMLSlotElement;
  expect(start.hidden).to.be.true;

  const btn = document.createElement("button");
  btn.slot = "start";
  const slotChanged = oneEvent(slot, "slotchange");
  el.appendChild(btn);
  await slotChanged;
  await el.updateComplete;
  expect(start.hidden).to.be.false;
});

it("re-hides the start wrapper once its slot becomes empty again", async () => {
  // Same round-trip gap as the chips slot above: only the empty-to-populated
  // direction was previously covered.
  const el = (await fixture(
    html`<lr-chat-composer></lr-chat-composer>`
  )) as LyraChatComposer;
  const start = el.shadowRoot!.querySelector('[part="start"]') as HTMLElement;
  const slot = el.shadowRoot!.querySelector(
    'slot[name="start"]'
  ) as HTMLSlotElement;

  const btn = document.createElement("button");
  btn.slot = "start";
  let slotChanged = oneEvent(slot, "slotchange");
  el.appendChild(btn);
  await slotChanged;
  await el.updateComplete;
  expect(start.hidden).to.be.false;

  slotChanged = oneEvent(slot, "slotchange");
  el.removeChild(btn);
  await slotChanged;
  await el.updateComplete;
  expect(start.hidden).to.be.true;
});

it("renders declaratively-slotted start/chips content without waiting on the first slotchange", async () => {
  const el = (await fixture(html`
    <lr-chat-composer>
      <button slot="start">Attach</button>
      <span slot="chips">file.pdf</span>
    </lr-chat-composer>
  `)) as LyraChatComposer;
  const start = el.shadowRoot!.querySelector('[part="start"]') as HTMLElement;
  const chips = el.shadowRoot!.querySelector('[part="chips"]') as HTMLElement;
  expect(start.hidden).to.be.false;
  expect(chips.hidden).to.be.false;
});

describe('toolbar slot', () => {
  it('hides the toolbar wrapper when the toolbar slot is empty, shows it once populated', async () => {
    const el = (await fixture(
      html`<lr-chat-composer></lr-chat-composer>`
    )) as LyraChatComposer;
    const toolbar = el.shadowRoot!.querySelector(
      '[part="toolbar"]'
    ) as HTMLElement;
    const slot = el.shadowRoot!.querySelector(
      'slot[name="toolbar"]'
    ) as HTMLSlotElement;
    expect(toolbar.hidden).to.be.true;

    const picker = document.createElement('button');
    picker.slot = 'toolbar';
    const slotChanged = oneEvent(slot, 'slotchange');
    el.appendChild(picker);
    await slotChanged;
    await el.updateComplete;
    expect(toolbar.hidden).to.be.false;
  });

  it('re-hides the toolbar wrapper once its slot becomes empty again', async () => {
    const el = (await fixture(
      html`<lr-chat-composer></lr-chat-composer>`
    )) as LyraChatComposer;
    const toolbar = el.shadowRoot!.querySelector(
      '[part="toolbar"]'
    ) as HTMLElement;
    const slot = el.shadowRoot!.querySelector(
      'slot[name="toolbar"]'
    ) as HTMLSlotElement;

    const picker = document.createElement('button');
    picker.slot = 'toolbar';
    let slotChanged = oneEvent(slot, 'slotchange');
    el.appendChild(picker);
    await slotChanged;
    await el.updateComplete;
    expect(toolbar.hidden).to.be.false;

    slotChanged = oneEvent(slot, 'slotchange');
    el.removeChild(picker);
    await slotChanged;
    await el.updateComplete;
    expect(toolbar.hidden).to.be.true;
  });

  it('renders declaratively-slotted toolbar content without waiting on the first slotchange', async () => {
    const el = (await fixture(html`
      <lr-chat-composer><button slot="toolbar">Model</button></lr-chat-composer>
    `)) as LyraChatComposer;
    const toolbar = el.shadowRoot!.querySelector(
      '[part="toolbar"]'
    ) as HTMLElement;
    expect(toolbar.hidden).to.be.false;
  });

  it('renders the toolbar inside the frame, sharing its :focus-within affordance', async () => {
    const el = (await fixture(html`
      <lr-chat-composer data-lr-theme-scope style="--lr-theme-transition-fast: 0s">
        <button slot="toolbar">Model</button>
      </lr-chat-composer>
    `)) as LyraChatComposer;
    const base = el.shadowRoot!.querySelector('[part="base"]') as HTMLElement;
    const toolbar = el.shadowRoot!.querySelector(
      '[part="toolbar"]'
    ) as HTMLElement;
    expect(base.contains(toolbar)).to.be.true;
    const restingBorder = getComputedStyle(base).borderTopColor;
    textareaOf(el).focus();
    await waitUntil(
      () => getComputedStyle(base).borderTopColor !== restingBorder,
      'the toolbar sits inside the part that gains the :focus-within border'
    );
  });
});

describe('actionsLayout', () => {
  it("defaults to 'inline' and reflects the attribute, rendering the row as a flex layout", async () => {
    const el = (await fixture(
      html`<lr-chat-composer></lr-chat-composer>`
    )) as LyraChatComposer;
    expect(el.actionsLayout).to.equal('inline');
    expect(el.getAttribute('actions-layout')).to.equal('inline');
    const row = el.shadowRoot!.querySelector('[part="row"]') as HTMLElement;
    expect(getComputedStyle(row).display).to.equal('flex');
  });

  it("normalizes a hostile actions-layout attribute to 'inline' and reflects that canonical value", async () => {
    const el = (await fixture(
      html`<lr-chat-composer actions-layout="bogus"></lr-chat-composer>`
    )) as LyraChatComposer;
    expect(el.actionsLayout).to.equal('inline');
    expect(el.getAttribute('actions-layout')).to.equal('inline');
  });

  it("switches the row to a CSS grid stacking start above end beside a spanning textarea under 'stacked'", async () => {
    const el = (await fixture(html`
      <lr-chat-composer actions-layout="stacked" min-rows="3">
        <button slot="start">Attach</button>
      </lr-chat-composer>
    `)) as LyraChatComposer;
    expect(el.actionsLayout).to.equal('stacked');
    const row = el.shadowRoot!.querySelector('[part="row"]') as HTMLElement;
    expect(getComputedStyle(row).display).to.equal('grid');

    const start = el.shadowRoot!.querySelector('[part="start"]') as HTMLElement;
    const end = el.shadowRoot!.querySelector('[part="end"]') as HTMLElement;
    const startRect = start.getBoundingClientRect();
    const endRect = end.getBoundingClientRect();
    const textareaRect = textareaOf(el).getBoundingClientRect();

    // start sits above end, both to the left of a spanning textarea.
    expect(startRect.bottom).to.be.at.most(endRect.top + 1);
    expect(textareaRect.left).to.be.at.least(startRect.right - 1);
    expect(textareaRect.left).to.be.at.least(endRect.right - 1);
    expect(textareaRect.height).to.be.at.least(
      startRect.height + endRect.height - 1
    );
  });

  it("puts the textarea on its own full-width line with start and end on one row below it under 'below'", async () => {
    const el = (await fixture(html`
      <div style="inline-size: 360px">
        <lr-chat-composer actions-layout="below">
          <button slot="start">Attach</button>
        </lr-chat-composer>
      </div>
    `)).querySelector('lr-chat-composer') as LyraChatComposer;
    await el.updateComplete;
    expect(el.actionsLayout).to.equal('below');
    expect(el.getAttribute('actions-layout')).to.equal('below');
    const row = el.shadowRoot!.querySelector('[part="row"]') as HTMLElement;
    expect(getComputedStyle(row).display).to.equal('grid');

    const start = el.shadowRoot!.querySelector('[part="start"]')!.getBoundingClientRect();
    const end = el.shadowRoot!.querySelector('[part="end"]')!.getBoundingClientRect();
    const textarea = textareaOf(el).getBoundingClientRect();
    const rowRect = row.getBoundingClientRect();

    // The textarea spans the row's whole inline size, above both action slots.
    expect(Math.round(textarea.left)).to.equal(Math.round(rowRect.left));
    expect(Math.round(textarea.right)).to.equal(Math.round(rowRect.right));
    expect(start.top).to.be.at.least(textarea.bottom - 1);
    expect(end.top).to.be.at.least(textarea.bottom - 1);
    // start and end share one row: start at the inline start, end at the inline end.
    expect(Math.abs(start.top + start.height / 2 - (end.top + end.height / 2))).to.be.at.most(1);
    expect(Math.round(start.left)).to.equal(Math.round(rowRect.left));
    expect(Math.round(end.right)).to.equal(Math.round(rowRect.right));
    await expect(el).to.be.accessible();
  });

  it("keeps end at the inline end under 'below' when start is empty, and mirrors under RTL", async () => {
    const wrapper = await fixture<HTMLElement>(html`
      <div dir="rtl" style="inline-size: 360px">
        <lr-chat-composer actions-layout="below">
          <button slot="start">Attach</button>
        </lr-chat-composer>
        <lr-chat-composer actions-layout="below" id="no-start"></lr-chat-composer>
      </div>
    `);
    const [withStart, withoutStart] = [...wrapper.querySelectorAll('lr-chat-composer')] as LyraChatComposer[];
    await withStart!.updateComplete;
    await withoutStart!.updateComplete;
    const rowOf = (el: LyraChatComposer): DOMRect =>
      el.shadowRoot!.querySelector('[part="row"]')!.getBoundingClientRect();
    const rectOf = (el: LyraChatComposer, part: string): DOMRect =>
      el.shadowRoot!.querySelector(`[part="${part}"]`)!.getBoundingClientRect();
    // RTL: start hugs the right edge, end the left edge.
    expect(Math.round(rectOf(withStart!, 'start').right)).to.equal(Math.round(rowOf(withStart!).right));
    expect(Math.round(rectOf(withStart!, 'end').left)).to.equal(Math.round(rowOf(withStart!).left));
    // An empty (hidden) start leaves end in place rather than pulling it to the inline start.
    expect(Math.round(rectOf(withoutStart!, 'end').left)).to.equal(Math.round(rowOf(withoutStart!).left));
    expect(rectOf(withoutStart!, 'end').top).to.be.at.least(rectOf(withoutStart!, 'textarea').bottom - 1);
  });

  it("keeps min-rows/max-rows growth and inner scrolling under 'below'", async () => {
    const el = (await fixture(html`
      <lr-chat-composer actions-layout="below" min-rows="2" max-rows="3"></lr-chat-composer>
    `)) as LyraChatComposer;
    const ta = textareaOf(el);
    const lineHeight = parseFloat(getComputedStyle(ta).lineHeight);
    const restingHeight = ta.getBoundingClientRect().height;
    expect(restingHeight).to.be.at.least(lineHeight * 2);
    el.value = 'one\ntwo\nthree\nfour\nfive\nsix';
    await el.updateComplete;
    await waitUntil(() => ta.style.overflowY === 'auto', 'textarea never switched to inner scrolling');
    const grownHeight = ta.getBoundingClientRect().height;
    expect(grownHeight).to.be.greaterThan(restingHeight);
    expect(grownHeight).to.be.at.most(lineHeight * 3 + parseFloat(getComputedStyle(ta).paddingTop) * 2 + 2);
  });
});

it("hides the built-in button entirely once the end slot has assigned content", async () => {
  const el = (await fixture(html`
    <lr-chat-composer>
      <button slot="end">Custom send</button>
    </lr-chat-composer>
  `)) as LyraChatComposer;
  expect(actionButtonOf(el) === null).to.equal(true);
});

it("shows the built-in button again if the end slot becomes empty", async () => {
  const el = (await fixture(
    html`<lr-chat-composer></lr-chat-composer>`
  )) as LyraChatComposer;
  const slot = el.shadowRoot!.querySelector(
    'slot[name="end"]'
  ) as HTMLSlotElement;
  expect(actionButtonOf(el) !== null).to.equal(true);

  const custom = document.createElement("button");
  custom.slot = "end";
  let slotChanged = oneEvent(slot, "slotchange");
  el.appendChild(custom);
  await slotChanged;
  await el.updateComplete;
  expect(actionButtonOf(el) === null).to.equal(true);

  slotChanged = oneEvent(slot, "slotchange");
  el.removeChild(custom);
  await slotChanged;
  await el.updateComplete;
  expect(actionButtonOf(el) !== null).to.equal(true);
});

it("disables both the textarea and the built-in button when disabled", async () => {
  const el = (await fixture(
    html`<lr-chat-composer disabled></lr-chat-composer>`
  )) as LyraChatComposer;
  expect(textareaOf(el).disabled).to.be.true;
  expect(actionButtonOf(el)!.disabled).to.be.true;
});

it('reflects rows="min-rows" onto the native textarea attribute', async () => {
  const el = (await fixture(
    html`<lr-chat-composer min-rows="3"></lr-chat-composer>`
  )) as LyraChatComposer;
  await el.updateComplete;
  expect(textareaOf(el).getAttribute("rows")).to.equal("3");
});

it('normalizes a non-finite or non-positive min-rows to 1 rather than rendering rows="NaN"/0/negative', async () => {
  const nan = (await fixture(
    html`<lr-chat-composer min-rows="not-a-number"></lr-chat-composer>`
  )) as LyraChatComposer;
  await nan.updateComplete;
  expect(textareaOf(nan).getAttribute("rows")).to.equal("1");

  const zero = (await fixture(
    html`<lr-chat-composer min-rows="0"></lr-chat-composer>`
  )) as LyraChatComposer;
  await zero.updateComplete;
  expect(textareaOf(zero).getAttribute("rows")).to.equal("1");

  const negative = (await fixture(
    html`<lr-chat-composer min-rows="-5"></lr-chat-composer>`
  )) as LyraChatComposer;
  await negative.updateComplete;
  expect(textareaOf(negative).getAttribute("rows")).to.equal("1");
});

it("clamps max-rows up to min-rows when an inverted (or non-finite) pair is authored, instead of collapsing the growable range", async () => {
  const inverted = (await fixture(
    html`<lr-chat-composer min-rows="5" max-rows="2"></lr-chat-composer>`
  )) as LyraChatComposer;
  const el = inverted as unknown as {
    effectiveMinRows: number;
    effectiveMaxRows: number;
  };
  expect(el.effectiveMinRows).to.equal(5);
  expect(
    el.effectiveMaxRows,
    "max-rows must never end up below min-rows"
  ).to.equal(5);

  const nonFiniteMax = (await fixture(
    html`<lr-chat-composer
      min-rows="4"
      max-rows="not-a-number"
    ></lr-chat-composer>`
  )) as LyraChatComposer;
  const elNonFinite = nonFiniteMax as unknown as {
    effectiveMinRows: number;
    effectiveMaxRows: number;
  };
  expect(elNonFinite.effectiveMinRows).to.equal(4);
  expect(elNonFinite.effectiveMaxRows).to.equal(4);
});

it("grows the textarea height as multi-line content is typed, then switches to internal scrolling past max-rows", async () => {
  const el = (await fixture(
    html`<lr-chat-composer min-rows="1" max-rows="3"></lr-chat-composer>`
  )) as LyraChatComposer;
  const ta = textareaOf(el);
  const singleLineHeight = parseFloat(ta.style.height);

  el.value = "one\ntwo";
  await el.updateComplete;
  const twoLineHeight = parseFloat(ta.style.height);
  expect(twoLineHeight).to.be.greaterThan(singleLineHeight);
  expect(
    ta.style.overflowY,
    "still within max-rows, no internal scrollbar yet"
  ).to.equal("hidden");

  el.value = "one\ntwo\nthree";
  await el.updateComplete;
  const threeLineHeight = parseFloat(ta.style.height);
  expect(threeLineHeight).to.be.greaterThan(twoLineHeight);

  el.value = "one\ntwo\nthree\nfour\nfive\nsix";
  await el.updateComplete;
  const overflowedHeight = parseFloat(ta.style.height);
  expect(
    overflowedHeight,
    "height must be clamped at max-rows, not keep growing past it"
  ).to.equal(threeLineHeight);
  expect(
    ta.style.overflowY,
    "content taller than max-rows must switch to internal scrolling"
  ).to.equal("auto");
  expect(ta.scrollHeight).to.be.greaterThan(ta.clientHeight);
});

it('clips horizontal textarea overflow unless the real native wrap attribute is off', async () => {
  const soft = (await fixture(
    html`<lr-chat-composer wrap="soft"></lr-chat-composer>`
  )) as LyraChatComposer;
  const off = (await fixture(
    html`<lr-chat-composer wrap="off"></lr-chat-composer>`
  )) as LyraChatComposer;

  expect(textareaOf(soft).getAttribute('wrap')).to.equal('soft');
  expect(getComputedStyle(textareaOf(soft)).overflowX).to.equal('hidden');
  expect(textareaOf(off).getAttribute('wrap')).to.equal('off');
  expect(getComputedStyle(textareaOf(off)).overflowX).to.equal('auto');
});

it("re-fits the textarea height when the host narrows, with no value/min-rows/max-rows change", async () => {
  const el = (await fixture(
    html`<lr-chat-composer
      style="display: block; width: 600px"
      min-rows="1"
      max-rows="10"
    ></lr-chat-composer>`
  )) as LyraChatComposer;
  const ta = textareaOf(el);

  el.value =
    "This message is long enough to wrap across several lines once the composer gets a lot narrower than it started.";
  await el.updateComplete;
  const wideHeight = parseFloat(ta.style.height);

  // Narrowing the host (a responsive breakpoint, a sidebar toggle, a window
  // resize, an orientation change) never touches value/min-rows/max-rows, so
  // only a ResizeObserver on the textarea's own box -- not the updated()
  // property-change gate -- can catch this and re-run resizeTextarea().
  el.style.width = "140px";
  await waitUntil(
    () => parseFloat(ta.style.height) > wideHeight,
    "textarea height must grow once the ResizeObserver reports the narrower width",
    { timeout: 2000 }
  );
  const narrowHeight = parseFloat(ta.style.height);
  expect(narrowHeight).to.be.greaterThan(wideHeight);
});

it("re-arms the width-triggered auto-resize after a disconnect/reconnect (e.g. a drag-drop reparent)", async () => {
  const el = (await fixture(
    html`<lr-chat-composer
      style="display: block; width: 600px"
      min-rows="1"
      max-rows="10"
    ></lr-chat-composer>`
  )) as LyraChatComposer;
  const ta = textareaOf(el);
  const longValue =
    "This message is long enough to wrap across several lines once the composer gets a lot narrower than it started.";
  el.value = longValue;
  await el.updateComplete;

  // Simulate a reparent: physically move the same element node out of and
  // back into the document, running disconnectedCallback() then
  // connectedCallback() -- not a fresh fixture(), which would only prove a
  // brand-new instance works.
  const parent = el.parentElement!;
  parent.removeChild(el);
  parent.appendChild(el);
  await el.updateComplete;

  const wideHeight = parseFloat(ta.style.height);
  el.style.width = "140px";
  await waitUntil(
    () => parseFloat(ta.style.height) > wideHeight,
    "textarea height must still grow on width changes after a reconnect -- the ResizeObserver must have been re-armed, not left permanently dead",
    { timeout: 2000 }
  );
  expect(parseFloat(ta.style.height)).to.be.greaterThan(wideHeight);
});

it("keeps a populated long draft inside a 320px allocation", async () => {
  const longDraft =
    "Please compare the deployment logs with the last successful release and summarize the rollback risk. ".repeat(
      3
    );
  const container = (await fixture(html`
    <div style="inline-size: 320px; max-inline-size: 100%;">
      <lr-chat-composer min-rows="1" max-rows="4" .value=${longDraft}>
        <button slot="start" type="button" aria-label="Attach file">
          Attach
        </button>
        <span slot="chips">deployment-notes.md</span>
      </lr-chat-composer>
    </div>
  `)) as HTMLElement;
  const el = container.querySelector("lr-chat-composer") as LyraChatComposer;
  await el.updateComplete;

  const base = el.shadowRoot!.querySelector('[part="base"]') as HTMLElement;
  const textarea = textareaOf(el);
  expect(el.getBoundingClientRect().width).to.be.at.most(320);
  expect(base.scrollWidth).to.be.at.most(base.clientWidth + 1);
  expect(textarea.scrollWidth).to.be.at.most(textarea.clientWidth + 1);
  expect(el.shadowRoot!.querySelector('[part="chips"]')?.hasAttribute("hidden"))
    .to.be.false;
});

it("rebinds textarea observation and coalesced resize frames to the adopted owner realm", async () => {
  const el = (await fixture(
    html`<lr-chat-composer></lr-chat-composer>`
  )) as LyraChatComposer;
  await el.updateComplete;
  el.remove();
  const iframe = document.createElement("iframe");
  document.body.append(iframe);
  const frameDocument = iframe.contentDocument;
  const frameWindow = iframe.contentWindow;
  if (!frameDocument || !frameWindow) {
    iframe.remove();
    throw new Error("The iframe realm was unavailable.");
  }
  const originalResizeObserver = frameWindow.ResizeObserver;
  const originalRequestAnimationFrame = frameWindow.requestAnimationFrame;
  const originalCancelAnimationFrame = frameWindow.cancelAnimationFrame;
  let resizeCallback: ResizeObserverCallback | undefined;
  let observerDisconnects = 0;
  const frames = new Map<number, FrameRequestCallback>();
  const cancelledFrames: number[] = [];
  class OwnerResizeObserver implements ResizeObserver {
    constructor(callback: ResizeObserverCallback) {
      resizeCallback = callback;
    }
    observe(): void {}
    unobserve(): void {}
    disconnect(): void {
      observerDisconnects += 1;
    }
  }
  frameWindow.ResizeObserver = OwnerResizeObserver;
  frameWindow.requestAnimationFrame = ((
    callback: FrameRequestCallback
  ): number => {
    frames.set(52, callback);
    return 52;
  }) as typeof frameWindow.requestAnimationFrame;
  frameWindow.cancelAnimationFrame = ((handle: number): void => {
    cancelledFrames.push(handle);
    frames.delete(handle);
  }) as typeof frameWindow.cancelAnimationFrame;

  try {
    frameDocument.body.append(frameDocument.adoptNode(el));
    expect(
      resizeCallback,
      "the destination window constructs the textarea observer"
    ).to.be.a("function");
    resizeCallback!(
      [
        {
          contentBoxSize: [{ inlineSize: 123 }],
        } as unknown as ResizeObserverEntry,
      ],
      {} as ResizeObserver
    );
    const staleFrame = frames.get(52);
    resizeCallback!([], {} as ResizeObserver);
    resizeCallback!([{ contentRect: { width: 246 } } as ResizeObserverEntry], {} as ResizeObserver);
    expect(frames.get(52) === staleFrame).to.equal(true);
    expect(
      staleFrame,
      "the observer schedules through the destination window"
    ).to.be.a("function");

    document.adoptNode(el);
    expect(
      observerDisconnects,
      "adoption disconnects the old observer"
    ).to.equal(1);
    expect(
      cancelledFrames,
      "adoption cancels through the scheduling window"
    ).to.deep.equal([52]);
    let resizeCalls = 0;
    (el as unknown as { resizeTextarea(): void }).resizeTextarea = () => {
      resizeCalls += 1;
    };
    staleFrame!(0);
    expect(
      resizeCalls,
      "a stale old-realm frame cannot resize the adopted composer"
    ).to.equal(0);
  } finally {
    frameWindow.ResizeObserver = originalResizeObserver;
    frameWindow.requestAnimationFrame = originalRequestAnimationFrame;
    frameWindow.cancelAnimationFrame = originalCancelAnimationFrame;
    if (el.ownerDocument !== document) document.adoptNode(el);
    el.remove();
    iframe.remove();
  }
});

it("participates in a form: submits its value under name", async () => {
  const form = (await fixture(html`
    <form>
      <lr-chat-composer name="message" value="hello world"></lr-chat-composer>
    </form>
  `)) as HTMLFormElement;
  expect(new FormData(form).get("message")).to.equal("hello world");
});

it("blocks a required, empty composer from submitting the form", async () => {
  const form = (await fixture(
    html`<form>
      <lr-chat-composer name="message" required></lr-chat-composer>
    </form>`
  )) as HTMLFormElement;
  expect(form.reportValidity()).to.be.false;

  const el = form.querySelector("lr-chat-composer") as LyraChatComposer;
  el.value = "not empty";
  await el.updateComplete;
  expect(form.reportValidity()).to.be.true;
});

it("forwards required and touched validity state to the textarea", async () => {
  const el = (await fixture(
    html`<lr-chat-composer required></lr-chat-composer>`
  )) as LyraChatComposer;
  const textarea = textareaOf(el);

  expect(textarea.required).to.be.true;
  expect(textarea.getAttribute("aria-required")).to.equal("true");
  expect(textarea.getAttribute("aria-invalid")).to.equal("false");

  textarea.dispatchEvent(new FocusEvent("blur"));
  await el.updateComplete;
  expect(textarea.getAttribute("aria-invalid")).to.equal("true");

  el.value = "Ready";
  await el.updateComplete;
  expect(textarea.getAttribute("aria-invalid")).to.equal("false");

  el.required = false;
  await el.updateComplete;
  expect(textarea.required).to.be.false;
  expect(textarea.getAttribute("aria-required")).to.equal("false");
});

it("does not mark touched from a blur caused by the control itself becoming disabled", async () => {
  // Regression test: disabling a focused native control force-blurs
  // it as plain platform behavior, not a real user interaction -- that blur can land synchronously
  // nested inside the very property write that disabled this control, before this render has even
  // reached the internal textarea's own `disabled` attribute. Checked directly against the private
  // `touched` state rather than `aria-invalid`, which can lag a render behind.
  const el = (await fixture(
    html`<lr-chat-composer></lr-chat-composer>`
  )) as LyraChatComposer;
  const ta = textareaOf(el);
  ta.focus();
  // Never chai-compare DOM nodes directly (hangs the whole file) -- compare identity as a plain
  // boolean instead.
  expect(el.shadowRoot!.activeElement === ta).to.be.true;

  el.disabled = true;
  await el.updateComplete;

  expect(
    (el as unknown as { touched: boolean }).touched,
    "a disable-forced blur must not mark the field touched"
  ).to.be.false;
});

it("still marks touched from a real, non-disabled blur", async () => {
  const el = (await fixture(
    html`<lr-chat-composer></lr-chat-composer>`
  )) as LyraChatComposer;
  const ta = textareaOf(el);
  ta.focus();
  ta.blur();
  await el.updateComplete;

  expect((el as unknown as { touched: boolean }).touched).to.be.true;
});

it("reveals invalid state after validation and clears touched presentation on form reset", async () => {
  const form = (await fixture(html`
    <form><lr-chat-composer name="message" required></lr-chat-composer></form>
  `)) as HTMLFormElement;
  const el = form.querySelector("lr-chat-composer") as LyraChatComposer;
  const textarea = textareaOf(el);

  expect(textarea.getAttribute("aria-invalid")).to.equal("false");
  expect(form.reportValidity()).to.be.false;
  await el.updateComplete;
  expect(textarea.getAttribute("aria-invalid")).to.equal("true");

  form.reset();
  await el.updateComplete;
  expect(textarea.getAttribute("aria-invalid")).to.equal("false");
});

it("focuses its textarea when direct or form submission validation fails", async () => {
  const form = (await fixture(html`
    <form>
      <button type="button" id="sentinel">Before</button>
      <lr-chat-composer name="message" required></lr-chat-composer>
      <button type="submit">Submit</button>
    </form>
  `)) as HTMLFormElement;
  const el = form.querySelector("lr-chat-composer") as LyraChatComposer;
  const sentinel = form.querySelector("#sentinel") as HTMLButtonElement;

  sentinel.focus();
  expect(document.activeElement?.id).to.equal("sentinel");
  expect(el.reportValidity()).to.be.false;
  expect(document.activeElement?.localName).to.equal("lr-chat-composer");
  expect(el.shadowRoot!.activeElement?.getAttribute("part")).to.equal(
    "textarea"
  );

  let submits = 0;
  form.addEventListener("submit", (event) => {
    event.preventDefault();
    submits += 1;
  });
  sentinel.focus();
  expect(document.activeElement?.id).to.equal("sentinel");
  form.requestSubmit();
  expect(submits).to.equal(0);
  expect(document.activeElement?.localName).to.equal("lr-chat-composer");
  expect(el.shadowRoot!.activeElement?.getAttribute("part")).to.equal(
    "textarea"
  );
});

it("restores the declared default value on form.reset()", async () => {
  const form = (await fixture(html`
    <form>
      <lr-chat-composer name="message" value="draft"></lr-chat-composer>
    </form>
  `)) as HTMLFormElement;
  const el = form.querySelector("lr-chat-composer") as LyraChatComposer;
  el.value = "edited";
  await el.updateComplete;

  form.reset();
  await el.updateComplete;
  expect(el.value).to.equal("draft");
});

it("formDisabledCallback disables the control via a fieldset", async () => {
  const form = (await fixture(html`
    <form>
      <fieldset disabled>
        <lr-chat-composer name="message"></lr-chat-composer>
      </fieldset>
    </form>
  `)) as HTMLFormElement;
  const el = form.querySelector("lr-chat-composer") as LyraChatComposer;
  // `el.disabled` (the consumer-facing IDL property/attribute) is never
  // mutated by fieldset cascading -- only the combined `effectiveDisabled`
  // reflects it (mirrors lr-combobox/lr-select's identical
  // `_fieldsetDisabled`/`effectiveDisabled` pattern).
  expect((el as unknown as { effectiveDisabled: boolean }).effectiveDisabled).to
    .be.true;
  expect(el.disabled).to.be.false;
});

it("dims the base part via the :disabled pseudo-class when disabled only through an ancestor fieldset", async () => {
  // effectiveDisabled correctly gates the textarea/button underneath even
  // when disabled purely by fieldset cascading (see the test above), but
  // that alone doesn't prove the *visual* treatment follows -- the base
  // part's opacity/cursor styling is keyed off a CSS selector
  // (:host(:disabled)), not effectiveDisabled, so it needs its own
  // assertion. Mirrors lr-checkbox's identical fieldset/computed-style
  // coverage.
  const form = (await fixture(html`
    <form>
      <fieldset disabled>
        <lr-chat-composer name="message"></lr-chat-composer>
      </fieldset>
    </form>
  `)) as HTMLFormElement;
  const el = form.querySelector("lr-chat-composer") as LyraChatComposer;
  const base = el.shadowRoot!.querySelector('[part="base"]') as HTMLElement;

  expect(el.disabled).to.be.false;
  expect((el as unknown as { effectiveDisabled: boolean }).effectiveDisabled).to
    .be.true;
  expect(getComputedStyle(base).opacity).to.equal("0.5");
  expect(getComputedStyle(base).cursor).to.equal("not-allowed");
});

/** Resolve a declaration value (var()s, color-mix() and all) for `property` inside the component's
 *  shadow scope, returning the browser's computed value for `readProperty`. Rendering it rather than
 *  reading the stylesheet is the point: a broken var() chain or an unregistered token computes to
 *  something else entirely, and only the browser can tell us which. */
function resolveInShadow(
  el: HTMLElement,
  property: string,
  value: string,
  readProperty = property
): string {
  const probe = document.createElement("span");
  probe.style.setProperty(property, value);
  el.shadowRoot!.appendChild(probe);
  const computed = getComputedStyle(probe).getPropertyValue(readProperty);
  probe.remove();
  return computed;
}

it('escalates the send button from resting to hover to pressed with the shared colour-mix tokens', async () => {
  const el = await fixture<LyraChatComposer>(html`
    <lr-chat-composer data-lr-theme-scope style="--lr-transition-fast: 0s"></lr-chat-composer>
  `);
  const button = actionButtonOf(el)!;
  const styles = getComputedStyle(button);
  const fill = (value: string) => resolveInShadow(el, 'background', value, 'background-color');
  const resting = fill('var(--lr-color-brand)');
  const hovered = fill('color-mix(in oklab, var(--lr-color-brand), var(--lr-color-mix-partner) var(--lr-color-mix-hover))');
  const pressed = fill('color-mix(in oklab, var(--lr-color-brand), var(--lr-color-mix-partner) var(--lr-color-mix-active))');

  expect(hovered).to.not.equal(resting);
  expect(pressed).to.not.equal(hovered);
  expect(pressed).to.not.equal(resting);

  try {
    await resetMouse();
    expect(styles.backgroundColor).to.equal(resting);
    await hoverUntilMatched(button, 'the Send action never took the pointer');
    await waitUntil(() => styles.backgroundColor === hovered, 'hover uses the shared hover mix');
    expect(styles.filter).to.equal('none');
    await sendMouse({ type: 'down' });
    await waitUntil(() => styles.backgroundColor === pressed, 'press uses the shared press mix');
    expect(styles.filter).to.equal('none');
    await sendMouse({ type: 'up' });
  } finally {
    await resetMouse();
  }
});

it('themes the built-in action across idle, hover, pressed, disabled and busy states', async () => {
  const el = await fixture<LyraChatComposer>(html`
    <lr-chat-composer data-lr-theme-scope
      style="
        --lr-chat-composer-action-bg: rgb(20, 30, 40);
        --lr-chat-composer-action-color: rgb(250, 250, 250);
        --lr-chat-composer-action-radius: 50%;
        --lr-chat-composer-action-size: 52px;
        --lr-chat-composer-action-hover-bg: rgb(30, 40, 50);
        --lr-chat-composer-action-hover-color: rgb(240, 240, 240);
        --lr-chat-composer-action-active-bg: rgb(40, 50, 60);
        --lr-chat-composer-action-active-color: rgb(230, 230, 230);
        --lr-chat-composer-action-disabled-bg: rgb(50, 60, 70);
        --lr-chat-composer-action-disabled-color: rgb(220, 220, 220);
        --lr-chat-composer-busy-bg: rgb(60, 70, 80);
        --lr-chat-composer-busy-color: rgb(210, 210, 210);
        --lr-transition-fast: 0s"
    ></lr-chat-composer>
  `);
  const button = actionButtonOf(el)!;
  const styles = getComputedStyle(button);
  const paint = () => [styles.backgroundColor, styles.color];

  try {
    await resetMouse();
    expect(paint()).to.deep.equal(['rgb(20, 30, 40)', 'rgb(250, 250, 250)']);
    expect([styles.inlineSize, styles.blockSize, styles.borderStartStartRadius])
      .to.deep.equal(['52px', '52px', '50%']);

    await hoverUntilMatched(button, 'the Send action never took the pointer');
    await waitUntil(() => styles.backgroundColor === 'rgb(30, 40, 50)');
    expect(paint()).to.deep.equal(['rgb(30, 40, 50)', 'rgb(240, 240, 240)']);
    await sendMouse({ type: 'down' });
    await waitUntil(() => styles.backgroundColor === 'rgb(40, 50, 60)');
    expect(paint()).to.deep.equal(['rgb(40, 50, 60)', 'rgb(230, 230, 230)']);
    await sendMouse({ type: 'up' });

    el.submitDisabled = true;
    await el.updateComplete;
    expect(button.disabled).to.equal(true);
    expect(paint()).to.deep.equal(['rgb(50, 60, 70)', 'rgb(220, 220, 220)']);
    expect(Number(styles.opacity)).to.be.lessThan(1);
    await resetMouse();

    el.status = 'streaming';
    await el.updateComplete;
    expect(button.disabled).to.equal(false);
    expect(button.getAttribute('aria-label')).to.equal('Stop generating');
    expect(paint()).to.deep.equal(['rgb(60, 70, 80)', 'rgb(210, 210, 210)']);
    expect([styles.inlineSize, styles.blockSize, styles.borderStartStartRadius])
      .to.deep.equal(['52px', '52px', '50%']);
    const minimum = Number.parseFloat(styles.minInlineSize);
    el.style.setProperty('--lr-chat-composer-action-size', '1px');
    expect(Number.parseFloat(styles.inlineSize)).to.equal(minimum);
  } finally {
    await resetMouse();
  }
});

it("gives the busy Stop action distinct hover and pressed feedback", async () => {
  const el = (await fixture(html`
    <lr-chat-composer data-lr-theme-scope
      status="streaming"
      style="--lr-chat-composer-busy-bg: rgb(10, 20, 30); --lr-transition-fast: 0s"
    ></lr-chat-composer>
  `)) as LyraChatComposer;
  const button = actionButtonOf(el)!;
  expect(
    button.getBoundingClientRect().width,
    "the busy Stop action has real geometry to point at"
  ).to.be.greaterThan(0);

  try {
    await resetMouse();
    const resting = getComputedStyle(button).backgroundColor;
    // `sendMouse` resolves when the synthesized command completes, not when the engine has
    // processed the native pointer event it produced -- so land the pointer with
    // `hoverUntilMatched` (it re-reads the rect and re-dispatches until `:hover` really matches)
    // and poll the rendered fill, rather than reading it straight after a single move.
    await hoverUntilMatched(
      button,
      "the busy Stop action never took the pointer"
    );
    await waitUntil(
      () => getComputedStyle(button).backgroundColor !== resting,
      "the busy Stop action never picked up its hover tint"
    );
    const hovered = getComputedStyle(button).backgroundColor;
    expect(hovered, "hover tints the busy Stop action").to.not.equal(resting);

    await sendMouse({ type: "down" });
    await waitUntil(
      () => getComputedStyle(button).backgroundColor !== hovered,
      "the pressed busy Stop action never stepped past its hover fill"
    );
    const pressed = getComputedStyle(button).backgroundColor;
    expect(
      pressed,
      "pressed deepens the busy Stop action beyond hover"
    ).to.not.equal(hovered);
    await sendMouse({ type: "up" });
  } finally {
    await resetMouse();
  }
});

it("recolors the busy action-button background via --lr-chat-composer-busy-bg without affecting the textarea placeholder color", async () => {
  // Both the busy action-button background and the textarea placeholder default to the same
  // shared --lr-color-text-quiet token. --lr-chat-composer-busy-bg exists precisely so a consumer
  // can override the button's busy fill alone -- overriding the shared token directly would
  // recolor the placeholder too.
  const el = (await fixture(html`
    <lr-chat-composer
      status="streaming"
      placeholder="Message"
      style="--lr-chat-composer-busy-bg: rgb(10, 20, 30)"
    ></lr-chat-composer>
  `)) as LyraChatComposer;
  await el.updateComplete;
  const button = actionButtonOf(el)!;
  expect(getComputedStyle(button).backgroundColor).to.equal("rgb(10, 20, 30)");

  const placeholderColor = renderedPlaceholderColor(el);
  expect(placeholderColor).to.not.equal("rgb(10, 20, 30)");
});

it("falls back to the shared --lr-color-text-quiet token for the busy background when unset", async () => {
  const el = (await fixture(
    html`<lr-chat-composer status="sending"></lr-chat-composer>`
  )) as LyraChatComposer;
  await el.updateComplete;
  const button = actionButtonOf(el)!;
  const placeholderColor = renderedPlaceholderColor(el);
  expect(getComputedStyle(button).backgroundColor).to.equal(placeholderColor);
});

it("is accessible in the default, empty state", async () => {
  const el = (await fixture(
    html`<lr-chat-composer
      placeholder="Message the assistant…"
    ></lr-chat-composer>`
  )) as LyraChatComposer;
  await expect(el).to.be.accessible();
});

it("is accessible in a populated, busy, chip-laden state", async () => {
  const el = (await fixture(html`
    <lr-chat-composer
      status="streaming"
      value="Looking into the last three commits…"
    >
      <span slot="chips">diff.patch</span>
    </lr-chat-composer>
  `)) as LyraChatComposer;
  await el.updateComplete;
  await expect(el).to.be.accessible();
});

describe("native textarea surface", () => {
  it("spellcheck defaults to true", async () => {
    const el = (await fixture(
      html`<lr-chat-composer></lr-chat-composer>`
    )) as LyraChatComposer;
    expect(textareaOf(el).spellcheck).to.be.true;
  });

  it('parses spellcheck="FALSE" case-insensitively', async () => {
    const el = await fixture<LyraChatComposer>(
      html`<lr-chat-composer spellcheck="FALSE"></lr-chat-composer>`
    );
    expect(el.spellcheck).to.equal(false);
    expect(textareaOf(el).spellcheck).to.equal(false);
  });

  it("forwards native editing-assistance attributes onto the textarea", async () => {
    const el = (await fixture(html`
      <lr-chat-composer
        spellcheck="false"
        autocapitalize="off"
        autocorrect="off"
        wrap="hard"
        autocomplete="one-time-code"
        inputmode="numeric"
        enterkeyhint="send"
      ></lr-chat-composer>
    `)) as LyraChatComposer;
    const ta = textareaOf(el);
    expect(ta.spellcheck).to.be.false;
    expect(ta.getAttribute("autocapitalize")).to.equal("off");
    expect(ta.getAttribute("autocorrect")).to.equal("off");
    expect(ta.getAttribute("wrap")).to.equal("hard");
    expect(ta.getAttribute("autocomplete")).to.equal("one-time-code");
    expect(ta.getAttribute("inputmode")).to.equal("numeric");
    expect(ta.getAttribute("enterkeyhint")).to.equal("send");
    expect(el.autocorrect).to.be.false;
  });

  it("uses the canonical boolean autocorrect IDL while accepting string writes", async () => {
    const el = (await fixture(
      html`<lr-chat-composer></lr-chat-composer>`
    )) as LyraChatComposer;
    expect(el.autocorrect).to.be.true;
    expect(textareaOf(el).hasAttribute("autocorrect")).to.be.false;

    const compatible = el as unknown as { autocorrect: boolean | string };
    compatible.autocorrect = "off";
    await el.updateComplete;
    expect(el.autocorrect).to.be.false;
    expect(textareaOf(el).getAttribute("autocorrect")).to.equal("off");

    compatible.autocorrect = "sentences";
    await el.updateComplete;
    expect(el.autocorrect).to.be.true;
    expect(textareaOf(el).hasAttribute("autocorrect")).to.be.false;
  });

  it("forwards readOnly/minLength/maxLength and mirrors intrinsic length validity", async () => {
    const el = (await fixture(html`
      <lr-chat-composer
        value="four"
        readonly
        minlength="5"
        maxlength="8"
      ></lr-chat-composer>
    `)) as LyraChatComposer;
    const textarea = textareaOf(el);
    expect(el.readOnly).to.be.true;
    expect(textarea.readOnly).to.be.true;
    expect(textarea.minLength).to.equal(5);
    expect(textarea.maxLength).to.equal(8);
    expect(el.checkValidity(), "read-only bars intrinsic validation").to.be
      .true;

    el.readOnly = false;
    await el.updateComplete;
    expect(el.checkValidity()).to.be.false;
    expect(el.validity.tooShort).to.be.true;

    el.value = "ninechars";
    await el.updateComplete;
    expect(el.validity.tooLong).to.be.true;

    el.minLength = undefined;
    el.maxLength = undefined;
    await el.updateComplete;
    expect(textarea.hasAttribute("minlength")).to.be.false;
    expect(textarea.hasAttribute("maxlength")).to.be.false;
    expect(el.checkValidity()).to.be.true;

    el.minLength = Number.NaN;
    el.maxLength = Number.POSITIVE_INFINITY;
    await el.updateComplete;
    expect(textarea.hasAttribute("minlength")).to.be.false;
    expect(textarea.hasAttribute("maxlength")).to.be.false;

    el.minLength = -1;
    el.maxLength = 7.9;
    await el.updateComplete;
    expect(textarea.hasAttribute("minlength")).to.be.false;
    expect(textarea.maxLength).to.equal(7);
  });

  it("blocks a same-dispatch edit after the host becomes read-only", async () => {
    const el = (await fixture(
      html`<lr-chat-composer value="stable"></lr-chat-composer>`
    )) as LyraChatComposer;
    const textarea = textareaOf(el);
    let nativeInputs = 0;
    let prefixedInputs = 0;
    el.addEventListener("input", () => nativeInputs++);
    el.addEventListener("lr-input", () => prefixedInputs++);
    el.addEventListener(
      "input",
      () => {
        el.readOnly = true;
      },
      { capture: true }
    );
    textarea.value = "must not commit";
    textarea.dispatchEvent(
      new InputEvent("input", { data: "x", bubbles: true, composed: true })
    );
    await el.updateComplete;
    expect(el.value).to.equal("stable");
    expect(nativeInputs).to.equal(0);
    expect(prefixedInputs).to.equal(0);
  });

  it("ignores a synthetic input/change dispatch while effectively disabled, leaving the value unchanged", async () => {
    const el = (await fixture(
      html`<lr-chat-composer value="stable" disabled></lr-chat-composer>`
    )) as LyraChatComposer;
    const textarea = textareaOf(el);
    let nativeInputs = 0;
    let nativeChanges = 0;
    el.addEventListener("input", () => nativeInputs++);
    el.addEventListener("change", () => nativeChanges++);
    textarea.value = "attempted edit";
    textarea.dispatchEvent(
      new InputEvent("input", { data: "x", bubbles: true, composed: true })
    );
    textarea.dispatchEvent(
      new Event("change", { bubbles: true, composed: true })
    );
    expect(el.value).to.equal("stable");
    expect(nativeInputs).to.equal(0);
    expect(nativeChanges).to.equal(0);
  });

  it("stops a synthetic focus dispatch from bubbling out while effectively disabled", async () => {
    const el = (await fixture(
      html`<lr-chat-composer disabled></lr-chat-composer>`
    )) as LyraChatComposer;
    const textarea = textareaOf(el);
    let focused = false;
    el.addEventListener("focus", () => (focused = true));
    textarea.dispatchEvent(
      new FocusEvent("focus", { bubbles: true, composed: true })
    );
    expect(focused).to.be.false;
  });

  it("exposes focus, blur, selection, and range editing while keeping the form value synchronized", async () => {
    const form = (await fixture(html`
      <form>
        <lr-chat-composer name="message" value="hello world"></lr-chat-composer>
      </form>
    `)) as HTMLFormElement;
    const el = form.querySelector("lr-chat-composer") as LyraChatComposer;
    const ta = textareaOf(el);

    expect(el.input?.getAttribute("part")).to.equal("textarea");
    el.focus();
    expect(el.shadowRoot!.activeElement === ta).to.be.true;

    el.setSelectionRange(6, 11, "forward");
    expect(el.selectionStart).to.equal(6);
    expect(el.selectionEnd).to.equal(11);
    expect(el.selectionDirection).to.equal("forward");

    el.setRangeText("there", 6, 11, "select");
    expect(el.value).to.equal("hello there");
    expect(new FormData(form).get("message")).to.equal("hello there");

    el.setSelectionRange(6, 11);
    el.setRangeText("world");
    expect(el.value).to.equal("hello world");
    expect(new FormData(form).get("message")).to.equal("hello world");

    el.select();
    expect(el.selectionStart).to.equal(0);
    expect(el.selectionEnd).to.equal(el.value.length);
    el.blur();
    expect(el.shadowRoot!.activeElement === null).to.equal(true);
  });

  it("renders and sizes normally when the owner realm has no ResizeObserver support", async () => {
    const original = window.ResizeObserver;
    (window as unknown as { ResizeObserver?: unknown }).ResizeObserver =
      undefined;
    try {
      const el = (await fixture(
        html`<lr-chat-composer></lr-chat-composer>`
      )) as LyraChatComposer;
      expect(el.input).to.not.equal(null);
      expect(textareaOf(el).style.height).to.not.equal("");
    } finally {
      window.ResizeObserver = original;
    }
  });

  it("forwards host click() to the textarea unless effectively disabled", async () => {
    const enabled = (await fixture(
      html`<lr-chat-composer></lr-chat-composer>`
    )) as LyraChatComposer;
    enabled.click();
    expect(enabled.shadowRoot!.activeElement === textareaOf(enabled)).to.be
      .true;

    const fieldset = (await fixture(html`
      <fieldset disabled><lr-chat-composer></lr-chat-composer></fieldset>
    `)) as HTMLFieldSetElement;
    const disabled = fieldset.querySelector(
      "lr-chat-composer"
    ) as LyraChatComposer;
    disabled.click();
    expect(disabled.shadowRoot!.activeElement === null).to.be.true;
  });
});

describe("blur/focus bubbling", () => {
  it("re-dispatches a bubbling, composed blur event when the native textarea blurs", async () => {
    const el = (await fixture(
      html`<lr-chat-composer></lr-chat-composer>`
    )) as LyraChatComposer;
    const ta = textareaOf(el);
    ta.focus();
    const eventPromise = oneEvent(el, "blur");
    ta.blur();
    const ev = await eventPromise;
    expect(ev.bubbles).to.be.true;
    expect(ev.composed).to.be.true;
  });

  it("re-dispatches a bubbling, composed focus event when the native textarea focuses", async () => {
    const el = (await fixture(
      html`<lr-chat-composer></lr-chat-composer>`
    )) as LyraChatComposer;
    const eventPromise = oneEvent(el, "focus");
    textareaOf(el).focus();
    const ev = await eventPromise;
    expect(ev.bubbles).to.be.true;
    expect(ev.composed).to.be.true;
  });

  it('delivers exactly one realm-native focus/blur pair, and never lr-focus/lr-blur', async () => {
    const wrapper = await fixture(html`
      <div><lr-chat-composer></lr-chat-composer><button>Outside</button></div>
    `);
    const el = wrapper.querySelector("lr-chat-composer") as LyraChatComposer;
    const outside = wrapper.querySelector("button")!;
    const realm = el.ownerDocument.defaultView!;
    const focusEvents: FocusEvent[] = [];
    const blurEvents: FocusEvent[] = [];
    let prefixedFocus = 0;
    let prefixedBlur = 0;
    el.addEventListener("focus", (event) => focusEvents.push(event));
    el.addEventListener("blur", (event) => blurEvents.push(event));
    el.addEventListener("lr-focus", () => prefixedFocus++);
    el.addEventListener("lr-blur", () => prefixedBlur++);

    textareaOf(el).focus();
    outside.focus();
    expect(focusEvents).to.have.length(1);
    expect(blurEvents).to.have.length(1);
    expect(focusEvents[0]).to.be.instanceOf(realm.FocusEvent);
    expect(blurEvents[0]).to.be.instanceOf(realm.FocusEvent);
    expect(blurEvents[0]!.relatedTarget === outside).to.be.true;
    // v9 dropped the v8 lr-focus/lr-blur compatibility aliases -- only the native pair remains.
    expect(prefixedFocus).to.equal(0);
    expect(prefixedBlur).to.equal(0);
  });
});

it("relays exactly one native input/change event beside one prefixed peer", async () => {
  const el = (await fixture(
    html`<lr-chat-composer></lr-chat-composer>`
  )) as LyraChatComposer;
  const textarea = textareaOf(el);
  const inputs: Event[] = [];
  const changes: Event[] = [];
  let lrInputs = 0;
  let lrChanges = 0;
  el.addEventListener("input", (event) => inputs.push(event));
  el.addEventListener("change", (event) => changes.push(event));
  el.addEventListener("lr-input", () => lrInputs++);
  el.addEventListener("lr-change", () => lrChanges++);

  textarea.value = "edited";
  textarea.dispatchEvent(
    new InputEvent("input", { data: "d", bubbles: true, composed: true })
  );
  textarea.dispatchEvent(
    new Event("change", { bubbles: true, composed: true })
  );
  expect(inputs).to.have.length(1);
  expect(changes).to.have.length(1);
  expect(inputs[0]).to.be.instanceOf(el.ownerDocument.defaultView!.InputEvent);
  expect(inputs[0]!.target === el).to.be.true;
  expect(changes[0]!.target === el).to.be.true;
  expect(lrInputs).to.equal(1);
  expect(lrChanges).to.equal(1);
});

it("mirrors only the directional send glyph in RTL", async () => {
  const ltr = (await fixture(
    html`<lr-chat-composer></lr-chat-composer>`
  )) as LyraChatComposer;
  const rtl = (await fixture(
    html`<lr-chat-composer dir="rtl"></lr-chat-composer>`
  )) as LyraChatComposer;
  const ltrGlyph = ltr.shadowRoot!.querySelector<HTMLElement>(
    '[part="send-glyph"]'
  )!;
  const rtlGlyph = rtl.shadowRoot!.querySelector<HTMLElement>(
    '[part="send-glyph"]'
  )!;
  expect(getComputedStyle(ltrGlyph).transform).to.equal("none");
  expect(getComputedStyle(rtlGlyph).transform).to.not.equal("none");

  rtl.status = "streaming";
  await rtl.updateComplete;
  const stopGlyph = rtl.shadowRoot!.querySelector<HTMLElement>(
    '[part="stop-glyph"]'
  )!;
  expect(getComputedStyle(stopGlyph).transform).to.equal("none");
});

it("nudges the send glyph by the logical offset tokens, mirroring the inline offset in RTL", async () => {
  const offsets = "--lr-chat-composer-send-glyph-offset-inline: 3px; --lr-chat-composer-send-glyph-offset-block: -2px";
  const wrapper = await fixture<HTMLElement>(html`<div>
    <lr-chat-composer></lr-chat-composer>
    <lr-chat-composer dir="rtl"></lr-chat-composer>
  </div>`);
  const [ltr, rtl] = [...wrapper.querySelectorAll<LyraChatComposer>("lr-chat-composer")] as [LyraChatComposer, LyraChatComposer];
  await Promise.all([ltr.updateComplete, rtl.updateComplete]);
  const glyphRect = (el: LyraChatComposer) => {
    const glyph = el.shadowRoot!.querySelector<HTMLElement>('[part="send-glyph"]')!;
    const button = el.shadowRoot!.querySelector<HTMLElement>('[part="action-button"]')!;
    const g = glyph.getBoundingClientRect();
    const b = button.getBoundingClientRect();
    return { x: g.left - b.left, y: g.top - b.top };
  };
  const before = { ltr: glyphRect(ltr), rtl: glyphRect(rtl) };
  ltr.style.cssText = offsets;
  rtl.style.cssText = offsets;
  const after = { ltr: glyphRect(ltr), rtl: glyphRect(rtl) };
  expect(after.ltr.x - before.ltr.x).to.be.closeTo(3, 0.01);
  expect(after.ltr.y - before.ltr.y).to.be.closeTo(-2, 0.01);
  expect(after.rtl.x - before.rtl.x).to.be.closeTo(-3, 0.01);
  expect(after.rtl.y - before.rtl.y).to.be.closeTo(-2, 0.01);
});

it('keeps the block send-glyph offset in RTL when the inline offset is unitless 0', async () => {
  const rtl = await fixture<LyraChatComposer>(html`<lr-chat-composer dir="rtl"></lr-chat-composer>`);
  await rtl.updateComplete;
  const glyphOffset = () => {
    const glyph = rtl.shadowRoot!.querySelector<HTMLElement>('[part="send-glyph"]')!;
    const button = rtl.shadowRoot!.querySelector<HTMLElement>('[part="action-button"]')!;
    const g = glyph.getBoundingClientRect();
    const b = button.getBoundingClientRect();
    return { x: g.left - b.left, y: g.top - b.top };
  };
  const before = glyphOffset();
  rtl.style.setProperty('--lr-chat-composer-send-glyph-offset-inline', '0');
  rtl.style.setProperty('--lr-chat-composer-send-glyph-offset-block', '-2px');
  const after = glyphOffset();
  expect(after.x - before.x).to.be.closeTo(0, 0.01);
  expect(after.y - before.y).to.be.closeTo(-2, 0.01);
});

describe("frame", () => {
  const baseOf = (el: LyraChatComposer): HTMLElement =>
    el.shadowRoot!.querySelector('[part="base"]') as HTMLElement;

  const baseChrome = (el: LyraChatComposer) => {
    const s = getComputedStyle(baseOf(el));
    return {
      paddingTop: s.paddingTop,
      paddingLeft: s.paddingLeft,
      borderTopWidth: s.borderTopWidth,
      borderTopStyle: s.borderTopStyle,
      borderTopLeftRadius: s.borderTopLeftRadius,
      backgroundColor: s.backgroundColor,
      rowGap: s.rowGap,
      transitionProperty: s.transitionProperty,
    };
  };

  it('defaults to frame="card", rendering identically to that value restated', async () => {
    const implicit = (await fixture(
      html`<lr-chat-composer></lr-chat-composer>`
    )) as LyraChatComposer;
    const explicit = (await fixture(
      html`<lr-chat-composer frame="card"></lr-chat-composer>`
    )) as LyraChatComposer;

    expect(implicit.frame).to.equal("card");
    expect(implicit.getAttribute("frame")).to.equal("card");
    expect(baseChrome(explicit)).to.deep.equal(baseChrome(implicit));

    const chrome = baseChrome(implicit);
    expect(chrome.paddingTop).to.equal("8px"); // --lr-space-s
    expect(chrome.borderTopWidth).to.equal("1px");
    expect(chrome.borderTopStyle).to.equal("solid");
    expect(chrome.backgroundColor).to.not.equal("rgba(0, 0, 0, 0)");
  });

  it('keeps the configured card shadow while focused and restores the plain focus underline', async () => {
    const el = await fixture<LyraChatComposer>(html`
      <lr-chat-composer style="--lr-chat-composer-focus-shadow: inset 0 -3px 0 rgb(9, 9, 9)">
      </lr-chat-composer>
    `);
    const shadow = () => getComputedStyle(baseOf(el)).boxShadow;
    expect(shadow()).to.equal('none');
    el.style.setProperty('--lr-chat-composer-shadow', '0 8px 20px rgb(9, 9, 9)');
    const cardShadow = shadow();
    expect(cardShadow).to.contain('0px 8px 20px');
    await focusByKeyboard(textareaOf(el));
    expect(shadow()).to.equal(cardShadow);

    el.frame = 'plain';
    await el.updateComplete;
    expect(shadow()).to.contain('inset');
    expect(shadow()).to.contain('0px -3px');
    textareaOf(el).blur();
    expect(shadow()).to.equal('none');
  });

  it('drops border, background, padding and radius under frame="plain"', async () => {
    const el = (await fixture(
      html`<lr-chat-composer frame="plain"></lr-chat-composer>`
    )) as LyraChatComposer;
    expect(el.getAttribute("frame")).to.equal("plain");
    const chrome = baseChrome(el);
    expect(chrome.borderTopWidth).to.equal("0px");
    expect(chrome.borderTopLeftRadius).to.equal("0px");
    expect(chrome.backgroundColor).to.equal("rgba(0, 0, 0, 0)");
    expect(chrome.paddingTop).to.equal("0px");
    expect(chrome.paddingLeft).to.equal("0px");
    // The row layout survives the chrome reset -- only the box decoration goes.
    expect(chrome.rowGap).to.equal("4px"); // --lr-space-xs
  });

  it("keeps a visible focus affordance under plain, where there is no border left to recolor", async () => {
    // The card affordance is a transitioned border-color, so getComputedStyle reports the
    // mid-transition value right after focus -- zero out the duration to read the settled one.
    const card = (await fixture(
      html`<lr-chat-composer data-lr-theme-scope
        style="--lr-theme-transition-fast: 0s"
      ></lr-chat-composer>`
    )) as LyraChatComposer;
    const cardResting = getComputedStyle(baseOf(card)).borderTopColor;
    textareaOf(card).focus();
    expect(getComputedStyle(baseOf(card)).borderTopColor).to.not.equal(
      cardResting
    );

    const plain = (await fixture(
      html`<lr-chat-composer frame="plain"></lr-chat-composer>`
    )) as LyraChatComposer;
    const resting = getComputedStyle(baseOf(plain)).boxShadow;
    expect(resting).to.equal("none");
    textareaOf(plain).focus();
    const focused = getComputedStyle(baseOf(plain)).boxShadow;
    expect(focused).to.not.equal(resting);
    expect(focused).to.include("inset");
  });

  it("retunes the plain focus underline through the shared focus-ring tokens", async () => {
    const wrapper = (await fixture(html`
      <div data-lr-theme-scope
        style="--lr-theme-focus-ring-width: 5px; --lr-theme-color-focus: rgb(10, 20, 30)"
      >
        <lr-chat-composer frame="plain"></lr-chat-composer>
      </div>
    `)) as HTMLElement;
    const el = wrapper.querySelector("lr-chat-composer") as LyraChatComposer;
    await el.updateComplete;
    textareaOf(el).focus();
    const shadow = getComputedStyle(baseOf(el)).boxShadow;
    expect(shadow).to.include("rgb(10, 20, 30)");
    expect(shadow).to.include("-5px");
  });

  it('lets a consumer reshape or fully cede the plain focus underline via --lr-chat-composer-focus-shadow', async () => {
    const reshaped = (await fixture(html`
      <lr-chat-composer
        frame="plain"
        style="--lr-chat-composer-focus-shadow: inset 0 -3px 0 0 rgb(9, 9, 9)"
      ></lr-chat-composer>
    `)) as LyraChatComposer;
    textareaOf(reshaped).focus();
    expect(getComputedStyle(baseOf(reshaped)).boxShadow).to.include(
      'rgb(9, 9, 9)'
    );

    const ceded = (await fixture(html`
      <lr-chat-composer
        frame="plain"
        style="--lr-chat-composer-focus-shadow: none"
      ></lr-chat-composer>
    `)) as LyraChatComposer;
    textareaOf(ceded).focus();
    expect(getComputedStyle(baseOf(ceded)).boxShadow).to.equal('none');
  });

  it("leaves the disabled treatment and the transition the reduced-motion block overrides untouched under plain", async () => {
    const el = (await fixture(
      html`<lr-chat-composer frame="plain" disabled></lr-chat-composer>`
    )) as LyraChatComposer;
    const s = getComputedStyle(baseOf(el));
    expect(s.opacity).to.equal("0.5"); // --lr-opacity-disabled
    expect(s.cursor).to.equal("not-allowed");
    // The @media (prefers-reduced-motion: reduce) block targets [part='base'] unqualified by
    // frame, so what it overrides has to still be there for plain too.
    const card = (await fixture(
      html`<lr-chat-composer></lr-chat-composer>`
    )) as LyraChatComposer;
    expect(s.transitionProperty).to.equal(
      getComputedStyle(baseOf(card)).transitionProperty
    );
    expect(s.transitionProperty).to.equal("border-color");
  });

  it('is accessible under frame="plain" with the textarea focused', async () => {
    const el = (await fixture(html`
      <lr-chat-composer
        frame="plain"
        placeholder="Message the assistant…"
        value="Draft"
      ></lr-chat-composer>
    `)) as LyraChatComposer;
    textareaOf(el).focus();
    await el.updateComplete;
    expect(el.shadowRoot!.activeElement === textareaOf(el)).to.be.true;
    await expect(el).to.be.accessible();
  });

  it('exposes no `appearance` property, and a stale appearance="plain" keeps the card chrome', async () => {
    // A stale appearance="plain" is deliberately an unrecognized attribute here (dev mode warns
    // about it via warnUnknownAttributes) -- stub console.warn around fixture creation so that
    // expected warning doesn't trip WTR_STRICT_CONSOLE.
    const originalWarn = console.warn;
    console.warn = () => {};
    let el: LyraChatComposer;
    try {
      el = (await fixture(
        html`<lr-chat-composer appearance="plain"></lr-chat-composer>`
      )) as LyraChatComposer;
    } finally {
      console.warn = originalWarn;
    }
    expect("appearance" in el, "appearance is gone from the instance").to.be
      .false;
    const chrome = baseChrome(el);
    expect(chrome.borderTopWidth, "the card border is still drawn").to.equal(
      "1px"
    );
    expect(
      chrome.backgroundColor,
      "the card background is still drawn"
    ).to.not.equal("rgba(0, 0, 0, 0)");
  });
});

it("keeps native selection and range-editing methods safe before first connection", async () => {
  const el = document.createElement("lr-chat-composer") as LyraChatComposer;

  expect(el.input === null).to.equal(true);
  expect(el.selectionStart).to.equal(null);
  expect(el.selectionEnd).to.equal(null);
  el.selectionStart = null;
  el.selectionEnd = null;
  el.setRangeText("ignored");

  el.setAttribute("autocorrect", "");
  document.body.append(el);
  try {
    await el.updateComplete;
    expect(textareaOf(el).getAttribute("autocorrect")).to.equal("on");
    expect(el.value).to.equal("");
  } finally {
    el.remove();
  }
});

it("moves and resets the textarea selection bounds through the host setters", async () => {
  const el = (await fixture(
    html`<lr-chat-composer value="hello world"></lr-chat-composer>`
  )) as LyraChatComposer;
  const ta = textareaOf(el);

  el.selectionStart = 2;
  el.selectionEnd = 7;
  expect([ta.selectionStart, ta.selectionEnd]).to.deep.equal([2, 7]);
  expect([el.selectionStart, el.selectionEnd]).to.deep.equal([2, 7]);

  el.selectionStart = null;
  el.selectionEnd = null;
  expect([ta.selectionStart, ta.selectionEnd]).to.deep.equal([0, 0]);
});

it("reads and writes the textarea selection direction through the host", async () => {
  const el = (await fixture(
    html`<lr-chat-composer></lr-chat-composer>`
  )) as LyraChatComposer;
  el.value = "hello world";
  await el.updateComplete;
  const textarea = el.shadowRoot!.querySelector(
    "textarea"
  ) as HTMLTextAreaElement;
  textarea.setSelectionRange(0, 5);

  el.selectionDirection = "backward";
  expect(textarea.selectionDirection).to.equal("backward");
  expect(el.selectionDirection).to.equal("backward");

  el.selectionDirection = "forward";
  expect(textarea.selectionDirection).to.equal("forward");

  // `null` maps to the platform's 'none'; a browser with a live selection may normalize that back
  // to a concrete direction, so assert the write is accepted rather than the normalized result.
  el.selectionDirection = null;
  expect(["none", "forward", "backward"]).to.include(
    textarea.selectionDirection
  );
});

describe('card chrome theming hooks', () => {
  const base = (el: LyraChatComposer) =>
    el.shadowRoot!.querySelector("[part='base']") as HTMLElement;

  it('repaints the card through --lr-chat-composer-bg/-border-color/-radius', async () => {
    const el = (await fixture(html`
      <lr-chat-composer
        style="--lr-chat-composer-bg: rgb(1, 2, 3); --lr-chat-composer-border-color: rgb(4, 5, 6); --lr-chat-composer-radius: 11px"
      ></lr-chat-composer>
    `)) as LyraChatComposer;
    const chrome = getComputedStyle(base(el));
    expect(chrome.backgroundColor).to.equal('rgb(1, 2, 3)');
    expect(chrome.borderTopColor).to.equal('rgb(4, 5, 6)');
    expect(chrome.borderTopLeftRadius).to.equal('11px');
  });

  it('leaves the card paint byte-identical when the hooks are unset', async () => {
    const control = (await fixture(html`<lr-chat-composer></lr-chat-composer>`)) as LyraChatComposer;
    const tokened = (await fixture(html`
      <lr-chat-composer
        style="--lr-chat-composer-bg: var(--lr-color-surface); --lr-chat-composer-border-color: var(--lr-color-border); --lr-chat-composer-radius: var(--lr-radius)"
      ></lr-chat-composer>
    `)) as LyraChatComposer;
    const unset = getComputedStyle(base(control));
    const explicit = getComputedStyle(base(tokened));
    expect(unset.backgroundColor).to.equal(explicit.backgroundColor);
    expect(unset.borderTopColor).to.equal(explicit.borderTopColor);
    expect(unset.borderTopLeftRadius).to.equal(explicit.borderTopLeftRadius);
    expect(unset.backgroundColor).to.not.equal('rgba(0, 0, 0, 0)');
  });

  it('ignores the retired background token while the canonical token repaints the card', async () => {
    const alias = (await fixture(html`
      <lr-chat-composer style="--lr-chat-composer-background: rgb(1, 2, 3)"></lr-chat-composer>
    `)) as LyraChatComposer;
    expect(getComputedStyle(base(alias)).backgroundColor).to.not.equal('rgb(1, 2, 3)');
    const both = (await fixture(html`
      <lr-chat-composer
        style="--lr-chat-composer-background: rgb(1, 2, 3); --lr-chat-composer-bg: rgb(7, 8, 9)"
      ></lr-chat-composer>
    `)) as LyraChatComposer;
    expect(getComputedStyle(base(both)).backgroundColor).to.equal('rgb(7, 8, 9)');
  });

  it('resizes the card through --lr-chat-composer-padding/-gap', async () => {
    const el = (await fixture(html`
      <lr-chat-composer
        style="--lr-chat-composer-padding: 30px; --lr-chat-composer-gap: 20px"
      ></lr-chat-composer>
    `)) as LyraChatComposer;
    const chrome = getComputedStyle(base(el));
    expect(chrome.paddingTop).to.equal('30px');
    expect(chrome.paddingLeft).to.equal('30px');
    expect(chrome.rowGap).to.equal('20px');
  });

  for (const toolbarPlacement of ['above', 'actions']) {
    it(`sets the attachment chip gap independently with the toolbar at ${toolbarPlacement}`, async () => {
      const wrapper = await fixture<HTMLElement>(html`
        <div>
          <lr-chat-composer actions-layout="below" toolbar-placement=${toolbarPlacement}>
            <button slot="toolbar" type="button">Model</button>
            <button slot="toolbar" type="button">Options</button>
            <span slot="chips">notes.txt</span>
            <span slot="chips">report.pdf</span>
          </lr-chat-composer>
        </div>
      `);
      const el = wrapper.querySelector<LyraChatComposer>('lr-chat-composer')!;
      await el.updateComplete;
      const part = (name: string) => el.shadowRoot!.querySelector<HTMLElement>(`[part="${name}"]`)!;
      const chips = part('chips');
      const toolbar = part('toolbar');
      const row = part('row');
      expect(getComputedStyle(chips).display).to.equal('flex');
      expect(getComputedStyle(toolbar).display).to.equal('flex');
      expect(toolbar.parentElement === (toolbarPlacement === 'actions' ? row : base(el))).to.be.true;
      const toolbarGap = getComputedStyle(toolbar).gap;
      const rowGap = getComputedStyle(row).gap;
      expect(getComputedStyle(chips).gap).to.equal(toolbarGap);
      expect(getComputedStyle(base(el)).gap).to.equal(toolbarGap);

      wrapper.style.setProperty('--lr-chat-composer-chips-gap', '1px 2px');
      el.style.setProperty('--lr-chat-composer-gap', '20px');
      expect(getComputedStyle(chips).rowGap).to.equal('1px');
      expect(getComputedStyle(chips).columnGap).to.equal('2px');
      expect(getComputedStyle(base(el)).gap).to.equal('20px');
      expect(getComputedStyle(toolbar).gap).to.equal(toolbarGap);
      expect(getComputedStyle(row).gap).to.equal(rowGap);

      el.style.setProperty('--lr-chat-composer-chips-gap', '0px');
      expect(getComputedStyle(chips).gap).to.equal('0px');
      el.style.removeProperty('--lr-chat-composer-chips-gap');
      wrapper.style.removeProperty('--lr-chat-composer-chips-gap');
      expect(getComputedStyle(chips).gap).to.equal(toolbarGap);
    });
  }

  it('leaves the card padding/gap byte-identical when the hooks are unset', async () => {
    const control = (await fixture(html`<lr-chat-composer></lr-chat-composer>`)) as LyraChatComposer;
    const tokened = (await fixture(html`
      <lr-chat-composer
        style="--lr-chat-composer-padding: var(--lr-space-s); --lr-chat-composer-gap: var(--lr-space-xs)"
      ></lr-chat-composer>
    `)) as LyraChatComposer;
    const unset = getComputedStyle(base(control));
    const explicit = getComputedStyle(base(tokened));
    expect(unset.paddingTop).to.equal(explicit.paddingTop);
    expect(unset.rowGap).to.equal(explicit.rowGap);
  });

  it('keeps the brand focus-within border, which is state paint rather than card chrome', async () => {
    // The card affordance is a transitioned border-color, so the value right after focus is
    // mid-transition -- zero the duration and poll for the exact settled colour, read from an
    // unhooked control rather than restated here as a literal.
    const control = (await fixture(html`
      <lr-chat-composer data-lr-theme-scope style="--lr-theme-transition-fast: 0s"></lr-chat-composer>
    `)) as LyraChatComposer;
    textareaOf(control).focus();
    const focusedBorder = getComputedStyle(base(control)).borderTopColor;
    expect(focusedBorder).to.not.equal('rgb(4, 5, 6)');

    const el = (await fixture(html`
      <lr-chat-composer data-lr-theme-scope
        style="--lr-theme-transition-fast: 0s; --lr-chat-composer-border-color: rgb(4, 5, 6)"
      ></lr-chat-composer>
    `)) as LyraChatComposer;
    expect(getComputedStyle(base(el)).borderTopColor).to.equal('rgb(4, 5, 6)');
    textareaOf(el).focus();
    await waitUntil(
      () => getComputedStyle(base(el)).borderTopColor === focusedBorder,
      'the focus-within border reaches the brand colour even with the chrome hook set'
    );
  });
});

function describedByIds(textarea: HTMLTextAreaElement & { ariaDescribedByElements?: readonly Element[] | null }): string[] {
  return Reflect.has(textarea, "ariaDescribedByElements")
    ? Array.from(textarea.ariaDescribedByElements ?? []).map((node) => node.id)
    : textarea.getAttribute("aria-describedby")?.match(/\S+/g) ?? [];
}

it("resolves a host aria-describedby onto its textarea", async () => {
  const wrapper = await fixture<HTMLDivElement>(html`<div>
    <p id="composer-hint">Shift+Enter for a new line</p>
    <lr-chat-composer aria-describedby="composer-hint"></lr-chat-composer>
  </div>`);
  const el = wrapper.querySelector("lr-chat-composer") as LyraChatComposer;
  await el.updateComplete;
  expect(describedByIds(el.input!)).to.include("composer-hint");
});

it('keeps slotted toolbar focus rings inside the scrolling actions-row toolbar', async () => {
  const el = await fixture<LyraChatComposer>(html`
    <lr-chat-composer actions-layout="below" toolbar-placement="actions" data-lr-theme-scope style="--lr-theme-focus-ring-width: 5px">
      <lr-button slot="toolbar">Attach</lr-button>
      <lr-button slot="toolbar">Model</lr-button>
    </lr-chat-composer>
  `);
  await el.updateComplete;
  const toolbar = el.shadowRoot!.querySelector<HTMLElement>('[part="toolbar"]')!;
  expect(getComputedStyle(toolbar).overflowX).to.equal('auto');
  const buttons = [...el.querySelectorAll('lr-button')];
  await Promise.all(buttons.map((button) => (button as HTMLElement & { updateComplete: Promise<unknown> }).updateComplete));
  for (const button of [buttons[0]!, buttons[buttons.length - 1]!]) {
    const base = button.shadowRoot!.querySelector<HTMLElement>('[part~="base"]')!;
    await focusByKeyboard(base);
    expectOutlineInsideClip(base, toolbar);
  }
});

it('bars validity custom states when readOnly is true and restores them when cleared', async () => {
  const el = await fixture<LyraChatComposer>(html`<lr-chat-composer required value="hello"></lr-chat-composer>`);
  el.reportValidity();
  await el.updateComplete;
  expect(el.matches(':state(valid)')).to.equal(true);
  expect(el.matches(':state(user-valid)')).to.equal(true);

  el.readOnly = true;
  await el.updateComplete;
  expect(el.matches(':state(valid)')).to.equal(false);
  expect(el.matches(':state(invalid)')).to.equal(false);
  expect(el.matches(':state(user-valid)')).to.equal(false);
  expect(el.matches(':state(user-invalid)')).to.equal(false);

  el.readOnly = false;
  await el.updateComplete;
  expect(el.matches(':state(valid)')).to.equal(true);
  expect(el.matches(':state(user-valid)')).to.equal(true);
});

it('updates textarea aria-invalid when minLength, maxLength, or readOnly flips validity on a touched composer', async () => {
  const el = await fixture<LyraChatComposer>(html`<lr-chat-composer value="hi"></lr-chat-composer>`);
  const ta = textareaOf(el);
  ta.focus();
  ta.blur();
  await el.updateComplete;
  expect(ta.getAttribute('aria-invalid')).to.equal('false');

  el.minLength = 5;
  await el.updateComplete;
  expect(ta.getAttribute('aria-invalid')).to.equal('true');

  el.readOnly = true;
  await el.updateComplete;
  expect(ta.getAttribute('aria-invalid')).to.equal('false');

  el.readOnly = false;
  await el.updateComplete;
  expect(ta.getAttribute('aria-invalid')).to.equal('true');

  el.value = 'hello world';
  await el.updateComplete;
  expect(ta.getAttribute('aria-invalid')).to.equal('false');

  el.maxLength = 4;
  await el.updateComplete;
  expect(ta.getAttribute('aria-invalid')).to.equal('true');
});

it('re-synchronizes native textarea value when an lr-input listener reverts the edit', async () => {
  const el = await fixture<LyraChatComposer>(html`<lr-chat-composer value="locked"></lr-chat-composer>`);
  el.addEventListener('lr-input', () => {
    el.value = 'locked';
  });
  typeInto(el, 'locked!');
  await el.updateComplete;
  expect(el.value).to.equal('locked');
  expect(textareaOf(el).value).to.equal('locked');
});

it('does not clobber textarea height when resizeTextarea runs while detached', async () => {
  const el = await fixture<LyraChatComposer>(html`<lr-chat-composer value="hello"></lr-chat-composer>`);
  await el.updateComplete;
  const ta = textareaOf(el);
  const initialHeight = ta.style.height;
  el.remove();
  (el as unknown as { resizeTextarea(): void }).resizeTextarea();
  expect(ta.style.height).to.equal(initialHeight);
  expect(ta.style.height).to.not.equal('auto');
  expect(ta.style.height).to.not.contain('NaN');
});

it('ignores synchronous blur, focus, click, edit, and submit when disabled via an ancestor fieldset', async () => {
  const host = await fixture<HTMLDivElement>(html`<div>
    <fieldset><lr-chat-composer required></lr-chat-composer></fieldset>
    <button type="button">Outside</button>
  </div>`);
  const fieldset = host.querySelector('fieldset')!;
  const outside = host.querySelector('button')!;
  const el = fieldset.querySelector<LyraChatComposer>('lr-chat-composer')!;
  await el.updateComplete;
  const ta = textareaOf(el);
  const action = actionButtonOf(el)!;
  await focusByKeyboard(ta);
  fieldset.disabled = true;
  ta.dispatchEvent(new FocusEvent('blur', { bubbles: false, composed: false }));
  await el.updateComplete;
  expect(ta.getAttribute('aria-invalid')).to.equal('false');

  // Re-enable, seed a value, and focus outside so the next fieldset.disabled = true flip tests
  // same-tick guards before updateComplete disables the internal textarea and action button.
  fieldset.disabled = false;
  el.value = 'initial';
  await el.updateComplete;
  await focusByKeyboard(outside);

  let inputs = 0;
  let lrInputs = 0;
  let changes = 0;
  let lrChanges = 0;
  let submits = 0;
  let focusEvents = 0;
  el.addEventListener('input', () => inputs++);
  el.addEventListener('lr-input', () => lrInputs++);
  el.addEventListener('change', () => changes++);
  el.addEventListener('lr-change', () => lrChanges++);
  el.addEventListener('lr-submit', () => submits++);
  el.addEventListener('focus', () => focusEvents++);

  fieldset.disabled = true;
  el.focus();
  expect(document.activeElement === outside).to.equal(true);
  el.click();
  expect(document.activeElement === outside).to.equal(true);
  ta.dispatchEvent(new FocusEvent('focus', { bubbles: true, composed: true }));

  ta.value = 'blocked';
  ta.dispatchEvent(new InputEvent('input', { data: 'd', bubbles: true, composed: true }));
  ta.dispatchEvent(new Event('change', { bubbles: true, composed: true }));
  const enter = enterKeydown();
  ta.dispatchEvent(enter);
  action.click();

  expect(el.value).to.equal('initial');
  expect(enter.defaultPrevented).to.equal(false);
  expect([inputs, lrInputs, changes, lrChanges, submits, focusEvents]).to.deep.equal([0, 0, 0, 0, 0, 0]);
});

it('runs resizeTextarea once for normal input and refits after an lr-input listener reverts value', async () => {
  const el = await fixture<LyraChatComposer>(
    html`<lr-chat-composer min-rows="1" max-rows="5" value="locked"></lr-chat-composer>`
  );
  await el.updateComplete;
  const ta = textareaOf(el);
  const restingHeight = parseFloat(ta.style.height);

  const internal = el as unknown as { resizeTextarea(): void };
  const originalResize = internal.resizeTextarea.bind(el);
  let resizeCalls = 0;
  internal.resizeTextarea = () => {
    resizeCalls += 1;
    originalResize();
  };

  typeInto(el, 'line 1\nline 2');
  await el.updateComplete;
  expect(resizeCalls, 'normal input should fit once without a duplicate updated() pass').to.equal(1);
  expect(parseFloat(ta.style.height)).to.be.greaterThan(restingHeight);

  el.value = 'locked';
  await el.updateComplete;
  expect(parseFloat(ta.style.height)).to.equal(restingHeight);

  resizeCalls = 0;
  el.addEventListener('lr-input', () => {
    el.value = 'locked';
  });
  typeInto(el, 'locked\nline 2\nline 3');
  await el.updateComplete;
  expect(resizeCalls, 'reverting lr-input should trigger a second fit after reconciliation').to.equal(2);
  expect(ta.value).to.equal('locked');
  expect(parseFloat(ta.style.height)).to.equal(restingHeight);
});

it('preserves default min-rows and max-rows when attributes are blank', async () => {
  const el = await fixture<LyraChatComposer>(
    html`<lr-chat-composer max-rows="" min-rows=""></lr-chat-composer>`,
  );
  expect(el.minRows).to.equal(1);
  expect(el.maxRows).to.equal(8);

  el.setAttribute('max-rows', '3');
  await el.updateComplete;
  expect(el.maxRows).to.equal(3);

  el.setAttribute('max-rows', '');
  await el.updateComplete;
  expect(el.maxRows).to.equal(8);

  el.setAttribute('max-rows', '4');
  await el.updateComplete;
  el.removeAttribute('max-rows');
  await el.updateComplete;
  expect(el.maxRows).to.equal(8);
});

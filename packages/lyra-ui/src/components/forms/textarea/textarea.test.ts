import { assertCallsBaseWillUpdate } from '../../../../test/contracts/form-lifecycle.js';
import { assertInvalidAlias } from '../../../../test/contracts/invalid-alias.js';
import { fixture, expect, html, oneEvent, waitUntil, nextFrame } from '@open-wc/testing';
import '../../lr-textarea.js';
import type { LyraTextarea } from '../../lr-textarea.js';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import { hoverUntilMatched, resetMouse, sendMouse } from '../../../../test/wtr-mouse.js';
import { resolvedColorToken } from '../../../../test/color-contrast.js';

it("emits one cancelable lr-invalid alias when a validity check fails", async () => {
  const el = await fixture<LyraTextarea>(
    html`<lr-textarea required aria-label="Notes"></lr-textarea>`
  );
  assertInvalidAlias(el, { native: 'ignore' });
});

it("forwards preventDefault() on lr-invalid to the native invalid event", async () => {
  const el = await fixture<LyraTextarea>(
    html`<lr-textarea required aria-label="Notes"></lr-textarea>`
  );
  assertInvalidAlias(el, { alias: 'cancel', native: 'cancelled', nativeCancelable: true });
});

it("leaves the native invalid event alone when the lr-invalid alias is not cancelled", async () => {
  const el = await fixture<LyraTextarea>(
    html`<lr-textarea required aria-label="Notes"></lr-textarea>`
  );
  assertInvalidAlias(el, { alias: 'ignore' });
});

it("bars constraint validation while disabled, fieldset-disabled or readonly", async () => {
  // Native <textarea required disabled>/<textarea required readonly> match neither :valid nor
  // :invalid; a barred lyra control must not raise valueMissing or publish
  // :state(invalid)/:state(user-invalid) either.
  const el = await fixture<LyraTextarea>(
    html`<lr-textarea required aria-label="Notes" disabled></lr-textarea>`
  );
  expect(el.validity.valueMissing, "disabled + required").to.be.false;
  expect(el.validity.valid).to.be.true;
  expect(el.matches(":state(invalid)"), "disabled must not be :state(invalid)")
    .to.be.false;
  el.reportValidity();
  expect(
    el.matches(":state(user-invalid)"),
    "disabled must not be :state(user-invalid)"
  ).to.be.false;

  el.disabled = false;
  await el.updateComplete;
  expect(el.validity.valueMissing, "enabled again").to.be.true;
  expect(el.matches(":state(invalid)")).to.be.true;

  el.readonly = true;
  await el.updateComplete;
  expect(el.validity.valueMissing, "readonly + required").to.be.false;
  expect(el.matches(":state(invalid)"), "readonly must not be :state(invalid)")
    .to.be.false;

  const form = await fixture<HTMLFormElement>(html`
    <form>
      <fieldset disabled>
        <lr-textarea required aria-label="Nested" name="nested"></lr-textarea>
      </fieldset>
    </form>
  `);
  const nested = form.querySelector("lr-textarea") as LyraTextarea;
  await nested.updateComplete;
  expect(nested.disabled, "a fieldset never mutates the control own disabled")
    .to.be.false;
  expect(nested.validity.valueMissing, "fieldset-disabled + required").to.be
    .false;
  expect(nested.matches(":state(invalid)")).to.be.false;
});

it("falls back from an invalid runtime resize value without injecting declarations", async () => {
  const el = await fixture<LyraTextarea>(html`<lr-textarea></lr-textarea>`);
  el.resize = "both;position:fixed" as unknown as LyraTextarea["resize"];
  await el.updateComplete;
  const textarea = el.shadowRoot!.querySelector("textarea")!;
  expect(textarea.style.resize).to.equal("vertical");
  expect(textarea.style.position).to.equal("");
  el.resize = "both";
  await el.updateComplete;
  expect(textarea.style.resize).to.equal("both");
});

it("reflects the pinned Web Awesome resize property", async () => {
  const el = await fixture<LyraTextarea>(html`<lr-textarea></lr-textarea>`);
  el.resize = "horizontal";
  await el.updateComplete;
  expect(el.getAttribute("resize")).to.equal("horizontal");
});

it("declares a non-zero transition on the textarea border so hover/focus ease like lr-button", async () => {
  const el = await fixture<LyraTextarea>(
    html`<lr-textarea aria-label="Notes"></lr-textarea>`
  );
  const textarea =
    el.shadowRoot!.querySelector<HTMLTextAreaElement>('[part="textarea"]')!;
  const computed = getComputedStyle(textarea);
  expect(computed.transitionDuration).to.not.equal("0s");
  expect(computed.transitionProperty).to.include("border-color");
});

it("leaves the resting textarea border colour unchanged (unset-regression)", async () => {
  const el = await fixture<LyraTextarea>(
    html`<lr-textarea
      aria-label="Notes"
      style="--lr-textarea-border-color: rgb(9, 10, 11)"
    ></lr-textarea>`
  );
  const textarea =
    el.shadowRoot!.querySelector<HTMLTextAreaElement>('[part="textarea"]')!;
  expect(getComputedStyle(textarea).borderTopColor).to.equal("rgb(9, 10, 11)");
});

it("themes the textarea hover border through a component hook", async () => {
  const el = await fixture<LyraTextarea>(html`
    <lr-textarea data-lr-theme-scope
      aria-label="Notes"
      style="--lr-transition-fast: 0s; --lr-textarea-hover-border-color: rgb(1, 2, 3)"
    ></lr-textarea>
  `);
  const textarea =
    el.shadowRoot!.querySelector<HTMLTextAreaElement>('[part="textarea"]')!;
  const rect = textarea.getBoundingClientRect();
  try {
    await sendMouse({
      type: "move",
      position: [
        Math.round(rect.left + rect.width / 2),
        Math.round(rect.top + rect.height / 2),
      ],
    });
    expect(getComputedStyle(textarea).borderTopColor).to.equal("rgb(1, 2, 3)");
  } finally {
    await resetMouse();
  }
});

it("turns the focused textarea border brand when the hook is unset, like every sibling field", async () => {
  const el = await fixture<LyraTextarea>(
    html`<lr-textarea data-lr-theme-scope
      aria-label="Notes"
      style="--lr-transition-fast: 0s"
    ></lr-textarea>`
  );
  const textarea =
    el.shadowRoot!.querySelector<HTMLTextAreaElement>('[part="textarea"]')!;
  textarea.focus();
  expect(getComputedStyle(textarea).borderTopColor).to.equal(resolvedColorToken(el.shadowRoot!, "--lr-color-brand"));
  // The outline is transparent until forced colours paint it, so no extra ring shows here.
  const { outlineStyle, outlineColor } = getComputedStyle(textarea);
  expect(outlineStyle === "none" || outlineColor === "rgba(0, 0, 0, 0)", "no visible outline ring").to.equal(true);
});

it("themes the textarea focus border through a component hook", async () => {
  const el = await fixture<LyraTextarea>(html`
    <lr-textarea data-lr-theme-scope
      aria-label="Notes"
      style="--lr-transition-fast: 0s; --lr-textarea-focus-border-color: rgb(1, 2, 3)"
    ></lr-textarea>
  `);
  const textarea =
    el.shadowRoot!.querySelector<HTMLTextAreaElement>('[part="textarea"]')!;
  textarea.focus();
  expect(getComputedStyle(textarea).borderTopColor).to.equal("rgb(1, 2, 3)");
});

it('keeps the configured focus border while the focused textarea is hovered', async () => {
  const el = await fixture<LyraTextarea>(html`
    <lr-textarea
      data-lr-theme-scope
      appearance="plain"
      aria-label="Notes"
      style="
        --lr-transition-fast: 0s;
        --lr-textarea-hover-border-color: transparent;
        --lr-textarea-focus-border-color: rgb(23, 23, 23);
      "
    ></lr-textarea>
  `);
  const textarea = el.shadowRoot!.querySelector('textarea')!;
  await focusByKeyboard(textarea);
  try {
    await hoverUntilMatched(textarea, 'the pointer reached the focused textarea');
    expect(textarea.matches(':focus:hover')).to.be.true;
    expect(getComputedStyle(textarea).borderTopColor).to.equal('rgb(23, 23, 23)');
  } finally {
    await resetMouse();
  }
});

it("suppresses host click/focus in the same task that fieldset disablement starts", async () => {
  const form = (await fixture(html`
    <form>
      <fieldset><lr-textarea></lr-textarea></fieldset>
    </form>
  `)) as HTMLFormElement;
  const el = form.querySelector("lr-textarea") as LyraTextarea;
  const fieldset = form.querySelector("fieldset") as HTMLFieldSetElement;
  const textarea = el.shadowRoot!.querySelector(
    "textarea"
  ) as HTMLTextAreaElement;
  let clicks = 0;
  textarea.addEventListener("click", () => clicks++);

  el.click();
  expect(clicks).to.equal(1);
  fieldset.disabled = true;
  el.click();
  el.focus();
  expect(clicks).to.equal(1);
  expect(el.shadowRoot!.activeElement === null).to.be.true;
});

it("calls super.willUpdate so a future LyraElement/mixin lifecycle hook stays wired in", async () => {
  await assertCallsBaseWillUpdate('lr-textarea', async () =>
    (await fixture(html`<lr-textarea></lr-textarea>`)) as LyraTextarea
  );
});

it('defaults to the mapped rows=4, resize="vertical", editable, and an empty value', async () => {
  const el = (await fixture(html`<lr-textarea></lr-textarea>`)) as LyraTextarea;
  const textarea = el.shadowRoot!.querySelector(
    "textarea"
  ) as HTMLTextAreaElement;
  expect(el.rows).to.equal(4);
  expect(el.resize).to.equal("vertical");
  expect(el.value).to.equal("");
  expect(el.readonly).to.equal(false);
  expect(el.hasAttribute("readonly")).to.equal(false);
  expect(textarea.readOnly).to.equal(false);
});

it("reflects rows/placeholder onto the native textarea", async () => {
  const el = (await fixture(
    html`<lr-textarea rows="6" placeholder="Notes"></lr-textarea>`
  )) as LyraTextarea;
  const textarea = el.shadowRoot!.querySelector(
    "textarea"
  ) as HTMLTextAreaElement;
  expect(textarea.rows).to.equal(6);
  expect(textarea.placeholder).to.equal("Notes");
});

it("applies resize onto the native textarea", async () => {
  const el = (await fixture(
    html`<lr-textarea resize="none"></lr-textarea>`
  )) as LyraTextarea;
  const textarea = el.shadowRoot!.querySelector(
    "textarea"
  ) as HTMLTextAreaElement;
  expect(getComputedStyle(textarea).resize).to.equal("none");
});

it("updates value and fires lr-input on user typing", async () => {
  const el = (await fixture(html`<lr-textarea></lr-textarea>`)) as LyraTextarea;
  const textarea = el.shadowRoot!.querySelector(
    "textarea"
  ) as HTMLTextAreaElement;
  textarea.value = "hello";
  setTimeout(() =>
    textarea.dispatchEvent(new Event("input", { bubbles: true }))
  );
  const ev = await oneEvent(el, "lr-input");
  expect(ev.detail).to.deep.equal({ value: "hello" });
  expect(el.value).to.equal("hello");
});

it("relays exactly one native InputEvent payload and one Event change plus their typed aliases", async () => {
  const el = (await fixture(html`<lr-textarea></lr-textarea>`)) as LyraTextarea;
  const textarea = el.shadowRoot!.querySelector(
    "textarea"
  ) as HTMLTextAreaElement;
  const seen: Array<{ type: string; event: Event }> = [];
  for (const type of ["input", "lr-input", "change", "lr-change"]) {
    el.addEventListener(type, (event) => seen.push({ type, event }));
  }
  textarea.value = "hello";
  textarea.dispatchEvent(
    new InputEvent("input", {
      bubbles: true,
      composed: true,
      data: "o",
      inputType: "insertText",
      isComposing: true,
    })
  );
  textarea.dispatchEvent(
    new Event("change", { bubbles: true, composed: true })
  );

  expect(seen.map(({ type }) => type)).to.deep.equal([
    "input",
    "lr-input",
    "change",
    "lr-change",
  ]);
  const [inputEntry, inputAlias, changeEntry, changeAlias] = seen;
  if (!inputEntry || !inputAlias || !changeEntry || !changeAlias) {
    throw new Error('The textarea event sequence was incomplete.');
  }
  const inputEvent = inputEntry.event;
  if (!(inputEvent instanceof InputEvent)) throw new Error('The relayed input was not an InputEvent.');
  expect(inputEvent instanceof InputEvent).to.be.true;
  expect(inputEvent.target === el && inputEvent.bubbles && inputEvent.composed)
    .to.be.true;
  expect(inputEvent.data).to.equal("o");
  expect(inputEvent.inputType).to.equal("insertText");
  expect(inputEvent.isComposing).to.be.true;
  expect(changeEntry.event.constructor === Event).to.be.true;
  expect(
    changeEntry.event.target === el &&
      changeEntry.event.bubbles &&
      changeEntry.event.composed
  ).to.be.true;
  expect(inputAlias.event instanceof CustomEvent).to.be.true;
  expect(changeAlias.event instanceof CustomEvent).to.be.true;
});

it("contains stale native edit and focus events delivered during same-task disablement", async () => {
  const el = (await fixture(
    html`<lr-textarea value="original"></lr-textarea>`
  )) as LyraTextarea;
  const textarea = el.shadowRoot!.querySelector(
    "textarea"
  ) as HTMLTextAreaElement;
  const aliases: string[] = [];
  el.addEventListener("lr-input", () => aliases.push("lr-input"));
  el.addEventListener("lr-change", () => aliases.push("lr-change"));

  el.disabled = true;
  textarea.value = "stale edit";
  textarea.dispatchEvent(new InputEvent("input", { bubbles: true }));
  textarea.dispatchEvent(new Event("change", { bubbles: true }));
  textarea.dispatchEvent(new FocusEvent("focus"));

  expect(el.value).to.equal("original");
  expect(aliases).to.deep.equal([]);
});

it("fires lr-change on native change (blur-after-edit timing)", async () => {
  const el = (await fixture(html`<lr-textarea></lr-textarea>`)) as LyraTextarea;
  const textarea = el.shadowRoot!.querySelector(
    "textarea"
  ) as HTMLTextAreaElement;
  textarea.value = "committed";
  setTimeout(() =>
    textarea.dispatchEvent(new Event("change", { bubbles: true }))
  );
  const ev = await oneEvent(el, "lr-change");
  expect(ev.detail).to.deep.equal({ value: "committed" });
});

it("participates in native form validation via required", async () => {
  const el = (await fixture(
    html`<lr-textarea required name="notes"></lr-textarea>`
  )) as LyraTextarea;
  expect(el.checkValidity()).to.be.false;
  el.value = "filled in";
  expect(el.checkValidity()).to.be.true;
});

it("is accessible", async () => {
  const el = (await fixture(
    html`<lr-textarea placeholder="Notes"></lr-textarea>`
  )) as LyraTextarea;
  await expect(el).to.be.accessible();
});

it("is accessible with a populated label/hint/errorText (the parts never rendered by the bare-placeholder case above)", async () => {
  const el = (await fixture(
    html`<lr-textarea
      label="Notes"
      hint="Keep it short"
      error-text="Required"
      required
    ></lr-textarea>`
  )) as LyraTextarea;
  await expect(el).to.be.accessible();
});

it("sets selectionDirection via the property setter", async () => {
  const el = (await fixture(html`<lr-textarea></lr-textarea>`)) as LyraTextarea;
  el.value = "alpha beta";
  await el.updateComplete;
  el.setSelectionRange(1, 5);
  el.selectionDirection = "backward";
  expect(el.input!.selectionDirection).to.equal("backward");
});

it('normalizes a nullish selectionDirection assignment to "none" before forwarding to the native textarea', async () => {
  const el = (await fixture(html`<lr-textarea></lr-textarea>`)) as LyraTextarea;
  el.value = "alpha beta";
  await el.updateComplete;
  const ta = el.input!;
  // Chromium normalizes an explicit 'none' straight back to 'forward' on readback (a native
  // quirk, reproducible by setting `ta.selectionDirection` directly too), so round-tripping
  // through the getter can't prove the fallback ran -- spy on the native setter itself instead to
  // confirm the literal value our code forwards.
  const nativeDescriptor = Object.getOwnPropertyDescriptor(
    HTMLTextAreaElement.prototype,
    "selectionDirection"
  )!;
  let written: string | undefined;
  Object.defineProperty(ta, "selectionDirection", {
    configurable: true,
    get: nativeDescriptor.get,
    set(value: string) {
      written = value;
      nativeDescriptor.set!.call(this, value);
    },
  });
  try {
    el.selectionDirection = null;
    expect(written).to.equal("none");
  } finally {
    Reflect.deleteProperty(ta, 'selectionDirection');
  }
});

it("setRangeText() replaces the current selection when called with no start/end (native single-arg overload)", async () => {
  const el = (await fixture(html`<lr-textarea></lr-textarea>`)) as LyraTextarea;
  el.value = "hello world";
  await el.updateComplete;
  el.setSelectionRange(0, 5); // select "hello"
  el.setRangeText("goodbye");
  expect(el.value).to.equal("goodbye world");
});

it("resets touched state (re-hiding aria-invalid) via form.reset(), even when the restored value is still invalid", async () => {
  const form = (await fixture(html`
    <form><lr-textarea name="notes" required></lr-textarea></form>
  `)) as HTMLFormElement;
  const el = form.querySelector("lr-textarea") as LyraTextarea;
  const ta = el.shadowRoot!.querySelector("textarea") as HTMLTextAreaElement;
  ta.dispatchEvent(new Event("blur")); // touched -> true; required + empty -> invalid
  await el.updateComplete;
  expect(ta.getAttribute("aria-invalid")).to.equal("true");

  form.reset(); // restores the (still-empty) default value -- still invalid, but no longer touched
  await el.updateComplete;
  expect(el.value).to.equal("");
  expect(ta.getAttribute("aria-invalid")).to.equal("false");
});

it("is accessible with the pill treatment applied", async () => {
  const el = await fixture<LyraTextarea>(
    html`<lr-textarea pill label="Notes" hint="Optional"></lr-textarea>`
  );
  await expect(el).to.be.accessible();
});

it("mirrors the lowercase IDL aliases of the native input hints", async () => {
  const el = (await fixture(
    html`<lr-textarea label="Notes"></lr-textarea>`
  )) as LyraTextarea;
  expect(el.inputmode).to.equal("");
  expect(el.enterkeyhint).to.equal("");

  el.inputmode = "numeric";
  el.enterkeyhint = "send";
  await el.updateComplete;
  expect(el.inputMode).to.equal("numeric");
  expect(el.enterKeyHint).to.equal("send");
  expect(el.inputmode).to.equal("numeric");
  expect(el.enterkeyhint).to.equal("send");

  el.inputmode = null as unknown as string;
  el.enterkeyhint = null as unknown as string;
  await el.updateComplete;
  expect(el.inputmode).to.equal("");
  expect(el.enterkeyhint).to.equal("");
});

it("fills a bounded parent through the form-control, textarea-wrapper, and textarea chain", async () => {
  const wrapper = await fixture<HTMLDivElement>(html`
    <div style="block-size: 320px; inline-size: 320px">
      <lr-textarea style="block-size: 100%" label="Notes" hint="Keep it brief"></lr-textarea>
    </div>
  `);
  const el = wrapper.querySelector("lr-textarea") as LyraTextarea;
  await el.updateComplete;
  const formControl = el.shadowRoot!.querySelector<HTMLElement>(
    '[part="form-control"]'
  )!;
  const wrapperPart = el.shadowRoot!.querySelector<HTMLElement>(
    '[part~="textarea-wrapper"]'
  )!;
  const textarea = el.shadowRoot!.querySelector<HTMLTextAreaElement>(
    '[part="textarea"]'
  )!;
  const expected = wrapper.getBoundingClientRect().height;

  for (const [name, node] of [
    ["host", el],
    ["form control", formControl],
  ] as const) {
    expect(
      node.getBoundingClientRect().height,
      `${name} participates in the full-height chain`
    ).to.be.closeTo(expected, 1);
  }
  // The label above the field takes its own natural height first, so the wrapper only fills
  // whatever the form-control has left -- not the full host height.
  expect(
    wrapperPart.getBoundingClientRect().height,
    "textarea-wrapper fills the remaining space, not the whole host"
  ).to.be.lessThan(expected);
  expect(
    textarea.getBoundingClientRect().height,
    "the native textarea fills its wrapper"
  ).to.be.closeTo(wrapperPart.getBoundingClientRect().height, 1);
});

it("leaves an ordinary auto-height host content-sized, so the fill chain is a no-op by default", async () => {
  // The internal percentage chain must leave an unsized host at its natural rows-sized height.
  const el = await fixture<LyraTextarea>(html`<lr-textarea></lr-textarea>`);
  await el.updateComplete;
  const textarea = el.shadowRoot!.querySelector<HTMLTextAreaElement>(
    '[part="textarea"]'
  )!;
  expect(
    textarea.getBoundingClientRect().height,
    "still the intrinsic rows-sized field, not stretched to the viewport"
  ).to.be.lessThan(200);
});

it('keeps resize="auto" growing and capping correctly inside a definite-height host', async () => {
  // The cap has to clear the single-row initial height by a wide margin, or "grows past initial"
  // and "gets clamped to the cap" collapse into the same number and the first assertion can never
  // discriminate a real regression from a too-low cap (a single-row field with this token's default
  // padding/font/border renders at ~3rem on its own -- 3rem was tried first and always measured
  // identical before and after typing, passing or failing for the wrong reason either way).
  const wrapper = await fixture<HTMLDivElement>(html`
    <div style="block-size: 400px; inline-size: 320px">
      <lr-textarea
        resize="auto"
        rows="1"
        style="block-size: 100%; --lr-textarea-max-block-size: 8rem"
      ></lr-textarea>
    </div>
  `);
  const el = wrapper.querySelector("lr-textarea") as LyraTextarea;
  const ta = el.shadowRoot!.querySelector(
    '[part="textarea"]'
  ) as HTMLTextAreaElement;
  const initialHeight = ta.getBoundingClientRect().height;
  ta.value = "line one\nline two\nline three";
  ta.dispatchEvent(new Event("input", { bubbles: true }));
  await el.updateComplete;
  expect(
    ta.getBoundingClientRect().height,
    "still grows past its initial single-row height"
  ).to.be.greaterThan(initialHeight);

  ta.value = Array.from({ length: 20 }, (_, index) => `line ${index}`).join(
    "\n"
  );
  ta.dispatchEvent(new Event("input", { bubbles: true }));
  await el.updateComplete;
  const max = parseFloat(getComputedStyle(ta).maxBlockSize);
  expect(
    ta.getBoundingClientRect().height,
    "still respects --lr-textarea-max-block-size, not the host's own 400px"
  ).to.be.at.most(max + 0.5);
  expect(getComputedStyle(ta).overflowY).to.equal("auto");
});

it('preserves native manual resizing of an unsized textarea inside its flex wrapper', async function () {
  // Some browser ports expose resize: both but provide no draggable native grip. Probe a plain
  // native control before gating only the gesture; inline-resize geometry is covered separately.
  const native = await fixture<HTMLTextAreaElement>(html`
    <textarea style="width: 240px; height: 120px; resize: both; overflow: auto"></textarea>
  `);
  const nativeBefore = native.getBoundingClientRect();
  let supportsNativeGrip = false;
  try {
    await sendMouse({ type: 'move', position: [nativeBefore.right - 3, nativeBefore.bottom - 3] });
    await sendMouse({ type: 'down' });
    await sendMouse({ type: 'move', position: [nativeBefore.right + 37, nativeBefore.bottom + 57] });
    await sendMouse({ type: 'up' });
    await nextFrame();
    await nextFrame();
    supportsNativeGrip = native.getBoundingClientRect().height > nativeBefore.height + 30;
  } finally {
    await resetMouse();
    native.remove();
  }
  if (!supportsNativeGrip) this.skip();

  const el = await fixture<LyraTextarea>(html`
    <lr-textarea label="Notes" hint="Resizable" resize="both" style="inline-size: 240px"></lr-textarea>
  `);
  const ta = el.shadowRoot!.querySelector<HTMLTextAreaElement>('[part="textarea"]')!;
  el.scrollIntoView({ block: 'center' });
  const before = ta.getBoundingClientRect();
  const hint = el.shadowRoot!.querySelector<HTMLElement>('[part~="hint"]')!;
  const hintTop = hint.getBoundingClientRect().top;
  try {
    await sendMouse({ type: 'move', position: [before.right - 3, before.bottom - 3] });
    await sendMouse({ type: 'down' });
    await sendMouse({ type: 'move', position: [before.right + 37, before.bottom + 57] });
    await sendMouse({ type: 'up' });
    await waitUntil(
      () => ta.getBoundingClientRect().height > before.height + 30,
      'native grip grows height',
    );
    expect(ta.getBoundingClientRect().width, 'native grip grows width').to.be.greaterThan(before.width + 20);
    expect(hint.getBoundingClientRect().top, 'chrome follows resized field').to.be.greaterThan(hintTop + 30);
    const grown = ta.getBoundingClientRect();
    await sendMouse({ type: 'move', position: [grown.right - 3, grown.bottom - 3] });
    await sendMouse({ type: 'down' });
    await sendMouse({ type: 'move', position: [grown.right - 3, grown.bottom - 43] });
    await sendMouse({ type: 'up' });
    await waitUntil(
      () => ta.getBoundingClientRect().height < grown.height - 20,
      'native grip shrinks height',
    );
  } finally {
    await resetMouse();
  }
});

it('lets native inline resize dimensions drive an unsized field and its chrome', async () => {
  const el = await fixture<LyraTextarea>(html`
    <lr-textarea label="Notes" hint="Resizable" resize="both" style="inline-size: 240px"></lr-textarea>
  `);
  const ta = el.shadowRoot!.querySelector<HTMLTextAreaElement>('[part="textarea"]')!;
  const hint = el.shadowRoot!.querySelector<HTMLElement>('[part~="hint"]')!;
  const before = ta.getBoundingClientRect();
  const hintTop = hint.getBoundingClientRect().top;
  expect(getComputedStyle(ta).resize, 'native resize remains enabled').to.equal('both');
  // Native grips write physical inline dimensions; the internal percentage/flex rules must
  // continue to honor those dimensions in ports where the grip itself cannot be automated.
  ta.style.height = `${before.height + 60}px`;
  ta.style.width = `${before.width + 40}px`;
  expect(ta.getBoundingClientRect().height, 'resized height').to.be.closeTo(before.height + 60, 1);
  expect(ta.getBoundingClientRect().width, 'resized width').to.be.closeTo(before.width + 40, 1);
  expect(hint.getBoundingClientRect().top, 'chrome follows growth').to.be.closeTo(hintTop + 60, 1);
  ta.style.height = `${before.height + 20}px`;
  expect(ta.getBoundingClientRect().height, 'resized height shrinks').to.be.closeTo(before.height + 20, 1);
  expect(hint.getBoundingClientRect().top, 'chrome follows shrink').to.be.closeTo(hintTop + 20, 1);
});

it('defers auto sizing after removal while native editing and value updates remain live', async () => {
  const el = await fixture<LyraTextarea>(html`<lr-textarea resize="auto" rows="1" style="inline-size:300px" value="short"></lr-textarea>`);
  const ta = el.shadowRoot!.querySelector('textarea')!;
  const state = (el as unknown as { widthObserver: { observer?: unknown; frame: { pending: boolean } } }).widthObserver;
  await waitUntil(() => state.observer !== undefined && ta.getBoundingClientRect().height > 0);
  const parent = el.parentNode!;
  const initialHeight = ta.getBoundingClientRect().height;
  const initialBlockSize = ta.style.blockSize;
  el.value = 'queued value';
  el.rows = 2;
  el.remove();
  await el.updateComplete;
  expect(state.observer === undefined, 'detached update must not recreate auto-size observation').to.equal(true);
  expect(state.frame.pending).to.equal(false);
  expect(ta.style.blockSize).to.equal(initialBlockSize);
  expect(ta.value).to.equal('queued value');
  expect(ta.rows).to.equal(2);
  const latest = Array.from({ length: 8 }, (_, index) => `latest line ${index}`).join('\n');
  el.setRangeText(latest, 0, ta.value.length);
  await el.updateComplete;
  expect(el.value).to.equal(latest);
  expect(ta.value).to.equal(latest);
  expect(ta.style.blockSize, 'detached native editing must not measure and fit geometry').to.equal(initialBlockSize);
  parent.appendChild(el);
  await waitUntil(() => state.observer !== undefined && ta.getBoundingClientRect().height > initialHeight);
  expect(ta.scrollHeight).to.be.at.most(ta.clientHeight + 1);
  expect(ta.value).to.equal(latest);
});

it('ignores a retired auto-size observer after same-document reconnect', async () => {
  const original = window.ResizeObserver;
  const records: Array<{ callback: ResizeObserverCallback; observer: ResizeObserver; target: Element }> = [];
  window.ResizeObserver = class extends original {
    constructor(private readonly callback: ResizeObserverCallback) {
      super(callback);
    }
    override observe(target: Element, options?: ResizeObserverOptions): void {
      records.push({ callback: this.callback, observer: this, target });
      super.observe(target, options);
    }
  };
  let el: LyraTextarea | undefined;
  try {
    el = await fixture<LyraTextarea>(html`<lr-textarea resize="auto" value="content"></lr-textarea>`);
    const state = (el as unknown as {
      widthObserver: {
        observer?: { active: boolean };
        lastWidth?: number;
        frame: { pending: boolean; cancel(): void };
      };
    }).widthObserver;
    await waitUntil(() => state.observer?.active === true);
    const field = el.shadowRoot!.querySelector('textarea')!;
    const retired = records.find(record => record.target === field)!;
    const parent = el.parentNode!;
    el.remove();
    parent.appendChild(el);
    await el.updateComplete;
    const current = records.find(record => record.target === field && record.observer !== retired.observer)!;
    expect(current.observer === retired.observer).to.equal(false);
    state.frame.cancel();
    const width = state.lastWidth!;
    const entry = { target: el.shadowRoot!.querySelector('textarea')!, contentRect: { width: width + 17 } } as unknown as ResizeObserverEntry;
    retired.callback([entry], retired.observer);
    expect(state.lastWidth, 'retired observer must not overwrite the current width baseline').to.equal(width);
    expect(state.frame.pending).to.equal(false);
    current.callback([entry], current.observer);
    expect(state.lastWidth).to.equal(width + 17);
    expect(state.frame.pending).to.equal(true);
  } finally {
    el?.remove();
    window.ResizeObserver = original;
  }
});

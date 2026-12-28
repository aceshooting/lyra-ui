import { assertNativeFocusBlurPair } from '../../../../test/contracts/native-focus-blur.js';
import { fixture, expect, html } from '@open-wc/testing';
import '../../lr-textarea.js';
import type { LyraTextarea } from '../../lr-textarea.js';
import { resolvedColorToken } from '../../../../test/color-contrast.js';

describe("readonly", () => {
  it("reactively reflects and forwards readonly while preserving focus and selection", async () => {
    const el = (await fixture(html`
      <lr-textarea readonly value="selectable text"></lr-textarea>
    `)) as LyraTextarea;
    const textarea = el.shadowRoot!.querySelector(
      "textarea"
    ) as HTMLTextAreaElement;

    expect(el.readonly).to.equal(true);
    expect(el.hasAttribute("readonly")).to.equal(true);
    expect(textarea.readOnly).to.equal(true);
    expect(textarea.disabled).to.equal(false);

    el.focus();
    el.setSelectionRange(0, 10);
    expect(el.shadowRoot!.activeElement?.id).to.equal("textarea");
    expect(el.selectionStart).to.equal(0);
    expect(el.selectionEnd).to.equal(10);

    el.readonly = false;
    await el.updateComplete;
    expect(el.hasAttribute("readonly")).to.equal(false);
    expect(textarea.readOnly).to.equal(false);
  });

  it("submits readonly values while suspending and restoring required and length validity", async () => {
    const form = (await fixture(html`
      <form>
        <lr-textarea
          name="notes"
          value="abc"
          minlength="5"
          required
          readonly
        ></lr-textarea>
      </form>
    `)) as HTMLFormElement;
    const el = form.querySelector("lr-textarea") as LyraTextarea;

    expect(new FormData(form).get("notes")).to.equal("abc");
    expect(el.effectiveDisabled).to.equal(false);
    expect(el.validity.valid).to.equal(true);

    el.readonly = false;
    await el.updateComplete;
    expect(el.validity.tooShort).to.equal(true);

    el.readonly = true;
    await el.updateComplete;
    expect(el.validity.valid).to.equal(true);

    el.value = "";
    expect(el.validity.valid).to.equal(true);
    el.readonly = false;
    await el.updateComplete;
    expect(el.validity.valueMissing).to.equal(true);
  });

  it("keeps programmatic range edits form-synchronized and silent while readonly", async () => {
    const form = (await fixture(html`
      <form>
        <lr-textarea name="notes" value="hello world" readonly></lr-textarea>
      </form>
    `)) as HTMLFormElement;
    const el = form.querySelector("lr-textarea") as LyraTextarea;
    const seen: string[] = [];
    for (const name of ["input", "change", "lr-input", "lr-change"]) {
      el.addEventListener(name, () => seen.push(name));
    }

    el.setRangeText("there", 6, 11);
    expect(el.value).to.equal("hello there");
    expect(new FormData(form).get("notes")).to.equal("hello there");
    expect(seen).to.deep.equal([]);
  });
});

describe("length constraints", () => {
  it("forwards minlength/maxlength onto the native textarea", async () => {
    const el = (await fixture(
      html`<lr-textarea minlength="2" maxlength="8"></lr-textarea>`
    )) as LyraTextarea;
    const native = el.shadowRoot!.querySelector(
      "textarea"
    ) as HTMLTextAreaElement;
    expect(el.minlength).to.equal(2);
    expect(el.maxlength).to.equal(8);
    expect(native.minLength).to.equal(2);
    expect(native.maxLength).to.equal(8);
  });

  it("bridges tooLong to the host validity", async () => {
    const el = (await fixture(
      html`<lr-textarea maxlength="3"></lr-textarea>`
    )) as LyraTextarea;
    const native = el.shadowRoot!.querySelector(
      "textarea"
    ) as HTMLTextAreaElement;
    native.focus();
    native.value = "abcdef";
    native.dispatchEvent(new Event("input", { bubbles: true }));
    await el.updateComplete;

    expect(el.validity.tooLong).to.equal(true);
    expect(el.checkValidity()).to.equal(false);
  });

  it("bridges tooShort to the host validity", async () => {
    const el = (await fixture(
      html`<lr-textarea minlength="5"></lr-textarea>`
    )) as LyraTextarea;
    const native = el.shadowRoot!.querySelector(
      "textarea"
    ) as HTMLTextAreaElement;
    native.focus();
    native.value = "ab";
    native.dispatchEvent(new Event("input", { bubbles: true }));
    await el.updateComplete;

    expect(el.validity.tooShort).to.equal(true);
    expect(el.checkValidity()).to.equal(false);
    // Native `minlength` never fires on an empty value -- an empty optional field stays valid.
    native.value = "";
    native.dispatchEvent(new Event("input", { bubbles: true }));
    await el.updateComplete;
    expect(el.validity.tooShort).to.equal(false);
    expect(el.checkValidity()).to.equal(true);
  });

  it("reports a programmatically assigned over-length value as invalid, despite the native dirty-value flag", async () => {
    const el = (await fixture(
      html`<lr-textarea maxlength="3"></lr-textarea>`
    )) as LyraTextarea;
    el.value = "abcdef";
    expect(el.validity.tooLong).to.equal(true);
    expect(el.checkValidity()).to.equal(false);
    el.value = "ab";
    expect(el.validity.tooLong).to.equal(false);
    expect(el.checkValidity()).to.equal(true);
  });

  it("recomputes validity when maxlength narrows below the current value without a value write", async () => {
    const el = (await fixture(
      html`<lr-textarea value="abcdef"></lr-textarea>`
    )) as LyraTextarea;
    expect(el.checkValidity()).to.equal(true);
    el.maxlength = 3;
    await el.updateComplete;
    expect(el.validity.tooLong).to.equal(true);
    expect(el.checkValidity()).to.equal(false);
  });

  it("keeps the localized required message and reports required + empty ahead of any length check", async () => {
    const el = (await fixture(
      html`<lr-textarea required minlength="5"></lr-textarea>`
    )) as LyraTextarea;
    el.strings = { fieldRequired: "Ce champ est obligatoire." };
    expect(el.validity.valueMissing).to.equal(true);
    expect(el.validity.tooShort).to.equal(false);
    expect(el.validationMessage).to.equal("This field is required.");
    el.value = "";
    expect(el.validationMessage).to.equal("Ce champ est obligatoire.");
  });

  it("unset regression: renders and validates exactly as before when minlength/maxlength are unset", async () => {
    const el = (await fixture(
      html`<lr-textarea></lr-textarea>`
    )) as LyraTextarea;
    const native = el.shadowRoot!.querySelector(
      "textarea"
    ) as HTMLTextAreaElement;
    expect(el.minlength).to.equal(undefined);
    expect(el.maxlength).to.equal(undefined);
    expect(native.hasAttribute("minlength")).to.equal(false);
    expect(native.hasAttribute("maxlength")).to.equal(false);
    // -1 is the native "no limit" sentinel for an absent minlength/maxlength.
    expect(native.minLength).to.equal(-1);
    expect(native.maxLength).to.equal(-1);

    el.value =
      "a value far longer than any plausible default limit would ever allow";
    expect(el.checkValidity()).to.equal(true);
    expect(el.validity.tooLong).to.equal(false);
    expect(el.validity.tooShort).to.equal(false);
    expect(el.validationMessage).to.equal("");
  });

  it("uses one native-effective limit for negative and fractional maxlength values", async () => {
    const el = (await fixture(html`
      <lr-textarea with-count value="abc" aria-label="Notes"></lr-textarea>
    `)) as LyraTextarea;
    const native = el.shadowRoot!.querySelector(
      "textarea"
    ) as HTMLTextAreaElement;
    el.strings = {
      textareaCharacterCount: "{count} chars",
      textareaCharactersRemaining: "{count} left",
    };

    el.maxlength = -1;
    await el.updateComplete;
    expect(native.maxLength).to.equal(-1);
    expect(el.validity.tooLong).to.be.false;
    expect(
      el.shadowRoot!.querySelector('[part="count"]')!.textContent!.trim()
    ).to.equal("3 chars");

    el.maxlength = 2.5;
    await el.updateComplete;
    expect(native.maxLength).to.equal(2);
    expect(el.validity.tooLong).to.be.true;
    expect(
      el.shadowRoot!.querySelector('[part="count"]')!.textContent!.trim()
    ).to.equal("0 left");
  });
});

describe("label/hint/error chrome", () => {
  it("renders no chrome when label/hint/errorText are unset (today's exact bare output)", async () => {
    const el = (await fixture(
      html`<lr-textarea></lr-textarea>`
    )) as LyraTextarea;
    const label = el.shadowRoot!.querySelector(
      '[part="form-control-label"]'
    ) as HTMLElement;
    const hint = el.shadowRoot!.querySelector('[part~="hint"]') as HTMLElement;
    const error = el.shadowRoot!.querySelector('[part="error"]') as HTMLElement;
    expect(label.hidden).to.be.true;
    expect(hint.hidden).to.be.true;
    expect(error.hidden).to.be.true;
  });

  it("renders label/hint/errorText text and un-hides the matching parts", async () => {
    const el = (await fixture(
      html`<lr-textarea
        label="Notes"
        hint="Keep it short"
        error-text="Required"
      ></lr-textarea>`
    )) as LyraTextarea;
    const label = el.shadowRoot!.querySelector(
      '[part="form-control-label"]'
    ) as HTMLElement;
    const hint = el.shadowRoot!.querySelector('[part~="hint"]') as HTMLElement;
    const error = el.shadowRoot!.querySelector('[part="error"]') as HTMLElement;
    expect(label.hidden).to.be.false;
    expect(label.textContent).to.contain("Notes");
    expect(hint.hidden).to.be.false;
    expect(hint.textContent).to.contain("Keep it short");
    expect(error.hidden).to.be.false;
    expect(error.textContent).to.contain("Required");
    const textarea = el.shadowRoot!.querySelector(
      "textarea"
    ) as HTMLTextAreaElement;
    expect(textarea.getAttribute("aria-describedby")).to.equal(
      `${error.id} ${hint.id}`
    );
    expect(textarea.getAttribute("aria-invalid")).to.equal("true");
  });

  it("merges a host aria-describedby into the internal textarea's own aria-describedby", async () => {
    const wrapper = await fixture<HTMLDivElement>(html`
      <div>
        <span id="textarea-external-description">External description</span>
        <lr-textarea
          aria-describedby="textarea-external-description"
          hint="Keep it short"
          error-text="Required"
        ></lr-textarea>
      </div>
    `);
    const el = wrapper.querySelector("lr-textarea") as LyraTextarea;
    await el.updateComplete;
    const textarea = el.shadowRoot!.querySelector(
      "textarea"
    ) as HTMLTextAreaElement & {
      ariaDescribedByElements?: readonly Element[] | null;
    };
    const hint = el.shadowRoot!.querySelector(
      '[part~="hint"]'
    ) as HTMLElement;
    const error = el.shadowRoot!.querySelector(
      '[part="error"]'
    ) as HTMLElement;
    const describedByIds = Reflect.has(textarea, "ariaDescribedByElements")
      ? Array.from(textarea.ariaDescribedByElements ?? []).map((node) => node.id)
      : textarea.getAttribute("aria-describedby")?.match(/\S+/g) ?? [];
    expect(describedByIds).to.include("textarea-external-description");
    expect(describedByIds).to.include(error.id);
    expect(describedByIds).to.include(hint.id);
  });

  it("supports label, hint, and error slots with same-shadow description ids", async () => {
    const el = (await fixture(html`
      <lr-textarea>
        <span slot="label">Slotted notes</span>
        <span slot="hint">Slotted hint</span>
        <span slot="error">Slotted error</span>
      </lr-textarea>
    `)) as LyraTextarea;
    await el.updateComplete;
    const textarea = el.shadowRoot!.querySelector(
      "textarea"
    ) as HTMLTextAreaElement;
    const hint = el.shadowRoot!.querySelector('[part~="hint"]') as HTMLElement;
    const error = el.shadowRoot!.querySelector('[part="error"]') as HTMLElement;
    expect(
      (
        el.shadowRoot!.querySelector(
          '[part="form-control-label"]'
        ) as HTMLElement
      ).hidden
    ).to.be.false;
    expect(hint.hidden).to.be.false;
    expect(error.hidden).to.be.false;
    expect(textarea.getAttribute("aria-describedby")).to.equal(
      `${error.id} ${hint.id}`
    );
  });

  it("shows a required asterisk on the label only when required", async () => {
    const el = (await fixture(
      html`<lr-textarea label="Notes" required></lr-textarea>`
    )) as LyraTextarea;
    const label = el.shadowRoot!.querySelector(
      '[part="form-control-label"]'
    ) as HTMLElement;
    expect(getComputedStyle(label, "::after").content).to.contain("*");
  });
});

describe("accessibleLabel", () => {
  it("falls back to placeholder, then the localized default, when unset", async () => {
    const noLabel = (await fixture(
      html`<lr-textarea></lr-textarea>`
    )) as LyraTextarea;
    const withPlaceholder = (await fixture(
      html`<lr-textarea placeholder="Code"></lr-textarea>`
    )) as LyraTextarea;
    const ta1 = noLabel.shadowRoot!.querySelector(
      "textarea"
    ) as HTMLTextAreaElement;
    const ta2 = withPlaceholder.shadowRoot!.querySelector(
      "textarea"
    ) as HTMLTextAreaElement;
    expect(ta1.getAttribute("aria-label")).to.equal("Text");
    expect(ta2.getAttribute("aria-label")).to.equal("Code");
  });

  it("aria-label host attribute takes precedence over label and placeholder", async () => {
    const el = (await fixture(
      html`<lr-textarea
        label="Notes"
        placeholder="ph"
        aria-label="Custom name"
      ></lr-textarea>`
    )) as LyraTextarea;
    const ta = el.shadowRoot!.querySelector("textarea") as HTMLTextAreaElement;
    expect(ta.getAttribute("aria-label")).to.equal("Custom name");
  });

  it("preserves an explicitly empty host aria-label instead of applying a fallback", async () => {
    const el = (await fixture(html`
      <lr-textarea label="Notes" placeholder="ph" aria-label=""></lr-textarea>
    `)) as LyraTextarea;
    const ta = el.shadowRoot!.querySelector("textarea") as HTMLTextAreaElement;
    expect(ta.getAttribute("aria-label")).to.equal("");
  });

  it("routes the default textbox name through localization overrides", async () => {
    const el = (await fixture(html`
      <lr-textarea
        .strings=${{ textareaLabel: "Texte multiligne" }}
      ></lr-textarea>
    `)) as LyraTextarea;
    const ta = el.shadowRoot!.querySelector("textarea") as HTMLTextAreaElement;
    expect(ta.getAttribute("aria-label")).to.equal("Texte multiligne");
  });
});

describe('resize="auto"', () => {
  it('accepts "auto" as a resize value and sets native CSS resize to none (no manual handle)', async () => {
    const el = (await fixture(
      html`<lr-textarea resize="auto"></lr-textarea>`
    )) as LyraTextarea;
    const ta = el.shadowRoot!.querySelector("textarea") as HTMLTextAreaElement;
    expect(getComputedStyle(ta).resize).to.equal("none");
  });

  it('sizes an empty field from rows even when its placeholder wraps', async () => {
    const example = await fixture(html`
      <div style="inline-size: 8rem">
        <lr-textarea resize="auto" rows="1" aria-label="Control"></lr-textarea>
        <lr-textarea
          resize="auto"
          rows="1"
          aria-label="Notes"
          placeholder="Describe your experience and include any details that would help us follow up."
        ></lr-textarea>
      </div>
    `);
    const control = example.querySelector<LyraTextarea>('lr-textarea[aria-label="Control"]')!;
    const field = example.querySelector<LyraTextarea>('lr-textarea[aria-label="Notes"]')!;
    const controlTextarea = control.shadowRoot!.querySelector('textarea')!;
    const textarea = field.shadowRoot!.querySelector('textarea')!;
    const rowHeight = controlTextarea.getBoundingClientRect().height;
    expect(textarea.getBoundingClientRect().height, 'empty with placeholder').to.be.closeTo(rowHeight, 1);

    field.value = 'One\nTwo\nThree';
    await field.updateComplete;
    expect(textarea.getBoundingClientRect().height, 'value grows the field').to.be.greaterThan(rowHeight);

    field.value = '';
    await field.updateComplete;
    expect(textarea.getBoundingClientRect().height, 'clearing restores the empty height').to.be.closeTo(rowHeight, 1);
    expect(textarea.placeholder).to.equal(field.placeholder);
  });

  it("grows the textarea block-size to fit typed content that exceeds the initial rows", async () => {
    const el = (await fixture(
      html`<lr-textarea resize="auto" rows="1"></lr-textarea>`
    )) as LyraTextarea;
    const ta = el.shadowRoot!.querySelector("textarea") as HTMLTextAreaElement;
    const initialHeight = ta.getBoundingClientRect().height;
    ta.value = "line one\nline two\nline three\nline four\nline five";
    ta.dispatchEvent(new Event("input", { bubbles: true }));
    await el.updateComplete;
    expect(ta.getBoundingClientRect().height).to.be.greaterThan(initialHeight);
  });

  it('fits a range edit synchronously once and still refits changed rows', async () => {
    const el = await fixture<LyraTextarea>(html`<lr-textarea resize="auto" rows="1" value="A"></lr-textarea>`);
    const field = el.shadowRoot!.querySelector('textarea')!;
    const height = field.getBoundingClientRect().height;
    let reads = 0;
    Object.defineProperty(field, 'scrollHeight', {
      configurable: true,
      get() {
        reads++;
        return Reflect.get(Element.prototype, 'scrollHeight', field) as number;
      },
    });
    el.setRangeText('\nB\nC', 1, 1);
    expect(field.getBoundingClientRect().height).to.be.greaterThan(height);
    expect(reads).to.equal(1);
    await el.updateComplete;
    expect(reads).to.equal(1);
    el.setRangeText('D', 0, 1);
    el.rows = 6;
    await el.updateComplete;
    expect(reads).to.equal(3);
  });

  it("grows after a programmatic value assignment", async () => {
    const el = (await fixture(
      html`<lr-textarea resize="auto" rows="1"></lr-textarea>`
    )) as LyraTextarea;
    const ta = el.shadowRoot!.querySelector("textarea") as HTMLTextAreaElement;
    const initialHeight = ta.getBoundingClientRect().height;
    el.value = "line one\nline two\nline three\nline four";
    await el.updateComplete;
    expect(ta.getBoundingClientRect().height).to.be.greaterThan(initialHeight);
  });

  it("respects --lr-textarea-max-block-size and scrolls overflow", async () => {
    const el = (await fixture(html`
      <lr-textarea
        resize="auto"
        rows="1"
        style="--lr-textarea-max-block-size: 3rem"
      ></lr-textarea>
    `)) as LyraTextarea;
    const ta = el.shadowRoot!.querySelector("textarea") as HTMLTextAreaElement;
    ta.value = Array.from({ length: 20 }, (_, index) => `line ${index}`).join(
      "\n"
    );
    ta.dispatchEvent(new Event("input", { bubbles: true }));
    await el.updateComplete;
    const max = parseFloat(getComputedStyle(ta).maxBlockSize);
    expect(ta.getBoundingClientRect().height).to.be.at.most(max + 0.5);
    expect(getComputedStyle(ta).overflowY).to.equal("auto");
  });

  it('resolves a percentage cap against the available height and follows parent resizing', async () => {
    const el = await fixture<LyraTextarea>(html`
      <lr-textarea resize="auto" rows="1" style="block-size: 400px; --lr-textarea-max-block-size: 50%"
        .value=${'line\n'.repeat(40)}></lr-textarea>
    `);
    const field = el.input!;
    for (const height of [400, 260]) {
      el.style.blockSize = `${height}px`;
      const container = field.parentElement!.getBoundingClientRect();
      expect(container.height).to.be.closeTo(height, 1);
      expect(field.getBoundingClientRect().height).to.be.closeTo(container.height / 2, 1);
      expect(field.scrollHeight).to.be.greaterThan(field.clientHeight);
    }
  });

  it("re-fits wrapped content when the component allocation narrows", async () => {
    const el = (await fixture(html`
      <lr-textarea
        resize="auto"
        rows="1"
        style="inline-size: 24rem"
        .value=${"wrapped content ".repeat(30)}
      ></lr-textarea>
    `)) as LyraTextarea;
    const ta = el.shadowRoot!.querySelector("textarea") as HTMLTextAreaElement;
    await new Promise<void>((resolve) =>
      requestAnimationFrame(() => resolve())
    );
    const wideHeight = ta.getBoundingClientRect().height;
    el.style.inlineSize = "8rem";
    await new Promise<void>((resolve) =>
      requestAnimationFrame(() => requestAnimationFrame(() => resolve()))
    );
    expect(ta.getBoundingClientRect().height).to.be.greaterThan(wideHeight);
  });

  it("keeps auto-grow working after a reparent (disconnect + reconnect) with no property change in between", async () => {
    const el = (await fixture(html`
      <lr-textarea
        resize="auto"
        rows="1"
        style="inline-size: 24rem"
        .value=${"wrapped content ".repeat(30)}
      ></lr-textarea>
    `)) as LyraTextarea;
    const ta = el.shadowRoot!.querySelector("textarea") as HTMLTextAreaElement;
    await new Promise<void>((resolve) =>
      requestAnimationFrame(() => resolve())
    );
    const wideHeight = ta.getBoundingClientRect().height;

    // A drag-drop reparent (or a repeat() re-key, or a tab panel detach/reattach) fires
    // disconnectedCallback then connectedCallback on this same element instance, with no Lit
    // update in between -- exactly the sequence that used to leave the ResizeObserver disarmed.
    const parent = el.parentElement!;
    parent.removeChild(el);
    parent.appendChild(el);

    el.style.inlineSize = "8rem";
    await new Promise<void>((resolve) =>
      requestAnimationFrame(() => requestAnimationFrame(() => resolve()))
    );
    expect(ta.getBoundingClientRect().height).to.be.greaterThan(wideHeight);
  });
});

describe("native editing-attribute passthrough", () => {
  it("spellcheck defaults to true (matching the native element default)", async () => {
    const el = (await fixture(
      html`<lr-textarea></lr-textarea>`
    )) as LyraTextarea;
    const ta = el.shadowRoot!.querySelector("textarea") as HTMLTextAreaElement;
    expect(ta.spellcheck).to.be.true;
  });

  it("forwards spellcheck=false, autocapitalize, autocorrect, wrap, autocomplete, inputmode, and enterkeyhint", async () => {
    const el = (await fixture(html`
      <lr-textarea
        spellcheck="false"
        autocapitalize="off"
        autocorrect="off"
        wrap="hard"
        autocomplete="one-time-code"
        inputmode="numeric"
        enterkeyhint="done"
      ></lr-textarea>
    `)) as LyraTextarea;
    const ta = el.shadowRoot!.querySelector("textarea") as HTMLTextAreaElement;
    expect(ta.spellcheck).to.be.false;
    expect(ta.getAttribute("autocapitalize")).to.equal("off");
    expect(ta.getAttribute("autocorrect")).to.equal("off");
    expect(ta.getAttribute("wrap")).to.equal("hard");
    expect(ta.getAttribute("autocomplete")).to.equal("one-time-code");
    expect(ta.getAttribute("inputmode")).to.equal("numeric");
    expect(ta.getAttribute("enterkeyhint")).to.equal("done");
  });
});

describe("input / setRangeText()", () => {
  it("exposes the native textarea via the public input getter", async () => {
    const el = (await fixture(
      html`<lr-textarea></lr-textarea>`
    )) as LyraTextarea;
    expect(el.input === el.shadowRoot!.querySelector("textarea")).to.equal(
      true
    );
  });

  it("setRangeText splices text at the given range and updates value", async () => {
    const el = (await fixture(
      html`<lr-textarea></lr-textarea>`
    )) as LyraTextarea;
    el.value = "hello world";
    await el.updateComplete;
    el.setRangeText("there", 6, 11);
    expect(el.value).to.equal("hello there");
  });

  it("forwards selection getters, setters, select(), and setSelectionRange()", async () => {
    const el = (await fixture(
      html`<lr-textarea></lr-textarea>`
    )) as LyraTextarea;
    el.value = "alpha beta";
    await el.updateComplete;
    el.setSelectionRange(1, 5, "forward");
    expect(el.selectionStart).to.equal(1);
    expect(el.selectionEnd).to.equal(5);
    expect(el.selectionDirection).to.equal("forward");
    el.selectionStart = 2;
    el.selectionEnd = 4;
    expect(el.input!.selectionStart).to.equal(2);
    expect(el.input!.selectionEnd).to.equal(4);
    el.select();
    expect(el.selectionStart).to.equal(0);
    expect(el.selectionEnd).to.equal(el.value.length);
  });

  it("forwards focus() and blur() to the native textarea", async () => {
    const el = (await fixture(
      html`<lr-textarea></lr-textarea>`
    )) as LyraTextarea;
    el.focus();
    expect(el.shadowRoot!.activeElement === el.input).to.be.true;
    el.blur();
    expect(el.shadowRoot!.activeElement === null).to.equal(true);
  });

  it("keeps the form value synchronized after setRangeText()", async () => {
    const form = (await fixture(html`
      <form><lr-textarea name="notes" value="hello world"></lr-textarea></form>
    `)) as HTMLFormElement;
    const el = form.querySelector("lr-textarea") as LyraTextarea;
    el.setRangeText("there", 6, 11);
    expect(new FormData(form).get("notes")).to.equal("hello there");
  });
});

describe("forwarding getters/setters/methods before first render", () => {
  it("returns null / no-ops instead of throwing when called before the native textarea has rendered", () => {
    const el = document.createElement("lr-textarea") as LyraTextarea;
    expect(el.input === null).to.equal(true);
    expect(el.selectionStart).to.equal(null);
    expect(el.selectionEnd).to.equal(null);
    expect(el.scrollPosition()).to.equal(undefined);
    expect(el.scrollPosition({ top: 12, left: 4 })).to.equal(undefined);
    expect(() => {
      el.selectionStart = 2;
    }).to.not.throw();
    expect(() => {
      el.selectionEnd = 4;
    }).to.not.throw();
    expect(() => el.setRangeText("x")).to.not.throw();
    expect(el.value).to.equal("");
  });

  it("onInput/onChange no-op if somehow invoked before the native textarea has rendered", () => {
    const el = document.createElement("lr-textarea") as LyraTextarea;
    const handlers = el as unknown as {
      onInput: () => void;
      onChange: () => void;
    };
    expect(() => handlers.onInput()).to.not.throw();
    expect(() => handlers.onChange()).to.not.throw();
    expect(el.value).to.equal("");
  });
});

describe("touched state", () => {
  // Regression test: disabling a focused native form control
  // (input/select/textarea/button) force-blurs it -- plain platform behavior, not a user
  // interaction -- and marking `touched` for that blur could reenter an in-flight Lit update.
  it("does not mark touched from a blur the platform forces when the control becomes disabled while focused", async () => {
    const el = (await fixture(
      html`<lr-textarea required></lr-textarea>`
    )) as LyraTextarea;
    const ta = el.shadowRoot!.querySelector("textarea") as HTMLTextAreaElement;
    ta.focus();
    expect(el.shadowRoot!.activeElement === ta).to.be.true;

    el.disabled = true;
    await el.updateComplete;

    expect((el as unknown as { touched: boolean }).touched).to.be.false;
  });

  it("does not turn disabled focusout into user-invalid after re-enabling", async () => {
    const el = (await fixture(
      html`<lr-textarea required aria-label="Notes"></lr-textarea>`
    )) as LyraTextarea;
    const ta = el.shadowRoot!.querySelector("textarea") as HTMLTextAreaElement;

    el.disabled = true;
    ta.dispatchEvent(
      new FocusEvent("focusout", { bubbles: true, composed: true })
    );
    el.disabled = false;
    await el.updateComplete;

    expect(
      el.matches(":state(user-invalid)"),
      "a disable-forced focusout leaves the control pristine"
    ).to.be.false;
  });

  it("still marks touched from a real (non-disabling) blur", async () => {
    const el = (await fixture(
      html`<lr-textarea required></lr-textarea>`
    )) as LyraTextarea;
    const ta = el.shadowRoot!.querySelector("textarea") as HTMLTextAreaElement;
    ta.focus();
    ta.blur();
    await el.updateComplete;

    expect((el as unknown as { touched: boolean }).touched).to.be.true;
  });
});

describe('switching resize away from "auto"', () => {
  it('tears down the resize observer and clears inline auto-grow sizing when switching away from resize="auto"', async () => {
    const el = (await fixture(
      html`<lr-textarea resize="auto" rows="1"></lr-textarea>`
    )) as LyraTextarea;
    const ta = el.shadowRoot!.querySelector("textarea") as HTMLTextAreaElement;
    ta.value = "line one\nline two\nline three";
    ta.dispatchEvent(new Event("input", { bubbles: true }));
    await el.updateComplete;
    expect(ta.style.blockSize).to.not.equal("");

    el.resize = "vertical";
    await el.updateComplete;

    expect(ta.style.blockSize).to.equal("");
    expect(ta.style.overflowY).to.equal("");
    expect(getComputedStyle(ta).resize).to.equal("vertical");
  });

  it('re-fits when only rows changes while resize="auto" (no value/resize change in the same update)', async () => {
    const el = (await fixture(
      html`<lr-textarea resize="auto" rows="1"></lr-textarea>`
    )) as LyraTextarea;
    const ta = el.shadowRoot!.querySelector("textarea") as HTMLTextAreaElement;
    await el.updateComplete;
    const heightAtRows1 = ta.getBoundingClientRect().height;

    el.rows = 6; // only `rows` changes this update
    await el.updateComplete;

    expect(ta.getBoundingClientRect().height).to.be.greaterThan(heightAtRows1);
  });

  it("cancels an already-pending resize-refit animation frame when a new width-change delivery arrives before it fires", async () => {
    const el = (await fixture(html`
      <lr-textarea
        resize="auto"
        rows="1"
        style="inline-size: 24rem"
      ></lr-textarea>
    `)) as LyraTextarea;
    await new Promise<void>((resolve) =>
      requestAnimationFrame(() => resolve())
    );

    // Seeds a pending controller request so the next real width-change delivery finds the width observer's frame
    // already armed -- the ResizeObserver's own per-frame coalescing (only the latest width is
    // ever reported per rendering opportunity) combined with the spec-guaranteed
    // requestAnimationFrame-before-ResizeObserver delivery ordering within a frame make it
    // impractical to force two genuinely overlapping deliveries through real timing alone.
    const resizeRaf = (el as unknown as {
      widthObserver: { frame: { pending: boolean; schedule(callback: () => void): void } };
    }).widthObserver.frame;
    const fakeRafId = requestAnimationFrame(() => {});
    const originalRequest = window.requestAnimationFrame;
    window.requestAnimationFrame = (() => fakeRafId) as typeof window.requestAnimationFrame;
    try {
      resizeRaf.schedule(() => {});
    } finally {
      window.requestAnimationFrame = originalRequest;
    }
    expect(resizeRaf.pending).to.equal(true);

    const originalCancel = window.cancelAnimationFrame;
    let canceledId: number | undefined;
    window.cancelAnimationFrame = function (id: number): void {
      canceledId = id;
      originalCancel.call(window, id);
    };
    try {
      el.style.inlineSize = "8rem";
      await new Promise<void>((resolve) =>
        requestAnimationFrame(() => requestAnimationFrame(() => resolve()))
      );
      expect(canceledId).to.equal(fakeRafId);
    } finally {
      window.cancelAnimationFrame = originalCancel;
    }
  });
});

describe("blur/focus bubbling", () => {
  it("relays exactly one native focus/blur pair, and never lr-focus/lr-blur", async () => {
    const el = (await fixture(
      html`<lr-textarea></lr-textarea>`
    )) as LyraTextarea;
    const ta = el.shadowRoot!.querySelector("textarea") as HTMLTextAreaElement;
    const nativeEvents: FocusEvent[] = [];
    const aliases: string[] = [];
    el.addEventListener("focus", (event) =>
      nativeEvents.push(event as FocusEvent)
    );
    el.addEventListener("blur", (event) =>
      nativeEvents.push(event as FocusEvent)
    );
    el.addEventListener("lr-focus", () => aliases.push("lr-focus"));
    el.addEventListener("lr-blur", () => aliases.push("lr-blur"));

    ta.focus();
    ta.blur();

    assertNativeFocusBlurPair(el, nativeEvents, aliases);
  });
});

// -- 8.0 surface: size / appearance / with-count / wrappers / scrollPosition -

describe("lr-textarea size", () => {
  const fieldOf = (el: LyraTextarea) =>
    el.shadowRoot!.querySelector("textarea") as HTMLTextAreaElement;

  it('defaults to size "m" and reflects the attribute', async () => {
    const el = await fixture<LyraTextarea>(
      html`<lr-textarea aria-label="Notes"></lr-textarea>`
    );
    expect(el.size).to.equal("m");
    expect(el.getAttribute("size")).to.equal("m");
    const sized = await fixture<LyraTextarea>(
      html`<lr-textarea size="s" aria-label="Notes"></lr-textarea>`
    );
    expect(sized.size).to.equal("s");
    expect(sized.getAttribute("size")).to.equal("s");
  });

  it('leaves the committed padding/font-size untouched at the default tier and tightens them at "xs"', async () => {
    const mEl = await fixture<LyraTextarea>(
      html`<lr-textarea aria-label="a"></lr-textarea>`
    );
    const xsEl = await fixture<LyraTextarea>(
      html`<lr-textarea size="xs" aria-label="b"></lr-textarea>`
    );
    const m = getComputedStyle(fieldOf(mEl));
    const xs = getComputedStyle(fieldOf(xsEl));
    // The default tier's values now come from the shared form-control ladder rather than this
    // component's own copy of the scale, so they match lr-input's `m` tier exactly.
    expect(m.paddingTop).to.equal("12px");
    expect(m.fontSize).to.equal("14px");
    expect(parseFloat(xs.paddingTop)).to.be.below(parseFloat(m.paddingTop));
    expect(parseFloat(xs.fontSize)).to.be.below(parseFloat(m.fontSize));
  });
});

describe("lr-textarea appearance", () => {
  const fieldOf = (el: LyraTextarea) =>
    el.shadowRoot!.querySelector("textarea") as HTMLTextAreaElement;
  const TRANSPARENT = "rgba(0, 0, 0, 0)";

  it('defaults to mapped "outlined", reflected, keeping the committed border only', async () => {
    const el = await fixture<LyraTextarea>(
      html`<lr-textarea aria-label="Notes"></lr-textarea>`
    );
    expect(el.appearance).to.equal("outlined");
    expect(el.getAttribute("appearance")).to.equal("outlined");
    const cs = getComputedStyle(fieldOf(el));
    expect(cs.backgroundColor).to.equal(resolvedColorToken(el.shadowRoot!, "--lr-color-surface"));
    expect(cs.borderTopColor).to.not.equal(TRANSPARENT);
  });

  it("renders each other appearance distinctly", async () => {
    const outlined = await fixture<LyraTextarea>(
      html`<lr-textarea appearance="outlined" aria-label="a"></lr-textarea>`
    );
    const filled = await fixture<LyraTextarea>(
      html`<lr-textarea appearance="filled" aria-label="b"></lr-textarea>`
    );
    const plain = await fixture<LyraTextarea>(
      html`<lr-textarea appearance="plain" aria-label="c"></lr-textarea>`
    );
    const accent = await fixture<LyraTextarea>(
      html`<lr-textarea appearance="accent" aria-label="d"></lr-textarea>`
    );
    expect(getComputedStyle(fieldOf(outlined)).backgroundColor).to.equal(
      resolvedColorToken(outlined.shadowRoot!, "--lr-color-surface")
    );
    expect(getComputedStyle(fieldOf(filled)).borderTopColor).to.equal(
      TRANSPARENT
    );
    expect(getComputedStyle(fieldOf(plain)).backgroundColor).to.equal(
      TRANSPARENT
    );
    expect(getComputedStyle(fieldOf(plain)).borderTopColor).to.equal(
      TRANSPARENT
    );
    expect(getComputedStyle(fieldOf(accent)).borderTopColor).to.not.equal(
      getComputedStyle(fieldOf(outlined)).borderTopColor
    );
  });

  it("exposes --lr-textarea-fill/--lr-textarea-border-color without a ::part() rule", async () => {
    const el = await fixture<LyraTextarea>(
      html`<lr-textarea aria-label="Notes"></lr-textarea>`
    );
    el.style.setProperty("--lr-textarea-fill", "rgb(1, 2, 3)");
    el.style.setProperty("--lr-textarea-border-color", "rgb(4, 5, 6)");
    await el.updateComplete;
    const cs = getComputedStyle(fieldOf(el));
    expect(cs.backgroundColor).to.equal("rgb(1, 2, 3)");
    expect(cs.borderTopColor).to.equal("rgb(4, 5, 6)");
  });
});

describe("lr-textarea wrapper parts", () => {
  it("wraps the native textarea in a textarea-wrapper part", async () => {
    const el = await fixture<LyraTextarea>(
      html`<lr-textarea aria-label="Notes"></lr-textarea>`
    );
    const wrapper = el.shadowRoot!.querySelector(
      '[part~="textarea-wrapper"]'
    ) as HTMLElement;
    expect(
      el.shadowRoot!.querySelectorAll('[part~="textarea-wrapper"]').length
    ).to.equal(1);
    expect(wrapper.querySelectorAll("textarea").length).to.equal(1);
  });

  it("keeps the footer part out of the layout until with-count is set", async () => {
    const el = await fixture<LyraTextarea>(
      html`<lr-textarea aria-label="Notes"></lr-textarea>`
    );
    const footer = el.shadowRoot!.querySelector(
      '[part="footer"]'
    ) as HTMLElement;
    expect(el.shadowRoot!.querySelectorAll('[part="footer"]').length).to.equal(
      1
    );
    expect(getComputedStyle(footer).display).to.equal("none");
    el.withCount = true;
    await el.updateComplete;
    expect(getComputedStyle(footer).display).to.not.equal("none");
  });
});

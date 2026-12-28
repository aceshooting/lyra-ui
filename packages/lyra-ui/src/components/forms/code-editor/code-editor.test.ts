import { fixture, expect, html, waitUntil } from '@open-wc/testing';
import { assertInvalidAlias } from '../../../../test/contracts/invalid-alias.js';
import '../../lr-code-editor.js';
import type { LyraCodeEditor } from '../../lr-code-editor.js';

it('is accessible', async () => {
  const el = (await fixture(
    html`<lr-code-editor
      label="Source"
      value="const answer = 42;"
    ></lr-code-editor>`,
  )) as LyraCodeEditor;
  expect(el.shadowRoot!.querySelector('textarea')!.value).to.equal(
    'const answer = 42;',
  );
  await expect(el).to.be.accessible();
});

it('renders hint/errorText text and wires aria-describedby to the visible parts', async () => {
  const el = (await fixture(
    html`<lr-code-editor
      label="Source"
      hint="Keep it short"
      error-text="Required"
    ></lr-code-editor>`,
  )) as LyraCodeEditor;
  const hint = el.shadowRoot!.querySelector('[part="hint"]') as HTMLElement;
  const error = el.shadowRoot!.querySelector('[part="error"]') as HTMLElement;
  expect(hint.hidden).to.be.false;
  expect(hint.textContent).to.contain('Keep it short');
  expect(error.hidden).to.be.false;
  expect(error.textContent).to.contain('Required');
  const textarea = el.shadowRoot!.querySelector(
    'textarea',
  ) as HTMLTextAreaElement;
  expect(textarea.getAttribute('aria-describedby')).to.equal(
    `${error.id} ${hint.id}`,
  );
  expect(textarea.getAttribute('aria-invalid')).to.equal('true');
  expect(
    el.checkValidity(),
    'visible consumer error chrome does not rewrite FACE validity',
  ).to.be.true;
});

it('projects requiredness to the native textarea in optional, required, and disabled states', async () => {
  const el = (await fixture(
    html`<lr-code-editor></lr-code-editor>`,
  )) as LyraCodeEditor;
  const textarea = el.shadowRoot!.querySelector(
    'textarea',
  ) as HTMLTextAreaElement;
  expect(textarea.required).to.be.false;

  el.required = true;
  await el.updateComplete;
  expect(textarea.required).to.be.true;

  el.disabled = true;
  await el.updateComplete;
  expect(
    textarea.required,
    'disablement bars validity but does not erase authored requiredness',
  ).to.be.true;
});

it('supports label, hint, and error slots with same-shadow description ids', async () => {
  const el = (await fixture(html`
    <lr-code-editor>
      <span slot="label">Slotted label</span>
      <span slot="hint">Slotted hint</span>
      <span slot="error">Slotted error</span>
    </lr-code-editor>
  `)) as LyraCodeEditor;
  await el.updateComplete;
  const label = el.shadowRoot!.querySelector('[part~="label"]') as HTMLElement;
  const hint = el.shadowRoot!.querySelector('[part="hint"]') as HTMLElement;
  const error = el.shadowRoot!.querySelector('[part="error"]') as HTMLElement;
  expect(label.hidden).to.be.false;
  expect(hint.hidden).to.be.false;
  expect(error.hidden).to.be.false;
  const textarea = el.shadowRoot!.querySelector(
    'textarea',
  ) as HTMLTextAreaElement;
  expect(textarea.getAttribute('aria-describedby')).to.equal(
    `${error.id} ${hint.id}`,
  );
  expect(textarea.getAttribute('aria-invalid')).to.equal('true');
});

it('hides hint/error parts and omits aria-describedby when unset', async () => {
  const el = (await fixture(
    html`<lr-code-editor></lr-code-editor>`,
  )) as LyraCodeEditor;
  const hint = el.shadowRoot!.querySelector('[part="hint"]') as HTMLElement;
  const error = el.shadowRoot!.querySelector('[part="error"]') as HTMLElement;
  expect(hint.hidden).to.be.true;
  expect(error.hidden).to.be.true;
  const textarea = el.shadowRoot!.querySelector(
    'textarea',
  ) as HTMLTextAreaElement;
  expect(textarea.hasAttribute('aria-describedby')).to.be.false;
});

it('toggles data-invalid once touched and invalid', async () => {
  const el = (await fixture(
    html`<lr-code-editor required></lr-code-editor>`,
  )) as LyraCodeEditor;
  await el.updateComplete;
  expect(el.hasAttribute('data-invalid')).to.be.false;
  const textarea = el.shadowRoot!.querySelector(
    'textarea',
  ) as HTMLTextAreaElement;
  textarea.dispatchEvent(new FocusEvent('blur', { bubbles: true }));
  await el.updateComplete;
  expect(el.hasAttribute('data-invalid')).to.be.true;
});

// Regression test: disabling a focused native form control forces
// the browser to blur it outright -- plain native HTML behavior, nothing to do with custom
// elements -- and that forced blur is not a real user interaction. Marking `touched` for it could
// (depending on exact timing) reenter an in-flight Lit update and trip Lit's dev-mode "scheduled
// an update after an update completed" warning. Checks the private `touched` state directly (via
// a cast), not a DOM attribute proxy like `aria-invalid`, which can lag a render behind and give
// false confidence.
it('does not mark touched from a blur caused by the control itself becoming disabled', async () => {
  const el = (await fixture(
    html`<lr-code-editor required></lr-code-editor>`,
  )) as LyraCodeEditor;
  const textarea = el.shadowRoot!.querySelector(
    'textarea',
  ) as HTMLTextAreaElement;
  textarea.focus();
  expect(
    el.shadowRoot!.activeElement === textarea,
    'precondition: textarea holds real focus',
  ).to.be.true;

  el.disabled = true;
  await el.updateComplete;
  // The platform's own force-blur can trail the render commit by an unpredictable amount on some
  // engines (observed on Firefox/WebKit; Chromium settles within updateComplete alone) -- poll
  // instead of guessing a fixed delay.
  await waitUntil(
    () => el.shadowRoot!.activeElement !== textarea,
    'the platform never force-blurred the disabled textarea',
    { timeout: 2000 },
  );

  // Never chai-compare DOM nodes directly (hangs the whole file) -- compare identity as a plain
  // boolean instead.
  expect(
    el.shadowRoot!.activeElement === textarea,
    'precondition: becoming disabled must have forced a real blur',
  ).to.be.false;
  expect(
    (el as unknown as { touched: boolean }).touched,
    'a disable-forced blur must not mark the field touched',
  ).to.be.false;
});

it('still marks touched from an ordinary blur', async () => {
  const el = (await fixture(
    html`<lr-code-editor required></lr-code-editor>`,
  )) as LyraCodeEditor;
  const textarea = el.shadowRoot!.querySelector(
    'textarea',
  ) as HTMLTextAreaElement;
  textarea.focus();
  expect(el.shadowRoot!.activeElement === textarea).to.be.true;

  textarea.blur();
  await el.updateComplete;

  expect((el as unknown as { touched: boolean }).touched).to.be.true;
});

it('uses a .strings override for the default accessible-name fallback', async () => {
  const el = (await fixture(
    html`<lr-code-editor></lr-code-editor>`,
  )) as LyraCodeEditor;
  el.strings = { codeEditorLabel: 'Éditeur de code' };
  await el.updateComplete;
  const textarea = el.shadowRoot!.querySelector(
    'textarea',
  ) as HTMLTextAreaElement;
  expect(textarea.getAttribute('aria-label')).to.equal('Éditeur de code');
});

it('lets a host aria-label attribute win over the accessible-name fallback chain', async () => {
  const el = (await fixture(
    html`<lr-code-editor
      aria-label="Custom name"
      label="Visible label"
    ></lr-code-editor>`,
  )) as LyraCodeEditor;
  const textarea = el.shadowRoot!.querySelector(
    'textarea',
  ) as HTMLTextAreaElement;
  expect(textarea.getAttribute('aria-label')).to.equal('Custom name');
});

it('dims and blocks the cursor via its own disabled property/attribute', async () => {
  const el = (await fixture(
    html`<lr-code-editor value="one" disabled></lr-code-editor>`,
  )) as LyraCodeEditor;
  expect(getComputedStyle(el).opacity).to.equal('0.5');
  expect(getComputedStyle(el).cursor).to.equal('not-allowed');
});

// :host(:disabled), not :host([disabled]) -- see the styles.ts comment. effectiveDisabled already
// correctly gates the internal <textarea> when disabled purely by an ancestor fieldset (mirrors
// lr-chat-composer/lr-checkbox's identical _fieldsetDisabled/effectiveDisabled pattern), but that
// alone doesn't prove the *visual* dimming follows -- it needs its own computed-style assertion.
it('dims via the :disabled pseudo-class when disabled only through an ancestor fieldset', async () => {
  const form = (await fixture(html`
    <form>
      <fieldset disabled>
        <lr-code-editor value="one"></lr-code-editor>
      </fieldset>
    </form>
  `)) as HTMLFormElement;
  const el = form.querySelector('lr-code-editor') as LyraCodeEditor;
  const textarea = el.shadowRoot!.querySelector(
    'textarea',
  ) as HTMLTextAreaElement;

  expect(el.disabled).to.be.false;
  expect(el.effectiveDisabled).to.be.true;
  expect(textarea.disabled).to.be.true;
  expect(getComputedStyle(el).opacity).to.equal('0.5');
  expect(getComputedStyle(el).cursor).to.equal('not-allowed');
});

it('forwards click and the writable native selection surface to the textarea', async () => {
  const el = (await fixture(
    html`<lr-code-editor value="abcdef"></lr-code-editor>`,
  )) as LyraCodeEditor;
  const textarea = el.shadowRoot!.querySelector(
    'textarea',
  ) as HTMLTextAreaElement;
  let clicks = 0;
  textarea.addEventListener('click', () => clicks++);

  el.click();
  el.selectionStart = 1;
  el.selectionEnd = 4;
  el.selectionDirection = 'backward';

  expect(clicks).to.equal(1);
  expect(textarea.selectionStart).to.equal(1);
  expect(textarea.selectionEnd).to.equal(4);
  expect(textarea.selectionDirection).to.equal('backward');
});

it('keeps the selection, scroll-position, and range-editing accessors null/no-op before the first render creates the textarea', () => {
  const el = document.createElement('lr-code-editor') as LyraCodeEditor;
  expect(el.input == null).to.be.true;
  expect(el.selectionStart).to.equal(null);
  expect(el.selectionEnd).to.equal(null);
  expect(el.selectionDirection).to.equal(null);
  expect(el.scrollPosition()).to.equal(undefined);
  expect(() => {
    el.selectionStart = 3;
    el.selectionEnd = 3;
    el.selectionDirection = 'forward';
    el.setRangeText('x');
  }).to.not.throw();
});

it('forwards the complete native focus, selection, and range-editing surface', async () => {
  const el = (await fixture(
    html`<lr-code-editor value="abcdef"></lr-code-editor>`,
  )) as LyraCodeEditor;
  const textarea = el.shadowRoot!.querySelector(
    'textarea',
  ) as HTMLTextAreaElement;
  const forwarded: string[] = [];
  el.addEventListener('focus', (event) => {
    if (event instanceof FocusEvent && event.target === el)
      forwarded.push('focus');
  });
  el.addEventListener('blur', (event) => {
    if (event instanceof FocusEvent && event.target === el)
      forwarded.push('blur');
  });

  el.focus({ preventScroll: true });
  expect(el.shadowRoot!.activeElement?.localName).to.equal('textarea');
  el.setSelectionRange(1, 4, 'forward');
  expect(el.selectionStart).to.equal(1);
  expect(el.selectionEnd).to.equal(4);
  expect(el.selectionDirection).to.equal('forward');

  el.setRangeText('XY');
  expect(el.value).to.equal('aXYef');
  expect(textarea.value).to.equal('aXYef');

  el.setRangeText('!', 0, 1, 'select');
  expect(el.value).to.equal('!XYef');
  expect(el.selectionStart).to.equal(0);
  expect(el.selectionEnd).to.equal(1);

  el.select();
  expect(el.selectionStart).to.equal(0);
  expect(el.selectionEnd).to.equal(el.value.length);
  el.blur();
  expect(el.shadowRoot!.activeElement === null).to.equal(true);
  expect(forwarded).to.deep.equal(['focus', 'blur']);
});

it('rejects host focus synchronously when direct or fieldset disablement starts', async () => {
  const fieldset = await fixture<HTMLFieldSetElement>(html`
    <fieldset><lr-code-editor></lr-code-editor></fieldset>
  `);
  const el = fieldset.querySelector('lr-code-editor') as LyraCodeEditor;

  el.disabled = true;
  el.focus();
  expect(el.shadowRoot!.activeElement === null, 'direct disabled write').to.be
    .true;

  el.disabled = false;
  await el.updateComplete;
  fieldset.disabled = true;
  el.focus();
  expect(el.shadowRoot!.activeElement === null, 'same-task fieldset cascade').to
    .be.true;
});

it('relays one native input/change and emits typed Lyra value aliases', async () => {
  const el = (await fixture(
    html`<lr-code-editor></lr-code-editor>`,
  )) as LyraCodeEditor;
  const textarea = el.shadowRoot!.querySelector(
    'textarea',
  ) as HTMLTextAreaElement;
  const nativeInputs: Event[] = [];
  const nativeChanges: Event[] = [];
  const inputDetails: unknown[] = [];
  const changeDetails: unknown[] = [];
  el.addEventListener('input', (event) => nativeInputs.push(event));
  el.addEventListener('change', (event) => nativeChanges.push(event));
  el.addEventListener('lr-input', (event) => inputDetails.push(event.detail));
  el.addEventListener('lr-change', (event) => changeDetails.push(event.detail));

  textarea.value = 'const answer = 42;';
  textarea.dispatchEvent(
    new InputEvent('input', {
      bubbles: true,
      composed: true,
      data: '2',
      inputType: 'insertText',
    }),
  );
  textarea.dispatchEvent(new Event('change', { bubbles: true }));

  expect(el.value).to.equal('const answer = 42;');
  expect(nativeInputs).to.have.lengthOf(1);
  const nativeInput = nativeInputs[0];
  if (!(nativeInput instanceof InputEvent))
    throw new Error('The relayed input was not an InputEvent.');
  expect(nativeInput.inputType).to.equal('insertText');
  expect(nativeInput.target === el).to.be.true;
  expect(nativeChanges).to.have.lengthOf(1);
  const nativeChange = nativeChanges[0];
  if (!nativeChange)
    throw new Error('The relayed change event was not emitted.');
  expect(nativeChange.constructor === Event).to.be.true;
  expect(nativeChange.target === el).to.be.true;
  expect(inputDetails).to.deep.equal([{ value: 'const answer = 42;' }]);
  expect(changeDetails).to.deep.equal([{ value: 'const answer = 42;' }]);
});

it('stops propagation and skips value/relay updates for input, change, and focus events reaching a disabled textarea', async () => {
  const el = (await fixture(
    html`<lr-code-editor value="one" disabled></lr-code-editor>`,
  )) as LyraCodeEditor;
  const textarea = el.shadowRoot!.querySelector(
    'textarea',
  ) as HTMLTextAreaElement;
  const hostEvents: string[] = [];
  el.addEventListener('input', () => hostEvents.push('input'));
  el.addEventListener('change', () => hostEvents.push('change'));
  el.addEventListener('focus', () => hostEvents.push('focus'));

  textarea.value = 'two';
  textarea.dispatchEvent(
    new InputEvent('input', { bubbles: true, composed: true }),
  );
  textarea.dispatchEvent(
    new Event('change', { bubbles: true, composed: true }),
  );
  textarea.dispatchEvent(
    new FocusEvent('focus', { bubbles: true, composed: true }),
  );

  expect(hostEvents).to.deep.equal([]);
  expect(el.value).to.equal('one');
});

it('normalizes a null value/defaultValue assignment to an empty string', async () => {
  const el = (await fixture(
    html`<lr-code-editor value="one"></lr-code-editor>`,
  )) as LyraCodeEditor;
  el.value = null;
  expect(el.value).to.equal('');
  el.defaultValue = null;
  expect(el.defaultValue).to.equal('');
});

it("force-resyncs the native textarea's value when an external mutation diverges from the reactive value", async () => {
  const el = (await fixture(
    html`<lr-code-editor value="one"></lr-code-editor>`,
  )) as LyraCodeEditor;
  const textarea = el.shadowRoot!.querySelector(
    'textarea',
  ) as HTMLTextAreaElement;
  // Simulate an outside actor (browser autofill, an extension, ...) writing straight to the
  // native control without going through the component's `value` setter. Lit's own
  // `.value=${this.value}` template binding dirty-checks against the *last committed JS value*,
  // which hasn't changed, so it would not notice or repair this divergence on its own -- only the
  // component's own explicit resync in `updated()` does.
  textarea.value = 'externally mutated';
  el.required = true; // any unrelated property change is enough to trigger a re-render
  await el.updateComplete;
  expect(textarea.value).to.equal('one');
});

it("falls back to the live value when the realm's FormData constructor throws while hard-wrapping", async () => {
  const el = (await fixture(
    html`<lr-code-editor
      wrap="hard"
      cols="10"
      value="abcdefghijklmnop"
    ></lr-code-editor>`,
  )) as LyraCodeEditor;
  const originalFormData = window.FormData;
  try {
    window.FormData = function () {
      throw new Error('boom');
    } as unknown as typeof FormData;
    el.value = 'abcdefghijklmnopqrstuvwxyz';
    await el.updateComplete;
  } finally {
    window.FormData = originalFormData;
  }
  expect(el.value).to.equal('abcdefghijklmnopqrstuvwxyz');
});

it('falls back to the live value directly when the realm has no FormData constructor while hard-wrapping', async () => {
  const el = (await fixture(
    html`<lr-code-editor
      wrap="hard"
      cols="10"
      value="abcdefghijklmnop"
    ></lr-code-editor>`,
  )) as LyraCodeEditor;
  const originalFormData = window.FormData;
  let result: string;
  try {
    // Deliberately remove the constructor entirely (not just make it throw) to exercise the
    // `!view?.FormData` guard, distinct from the throwing-constructor path above.
    window.FormData = undefined as unknown as typeof FormData;
    result = (el as unknown as { submissionValue(): string }).submissionValue();
  } finally {
    window.FormData = originalFormData;
  }
  expect(result).to.equal(el.value);
});

it("falls back to the live value when the realm's FormData entry is not a string while hard-wrapping", async () => {
  const el = (await fixture(
    html`<lr-code-editor
      wrap="hard"
      cols="10"
      value="abcdefghijklmnop"
    ></lr-code-editor>`,
  )) as LyraCodeEditor;
  const originalFormData = window.FormData;
  let result: string;
  try {
    window.FormData = function () {
      return { get: () => null };
    } as unknown as typeof FormData;
    result = (el as unknown as { submissionValue(): string }).submissionValue();
  } finally {
    window.FormData = originalFormData;
  }
  expect(result).to.equal(el.value);
});

it('normalizes every public/default/restored line ending to the native LF representation', async () => {
  const form = await fixture<HTMLFormElement>(html`
    <form>
      <lr-code-editor name="source" value=${'a\rb\r\nc'}></lr-code-editor>
    </form>
  `);
  const el = form.querySelector('lr-code-editor') as LyraCodeEditor;
  const textarea = el.input!;
  expect(el.value).to.equal('a\nb\nc');
  expect(el.defaultValue).to.equal('a\nb\nc');
  expect(textarea.value).to.equal('a\nb\nc');
  expect(new FormData(form).get('source')).to.equal('a\nb\nc');
  expect(el.shadowRoot!.querySelectorAll('.gutter-line')).to.have.lengthOf(3);

  el.value = 'live\rvalue';
  form.reset();
  expect(el.value).to.equal('a\nb\nc');
  el.formStateRestoreCallback('restored\r\nvalue', 'restore');
  expect(el.value).to.equal('restored\nvalue');
  expect(el.selectionStart).to.equal(textarea.selectionStart);
});

it('matches native hard-wrap FormData while retaining the live unwrapped value', async () => {
  const form = await fixture<HTMLFormElement>(html`
    <form>
      <textarea name="native" cols="20" wrap="hard">
abcdefghijklmnopqrstuvwxyz</textarea
      >
      <lr-code-editor
        name="editor"
        cols="20"
        wrap="hard"
        value="abcdefghijklmnopqrstuvwxyz"
      ></lr-code-editor>
    </form>
  `);
  const el = form.querySelector('lr-code-editor') as LyraCodeEditor;
  const data = new FormData(form);
  expect(data.get('editor')).to.equal(data.get('native'));
  expect(el.value).to.equal('abcdefghijklmnopqrstuvwxyz');
  expect(el.input!.value).to.equal('abcdefghijklmnopqrstuvwxyz');
});

it('falls back to "off" wrap for any value other than the documented soft/hard tokens', async () => {
  const el = (await fixture(
    html`<lr-code-editor wrap="justify"></lr-code-editor>`,
  )) as LyraCodeEditor;
  expect(el.wrap).to.equal('off');
  const textarea = el.shadowRoot!.querySelector(
    'textarea',
  ) as HTMLTextAreaElement;
  expect(textarea.getAttribute('wrap')).to.equal('off');
});

it('exposes matching lowercase inputmode/enterkeyhint aliases for the camelCase IDL properties', async () => {
  const el = (await fixture(
    html`<lr-code-editor></lr-code-editor>`,
  )) as LyraCodeEditor;
  el.inputmode = 'decimal';
  expect(el.inputMode).to.equal('decimal');
  expect(el.inputmode).to.equal('decimal');
  el.enterkeyhint = 'search';
  expect(el.enterKeyHint).to.equal('search');
  expect(el.enterkeyhint).to.equal('search');

  el.inputmode = null as unknown as string;
  expect(el.inputMode).to.equal('');
  el.enterkeyhint = null as unknown as string;
  expect(el.enterKeyHint).to.equal('');
});

it('forwards the native editing attributes and exposes the owned input and scroll position', async () => {
  const el = await fixture<LyraCodeEditor>(html`
    <lr-code-editor
      rows="7"
      cols="33"
      minlength="2"
      maxlength="8"
      autocomplete="off"
      inputmode="text"
      enterkeyhint="done"
      autocorrect="on"
      autofocus
      title="Source editor"
    ></lr-code-editor>
  `);
  const textarea = el.input!;
  expect(textarea === el.shadowRoot!.querySelector('textarea')).to.be.true;
  expect(textarea.rows).to.equal(7);
  expect(textarea.cols).to.equal(33);
  expect(textarea.minLength).to.equal(2);
  expect(textarea.maxLength).to.equal(8);
  expect(textarea.autocomplete).to.equal('off');
  expect(textarea.getAttribute('inputmode')).to.equal('text');
  expect(textarea.getAttribute('enterkeyhint')).to.equal('done');
  expect(textarea.autofocus).to.be.true;
  expect(textarea.title).to.equal('Source editor');
  el.scrollPosition({ top: 12, left: 3 });
  const frame = el.shadowRoot!.querySelector('[part="editor"]') as HTMLElement;
  expect(el.scrollPosition()).to.deep.equal({
    top: frame.scrollTop,
    left: frame.scrollLeft,
  });
});

it('supplements native minlength/maxlength validity for programmatic values', async () => {
  const el = await fixture<LyraCodeEditor>(
    html`<lr-code-editor minlength="3" maxlength="5"></lr-code-editor>`,
  );
  el.value = 'x';
  expect(el.validity.tooShort).to.be.true;
  expect(el.validationMessage).to.not.equal('');
  el.value = 'abcdef';
  expect(el.validity.tooLong).to.be.true;
  el.value = 'valid';
  expect(el.validity.valid).to.be.true;
});

it('normalizes non-finite and fractional row and length constraints before layout and validity', async () => {
  const el = await fixture<LyraCodeEditor>(
    html`<lr-code-editor value="abcd"></lr-code-editor>`,
  );

  el.rows = Number.POSITIVE_INFINITY;
  el.minlength = 2.9;
  el.maxlength = 3.9;
  await el.updateComplete;
  expect(el.rows).to.equal(4);
  expect(el.input!.rows).to.equal(4);
  expect(el.minlength).to.equal(2);
  expect(el.maxlength).to.equal(3);
  expect(el.input!.minLength).to.equal(2);
  expect(el.input!.maxLength).to.equal(3);
  expect(el.validity.tooLong).to.be.true;

  el.rows = -10;
  el.minlength = Number.NaN;
  el.maxlength = Number.NEGATIVE_INFINITY;
  await el.updateComplete;
  expect(el.rows).to.equal(1);
  expect(el.minlength).to.equal(undefined);
  expect(el.maxlength).to.equal(undefined);
  expect(el.input!.hasAttribute('minlength')).to.be.false;
  expect(el.input!.hasAttribute('maxlength')).to.be.false;
  expect(el.validity.valid).to.be.true;
});

it('parses explicit spellcheck strings with native true/false semantics', async () => {
  const enabled = (await fixture(
    html`<lr-code-editor spellcheck="true"></lr-code-editor>`,
  )) as LyraCodeEditor;
  const disabled = (await fixture(
    html`<lr-code-editor spellcheck="false"></lr-code-editor>`,
  )) as LyraCodeEditor;

  expect(enabled.spellcheck).to.be.true;
  expect(enabled.shadowRoot!.querySelector('textarea')!.spellcheck).to.be.true;
  expect(disabled.spellcheck).to.be.false;
  expect(disabled.shadowRoot!.querySelector('textarea')!.spellcheck).to.be
    .false;
});

it('paints the required marker as generated content the accessible name never sees', async () => {
  // Rendered proof, not stylesheet text: the marker used to be a literal
  // <span aria-hidden="true">*</span> in the template, a third shape alongside the shared rule and
  // the hand-copied per-component ones. Generated content also cannot reach the label's accessible
  // name, and it stays suppressible/retunable through the three shared custom properties.
  const el = (await fixture(
    html`<lr-code-editor label="Config" required></lr-code-editor>`,
  )) as LyraCodeEditor;
  const label = el.shadowRoot!.querySelector(
    '[part~="form-control-label"]',
  ) as HTMLElement;
  expect(label.querySelector('span') === null).to.equal(true);
  expect(getComputedStyle(label, '::after').content).to.contain('*');
  expect(label.textContent!.trim()).to.equal('Config');

  const optional = (await fixture(
    html`<lr-code-editor label="Config"></lr-code-editor>`,
  )) as LyraCodeEditor;
  const optionalLabel = optional.shadowRoot!.querySelector(
    '[part~="form-control-label"]',
  ) as HTMLElement;
  expect(getComputedStyle(optionalLabel, '::after').content).to.not.contain(
    '*',
  );
});

it('lets a consumer suppress and retune the required marker through the shared properties', async () => {
  const el = (await fixture(
    html`<lr-code-editor
      label="Config"
      required
      style="--lr-form-control-required-content: ''"
    ></lr-code-editor>`,
  )) as LyraCodeEditor;
  const label = el.shadowRoot!.querySelector(
    '[part~="form-control-label"]',
  ) as HTMLElement;
  expect(getComputedStyle(label, '::after').content).to.not.contain('*');

  el.setAttribute(
    'style',
    "--lr-form-control-required-content: ' (required)'; --lr-form-control-required-offset: 4px",
  );
  await el.updateComplete;
  const after = getComputedStyle(label, '::after');
  expect(after.content).to.contain('(required)');
  expect(after.marginInlineStart).to.equal('4px');
});

it('bars constraint validation while disabled, fieldset-disabled or readonly', async () => {
  const el = (await fixture(
    html`<lr-code-editor required disabled></lr-code-editor>`,
  )) as LyraCodeEditor;
  await el.updateComplete;
  expect(el.validity.valueMissing, 'disabled + required').to.be.false;
  expect(el.matches(':state(invalid)'), 'disabled must not be :state(invalid)')
    .to.be.false;

  el.disabled = false;
  await el.updateComplete;
  expect(el.validity.valueMissing, 'enabled again').to.be.true;

  el.readonly = true;
  await el.updateComplete;
  expect(el.validity.valueMissing, 'readonly + required').to.be.false;
  expect(el.matches(':state(invalid)'), 'readonly must not be :state(invalid)')
    .to.be.false;
});

it('emits a cancelable lr-invalid alias whose cancellation reaches the native invalid event', async () => {
  const el = (await fixture(
    html`<lr-code-editor required></lr-code-editor>`,
  )) as LyraCodeEditor;
  assertInvalidAlias(el, { native: 'ignore' });
  assertInvalidAlias(el, { alias: 'cancel', native: 'cancelled' });
});

it('measures a hard wrap without a formdata event on the page', async () => {
  const form = await fixture<HTMLFormElement>(html`<form>
    <lr-code-editor name="source" wrap="hard" cols="20" value="one"></lr-code-editor>
  </form>`);
  const editor = form.querySelector<LyraCodeEditor>('lr-code-editor')!;
  let events = 0;
  const fill = (event: FormDataEvent): void => {
    events += 1;
    if (event.target !== form) event.formData.set('value', 'default');
  };
  document.addEventListener('formdata', fill);
  try {
    editor.value = 'two';
    expect(events).to.equal(0);
  } finally {
    document.removeEventListener('formdata', fill);
  }
  expect(new FormData(form).get('source')).to.equal('two');
});

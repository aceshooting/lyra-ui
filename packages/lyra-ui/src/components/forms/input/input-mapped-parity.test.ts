import { fixture, expect, html } from '@open-wc/testing';
import { dispatchEnterKeyAndSettle } from '../../../../test/contracts/enter-submit.js';
import { resolvedColorToken } from '../../../../test/color-contrast.js';
import '../../lr-input.js';
import '../../lr-button.js';
import type { LyraInput } from './input.class.js';

// -- 8.0 surface: appearance / pill / spin buttons / picker + step methods ---

describe('lr-input appearance', () => {
  const wrapper = (el: LyraInput) => el.shadowRoot!.querySelector('[part~="input-wrapper"]') as HTMLElement;
  const TRANSPARENT = 'rgba(0, 0, 0, 0)';

  it('defaults to the mapped appearance="outlined" and reflects it', async () => {
    const el = (await fixture(html`<lr-input aria-label="Name"></lr-input>`)) as LyraInput;
    expect(el.appearance).to.equal('outlined');
    expect(el.getAttribute('appearance')).to.equal('outlined');
  });

  it('paints the default outlined appearance with the shared surface fill and border', async () => {
    const el = (await fixture(html`<lr-input aria-label="Name"></lr-input>`)) as LyraInput;
    const cs = getComputedStyle(wrapper(el));
    expect(cs.backgroundColor).to.equal(resolvedColorToken(el.shadowRoot!, '--lr-color-surface'));
    expect(cs.borderTopColor).to.not.equal(TRANSPARENT);
  });

  it('renders "outlined" on the surface, "filled-outlined" raised with a border, and "filled" raised without one', async () => {
    const outlined = (await fixture(html`<lr-input appearance="outlined" aria-label="a"></lr-input>`)) as LyraInput;
    const filledOutlined = (await fixture(html`<lr-input appearance="filled-outlined" aria-label="b"></lr-input>`)) as LyraInput;
    const filled = (await fixture(html`<lr-input appearance="filled" aria-label="c"></lr-input>`)) as LyraInput;
    const raised = resolvedColorToken(filled.shadowRoot!, '--lr-color-surface-raised');
    expect(getComputedStyle(wrapper(outlined)).backgroundColor).to.equal(resolvedColorToken(outlined.shadowRoot!, '--lr-color-surface'));
    expect(getComputedStyle(wrapper(outlined)).borderTopColor).to.not.equal(TRANSPARENT);
    expect(getComputedStyle(wrapper(filledOutlined)).backgroundColor).to.equal(raised);
    expect(getComputedStyle(wrapper(filledOutlined)).borderTopColor).to.not.equal(TRANSPARENT);
    expect(getComputedStyle(wrapper(filled)).borderTopColor).to.equal(TRANSPARENT);
    expect(getComputedStyle(wrapper(filled)).backgroundColor).to.equal(raised);
  });

  it('renders "plain" with neither fill nor border, and "accent" tinted away from "outlined"', async () => {
    const plain = (await fixture(html`<lr-input appearance="plain" aria-label="a"></lr-input>`)) as LyraInput;
    const accent = (await fixture(html`<lr-input appearance="accent" aria-label="b"></lr-input>`)) as LyraInput;
    const outlined = (await fixture(html`<lr-input appearance="outlined" aria-label="c"></lr-input>`)) as LyraInput;
    expect(getComputedStyle(wrapper(plain)).backgroundColor).to.equal(TRANSPARENT);
    expect(getComputedStyle(wrapper(plain)).borderTopColor).to.equal(TRANSPARENT);
    expect(getComputedStyle(wrapper(accent)).borderTopColor).to.not.equal(
      getComputedStyle(wrapper(outlined)).borderTopColor,
    );
    expect(getComputedStyle(wrapper(accent)).backgroundColor).to.not.equal(TRANSPARENT);
  });

  it('exposes --lr-input-fill/--lr-input-border-color as retheme knobs without a ::part() rule', async () => {
    const el = (await fixture(html`<lr-input aria-label="Name"></lr-input>`)) as LyraInput;
    el.style.setProperty('--lr-input-fill', 'rgb(1, 2, 3)');
    el.style.setProperty('--lr-input-border-color', 'rgb(4, 5, 6)');
    await el.updateComplete;
    const cs = getComputedStyle(wrapper(el));
    expect(cs.backgroundColor).to.equal('rgb(1, 2, 3)');
    expect(cs.borderTopColor).to.equal('rgb(4, 5, 6)');
  });

  it('draws a pill-shaped control row when pill is set, and the default radius otherwise', async () => {
    const plainEl = (await fixture(html`<lr-input aria-label="a"></lr-input>`)) as LyraInput;
    const pillEl = (await fixture(html`<lr-input pill aria-label="b"></lr-input>`)) as LyraInput;
    expect(plainEl.pill).to.be.false;
    expect(pillEl.pill).to.be.true;
    expect(pillEl.getAttribute('pill')).to.equal('');
    expect(getComputedStyle(wrapper(plainEl)).borderRadius).to.equal('8px');
    expect(getComputedStyle(wrapper(pillEl)).borderRadius).to.equal('999px');
  });
});

describe('lr-input without-spin-buttons', () => {
  const nativeOf = (el: LyraInput) => el.shadowRoot!.querySelector('input') as HTMLInputElement;

  it('leaves the browser spin buttons in place by default', async () => {
    const el = (await fixture(html`<lr-input type="number" aria-label="Qty"></lr-input>`)) as LyraInput;
    expect(el.withoutSpinButtons).to.be.false;
    expect(getComputedStyle(nativeOf(el)).appearance).to.not.equal('textfield');
  });

  it('suppresses them when without-spin-buttons is set', async () => {
    const el = (await fixture(
      html`<lr-input type="number" without-spin-buttons aria-label="Qty"></lr-input>`,
    )) as LyraInput;
    expect(el.withoutSpinButtons).to.be.true;
    expect(getComputedStyle(nativeOf(el)).appearance).to.equal('textfield');
  });
});

describe('lr-input password-toggle opt-in', () => {
  it('renders no toggle for type="password" until password-toggle is set', async () => {
    const el = (await fixture(html`<lr-input type="password" label="Password"></lr-input>`)) as LyraInput;
    expect(el.passwordToggle).to.be.false;
    expect(el.shadowRoot!.querySelectorAll('[part="password-toggle"]').length).to.equal(0);
  });

  it('renders the toggle once opted in, and it still flips the native type', async () => {
    const el = (await fixture(
      html`<lr-input type="password" password-toggle label="Password"></lr-input>`,
    )) as LyraInput;
    const toggle = el.shadowRoot!.querySelector('[part="password-toggle"]') as HTMLButtonElement;
    expect(el.shadowRoot!.querySelectorAll('[part="password-toggle"]').length).to.equal(1);
    toggle.click();
    await el.updateComplete;
    expect((el.shadowRoot!.querySelector('input') as HTMLInputElement).type).to.equal('text');
  });

  it('never renders the toggle for a non-password type even when opted in', async () => {
    const el = (await fixture(html`<lr-input type="email" password-toggle></lr-input>`)) as LyraInput;
    expect(el.shadowRoot!.querySelectorAll('[part="password-toggle"]').length).to.equal(0);
  });
});

describe('lr-input autofocus', () => {
  it('omits the native autofocus attribute by default and forwards it when set', async () => {
    const plainEl = (await fixture(html`<lr-input aria-label="a"></lr-input>`)) as LyraInput;
    expect(plainEl.autofocus).to.be.false;
    expect((plainEl.shadowRoot!.querySelector('input') as HTMLInputElement).hasAttribute('autofocus')).to.be.false;

    const el = (await fixture(html`<lr-input autofocus aria-label="b"></lr-input>`)) as LyraInput;
    expect(el.autofocus).to.be.true;
    expect((el.shadowRoot!.querySelector('input') as HTMLInputElement).hasAttribute('autofocus')).to.be.true;
  });
});

describe('lr-input showPicker() / stepUp() / stepDown()', () => {
  it('delegates showPicker() to the native input', async () => {
    const el = (await fixture(html`<lr-input type="time" aria-label="Start"></lr-input>`)) as LyraInput;
    const native = el.shadowRoot!.querySelector('input') as HTMLInputElement;
    let calls = 0;
    (native as unknown as { showPicker: () => void }).showPicker = () => { calls += 1; };
    el.showPicker();
    expect(calls).to.equal(1);
  });

  it('never throws without user activation, while disabled, or for a type with no picker', async () => {
    const el = (await fixture(html`<lr-input aria-label="a"></lr-input>`)) as LyraInput;
    el.showPicker();
    const disabled = (await fixture(html`<lr-input type="time" disabled aria-label="b"></lr-input>`)) as LyraInput;
    let calls = 0;
    const native = disabled.shadowRoot!.querySelector('input') as HTMLInputElement;
    (native as unknown as { showPicker: () => void }).showPicker = () => { calls += 1; };
    disabled.showPicker();
    expect(calls).to.equal(0);
  });

  it('tolerates a missing picker API and a platform picker rejection', async () => {
    const el = (await fixture(html`<lr-input type="time" aria-label="Start"></lr-input>`)) as LyraInput;
    const native = el.shadowRoot!.querySelector('input') as HTMLInputElement;
    const prototype = HTMLInputElement.prototype as HTMLInputElement & { showPicker?: () => void };
    const descriptor = Object.getOwnPropertyDescriptor(prototype, 'showPicker');

    if (descriptor?.configurable) {
      try {
        Reflect.deleteProperty(prototype, 'showPicker');
        expect(() => el.showPicker()).to.not.throw();
      } finally {
        Object.defineProperty(prototype, 'showPicker', descriptor);
      }
    }

    Object.defineProperty(native, 'showPicker', {
      configurable: true,
      value: () => { throw new DOMException('Picker blocked', 'NotAllowedError'); },
    });
    expect(() => el.showPicker()).to.not.throw();
  });

  it('steps the value by `step` and keeps the component value in sync', async () => {
    const el = (await fixture(
      html`<lr-input type="number" value="4" min="0" max="10" step="2" aria-label="Qty"></lr-input>`,
    )) as LyraInput;
    el.stepUp();
    expect(el.value).to.equal('6');
    el.stepUp(2);
    expect(el.value).to.equal('10');
    el.stepDown();
    expect(el.value).to.equal('8');
    el.stepUp(0);
    expect(el.value).to.equal('8');
    expect((el.shadowRoot!.querySelector('input') as HTMLInputElement).value).to.equal('8');
  });

  it('clamps at the declared bounds and stays silent (no input/change events)', async () => {
    const el = (await fixture(
      html`<lr-input type="number" value="9" min="0" max="10" step="1" aria-label="Qty"></lr-input>`,
    )) as LyraInput;
    const seen: string[] = [];
    el.addEventListener('input', () => seen.push('input'));
    el.addEventListener('change', () => seen.push('change'));
    el.stepUp(5);
    expect(el.value).to.equal('10');
    expect(seen).to.deep.equal([]);
  });

  it('is inert while disabled or readonly, and for a non-steppable type', async () => {
    const disabled = (await fixture(
      html`<lr-input type="number" value="1" disabled aria-label="a"></lr-input>`,
    )) as LyraInput;
    disabled.stepUp();
    expect(disabled.value).to.equal('1');

    const readonlyEl = (await fixture(
      html`<lr-input type="number" value="1" readonly aria-label="b"></lr-input>`,
    )) as LyraInput;
    readonlyEl.stepUp();
    expect(readonlyEl.value).to.equal('1');

    const text = (await fixture(html`<lr-input value="abc" aria-label="c"></lr-input>`)) as LyraInput;
    text.stepUp();
    expect(text.value).to.equal('abc');
  });
});

describe('lr-input setCustomValidity()', () => {
  // Inherited from the `FormAssociated` mixin, but exercised here too: this component overrides
  // `updateValidity()` to bridge the internal native input's own ValidityState, which is a
  // different write path than the mixin's default and could have dropped the custom layer.
  it('blocks form submission with a consumer-supplied error, and reports it as validationMessage', async () => {
    const form = (await fixture(html`
      <form><lr-input name="q" value="hi" aria-label="Query"></lr-input></form>
    `)) as HTMLFormElement;
    const el = form.querySelector('lr-input') as LyraInput;
    let submits = 0;
    form.addEventListener('submit', (e) => { e.preventDefault(); submits += 1; });
    expect(el.checkValidity(), 'valid before the custom error').to.be.true;

    el.setCustomValidity('That name is taken.');
    expect(el.validity.customError).to.be.true;
    expect(el.validationMessage).to.equal('That name is taken.');
    form.requestSubmit();
    expect(submits, 'a custom error blocks submission').to.equal(0);

    el.setCustomValidity('');
    form.requestSubmit();
    expect(submits, 'submission is unblocked once the custom error is cleared').to.equal(1);
  });

  it('survives the native-validity bridge re-running, and a form reset', async () => {
    const form = (await fixture(html`
      <form><lr-input name="q" value="a" aria-label="Query"></lr-input></form>
    `)) as HTMLFormElement;
    const el = form.querySelector('lr-input') as LyraInput;
    el.setCustomValidity('Rejected by the server.');

    el.value = 'abc';
    await el.updateComplete;
    expect(el.validity.customError, 'the custom error survived updateValidity()').to.be.true;

    form.reset();
    await el.updateComplete;
    expect(el.value, 'the reset restored the declarative default').to.equal('a');
    expect(el.validity.customError, 'the custom error outlives the reset').to.be.true;
    expect(el.validationMessage).to.equal('Rejected by the server.');
  });

  it('restores the computed validity when cleared, rather than forcing the control valid', async () => {
    const el = (await fixture(html`<lr-input required aria-label="Query"></lr-input>`)) as LyraInput;
    expect(el.validity.valueMissing, 'required and empty to begin with').to.be.true;

    el.setCustomValidity('Rejected by the server.');
    expect(el.validity.customError).to.be.true;

    el.setCustomValidity('');
    expect(el.validity.customError).to.be.false;
    expect(el.validity.valueMissing, 'an empty required field is still missing a value').to.be.true;
    expect(el.checkValidity(), 'clearing must not force the control valid').to.be.false;
    expect(el.validationMessage.length, 'the intrinsic message is republished').to.be.greaterThan(0);
  });
});

describe('lr-input implicit form submission', () => {
  const enterOn = (el: LyraInput, init: KeyboardEventInit = {}) =>
    dispatchEnterKeyAndSettle(el.shadowRoot!.querySelector('input') as HTMLInputElement, init);

  it('submits the ancestor form when Enter is pressed in the field', async () => {
    const form = (await fixture(html`
      <form><lr-input name="q" value="hi" aria-label="Query"></lr-input></form>
    `)) as HTMLFormElement;
    const el = form.querySelector('lr-input') as LyraInput;
    let submits = 0;
    form.addEventListener('submit', (e) => { e.preventDefault(); submits += 1; });
    await enterOn(el);
    expect(submits).to.equal(1);
  });

  it('runs the form\'s constraint validation, so an invalid required field blocks submission', async () => {
    const form = (await fixture(html`
      <form><lr-input name="q" required aria-label="Query"></lr-input></form>
    `)) as HTMLFormElement;
    const el = form.querySelector('lr-input') as LyraInput;
    let submits = 0;
    form.addEventListener('submit', (e) => { e.preventDefault(); submits += 1; });
    await enterOn(el);
    expect(submits).to.equal(0);
    expect(el.validity.valueMissing).to.be.true;
  });

  it('never submits while disabled or readonly', async () => {
    const form = (await fixture(html`
      <form>
        <lr-input id="d" name="a" value="x" disabled aria-label="a"></lr-input>
        <lr-input id="r" name="b" value="x" readonly aria-label="b"></lr-input>
      </form>
    `)) as HTMLFormElement;
    let submits = 0;
    form.addEventListener('submit', (e) => { e.preventDefault(); submits += 1; });
    await enterOn(form.querySelector('#d') as LyraInput);
    await enterOn(form.querySelector('#r') as LyraInput);
    expect(submits).to.equal(0);
  });

  it('never submits on an IME composition Enter, nor when the keydown was already defaultPrevented', async () => {
    const form = (await fixture(html`
      <form><lr-input name="q" value="hi" aria-label="Query"></lr-input></form>
    `)) as HTMLFormElement;
    const el = form.querySelector('lr-input') as LyraInput;
    let submits = 0;
    form.addEventListener('submit', (e) => { e.preventDefault(); submits += 1; });
    await enterOn(el, { isComposing: true });
    expect(submits).to.equal(0);

    // Capture on the host runs before the internal input's own listener.
    const veto = (e: Event): void => e.preventDefault();
    el.addEventListener('keydown', veto, true);
    await enterOn(el);
    el.removeEventListener('keydown', veto, true);
    expect(submits).to.equal(0);

    await enterOn(el);
    expect(submits).to.equal(1);
  });

  it('submits through an lr-button submitter, which requestSubmit() itself would reject', async () => {
    const form = (await fixture(html`
      <form>
        <lr-input name="q" value="hi" aria-label="Query"></lr-input>
        <lr-button id="go" type="submit" name="action" value="save">Go</lr-button>
      </form>
    `)) as HTMLFormElement;
    let submits = 0;
    let submitterName = '';
    form.addEventListener('submit', (e) => {
      e.preventDefault();
      submits += 1;
      // lr-button routes its own submission through a transient named native submitter, so the
      // name proves the button was activated rather than the form being submitted behind it.
      submitterName = ((e as SubmitEvent).submitter as HTMLButtonElement | null)?.name ?? '';
    });
    await enterOn(form.querySelector('lr-input') as LyraInput);
    expect(submits).to.equal(1);
    expect(submitterName, 'the lr-button was the submitter').to.equal('action');
  });

  it('names the form\'s default (first) submit button as SubmitEvent.submitter, and submits nothing while it is disabled', async () => {
    const form = (await fixture(html`
      <form>
        <lr-input name="q" value="hi" aria-label="Query"></lr-input>
        <button type="submit" id="go">Go</button>
        <button type="submit" id="other">Other</button>
      </form>
    `)) as HTMLFormElement;
    const submitters: string[] = [];
    form.addEventListener('submit', (e) => {
      e.preventDefault();
      submitters.push(((e as SubmitEvent).submitter as HTMLElement | null)?.id ?? '');
    });
    await enterOn(form.querySelector('lr-input') as LyraInput);
    expect(submitters).to.deep.equal(['go']);
    form.querySelector<HTMLButtonElement>('#go')!.disabled = true;
    await enterOn(form.querySelector('lr-input') as LyraInput);
    expect(submitters, 'a disabled default button blocks Enter rather than handing it to the next button').to
      .deep.equal(['go']);
  });

  it('never submits on a modifier-held Enter', async () => {
    const form = (await fixture(html`
      <form><lr-input name="q" value="hi" aria-label="Query"></lr-input></form>
    `)) as HTMLFormElement;
    const el = form.querySelector('lr-input') as LyraInput;
    let submits = 0;
    form.addEventListener('submit', (e) => { e.preventDefault(); submits += 1; });
    await enterOn(el, { shiftKey: true });
    await enterOn(el, { ctrlKey: true });
    await enterOn(el, { altKey: true });
    await enterOn(el, { metaKey: true });
    expect(submits).to.equal(0);
    await enterOn(el);
    expect(submits, 'a bare Enter still submits').to.equal(1);
  });

  it('leaves a form-less input alone and ignores non-Enter keys', async () => {
    const el = (await fixture(html`<lr-input value="hi" aria-label="Query"></lr-input>`)) as LyraInput;
    await enterOn(el);
    const form = (await fixture(html`
      <form><lr-input name="q" value="hi" aria-label="Query"></lr-input></form>
    `)) as HTMLFormElement;
    let submits = 0;
    form.addEventListener('submit', (e) => { e.preventDefault(); submits += 1; });
    (form.querySelector('lr-input') as LyraInput).shadowRoot!
      .querySelector('input')!
      .dispatchEvent(new KeyboardEvent('keydown', { key: 'a', bubbles: true, composed: true, cancelable: true }));
    expect(submits).to.equal(0);
  });
});

describe('lr-input unset-regression for the 8.0 opt-ins', () => {
  it('renders the committed control row when appearance/pill/password-toggle/without-spin-buttons/autofocus are left alone', async () => {
    const el = (await fixture(html`<lr-input value="abc" aria-label="Name"></lr-input>`)) as LyraInput;
    const wrapper = el.shadowRoot!.querySelector('[part~="input-wrapper"]') as HTMLElement;
    const native = el.shadowRoot!.querySelector('input') as HTMLInputElement;
    expect(el.shadowRoot!.querySelectorAll('[part="password-toggle"]').length).to.equal(0);
    expect(el.shadowRoot!.querySelectorAll('[part="stepper-up"]').length).to.equal(0);
    expect(native.hasAttribute('autofocus')).to.be.false;
    expect(native.hasAttribute('data-without-spin-buttons')).to.be.false;
    const cs = getComputedStyle(wrapper);
    expect(cs.borderTopWidth).to.equal('1px');
    expect(cs.borderRadius).to.equal('8px');
    expect(cs.minBlockSize).to.equal('36px');
    // The control row is the only element between the wrapper and the end adornment, exactly as
    // before renderControls() existed.
    expect(wrapper.querySelectorAll('button').length).to.equal(0);
  });
});

describe('lr-input clear-button spelling parity', () => {
  // Web Awesome spells this `with-clear`, Shoelace `clearable`. Accepting only one of the two
  // makes a mechanical `wa-` -> `lr-` rename drop the clear button with no error at all, which is
  // the exact failure mode the migration table exists to prevent.
  it('renders the clear button for either upstream spelling', async () => {
    for (const markup of [
      html`<lr-input type="search" clearable value="query" aria-label="Search"></lr-input>`,
      html`<lr-input type="search" with-clear value="query" aria-label="Search"></lr-input>`,
    ]) {
      const el = (await fixture(markup)) as LyraInput;
      expect(el.shadowRoot!.querySelector('[part="clear-button"]'), el.outerHTML).to.exist;
    }
  });

  it('leaves the clear button absent when neither spelling is set', async () => {
    const el = (await fixture(
      html`<lr-input type="search" value="query" aria-label="Search"></lr-input>`,
    )) as LyraInput;
    expect((el.shadowRoot!.querySelector('[part="clear-button"]')) == null).to.be.true;
  });
});

describe('lr-input — the shared size ladder', () => {
  const wrapper = (el: LyraInput) =>
    el.shadowRoot!.querySelector('[part~="input-wrapper"]') as HTMLElement;
  const height = (el: LyraInput) => wrapper(el).getBoundingClientRect().height;

  // The same guarantee lr-button makes: a migrating consumer's `size="small"` must land on the
  // `s` tier's geometry exactly, not merely parse.
  it('renders the Web Awesome size spellings at the same geometry as the canonical steps', async () => {
    for (const [alias, step] of [['small', 's'], ['medium', 'm'], ['large', 'l']] as const) {
      const aliasEl = (await fixture(
        html`<lr-input size=${alias} aria-label="Name"></lr-input>`,
      )) as LyraInput;
      const stepEl = (await fixture(
        html`<lr-input size=${step} aria-label="Name"></lr-input>`,
      )) as LyraInput;
      expect(height(aliasEl), `size=${alias} height`).to.equal(height(stepEl));
      const aliasInput = aliasEl.shadowRoot!.querySelector('[part="input"]') as HTMLElement;
      const stepInput = stepEl.shadowRoot!.querySelector('[part="input"]') as HTMLElement;
      expect(getComputedStyle(aliasInput).fontSize, `size=${alias} font-size`).to.equal(
        getComputedStyle(stepInput).fontSize,
      );
      expect(getComputedStyle(aliasInput).paddingTop, `size=${alias} padding-block`).to.equal(
        getComputedStyle(stepInput).paddingTop,
      );
    }
  });

  // The ladder's whole promise: an input and a button of the same tier sit at the same height in
  // a toolbar row. Before 8.0.0 the l and xl tiers overshot their own floor by 2px and 5px.
  it('sits at the shared form-control height at every tier', async () => {
    const expected: Record<string, number> = { '2xs': 20, xs: 24, s: 32, m: 36, l: 40, xl: 56 };
    for (const [size, px] of Object.entries(expected)) {
      const el = (await fixture(html`<lr-input size=${size} aria-label="Name"></lr-input>`)) as LyraInput;
      expect(height(el), `size=${size}`).to.equal(px);
    }
  });
});

describe('lr-input mapped Input parity surface', () => {
  it('supports the remaining mapped native types and title passthrough', async () => {
    for (const type of ['date', 'datetime-local', 'tel', 'url'] as const) {
      const el = (await fixture(html`<lr-input type=${type} title="Edit value"></lr-input>`)) as LyraInput;
      expect(el.type).to.equal(type);
      const native = el.shadowRoot!.querySelector('input') as HTMLInputElement;
      expect(native.type).to.equal(type);
      expect(native.title).to.equal('Edit value');
    }
  });

  it('keeps a boolean autocorrect read while accepting both upstream write vocabularies', async () => {
    const el = (await fixture(html`<lr-input></lr-input>`)) as LyraInput & {
      inputmode: string;
      enterkeyhint: string;
    };
    el.autocorrect = false;
    el.inputmode = 'email';
    el.enterkeyhint = 'done';
    await el.updateComplete;
    const native = el.shadowRoot!.querySelector('input') as HTMLInputElement;
    expect(el.autocorrect).to.equal(false);
    expect(native.getAttribute('autocorrect')).to.equal('off');
    expect(el.inputMode).to.equal('email');
    expect(el.enterKeyHint).to.equal('done');
    el.setAttribute('autocorrect', 'on');
    el.inputMode = 'url';
    el.enterKeyHint = 'go';
    await el.updateComplete;
    expect(el.autocorrect).to.equal(true);
    expect(native.getAttribute('autocorrect')).to.equal('on');
    expect(el.inputmode).to.equal('url');
    expect(el.enterkeyhint).to.equal('go');

    el.inputmode = null as unknown as string;
    el.enterkeyhint = null as unknown as string;
    await el.updateComplete;
    expect(el.inputMode).to.equal('');
    expect(el.enterKeyHint).to.equal('');

    const shoelaceWrite = el as unknown as { autocorrect: boolean | 'off' | 'on' };
    shoelaceWrite.autocorrect = 'off';
    await el.updateComplete;
    expect(el.autocorrect).to.equal(false);
    expect(native.getAttribute('autocorrect')).to.equal('off');
    shoelaceWrite.autocorrect = 'on';
    await el.updateComplete;
    expect(el.autocorrect).to.equal(true);
    expect(native.getAttribute('autocorrect')).to.equal('on');

    el.removeAttribute('autocorrect');
    await el.updateComplete;
    expect(el.autocorrect, 'attribute removal restores the true default').to.equal(true);
    expect(native.hasAttribute('autocorrect'), 'the native control resumes its browser default').to.equal(false);
  });

  it('accepts filled/no-spin-buttons and prefix/suffix/help-text aliases', async () => {
    const el = (await fixture(html`
      <lr-input filled no-spin-buttons help-text="Alias hint" type="number" with-label>
        <span slot="prefix">P</span><span slot="suffix">S</span>
      </lr-input>
    `)) as LyraInput & { filled: boolean; noSpinButtons: boolean; helpText: string; withLabel: boolean };
    const native = el.shadowRoot!.querySelector('input') as HTMLInputElement;
    expect(el.filled).to.be.true;
    expect(el.noSpinButtons).to.be.true;
    expect(native.hasAttribute('data-without-spin-buttons')).to.be.true;
    const prefix = el.shadowRoot!.querySelector('slot[part="prefix"]') as HTMLSlotElement;
    const suffix = el.shadowRoot!.querySelector('slot[part="suffix"]') as HTMLSlotElement;
    expect(prefix.assignedElements()[0]?.textContent).to.equal('P');
    expect(suffix.assignedElements()[0]?.textContent).to.equal('S');
    expect(el.shadowRoot!.querySelector('[part~="form-control-help-text"]')).to.exist;
    expect(el.shadowRoot!.querySelector('[part~="hint"]')?.textContent).to.contain('Alias hint');
    expect((el.shadowRoot!.querySelector('[part~="label"]') as HTMLElement).hidden).to.be.false;
  });

  it('exports mapped icon slots and nested part aliases', async () => {
    const el = (await fixture(html`
      <lr-input type="password" password-toggle value="secret" clearable>
        <span slot="show-password-icon">show</span>
        <span slot="hide-password-icon">hide</span>
        <span slot="clear-icon">clear</span>
      </lr-input>
    `)) as LyraInput;
    const toggle = el.shadowRoot!.querySelector('[part~="password-toggle-button"]') as HTMLButtonElement;
    const show = toggle.querySelector('slot[name="show-password-icon"]') as HTMLSlotElement;
    expect(show.assignedElements()[0]?.textContent).to.equal('show');
    expect(el.shadowRoot!.querySelector('[part~="form-control-input"]')).to.exist;
    toggle.click();
    await el.updateComplete;
    const hide = toggle.querySelector('slot[name="hide-password-icon"]') as HTMLSlotElement;
    expect(hide.assignedElements()[0]?.textContent).to.equal('hide');

    el.type = 'text';
    await el.updateComplete;
    const clear = el.shadowRoot!.querySelector('slot[name="clear-icon"]') as HTMLSlotElement;
    expect(clear.assignedElements()[0]?.textContent).to.equal('clear');
  });

  it('exposes native valueAsDate/valueAsNumber without emitting edit events', async () => {
    const el = (await fixture(html`<lr-input type="date"></lr-input>`)) as LyraInput & {
      valueAsDate: Date | null;
      valueAsNumber: number;
    };
    let edits = 0;
    el.addEventListener('input', () => { edits += 1; });
    el.valueAsNumber = Date.UTC(2024, 0, 2);
    expect(el.value).to.equal('2024-01-02');
    expect(el.valueAsDate?.toISOString().slice(0, 10)).to.equal('2024-01-02');
    expect(edits).to.equal(0);
  });

  it('accepts default-value as a reset alias and reflects the blank custom state', async () => {
    const form = await fixture<HTMLFormElement>(html`
      <form><lr-input name="q" default-value="seed"></lr-input></form>
    `);
    const el = form.querySelector('lr-input') as LyraInput;
    await el.updateComplete;
    expect(el.defaultValue).to.equal('seed');
    expect(el.value).to.equal('seed');
    expect(el.matches(':state(blank)')).to.be.false;
    el.value = '';
    await el.updateComplete;
    expect(el.matches(':state(blank)')).to.be.true;
    form.reset();
    await el.updateComplete;
    expect(el.value).to.equal('seed');

    el.removeAttribute('default-value');
    await el.updateComplete;
    expect(el.defaultValue).to.equal('');
  });

  it('reflects canonical with-clear while keeping clearable synced without reflecting both', async () => {
    const el = await fixture<LyraInput>(html`<lr-input label="Search" value="abc"></lr-input>`);
    expect([el.withClear, el.clearable, el.hasAttribute('with-clear'), el.hasAttribute('clearable')]).to.deep.equal([
      false, false, false, false,
    ]);

    el.clearable = true;
    await el.updateComplete;
    expect([el.withClear, el.clearable, el.hasAttribute('with-clear'), el.hasAttribute('clearable')]).to.deep.equal([
      true, true, true, false,
    ]);
    expect(el.shadowRoot!.querySelector('[part="clear-button"]') !== null).to.equal(true);

    el.withClear = false;
    await el.updateComplete;
    expect([el.withClear, el.clearable, el.hasAttribute('with-clear'), el.hasAttribute('clearable')]).to.deep.equal([
      false, false, false, false,
    ]);
    expect(el.shadowRoot!.querySelector('[part="clear-button"]') === null).to.equal(true);

    const fromAttr = await fixture<LyraInput>(html`<lr-input label="Search" clearable value="abc"></lr-input>`);
    expect([fromAttr.withClear, fromAttr.clearable, fromAttr.hasAttribute('with-clear')]).to.deep.equal([true, true, true]);
    fromAttr.removeAttribute('clearable');
    await fromAttr.updateComplete;
    expect([fromAttr.withClear, fromAttr.clearable, fromAttr.hasAttribute('with-clear')]).to.deep.equal([false, false, false]);
  });
});

const matchShadowHostTag = 'lr-input-match-shadow-host-fixture';

if (!customElements.get(matchShadowHostTag)) {
  customElements.define(
    matchShadowHostTag,
    class extends HTMLElement {
      connectedCallback(): void {
        this.attachShadow({ mode: 'open' }).innerHTML =
          '<lr-input id="nested-password" value="secret-nested"></lr-input>';
      }
    },
  );
}

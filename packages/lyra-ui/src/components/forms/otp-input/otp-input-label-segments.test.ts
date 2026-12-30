import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import { assertNativeFocusBlurPair } from '../../../../test/contracts/native-focus-blur.js';
import { aTimeout, fixture, expect, html, oneEvent, waitUntil } from '@open-wc/testing';
import '../../lr-otp-input.js';
import '../../lr-input.js';
import '../../lr-button.js';
import type { LyraOtpInput } from './otp-input.class.js';
import { controlOf, segmentsOf, requiredItem, partOf, key, type } from '../../../../test/otp-input-fixtures.js';
import { segmentOf, activeIndexOf, maskGlyphOf } from '../../../../test/otp-input-fixtures.js';

it('sanitizes a pristine declarative default while preserving dirty/default reset semantics', async () => {
  const form = await fixture<HTMLFormElement>(html`
    <form>
      <lr-otp-input name="code" label="Code" length="4" value="a1b2c345"></lr-otp-input>
    </form>
  `);
  const el = form.querySelector('lr-otp-input') as LyraOtpInput;
  expect(el.value).to.equal('1234');
  expect(new FormData(form).get('code')).to.equal('1234');

  await type(el, '9876');
  el.setAttribute('value', 'x5y6z789');
  await el.updateComplete;
  expect(el.value, 'a dirty live value is not overwritten by a changed default').to.equal('9876');

  form.reset();
  await el.updateComplete;
  expect(el.value, 'reset restores the sanitized current default').to.equal('5678');
  expect(controlOf(el).value).to.equal('5678');
});

it('sanitizes a defaultValue assignment into the live value while the control is pristine', async () => {
  const el = await fixture<LyraOtpInput>(html` <lr-otp-input label="Code" length="4"></lr-otp-input> `);

  el.defaultValue = 'a1b2c345';

  expect(el.defaultValue).to.equal('a1b2c345');
  expect(el.value).to.equal('1234');
  await el.updateComplete;
  expect(controlOf(el).value).to.equal('1234');
});

it('emits lr-complete on an incomplete-to-complete input transition', async () => {
  const el = await fixture<LyraOtpInput>(html`<lr-otp-input label="Code" length="3"></lr-otp-input>`);
  const complete = oneEvent(el, 'lr-complete');
  await type(el, '123');
  const event = await complete;
  expect(event.detail.value).to.equal('123');
  expect(event.cancelable).to.be.true;
  expect(event.bubbles && event.composed).to.be.true;
});

it('clear() empties the value with input, change, then lr-clear, and leaves focus alone', async () => {
  const el = await fixture<LyraOtpInput>(html` <lr-otp-input label="Code" length="4" value="1234"></lr-otp-input> `);
  const order: string[] = [];
  let clearEvent: Event | undefined;
  for (const type of ['input', 'change', 'lr-clear']) {
    el.addEventListener(type, (event) => {
      order.push(type);
      if (type === 'lr-clear') clearEvent = event;
    });
  }
  el.clear();
  await el.updateComplete;
  expect(el.value).to.equal('');
  expect(controlOf(el).value).to.equal('');
  expect(order).to.deep.equal(['input', 'change', 'lr-clear']);
  expect(el.shadowRoot!.activeElement === null, 'focus is not moved into the field').to.equal(true);
  expect(clearEvent!.bubbles && clearEvent!.composed).to.be.true;
  expect(clearEvent!.cancelable).to.be.false;
  el.clear();
  expect(order, 'a blank field has nothing to clear').to.have.lengthOf(3);
});

it('preserves the empty cell and next digit when a controlled field echoes each edit', async () => {
  const el = await fixture<LyraOtpInput>(html`<lr-otp-input label="Code" length="4" value="1234"></lr-otp-input>`);
  const changes: string[] = [];
  el.addEventListener('lr-input', event => { el.value = event.detail.value; });
  el.addEventListener('lr-change', event => changes.push(event.detail.value));
  await focusByKeyboard(controlOf(el));
  el.setSelectionRange(1, 1);
  key(el, 'Delete');
  await el.updateComplete;
  expect(segmentsOf(el).map(cell => cell.textContent)).to.deep.equal(['1', '', '3', '4']);
  expect(activeIndexOf(el)).to.equal(1);
  key(el, '9');
  controlOf(el).blur();
  expect(changes).to.deep.equal(['1934']);
});

for (const reentrant of [false, true]) {
  for (const action of ['clear', 'restore', 'assignment', 'range'] as const) {
    it(`retires an uncommitted key edit on ${action} ${reentrant ? 'from the input listener' : 'before blur'}`, async () => {
      const el = await fixture<LyraOtpInput>(html`<lr-otp-input label="Code"></lr-otp-input>`);
      await focusByKeyboard(controlOf(el));
      let nativeChanges = 0;
      const changes: string[] = [];
      el.addEventListener('change', () => { nativeChanges++; });
      el.addEventListener('lr-change', event => changes.push(event.detail.value));
      const replace = () => {
        if (action === 'clear') el.clear();
        else if (action === 'assignment') el.value = '456';
        else if (action === 'range') el.setRangeText('456', 0, 1);
        else el.formStateRestoreCallback('456', 'restore');
      };

      if (reentrant) el.addEventListener('lr-input', replace, { once: true });
      key(el, '1');
      if (!reentrant) replace();
      await el.updateComplete;
      controlOf(el).blur();
      expect(el.value).to.equal(action === 'clear' ? '' : '456');
      expect(changes).to.deep.equal(action === 'clear' ? [''] : []);
      expect(nativeChanges).to.equal(changes.length);

      await focusByKeyboard(controlOf(el));
      el.setSelectionRange(el.value.length, el.value.length);
      key(el, '7');
      controlOf(el).blur();
      expect(changes.at(-1)).to.equal(action === 'clear' ? '7' : '4567');
      expect(nativeChanges).to.equal(action === 'clear' ? 2 : 1);
    });
  }
}

it('does not emit lr-clear when user editing clears the last entered character', async () => {
  const el = await fixture<LyraOtpInput>(html`<lr-otp-input label="Code"></lr-otp-input>`);
  await type(el, '1');
  let clears = 0;
  el.addEventListener('lr-clear', () => clears++);
  await type(el, '');
  expect(el.value).to.equal('');
  expect(clears).to.equal(0);
});

it('autosubmits only after the cancelable completion event and honors preventDefault()', async () => {
  const form = await fixture<HTMLFormElement>(html`
    <form>
      <lr-otp-input name="code" label="Code" length="3" autosubmit></lr-otp-input>
    </form>
  `);
  const el = form.querySelector('lr-otp-input') as LyraOtpInput;
  const order: string[] = [];
  el.addEventListener('lr-complete', () => order.push('complete'));
  form.addEventListener('submit', (event) => {
    event.preventDefault();
    order.push('submit');
  });

  await type(el, '123');
  await aTimeout(0);
  expect(order).to.deep.equal(['complete', 'submit']);

  el.clear();
  order.length = 0;
  el.addEventListener('lr-complete', (event) => event.preventDefault(), { once: true });
  await type(el, '456');
  await aTimeout(0);
  expect(order).to.deep.equal(['complete']);
});

it('does not let one completion task submit a synchronously replaced full code', async () => {
  const form = await fixture<HTMLFormElement>(html`
    <form>
      <lr-otp-input name="code" label="Code" length="3" autosubmit></lr-otp-input>
    </form>
  `);
  const el = form.querySelector('lr-otp-input') as LyraOtpInput;
  const submittedCodes: string[] = [];
  form.addEventListener('submit', (event) => {
    event.preventDefault();
    submittedCodes.push(String(new FormData(form).get('code')));
  });
  el.addEventListener('lr-complete', () => {
    el.value = '456';
  }, { once: true });

  await type(el, '123');
  await aTimeout(0);

  expect(el.value).to.equal('456');
  expect(submittedCodes).to.deep.equal([]);
});

it('retires a queued autosubmit across default, reset, and state-restore mutations', async () => {
  const cases: Array<{
    name: string;
    mutate(el: LyraOtpInput, form: HTMLFormElement): void;
  }> = [
    { name: 'default write', mutate: (el) => { el.defaultValue = '456'; } },
    {
      name: 'form reset',
      mutate: (el, form) => {
        el.defaultValue = '456';
        form.reset();
      },
    },
    { name: 'state restore', mutate: (el) => { el.formStateRestoreCallback('456', 'restore'); } },
  ];

  for (const testCase of cases) {
    const form = await fixture<HTMLFormElement>(html`
      <form>
        <lr-otp-input name="code" label="Code" length="3" autosubmit></lr-otp-input>
      </form>
    `);
    const el = form.querySelector('lr-otp-input') as LyraOtpInput;
    let submits = 0;
    form.addEventListener('submit', (event) => {
      event.preventDefault();
      submits += 1;
    });
    el.addEventListener('lr-complete', () => testCase.mutate(el, form), { once: true });

    await type(el, '123');
    await aTimeout(0);

    expect(submits, testCase.name).to.equal(0);
  }
});

it('does not submit on completion while autosubmit is unset', async () => {
  const form = await fixture<HTMLFormElement>(html`
    <form><lr-otp-input name="code" label="Code" length="3"></lr-otp-input></form>
  `);
  const el = form.querySelector('lr-otp-input') as LyraOtpInput;
  let submits = 0;
  form.addEventListener('submit', (event) => {
    event.preventDefault();
    submits += 1;
  });
  await type(el, '123');
  await aTimeout(0);
  expect(submits).to.equal(0);
});

it('relays exactly one non-composing native InputEvent with its editing payload from the real input', async () => {
  const wrapper = await fixture<HTMLElement>(html` <div><lr-otp-input label="Code" length="4"></lr-otp-input></div> `);
  const el = wrapper.querySelector('lr-otp-input') as LyraOtpInput;
  const control = controlOf(el);
  const events: InputEvent[] = [];
  wrapper.addEventListener('input', (event) => events.push(event as InputEvent));

  control.value = '7';
  control.dispatchEvent(
    new InputEvent('input', {
      bubbles: true,
      composed: true,
      data: '7',
      inputType: 'insertText',
      isComposing: false,
    })
  );

  expect(events).to.have.lengthOf(1);
  const event = requiredItem(events, 0, 'relayed input event');
  expect(event instanceof InputEvent).to.be.true;
  expect(event.target === el && event.bubbles && event.composed).to.be.true;
  expect(event.data).to.equal('7');
  expect(event.inputType).to.equal('insertText');
  expect(event.isComposing).to.be.false;
});

it('relays exactly one host-target native non-cancelable change event', async () => {
  const wrapper = await fixture<HTMLElement>(html` <div><lr-otp-input label="Code" length="4"></lr-otp-input></div> `);
  const el = wrapper.querySelector('lr-otp-input') as LyraOtpInput;
  const events: Event[] = [];
  wrapper.addEventListener('change', (event) => events.push(event));

  controlOf(el).dispatchEvent(new Event('change', { bubbles: true, composed: true }));

  expect(events).to.have.lengthOf(1);
  const event = requiredItem(events, 0, 'relayed change event');
  expect(event instanceof Event).to.be.true;
  expect(event.target === el).to.equal(true);
  expect(event.bubbles && event.composed).to.be.true;
  expect(event.cancelable).to.be.false;
});

it('does not emit lr-complete while the code is short', async () => {
  const el = await fixture<LyraOtpInput>(html`<lr-otp-input label="Code" length="3"></lr-otp-input>`);
  let fired = false;
  el.addEventListener('lr-complete', () => {
    fired = true;
  });
  await type(el, '12');
  expect(fired).to.equal(false);
});

it('submits its value through an ancestor form under its name', async () => {
  const form = await fixture<HTMLFormElement>(html`
    <form><lr-otp-input name="code" label="Code" length="4"></lr-otp-input></form>
  `);
  const el = form.querySelector('lr-otp-input') as LyraOtpInput;
  await type(el, '1234');
  expect(new FormData(form).get('code')).to.equal('1234');
});

it('reports a partial code as invalid and a full one as valid', async () => {
  const el = await fixture<LyraOtpInput>(html`<lr-otp-input label="Code" length="4"></lr-otp-input>`);
  await type(el, '12');
  expect(el.validity.valid).to.equal(false);
  await type(el, '1234');
  expect(el.validity.valid).to.equal(true);
});

it('reports valueMissing only when required and empty', async () => {
  const el = await fixture<LyraOtpInput>(html`<lr-otp-input label="Code" length="4" required></lr-otp-input>`);
  expect(el.validity.valueMissing).to.equal(true);
  await type(el, '1234');
  expect(el.validity.valid).to.equal(true);
});

it('restores the attribute value on form reset', async () => {
  const form = await fixture<HTMLFormElement>(html`
    <form><lr-otp-input name="code" label="Code" length="4" value="1111"></lr-otp-input></form>
  `);
  const el = form.querySelector('lr-otp-input') as LyraOtpInput;
  await type(el, '2222');
  expect(el.value).to.equal('2222');
  form.reset();
  await el.updateComplete;
  expect(el.value).to.equal('1111');
});

it('returns intrinsic invalid rendering to pristine on form reset', async () => {
  const form = await fixture<HTMLFormElement>(html`
    <form><lr-otp-input name="code" label="Code" length="4" required></lr-otp-input></form>
  `);
  const el = form.querySelector('lr-otp-input') as LyraOtpInput;
  await type(el, '1');
  expect(controlOf(el).getAttribute('aria-invalid')).to.equal('true');
  expect(segmentsOf(el).some((segment) => segment.getAttribute('part')!.split(/\s+/).includes('invalid'))).to.equal(
    true
  );

  form.reset();
  await el.updateComplete;

  expect(el.value).to.equal('');
  expect(el.validity.valueMissing).to.equal(true);
  expect(controlOf(el).getAttribute('aria-invalid')).to.equal('false');
  expect(segmentsOf(el).some((segment) => segment.getAttribute('part')!.split(/\s+/).includes('invalid'))).to.equal(
    false
  );
});

it('sanitizes browser-restored state without emitting editing events', async () => {
  const el = await fixture<LyraOtpInput>(html` <lr-otp-input label="Code" length="4"></lr-otp-input> `);
  const events: string[] = [];
  el.addEventListener('input', () => events.push('input'));
  el.addEventListener('change', () => events.push('change'));

  el.formStateRestoreCallback('a1b2c345', 'restore');

  expect(el.value).to.equal('1234');
  expect(events).to.deep.equal([]);
});

it('masks the displayed characters without changing the value', async () => {
  const el = await fixture<LyraOtpInput>(html`<lr-otp-input label="PIN" length="4" mask></lr-otp-input>`);
  await type(el, '1234');
  expect(el.value).to.equal('1234');
  const filled = segmentsOf(el);
  const first = requiredItem(filled, 0, 'first filled segment');
  expect(first.textContent).to.equal('');
  expect(first.getAttribute('part')!.split(/\s+/)).to.include('masked');
});

it('renders the mask glyph in empty segments when with-mask is set on its own', async () => {
  const el = await fixture<LyraOtpInput>(html`<lr-otp-input label="PIN" length="4" with-mask></lr-otp-input>`);
  const first = segmentOf(el);
  expect(first.getAttribute('part')!.split(/\s+/)).to.include('placeholder-mask');
  // Rendered result, not stylesheet text: an empty segment must actually paint the glyph, so the
  // field reads as a fixed-length code before any entry.
  expect(maskGlyphOf(first), 'empty segment under with-mask').to.equal('•');
  // The real value stays empty -- the glyph is generated content on an aria-hidden box, so it
  // can never be read back as part of the field's value.
  expect(el.value).to.equal('');
  expect(first.textContent).to.equal('');
  expect(controlOf(el).value).to.equal('');
  await expect(el).to.be.accessible();
});

it('keeps entered characters visible when with-mask is set without mask', async () => {
  const el = await fixture<LyraOtpInput>(html`<lr-otp-input label="PIN" length="4" with-mask></lr-otp-input>`);
  await type(el, '12');
  const segments = segmentsOf(el);
  const first = requiredItem(segments, 0, 'first visible segment');
  const third = requiredItem(segments, 2, 'third visible segment');
  expect(first.textContent).to.equal('1');
  expect(maskGlyphOf(first), 'filled segment').to.equal('');
  expect(maskGlyphOf(third), 'empty segment').to.equal('•');
});

it('keeps empty segments blank when with-mask is not set', async () => {
  const el = await fixture<LyraOtpInput>(html`<lr-otp-input label="PIN" length="4" mask></lr-otp-input>`);
  const first = segmentOf(el);
  expect(first.getAttribute('part')!.split(/\s+/)).to.not.include('placeholder-mask');
  expect(maskGlyphOf(first), 'empty segment without with-mask').to.equal('');
});

it('paints the mask glyph on filled segments too', async () => {
  const el = await fixture<LyraOtpInput>(html`<lr-otp-input label="PIN" length="4" mask with-mask></lr-otp-input>`);
  await type(el, '12');
  const segments = segmentsOf(el);
  expect(maskGlyphOf(requiredItem(segments, 0, 'first masked segment')), 'filled segment').to.equal('•');
  expect(maskGlyphOf(requiredItem(segments, 2, 'third masked segment')), 'still-empty segment').to.equal('•');
});

it('honours a custom mask glyph on both filled and empty segments', async () => {
  const el = await fixture<LyraOtpInput>(html`
    <lr-otp-input label="PIN" length="4" mask with-mask style="--lr-otp-input-mask-char: '*'"></lr-otp-input>
  `);
  await type(el, '1');
  const segments = segmentsOf(el);
  expect(maskGlyphOf(requiredItem(segments, 0, 'first custom-mask segment')), 'filled segment').to.equal('*');
  expect(maskGlyphOf(requiredItem(segments, 1, 'second custom-mask segment')), 'empty segment').to.equal('*');
});

it('dims the segments and disables the control inside a disabled fieldset', async () => {
  const form = await fixture<HTMLFormElement>(html`
    <form>
      <fieldset disabled><lr-otp-input name="code" label="Code" length="4"></lr-otp-input></fieldset>
    </form>
  `);
  const el = form.querySelector('lr-otp-input') as LyraOtpInput;
  await el.updateComplete;
  // A fieldset never mutates the control's own `disabled`, exactly like a native <input>.
  expect(el.disabled, 'own disabled property').to.equal(false);
  expect(el.effectiveDisabled, 'effective disabled state').to.equal(true);
  expect(controlOf(el).disabled, 'the real input').to.equal(true);
  let delegatedCalls = 0;
  controlOf(el).click = () => {
    delegatedCalls += 1;
  };
  controlOf(el).focus = () => {
    delegatedCalls += 1;
  };
  el.click();
  el.focus();
  expect(delegatedCalls, 'fieldset disablement gates host click/focus delegation').to.equal(0);
  const first = segmentOf(el);
  expect(Number(getComputedStyle(first).opacity), 'segment opacity').to.be.lessThan(1);
  expect(getComputedStyle(controlOf(el)).cursor, 'control cursor').to.equal('not-allowed');
});

it('dims the segments for its own disabled attribute too', async () => {
  const el = await fixture<LyraOtpInput>(html`<lr-otp-input label="Code" length="4" disabled></lr-otp-input>`);
  expect(controlOf(el).disabled).to.equal(true);
  expect(Number(getComputedStyle(segmentOf(el)).opacity), 'segment opacity').to.be.lessThan(1);
  expect(getComputedStyle(controlOf(el)).cursor, 'control cursor').to.equal('not-allowed');
});

it('marks the next segment active only while focused', async () => {
  const el = await fixture<LyraOtpInput>(html`<lr-otp-input label="Code" length="4"></lr-otp-input>`);
  await type(el, '12');
  expect(segmentsOf(el).some((s) => s.getAttribute('part')!.includes('active'))).to.equal(false);
  controlOf(el).focus();
  await el.updateComplete;
  const active = segmentsOf(el).findIndex((s) => s.getAttribute('part')!.includes('active'));
  expect(active).to.equal(2);
});

it('shows a visible focus indicator while readonly', async () => {
  const el = await fixture<LyraOtpInput>(html`
    <lr-otp-input data-lr-theme-scope readonly value="1234" label="Code" style="--lr-transition-fast: 0s"></lr-otp-input>
  `);
  const segments = segmentsOf(el);
  for (const segment of segments) segment.style.transition = 'none';
  const unfocusedShadows = segments.map((segment) => getComputedStyle(segment).boxShadow);

  el.focus();
  await waitUntil(
    () => el.shadowRoot!.activeElement === controlOf(el),
    'the readonly native control did not receive focus',
  );
  await waitUntil(() => activeIndexOf(el) >= 0, 'no visible segment reflected readonly focus');

  const activeIndex = activeIndexOf(el);
  const activeSegment = requiredItem(segments, activeIndex, 'active readonly segment');
  const activeStyle = getComputedStyle(activeSegment);
  expect(activeStyle.boxShadow).to.not.equal(unfocusedShadows[activeIndex]);
  expect(activeStyle.boxShadow).to.not.equal('none');
});

it('relays one native focus/blur pair from the real input, and never lr-focus/lr-blur', async () => {
  const wrapper = await fixture<HTMLElement>(html` <div><lr-otp-input label="Code" length="4"></lr-otp-input></div> `);
  const el = wrapper.querySelector('lr-otp-input') as LyraOtpInput;
  const nativeEvents: FocusEvent[] = [];
  const aliases: string[] = [];
  wrapper.addEventListener('focus', (event) => nativeEvents.push(event as FocusEvent));
  wrapper.addEventListener('blur', (event) => nativeEvents.push(event as FocusEvent));
  wrapper.addEventListener('lr-focus', () => aliases.push('lr-focus'));
  wrapper.addEventListener('lr-blur', () => aliases.push('lr-blur'));

  el.focus();
  el.blur();

  assertNativeFocusBlurPair(el, nativeEvents, aliases);
});

it('does not mark touched from a blur caused by the control itself becoming disabled', async () => {
  // Disabling a focused native control blurs it as plain platform
  // behaviour, not a real user interaction — that forced blur must not flip `touched`.
  const el = await fixture<LyraOtpInput>(html`<lr-otp-input label="Code" length="4"></lr-otp-input>`);
  controlOf(el).focus();
  await el.updateComplete;
  expect(el.shadowRoot!.activeElement === controlOf(el), 'precondition: the real input is focused').to.equal(true);

  el.disabled = true;
  await el.updateComplete;

  expect(
    (el as unknown as { touched: boolean }).touched,
    'a platform-forced blur from becoming disabled must not count as user interaction'
  ).to.equal(false);
});

it('still marks touched from a real blur while enabled', async () => {
  const el = await fixture<LyraOtpInput>(html`<lr-otp-input label="Code" length="4"></lr-otp-input>`);
  controlOf(el).focus();
  await el.updateComplete;

  controlOf(el).blur();
  await el.updateComplete;

  expect((el as unknown as { touched: boolean }).touched).to.equal(true);
});

it('select() forwards to the real input and selects the complete code', async () => {
  const el = await fixture<LyraOtpInput>(html` <lr-otp-input label="Code" length="4" value="1234"></lr-otp-input> `);
  el.select();
  expect(controlOf(el).selectionStart).to.equal(0);
  expect(controlOf(el).selectionEnd).to.equal(4);
});

it('exposes form-control part aliases and paints the required marker on a populated label', async () => {
  const el = await fixture<LyraOtpInput>(html` <lr-otp-input label="Code" required></lr-otp-input> `);
  const base = partOf(el, 'base');
  const label = partOf(el, 'label');
  expect(base.getAttribute('part')!.split(/\s+/)).to.include.members(['base', 'form-control']);
  expect(label.getAttribute('part')!.split(/\s+/)).to.include.members(['label', 'form-control-label']);
  expect(getComputedStyle(label, '::after').content).to.contain('*');
});

it('renders label, hint and error text before their slotted content, like every sibling field', async () => {
  const el = await fixture<LyraOtpInput>(html`
    <lr-otp-input label="Attribute label" hint="Attribute hint" error-text="Attribute error">
      <span slot="label">Slot label</span>
      <span slot="hint">Slot hint</span>
      <span slot="error">Slot error</span>
    </lr-otp-input>
  `);
  await aTimeout(0);
  await el.updateComplete;

  for (const [name, text] of [['label', 'Attribute label'], ['hint', 'Attribute hint'], ['error', 'Attribute error']]) {
    const part = partOf(el, name!);
    const slot = part.querySelector('slot') as HTMLSlotElement;
    expect(part.textContent!.trim(), `${name} text`).to.equal(text);
    expect(slot.hidden, `${name} slot is rendered too`).to.equal(false);
    expect(requiredItem(slot.assignedElements(), 0, `assigned ${name} element`).textContent).to.equal(`Slot ${name}`);
  }
  const label = partOf(el, 'label');
  expect(controlOf(el).getAttribute('aria-labelledby')).to.equal(label.id);
  expect(controlOf(el).getAttribute('aria-describedby')!.split(/\s+/)).to.deep.equal([
    partOf(el, 'error').id,
    partOf(el, 'hint').id,
  ]);
  expect(controlOf(el).getAttribute('aria-invalid')).to.equal('true');
  await expect(el).to.be.accessible();
});

it('uses populated label, hint, and error slots as the accessible chrome when attributes are empty', async () => {
  const el = await fixture<LyraOtpInput>(html`
    <lr-otp-input>
      <span slot="label">Slot label</span>
      <span slot="hint">Slot hint</span>
      <span slot="error">Slot error</span>
    </lr-otp-input>
  `);
  await aTimeout(0);
  await el.updateComplete;

  for (const name of ['label', 'hint', 'error']) {
    const part = partOf(el, name);
    const slot = part.querySelector('slot') as HTMLSlotElement;
    expect(slot.hidden, `${name} slot is rendered`).to.equal(false);
    expect(requiredItem(slot.assignedElements(), 0, `assigned ${name} element`).textContent).to.equal(`Slot ${name}`);
  }
  expect(controlOf(el).hasAttribute('aria-label')).to.equal(false);
  expect(controlOf(el).getAttribute('aria-labelledby')).to.equal(partOf(el, 'label').id);
  expect(controlOf(el).getAttribute('aria-invalid')).to.equal('true');
  await expect(el).to.be.accessible();
});

it('renders explicit errorText and its ARIA state immediately without faking intrinsic interaction', async () => {
  const el = await fixture<LyraOtpInput>(html`
    <lr-otp-input label="Code" error-text="That code is unavailable."></lr-otp-input>
  `);
  const error = partOf(el, 'error');
  expect(error.hidden).to.equal(false);
  expect(error.textContent!.trim()).to.equal('That code is unavailable.');
  expect(controlOf(el).getAttribute('aria-describedby')!.split(/\s+/)).to.include(error.id);
  expect(controlOf(el).getAttribute('aria-invalid')).to.equal('true');
  expect(segmentsOf(el).some((segment) => segment.getAttribute('part')!.split(/\s+/).includes('invalid'))).to.equal(
    false
  );
});

it('renders the English fallback label with no locale registered', async () => {
  const el = await fixture<LyraOtpInput>(html`<lr-otp-input></lr-otp-input>`);
  expect(controlOf(el).getAttribute('aria-label')).to.equal('Verification code');
});

it('lets a strings override reach the DOM', async () => {
  const el = await fixture<LyraOtpInput>(html`<lr-otp-input></lr-otp-input>`);
  el.strings = { otpInputLabel: 'Code de vérification' };
  await el.updateComplete;
  expect(controlOf(el).getAttribute('aria-label')).to.equal('Code de vérification');
});

it('prefers a host aria-label over the computed name', async () => {
  const el = await fixture<LyraOtpInput>(html`<lr-otp-input label="Code" aria-label="Two-factor code"></lr-otp-input>`);
  expect(controlOf(el).getAttribute('aria-label')).to.equal('Two-factor code');
});

it('is not editable while readonly but still submits', async () => {
  const form = await fixture<HTMLFormElement>(html`
    <form><lr-otp-input name="code" label="Code" length="4" value="4321" readonly></lr-otp-input></form>
  `);
  const el = form.querySelector('lr-otp-input') as LyraOtpInput;
  expect(controlOf(el).readOnly).to.equal(true);
  expect(new FormData(form).get('code')).to.equal('4321');
});

it('suspends intrinsic required/completeness validity while readonly and restores it when editable', async () => {
  const el = await fixture<LyraOtpInput>(html` <lr-otp-input label="Code" length="4" required></lr-otp-input> `);
  await type(el, '12');
  expect(el.validity.tooShort).to.equal(true);

  el.readonly = true;
  await el.updateComplete;
  expect(el.validity.valid).to.equal(true);

  el.readonly = false;
  await el.updateComplete;
  expect(el.validity.tooShort).to.equal(true);

  el.value = '';
  el.readonly = true;
  await el.updateComplete;
  expect(el.validity.valid).to.equal(true);
  el.readonly = false;
  await el.updateComplete;
  expect(el.validity.valueMissing).to.equal(true);
});

it('exposes the real input and validation target as public readonly views', async () => {
  const disconnected = document.createElement('lr-otp-input') as LyraOtpInput;
  expect(disconnected.input === null).to.equal(true);
  expect(disconnected.validationTarget === null).to.equal(true);

  const el = await fixture<LyraOtpInput>(html`<lr-otp-input label="Code"></lr-otp-input>`);
  expect(el.input === controlOf(el)).to.equal(true);
  expect(el.validationTarget === controlOf(el)).to.equal(true);
});

it('publishes the family-wide :state(blank) next to its --blank and --filled states', async () => {
  const el = await fixture<LyraOtpInput>(html`<lr-otp-input label="Code" length="2"></lr-otp-input>`);
  const states = () => ['blank', '--blank', '--filled'].map((name) => el.matches(`:state(${name})`));
  expect(states(), 'empty').to.deep.equal([true, true, false]);
  await type(el, '12');
  await el.updateComplete;
  expect(states(), 'filled').to.deep.equal([false, false, true]);
});

it('fades the segment row edge only while it overflows', async () => {
  const mask = (el: LyraOtpInput) => {
    const computed = getComputedStyle(el.shadowRoot!.querySelector('[part~="segments"]')!);
    return computed.getPropertyValue('mask-image') || computed.getPropertyValue('-webkit-mask-image');
  };
  const narrow = await fixture<HTMLDivElement>(html`<div style="inline-size: 120px"><lr-otp-input label="Code" length="12"></lr-otp-input></div>`);
  const overflowing = narrow.querySelector('lr-otp-input') as LyraOtpInput;
  await waitUntil(() => mask(overflowing).includes('gradient'), 'an overflowing row fades its edge');
  const wide = await fixture<LyraOtpInput>(html`<lr-otp-input label="Code" length="4"></lr-otp-input>`);
  await wide.updateComplete;
  expect(mask(wide)).to.equal('none');
});

it('honors the with-label and with-hint SSR presence hints', async () => {
  const el = await fixture<LyraOtpInput>(html`<lr-otp-input with-label with-hint></lr-otp-input>`);
  await el.updateComplete;
  expect([partOf(el, 'label').hidden, partOf(el, 'hint').hidden]).to.deep.equal([false, false]);
});

it('sets its label in the same type as the sibling fields', async () => {
  const el = await fixture<LyraOtpInput>(html`<lr-otp-input label="Code"></lr-otp-input>`);
  const computed = getComputedStyle(partOf(el, 'label'));
  const probe = document.createElement('lr-input');
  probe.setAttribute('label', 'Name');
  document.body.append(probe);
  try {
    await (probe as HTMLElement & { updateComplete: Promise<unknown> }).updateComplete;
    const sibling = getComputedStyle(probe.shadowRoot!.querySelector('[part="form-control-label"]')!);
    expect([computed.fontSize, computed.fontWeight]).to.deep.equal([sibling.fontSize, sibling.fontWeight]);
  } finally {
    probe.remove();
  }
});

it('publishes data-invalid after interaction and keeps the resting segment border unless the invalid token is set', async () => {
  const el = await fixture<LyraOtpInput>(html`<lr-otp-input label="Code" length="2" required></lr-otp-input>`);
  // reportValidity() focuses the field, so the first segment takes the active edge; read an idle one.
  const border = () => getComputedStyle(segmentsOf(el)[1]!).borderTopColor;
  const resting = border();
  el.reportValidity();
  await el.updateComplete;
  expect(el.hasAttribute('data-invalid')).to.equal(true);
  expect(border(), 'no default danger edge').to.equal(resting);
  el.style.setProperty('--lr-otp-input-invalid-border-color', 'rgb(200, 0, 0)');
  await waitUntil(() => border() === 'rgb(200, 0, 0)', 'the invalid hook still paints');
});

it('forwards the host name to its native control', async () => {
  const el = (await fixture(html`<lr-otp-input name="code"></lr-otp-input>`)) as LyraOtpInput;
  expect(el.shadowRoot!.querySelector('input[part="control"]')!.getAttribute('name')).to.equal('code');
});

import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import { settleEnterSubmission } from '../../../../test/contracts/enter-submit.js';
import { aTimeout, fixture, expect, html } from '@open-wc/testing';
import '../../lr-otp-input.js';
import '../../lr-input.js';
import '../../lr-button.js';
import type { LyraOtpInput } from './otp-input.class.js';
import { controlOf, segmentsOf, requiredItem, key, type } from '../../../../test/otp-input-fixtures.js';
import { activeIndexOf } from '../../../../test/otp-input-fixtures.js';

const paste = (el: Element, value: string): Event => {
  const event = new Event('paste', { bubbles: true, composed: true, cancelable: true });
  Object.defineProperty(event, 'clipboardData', {
    value: { getData: (type: string) => (type === 'text' ? value : '') },
  });
  controlOf(el).dispatchEvent(event);
  return event;
};

interface OtpInputEditingFacade {
  readonly input: HTMLInputElement | null;
  selectionStart: number | null;
  selectionEnd: number | null;
  selectionDirection: 'forward' | 'backward' | 'none' | null;
  setSelectionRange(start: number | null, end: number | null, direction?: 'forward' | 'backward' | 'none'): void;
  setRangeText(replacement: string): void;
  setRangeText(replacement: string, start: number, end: number, selectMode?: SelectionMode): void;
}

it('defers sanitization and public editing events while IME composition is in progress', async () => {
  const el = await fixture<LyraOtpInput>(html`
    <lr-otp-input label="Code" type="alphanumeric" case="upper"></lr-otp-input>
  `);
  const control = controlOf(el);
  const inputs: InputEvent[] = [];
  const completions: CustomEvent[] = [];
  el.addEventListener('input', (event) => inputs.push(event as InputEvent));
  el.addEventListener('lr-complete', (event) => completions.push(event as CustomEvent));

  control.value = 'あ';
  control.dispatchEvent(
    new InputEvent('input', {
      bubbles: true,
      composed: true,
      data: 'あ',
      inputType: 'insertCompositionText',
      isComposing: true,
    })
  );
  expect(el.value).to.equal('');
  expect(control.value).to.equal('あ');
  expect(inputs).to.have.lengthOf(0);
  expect(completions).to.have.lengthOf(0);

  control.dispatchEvent(new CompositionEvent('compositionend', { bubbles: true, composed: true, data: 'a1' }));
  control.value = 'a1';
  control.dispatchEvent(
    new InputEvent('input', {
      bubbles: true,
      composed: true,
      data: 'a1',
      inputType: 'insertCompositionText',
      isComposing: false,
    })
  );
  await el.updateComplete;
  expect(el.value).to.equal('A1');
  expect(control.value).to.equal('A1');
  expect(inputs).to.have.lengthOf(1);
  expect(completions).to.have.lengthOf(0);
});

it('defers a genuinely foreign composing InputEvent after adoption', async () => {
  const iframe = document.createElement('iframe');
  document.body.append(iframe);
  const frameDocument = iframe.contentDocument!;
  const frameWindow = iframe.contentWindow!;
  const el = await fixture<LyraOtpInput>(html`
    <lr-otp-input label="Code" type="alphanumeric" case="upper"></lr-otp-input>
  `);

  try {
    el.remove();
    frameDocument.body.append(frameDocument.adoptNode(el));
    await el.updateComplete;
    const control = controlOf(el);
    const publicInputs: InputEvent[] = [];
    el.addEventListener('input', (event) => publicInputs.push(event as InputEvent));
    const composing = new frameWindow.InputEvent('input', {
      bubbles: true,
      composed: true,
      data: 'あ',
      inputType: 'insertCompositionText',
      isComposing: true,
    });
    expect(composing instanceof InputEvent, 'the composition event is not ambient-branded').to.be.false;

    control.value = 'あ';
    control.dispatchEvent(composing);

    expect(el.value, 'composition text is not sanitized into the public value early').to.equal('');
    expect(control.value, 'the native editor retains its composition text').to.equal('あ');
    expect(publicInputs.length, 'no public edit is published before composition ends').to.equal(0);
  } finally {
    el.remove();
    iframe.remove();
  }
});

it('re-sanitizes an existing value when type narrows', async () => {
  const el = await fixture<LyraOtpInput>(html`<lr-otp-input label="Code" type="alphanumeric"></lr-otp-input>`);
  await type(el, 'a1b2');
  expect(el.value).to.equal('a1b2');
  el.type = 'numeric';
  await el.updateComplete;
  expect(el.value).to.equal('12');
});

it('leaves composing navigation with the OTP input method', async () => {
  const el = await fixture<LyraOtpInput>(html`<lr-otp-input label="Code" length="4" value="1234"></lr-otp-input>`);
  const native = controlOf(el);
  await focusByKeyboard(native);
  await el.updateComplete;
  const active = activeIndexOf(el);
  const selection = [native.selectionStart, native.selectionEnd];

  for (const composing of [{ isComposing: true }, { keyCode: 229 }]) {
    expect(key(el, 'ArrowLeft', composing).defaultPrevented).to.equal(false);
    await el.updateComplete;
    expect(activeIndexOf(el)).to.equal(active);
    expect([native.selectionStart, native.selectionEnd]).to.deep.equal(selection);
    expect(native.value).to.equal('1234');
  }
});

it('moves the active segment with clamped physical arrows in LTR and RTL', async () => {
  const ltr = await fixture<LyraOtpInput>(html` <lr-otp-input label="Code" length="4" value="1234"></lr-otp-input> `);
  ltr.focus();
  await ltr.updateComplete;
  expect(activeIndexOf(ltr)).to.equal(3);
  expect(key(ltr, 'ArrowLeft').defaultPrevented).to.equal(true);
  await ltr.updateComplete;
  expect(activeIndexOf(ltr)).to.equal(2);
  key(ltr, 'ArrowRight');
  key(ltr, 'ArrowRight');
  await ltr.updateComplete;
  expect(activeIndexOf(ltr), 'right edge clamps').to.equal(3);

  const rtl = await fixture<LyraOtpInput>(html`
    <div dir="rtl"><lr-otp-input label="Code" length="4" value="12"></lr-otp-input></div>
  `).then((wrapper) => wrapper.querySelector('lr-otp-input') as LyraOtpInput);
  rtl.focus();
  await rtl.updateComplete;
  expect(activeIndexOf(rtl)).to.equal(2);
  key(rtl, 'ArrowLeft');
  key(rtl, 'ArrowLeft');
  await rtl.updateComplete;
  expect(activeIndexOf(rtl), 'visually-left edge clamps').to.equal(3);
  key(rtl, 'ArrowRight');
  await rtl.updateComplete;
  expect(activeIndexOf(rtl)).to.equal(2);
});

it('clears fixed cells with Backspace and Delete without shifting trailing characters', async () => {
  const el = await fixture<LyraOtpInput>(html` <lr-otp-input label="Code" length="4" value="1234"></lr-otp-input> `);
  const inputs: InputEvent[] = [];
  el.addEventListener('input', (event) => inputs.push(event as InputEvent));
  el.focus();
  key(el, 'ArrowLeft');
  await el.updateComplete;
  expect(activeIndexOf(el)).to.equal(2);

  expect(key(el, 'Backspace').defaultPrevented).to.equal(true);
  await el.updateComplete;
  expect(segmentsOf(el).map((segment) => segment.textContent)).to.deep.equal(['1', '2', '', '4']);
  expect(el.value).to.equal('124');
  expect(activeIndexOf(el)).to.equal(1);
  expect(inputs).to.have.lengthOf(1);
  expect(requiredItem(inputs, 0, 'backspace input event').inputType).to.equal('deleteContentBackward');

  key(el, 'Delete');
  await el.updateComplete;
  expect(segmentsOf(el).map((segment) => segment.textContent)).to.deep.equal(['1', '', '', '4']);
  expect(el.value).to.equal('14');
  expect(activeIndexOf(el)).to.equal(1);
  expect(inputs).to.have.lengthOf(2);
  expect(requiredItem(inputs, 1, 'delete input event').inputType).to.equal('deleteContentForward');

  key(el, 'Backspace');
  await el.updateComplete;
  expect(segmentsOf(el).map((segment) => segment.textContent)).to.deep.equal(['1', '', '', '4']);
  expect(activeIndexOf(el), 'an empty current cell still moves back without clearing another').to.equal(0);
  expect(inputs, 'an empty-cell no-op emits no edit').to.have.lengthOf(2);
});

it('does not emit lr-clear when fixed-cell Backspace clears the last occupied cell', async () => {
  const el = await fixture<LyraOtpInput>(html` <lr-otp-input label="Code" length="1" value="7"></lr-otp-input> `);
  const order: string[] = [];
  el.addEventListener('input', () => order.push('input'));
  el.addEventListener('lr-clear', () => order.push('lr-clear'));
  el.focus();

  expect(key(el, 'Backspace').defaultPrevented).to.equal(true);
  await el.updateComplete;

  expect(el.value).to.equal('');
  expect(segmentsOf(el).map((segment) => segment.textContent)).to.deep.equal(['']);
  expect(activeIndexOf(el)).to.equal(0);
  expect(order, 'editing the field empty is not an explicit clear').to.deep.equal(['input']);
});

it('makes select-all replacement part of fixed-cell keyboard editing', async () => {
  const el = await fixture<LyraOtpInput>(html` <lr-otp-input label="Code" length="4" value="1234"></lr-otp-input> `);
  el.select();

  key(el, '9');
  await el.updateComplete;

  expect(el.value).to.equal('9');
  expect(segmentsOf(el).map((segment) => segment.textContent)).to.deep.equal(['9', '', '', '']);
  expect(activeIndexOf(el)).to.equal(1);
  expect(controlOf(el).selectionStart).to.equal(1);
  expect(controlOf(el).selectionEnd).to.equal(1);
});

it('exposes a silent compact-string selection and range-editing facade', async () => {
  const form = await fixture<HTMLFormElement>(html`
    <form>
      <lr-otp-input
        name="code"
        label="Code"
        length="4"
        type="alphanumeric"
        case="upper"
        required
        value="12AB"
      ></lr-otp-input>
    </form>
  `);
  const el = form.querySelector('lr-otp-input') as LyraOtpInput;
  const facade = el as LyraOtpInput & OtpInputEditingFacade;
  const native = controlOf(el);
  const events: string[] = [];
  for (const type of ['input', 'change', 'lr-clear', 'lr-complete']) {
    el.addEventListener(type, () => events.push(type));
  }

  expect(facade.input === native).to.equal(true);
  facade.setSelectionRange(1, 3, 'forward');
  expect(facade.selectionStart).to.equal(1);
  expect(facade.selectionEnd).to.equal(3);
  expect(facade.selectionDirection).to.equal('forward');

  facade.setRangeText('z-', 1, 3, 'select');
  await el.updateComplete;
  expect(el.value).to.equal('1ZB');
  expect(native.value).to.equal('1ZB');
  expect(segmentsOf(el).map((segment) => segment.textContent)).to.deep.equal(['1', 'Z', 'B', '']);
  expect(facade.selectionStart).to.equal(1);
  expect(facade.selectionEnd).to.equal(2);
  expect(el.validity.tooShort).to.equal(true);
  expect(new FormData(form).get('code')).to.equal('1ZB');

  facade.selectionStart = 1;
  facade.selectionEnd = 2;
  facade.selectionDirection = 'backward';
  facade.setRangeText('99');
  await el.updateComplete;
  expect(el.value).to.equal('199B');
  expect(el.validity.valid).to.equal(true);
  expect(new FormData(form).get('code')).to.equal('199B');
  expect(events).to.deep.equal([]);
});

it('maps a collapsed host selection to the fixed-cell keyboard target', async () => {
  const el = await fixture<LyraOtpInput>(html` <lr-otp-input label="Code" length="4" value="1234"></lr-otp-input> `);
  const facade = el as LyraOtpInput & OtpInputEditingFacade;

  el.focus();
  facade.setSelectionRange(1, 1);
  key(el, '9');
  await el.updateComplete;

  expect(el.value).to.equal('1934');
  expect(segmentsOf(el).map((segment) => segment.textContent)).to.deep.equal(['1', '9', '3', '4']);
  expect(activeIndexOf(el)).to.equal(2);
});

it('synchronizes printable and deletion edits from native Home, End, and pointer-like caret changes', async () => {
  const setNativeCaret = (el: LyraOtpInput, offset: number, eventType: 'click' | 'keyup' | 'select'): void => {
    const native = controlOf(el);
    native.setSelectionRange(offset, offset);
    native.dispatchEvent(eventType === 'keyup'
      ? new KeyboardEvent('keyup', { key: offset === 0 ? 'Home' : 'End', bubbles: true, composed: true })
      : new Event(eventType, { bubbles: true, composed: true }));
  };

  const home = await fixture<LyraOtpInput>(html`<lr-otp-input length="4" value="1234"></lr-otp-input>`);
  home.focus();
  setNativeCaret(home, 0, 'keyup');
  key(home, '9');
  await home.updateComplete;
  expect(home.value).to.equal('9234');

  const end = await fixture<LyraOtpInput>(html`<lr-otp-input length="4" value="1234"></lr-otp-input>`);
  end.focus();
  setNativeCaret(end, 4, 'select');
  key(end, '9');
  await end.updateComplete;
  expect(end.value).to.equal('1239');

  const pointer = await fixture<LyraOtpInput>(html`<lr-otp-input length="4" value="1234"></lr-otp-input>`);
  pointer.focus();
  setNativeCaret(pointer, 1, 'click');
  key(pointer, 'Delete');
  await pointer.updateComplete;
  expect(segmentsOf(pointer).map((segment) => segment.textContent)).to.deep.equal(['1', '', '3', '4']);

  setNativeCaret(pointer, 0, 'select');
  key(pointer, 'Backspace');
  await pointer.updateComplete;
  expect(segmentsOf(pointer).map((segment) => segment.textContent)).to.deep.equal(['', '', '3', '4']);
});

it('makes the selection facade safe before the native input renders', () => {
  const facade = document.createElement('lr-otp-input') as LyraOtpInput & OtpInputEditingFacade;

  expect(facade.input === null).to.equal(true);
  expect(facade.selectionStart).to.equal(null);
  expect(facade.selectionEnd).to.equal(null);
  expect(facade.selectionDirection).to.equal(null);
  expect(() => {
    facade.selectionStart = 0;
    facade.selectionEnd = 0;
    facade.selectionDirection = 'forward';
    facade.select();
    facade.setSelectionRange(0, 0);
    facade.setRangeText('ignored');
  }).to.not.throw();
  expect(facade.value).to.equal('');
});

it('clears a select-all range with either deletion key in one input operation', async () => {
  for (const deletionKey of ['Backspace', 'Delete']) {
    const el = await fixture<LyraOtpInput>(html` <lr-otp-input label="Code" length="4" value="1234"></lr-otp-input> `);
    const inputs: InputEvent[] = [];
    let clears = 0;
    el.addEventListener('input', (event) => inputs.push(event as InputEvent));
    el.addEventListener('lr-clear', () => {
      clears += 1;
    });
    el.select();

    key(el, deletionKey);
    await el.updateComplete;

    expect(el.value, deletionKey).to.equal('');
    expect(
      segmentsOf(el).map((segment) => segment.textContent),
      deletionKey
    ).to.deep.equal(['', '', '', '']);
    expect(inputs, deletionKey).to.have.lengthOf(1);
    expect(requiredItem(inputs, 0, `${deletionKey} input event`).inputType).to.equal(
      deletionKey === 'Backspace' ? 'deleteContentBackward' : 'deleteContentForward'
    );
    expect(clears, deletionKey).to.equal(0);
    expect(activeIndexOf(el), deletionKey).to.equal(0);
    expect(controlOf(el).selectionStart, deletionKey).to.equal(0);
    expect(controlOf(el).selectionEnd, deletionKey).to.equal(0);
  }
});

it('maps a compact native selection range back onto occupied fixed cells', async () => {
  const el = await fixture<LyraOtpInput>(html` <lr-otp-input label="Code" length="4" value="1234"></lr-otp-input> `);
  el.focus();
  key(el, 'ArrowLeft');
  key(el, 'Delete');
  await el.updateComplete;
  expect(segmentsOf(el).map((segment) => segment.textContent)).to.deep.equal(['1', '2', '', '4']);
  expect(controlOf(el).value).to.equal('124');

  controlOf(el).setSelectionRange(1, 3);
  key(el, '9');
  await el.updateComplete;

  expect(el.value).to.equal('19');
  expect(segmentsOf(el).map((segment) => segment.textContent)).to.deep.equal(['1', '9', '', '']);
  expect(activeIndexOf(el)).to.equal(2);
  expect(controlOf(el).selectionStart).to.equal(2);
  expect(controlOf(el).selectionEnd).to.equal(2);
});

it('replaces a fixed cell and advances when typing after a middle deletion', async () => {
  const el = await fixture<LyraOtpInput>(html` <lr-otp-input label="Code" length="4" value="1234"></lr-otp-input> `);
  el.focus();
  key(el, 'ArrowLeft');
  key(el, 'Delete');
  await el.updateComplete;
  expect(segmentsOf(el).map((segment) => segment.textContent)).to.deep.equal(['1', '2', '', '4']);

  key(el, '9');
  await el.updateComplete;
  expect(segmentsOf(el).map((segment) => segment.textContent)).to.deep.equal(['1', '2', '9', '4']);
  expect(el.value).to.equal('1294');
  expect(activeIndexOf(el)).to.equal(3);
});

it('emits one native change when a fixed-cell keyboard edit settles on blur', async () => {
  const wrapper = await fixture<HTMLElement>(html` <div><lr-otp-input label="Code" length="4"></lr-otp-input></div> `);
  const el = wrapper.querySelector('lr-otp-input') as LyraOtpInput;
  const changes: Event[] = [];
  wrapper.addEventListener('change', (event) => changes.push(event));

  el.focus();
  key(el, '1');
  el.blur();

  expect(changes).to.have.lengthOf(1);
  const change = requiredItem(changes, 0, 'settled change event');
  expect(change.target === el).to.equal(true);
  expect(change.bubbles && change.composed).to.equal(true);
  expect(change.cancelable).to.equal(false);
});

it('submits its owning form exactly once on Enter, leaving the keystroke uncancelled', async () => {
  const form = await fixture<HTMLFormElement>(html`
    <form><lr-otp-input name="code" label="Code" length="4" value="1234"></lr-otp-input></form>
  `);
  const el = form.querySelector('lr-otp-input') as LyraOtpInput;
  let submits = 0;
  form.addEventListener('submit', (event) => {
    event.preventDefault();
    submits += 1;
  });

  // The internal input has no form owner, so the keystroke has no default action to cancel here;
  // cancelling it would only suppress unrelated handlers downstream.
  expect(key(el, 'Enter').defaultPrevented).to.equal(false);
  await settleEnterSubmission();
  expect(submits).to.equal(1);
});

it('flushes a pending segment change once before a deferred Enter submission', async () => {
  // A partial code is invalid; bypass validation here to isolate commit/submission ordering.
  const form = await fixture<HTMLFormElement>(html`
    <form novalidate><lr-otp-input name="code" label="Code" length="4"></lr-otp-input><button type="submit">Go</button></form>
  `);
  const el = form.querySelector('lr-otp-input') as LyraOtpInput;
  const order: string[] = [];
  el.addEventListener('change', () => order.push('change'));
  form.addEventListener('submit', (event) => {
    event.preventDefault();
    order.push('submit');
  });
  key(el, '1');
  key(el, 'Enter');
  await settleEnterSubmission();
  expect(order).to.deep.equal(['change', 'submit']);

  key(el, 'Enter');
  await settleEnterSubmission();
  expect(order).to.deep.equal(['change', 'submit', 'submit']);
});

it('never submits on an Enter that commits an IME candidate', async () => {
  const form = await fixture<HTMLFormElement>(html`
    <form><lr-otp-input name="code" label="Code" length="4" value="1234"></lr-otp-input></form>
  `);
  const el = form.querySelector('lr-otp-input') as LyraOtpInput;
  let submits = 0;
  form.addEventListener('submit', (event) => {
    event.preventDefault();
    submits += 1;
  });

  const composing = key(el, 'Enter', { isComposing: true });
  expect(submits, 'Enter commits the highlighted candidate, it does not submit').to.equal(0);
  expect(composing.defaultPrevented, 'and the keystroke is left to the IME').to.equal(false);

  key(el, 'Enter', { keyCode: 229 });
  expect(submits, 'keyCode 229 is the fallback for engines that under-report isComposing').to.equal(0);

  key(el, 'Enter');
  await settleEnterSubmission();
  expect(submits, 'a bare Enter still submits').to.equal(1);
});

it('never submits on a modifier-held Enter', async () => {
  const form = await fixture<HTMLFormElement>(html`
    <form><lr-otp-input name="code" label="Code" length="4" value="1234"></lr-otp-input></form>
  `);
  const el = form.querySelector('lr-otp-input') as LyraOtpInput;
  let submits = 0;
  form.addEventListener('submit', (event) => {
    event.preventDefault();
    submits += 1;
  });

  for (const modifier of ['ctrlKey', 'metaKey', 'altKey', 'shiftKey'] as const) {
    const event = key(el, 'Enter', { [modifier]: true });
    expect(submits, `${modifier}+Enter is an application shortcut, never a submission`).to.equal(0);
    expect(event.defaultPrevented, `${modifier}+Enter stays available to the application`).to.equal(false);
  }

  key(el, 'Enter');
  await settleEnterSubmission();
  expect(submits).to.equal(1);
});

it('leaves an already-vetoed Enter keydown vetoed', async () => {
  const form = await fixture<HTMLFormElement>(html`
    <form><lr-otp-input name="code" label="Code" length="4" value="1234"></lr-otp-input></form>
  `);
  const el = form.querySelector('lr-otp-input') as LyraOtpInput;
  let submits = 0;
  form.addEventListener('submit', (event) => {
    event.preventDefault();
    submits += 1;
  });

  const veto = (event: Event): void => event.preventDefault();
  el.addEventListener('keydown', veto, true);
  key(el, 'Enter');
  el.removeEventListener('keydown', veto, true);
  expect(submits).to.equal(0);

  key(el, 'Enter');
  await settleEnterSubmission();
  expect(submits).to.equal(1);
});

it('does not submit on Enter while readonly', async () => {
  const form = await fixture<HTMLFormElement>(html`
    <form><lr-otp-input name="code" label="Code" length="4" value="1234" readonly></lr-otp-input></form>
  `);
  const el = form.querySelector('lr-otp-input') as LyraOtpInput;
  let submits = 0;
  form.addEventListener('submit', (event) => {
    event.preventDefault();
    submits += 1;
  });

  key(el, 'Enter');
  expect(submits, 'a non-interactive control stays inert, as every sibling control does').to.equal(0);

  el.readonly = false;
  await el.updateComplete;
  key(el, 'Enter');
  await settleEnterSubmission();
  expect(submits).to.equal(1);
});

it("names the form's default (first) submit button as SubmitEvent.submitter and submits nothing while it is disabled", async () => {
  const form = await fixture<HTMLFormElement>(html`
    <form>
      <lr-otp-input name="code" label="Code" length="4" value="1234"></lr-otp-input>
      <button type="submit" id="go" name="action" value="save">Go</button>
      <button type="submit" id="other">Other</button>
    </form>
  `);
  const el = form.querySelector('lr-otp-input') as LyraOtpInput;
  const submitters: string[] = [];
  form.addEventListener('submit', (event) => {
    event.preventDefault();
    submitters.push(((event as SubmitEvent).submitter as HTMLElement | null)?.id ?? '');
  });

  key(el, 'Enter');
  await settleEnterSubmission();
  expect(submitters, 'the default button carries its own name/value into the submission').to.deep.equal(['go']);
  form.querySelector<HTMLButtonElement>('#go')!.disabled = true;
  key(el, 'Enter');
  await settleEnterSubmission();
  expect(submitters, 'a disabled default button blocks Enter rather than handing it to the next button').to
    .deep.equal(['go']);
});

it('activates an lr-button submitter, which requestSubmit() itself would reject', async () => {
  const form = await fixture<HTMLFormElement>(html`
    <form>
      <lr-otp-input name="code" label="Code" length="4" value="1234"></lr-otp-input>
      <lr-button id="go" type="submit" name="action" value="save">Go</lr-button>
    </form>
  `);
  const el = form.querySelector('lr-otp-input') as LyraOtpInput;
  let submits = 0;
  let submitterName = '';
  form.addEventListener('submit', (event) => {
    event.preventDefault();
    submits += 1;
    // lr-button routes its own submission through a transient named native submitter, so the name
    // proves the button was activated rather than the form being submitted behind it.
    submitterName = ((event as SubmitEvent).submitter as HTMLButtonElement | null)?.name ?? '';
  });

  key(el, 'Enter');
  await settleEnterSubmission();
  expect(submits).to.equal(1);
  expect(submitterName, 'the lr-button was the submitter').to.equal('action');
});

it('autosubmits through the resolved default button rather than behind it', async () => {
  const form = await fixture<HTMLFormElement>(html`
    <form>
      <lr-otp-input name="code" label="Code" length="3" autosubmit></lr-otp-input>
      <button type="submit" id="go">Go</button>
    </form>
  `);
  const el = form.querySelector('lr-otp-input') as LyraOtpInput;
  let submitterId = '';
  form.addEventListener('submit', (event) => {
    event.preventDefault();
    submitterId = ((event as SubmitEvent).submitter as HTMLElement | null)?.id ?? '';
  });

  await type(el, '123');
  await aTimeout(0);
  expect(submitterId).to.equal('go');
});

it('does not autosubmit through a later submit button while the default button is disabled', async () => {
  const form = await fixture<HTMLFormElement>(html`
    <form>
      <lr-otp-input name="code" label="Code" length="3" autosubmit></lr-otp-input>
      <button type="submit" id="save" disabled>Save</button>
      <button type="submit" id="delete" formaction="/delete">Delete</button>
    </form>
  `);
  const el = form.querySelector('lr-otp-input') as LyraOtpInput;
  const submitters: string[] = [];
  form.addEventListener('submit', (event) => {
    event.preventDefault();
    submitters.push(((event as SubmitEvent).submitter as HTMLElement | null)?.id ?? '');
  });

  await type(el, '123');
  await aTimeout(0);
  expect(submitters, 'a disabled default button blocks the submission').to.deep.equal([]);
});

it('does not autosubmit a form without a submit button that holds another blocking field', async () => {
  const form = await fixture<HTMLFormElement>(html`
    <form>
      <input name="email" />
      <lr-otp-input name="code" label="Code" length="2" autosubmit></lr-otp-input>
    </form>
  `);
  const el = form.querySelector('lr-otp-input') as LyraOtpInput;
  let submits = 0;
  form.addEventListener('submit', (event) => {
    event.preventDefault();
    submits += 1;
  });

  await type(el, '12');
  await aTimeout(0);
  expect(submits, 'the platform implicit-submission rule for button-less forms').to.equal(0);
});

it('passes a foreign native autosubmit button to requestSubmit instead of clicking it', async () => {
  const iframe = document.createElement('iframe');
  document.body.append(iframe);
  const frameDocument = iframe.contentDocument!;
  const form = await fixture<HTMLFormElement>(html`
    <form><lr-otp-input name="code" label="Code" length="1" autosubmit></lr-otp-input></form>
  `);
  const button = frameDocument.createElement('button');
  button.type = 'submit';
  form.append(button);
  const el = form.querySelector('lr-otp-input') as LyraOtpInput;
  const requested: Array<HTMLElement | undefined> = [];
  let clicks = 0;
  form.requestSubmit = ((submitter?: HTMLElement) => requested.push(submitter)) as typeof form.requestSubmit;
  button.click = (() => {
    clicks += 1;
  }) as typeof button.click;

  try {
    expect(button instanceof HTMLButtonElement, 'the submitter is genuinely foreign').to.be.false;
    const control = controlOf(el);
    control.value = '7';
    control.dispatchEvent(
      new InputEvent('input', {
        bubbles: true,
        composed: true,
        data: '7',
        inputType: 'insertText',
      })
    );
    await aTimeout(0);

    expect(requested.length).to.equal(1);
    expect(requested[0] === button).to.be.true;
    expect(clicks, 'native submitters do not take the FACE activation branch').to.equal(0);
  } finally {
    iframe.remove();
  }
});

it('lets a listener that vetoes lr-complete asynchronously suppress the autosubmission', async () => {
  const form = await fixture<HTMLFormElement>(html`
    <form><lr-otp-input name="code" label="Code" length="3" autosubmit></lr-otp-input></form>
  `);
  const el = form.querySelector('lr-otp-input') as LyraOtpInput;
  let submits = 0;
  form.addEventListener('submit', (event) => {
    event.preventDefault();
    submits += 1;
  });
  // The veto point is real, so it has to survive one await — a listener that checks the code
  // before letting the form go cannot decide synchronously.
  el.addEventListener(
    'lr-complete',
    async (event) => {
      await Promise.resolve();
      event.preventDefault();
    },
    { once: true }
  );

  await type(el, '123');
  await aTimeout(0);
  expect(submits).to.equal(0);
});

it('fills an empty field from a full sanitized paste with one input and one completion', async () => {
  const el = await fixture<LyraOtpInput>(html` <lr-otp-input label="Code" length="4"></lr-otp-input> `);
  const inputs: InputEvent[] = [];
  const completions: CustomEvent<{ value: string }>[] = [];
  el.addEventListener('input', (event) => inputs.push(event as InputEvent));
  el.addEventListener('lr-complete', (event) => completions.push(event as CustomEvent<{ value: string }>));

  const event = paste(el, 'ABC-1234');
  await el.updateComplete;

  expect(event.defaultPrevented).to.equal(true);
  expect(el.value).to.equal('1234');
  expect(segmentsOf(el).map((segment) => segment.textContent)).to.deep.equal(['1', '2', '3', '4']);
  expect(inputs).to.have.lengthOf(1);
  expect(requiredItem(inputs, 0, 'paste input event').inputType).to.equal('insertFromPaste');
  expect(completions).to.have.lengthOf(1);
  expect(requiredItem(completions, 0, 'completion event').detail.value).to.equal('1234');
});

it('emits completion and autosubmits only on an incomplete-to-complete transition', async () => {
  const form = await fixture<HTMLFormElement>(html`
    <form><lr-otp-input name="code" label="Code" length="4" autosubmit></lr-otp-input></form>
  `);
  const el = form.querySelector('lr-otp-input') as LyraOtpInput;
  let completions = 0;
  let submits = 0;
  el.addEventListener('lr-complete', () => {
    completions += 1;
  });
  form.addEventListener('submit', (event) => {
    event.preventDefault();
    submits += 1;
  });

  await type(el, '1234');
  await aTimeout(0);
  expect(completions).to.equal(1);
  expect(submits).to.equal(1);

  el.focus();
  key(el, 'ArrowLeft');
  key(el, '9');
  await el.updateComplete;
  await aTimeout(0);
  expect(el.value).to.equal('1294');
  expect(completions, 'a replacement kept the field complete').to.equal(1);
  expect(submits).to.equal(1);

  key(el, 'Delete');
  key(el, '8');
  await el.updateComplete;
  await aTimeout(0);
  expect(completions, 'refilling a cleared cell completes again').to.equal(2);
  expect(submits).to.equal(2);
});

it('sanitizes a direct value assignment synchronously for the IDL and FormData without events', async () => {
  const form = await fixture<HTMLFormElement>(html`
    <form><lr-otp-input name="code" label="Code" length="4"></lr-otp-input></form>
  `);
  const el = form.querySelector('lr-otp-input') as LyraOtpInput;
  const events: string[] = [];
  el.addEventListener('input', () => events.push('input'));
  el.addEventListener('change', () => events.push('change'));
  el.addEventListener('lr-complete', () => events.push('lr-complete'));

  el.value = 'a1b2c345';

  expect(el.value).to.equal('1234');
  expect(new FormData(form).get('code')).to.equal('1234');
  expect(events).to.deep.equal([]);
});

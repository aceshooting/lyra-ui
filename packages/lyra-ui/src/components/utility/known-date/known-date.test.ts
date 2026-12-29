import { expectLocaleFallback } from '../../../../test/expected-locale-fallbacks.js';
import { fixture, expect, oneEvent, html } from '@open-wc/testing';
import '../../lr-known-date.js';
import '../../lr-input.js';
import '../../lr-button.js';
import { LyraKnownDate, type LyraKnownDateParts } from '../../lr-known-date.js';
import { ANNOUNCEMENT_SINK_ATTRIBUTE } from '../../../internal/announcer.js';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import { KnownDateErrorForwardWrapper, fields, fieldOrder, fieldFor, typeInto } from '../../../../test/known-date-fixtures.js';

customElements.define('known-date-error-forward-wrapper', KnownDateErrorForwardWrapper);

expectLocaleFallback('ar', ['dateInputInvalid', 'knownDateDay', 'knownDateMonth', 'knownDateYear']);

expectLocaleFallback('de-DE', ['dateInputInvalid', 'knownDateDay', 'knownDateMonth', 'knownDateYear']);

expectLocaleFallback('fa', ['dateInputInvalid', 'knownDateDay', 'knownDateMonth', 'knownDateYear']);

expectLocaleFallback('ja-JP', ['knownDateDay', 'knownDateMonth', 'knownDateYear']);

it('exposes fresh callable static validators that project live composite validity', async () => {
  const first = LyraKnownDate.validators;
  const second = LyraKnownDate.validators;
  expect(first === second).to.be.false;
  expect(first).to.have.lengthOf(1);
  expect(first[0]!.observedAttributes).to.deep.equal([
    'required',
    'disabled',
    'readonly',
    'value',
    'min',
    'max',
  ]);

  const el = await fixture<LyraKnownDate>(html`<lr-known-date required></lr-known-date>`);
  const missing = first[0]!.checkValidity(el);
  expect(missing.isValid).to.be.false;
  expect(missing.invalidKeys).to.deep.equal(['valueMissing']);
  expect(missing.message).to.equal(el.validationMessage);

  el.value = '2007-03-27';
  const valid = first[0]!.checkValidity(el);
  expect(valid).to.deep.equal({ isValid: true, message: '', invalidKeys: [] });
});

it('renders three fields in en-GB locale order (day, month, year) by default when lang is inherited', async () => {
  const wrapper = await fixture(html` <div lang="en-GB"><lr-known-date></lr-known-date></div> `);
  const el = wrapper.querySelector('lr-known-date') as LyraKnownDate;
  await el.updateComplete;
  expect(fieldOrder(el)).to.deep.equal(['day', 'month', 'year']);
});

it('renders month, day, year order for en-US and year, month, day for ja-JP', async () => {
  const us = (await fixture(html`<lr-known-date locale="en-US"></lr-known-date>`)) as LyraKnownDate;
  await us.updateComplete;
  expect(fieldOrder(us)).to.deep.equal(['month', 'day', 'year']);

  const jp = (await fixture(html`<lr-known-date locale="ja-JP"></lr-known-date>`)) as LyraKnownDate;
  await jp.updateComplete;
  expect(fieldOrder(jp)).to.deep.equal(['year', 'month', 'day']);
});

it('recomputes field order when the locale property is reassigned', async () => {
  const el = (await fixture(html`<lr-known-date locale="en-US"></lr-known-date>`)) as LyraKnownDate;
  await el.updateComplete;
  expect(fieldOrder(el)).to.deep.equal(['month', 'day', 'year']);

  el.locale = 'en-GB';
  await el.updateComplete;
  expect(fieldOrder(el)).to.deep.equal(['day', 'month', 'year']);
});

it('lets an explicit locale property override an inherited lang ancestor', async () => {
  const wrapper = await fixture(html` <div lang="en-GB"><lr-known-date locale="en-US"></lr-known-date></div> `);
  const el = wrapper.querySelector('lr-known-date') as LyraKnownDate;
  await el.updateComplete;
  expect(fieldOrder(el)).to.deep.equal(['month', 'day', 'year']);
});

it('commits a complete, calendar-valid typed date as canonical ISO and fires change and lr-change', async () => {
  const el = (await fixture(html`<lr-known-date locale="en-GB"></lr-known-date>`)) as LyraKnownDate;
  await el.updateComplete;

  typeInto(fieldFor(el, 'day'), '27');
  typeInto(fieldFor(el, 'month'), '3');
  const changePromise = oneEvent(el, 'change');
  const lrChangePromise = oneEvent(el, 'lr-change');
  typeInto(fieldFor(el, 'year'), '2007');
  fieldFor(el, 'year').dispatchEvent(new FocusEvent('blur', { relatedTarget: null }));
  const [nativeChange, lrChange] = await Promise.all([changePromise, lrChangePromise]);

  expect(el.value).to.equal('2007-03-27');
  expect('detail' in nativeChange).to.equal(false);
  expect((lrChange as CustomEvent).detail.value).to.equal('2007-03-27');
  expect((lrChange as CustomEvent).detail.field).to.equal('year');
});

it('fires input and lr-input on every keystroke with live per-field text, even while incomplete', async () => {
  const el = (await fixture(html`<lr-known-date locale="en-GB"></lr-known-date>`)) as LyraKnownDate;
  await el.updateComplete;

  const nativeInputPromise = oneEvent(el, 'input');
  const lrInputPromise = oneEvent(el, 'lr-input');
  typeInto(fieldFor(el, 'day'), '5');
  const [nativeInput, lrInput] = await Promise.all([nativeInputPromise, lrInputPromise]);

  expect(Object.hasOwn(nativeInput, 'detail')).to.equal(false);
  expect((lrInput as CustomEvent).detail.value).to.equal('');
  expect((lrInput as CustomEvent).detail.day).to.equal('5');
  expect((lrInput as CustomEvent).detail.month).to.equal('');
  expect((lrInput as CustomEvent).detail.year).to.equal('');
  expect((lrInput as CustomEvent).detail.field).to.equal('day');
});

it('emits one translated input event and suppresses raw private input/change events', async () => {
  const el = (await fixture(html`<lr-known-date locale="en-GB"></lr-known-date>`)) as LyraKnownDate;
  let inputs = 0;
  let changes = 0;
  el.addEventListener('input', () => inputs++);
  el.addEventListener('change', () => changes++);

  const day = fieldFor(el, 'day');
  typeInto(day, '5');
  day.dispatchEvent(new Event('change', { bubbles: true, composed: true }));

  expect(inputs).to.equal(1);
  expect(changes).to.equal(0);
});

it('uses native InputEvent/Event constructors without the detail of lr-input/lr-change', async () => {
  const el = (await fixture(html`<lr-known-date locale="en-GB"></lr-known-date>`)) as LyraKnownDate;
  await el.updateComplete;

  const inputPromise = oneEvent(el, 'input');
  const lrInputPromise = oneEvent(el, 'lr-input');
  typeInto(fieldFor(el, 'day'), '27');
  const [observedInput, lrInput] = await Promise.all([inputPromise, lrInputPromise]);
  if (!(observedInput instanceof InputEvent)) throw new Error('Expected a native InputEvent');
  expect(observedInput.constructor.name).to.equal('InputEvent');
  expect(observedInput.bubbles).to.be.true;
  expect(observedInput.composed).to.be.true;
  expect(observedInput.cancelable).to.be.false;
  expect(observedInput.detail).to.equal(0);
  expect((lrInput as CustomEvent<{ day: string }>).detail.day).to.equal('27');

  typeInto(fieldFor(el, 'month'), '3');
  const changePromise = oneEvent(el, 'change');
  const lrChangePromise = oneEvent(el, 'lr-change');
  typeInto(fieldFor(el, 'year'), '2007');
  fieldFor(el, 'year').dispatchEvent(new FocusEvent('blur', { relatedTarget: null }));
  const [changeEvent, lrChange] = await Promise.all([changePromise, lrChangePromise]);
  expect(changeEvent.constructor).to.equal(Event);
  expect(changeEvent.bubbles).to.be.true;
  expect(changeEvent.composed).to.be.true;
  expect(changeEvent.cancelable).to.be.false;
  expect('detail' in changeEvent).to.equal(false);
  expect((lrChange as CustomEvent<{ value: string }>).detail.value).to.equal('2007-03-27');
});

it('preserves the native inputType when translating a private field input event', async () => {
  const el = await fixture<LyraKnownDate>(html`
    <lr-known-date locale="en-GB" value="2007-03-27"></lr-known-date>
  `);
  const day = fieldFor(el, 'day');
  const translatedInput = oneEvent(el, 'input');
  day.value = '';
  day.dispatchEvent(new InputEvent('input', {
    bubbles: true,
    composed: true,
    inputType: 'deleteContentBackward',
  }));

  const event = await translatedInput;
  if (!(event instanceof InputEvent)) throw new Error('Expected a native InputEvent');
  expect(event.inputType).to.equal('deleteContentBackward');
});

it('submits an empty value while any field is blank', async () => {
  const form = (await fixture(html`
    <form><lr-known-date name="dob" locale="en-GB"></lr-known-date></form>
  `)) as HTMLFormElement;
  const el = form.querySelector('lr-known-date') as LyraKnownDate;
  await el.updateComplete;

  typeInto(fieldFor(el, 'day'), '27');
  typeInto(fieldFor(el, 'month'), '3');
  await el.updateComplete;

  expect(el.value).to.equal('');
  expect(new FormData(form).get('dob')).to.equal('');
});

it('flags a calendar-invalid combination (Feb 30) as badInput and shows dateInputInvalid once touched', async () => {
  const el = (await fixture(html`<lr-known-date locale="en-GB"></lr-known-date>`)) as LyraKnownDate;
  await el.updateComplete;

  typeInto(fieldFor(el, 'day'), '30');
  typeInto(fieldFor(el, 'month'), '2');
  typeInto(fieldFor(el, 'year'), '2026');
  await el.updateComplete;

  expect(el.value).to.equal('');
  expect(el.internals.validity.badInput).to.be.true;

  fieldFor(el, 'year').dispatchEvent(new FocusEvent('blur', { relatedTarget: null }));
  await el.updateComplete;
  expect(el.internals.validationMessage).to.equal('Enter a valid date.');
  const errorPart = el.shadowRoot!.querySelector('[part="error"]') as HTMLElement;
  expect(errorPart.textContent).to.contain('Enter a valid date.');
});

it('announces a newly shown validation error once through a pre-mounted assertive light-DOM sink', async () => {
  const container = (await fixture(html`<div></div>`)) as HTMLDivElement;
  const el = document.createElement('lr-known-date') as LyraKnownDate;
  el.locale = 'en-GB';
  container.append(el);
  await el.updateComplete;
  await new Promise<void>((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve())));
  await el.updateComplete;

  let sink = document.querySelector<HTMLElement>(`[${ANNOUNCEMENT_SINK_ATTRIBUTE}="assertive"]`)!;
  expect(sink !== null, 'the sink exists before validation changes').to.be.true;
  expect(sink.childElementCount).to.equal(0);
  const errorPart = el.shadowRoot!.querySelector<HTMLElement>('[part="error"]')!;
  expect(errorPart.hasAttribute('role')).to.be.false;
  expect(errorPart.hasAttribute('aria-live')).to.be.false;

  typeInto(fieldFor(el, 'day'), '30');
  typeInto(fieldFor(el, 'month'), '2');
  typeInto(fieldFor(el, 'year'), '2026');
  fieldFor(el, 'year').dispatchEvent(new FocusEvent('blur', { relatedTarget: null }));
  await el.updateComplete;
  expect(Array.from(sink.children, (node) => node.textContent)).to.deep.equal(['Enter a valid date.']);

  el.requestUpdate();
  await el.updateComplete;
  expect(sink.childElementCount, 'an unrelated render does not duplicate the error').to.equal(1);

  typeInto(fieldFor(el, 'day'), '28');
  await el.updateComplete;
  typeInto(fieldFor(el, 'day'), '30');
  await el.updateComplete;
  expect(Array.from(sink.children, (node) => node.textContent)).to.deep.equal([
    'Enter a valid date.',
    'Enter a valid date.',
  ]);

  el.remove();
  expect(sink.isConnected).to.be.false;
  container.append(el);
  await el.updateComplete;
  await new Promise<void>((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve())));
  await el.updateComplete;
  sink = document.querySelector<HTMLElement>(`[${ANNOUNCEMENT_SINK_ATTRIBUTE}="assertive"]`)!;
  expect(sink.childElementCount, 'reconnect does not replay the existing error').to.equal(0);
});

it('reads no style for the error announcement while the error stays the same', async () => {
  const el = await fixture<LyraKnownDate>(html`<lr-known-date locale="en-GB"></lr-known-date>`);
  await new Promise<void>((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve())));
  await el.updateComplete;
  let reads = 0;
  const { getComputedStyle } = window;
  window.getComputedStyle = (element, pseudo) => {
    if (element === el) reads += 1;
    return getComputedStyle.call(window, element, pseudo);
  };
  try {
    for (let index = 0; index < 10; index += 1) {
      el.hint = `Hint ${index}`;
      await el.updateComplete;
    }
    const unchanged = reads;
    el.errorText = 'Choose another date.';
    await el.updateComplete;
    expect(reads, 'a new error is still checked').to.be.greaterThan(unchanged);
    expect(unchanged).to.equal(0);
  } finally { window.getComputedStyle = getComputedStyle; }
});

it('announces only newly visible accessible text from the slotted error', async () => {
  const container = (await fixture(html`<div></div>`)) as HTMLDivElement;
  const el = document.createElement('lr-known-date') as LyraKnownDate;
  const error = document.createElement('span');
  error.slot = 'error';
  error.hidden = true;
  error.innerHTML = `
    <span aria-hidden="true">Decorative warning</span>
    <span data-visible aria-label="">Initial error</span>
    <span hidden>Hidden detail</span>
    <span style="visibility: hidden">CSS-hidden detail</span>
  `;
  el.append(error);
  container.append(el);
  await el.updateComplete;
  await new Promise<void>((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve())));
  await el.updateComplete;

  const sink = document.querySelector<HTMLElement>(`[${ANNOUNCEMENT_SINK_ATTRIBUTE}="assertive"]`)!;
  expect(sink !== null, 'the assertive sink is pre-mounted').to.be.true;
  expect(sink.childElementCount).to.equal(0);

  const visible = error.querySelector<HTMLElement>('[data-visible]')!;
  visible.textContent = 'Visible error';
  await Promise.resolve();
  expect(sink.childElementCount, 'changes made while hidden stay silent').to.equal(0);

  error.hidden = false;
  await Promise.resolve();
  expect(Array.from(sink.children, (node) => node.textContent)).to.deep.equal(['Visible error']);

  const decoration = error.querySelector<HTMLElement>('[aria-hidden="true"]')!;
  decoration.setAttribute('aria-hidden', ' TRUE ');
  decoration.textContent = 'Changed decoration';
  await Promise.resolve();
  expect(sink.childElementCount, 'aria-hidden text changes do not create a new message').to.equal(1);

  error.style.display = 'none';
  visible.textContent = 'Updated while CSS-hidden';
  await Promise.resolve();
  expect(sink.childElementCount, 'CSS-hidden changes stay silent').to.equal(1);

  error.style.removeProperty('display');
  await Promise.resolve();
  expect(Array.from(sink.children, (node) => node.textContent)).to.deep.equal([
    'Visible error',
    'Updated while CSS-hidden',
  ]);
});

it('announces visibility-overridden descendants without hidden parent text', async () => {
  const container = (await fixture(html`<div></div>`)) as HTMLDivElement;
  const el = document.createElement('lr-known-date') as LyraKnownDate;
  const error = document.createElement('span');
  error.slot = 'error';
  error.innerHTML = `
    <span data-wrapper style="visibility: hidden">
      Excluded parent text
      <span data-visible style="visibility: visible">Initial exposed error</span>
    </span>
  `;
  el.append(error);
  container.append(el);
  await el.updateComplete;
  await new Promise<void>((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve())));
  await el.updateComplete;

  const sink = document.querySelector<HTMLElement>(`[${ANNOUNCEMENT_SINK_ATTRIBUTE}="assertive"]`)!;
  const wrapper = error.querySelector<HTMLElement>('[data-wrapper]')!;
  const visible = error.querySelector<HTMLElement>('[data-visible]')!;

  visible.textContent = 'Exposed hidden error';
  await Promise.resolve();
  expect(Array.from(sink.children, (node) => node.textContent)).to.deep.equal(['Exposed hidden error']);

  wrapper.style.visibility = 'collapse';
  visible.textContent = 'Exposed collapsed error';
  await Promise.resolve();
  expect(Array.from(sink.children, (node) => node.textContent)).to.deep.equal([
    'Exposed hidden error',
    'Exposed collapsed error',
  ]);
});

it('tracks accessible error text through a forwarding slot and its assigned-node mutations', async () => {
  const wrapper = (await fixture(html`
    <known-date-error-forward-wrapper>
      <span slot="error">Initial forwarded error</span>
    </known-date-error-forward-wrapper>
  `)) as KnownDateErrorForwardWrapper;
  const el = wrapper.shadowRoot!.querySelector('lr-known-date') as LyraKnownDate;
  await el.updateComplete;
  await new Promise<void>((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve())));
  await el.updateComplete;

  const sink = document.querySelector<HTMLElement>(`[${ANNOUNCEMENT_SINK_ATTRIBUTE}="assertive"]`)!;
  const initial = wrapper.querySelector<HTMLElement>('[slot="error"]')!;
  initial.textContent = 'Changed forwarded error';
  await Promise.resolve();
  expect(Array.from(sink.children, (node) => node.textContent)).to.deep.equal(['Changed forwarded error']);

  initial.style.visibility = 'hidden';
  initial.textContent = 'Changed while forwarded error is hidden';
  await Promise.resolve();
  expect(sink.childElementCount, 'hidden assigned-node changes stay silent').to.equal(1);

  initial.style.visibility = 'visible';
  await Promise.resolve();
  expect(Array.from(sink.children, (node) => node.textContent)).to.deep.equal([
    'Changed forwarded error',
    'Changed while forwarded error is hidden',
  ]);

  const slot = el.querySelector('slot')!;
  const slotChanged = oneEvent(slot, 'slotchange');
  const replacement = document.createElement('span');
  replacement.slot = 'error';
  replacement.textContent = 'Replacement forwarded error';
  wrapper.replaceChildren(replacement);
  await slotChanged;
  await Promise.resolve();
  expect(Array.from(sink.children, (node) => node.textContent)).to.deep.equal([
    'Changed forwarded error',
    'Changed while forwarded error is hidden',
    'Replacement forwarded error',
  ]);
});

it('recreates its error observer in the adopted owner realm', async () => {
  const frame = document.createElement('iframe');
  document.body.append(frame);
  const frameWindow = frame.contentWindow!;
  const frameDocument = frame.contentDocument!;
  const descriptor = Object.getOwnPropertyDescriptor(frameWindow, 'MutationObserver');
  const NativeMutationObserver = frameWindow.MutationObserver;
  let constructions = 0;
  class TrackingMutationObserver extends NativeMutationObserver {
    constructor(callback: MutationCallback) {
      super(callback);
      constructions += 1;
    }
  }
  Object.defineProperty(frameWindow, 'MutationObserver', {
    configurable: true,
    value: TrackingMutationObserver,
  });
  const el = (await fixture(
    html`<lr-known-date><span slot="error">Initial frame error</span></lr-known-date>`,
  )) as LyraKnownDate;
  el.remove();
  try {
    frameDocument.body.append(frameDocument.adoptNode(el));
    await el.updateComplete;
    expect(constructions, 'base and error observers use the adopted window').to.be.greaterThan(1);
  } finally {
    el.remove();
    if (descriptor) Object.defineProperty(frameWindow, 'MutationObserver', descriptor);
    else Reflect.deleteProperty(frameWindow, 'MutationObserver');
    frame.remove();
  }
});

it('keeps property errors silent while the host or a composed ancestor is hidden', async () => {
  const container = (await fixture(html`<div><lr-known-date></lr-known-date></div>`)) as HTMLDivElement;
  const el = container.querySelector('lr-known-date') as LyraKnownDate;
  await el.updateComplete;
  await new Promise<void>((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve())));
  await el.updateComplete;

  const sink = document.querySelector<HTMLElement>(`[${ANNOUNCEMENT_SINK_ATTRIBUTE}="assertive"]`)!;
  expect(sink !== null).to.be.true;

  el.hidden = true;
  el.errorText = 'Hidden host error';
  await el.updateComplete;
  expect(sink.childElementCount, 'a hidden host does not announce').to.equal(0);

  el.hidden = false;
  await Promise.resolve();
  await el.updateComplete;
  expect(Array.from(sink.children, (node) => node.textContent)).to.deep.equal(['Hidden host error']);

  container.style.visibility = 'hidden';
  el.errorText = 'Hidden ancestor error';
  await el.updateComplete;
  expect(sink.childElementCount, 'a CSS-hidden ancestor does not announce').to.equal(1);

  container.style.removeProperty('visibility');
  await Promise.resolve();
  await el.updateComplete;
  expect(Array.from(sink.children, (node) => node.textContent)).to.deep.equal([
    'Hidden host error',
    'Hidden ancestor error',
  ]);

  container.hidden = true;
  el.errorText = 'Hidden-attribute ancestor error';
  await el.updateComplete;
  expect(sink.childElementCount).to.equal(2);

  container.hidden = false;
  await Promise.resolve();
  expect(Array.from(sink.children, (node) => node.textContent)).to.deep.equal([
    'Hidden host error',
    'Hidden ancestor error',
    'Hidden-attribute ancestor error',
  ]);

  container.inert = true;
  el.errorText = 'Inert ancestor error';
  await el.updateComplete;
  expect(sink.childElementCount).to.equal(3);
  container.inert = false;
  await Promise.resolve();
  expect(sink.lastElementChild?.textContent).to.equal('Inert ancestor error');

  container.setAttribute('aria-hidden', ' TRUE ');
  el.errorText = 'ARIA-hidden ancestor error';
  await el.updateComplete;
  expect(sink.childElementCount).to.equal(4);
  container.setAttribute('aria-hidden', 'false');
  await Promise.resolve();
  expect(sink.lastElementChild?.textContent).to.equal('ARIA-hidden ancestor error');
});

it('announces from a boxless host that explicitly overrides an ancestor hidden visibility', async () => {
  const container = (await fixture(html`
    <div style="visibility: hidden">
      <lr-known-date style="display: contents; visibility: visible"></lr-known-date>
    </div>
  `)) as HTMLDivElement;
  const el = container.querySelector('lr-known-date') as LyraKnownDate;
  await el.updateComplete;
  await new Promise<void>((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve())));
  await el.updateComplete;

  const sink = document.querySelector<HTMLElement>(`[${ANNOUNCEMENT_SINK_ATTRIBUTE}="assertive"]`)!;
  el.errorText = 'Visible override error';
  await el.updateComplete;
  expect(Array.from(sink.children, (node) => node.textContent)).to.deep.equal(['Visible override error']);
});

it('rejects non-digit keystrokes before they reach a field state', async () => {
  const el = (await fixture(html`<lr-known-date locale="en-GB"></lr-known-date>`)) as LyraKnownDate;
  await el.updateComplete;
  const day = fieldFor(el, 'day');
  typeInto(day, 'ab');
  await el.updateComplete;
  expect(day.value).to.equal('');
});

it('accepts Arabic-Indic and Persian digits and canonicalizes them to ISO ASCII', async () => {
  const arabic = (await fixture(html`<lr-known-date locale="ar"></lr-known-date>`)) as LyraKnownDate;
  typeInto(fieldFor(arabic, 'day'), '٢٧');
  typeInto(fieldFor(arabic, 'month'), '٠٣');
  typeInto(fieldFor(arabic, 'year'), '٢٠٠٧');
  await arabic.updateComplete;
  expect(arabic.value).to.equal('2007-03-27');
  expect(fieldFor(arabic, 'day').value).to.equal('27');

  const persian = (await fixture(html`<lr-known-date locale="fa"></lr-known-date>`)) as LyraKnownDate;
  typeInto(fieldFor(persian, 'day'), '۲۷');
  typeInto(fieldFor(persian, 'month'), '۰۳');
  typeInto(fieldFor(persian, 'year'), '۲۰۰۷');
  await persian.updateComplete;
  expect(persian.value).to.equal('2007-03-27');
});

it('accepts Unicode decimal digits from a non-locale script and strips bidi marks', async () => {
  const el = (await fixture(html`<lr-known-date locale="en-US"></lr-known-date>`)) as LyraKnownDate;
  typeInto(fieldFor(el, 'day'), '०९\u200f');
  typeInto(fieldFor(el, 'month'), '०३');
  typeInto(fieldFor(el, 'year'), '२००७');
  await el.updateComplete;

  expect(el.value).to.equal('2007-03-09');
  expect(fieldFor(el, 'day').value).to.equal('09');
});

it('forwards host click() to the first field in locale order', async () => {
  const el = (await fixture(html`<lr-known-date locale="en-US"></lr-known-date>`)) as LyraKnownDate;
  let clicks = 0;
  fieldFor(el, 'month').addEventListener('click', () => clicks++);

  el.click();
  expect(clicks).to.equal(1);

  el.disabled = true;
  await el.updateComplete;
  el.click();
  expect(clicks).to.equal(1);
});

it('contains long labels and messages inside a narrow allocation', async () => {
  const wrapper = await fixture(html`
    <div style="inline-size: 320px; overflow: auto;">
      <lr-known-date
        label="ExtremelyLongUnbrokenLocalizedBirthDateFieldLabelThatMustWrap"
        day-label="ExtremelyLongUnbrokenDayLabelThatMustWrap"
        hint="ExtremelyLongUnbrokenLocalizedHintThatMustWrapInsideTheControl"
      ></lr-known-date>
    </div>
  `);
  const el = wrapper.querySelector('lr-known-date') as LyraKnownDate;
  await el.updateComplete;
  expect(wrapper.scrollWidth).to.be.at.most(wrapper.clientWidth);
});

// -- Host focus/blur forwarding to the internal fields ----------------------

it('focus() activates the first field in locale order and blur() releases it', async () => {
  const el = (await fixture(html`<lr-known-date></lr-known-date>`)) as LyraKnownDate;
  await el.updateComplete;
  el.focus();
  const focused = el.shadowRoot!.activeElement as HTMLInputElement | null;
  expect(focused != null, 'focus() reaches an internal field').to.equal(true);
  expect(focused!.tagName).to.equal('INPUT');
  el.blur();
  expect(el.shadowRoot!.activeElement === null).to.equal(true);
});

it('falls back to month/day/year ordering and ASCII digits under an unusable locale', async () => {
  const el = (await fixture(html`<lr-known-date lang="!!"></lr-known-date>`)) as LyraKnownDate;
  await el.updateComplete;
  expect(fieldOrder(el)).to.deep.equal(['month', 'day', 'year']);

  const month = fieldFor(el, 'month');
  month.value = '0a3';
  month.dispatchEvent(new Event('input', { bubbles: true, composed: true }));
  await el.updateComplete;
  expect(month.value).to.equal('03');
});

it('normalizes locale-native digits into the canonical ISO value', async () => {
  const el = (await fixture(html`<lr-known-date lang="fa"></lr-known-date>`)) as LyraKnownDate;
  await el.updateComplete;
  const type = (name: 'day' | 'month' | 'year', text: string): void => {
    const input = fieldFor(el, name);
    input.value = text;
    input.dispatchEvent(new Event('input', { bubbles: true, composed: true }));
  };
  type('year', '۲۰۲۴');
  type('month', '۰۳');
  type('day', '۰۹');
  await el.updateComplete;
  expect(el.value).to.equal('2024-03-09');
});

it('uses caller-supplied field labels ahead of the localized defaults', async () => {
  const el = (await fixture(html`
    <lr-known-date day-label="Jour" month-label="Mois" year-label="Annee"></lr-known-date>
  `)) as LyraKnownDate;
  await el.updateComplete;
  const labels = [...el.shadowRoot!.querySelectorAll('[part="field-label"]')].map((label) => label.textContent!.trim());
  expect(labels).to.include.members(['Jour', 'Mois', 'Annee']);
});

it('treats a null min/max assignment as no bound at all', async () => {
  const el = (await fixture(
    html`<lr-known-date value="2024-03-09" min="2024-01-01" max="2024-12-31"></lr-known-date>`,
  )) as LyraKnownDate;
  await el.updateComplete;
  expect(el.checkValidity()).to.equal(true);

  el.min = null as unknown as string;
  el.max = null as unknown as string;
  await el.updateComplete;
  expect(el.min).to.equal('');
  expect(el.max).to.equal('');
  expect(el.checkValidity()).to.equal(true);
});

it('rejects a non-padded or calendar-impossible declarative value', async () => {
  const loose = (await fixture(html`<lr-known-date value="2007-3-27"></lr-known-date>`)) as LyraKnownDate;
  await loose.updateComplete;
  expect(loose.value).to.equal('');

  const impossible = (await fixture(html`<lr-known-date value="2007-02-30"></lr-known-date>`)) as LyraKnownDate;
  await impossible.updateComplete;
  expect(impossible.value).to.equal('');

  const valid = (await fixture(html`<lr-known-date value="2007-03-27"></lr-known-date>`)) as LyraKnownDate;
  await valid.updateComplete;
  expect(valid.value).to.equal('2007-03-27');
  valid.value = '';
  await valid.updateComplete;
  expect(valid.value).to.equal('');
  expect(fields(valid).map((input) => input.value)).to.deep.equal(['', '', '']);
});

// The remaining tests close narrow, hard-to-reach branches in known-date.class.ts: defensive
// fallbacks for a caller-supplied `parts`/`value` that skips normal per-keystroke digit
// normalization, forced Intl-formatter failures, and a stripped-down adopted realm missing
// several platform globals. Five structurally-present branches are NOT covered here because
// call-site tracing (and, in two cases, the DOM spec itself) shows they are unreachable through
// this class's own call graph:
//   - parseISO()'s own `isNaN(date.getTime())` check: never true given its regex-gated inputs are
//     always finite digit-only numbers, and `new Date(y, m, d)` never returns Invalid Date for any
//     finite numeric arguments (it rolls over out-of-range values instead).
//   - the `locale || undefined` fallback in `localeDateOrder()` and in `normalizeFieldDigits()`:
//     both are only ever called with `this.effectiveLocale`, which (via `resolveIntlLocale()`)
//     always resolves to a non-empty tag, so the falsy side of `||` can never be taken.
//   - `observeErrorNode()`'s own `!this.errorObserver` guard: redundant with its sole caller
//     (`bindErrorObserverTargets()`)'s identical guard one frame up, which already returns first.
//   - `observeErrorNode()`'s final `node.nodeType !== 1` guard: per the DOM spec, only Element and
//     Text nodes are ever "slottables" (declarative slot="x", fallback content, or the imperative
//     `slot.assign()` API all enforce this) and `this` is always an Element, so every real caller
//     hands this function only Element or Text nodes -- by the time the earlier `nodeType === 3`
//     check has already returned for Text, the remaining node is guaranteed to be an Element.

it("tolerates a non-digit parts assignment that survives computeCanonicalValue's blank guard but fails the stricter ISO regex", async () => {
  // parseISO()'s own `!match` branch (it is never exported, so this is the only way to reach it):
  // every internal caller already pre-validates with an equivalent regex before calling it, EXCEPT
  // the public `parts` setter, which stores whatever strings a caller supplies verbatim.
  const el = (await fixture(html`<lr-known-date></lr-known-date>`)) as LyraKnownDate;
  await el.updateComplete;
  el.parts = { day: 'xx', month: '03', year: '2007' };
  await el.updateComplete;
  expect(el.value, 'a non-numeric day never resolves to a composite value').to.equal('');
});

for (const parts of [
  { day: '', month: '', year: '' },
  { day: '02', month: '', year: '2026' },
  { day: '02', month: '03', year: '2026' },
]) {
  it(`preserves editing state when parts with unchanged field text are assigned (${JSON.stringify(parts)})`, async () => {
    const form = await fixture<HTMLFormElement>(html`<form><lr-known-date name="date" locale="en-GB"></lr-known-date></form>`);
    const el = form.querySelector<LyraKnownDate>('lr-known-date')!;
    el.parts = parts;
    await el.updateComplete;
    const value = el.value;
    const input = fieldFor(el, 'day');
    await focusByKeyboard(input);
    input.setSelectionRange(0, input.value.length);
    el.setCustomValidity('Check this date');
    await el.updateComplete;
    const events: string[] = [];
    el.addEventListener('input', () => events.push('input'));
    el.addEventListener('change', () => events.push('change'));

    el.parts = { ...parts };
    expect(el.isUpdatePending).to.equal(false);
    await el.updateComplete;
    expect(el.parts).to.deep.equal(parts);
    expect(el.value).to.equal(value);
    expect(fieldFor(el, 'day') === input).to.equal(true);
    expect(el.shadowRoot!.activeElement === input).to.equal(true);
    expect([input.selectionStart, input.selectionEnd]).to.deep.equal([0, parts.day.length]);
    expect(el.validationMessage).to.equal('Check this date');
    expect(new FormData(form).get('date')).to.equal(value);
    expect(events).to.deep.equal([]);
  });
}

it('tolerates a null or partial parts assignment, defaulting missing fields to empty strings', async () => {
  const el = (await fixture(html`<lr-known-date value="2007-03-27"></lr-known-date>`)) as LyraKnownDate;
  await el.updateComplete;

  el.parts = null as unknown as LyraKnownDateParts;
  await el.updateComplete;
  expect(el.parts).to.deep.equal({ day: '', month: '', year: '' });
  expect(el.value).to.equal('');

  el.parts = { day: '27' } as unknown as LyraKnownDateParts;
  await el.updateComplete;
  expect(el.parts, 'month/year missing from the assignment default to empty').to.deep.equal({
    day: '27',
    month: '',
    year: '',
  });
  expect(el.value, 'an incomplete parts assignment never produces a composite value').to.equal('');
});

it('treats a null or undefined value assignment as an empty composite value', async () => {
  const el = (await fixture(html`<lr-known-date value="2007-03-27"></lr-known-date>`)) as LyraKnownDate;
  await el.updateComplete;
  el.value = null as unknown as string;
  await el.updateComplete;
  expect(el.value).to.equal('');
  expect(el.parts).to.deep.equal({ day: '', month: '', year: '' });
});

it('falls back to month/day/year field order when Intl reports fewer than three date fields', async () => {
  const original = Intl.DateTimeFormat.prototype.formatToParts;
  Intl.DateTimeFormat.prototype.formatToParts = function (...args: Parameters<typeof original>) {
    return original.apply(this, args).filter((p) => p.type !== 'year');
  };
  try {
    const el = (await fixture(html`<lr-known-date></lr-known-date>`)) as LyraKnownDate;
    await el.updateComplete;
    expect(fieldOrder(el)).to.deep.equal(['month', 'day', 'year']);
  } finally {
    Intl.DateTimeFormat.prototype.formatToParts = original;
  }
});

it('falls back to the hardcoded month/day/year order when Intl.DateTimeFormat.formatToParts throws', async () => {
  const original = Intl.DateTimeFormat.prototype.formatToParts;
  Intl.DateTimeFormat.prototype.formatToParts = function () {
    throw new RangeError('forced failure for coverage');
  };
  try {
    const el = (await fixture(html`<lr-known-date></lr-known-date>`)) as LyraKnownDate;
    await el.updateComplete;
    expect(fieldOrder(el)).to.deep.equal(['month', 'day', 'year']);
  } finally {
    Intl.DateTimeFormat.prototype.formatToParts = original;
  }
});

it('still normalizes Arabic-Indic and Persian digits when Intl.NumberFormat construction throws', async () => {
  // A fresh, never-before-used locale in this file guarantees a cache miss in getNumberFormat()'s
  // shared memo, so the forced-throwing constructor actually runs instead of returning a formatter
  // some earlier test already cached.
  const original = Intl.NumberFormat;
  Intl.NumberFormat = function () {
    throw new RangeError('forced failure for coverage');
  } as unknown as typeof Intl.NumberFormat;
  try {
    const el = (await fixture(html`<lr-known-date locale="de-DE"></lr-known-date>`)) as LyraKnownDate;
    await el.updateComplete;
    typeInto(fieldFor(el, 'day'), '٠٩');
    expect(
      fieldFor(el, 'day').value,
      'the two static Unicode digit ranges remain available without the locale-native formatter',
    ).to.equal('09');
  } finally {
    Intl.NumberFormat = original;
  }
});

it('ignores a bubbling slotchange event whose target is not a forwarding slot element', async () => {
  // The child carries no slot attribute, so it is not assigned into any of this component's own
  // named shadow slots (label/hint/error) -- it only needs to bubble a 'slotchange' up to the host
  // itself, where onForwardedSlotChange listens for a forwarding wrapper's own slot changes.
  const el = (await fixture(html`<lr-known-date><div>plain child</div></lr-known-date>`)) as LyraKnownDate;
  await el.updateComplete;
  const plainChild = el.querySelector('div')!;
  expect(() => plainChild.dispatchEvent(new Event('slotchange', { bubbles: true }))).to.not.throw();
  await el.updateComplete;
  expect(el.value).to.equal('');
});

it('observes a bare text fallback node reached through a forwarding slot', async () => {
  const host = (await fixture(html`<div></div>`)) as HTMLDivElement;
  const shadow = host.attachShadow({ mode: 'open' });
  const el = document.createElement('lr-known-date') as LyraKnownDate;
  const errorSlot = document.createElement('slot');
  errorSlot.name = 'error';
  errorSlot.slot = 'error';
  // Not overridden by an outer consumer, so assignedNodes({flatten:true}) falls back to this
  // literal child -- a bare text node, covering observeErrorNode()'s characterData branch. (A
  // sibling comment node was tried here too, but per the DOM spec only Element/Text nodes are ever
  // "slottables" -- a Comment is silently excluded by assignedNodes() itself before this class's
  // own code ever sees it, so observeErrorNode()'s final `nodeType !== 1` guard is unreachable
  // through any real caller and is not covered here.)
  errorSlot.append(document.createTextNode('fallback text'));
  el.append(errorSlot);
  shadow.append(el);
  await el.updateComplete;
  expect(el.isConnected, 'renders without throwing on a text-node slot fallback').to.be.true;
});

it('excludes a comment node while computing the announced slotted error text', async () => {
  const el = (await fixture(html`
    <lr-known-date>
      <span slot="error">Initial</span>
    </lr-known-date>
  `)) as LyraKnownDate;
  await el.updateComplete;
  await new Promise<void>((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve())));
  await el.updateComplete;

  const sink = document.querySelector<HTMLElement>(`[${ANNOUNCEMENT_SINK_ATTRIBUTE}="assertive"]`)!;
  const span = el.querySelector('span[slot="error"]')!;
  span.append(document.createComment(' ignored comment '), document.createTextNode(' more'));
  await Promise.resolve();
  expect(Array.from(sink.children, (node) => node.textContent)).to.deep.equal(['Initial more']);
});

it("prefers a nested element's own non-empty aria-label over its visible text when announcing", async () => {
  const el = (await fixture(html`
    <lr-known-date>
      <span slot="error">Initial</span>
    </lr-known-date>
  `)) as LyraKnownDate;
  await el.updateComplete;
  await new Promise<void>((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve())));
  await el.updateComplete;

  const sink = document.querySelector<HTMLElement>(`[${ANNOUNCEMENT_SINK_ATTRIBUTE}="assertive"]`)!;
  const outer = el.querySelector('span[slot="error"]')!;
  outer.innerHTML = '<span aria-label="Read this instead">Visually different text</span>';
  await Promise.resolve();
  expect(Array.from(sink.children, (node) => node.textContent)).to.deep.equal(['Read this instead']);
});

it('focus() falls back to the first field in locale order once every field is already filled', async () => {
  const el = (await fixture(html`<lr-known-date locale="en-GB" value="2007-03-27"></lr-known-date>`)) as LyraKnownDate;
  await el.updateComplete;
  el.focus();
  const focused = el.shadowRoot!.activeElement as HTMLInputElement | null;
  expect(focused?.dataset['field']).to.equal('day');
});

it('falls back to ambient globals in a window missing MutationObserver, requestAnimationFrame, Event, and InputEvent', async () => {
  const frame = document.createElement('iframe');
  document.body.append(frame);
  const frameWindow = frame.contentWindow!;
  const frameDocument = frame.contentDocument!;
  const removable = ['MutationObserver', 'requestAnimationFrame', 'Event', 'InputEvent'] as const;
  const descriptors = new Map(
    removable.map((name) => [name, Object.getOwnPropertyDescriptor(frameWindow, name)] as const),
  );
  for (const name of removable) delete (frameWindow as unknown as Record<string, unknown>)[name];

  const el = (await fixture(html`<lr-known-date value="2007-03-27"></lr-known-date>`)) as LyraKnownDate;
  el.remove();
  try {
    frameDocument.body.append(frameDocument.adoptNode(el));
    await el.updateComplete;
    expect(
      (el as unknown as { errorObserver?: MutationObserver }).errorObserver,
      'no MutationObserver constructor available in the adopted realm',
    ).to.equal(undefined);

    // Lets connectedCallback's own promise chain settle without requestAnimationFrame -- it falls
    // back to a bare Promise.resolve() when the adopted window has none.
    await new Promise<void>((resolve) => setTimeout(resolve, 0));
    await el.updateComplete;

    typeInto(fieldFor(el, 'day'), '5');
    fieldFor(el, 'day').dispatchEvent(new FocusEvent('blur', { relatedTarget: null }));
    expect(el.value, 'still commits through the module-level Event/InputEvent fallback').to.equal('2007-03-05');
  } finally {
    el.remove();
    for (const name of removable) {
      const descriptor = descriptors.get(name);
      if (descriptor) Object.defineProperty(frameWindow, name, descriptor);
    }
    frame.remove();
  }
});

it('reuses the per-locale field order and digit map until the locale changes', async () => {
  const el = (await fixture(html`<lr-known-date locale="en-US"></lr-known-date>`)) as LyraKnownDate;
  const internals = el as unknown as {
    fieldOrder: string[];
    normalizeFieldDigits(value: string): string;
    digitMapCache?: { locale: string; map: ReadonlyMap<string, string> };
  };
  const order = internals.fieldOrder;
  expect(internals.fieldOrder === order, 'same order array for the same locale').to.be.true;
  expect(internals.normalizeFieldDigits('12')).to.equal('12');
  const map = internals.digitMapCache!.map;
  expect(internals.normalizeFieldDigits('34')).to.equal('34');
  expect(internals.digitMapCache!.map === map, 'same digit map for the same locale').to.be.true;
  el.locale = 'ja-JP';
  await el.updateComplete;
  expect(internals.fieldOrder === order).to.be.false;
  expect(internals.fieldOrder[0]).to.equal('year');
});

it('describes all three fields with the visible error before the hint', async () => {
  const el = await fixture<LyraKnownDate>(html`<lr-known-date hint="Guidance" error-text="Invalid"></lr-known-date>`);
  const parts = [...el.shadowRoot!.querySelectorAll('[part=error], [part=hint]')];
  expect(parts.map(part => part.getAttribute('part'))).to.deep.equal(['error', 'hint']);
  for (const input of fields(el)) {
    expect(input.getAttribute('aria-describedby')).to.equal(parts.map(part => part.id).join(' '));
  }
});

it('ignores a field input immediately after its host is disabled', async () => {
  const el = await fixture<LyraKnownDate>(html`<lr-known-date></lr-known-date>`);
  let emitted = 0;
  el.addEventListener('lr-input', () => { emitted++; });
  const input = fields(el)[0]!;
  el.disabled = true;
  input.value = '12';
  input.dispatchEvent(new Event('input', { bubbles: true, composed: true }));
  expect(emitted).to.equal(0);
  expect(el.value).to.equal('');
});

it('resolves a complete date in the reporting zone and projects instants back to the local calendar day', async () => {
  const field = await fixture<LyraKnownDate>(html`<lr-known-date value="2024-03-10" time-zone="America/New_York"></lr-known-date>`);
  expect(field.valueAsDate?.toISOString()).to.equal('2024-03-10T05:00:00.000Z');
  field.valueAsDate = new Date('2024-03-11T01:00:00Z');
  expect(field.value).to.equal('2024-03-10');
  field.timeZone = 'Unknown/Zone';
  expect(field.valueAsDate).to.equal(null);
  field.timeZone = '';
  expect(field.valueAsDate?.getHours()).to.equal(0);
});

it('freezes parts snapshots, contains throwing field coercions, removes blank min/max attributes, and avoids readonly re-entrancy', async () => {
  const el = await fixture<LyraKnownDate>(html`<lr-known-date min="2020-01-01" max="2030-12-31" value="2024-03-10"></lr-known-date>`);
  expect(Object.isFrozen(el.parts)).to.equal(true);
  expect(() => {
    (el.parts as { day: string }).day = '99';
  }).to.throw(TypeError);
  expect(el.parts.day).to.equal('10');

  const hostileField = {
    toString(): string {
      throw new Error('hostile coercion');
    },
  };
  el.parts = { day: hostileField as unknown as string, month: '05', year: '2025' };
  await el.updateComplete;
  expect(el.parts).to.deep.equal({ day: '10', month: '3', year: '2024' });

  el.removeAttribute('min');
  el.removeAttribute('max');
  await el.updateComplete;
  expect(el.hasAttribute('min')).to.equal(false);
  expect(el.hasAttribute('max')).to.equal(false);
  expect(el.min).to.equal('');
  expect(el.max).to.equal('');

  let validityCalls = 0;
  const internal = el as unknown as { updateValidity: () => void };
  const originalUpdateValidity = internal.updateValidity.bind(el);
  internal.updateValidity = () => {
    validityCalls += 1;
    originalUpdateValidity();
  };
  el.readonly = true;
  expect(validityCalls).to.equal(1);
  expect(el.hasAttribute('readonly')).to.equal(true);
});

it('defers the error-slot MutationObserver until an error slot is present and still announces dynamically slotted errors', async () => {
  const origObserve = MutationObserver.prototype.observe;
  let contentObservations = 0;
  MutationObserver.prototype.observe = function (this: MutationObserver, target: Node, options?: MutationObserverInit): void {
    if (target instanceof HTMLElement && target.localName === 'lr-known-date' && (options?.childList || options?.characterData || options?.subtree)) {
      contentObservations += 1;
    }
    return origObserve.call(this, target, options);
  };
  try {
    const el = await fixture<LyraKnownDate>(html`<lr-known-date label="Birth date"></lr-known-date>`);
    await el.updateComplete;
    await new Promise<void>((resolve) => queueMicrotask(resolve));
    expect(contentObservations, 'plain known-date without error slot attaches no error content MutationObserver').to.equal(0);

    const err = document.createElement('span');
    err.slot = 'error';
    err.textContent = 'Date required';
    el.append(err);
    await el.updateComplete;
    await new Promise<void>((resolve) => queueMicrotask(resolve));
    expect(contentObservations, 'slotting an error child arms the error MutationObserver').to.be.at.least(1);
    const sink = document.querySelector<HTMLElement>(`[${ANNOUNCEMENT_SINK_ATTRIBUTE}="assertive"]`)!;
    expect(sink.lastElementChild?.textContent).to.equal('Date required');
  } finally {
    MutationObserver.prototype.observe = origObserve;
  }
});

it('says nothing when an error that changed while hidden is the announced one again', async () => {
  const el = await fixture<LyraKnownDate>(html`<lr-known-date label="Birthday"></lr-known-date>`);
  const sink = document.querySelector<HTMLElement>(`[${ANNOUNCEMENT_SINK_ATTRIBUTE}="assertive"]`)!;
  const spoken = (): (string | null)[] => Array.from(sink.children, (node) => node.textContent);
  const show = async (errorText: string, display: string): Promise<void> => {
    el.style.display = display;
    el.errorText = errorText;
    await el.updateComplete;
  };
  await show('Too early', '');
  expect(spoken()).to.deep.equal(['Too early']);
  await show('Too late', 'none');
  await show('Too early', 'none');
  await show('Too early', '');
  expect(spoken()).to.deep.equal(['Too early']);
  await show('Too late', '');
  expect(spoken()).to.deep.equal(['Too early', 'Too late']);
});

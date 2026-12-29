import { sendKeys } from '@web/test-runner-commands';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import { resolveValidityAnchor } from '../../../internal/anchored-validity.js';
import { LYRA_DEFAULT_STRINGS, registerLyraLocale } from '../../../internal/localization.js';
import '../../lr-date-time-input.js';
import '../../../translations/fr/forms.js';
import '../../../translations/fr/shared.js';

it('submits one local or zoned value and restores defaults across profile changes', async () => {
  const form = await fixture<HTMLFormElement>(html`<form><lr-date-time-input name="meeting" label="Meeting"
    value="2024-10-27T01:30:00Z" time-zone="Europe/Paris"></lr-date-time-input></form>`);
  const el = form.querySelector('lr-date-time-input')!;
  expect(new FormData(form).getAll('meeting')).to.deep.equal(['2024-10-27T01:30:00.000Z']);
  expect(el.shadowRoot!.querySelector('lr-time-input')!.value).to.equal('02:30');
  el.timeZone = 'America/New_York';
  await el.updateComplete;
  expect(el.shadowRoot!.querySelector('lr-date-input')!.value).to.equal('2024-10-26');
  expect(el.shadowRoot!.querySelector('lr-time-input')!.value).to.equal('21:30');
  el.value = '2024-03-10T02:30';
  expect(el.validity.badInput).to.equal(true);
  el.formStateRestoreCallback('2024-03-11T04:30:00Z', 'restore');
  expect(el.value).to.equal('2024-03-11T04:30:00.000Z');
  form.reset();
  expect(el.value).to.equal('2024-10-27T01:30:00.000Z');
  el.timeZone = '';
  el.value = '2024-06-01T10:15';
  await el.updateComplete;
  expect(new FormData(form).get('meeting')).to.equal('2024-06-01T10:15');
  el.disabled = true;
  await el.updateComplete;
  expect(new FormData(form).has('meeting')).to.equal(false);
  expect(el.shadowRoot!.querySelector('lr-time-input')!.disabled).to.equal(true);
});

it('relays one combined event per edit, validates partial drafts immediately and names the editors', async () => {
  const form = await fixture<HTMLFormElement>(html`<form><lr-date-time-input label="Rendez-vous" name="at" locale="fr"
    time-zone="Europe/Paris" value="2025-01-02T09:30:00Z" required
    .strings=${{dateTimeInputInvalid: 'Date ou heure invalide', dateInputMinMessage: 'Après {min}', dateInputMaxMessage: 'Avant {max}'}}
    ></lr-date-time-input></form>`);
  const el = form.querySelector('lr-date-time-input')!;
  const date = el.shadowRoot!.querySelector('lr-date-input')!;
  const time = el.shadowRoot!.querySelector('lr-time-input')!;
  await Promise.all([date.updateComplete, time.updateComplete]);
  expect(date.input!.value).to.include('02/01/2025');
  expect(time.locale).to.equal('fr');
  const seen: string[] = [];
  for (const type of ['input', 'change', 'lr-input', 'lr-change']) form.addEventListener(type, () => seen.push(type));
  const changes: string[][] = [];
  el.addEventListener('lr-change', event => changes.push([event.detail.previousValue, event.detail.value]));
  date.input!.value = '03/01/';
  date.input!.dispatchEvent(new InputEvent('input', { bubbles: true, composed: true }));
  expect(el.validity.badInput).to.equal(true);
  expect(el.validationMessage).to.equal('Date ou heure invalide');
  expect(new FormData(form).get('at')).to.equal('');
  date.input!.value = '03/01/2025';
  date.input!.dispatchEvent(new InputEvent('input', { bubbles: true, composed: true }));
  date.input!.dispatchEvent(new Event('change', { bubbles: true }));
  expect(seen).to.deep.equal(['input', 'lr-input', 'input', 'lr-input', 'change', 'lr-change']);
  expect(changes).to.deep.equal([['2025-01-02T09:30:00.000Z', '2025-01-03T09:30:00.000Z']]);
  el.min = '2025-01-03T11:00';
  await el.updateComplete;
  expect(el.validity.rangeUnderflow).to.equal(true);
  expect(el.validationMessage).to.contain('Après ');
  el.min = '';
  el.max = '2025-01-03T09:00';
  await el.updateComplete;
  expect(el.validity.rangeOverflow).to.equal(true);
  expect(el.validationMessage).to.contain('Avant ');
  el.max = '';
  el.step = 3600;
  el.min = '2025-01-03T08:00';
  await el.updateComplete;
  expect(el.validity.stepMismatch).to.equal(true);
  el.step = 'any';
  el.min = '';
  await el.updateComplete;
  expect(el.validity.valid).to.equal(true);
  await expect(el).to.be.accessible();
});

it('retains a zoned wall-time assignment when moving to another reporting zone', async () => {
  const el = await fixture<HTMLElementTagNameMap['lr-date-time-input']>(html`
    <lr-date-time-input value="2024-11-03T01:30" time-zone="America/New_York"></lr-date-time-input>`);
  expect(el.value).to.equal('2024-11-03T05:30:00.000Z');
  el.timeZone = 'UTC';
  await el.updateComplete;
  expect(el.value).to.equal('2024-11-03T05:30:00.000Z');
  expect(el.shadowRoot!.querySelector('lr-time-input')!.value).to.equal('05:30');
  el.locale = 'fr';
  await el.updateComplete;
  const date = el.shadowRoot!.querySelector('lr-date-input')!;
  await date.updateComplete;
  expect(date.input!.value).to.include('03/11/2024');
  expect(el.value).to.equal('2024-11-03T05:30:00.000Z');
  el.defaultValue = '2024-12-01T10:00';
  expect(el.value).to.equal('2024-12-01T10:00:00.000Z');
});

it('supports keyboard calendar and clock editing, respecting required and readonly', async () => {
  const form = await fixture<HTMLFormElement>(html`<form><lr-date-time-input name="meeting"
    label="Meeting" required step="900"></lr-date-time-input></form>`);
  const el = form.querySelector('lr-date-time-input')!;
  expect(el.validity.valueMissing).to.equal(true);
  expect(el.step).to.equal(900);
  el.value = '2025-01-02T10:30';
  await el.updateComplete;
  const date = el.shadowRoot!.querySelector('lr-date-input')!;
  const time = el.shadowRoot!.querySelector('lr-time-input')!;
  await Promise.all([date.updateComplete, time.updateComplete]);
  await focusByKeyboard(date.input!);
  await sendKeys({ press: 'Alt+ArrowDown' });
  expect(date.open).to.equal(true);
  date.open = false;
  await date.updateComplete;
  const hour = time.shadowRoot!.querySelector<HTMLElement>('[data-segment="hour"]')!;
  await focusByKeyboard(hour);
  const changes: string[][] = [];
  el.addEventListener('lr-change', event => changes.push([event.detail.previousValue, event.detail.value]));
  await sendKeys({ press: 'ArrowUp' });
  expect(changes).to.deep.equal([['2025-01-02T10:30', '2025-01-02T11:30']]);
  el.readonly = true;
  await el.updateComplete;
  await sendKeys({ press: 'ArrowUp' });
  expect(new FormData(form).get('meeting')).to.equal('2025-01-02T11:30');
  expect(changes.length).to.equal(1);
});

it('rejects a keyboard edit in the spring gap, and submits the recovered clock time', async () => {
  const form = await fixture<HTMLFormElement>(html`<form><lr-date-time-input name="at" label="At"
    locale="en-GB" value="2024-03-10T01:30-05:00" time-zone="America/New_York"></lr-date-time-input></form>`);
  const el = form.querySelector('lr-date-time-input')!;
  const time = el.shadowRoot!.querySelector('lr-time-input')!;
  await time.updateComplete;
  await focusByKeyboard(time.shadowRoot!.querySelector<HTMLElement>('[data-segment="hour"]')!);
  await sendKeys({ press: 'ArrowUp' });
  expect(el.validity.badInput).to.equal(true);
  expect(new FormData(form).get('at')).to.equal('');
  await sendKeys({ press: 'ArrowUp' });
  expect(el.validity.valid).to.equal(true);
  expect(new FormData(form).get('at')).to.equal('2024-03-10T07:30:00.000Z');
});

it('includes both exact instant bounds across a fold and preserves an explicitly later occurrence', async () => {
  const el = await fixture<HTMLElementTagNameMap['lr-date-time-input']>(html`
    <lr-date-time-input label="When" locale="en-GB" time-zone="America/New_York"
      min="2024-11-03T01:30-04:00" max="2024-11-03T01:30-05:00" step="3600"
      value="2024-11-03T01:30-05:00"></lr-date-time-input>`);
  expect(el.validity.valid).to.equal(true);
  const date = el.shadowRoot!.querySelector('lr-date-input')!;
  await date.updateComplete;
  date.input!.dispatchEvent(new Event('change', { bubbles: true }));
  expect(el.value).to.equal('2024-11-03T06:30:00.000Z');
  el.value = '2024-11-03T01:30';
  expect(el.value).to.equal('2024-11-03T05:30:00.000Z');
  expect(el.validity.valid).to.equal(true);
  el.value = '2024-11-03T01:29-04:00';
  expect(el.validity.rangeUnderflow).to.equal(true);
  el.value = '2024-11-03T01:31-05:00';
  expect(el.validity.rangeOverflow).to.equal(true);
});

it('counts steps on the wall clock of a zone, across half-hour offsets and daylight-saving changes', async () => {
  const el = await fixture<HTMLElementTagNameMap['lr-date-time-input']>(html`
    <lr-date-time-input label="When" time-zone="Asia/Kolkata" step="3600"></lr-date-time-input>`);
  el.value = '2025-01-01T10:00';
  expect(el.validity.stepMismatch).to.equal(false);
  el.value = '2025-01-01T10:30';
  expect(el.validity.stepMismatch).to.equal(true);
  const daily = await fixture<HTMLElementTagNameMap['lr-date-time-input']>(html`
    <lr-date-time-input label="When" time-zone="America/New_York" min="2024-03-09T09:00" step="86400"></lr-date-time-input>`);
  daily.value = '2024-03-11T09:00';
  expect(daily.validity.valid).to.equal(true);
  daily.value = '2024-03-11T10:00';
  expect(daily.validity.stepMismatch).to.equal(true);
});

it('honors fractional-second steps without rounding the interval or losing milliseconds', async () => {
  const el = await fixture<HTMLElementTagNameMap['lr-date-time-input']>(html`
    <lr-date-time-input min="2025-01-01T00:00" step="0.0015"></lr-date-time-input>`);
  el.value = '2025-01-01T00:00:00.003';
  expect(el.validity.valid).to.equal(true);
  expect(el.value).to.equal('2025-01-01T00:00:00.003');
  el.value = '2025-01-01T00:00:00.002';
  expect(el.validity.stepMismatch).to.equal(true);
});

it('contains a long localized field label and both editors at 320px in either direction', async () => {
  for (const dir of ['ltr', 'rtl']) {
    const form = await fixture<HTMLFormElement>(html`<form dir=${dir} style="inline-size:320px">
      <lr-date-time-input .label=${'RendezVous'.repeat(24)} hint="Information"></lr-date-time-input></form>`);
    const host = form.querySelector('lr-date-time-input')!;
    const date = host.shadowRoot!.querySelector('lr-date-input')!;
    const time = host.shadowRoot!.querySelector('lr-time-input')!;
    await Promise.all([date.updateComplete, time.updateComplete]);
    expect(form.scrollWidth).to.be.at.most(form.clientWidth + 1);
    expect(time.getBoundingClientRect().top).to.be.greaterThan(date.getBoundingClientRect().top);
  }
});

it('forwards host focus, blur and click to the editors and respects inherited disablement', async () => {
  const form = await fixture<HTMLFormElement>(html`<form><fieldset><lr-date-time-input
    label="Starts" name="at" value="2025-01-02T10:30"></lr-date-time-input></fieldset></form>`);
  const el = form.querySelector('lr-date-time-input')!;
  const date = el.shadowRoot!.querySelector('lr-date-input')!;
  const time = el.shadowRoot!.querySelector('lr-time-input')!;
  await Promise.all([date.updateComplete, time.updateComplete]);
  await focusByKeyboard(el);
  expect(date.shadowRoot!.activeElement === date.input).to.equal(true);
  el.blur();
  expect(el.matches(':focus-within')).to.equal(false);
  await focusByKeyboard(time.shadowRoot!.querySelector<HTMLElement>('[data-segment="hour"]')!);
  el.blur();
  expect(el.matches(':focus-within')).to.equal(false);
  let clicks = 0;
  date.input!.addEventListener('click', () => clicks++);
  el.click();
  expect(clicks).to.equal(1);
  form.querySelector('fieldset')!.disabled = true;
  el.click();
  expect(clicks).to.equal(1);
  expect(new FormData(form).has('at')).to.equal(false);
});

it('ignores a final editor change arriving after readonly or disabled is set', async () => {
  const el = await fixture<HTMLElementTagNameMap['lr-date-time-input']>(html`
    <lr-date-time-input label="When" value="2025-01-02T10:30"></lr-date-time-input>`);
  const date = el.shadowRoot!.querySelector('lr-date-input')!;
  await date.updateComplete;
  let changes = 0;
  el.addEventListener('lr-change', () => changes++);
  for (const blocked of ['readonly', 'disabled'] as const) {
    el[blocked] = true;
    date.input!.value = '2025-01-03';
    date.input!.dispatchEvent(new Event('change', { bubbles: true }));
    expect(el.value).to.equal('2025-01-02T10:30');
    expect(changes).to.equal(0);
    el[blocked] = false;
    await el.updateComplete;
  }
});

it('restores slotted error and label semantics while local and zoned validity changes', async () => {
  const form = await fixture<HTMLFormElement>(html`<form><lr-date-time-input name="at" locale="en-US"
    min="2025-01-02T10:00" value="2025-01-02T09:00" required>
    <span slot="label">Opening time</span><span slot="error">Choose another time</span>
  </lr-date-time-input></form>`);
  const el = form.querySelector('lr-date-time-input')!;
  const group = el.shadowRoot!.querySelector('[role="group"]')!;
  expect(el.getForm() === form).to.equal(true);
  expect(group.getAttribute('aria-labelledby')).to.equal('date-time-label');
  expect(group.getAttribute('aria-describedby')).to.equal('date-time-error date-time-required');
  expect(el.validity.rangeUnderflow).to.equal(true);
  expect(el.validationMessage).to.include('10:00');
  el.accessibleLabel = 'Appointment';
  el.customError = 'Unavailable';
  el.value = '2025-01-02T11:00';
  await el.updateComplete;
  expect(group.getAttribute('aria-label')).to.equal('Appointment');
  expect(group.hasAttribute('aria-labelledby')).to.equal(false);
  expect(el.validationMessage).to.equal('Unavailable');
  el.resetValidity();
  expect(el.validity.valid).to.equal(true);
  el.timeZone = 'America/New_York';
  await el.updateComplete;
  expect(el.value).to.equal('2025-01-02T16:00:00.000Z');
  el.value = null;
  expect(el.validity.valueMissing).to.equal(true);
  expect(new FormData(form).get('at')).to.equal('');
  form.reset();
  expect(el.value).to.equal('2025-01-02T14:00:00.000Z');
});

it('compares instant bounds on the browser wall clock and enforces their inclusive dates in the popup', async () => {
  const min = new Date(2025, 0, 2, 23, 30).toISOString();
  const max = new Date(2025, 0, 4, 23, 45).toISOString();
  const form = await fixture<HTMLFormElement>(html`<form><lr-date-time-input name="at" label="Expires"
    min=${min} max=${max} value="2025-01-02T23:29"></lr-date-time-input></form>`);
  const el = form.querySelector('lr-date-time-input')!;
  expect(el.validity.rangeUnderflow).to.equal(true);
  el.value = min;
  expect(el.value).to.equal('2025-01-02T23:30');
  expect(el.validity.valid).to.equal(true);
  expect(new FormData(form).get('at')).to.equal('2025-01-02T23:30');
  el.value = '2025-01-04T23:46';
  expect(el.validity.rangeOverflow).to.equal(true);
  el.value = max;
  expect(el.validity.valid).to.equal(true);
  await el.updateComplete;
  const date = el.shadowRoot!.querySelector('lr-date-input')!;
  await date.show();
  const picker = date.shadowRoot!.querySelector('lr-date-picker')!;
  await picker.updateComplete;
  const day = (iso: string) => picker.shadowRoot!.querySelector<HTMLButtonElement>(`[data-date="${iso}"]`)!;
  expect([day('2025-01-01').disabled, day('2025-01-02').disabled,
    day('2025-01-04').disabled, day('2025-01-05').disabled]).to.deep.equal([true, false, false, true]);
  day('2025-01-01').click();
  expect(el.value).to.equal('2025-01-04T23:45');
  day('2025-01-03').click();
  expect(new FormData(form).get('at')).to.equal('2025-01-03T23:45');
  el.timeZone = 'Pacific/Auckland';
  el.min = '2025-01-02T12:00:00Z';
  el.max = 'not a date';
  await el.updateComplete;
  expect([date.min, date.max]).to.deep.equal(['2025-01-03', '']);
  el.min = '';
  await el.updateComplete;
  expect(date.min).to.equal('');
});

it('anchors native validation in the date editor and projects a host description onto the group', async () => {
  const wrapper = await fixture<HTMLDivElement>(html`<div><p id="date-time-note">Office time</p>
    <lr-date-time-input required label="Meeting" aria-describedby="date-time-note"></lr-date-time-input></div>`);
  const el = wrapper.querySelector('lr-date-time-input')!;
  const date = el.shadowRoot!.querySelector('lr-date-input')!;
  await date.updateComplete;
  expect(resolveValidityAnchor(el) === date.input).to.equal(true);
  const group = el.shadowRoot!.querySelector<HTMLElement>('[role="group"]')!;
  const note = wrapper.querySelector('#date-time-note')!;
  const described = (): boolean => group.ariaDescribedByElements?.includes(note) === true ||
    (group.getAttribute('aria-describedby')?.split(/\s+/).includes(note.id) ?? false);
  expect(described()).to.equal(true);
  el.removeAttribute('aria-describedby');
  await waitUntil(() => !described());
});

it('keeps the nested calendar lifecycle events inside the field', async () => {
  const el = await fixture<HTMLElementTagNameMap['lr-date-time-input']>(html`
    <lr-date-time-input label="When" value="2025-01-02T10:30"></lr-date-time-input>`);
  const date = el.shadowRoot!.querySelector('lr-date-input')!;
  await date.updateComplete;
  const seen: string[] = [];
  for (const type of ['lr-show', 'lr-after-show', 'lr-hide', 'lr-after-hide', 'lr-clear'])
    el.addEventListener(type, () => seen.push(type));
  await date.show();
  await date.hide();
  date.clear();
  expect(seen).to.deep.equal([]);
});

it('paints both editors with the invalid border while the combined field is user-invalid', async () => {
  const el = await fixture<HTMLElementTagNameMap['lr-date-time-input']>(html`
    <lr-date-time-input required label="When" style="--lr-form-control-invalid-border-color: rgb(1, 2, 3)"></lr-date-time-input>`);
  const date = el.shadowRoot!.querySelector('lr-date-input')!;
  const time = el.shadowRoot!.querySelector('lr-time-input')!;
  await Promise.all([date.updateComplete, time.updateComplete]);
  const borders = (): boolean[] => [
    date.shadowRoot!.querySelector('[part="input-wrapper"]')!,
    time.shadowRoot!.querySelector('[part~="time-input"]')!,
  ].map((row) => getComputedStyle(row).borderTopColor === 'rgb(1, 2, 3)');
  expect(borders()).to.deep.equal([false, false]);
  el.dispatchEvent(new FocusEvent('focusout', { bubbles: true, composed: true }));
  await el.updateComplete;
  expect(borders()).to.deep.equal([true, true]);
});

it('reconciles a reverted invalid date draft on blur so subsequent time edits commit cleanly', async () => {
  const form = await fixture<HTMLFormElement>(html`<form>
    <lr-date-time-input name="at" label="When" locale="en-GB" value="2025-01-02T09:30"></lr-date-time-input>
  </form>`);
  const el = form.querySelector('lr-date-time-input')!;
  const date = el.shadowRoot!.querySelector('lr-date-input')!;
  const time = el.shadowRoot!.querySelector('lr-time-input')!;
  await Promise.all([date.updateComplete, time.updateComplete]);
  await focusByKeyboard(date.input!);
  const events: unknown[] = [];
  el.addEventListener('input', () => events.push(['input', el.value]));
  el.addEventListener('lr-input', event => events.push(['lr-input', event.detail]));
  el.addEventListener('change', () => events.push('change'));
  el.addEventListener('lr-change', () => events.push('lr-change'));
  date.input!.value = 'not-a-date';
  date.input!.dispatchEvent(new InputEvent('input', { bubbles: true, composed: true }));
  expect(el.validity.badInput).to.equal(true);
  expect(el.value).to.equal('');
  // Blurring reverts date.input.value back to its last committed date without emitting lr-change.
  date.input!.blur();
  await el.updateComplete;
  expect(el.validity.badInput, 'reverted draft clears badInput').to.equal(false);
  expect(el.value, 'reverted draft restores valid combined value').to.equal('2025-01-02T09:30');
  expect(new FormData(form).get('at')).to.equal('2025-01-02T09:30');
  expect(events).to.deep.equal([
    ['input', ''],
    ['lr-input', { value: '', previousValue: '2025-01-02T09:30' }],
    ['input', '2025-01-02T09:30'],
    ['lr-input', { value: '2025-01-02T09:30', previousValue: '' }],
  ]);
  const hour = time.shadowRoot!.querySelector<HTMLElement>('[data-segment="hour"]')!;
  await focusByKeyboard(hour);
  await sendKeys({ press: 'ArrowUp' });
  await el.updateComplete;
  expect(el.value).to.equal('2025-01-02T10:30');
  expect(new FormData(form).get('at')).to.equal('2025-01-02T10:30');
});

it('preserves a controlled write during draft restoration and reports the original input pair', async () => {
  const el = await fixture<HTMLElementTagNameMap['lr-date-time-input']>(html`
    <lr-date-time-input label="When" locale="en-GB" value="2025-01-02T09:30"></lr-date-time-input>`);
  const date = el.shadowRoot!.querySelector('lr-date-input')!;
  await date.updateComplete;
  await focusByKeyboard(date.input!);
  date.input!.value = 'not-a-date';
  date.input!.dispatchEvent(new InputEvent('input', { bubbles: true, composed: true }));
  const restored: string[] = [];
  el.addEventListener('input', () => { el.value = '2025-01-03T11:00'; });
  el.addEventListener('lr-input', event => restored.push(event.detail.value));
  date.input!.blur();
  await el.updateComplete;
  expect(restored).to.deep.equal(['2025-01-02T09:30']);
  expect(el.value).to.equal('2025-01-03T11:00');
  expect(date.value).to.equal('2025-01-03');
});

it('contains internal focus and blur transfers between the date and time editors', async () => {
  const wrapper = await fixture<HTMLDivElement>(html`<div>
    <lr-date-time-input label="When" value="2025-01-02T09:30"></lr-date-time-input>
    <button type="button">Outside</button>
  </div>`);
  const el = wrapper.querySelector('lr-date-time-input')!;
  const outside = wrapper.querySelector('button')!;
  const date = el.shadowRoot!.querySelector('lr-date-input')!;
  const time = el.shadowRoot!.querySelector('lr-time-input')!;
  await Promise.all([date.updateComplete, time.updateComplete]);
  const events: string[] = [];
  el.addEventListener('focus', () => events.push('focus'));
  el.addEventListener('blur', () => events.push('blur'));
  await focusByKeyboard(date.input!);
  const hour = time.shadowRoot!.querySelector<HTMLElement>('[data-segment="hour"]')!;
  // Tab forward through the internal calendar button into the time editor without leaving the host.
  for (let i = 0; i < 4 && time.shadowRoot!.activeElement !== hour; i++) {
    await sendKeys({ press: 'Tab' });
  }
  expect(time.shadowRoot!.activeElement === hour, 'focus reaches the hour segment').to.equal(true);
  expect(events, 'moving from date to time emits no intermediate blur or focus').to.deep.equal(['focus']);
  await focusByKeyboard(outside);
  expect(events, 'leaving the field emits one blur').to.deep.equal(['focus', 'blur']);
});

it('honors a pre-render host focus call only while the date-time input can be operated', async () => {
  const form = await fixture<HTMLFormElement>(html`<form>
    <button type="button">Outside</button><fieldset></fieldset>
  </form>`);
  const fieldset = form.querySelector('fieldset')!;
  const outside = form.querySelector('button')!;
  await focusByKeyboard(outside);
  const el = document.createElement('lr-date-time-input');
  el.label = 'Starts';
  fieldset.append(el);
  // Exercise the documented focus method before a nested date control exists.
  el.focus();
  await el.updateComplete;
  const date = el.shadowRoot!.querySelector('lr-date-input')!;
  await waitUntil(() => date.shadowRoot?.activeElement === date.input);
  expect(document.activeElement === el).to.equal(true);

  await focusByKeyboard(outside);
  fieldset.disabled = true;
  el.focus();
  await el.updateComplete;
  expect(document.activeElement === outside).to.equal(true);
  expect(el.matches(':focus-within')).to.equal(false);
});

it('keeps a controlled lr-input write through the same gesture\'s lr-change', async () => {
  const el = await fixture<HTMLElementTagNameMap['lr-date-time-input']>(html`
    <lr-date-time-input label="Meeting" value="2025-01-02T10:30"></lr-date-time-input>`);
  const time = el.shadowRoot!.querySelector('lr-time-input')!;
  await time.updateComplete;
  el.addEventListener('lr-input', () => { el.value = '2025-01-02T10:45'; });
  const hour = time.shadowRoot!.querySelector<HTMLElement>('[data-segment="hour"]')!;
  await focusByKeyboard(hour);
  await sendKeys({ press: 'ArrowUp' });
  await el.updateComplete;
  expect(el.value).to.equal('2025-01-02T10:45');
  expect(time.value).to.equal('10:45');
});

it('hands a registered message locale, not its Intl fallback, to both editors', async () => {
  registerLyraLocale('x-dti-catalog', { ...LYRA_DEFAULT_STRINGS, date: 'Jour X' });
  const el = await fixture<HTMLElementTagNameMap['lr-date-time-input']>(html`
    <lr-date-time-input locale="x-dti-catalog"></lr-date-time-input>`);
  const date = el.shadowRoot!.querySelector('lr-date-input')!;
  const time = el.shadowRoot!.querySelector('lr-time-input')!;
  expect(date.getAttribute('aria-label')).to.equal('Jour X');
  expect(date.locale).to.equal('x-dti-catalog');
  expect(time.locale).to.equal('x-dti-catalog');
});

it('revalidates as soon as readonly changes, before the next render', async () => {
  const el = await fixture<HTMLElementTagNameMap['lr-date-time-input']>(html`
    <lr-date-time-input label="Meeting" required></lr-date-time-input>`);
  el.reportValidity();
  await el.updateComplete;
  const group = el.shadowRoot!.querySelector('[role="group"]')!;
  expect(group.getAttribute('aria-invalid')).to.equal('true');
  el.readonly = true;
  expect(el.checkValidity()).to.equal(true);
  await el.updateComplete;
  expect(group.getAttribute('aria-invalid')).to.equal('false');
  el.readonly = false;
  expect(el.checkValidity()).to.equal(false);
  await el.updateComplete;
  expect(group.getAttribute('aria-invalid')).to.equal('true');
  expect(el.shadowRoot!.querySelector('[part="error"]')!.textContent!.trim()).to.not.equal('');
});

it('lets a slotted error message replace the surfaced validation message instead of concatenating', async () => {
  const el = await fixture<HTMLElementTagNameMap['lr-date-time-input']>(html`
    <lr-date-time-input label="Meeting" required>
      <span slot="error">Choose another time</span>
    </lr-date-time-input>`);
  el.reportValidity();
  await el.updateComplete;
  const errorEl = el.shadowRoot!.querySelector<HTMLElement>('[part="error"]')!;
  const ownText = Array.from(errorEl.childNodes)
    .filter((node) => node.nodeType === Node.TEXT_NODE)
    .map((node) => node.textContent ?? '')
    .join('')
    .trim();
  expect(ownText).to.equal('');
});

it('cascades form.reset() to shadow date/time editors, clearing interaction state and closing popups while restoring default', async () => {
  const form = await fixture<HTMLFormElement>(html`<form>
    <lr-date-time-input name="when" label="When" value="2025-05-01T10:30" required></lr-date-time-input>
  </form>`);
  const el = form.querySelector<HTMLElementTagNameMap['lr-date-time-input']>('lr-date-time-input')!;
  await el.updateComplete;
  const dateField = el.shadowRoot!.querySelector<HTMLElement & { open: boolean; show: () => Promise<void>; reportValidity: () => boolean; value: string; updateComplete: Promise<unknown> }>('lr-date-input')!;
  const timeField = el.shadowRoot!.querySelector<HTMLElement & { open: boolean; show: () => Promise<void>; reportValidity: () => boolean; value: string; updateComplete: Promise<unknown> }>('lr-time-input')!;
  await Promise.all([dateField.updateComplete, timeField.updateComplete]);

  // Simulate interacted editors with an open popup and cleared invalid host value.
  dateField.value = '';
  timeField.value = '';
  dateField.reportValidity();
  timeField.reportValidity();
  await dateField.show();
  expect(dateField.open).to.equal(true);
  el.value = '';
  el.reportValidity();
  await el.updateComplete;
  expect(el.matches(':state(user-invalid)')).to.equal(true);

  form.reset();
  await Promise.all([el.updateComplete, dateField.updateComplete, timeField.updateComplete]);
  expect(el.value).to.equal('2025-05-01T10:30');
  expect(dateField.value).to.equal('2025-05-01');
  expect(timeField.value).to.equal('10:30');
  expect(el.matches(':state(user-invalid)')).to.equal(false);
  expect(dateField.matches(':state(user-invalid)')).to.equal(false);
  expect(timeField.matches(':state(user-invalid)')).to.equal(false);
  expect(dateField.hasAttribute('data-invalid')).to.equal(false);
  expect(dateField.open).to.equal(false);
});

it('uses dedicated localized dateTimeInputInvalid copy in English, registered catalogs, and .strings', async () => {
  const el = await fixture<HTMLElementTagNameMap['lr-date-time-input']>(html`
    <lr-date-time-input label="Meeting" value="2024-03-10T02:30" time-zone="America/New_York"></lr-date-time-input>
  `);
  expect(el.validity.badInput).to.equal(true);
  expect(el.validationMessage).to.equal('Enter a valid date and time.');

  el.locale = 'fr';
  await el.updateComplete;
  expect(el.validationMessage).to.equal('Saisissez une date et une heure valides.');

  el.strings = { dateTimeInputInvalid: 'Date et heure non valides.' };
  await el.updateComplete;
  expect(el.validationMessage).to.equal('Date et heure non valides.');
});

it('forwards size, appearance, pill, clearable, labelDisplay, and labelPlacement and exposes static validators and focus/blur events', async () => {
  const wrap = await fixture<HTMLDivElement>(html`
    <div>
      <lr-date-time-input
        label="Appointment"
        size="l"
        appearance="filled"
        pill
        clearable
        label-display="hidden"
        label-placement="start"
        value="2026-06-15T10:30"
      ></lr-date-time-input>
      <button id="outside" type="button">Outside</button>
    </div>
  `);
  const el = wrap.querySelector<HTMLElementTagNameMap['lr-date-time-input']>('lr-date-time-input')!;
  const outside = wrap.querySelector<HTMLButtonElement>('#outside')!;
  await el.updateComplete;

  const ctor = el.constructor as { validators?: unknown[] };
  expect(Array.isArray(ctor.validators) && ctor.validators.length > 0).to.equal(true);

  const dateField = el.shadowRoot!.querySelector<
    HTMLElement & { size: string; appearance: string; pill: boolean; clearable: boolean }
  >('lr-date-input')!;
  const timeField = el.shadowRoot!.querySelector<
    HTMLElement & { size: string; appearance: string; pill: boolean; clearable: boolean }
  >('lr-time-input')!;

  expect([el.size, el.appearance, el.pill, el.clearable, el.withClear, el.labelDisplay, el.labelPlacement]).to.deep.equal([
    'l', 'filled', true, true, true, 'hidden', 'start',
  ]);
  expect([dateField.size, dateField.appearance, dateField.pill, dateField.clearable]).to.deep.equal([
    'l', 'filled', true, true,
  ]);
  expect([timeField.size, timeField.appearance, timeField.pill, timeField.clearable]).to.deep.equal([
    'l', 'filled', true, true,
  ]);

  // with-clear canonical reflection, synced clearable alias, and invalid closed-set normalization
  expect(el.hasAttribute('with-clear')).to.equal(true);
  el.withClear = false;
  await el.updateComplete;
  expect([el.clearable, el.withClear, el.hasAttribute('with-clear'), dateField.clearable, timeField.clearable]).to.deep.equal([
    false, false, false, false, false,
  ]);
  el.setAttribute('with-clear', '');
  await el.updateComplete;
  expect([el.clearable, el.withClear, el.hasAttribute('with-clear')]).to.deep.equal([true, true, true]);

  const clearSync = await fixture<HTMLElementTagNameMap['lr-date-time-input']>(html`
    <lr-date-time-input label="Sync"></lr-date-time-input>
  `);
  clearSync.clearable = true;
  await clearSync.updateComplete;
  expect([
    clearSync.withClear,
    clearSync.clearable,
    clearSync.hasAttribute('with-clear'),
    clearSync.hasAttribute('clearable'),
  ]).to.deep.equal([true, true, true, false]);
  clearSync.withClear = false;
  await clearSync.updateComplete;
  expect([
    clearSync.withClear,
    clearSync.clearable,
    clearSync.hasAttribute('with-clear'),
    clearSync.hasAttribute('clearable'),
  ]).to.deep.equal([false, false, false, false]);

  el.setAttribute('size', 'bogus');
  el.setAttribute('appearance', 'bogus');
  el.setAttribute('label-display', 'bogus');
  el.setAttribute('label-placement', 'bogus');
  await el.updateComplete;
  expect([el.size, el.appearance, el.labelDisplay, el.labelPlacement]).to.deep.equal(['m', 'outlined', 'visible', 'top']);

  // No-op reassignments keep values stable without throwing or dirtying state.
  el.size = 'm';
  el.appearance = 'outlined';
  el.labelDisplay = 'visible';
  el.labelPlacement = 'top';
  expect([el.size, el.appearance, el.labelDisplay, el.labelPlacement]).to.deep.equal(['m', 'outlined', 'visible', 'top']);

  // Typed focus/blur events fire at the host boundary.
  let focusCount = 0;
  let blurCount = 0;
  el.addEventListener('focus', (event) => {
    expect(event.type).to.equal('focus');
    focusCount += 1;
  });
  el.addEventListener('blur', (event) => {
    expect(event.type).to.equal('blur');
    blurCount += 1;
  });
  el.focus();
  expect(focusCount).to.equal(1);
  outside.focus();
  expect(blurCount).to.equal(1);
});

it('forwards primary date and time editor surfaces through prefixed exportparts', async () => {
  const wrap = await fixture<HTMLDivElement>(html`
    <div>
      <style>
        lr-date-time-input.styled::part(date-input-wrapper) { letter-spacing: 3px; }
        lr-date-time-input.styled::part(date-input) { word-spacing: 5px; }
        lr-date-time-input.styled::part(date-clear-button) { opacity: 0.75; }
        lr-date-time-input.styled::part(date-expand-button) { opacity: 0.8; }
        lr-date-time-input.styled::part(time-input-wrapper) { letter-spacing: 4px; }
        lr-date-time-input.styled::part(time-segment) { word-spacing: 6px; }
        lr-date-time-input.styled::part(time-clear-button) { opacity: 0.7; }
        lr-date-time-input.styled::part(time-expand-button) { opacity: 0.85; }
      </style>
      <lr-date-time-input class="styled" clearable value="2026-06-15T10:30"></lr-date-time-input>
    </div>
  `);
  const el = wrap.querySelector<HTMLElementTagNameMap['lr-date-time-input']>('lr-date-time-input')!;
  await el.updateComplete;
  const dateField = el.shadowRoot!.querySelector<HTMLElement & { updateComplete: Promise<boolean> }>('lr-date-input')!;
  const timeField = el.shadowRoot!.querySelector<HTMLElement & { updateComplete: Promise<boolean> }>('lr-time-input')!;
  await Promise.all([dateField.updateComplete, timeField.updateComplete]);

  expect(getComputedStyle(dateField.shadowRoot!.querySelector('[part~="input-wrapper"]')!).letterSpacing).to.equal('3px');
  expect(getComputedStyle(dateField.shadowRoot!.querySelector('[part~="input"]')!).wordSpacing).to.equal('5px');
  expect(getComputedStyle(dateField.shadowRoot!.querySelector('[part~="clear-button"]')!).opacity).to.equal('0.75');
  expect(getComputedStyle(dateField.shadowRoot!.querySelector('[part~="expand-button"]')!).opacity).to.equal('0.8');
  expect(getComputedStyle(timeField.shadowRoot!.querySelector('[part~="input-wrapper"]')!).letterSpacing).to.equal('4px');
  expect(getComputedStyle(timeField.shadowRoot!.querySelector('[part~="segment"]')!).wordSpacing).to.equal('6px');
  expect(getComputedStyle(timeField.shadowRoot!.querySelector('[part~="clear-button"]')!).opacity).to.equal('0.7');
  expect(getComputedStyle(timeField.shadowRoot!.querySelector('[part~="expand-button"]')!).opacity).to.equal('0.85');
});

it('renders form-control chrome layouts for label-placement="start", label-display="hidden", and hint/error slots', async () => {
  const wrap = await fixture<HTMLDivElement>(html`
    <div style="inline-size: 640px">
      <lr-date-time-input
        label="Scheduled time"
        hint="Uses local clock"
        error-text="Required slot error"
        label-placement="start"
      ><span slot="hint"> extra hint</span><span slot="error"> extra error</span></lr-date-time-input>
    </div>
  `);
  const el = wrap.querySelector<HTMLElementTagNameMap['lr-date-time-input']>('lr-date-time-input')!;
  await el.updateComplete;

  const labelEl = el.shadowRoot!.querySelector<HTMLElement>('[part="form-control-label"]')!;
  const baseEl = el.shadowRoot!.querySelector<HTMLElement>('[part="base"]')!;
  const hintEl = el.shadowRoot!.querySelector<HTMLElement>('[part="hint"]')!;
  const errorEl = el.shadowRoot!.querySelector<HTMLElement>('[part="error"]')!;
  const groupEl = el.shadowRoot!.querySelector<HTMLElement>('[role="group"]')!;

  // Wide label-placement="start": label sits inline-start beside the editors; hint/error indent under editors.
  expect(labelEl.getBoundingClientRect().right).to.be.at.most(baseEl.getBoundingClientRect().left + 1);
  expect(parseFloat(getComputedStyle(hintEl).paddingInlineStart)).to.be.greaterThan(0);
  expect(parseFloat(getComputedStyle(errorEl).paddingInlineStart)).to.be.greaterThan(0);

  // Sibling slot semantics from renderFormControlHintError(): property text and slotted node coexist.
  expect(hintEl.textContent).to.include('Uses local clock');
  expect(hintEl.querySelector<HTMLSlotElement>('slot[name="hint"]')!.assignedElements().length).to.equal(1);
  expect(errorEl.textContent).to.include('Required slot error');
  expect(errorEl.querySelector<HTMLSlotElement>('slot[name="error"]')!.assignedElements().length).to.equal(1);

  // Narrow width collapses start-placed label above the editors.
  wrap.style.inlineSize = '240px';
  await el.updateComplete;
  expect(labelEl.getBoundingClientRect().bottom).to.be.at.most(baseEl.getBoundingClientRect().top + 1);

  // label-display="hidden" visually hides only the label while preserving aria-labelledby and hint/error visibility.
  wrap.style.inlineSize = '640px';
  el.labelDisplay = 'hidden';
  await el.updateComplete;
  expect(labelEl.getBoundingClientRect().width).to.be.at.most(1);
  expect(groupEl.getAttribute('aria-labelledby')).to.equal('date-time-label');
  expect(hintEl.getBoundingClientRect().height).to.be.greaterThan(0);
  expect(errorEl.getBoundingClientRect().height).to.be.greaterThan(0);

  // Direct JS invalid writes normalize cleanly.
  el.size = 'bogus' as typeof el.size;
  el.appearance = 'bogus' as typeof el.appearance;
  el.labelDisplay = 'bogus' as typeof el.labelDisplay;
  el.labelPlacement = 'bogus' as typeof el.labelPlacement;
  await el.updateComplete;
  expect([el.size, el.appearance, el.labelDisplay, el.labelPlacement]).to.deep.equal([
    'm', 'outlined', 'visible', 'top',
  ]);
  expect([
    el.getAttribute('size'),
    el.getAttribute('appearance'),
    el.getAttribute('label-display'),
    el.getAttribute('label-placement'),
  ]).to.deep.equal(['m', 'outlined', 'visible', 'top']);
});

it('accepts a time on a step with fractions of a millisecond in both the field and its clock', async () => {
  const el = await fixture<HTMLElementTagNameMap['lr-date-time-input']>(html`<lr-date-time-input label="Meeting"
    min="2025-01-01T00:00" step="0.0035" value="2025-01-02T00:00:01"></lr-date-time-input>`);
  await el.updateComplete;
  const clock = el.shadowRoot!.querySelector('lr-time-input')!;
  await clock.updateComplete;
  expect(el.validity.stepMismatch).to.equal(false);
  expect(clock.validity.stepMismatch).to.equal(false);
});

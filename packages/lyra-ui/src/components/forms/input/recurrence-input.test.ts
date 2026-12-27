import { expect, fixture, html, oneEvent } from '@open-wc/testing';
import { describeRecurrence, type LyraRecurrenceInput } from '../../lr-recurrence-input.js';
import { nextRecurrences } from './recurrence.js';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';

describe('lr-recurrence-input', () => {
  it('describes named ranges in the chosen locale', () => {
    expect(describeRecurrence('0 9 * JAN mon-fri', 'fr')).to.include('vendredi');
    expect(describeRecurrence('0 9 * JAN mon-fri', 'fr')).to.include('janvier');
    expect(describeRecurrence('61 * * * *', 'en')).to.equal('');
  });

  it('skips missing wall times and emits both repeated instants', () => {
    const next = (date: string, value: string) => nextRecurrences(value, 'America/New_York', new Date(date), 2)
      .map(instant => instant.toISOString());
    expect(next('2024-03-09T12:00Z', '30 2 * * *')).to.deep.equal(['2024-03-11T06:30:00.000Z', '2024-03-12T06:30:00.000Z']);
    expect(next('2024-11-03T00:00Z', '30 1 * * *')).to.deep.equal(['2024-11-03T05:30:00.000Z', '2024-11-03T06:30:00.000Z']);
  });

  it('handles impossible dates, leap centuries and alternative day restrictions', () => {
    const next = (expr: string) => nextRecurrences(expr, 'UTC', new Date('2096-03-01T00:00Z'), 1)
      .map(instant => instant.toISOString());
    expect(next('0 0 31 FEB *')).to.deep.equal([]);
    expect(next('0 0 29 FEB *')).to.deep.equal(['2104-02-29T00:00:00.000Z']);
    expect(next('0 0 1 MAR FRI')).to.deep.equal(['2096-03-02T00:00:00.000Z']);
  });

  it('submits and resets the expression, validates edits and keeps presets optional', async () => {
    const form = await fixture<HTMLFormElement>(html`<form><lr-recurrence-input name="schedule"
      value="0 9 * * MON" label="Schedule"></lr-recurrence-input></form>`);
    const el = form.querySelector<LyraRecurrenceInput>('lr-recurrence-input')!;
    await el.updateComplete;
    expect(new FormData(form).get('schedule')).to.equal('0 9 * * MON');
    expect(el.shadowRoot!.querySelectorAll('time').length).to.equal(3);
    expect(el.shadowRoot!.querySelectorAll('select').length).to.equal(0);
    const input = el.shadowRoot!.querySelector('input')!;
    el.strings = { valueInvalid: 'Check the schedule' };
    const pending = oneEvent(el, 'lr-change');
    input.value = '99 9 * * *';
    input.dispatchEvent(new Event('change'));
    expect((await pending).detail).to.deep.equal({ value: '99 9 * * *', valid: false });
    await el.updateComplete;
    expect(el.validationMessage).to.equal('Check the schedule');
    expect(el.shadowRoot!.querySelector('[part="description"]')!.textContent).to.equal('Check the schedule');
    form.reset();
    expect(el.value).to.equal('0 9 * * MON');
    el.withPresets = true;
    el.previewCount = 0;
    await el.updateComplete;
    const select = el.shadowRoot!.querySelector('select')!;
    expect(select.options.length).to.equal(6);
    const presetEvents: { type: string; detail?: unknown }[] = [];
    for (const type of ['input', 'lr-input', 'change', 'lr-change']) {
      el.addEventListener(type, event => {
        presetEvents.push(event instanceof CustomEvent ? { type, detail: event.detail } : { type });
      }, { once: true });
    }
    select.value = '0 0 1 * *';
    select.dispatchEvent(new Event('input', { bubbles: true, composed: true }));
    expect(presetEvents).to.deep.equal([]);
    expect(new FormData(form).get('schedule')).to.equal('0 9 * * MON');
    select.dispatchEvent(new Event('change'));
    expect(presetEvents).to.deep.equal([
      { type: 'input' },
      { type: 'lr-input', detail: { value: '0 0 1 * *' } },
      { type: 'change' },
      { type: 'lr-change', detail: { value: '0 0 1 * *', valid: true } },
    ]);
    expect(new FormData(form).get('schedule')).to.equal('0 0 1 * *');
    await el.updateComplete;
    expect(el.shadowRoot!.querySelectorAll('time').length).to.equal(0);
    await expect(el).to.be.accessible();
    el.timeZone = 'Invalid/Zone';
    await el.updateComplete;
    expect(el.validity.badInput).to.equal(true);
  });
});

it('bounds preview work for oversized and nonfinite programmatic counts', async () => {
  const field = await fixture<LyraRecurrenceInput>(html`<lr-recurrence-input value="* * * * *"></lr-recurrence-input>`);
  field.previewCount = 1000;
  await field.updateComplete;
  expect(field.shadowRoot!.querySelectorAll('time').length).to.equal(10);
  field.previewCount = Infinity;
  await field.updateComplete;
  expect(field.shadowRoot!.querySelectorAll('time').length).to.equal(0);
});

it('finds wall times after an evening transition in a negative-offset zone', () => {
  const wall = (instant: Date): string => {
    const parts = Object.fromEntries(new Intl.DateTimeFormat('en-US', {
      timeZone: 'Pacific/Easter', year: 'numeric', month: '2-digit', day: '2-digit',
      hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
    }).formatToParts(instant).map(part => [part.type, part.value]));
    return `${parts['year']}-${parts['month']}-${parts['day']} ${parts['hour']}:${parts['minute']}`;
  };
  const after = new Date('2024-04-06T12:00:00Z');
  expect(nextRecurrences('30 23 * * *', 'Pacific/Easter', after, 1).map(wall)).to.deep.equal(['2024-04-06 23:30']);
  const repeated = nextRecurrences('30 21 * * *', 'Pacific/Easter', after, 2);
  expect(repeated.map(wall)).to.deep.equal(['2024-04-06 21:30', '2024-04-06 21:30']);
  expect(repeated[1]!.getTime() - repeated[0]!.getTime()).to.equal(3_600_000);
});

describe('lr-recurrence-input presets', () => {
  const pick = (el: LyraRecurrenceInput, value: string): void => {
    const select = el.shadowRoot!.querySelector('select')!;
    select.value = value;
    select.dispatchEvent(new Event('change'));
  };

  it('routes preset picks through the cancelable change request', async () => {
    const el = await fixture<LyraRecurrenceInput>(html`<lr-recurrence-input with-presets label="Schedule"
      value="5 4 * * *" preview-count="0"></lr-recurrence-input>`);
    const commits: string[] = [];
    el.addEventListener('change', () => commits.push('change'));
    el.addEventListener('lr-change-request', event => event.preventDefault(), { once: true });
    pick(el, '0 0 1 * *');
    expect(el.value).to.equal('5 4 * * *');
    expect(commits).to.deep.equal([]);
    await el.updateComplete;
    expect(el.shadowRoot!.querySelector('select')!.selectedIndex).to.equal(0);
    pick(el, '0 * * * *');
    expect(el.value).to.equal('0 * * * *');
    expect(commits).to.deep.equal(['change']);
  });

  it('paints the selector as a pointer target and dims it while read-only', async () => {
    const el = await fixture<LyraRecurrenceInput>(html`<lr-recurrence-input with-presets label="Schedule"></lr-recurrence-input>`);
    const select = el.shadowRoot!.querySelector('select')!;
    expect(getComputedStyle(select).cursor).to.equal('pointer');
    expect(getComputedStyle(select).transitionProperty.split(',').map(name => name.trim())).to.include('border-color');
    el.readonly = true;
    await el.updateComplete;
    expect(getComputedStyle(select).cursor).to.equal('not-allowed');
    expect(Number(getComputedStyle(select).opacity)).to.be.lessThan(1);
  });

  it('labels the preset selector with the generic select string and describes every preset consistently', async () => {
    const el = await fixture<LyraRecurrenceInput>(
      html`<lr-recurrence-input with-presets label="Schedule" locale="en-US" preview-count="0"></lr-recurrence-input>`,
    );
    const select = el.shadowRoot!.querySelector<HTMLSelectElement>('[part="presets"]')!;
    expect(select.getAttribute('aria-label')).to.equal('Select');
    expect(select.options[0]!.textContent!.trim()).to.equal('Select');
    expect(select.getAttribute('aria-label')).to.not.equal('Select period');

    const expressions = ['0 * * * *', '0 0 * * *', '0 0 * * MON-FRI', '0 0 * * MON', '0 0 1 * *'];
    const labels = Array.from(select.options)
      .slice(1)
      .map((option) => option.textContent!.trim());
    expect(labels).to.deep.equal(expressions.map((expr) => describeRecurrence(expr, 'en-US')));
    expect(labels[0]).to.not.equal('1 hour');

    el.strings = { select: 'Choose preset' };
    await el.updateComplete;
    expect(select.getAttribute('aria-label')).to.equal('Choose preset');
    expect(select.options[0]!.textContent!.trim()).to.equal('Choose preset');

    el.locale = 'fr-FR';
    await el.updateComplete;
    const frenchLabels = Array.from(select.options)
      .slice(1)
      .map((option) => option.textContent!.trim());
    expect(frenchLabels).to.deep.equal(expressions.map((expr) => describeRecurrence(expr, 'fr-FR')));
  });
});

it('restores UTC when time-zone is removed and refreshes the invalid presentation on a zone change', async () => {
  const el = await fixture<LyraRecurrenceInput>(html`<lr-recurrence-input label="Schedule" value="0 9 * * *"
    time-zone="Europe/Paris" preview-count="0"></lr-recurrence-input>`);
  el.removeAttribute('time-zone');
  await el.updateComplete;
  expect(el.timeZone).to.equal('UTC');
  expect(el.validity.valid).to.equal(true);
  await focusByKeyboard(el.input!);
  el.blur();
  await el.updateComplete;
  expect(el.input!.getAttribute('aria-invalid')).to.equal('false');
  el.timeZone = 'Invalid/Zone';
  await el.updateComplete;
  expect(el.validity.badInput).to.equal(true);
  expect(el.input!.getAttribute('aria-invalid')).to.equal('true');
  expect(el.hasAttribute('data-invalid')).to.equal(true);
});

it('ignores a stale preset change in the same task as readonly and keeps the reset default', async () => {
  const form = await fixture<HTMLFormElement>(html`<form><lr-recurrence-input name="schedule"
    with-presets label="Schedule" preview-count="0" value="0 * * * *"></lr-recurrence-input></form>`);
  const el = form.querySelector('lr-recurrence-input')!;
  const select = el.shadowRoot!.querySelector<HTMLSelectElement>('[part="presets"]')!;
  const changes: string[] = [];
  el.addEventListener('lr-change', event => changes.push(event.detail.value));
  const choose = (value: string): void => {
    select.value = value;
    select.dispatchEvent(new Event('change'));
  };
  choose('0 * * * *');
  choose('');
  el.readonly = true;
  choose('0 0 1 * *');
  await el.updateComplete;
  expect(el.value).to.equal('0 * * * *');
  expect(select.value).to.equal('0 * * * *');
  expect(new FormData(form).get('schedule')).to.equal('0 * * * *');
  expect(changes).to.deep.equal([]);

  el.readonly = false;
  await el.updateComplete;
  choose('0 0 1 * *');
  expect(changes).to.deep.equal(['0 0 1 * *']);
  form.reset();
  await el.updateComplete;
  expect(select.value).to.equal('0 * * * *');
  expect(new FormData(form).get('schedule')).to.equal('0 * * * *');
  expect(changes).to.deep.equal(['0 0 1 * *']);
});

it('synchronizes the native input in the same task when writing an invalid recurrence', async () => {
  const el = await fixture<LyraRecurrenceInput>(
    html`<lr-recurrence-input label="Schedule" value="0 0 * * *"></lr-recurrence-input>`,
  );
  await el.updateComplete;
  el.value = 'bad';
  expect(el.validity.badInput).to.equal(true);
  expect(el.input!.value).to.equal('bad');
  el.setSelectionRange(0, 1);
  expect([el.selectionStart, el.selectionEnd]).to.deep.equal([0, 1]);
  el.setRangeText('X', 0, 1);
  expect(el.value).to.equal('Xad');
  await el.updateComplete;
  expect(el.input!.value).to.equal('Xad');
});

it('does not throw when pre-populated server preview times meet an invalid time zone', async () => {
  const el = await fixture<LyraRecurrenceInput>(
    html`<lr-recurrence-input label="Schedule" value="0 0 * * *" time-zone="UTC" preview-count="2"></lr-recurrence-input>`,
  );
  await el.updateComplete;
  (el as unknown as { serverTimes?: Date[] }).serverTimes = [new Date('2026-01-01T00:00:00Z')];
  el.timeZone = 'Invalid/Zone';
  await el.updateComplete;
  expect(el.validity.badInput).to.equal(true);
  expect(el.shadowRoot!.querySelectorAll('[part="preview"] time').length).to.equal(0);
});

it('declares recurrence validity attributes without type and narrows lr-change listener detail', async () => {
  const Ctor = customElements.get('lr-recurrence-input') as unknown as {
    validators: ReadonlyArray<{ observedAttributes?: readonly string[] }>;
  };
  const attrs = Ctor.validators[0]?.observedAttributes ?? [];
  expect(attrs).to.include('match');
  expect(attrs).to.include('time-zone');
  expect(attrs).to.not.include('type');

  const el = await fixture<LyraRecurrenceInput>(html`<lr-recurrence-input label="Schedule"></lr-recurrence-input>`);
  const seen: Array<{ value: string; valid: boolean }> = [];
  const onChange = (event: CustomEvent<{ value: string; valid: boolean }>) => {
    const valid: boolean = event.detail.valid;
    seen.push({ value: event.detail.value, valid });
  };
  el.addEventListener('lr-change', onChange);
  el.dispatchEvent(new CustomEvent('lr-change', { detail: { value: '0 9 * * 1-5', valid: true } }));
  el.removeEventListener('lr-change', onChange);
  el.dispatchEvent(new CustomEvent('lr-change', { detail: { value: 'invalid', valid: false } }));
  expect(seen).to.deep.equal([{ value: '0 9 * * 1-5', valid: true }]);
});

it('reports a picked preset that breaks the pattern as invalid after an input listener restored the value', async () => {
  const el = await fixture<LyraRecurrenceInput>(html`<lr-recurrence-input with-presets pattern="0 0 .+" value="0 0 * * *" label="Schedule"></lr-recurrence-input>`);
  const select = el.shadowRoot!.querySelector('select')!;
  const details: Array<{ value: string; valid: boolean }> = [];
  el.addEventListener('lr-change', (event) => details.push((event as CustomEvent<{ value: string; valid: boolean }>).detail));
  el.addEventListener('lr-input', () => { el.value = '0 0 * * *'; });
  select.value = '0 * * * *';
  select.dispatchEvent(new Event('change', { bubbles: true }));
  expect(details).to.deep.equal([{ value: '0 * * * *', valid: false }]);
});

it('reports each pick with its own validity when an input listener picks another preset', async () => {
  const el = await fixture<LyraRecurrenceInput>(html`<lr-recurrence-input with-presets pattern="0 0 .+" value="0 0 * * *" label="Schedule"></lr-recurrence-input>`);
  const select = el.shadowRoot!.querySelector('select')!;
  const pick = (value: string): void => {
    select.value = value;
    select.dispatchEvent(new Event('change', { bubbles: true }));
  };
  const details: Array<{ value: string; valid: boolean }> = [];
  el.addEventListener('lr-change', (event) => details.push((event as CustomEvent<{ value: string; valid: boolean }>).detail));
  el.addEventListener('lr-input', () => pick('0 * * * *'), { once: true });
  pick('0 0 1 * *');
  expect(details).to.deep.equal([{ value: '0 * * * *', valid: false }, { value: '0 0 1 * *', valid: true }]);
});

for (const inForm of [false, true]) for (const inListener of [false, true]) {
  it(`judges a pick by a pattern set just before it (${inForm ? 'in' : 'outside'} a form${inListener ? ', by an input listener' : ''})`, async () => {
    const root = await fixture<HTMLElement>(inForm
      ? html`<form><lr-recurrence-input with-presets value="0 0 * * *" label="Schedule"></lr-recurrence-input></form>`
      : html`<div><lr-recurrence-input with-presets value="0 0 * * *" label="Schedule"></lr-recurrence-input></div>`);
    const el = root.querySelector<LyraRecurrenceInput>('lr-recurrence-input')!;
    const select = el.shadowRoot!.querySelector('select')!;
    const details: Array<{ value: string; valid: boolean }> = [];
    el.addEventListener('lr-change', (event) => details.push((event as CustomEvent<{ value: string; valid: boolean }>).detail));
    const constrain = (): void => { el.pattern = '0 0 .+'; };
    if (inListener) el.addEventListener('lr-input', constrain, { once: true });
    else constrain();
    select.value = '0 * * * *';
    select.dispatchEvent(new Event('change', { bubbles: true }));
    expect(details).to.deep.equal([{ value: '0 * * * *', valid: false }]);
    await el.updateComplete;
    expect([el.value, select.value, el.checkValidity()]).to.deep.equal(['0 * * * *', '0 * * * *', false]);
  });
}

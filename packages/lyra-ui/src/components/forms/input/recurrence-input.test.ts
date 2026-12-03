import { expect, fixture, html, oneEvent } from '@open-wc/testing';
import { describeRecurrence, type LyraRecurrenceInput } from '../../lr-recurrence-input.js';
import { nextRecurrences } from './recurrence.js';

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

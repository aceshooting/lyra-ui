import { expect, fixture, html } from '@open-wc/testing';
import { sendKeys } from '@web/test-runner-commands';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import '../../lr-date-time-input.js';

type Field = HTMLElementTagNameMap['lr-date-time-input'];

async function editors(template: ReturnType<typeof html>) {
  const el = await fixture<Field>(template);
  const date = el.shadowRoot!.querySelector('lr-date-input')!;
  const time = el.shadowRoot!.querySelector('lr-time-input')!;
  await Promise.all([date.updateComplete, time.updateComplete]);
  const type = (text: string): void => {
    date.input!.value = text;
    date.input!.dispatchEvent(new InputEvent('input', { bubbles: true, composed: true }));
  };
  const stepHour = async (key: string): Promise<void> => {
    await focusByKeyboard(time.shadowRoot!.querySelector<HTMLElement>('[data-segment="hour"]')!);
    await sendKeys({ press: key });
    await el.updateComplete;
  };
  return { el, date, time, type, stepHour };
}

describe('lr-date-time-input date drafts', () => {
  it('keeps the field incomplete while the clock changes around an unfinished date, then combines both', async () => {
    const { el, date, type, stepHour } = await editors(html`<lr-date-time-input label="When" locale="en-GB" value="2025-01-02T09:30"></lr-date-time-input>`);
    await focusByKeyboard(date.input!);
    type('03/01/');
    expect(el.value).to.equal('');
    expect(el.validity.badInput).to.equal(true);
    type('03/01/2025');
    await stepHour('ArrowUp');
    expect(el.value).to.equal('2025-01-03T10:30');
    expect(el.validity.valid).to.equal(true);
  });

  it('keeps the later repeated hour when an unfinished edit returns to the original date', async () => {
    const { el, date, type } = await editors(html`
      <lr-date-time-input label="When" locale="en-GB" time-zone="America/New_York"
        value="2024-11-03T01:30-05:00"></lr-date-time-input>`);
    const changes: string[] = [];
    el.addEventListener('lr-change', event => changes.push(event.detail.value));
    await focusByKeyboard(date.input!);
    type('03/11/');
    expect(el.value).to.equal('');
    type('03/11/2024');
    expect(el.value).to.equal('2024-11-03T06:30:00.000Z');
    date.input!.blur();
    await el.updateComplete;
    expect(el.value).to.equal('2024-11-03T06:30:00.000Z');
    expect(changes).to.deep.equal([]);
  });

  it('leaves an empty field empty when an abandoned draft is dropped', async () => {
    const { el, date, type } = await editors(html`<lr-date-time-input label="When" locale="en-GB"></lr-date-time-input>`);
    await focusByKeyboard(date.input!);
    type('nonsense');
    expect(el.validity.badInput).to.equal(true);
    date.input!.blur();
    await el.updateComplete;
    expect(el.value).to.equal('');
  });

  it('reads an unfinished date as incomplete when only the clock is edited', async () => {
    const { el, time, type } = await editors(html`<lr-date-time-input label="When" locale="en-GB" value="2025-01-02T09:30"></lr-date-time-input>`);
    type('soon');
    const inputs: string[] = [];
    el.addEventListener('lr-input', (event) => { inputs.push(event.detail.value); });
    time.value = '11:00';
    time.dispatchEvent(new CustomEvent('lr-input', { detail: { value: '11:00', previousValue: '09:30' }, bubbles: true, composed: true }));
    expect(inputs).to.deep.equal(['']);
    expect(el.validity.badInput).to.equal(true);
    type('02/01/2025');
    expect(el.value).to.equal('2025-01-02T11:00');
  });
});

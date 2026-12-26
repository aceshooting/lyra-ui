import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import { sendKeys } from '@web/test-runner-commands';
import type { TemplateResult } from 'lit';
import { focusByKeyboard } from '../../../test/wtr-focus.js';
import '../lr-country-picker.js';
import '../lr-period-picker.js';
import type { LyraCombobox } from './combobox/combobox.class.js';
import type { LyraDatePicker } from './date-picker/date-picker.class.js';

type Picker = HTMLElement & { value: string; updateComplete: Promise<unknown> };

/** Records every request that reaches the host and refuses the first one. */
function refuseFirst(el: Picker, capture: boolean): unknown[] {
  const seen: unknown[] = [];
  el.addEventListener('lr-change-request', (event) => {
    const { value, previousValue } = (event as CustomEvent<{ value: unknown; previousValue: unknown }>).detail;
    seen.push([value, previousValue]);
  }, { capture });
  el.addEventListener('lr-change-request', (event) => { event.preventDefault(); }, { capture, once: true });
  return seen;
}

async function chooseCountry(el: Picker): Promise<void> {
  const child = el.shadowRoot!.querySelector<Picker>('lr-select')!;
  const option = (): HTMLElement | null => child.shadowRoot!.querySelector('[part="option"][data-value="DE"]');
  if (!option()) el.click();
  await waitUntil(option, 'the option renders');
  option()!.click();
  await el.updateComplete;
  await child.updateComplete;
}

async function searchCountry(el: Picker): Promise<void> {
  await waitUntil(() => el.shadowRoot!.querySelector('lr-combobox')?.matches(':defined'), 'the combobox registers');
  const combo = el.shadowRoot!.querySelector<LyraCombobox<false>>('lr-combobox')!;
  await combo.updateComplete;
  await focusByKeyboard(combo.input!);
  combo.input!.value = 'Germany';
  combo.input!.dispatchEvent(new InputEvent('input', { bubbles: true, composed: true }));
  await combo.updateComplete;
  await sendKeys({ press: 'ArrowDown' });
  await sendKeys({ press: 'Enter' });
  await el.updateComplete;
}

async function calendarOf(el: Picker): Promise<LyraDatePicker> {
  const find = (): LyraDatePicker | null => el.shadowRoot!.querySelector('[part~="date-picker"]');
  if (!find()) el.shadowRoot!.querySelector<HTMLElement>('[part~="trigger"]')!.click();
  await waitUntil(() => find()?.matches(':defined'), 'the calendar registers', { timeout: 5000 });
  await find()!.updateComplete;
  return find()!;
}

async function chooseMonth(el: Picker): Promise<void> {
  const calendar = await calendarOf(el);
  calendar.shadowRoot!.querySelector<HTMLElement>('[part~="view-item"][data-view-start="2026-08-01"]')!.click();
  await el.updateComplete;
}

const cases: { name: string; from: string; to: string; choose: (el: Picker) => Promise<void>; markup: TemplateResult }[] = [
  { name: 'lr-country-picker', from: 'FR', to: 'DE', choose: chooseCountry,
    markup: html`<lr-country-picker label="Country" value="FR" .countries=${['FR', 'DE', 'IT']}></lr-country-picker>` },
  { name: 'searchable lr-country-picker', from: 'FR', to: 'DE', choose: searchCountry,
    markup: html`<lr-country-picker searchable label="Country" value="FR" .countries=${['FR', 'DE', 'IT']}></lr-country-picker>` },
  { name: 'lr-period-picker', from: 'month:2026-11', to: 'month:2026-08', choose: chooseMonth,
    markup: html`<lr-period-picker value="month:2026-11" today="2026-12-01"></lr-period-picker>` },
];

for (const { name, from, to, choose, markup } of cases) {
  for (const capture of [true, false]) {
    it(`${name} raises one request per choice and honours a once-only ${capture ? 'capturing' : 'bubbling'} veto`, async () => {
      const el = await fixture<Picker>(markup);
      const seen = refuseFirst(el, capture);
      await choose(el);
      expect(seen).to.deep.equal([[to, from]]);
      expect(el.value).to.equal(from);
      await choose(el);
      expect(seen).to.deep.equal([[to, from], [to, from]]);
      expect(el.value).to.equal(to);
    });
  }
}

it('lr-period-picker raises no request while a custom range is only drafted', async () => {
  const el = await fixture<Picker>(html`<lr-period-picker value="custom:2026-11-03/2026-11-12" today="2026-12-01"></lr-period-picker>`);
  let requests = 0;
  el.addEventListener('lr-change-request', () => { requests += 1; }, true);
  const calendar = await calendarOf(el);
  for (const date of ['2026-11-05', '2026-11-20']) {
    calendar.shadowRoot!.querySelector<HTMLElement>(`[part~="day"][data-date="${date}"]`)!.click();
    await el.updateComplete;
    await calendar.updateComplete;
  }
  expect(requests).to.equal(0);
  expect(el.value).to.equal('custom:2026-11-03/2026-11-12');
  el.shadowRoot!.querySelector<HTMLElement>('[part~="apply"]')!.click();
  expect(requests).to.equal(1);
  expect(el.value).to.equal('custom:2026-11-05/2026-11-20');
});

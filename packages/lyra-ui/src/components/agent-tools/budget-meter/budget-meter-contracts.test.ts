import { expect, fixture, html } from '@open-wc/testing';
import { setForcedColors } from '../../../../test/wtr-media.js';
import '../../lr-budget-meter.js';
import type { LyraBudgetMeter } from '../../lr-budget-meter.js';

it('keeps the fill and track visible under forced colors', async () => {
  try {
    await setForcedColors('active');
    const el = await fixture<LyraBudgetMeter>(html`<lr-budget-meter used="30" limit="100"></lr-budget-meter>`);
    const track = el.shadowRoot!.querySelector('[part="track"]') as HTMLElement;
    const fill = el.shadowRoot!.querySelector('[part="fill"]') as HTMLElement;
    expect(getComputedStyle(track).outlineStyle).to.equal('solid');
    // The fill paints Highlight and stays borderless, so an empty fill keeps zero width.
    expect(getComputedStyle(fill).borderTopWidth).to.equal('0px');
    expect(fill.getBoundingClientRect().width).to.be.greaterThan(0);
    expect(getComputedStyle(fill).backgroundColor).to.not.equal(getComputedStyle(track).backgroundColor);
  } finally {
    await setForcedColors('none');
  }
});

it('names the meter from localized text when its visible heading is blank', async () => {
  const el = await fixture<LyraBudgetMeter>(html`<lr-budget-meter limit="10" label="" .strings=${{ budgetMeterLabel: 'Allowance' }}></lr-budget-meter>`);
  const meter = el.shadowRoot!.querySelector('[part="meter"]')!;
  expect(meter.getAttribute('aria-label')).to.equal('Allowance');
  expect(el.shadowRoot!.querySelector('[part="label"]') === null).to.equal(true);
  el.label = '  ';
  await el.updateComplete;
  expect(meter.getAttribute('aria-label')).to.equal('Allowance');
  expect(el.shadowRoot!.querySelector('[part="label"]')?.textContent).to.equal('Allowance');
});

it('distinguishes tiny shares and nearly full budgets', async () => {
  const el = await fixture<LyraBudgetMeter>(html`<lr-budget-meter lang="en" used="3" limit="1000"></lr-budget-meter>`);
  const percent = (): string => el.shadowRoot!.querySelector('[part="percent"]')!.textContent!;
  expect(percent()).to.contain('0.3%');
  el.used = 996;
  await el.updateComplete;
  expect(percent()).to.contain('99.6%');
  el.limit = 1001;
  await el.updateComplete;
  expect(percent()).to.contain('99.5%');
  expect(percent()).to.not.match(/\d{6,}/);
  el.used = 99999;
  el.limit = 100000;
  await el.updateComplete;
  expect(percent()).to.contain('99.999%');
});

it('ignores a non-string runtime unit without throwing', async () => {
  const el = await fixture<LyraBudgetMeter>(html`<lr-budget-meter used="5" limit="10"></lr-budget-meter>`);
  el.unit = 42 as unknown as string;
  await el.updateComplete;
  expect(el.shadowRoot!.querySelector('[part="value"]')!.textContent).to.equal('5 of 10');
});

it('exposes a quota as a named meter', async () => {
  const el = await fixture<LyraBudgetMeter>(html`<lr-budget-meter limit="2" used="1"></lr-budget-meter>`);
  expect(el.shadowRoot!.querySelector('[part="meter"]')!.getAttribute('role')).to.equal('meter');
});

it('isolates repeated and reordered formatted quantities and caller units in a localized sentence', async () => {
  const el = await fixture<LyraBudgetMeter>(html`<lr-budget-meter dir="rtl" used="3" limit="20" unit="USD"
    .strings=${{ budgetMeterValue: '{unit} {limit} / {used} ({used})' }}></lr-budget-meter>`);
  const value = el.shadowRoot!.querySelector('[part="value"]')!;
  expect(Array.from(value.querySelectorAll('bdi'), node => node.textContent)).to.deep.equal(['USD', '20', '3', '3']);
  expect(value.textContent).to.equal('USD 20 / 3 (3)');
  expect(el.shadowRoot!.querySelector('[part="meter"]')!.getAttribute('aria-valuetext')).to.equal(value.textContent);
});

it('applies card and plain frames and reflects compact density', async () => {
  const el = await fixture<HTMLElement & { updateComplete: Promise<boolean>; frame: string; size: string }>(html`<lr-budget-meter></lr-budget-meter>`);
  el.frame = 'card';
  el.size = 's';
  await el.updateComplete;
  const base = el.shadowRoot!.querySelector('[part="base"]')!;
  expect(el.getAttribute('size')).to.equal('s');
  expect(getComputedStyle(base).borderTopStyle).to.equal('solid');
  el.frame = 'plain';
  await el.updateComplete;
  expect(getComputedStyle(base).borderTopWidth).to.equal('0px');
});

it('uses separate track, ordinary fill, and over-budget fill colors', async () => {
  const el = await fixture<LyraBudgetMeter>(html`<lr-budget-meter used="4" limit="5" style="--lr-budget-meter-track-bg: red; --lr-budget-meter-fill: green; --lr-budget-meter-exceeded-fill: blue"></lr-budget-meter>`);
  const color = (part: string) => getComputedStyle(el.shadowRoot!.querySelector(`[part="${part}"]`)!).backgroundColor;
  expect(color('track')).to.equal('rgb(255, 0, 0)');
  expect(color('fill')).to.equal('rgb(0, 128, 0)');
  el.used = 6;
  await el.updateComplete;
  expect(color('fill')).to.equal('rgb(0, 0, 255)');
});

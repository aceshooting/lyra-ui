import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import '../../lr-period-picker.js';
import type { LyraPeriodPicker } from './period-picker.class.js';

const part = (el: LyraPeriodPicker, name: string): HTMLElement =>
  el.shadowRoot!.querySelector<HTMLElement>(`[part~="${name}"]`)!;

// Runs first: nothing else in this file has registered the date picker yet.
it('includes the dialog\'s first date-picker registration in updateComplete', async () => {
  expect(customElements.get('lr-date-picker')).to.equal(undefined);
  const el = await fixture<LyraPeriodPicker>(html`<lr-period-picker value="month:2026-11" today="2026-12-01"></lr-period-picker>`);
  part(el, 'trigger').click();
  await el.updateComplete;
  expect(part(el, 'date-picker').matches(':defined')).to.equal(true);
});

it('restores declared defaults when configuration attributes are removed', async () => {
  const el = await fixture<LyraPeriodPicker>(html`<lr-period-picker value="month:2026-11" granularities="month"
    min="2026-01-01" max="2026-12-31" today="2026-12-01" time-zone="UTC" first-day-of-week="mon"></lr-period-picker>`);
  for (const name of ['granularities', 'min', 'max', 'today', 'time-zone', 'first-day-of-week']) el.removeAttribute(name);
  await el.updateComplete;
  expect([el.granularities, el.min, el.max, el.today, el.timeZone, el.firstDayOfWeek])
    .to.deep.equal(['all year month week day custom', '', '', '', '', 'auto']);
  expect(el.hasAttribute('first-day-of-week')).to.equal(false);
  part(el, 'trigger').click();
  await el.updateComplete;
  expect(part(el, 'date-picker').getAttribute('first-day-of-week')).to.equal('auto');
  expect(el.shadowRoot!.querySelectorAll('[part~="granularity"]').length).to.equal(6);
});

it('commits nothing when a request listener detaches the picker', async () => {
  const el = await fixture<LyraPeriodPicker>(html`<lr-period-picker value="month:2026-11" today="2026-12-01"></lr-period-picker>`);
  let changes = 0;
  el.addEventListener('lr-change', () => { changes++; });
  el.addEventListener('lr-change-request', () => el.remove(), { once: true });
  expect(el.step(1)).to.equal(false);
  expect(el.value).to.equal('month:2026-11');
  expect(changes).to.equal(0);
});

it('falls back to the built-in label when formatLabel throws', async () => {
  const el = await fixture<LyraPeriodPicker>(html`<lr-period-picker value="year:2026" locale="en-GB"
    .formatLabel=${() => { throw new Error('formatter failed'); }}></lr-period-picker>`);
  expect(part(el, 'label').textContent).to.equal('2026');
});

it('keeps the custom endpoints\' focus moves and validity events inside the picker', async () => {
  const mount = await fixture<HTMLElement>(html`<div><lr-period-picker value="custom:2026-01-05/2026-03-01"
    today="2026-12-01" locale="en-GB"></lr-period-picker></div>`);
  const el = mount.querySelector('lr-period-picker')!;
  part(el, 'trigger').click();
  await el.updateComplete;
  await waitUntil(() => getComputedStyle(part(el, 'popup')).visibility === 'visible', 'the dialog was never placed');
  const [start, end] = [...el.shadowRoot!.querySelectorAll<HTMLElement>('.endpoints > *')];
  await Promise.all([start, end].map((field) => (field as HTMLElement & { updateComplete: Promise<unknown> }).updateComplete));
  const field = (host: HTMLElement) => host.shadowRoot!.querySelector<HTMLInputElement>('[part~="field-input"]')!;
  field(start!).focus();
  const leaked: string[] = [];
  mount.addEventListener('focus', (event) => leaked.push(event.type));
  mount.addEventListener('blur', (event) => leaked.push(event.type));
  mount.addEventListener('lr-invalid', (event) => leaked.push(event.type));
  field(end!).focus();
  const endpoint = end as HTMLElement & { required: boolean; value: string; checkValidity(): boolean;
    updateComplete: Promise<unknown> };
  endpoint.required = true;
  endpoint.value = '';
  await endpoint.updateComplete;
  expect(endpoint.checkValidity()).to.equal(false);
  expect(leaked).to.deep.equal([]);
});

it('keeps focus entering, crossing and leaving a custom endpoint inside the picker', async () => {
  const mount = await fixture<HTMLElement>(html`<div><button>Outside</button><lr-period-picker value="custom:2026-01-05/2026-03-01"
    today="2026-12-01" locale="en-GB"></lr-period-picker></div>`);
  const el = mount.querySelector('lr-period-picker')!;
  part(el, 'trigger').click();
  await el.updateComplete;
  await waitUntil(() => getComputedStyle(part(el, 'popup')).visibility === 'visible', 'the dialog was never placed');
  const endpoint = el.shadowRoot!.querySelector<HTMLElement & { updateComplete: Promise<unknown> }>('.endpoints > *')!;
  await endpoint.updateComplete;
  const fields = endpoint.shadowRoot!.querySelectorAll<HTMLInputElement>('[part~="field-input"]');
  const outside = mount.querySelector('button')!;
  outside.focus();
  const leaked: string[] = [];
  let moves = 0;
  endpoint.addEventListener('focus', () => moves++);
  for (const type of ['focus', 'blur']) mount.addEventListener(type, () => leaked.push(type));
  fields[0]!.focus();
  fields[1]!.focus();
  outside.focus();
  expect(moves, 'the endpoint relayed its moves').to.be.above(0);
  expect(leaked).to.deep.equal([]);
});

it('keeps the built-in label when formatLabel returns something other than a string', async () => {
  const el = await fixture<LyraPeriodPicker>(html`<lr-period-picker value="month:2026-11" locale="en-GB"
    .formatLabel=${() => 4 as unknown as string}></lr-period-picker>`);
  expect(part(el, 'label').textContent).to.include('2026');
});

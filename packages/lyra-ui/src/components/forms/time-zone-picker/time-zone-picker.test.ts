import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import { sendKeys } from '@web/test-runner-commands';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import type { LyraTimeZonePicker } from './time-zone-picker.class.js';
import type { LyraCombobox } from '../combobox/combobox.class.js';
import { getTimeZoneCodes } from '../../../time-zones.js';
import '../../lr-time-zone-picker.js';

describe('<lr-time-zone-picker>', () => {
  it('includes UTC and runtime IANA zones without choosing a zone automatically', async () => {
    const el = await fixture<LyraTimeZonePicker>(html`<lr-time-zone-picker label="Time zone"></lr-time-zone-picker>`);
    expect(el.value).to.equal('');
    expect(getTimeZoneCodes().includes('UTC')).to.equal(true);
    expect(getTimeZoneCodes().includes('Europe/Luxembourg')).to.equal(true);
    expect(el.input === null).to.equal(true);
  });

  it('forwards trigger adornments through the compact and searchable controls', async () => {
    const el = await fixture<LyraTimeZonePicker>(html`<lr-time-zone-picker label="Zone" value="UTC"
      .timeZones=${['UTC']}><span slot="start" aria-hidden="true">🌐</span><span slot="end">TZ</span></lr-time-zone-picker>`);
    for (const searchable of [false, true]) {
      el.searchable = searchable;
      const tag = searchable ? 'lr-combobox' : 'lr-select';
      // updateComplete also waits for the lazily loaded filter control.
      await el.updateComplete;
      await waitUntil(() => !!el.shadowRoot!.querySelector(tag)?.shadowRoot);
      const root = el.shadowRoot!.querySelector(tag)!.shadowRoot!;
      for (const name of ['start', 'end']) {
        const slot = root.querySelector<HTMLSlotElement>(`slot[name="${name}"]`)!;
        expect(slot.assignedElements({ flatten: true })[0]?.getAttribute('slot')).to.equal(name);
      }
      expect(el.value).to.equal('UTC');
    }
  });

  it('preserves explicit order, groups and identifiers and validates unavailable selections', async () => {
    const el = await fixture<LyraTimeZonePicker>(html`<lr-time-zone-picker label="Time zone" value="Europe/Paris" .timeZones=${[
      { code: 'UTC', group: 'Common' }, { code: 'Europe/Paris', label: 'Paris', group: 'Europe' },
    ]}></lr-time-zone-picker>`);
    expect(el.value).to.equal('Europe/Paris');
    expect(el.validity.valid).to.equal(true);
    el.click();
    await waitUntil(() => el.shadowRoot!.querySelectorAll('lr-option').length === 2);
    expect([...el.shadowRoot!.querySelectorAll('lr-option')].map((row) => row.value)).to.deep.equal(['UTC', 'Europe/Paris']);
    el.timeZones = ['UTC'];
    expect(el.validity.customError).to.equal(true);
    expect(el.value).to.equal('Europe/Paris');
  });

  it('renders populated named choices accessibly and supports an explicitly empty catalog', async () => {
    const el = await fixture<LyraTimeZonePicker>(html`<lr-time-zone-picker searchable label="Time zone" .timeZones=${['UTC', 'Asia/Beirut']} value="UTC"></lr-time-zone-picker>`);
    const child = el.shadowRoot!.querySelector('lr-combobox')!;
    await child.updateComplete;
    await child.show();
    await waitUntil(() => el.shadowRoot!.querySelectorAll('lr-option').length === 2);
    expect(el.shadowRoot!.querySelectorAll('lr-option').length).to.equal(2);
    expect(child.shadowRoot!.querySelector('[role="listbox"]')!.getBoundingClientRect().height > 0).to.equal(true);
    expect(child.shadowRoot!.querySelectorAll('[part~="option"]').length).to.equal(2);
    await expect(el).to.be.accessible();
    el.timeZones = [];
    await el.updateComplete;
    expect(el.shadowRoot!.querySelectorAll('lr-option').length).to.equal(0);
    expect(el.value).to.equal('UTC');
    expect(el.validity.customError).to.equal(true);
  });

  it('trims identifiers without changing case and keeps form reset and restored state synchronous', async () => {
    const form = await fixture<HTMLFormElement>(html`<form><lr-time-zone-picker name="zone" label="Time zone"
      value=" Europe/Paris " .timeZones=${['Europe/Paris', 'America/New_York', 'UTC']}></lr-time-zone-picker></form>`);
    const el = form.querySelector('lr-time-zone-picker')!;
    expect(el.value).to.equal('Europe/Paris');
    expect(new FormData(form).get('zone')).to.equal('Europe/Paris');
    el.value = ' America/New_York ';
    expect(new FormData(form).get('zone')).to.equal('America/New_York');
    el.defaultValue = ' UTC ';
    expect(el.value).to.equal('America/New_York');
    form.reset();
    expect(el.value).to.equal('UTC');
    el.formStateRestoreCallback(' Europe/Paris ', 'restore');
    expect(new FormData(form).get('zone')).to.equal('Europe/Paris');
    el.value = 'europe/paris';
    expect(el.value).to.equal('europe/paris');
    expect(el.validity.customError).to.equal(true);
    el.defaultValue = null;
    form.reset();
    expect(el.value).to.equal('');
  });

  it('filters readable IANA names and caller labels without changing committed state until selection', async () => {
    const el = await fixture<LyraTimeZonePicker>(html`<lr-time-zone-picker searchable label="Time zone" value="UTC"
      .timeZones=${[{ code: 'UTC', group: 'Common' }, { code: 'America/New_York', group: 'Americas' },
        { code: 'Asia/Beirut', label: 'Beirut office', group: 'Asia' }]}></lr-time-zone-picker>`);
    const child = el.shadowRoot!.querySelector<LyraCombobox<false>>('lr-combobox')!;
    await child.updateComplete;
    const events: string[] = [];
    for (const name of ['input', 'lr-input', 'change', 'lr-change']) el.addEventListener(name, () => events.push(name));
    el.input!.value = 'New York';
    el.input!.dispatchEvent(new InputEvent('input', { bubbles: true, composed: true }));
    await waitUntil(() => child.shadowRoot!.querySelectorAll('[part~="option"]').length === 1);
    expect(child.shadowRoot!.querySelector('[part~="option"]')?.getAttribute('data-value')).to.equal('America/New_York');
    expect(el.value).to.equal('UTC');
    expect(events).to.deep.equal([]);
    el.input!.value = 'office';
    el.input!.dispatchEvent(new InputEvent('input', { bubbles: true, composed: true }));
    await waitUntil(() => child.shadowRoot!.querySelector('[part~="option"]')?.getAttribute('data-value') === 'Asia/Beirut');
    child.shadowRoot!.querySelector<HTMLElement>('[part~="option"]')!.click();
    expect(el.value).to.equal('Asia/Beirut');
    expect(events).to.deep.equal(['input', 'lr-input', 'change', 'lr-change']);
  });

  it('owns ordered immutable catalogs and never invokes caller getters', async () => {
    let reads = 0;
    const first = { code: ' UTC ', label: 'Coordinated time', group: 'Common' };
    const source = [first,
      { code: 'Europe/Paris', get label() { reads++; return 'Unsafe'; } }, { code: 'UTC', label: 'Duplicate' }];
    const el = await fixture<LyraTimeZonePicker>(html`<lr-time-zone-picker label="Time zone" .timeZones=${source}></lr-time-zone-picker>`);
    expect(el.timeZones).to.deep.equal([{ code: 'UTC', label: 'Coordinated time', group: 'Common' }]);
    expect(reads).to.equal(0);
    expect(Object.isFrozen(el.timeZones)).to.equal(true);
    el.click();
    await waitUntil(() => el.shadowRoot!.querySelector('lr-option') !== null);
    first.label = 'Changed';
    expect(el.shadowRoot!.querySelector('lr-option')?.label).to.equal('Coordinated time');
    el.timeZones = undefined;
    await el.updateComplete;
    expect(el.shadowRoot!.querySelectorAll('lr-option').length).to.equal(getTimeZoneCodes().length);
  });

  it('localizes the actual filter accessible name through a strings override', async () => {
    const el = await fixture<LyraTimeZonePicker>(html`<lr-time-zone-picker searchable .strings=${{
      timeZonePickerLabel: 'Fuseau horaire',
    }} .timeZones=${['UTC']}></lr-time-zone-picker>`);
    await el.shadowRoot!.querySelector('lr-combobox')!.updateComplete;
    expect(el.input?.getAttribute('aria-label')).to.equal('Fuseau horaire');
  });

  it('examines at most 1024 caller rows even when preceding rows are invalid', async () => {
    const source = [...Array.from({ length: 1024 }, () => ''), 'UTC'];
    const el = await fixture<LyraTimeZonePicker>(html`<lr-time-zone-picker label="Time zone" .timeZones=${source}></lr-time-zone-picker>`);
    expect(el.timeZones).to.deep.equal([]);
    source[1023] = 'UTC';
    el.timeZones = source;
    expect(el.timeZones).to.deep.equal([{ code: 'UTC' }]);
  });
});

it('revalidates the selected value synchronously when replacing the catalog', async () => {
  const el = await fixture<LyraTimeZonePicker>(html`<lr-time-zone-picker value="UTC"></lr-time-zone-picker>`);
  el.timeZones = [];
  expect(el.validity.customError).to.equal(true);
  const codes = ['UTC'];
  el.timeZones = codes;
  codes.length = 0;
  expect(el.validity.valid).to.equal(true);
  expect(el.timeZones?.length).to.equal(1);
  el.timeZones = undefined;
  expect(el.validity.valid).to.equal(true);
});

it('isolates zone identifiers in an RTL listbox', async () => {
  const el = await fixture<LyraTimeZonePicker>(html`<lr-time-zone-picker dir="rtl" label="Time zone" .timeZones=${['Etc/GMT+5']}></lr-time-zone-picker>`);
  el.click();
  const select = el.shadowRoot!.querySelector('lr-select')!;
  await waitUntil(() => select.shadowRoot!.querySelector('[part="option-label"] bdi') !== null);
  const label = select.shadowRoot!.querySelector('[part="option-label"] bdi')!;
  expect(`${label.getAttribute('dir')}:${label.textContent}`).to.equal('auto:Etc/GMT+5');
});

describe('lr-time-zone-picker keyboard and allocation', () => {
  const ZONES = ['UTC', 'America/New_York', 'Asia/Beirut', 'Europe/Paris'];

  it('commits by closed type-ahead and listbox keys, and Escape keeps focus on the trigger', async () => {
    const el = await fixture<LyraTimeZonePicker>(html`<lr-time-zone-picker label="Time zone" .timeZones=${ZONES}></lr-time-zone-picker>`);
    const select = el.shadowRoot!.querySelector('lr-select')!;
    await select.updateComplete;
    const trigger = select.shadowRoot!.querySelector<HTMLElement>('[part="trigger"]')!;
    const events: string[] = [];
    for (const name of ['change', 'lr-change']) el.addEventListener(name, () => events.push(`${name}:${el.value}`));
    await focusByKeyboard(el);
    expect(select.shadowRoot!.activeElement === trigger).to.equal(true);
    await waitUntil(() => el.shadowRoot!.querySelectorAll('lr-option').length === ZONES.length, 'options mount on focus');
    await sendKeys({ type: 'eu' });
    await waitUntil(() => el.value === 'Europe/Paris', 'closed type-ahead commits the readable zone name');
    await sendKeys({ press: 'ArrowDown' });
    await waitUntil(() => select.open, 'ArrowDown opens the listbox');
    await sendKeys({ press: 'Home' });
    await sendKeys({ press: 'Enter' });
    await waitUntil(() => el.value === 'UTC' && !select.open, 'Home and Enter commit the first zone');
    await sendKeys({ press: 'ArrowDown' });
    await waitUntil(() => select.open);
    await sendKeys({ press: 'End' });
    await sendKeys({ press: 'Escape' });
    await waitUntil(() => !select.open, 'Escape closes without committing');
    expect(el.value).to.equal('UTC');
    expect(select.shadowRoot!.activeElement === trigger).to.equal(true);
    expect(events).to.deep.equal(['change:Europe/Paris', 'lr-change:Europe/Paris', 'change:UTC', 'lr-change:UTC']);
  });

  it('fits a 320px allocation with long zone names and doubled text, closed and open', async () => {
    const host = await fixture<HTMLDivElement>(html`<div style="inline-size:320px;font-size:200%">
      <lr-time-zone-picker label="Time zone used for scheduling every reminder" hint="Pick the zone in which recurring reminders fire"
        value="America/Argentina/ComodRivadavia" .timeZones=${['America/Argentina/ComodRivadavia', 'America/North_Dakota/New_Salem', 'UTC']}></lr-time-zone-picker>
    </div>`);
    const el = host.querySelector<LyraTimeZonePicker>('lr-time-zone-picker')!;
    const select = el.shadowRoot!.querySelector('lr-select')!;
    await select.updateComplete;
    const trigger = select.shadowRoot!.querySelector<HTMLElement>('[part="trigger"]')!;
    expect(trigger.getBoundingClientRect().width).to.be.at.most(host.getBoundingClientRect().width + 1);
    expect(host.scrollWidth).to.be.at.most(host.clientWidth + 1);
    const bodyWidth = document.body.scrollWidth;
    await focusByKeyboard(el);
    await sendKeys({ press: 'ArrowDown' });
    await waitUntil(() => select.open);
    const listbox = select.shadowRoot!.querySelector<HTMLElement>('[part="listbox"]')!;
    await waitUntil(() => listbox.getBoundingClientRect().width > 0 && getComputedStyle(listbox).opacity === '1');
    expect(listbox.scrollWidth).to.be.at.most(listbox.clientWidth + 1);
    expect(document.body.scrollWidth).to.be.at.most(bodyWidth + 1);
    expect(select.shadowRoot!.querySelectorAll('[part~="option"]').length).to.equal(3);
    await expect(el).to.be.accessible();
    await sendKeys({ press: 'Escape' });
  });
});

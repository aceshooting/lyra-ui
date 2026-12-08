import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import { resolveValidityAnchor } from '../../../internal/anchored-validity.js';
import type { LyraTimeZonePicker } from './time-zone-picker.class.js';
import './time-zone-picker-register.js';

const describedBy = (target: Element | null): string => {
  if (!target) return '';
  const reflected = (target as Element & { ariaDescribedByElements?: Element[] | null }).ariaDescribedByElements;
  return Reflect.has(target, 'ariaDescribedByElements')
    ? (reflected ?? []).map((element) => element.id).join(' ')
    : target.getAttribute('aria-describedby') ?? '';
};

describe('lean lr-time-zone-picker registration', function () {
  // Definition state is per page: these cases run in order against one registry.
  this.retries(0);

  it('renders before its select is defined and wires the control once it upgrades', async () => {
    expect(customElements.get('lr-select') === undefined, 'select is not registered yet').to.equal(true);
    const form = await fixture<HTMLFormElement>(html`<form><p id="zone-note">Used for reminders</p>
      <lr-time-zone-picker name="zone" label="Zone" value="UTC" aria-describedby="zone-note" .timeZones=${['UTC']}></lr-time-zone-picker></form>`);
    const picker = form.querySelector('lr-time-zone-picker') as LyraTimeZonePicker;
    await picker.updateComplete;
    form.reset();
    picker.focus();
    picker.blur();
    await picker.updateComplete;
    expect(picker.value).to.equal('UTC');
    await import('../../lr-option.js');
    await import('../../lr-select.js');
    await waitUntil(() => describedBy(resolveValidityAnchor(picker) ?? null).includes('zone-note'),
      'the upgraded control receives the host description');
    expect(new FormData(form).get('zone')).to.equal('UTC');
  });

  it('fails closed once when the filter load settles without defining the combobox', async () => {
    const picker = await fixture<LyraTimeZonePicker>(html`<lr-time-zone-picker .timeZones=${['UTC']}></lr-time-zone-picker>`);
    let loads = 0;
    Object.assign(picker, { loadCombobox: () => new Promise<void>((resolve) => { loads += 1; setTimeout(resolve); }) });
    let errors = 0;
    picker.addEventListener('lr-load-error', () => errors++);
    picker.searchable = true;
    await waitUntil(() => picker.shadowRoot!.querySelector('[part="search-retry"]') !== null, 'the retry action renders');
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect([loads, errors]).to.deep.equal([1, 1]);
    picker.remove();
  });
});

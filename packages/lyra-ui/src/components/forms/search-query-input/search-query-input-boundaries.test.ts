import { expect, fixture, html } from '@open-wc/testing';
import { sendKeys } from '@web/test-runner-commands';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import '../../lr-search-query-input.js';
import type { LyraSearchQueryInput } from '../../lr-search-query-input.js';

const facets = [{ key: 'STATUS', label: 'Status', options: [{ value: 'open', label: 'Open' }] }];

describe('query changes while the search field has focus', () => {
  it('updates the form entry and a pristine default when new facet names fit the limit', async () => {
    const form = await fixture<HTMLFormElement>(html`
      <form><lr-search-query-input name="q" label="Search" max-tokens="2" value="status:open extra1"></lr-search-query-input></form>
    `);
    const field = form.querySelector<LyraSearchQueryInput>('lr-search-query-input')!;
    const submitted = () => new FormData(form).get('q');
    field.facets = facets;
    expect(submitted()).to.equal('STATUS:open extra1');
    await field.updateComplete;
    expect(field.value).to.equal('STATUS:open extra1');
    field.defaultValue = '-status:open';
    await field.updateComplete;
    expect([field.value, submitted()]).to.deep.equal(['-STATUS:open', '-STATUS:open']);
    field.value = '"status:open"   extra';
    field.facets = [];
    await field.updateComplete;
    expect(field.value).to.equal('"status:open"   extra');
    field.defaultValue = 'another';
    expect(field.value).to.equal('"status:open"   extra');
  });

  it('does not drop a term or fire a change when limits and facet names change just before blur', async () => {
    const form = await fixture<HTMLFormElement>(html`
      <form><lr-search-query-input name="q" label="Search" max-tokens="1"></lr-search-query-input></form>
    `);
    const field = form.querySelector<LyraSearchQueryInput>('lr-search-query-input')!;
    let changes = 0;
    field.addEventListener('lr-change', () => changes++);
    await focusByKeyboard(field);
    field.value = 'status:open extra1';
    field.facets = facets;
    field.maxTokens = 2;
    field.blur();
    expect(new FormData(form).get('q')).to.equal('STATUS:open extra1');
    await field.updateComplete;
    expect(field.value).to.equal('STATUS:open extra1');
    expect(changes).to.equal(0);
  });

  for (const slot of ['start', 'end']) {
    it(`commits and closes once when focus leaves through the ${slot} slot`, async () => {
      const wrapper = await fixture<HTMLDivElement>(html`
        <div>
          <lr-search-query-input label="Search" .facets=${facets}>
            <button type="button" slot=${slot}>Options</button>
          </lr-search-query-input>
          <button type="button" id="after">After</button>
        </div>
      `);
      const field = wrapper.querySelector<LyraSearchQueryInput>('lr-search-query-input')!;
      const input = field.shadowRoot!.querySelector('input')!;
      const events: string[] = [];
      field.addEventListener('blur', () => events.push('blur'));
      field.addEventListener('lr-change', () => events.push('change'));
      await focusByKeyboard(input);
      input.value = 'STATUS:op';
      input.dispatchEvent(new InputEvent('input', { bubbles: true, composed: true }));
      await field.updateComplete;
      expect(input.getAttribute('aria-expanded')).to.equal('true');
      await sendKeys({ press: slot === 'start' ? 'Shift+Tab' : 'Tab' });
      await field.updateComplete;
      expect(document.activeElement?.getAttribute('slot')).to.equal(slot);
      expect(input.getAttribute('aria-expanded')).to.equal('true');
      expect(events).to.deep.equal([]);
      await focusByKeyboard(wrapper.querySelector<HTMLButtonElement>('#after')!);
      await field.updateComplete;
      expect(input.getAttribute('aria-expanded')).to.equal('false');
      expect(events).to.deep.equal(['change', 'blur']);
      expect(field.shadowRoot!.querySelectorAll('[part="token"]').length).to.equal(1);
    });
  }
});

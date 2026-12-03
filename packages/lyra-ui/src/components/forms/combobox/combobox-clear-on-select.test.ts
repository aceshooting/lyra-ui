import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import '../../lr-combobox.js';
import '../../lr-option.js';
import type { LyraCombobox } from '../../lr-combobox.js';

const payload = { id: 17 };

async function mount(clear = true) {
  const form = await fixture<HTMLFormElement>(html`
    <form><lr-combobox name="city" label="City" placeholder="Find a city" required ?clear-on-select=${clear}>
      <lr-option value="city-17" .data=${payload}>Paris</lr-option>
    </lr-combobox></form>
  `);
  const el = form.querySelector('lr-combobox') as LyraCombobox;
  await el.updateComplete;
  return { el, form };
}

async function row(el: LyraCombobox) {
  await el.show();
  return el.shadowRoot!.querySelector<HTMLElement>('[part="option"]')!;
}

describe('lr-combobox row actions', () => {
  it('reports repeated picks while the input, accessibility selection and submitted field stay empty', async () => {
    const { el, form } = await mount();
    const events: string[] = [];
    el.addEventListener('lr-change', event => {
      events.push('change');
      expect(event.detail.value).to.equal('city-17');
      expect(event.detail.previousValue).to.equal('');
      expect(event.detail.data[0]).to.equal(payload);
      expect(new FormData(form).get('city')).to.equal('');
    });
    el.addEventListener('lr-select', event => {
      events.push('select');
      expect(event.detail.value).to.equal('city-17');
      expect(event.detail.row.label).to.equal('Paris');
      expect(event.detail.data).to.equal(payload);
    });
    for (let i = 0; i < 2; i++) {
      const option = await row(el);
      expect(option.getAttribute('aria-selected')).to.equal('false');
      option.click();
      await el.updateComplete;
      expect(el.open).to.be.false;
      expect(el.selectedRows).to.deep.equal([]);
      expect(el.validity.valueMissing).to.be.true;
      const input = el.shadowRoot!.querySelector('input')!;
      expect(input.value).to.equal('');
      expect(input.placeholder).to.equal('Find a city');
    }
    expect(events).to.deep.equal(['change', 'select', 'change', 'select']);
  });

  it('keeps listener-owned state on a veto, a mode change and a post-action write', async () => {
    const { el } = await mount();
    el.value = 'existing';
    const option = await row(el);
    let actions = 0;
    el.addEventListener('lr-select', () => { actions++; });
    el.addEventListener('lr-change-request', e => e.preventDefault(), { once: true });
    option.click();
    expect(el.value).to.equal('existing');
    el.addEventListener('lr-change-request', () => { el.clearOnSelect = false; }, { once: true });
    option.click();
    expect(actions).to.equal(0);
    expect(el.value).to.equal('existing');
    el.clearOnSelect = true;
    el.addEventListener('lr-change', e => {
      expect(e.detail.previousValue).to.equal('existing');
      el.value = 'listener';
    }, { once: true });
    option.click();
    await el.updateComplete;
    expect(actions).to.equal(1);
    expect(el.value).to.equal('listener');
  });

  it('reports an async text-mode keyboard pick, then refreshes the empty query', async () => {
    const { el } = await mount();
    const queries: string[] = [];
    el.commit = 'text';
    el.sourceDelay = 0;
    el.source = async query => {
      queries.push(query);
      return [{ value: 'result', label: 'Result', data: payload }];
    };
    const input = el.shadowRoot!.querySelector('input')!;
    input.value = 'res';
    input.dispatchEvent(new Event('input', { bubbles: true, composed: true }));
    await waitUntil(() => queries.includes('res') && !!el.shadowRoot!.querySelector('[part="option"]'));
    let committed: unknown;
    el.addEventListener('lr-change', e => { committed = e.detail.value; });
    for (const key of ['ArrowDown', 'Enter']) {
      input.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }));
      await el.updateComplete;
    }
    expect(committed).to.equal('Result');
    expect(el.value).to.equal('');
    await waitUntil(() => queries.at(-1) === '');
  });

  it('creates an option for a row action and honors creation being disabled during the request', async () => {
    const { el, form } = await mount();
    el.allowCreate = true;
    const input = el.shadowRoot!.querySelector('input')!;
    const enter = () => input.dispatchEvent(new KeyboardEvent('keydown', {
      key: 'Enter', bubbles: true, cancelable: true,
    }));
    input.value = 'Lyon';
    input.dispatchEvent(new Event('input', { bubbles: true, composed: true }));
    await el.updateComplete;

    const selections: string[] = [];
    el.addEventListener('lr-select', event => { selections.push(event.detail.value); });
    el.addEventListener('lr-change-request', () => { el.allowCreate = false; }, { once: true });
    enter();
    await el.updateComplete;
    expect(el.querySelector('lr-option[value="Lyon"]') === null).to.equal(true);
    expect(input.value).to.equal('Lyon');
    expect(selections).to.deep.equal([]);

    el.allowCreate = true;
    await el.updateComplete;
    enter();
    await el.updateComplete;
    expect(el.querySelector('lr-option[value="Lyon"]')?.textContent).to.equal('Lyon');
    expect(selections).to.deep.equal(['Lyon']);
    expect(input.value).to.equal('');
    expect(new FormData(form).get('city')).to.equal('');
  });

  it('retains the selection by default and while multiple is set', async () => {
    const { el, form } = await mount(false);
    let actions = 0;
    el.addEventListener('lr-select', () => { actions++; });
    (await row(el)).click();
    expect(new FormData(form).get('city')).to.equal('city-17');
    el.clearOnSelect = true;
    el.multiple = true;
    el.value = [];
    (await row(el)).click();
    expect(el.value).to.deep.equal(['city-17']);
    expect(actions).to.equal(0);
  });
});

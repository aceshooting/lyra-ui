import { aTimeout, expect, fixture, html } from '@open-wc/testing';
import '../../lr-combobox.js';
import type { LyraCombobox } from '../../lr-combobox.js';
import type { LyraOption } from '../../lr-option.js';

async function create(el: LyraCombobox, text: string): Promise<void> {
  const input = el.shadowRoot!.querySelector('input')!;
  input.focus();
  input.value = text;
  input.dispatchEvent(new InputEvent('input', { bubbles: true, composed: true }));
  await el.updateComplete;
  (el.shadowRoot!.querySelector('[data-create]') as HTMLElement).click();
  await settle(el);
}

async function settle(el: LyraCombobox): Promise<void> {
  await aTimeout(0);
  await el.updateComplete;
}

function ownOption(value: string, label: string, selected = false): LyraOption {
  const option = document.createElement('lr-option') as LyraOption;
  option.setAttribute('value', value);
  option.toggleAttribute('selected', selected);
  option.textContent = label;
  return option;
}

const entries = (el: LyraCombobox): Element[] => [...el.querySelectorAll('lr-option[value="basque"]')];

describe('an option appended by allow-create', () => {
  for (const multiple of [true, false]) {
    for (const selected of [true, false]) {
      it(`gives way to the application's option (multiple=${multiple}, selected=${selected})`, async () => {
        const el = await fixture<LyraCombobox>(html`
          <lr-combobox allow-create ?multiple=${multiple}><lr-option value="fr" ?selected=${multiple}>French</lr-option></lr-combobox>
        `);
        await create(el, 'basque');
        expect(entries(el).length).to.equal(1);
        let changes = 0;
        el.addEventListener('change', () => { changes += 1; });

        const own = ownOption('basque', 'Basque', selected);
        el.prepend(own);
        await settle(el);
        await settle(el);

        expect(entries(el).length).to.equal(1);
        expect(entries(el)[0] === own).to.equal(true);
        expect(el.value).to.deep.equal(multiple ? ['fr', 'basque'] : 'basque');
        expect(own.selected).to.equal(true);
        expect(el.selectedRows.map((row) => row.label)).to.deep.equal(multiple ? ['French', 'Basque'] : ['Basque']);
        expect(changes).to.equal(0);
      });
    }
  }

  it('gives way when an existing option takes its value later', async () => {
    const el = await fixture<LyraCombobox>(html`
      <lr-combobox allow-create multiple><lr-option value="draft">Draft</lr-option></lr-combobox>
    `);
    await create(el, 'basque');
    el.querySelector<LyraOption>('lr-option[value="draft"]')!.value = 'basque';
    await settle(el);
    await settle(el);
    expect(el.querySelectorAll('lr-option').length).to.equal(1);
    expect(el.value).to.deep.equal(['basque']);
  });

  it('stays while the application lists no option with its value', async () => {
    const el = await fixture<LyraCombobox>(html`<lr-combobox allow-create multiple></lr-combobox>`);
    await create(el, 'basque');
    el.append(ownOption('fr', 'French'));
    await settle(el);
    expect(el.querySelectorAll('lr-option').length).to.equal(2);
    expect(el.value).to.deep.equal(['basque']);
  });

  it('survives an option change while the combobox is off the page, and still gives way later', async () => {
    const el = await fixture<LyraCombobox>(html`<lr-combobox allow-create multiple></lr-combobox>`);
    await create(el, 'basque');
    const parent = el.parentNode!;
    el.remove();
    el.append(ownOption('fr', 'French'));
    await settle(el);
    parent.append(el);
    await settle(el);
    expect(entries(el).length).to.equal(1);
    expect(el.value).to.deep.equal(['basque']);

    const own = ownOption('basque', 'Basque');
    el.append(own);
    await settle(el);
    await settle(el);
    expect(entries(el).length).to.equal(1);
    expect(entries(el)[0] === own).to.equal(true);
  });

  it("leaves the application's own duplicate values alone", async () => {
    const el = await fixture<LyraCombobox>(html`
      <lr-combobox allow-create multiple>
        <lr-option value="basque">One</lr-option><lr-option value="basque">Two</lr-option>
      </lr-combobox>
    `);
    await settle(el);
    expect(entries(el).length).to.equal(2);
  });
});

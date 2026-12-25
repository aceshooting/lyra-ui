import { expect, fixture } from '@open-wc/testing';
import '../components/lr-input.js';
import '../components/lr-textarea.js';
import '../components/lr-combobox.js';
import '../components/lr-table.js';
import type { LyraElement } from './lyra-element.js';

type Corrected = LyraElement & { autocorrect: boolean };

for (const name of ['lr-input', 'lr-textarea', 'lr-combobox', 'lr-table']) {
  it(`${name} renders for a new autocorrect state only`, async () => {
    const el = await fixture<Corrected>(`<${name} aria-label="Field"></${name}>`);
    const renders = async (change: () => void): Promise<number> => {
      await el.updateComplete;
      let count = 0;
      const controller = { hostUpdated: () => { count++; } };
      el.addController(controller);
      change();
      while (!(await el.updateComplete));
      el.removeController(controller);
      return count;
    };
    await renders(() => { el.autocorrect = false; });
    expect(await renders(() => { el.autocorrect = false; }), 'same value').to.equal(0);
    expect(await renders(() => { el.autocorrect = true; }), 'new value').to.equal(1);
    if (name === 'lr-table') return;
    const hint = () => el.shadowRoot!.querySelector('input, textarea')!.getAttribute('autocorrect');
    expect(hint()).to.equal(null);
    await renders(() => el.setAttribute('autocorrect', 'on'));
    expect(hint(), 'attribute added').to.equal('on');
    await renders(() => el.removeAttribute('autocorrect'));
    expect(hint(), 'attribute removed').to.equal(null);
  });
}

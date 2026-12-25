import { expect, fixture, html } from '@open-wc/testing';
import '../../lr-combobox.js';
import '../../lr-option.js';
import type { LyraCombobox } from './combobox.class.js';

for (const multiple of [false, true]) {
  it(`renders nothing for an equal ${multiple ? 'multiple' : 'single'} value`, async () => {
    const el = await fixture<LyraCombobox>(html`<lr-combobox ?multiple=${multiple}>
      <lr-option value="a">Alpha</lr-option><lr-option value="b">Beta</lr-option>
    </lr-combobox>`);
    const value = (id: string) => (multiple ? [id] : id) as never;
    let renders = 0;
    el.addController({ hostUpdated: () => { renders++; } });
    const settle = async (): Promise<number> => {
      while (!(await el.updateComplete));
      const count = renders;
      renders = 0;
      return count;
    };
    el.value = value('a');
    expect(await settle(), 'new value').to.be.greaterThan(0);
    el.value = value('a');
    expect(await settle(), 'equal value').to.equal(0);
    el.value = value('b');
    expect(await settle(), 'other value').to.be.greaterThan(0);
    expect(el.value).to.deep.equal(value('b'));
    if (!multiple) expect(el.shadowRoot!.querySelector('input')!.value).to.equal('Beta');
    // Typed text is replaced by the committed label only while the list is closed and rendered.
    el.show();
    await settle();
    el.value = value('b');
    expect(await settle(), 'open list').to.be.greaterThan(0);
  });
}

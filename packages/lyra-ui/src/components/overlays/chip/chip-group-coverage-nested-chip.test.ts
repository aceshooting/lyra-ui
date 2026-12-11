import { expect, fixture, html } from '@open-wc/testing';
import '../../lr-chip-group.js';
import '../../lr-chip.js';
import type { LyraChipGroup } from '../../lr-chip-group.js';
import type { LyraChip } from '../../lr-chip.js';

describe('lr-chip-group selection ownership', () => {
  it('leaves a chip nested inside other slotted content out of the group selection', async () => {
    const group = await fixture<LyraChipGroup>(html`<lr-chip-group aria-label="Filter" selection="multiple">
      <lr-chip value="a">A</lr-chip>
      <div><lr-chip id="nested" value="b" toggleable>B</lr-chip></div>
    </lr-chip-group>`);
    const nested = group.querySelector<LyraChip>('#nested')!;
    await nested.updateComplete;
    const groupChanges: unknown[] = [];
    group.addEventListener('lr-change', (event) => {
      if (event.target === group) groupChanges.push((event as CustomEvent).detail.value);
    });

    nested.shadowRoot!.querySelector<HTMLButtonElement>('[part="toggle-button"]')!.click();
    await nested.updateComplete;
    await group.updateComplete;
    expect(nested.selected, 'the nested chip still toggles itself').to.equal(true);
    expect(group.value).to.deep.equal([]);
    expect(groupChanges).to.deep.equal([]);

    const owned = group.querySelector<LyraChip>('lr-chip[value="a"]')!;
    owned.shadowRoot!.querySelector<HTMLButtonElement>('[part="toggle-button"]')!.click();
    await group.updateComplete;
    expect(group.value).to.deep.equal(['a']);
    expect(groupChanges).to.deep.equal([['a']]);
    await expect(group).to.be.accessible();
  });
});

import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import '../../lr-chip-group.js';
import '../../lr-chip.js';
import type { LyraChipGroup } from '../../lr-chip-group.js';
import type { LyraChip } from '../../lr-chip.js';
import { renderedTemplateWhitespace } from '../../../../test/rendered-whitespace.js';

const chip = (value: string, label = value): LyraChip => {
  const element = document.createElement('lr-chip') as LyraChip;
  element.value = value;
  element.textContent = label;
  return element;
};
const indicator = (group: LyraChipGroup): HTMLButtonElement | null =>
  group.shadowRoot!.querySelector<HTMLButtonElement>('[part="overflow-indicator"]');

describe('lr-chip-group reconnect', () => {
  it('counts children added while detached and renders their overflow indicator', async () => {
    const host = await fixture<HTMLDivElement>(html`<div></div>`);
    const group = document.createElement('lr-chip-group') as LyraChipGroup;
    group.maxVisible = 1;
    group.append(chip('a'));
    host.append(group);
    await group.updateComplete;
    expect(indicator(group) === null).to.equal(true);

    group.remove();
    group.append(chip('b'), chip('c'));
    host.append(group);
    await group.updateComplete;
    expect(indicator(group)?.textContent?.trim()).to.equal('+2');
    expect(Array.from(group.children, (child) => (child as HTMLElement).hidden)).to.deep.equal([false, true, true]);
  });

  it('presses a selected chip added while detached', async () => {
    const host = await fixture<HTMLDivElement>(html`<div></div>`);
    const group = document.createElement('lr-chip-group') as LyraChipGroup;
    group.selection = 'single';
    group.value = 'b';
    group.append(chip('a'));
    host.append(group);
    await group.updateComplete;

    group.remove();
    const late = chip('b');
    group.append(late);
    host.append(group);
    await group.updateComplete;
    await late.updateComplete;
    expect([late.toggleable, late.selected]).to.deep.equal([true, true]);
  });
});

describe('lr-chip-group selection values', () => {
  it('keeps the all chip out of value whichever attribute arrives first', async () => {
    const group = await fixture<LyraChipGroup>(html`<lr-chip-group selection="multiple" value="all,a" all-value="all">
      <lr-chip value="all">All</lr-chip><lr-chip value="a">A</lr-chip>
    </lr-chip-group>`);
    expect(group.value).to.deep.equal(['a']);
    group.value = ['all'];
    await group.updateComplete;
    const all = group.querySelector<LyraChip>('lr-chip[value="all"]')!;
    await all.updateComplete;
    expect(group.value).to.deep.equal([]);
    expect(all.selected, 'the all chip stands for the empty selection').to.equal(true);
  });

  it('clears on an untyped non-iterable value instead of throwing', async () => {
    const group = await fixture<LyraChipGroup>(html`<lr-chip-group selection="single" value="a">
      <lr-chip value="a">A</lr-chip>
    </lr-chip-group>`);
    expect(() => { (group as unknown as { value: unknown }).value = 5; }).not.to.throw();
    expect(group.value).to.equal('');
  });

  it('treats a blank all-value as naming no chip', async () => {
    const group = await fixture<LyraChipGroup>(html`<lr-chip-group selection="multiple" all-value="">
      <lr-chip value="">Blank</lr-chip><lr-chip value="a">A</lr-chip>
    </lr-chip-group>`);
    const blank = group.querySelector<LyraChip>('lr-chip[value=""]')!;
    await blank.updateComplete;
    expect(blank.selected).to.equal(false);
  });
});

it('stays roleless under a blank or whitespace host aria-label', async () => {
  const group = await fixture<LyraChipGroup>(html`<lr-chip-group aria-label="   "><lr-chip>a</lr-chip></lr-chip-group>`);
  const base = group.shadowRoot!.querySelector('[part="base"]')!;
  expect([base.getAttribute('role'), base.getAttribute('aria-label')]).to.deep.equal([null, null]);
  group.setAttribute('aria-label', 'Tags');
  await group.updateComplete;
  expect([base.getAttribute('role'), base.getAttribute('aria-label')]).to.deep.equal(['group', 'Tags']);
});

it('defers pushing selection onto child chips until a hydrating first update has settled', async () => {
  const host = await fixture<HTMLDivElement>(html`<div></div>`);
  const group = document.createElement('lr-chip-group') as LyraChipGroup;
  // A pre-existing shadow root is the hydration signal LyraElement reads on first connect.
  group.attachShadow({ mode: 'open' });
  group.setAttribute('selection', 'single');
  group.setAttribute('value', 'a');
  const child = chip('a');
  group.append(child);
  host.append(group);
  await group.updateComplete;
  expect(child.toggleable, 'the server-equivalent first update leaves the chip alone').to.equal(false);
  await waitUntil(() => child.toggleable && child.selected, 'the corrective update presses the chip');
});

it('renders no template indentation under an inherited preserving white-space', async () => {
  const group = await fixture<LyraChipGroup>(html`<lr-chip-group max-visible="1" style="white-space: pre-wrap"
    ><lr-chip>One</lr-chip><lr-chip>Two</lr-chip><lr-chip>Three</lr-chip></lr-chip-group
  >`);
  await group.updateComplete;
  expect(renderedTemplateWhitespace(group.shadowRoot!)).to.deep.equal([]);
  indicator(group)!.click();
  await group.updateComplete;
  expect(renderedTemplateWhitespace(group.shadowRoot!)).to.deep.equal([]);
});

import { expect, fixture, html, oneEvent } from '@open-wc/testing';
import '../../lr-chip-group.js';
import '../../lr-chip.js';
import type { LyraChipGroup } from '../../lr-chip-group.js';
import type { LyraChip } from '../../lr-chip.js';

const chips = (group: LyraChipGroup) => [...group.querySelectorAll<LyraChip>('lr-chip')];
const pressed = (group: LyraChipGroup) => chips(group).filter((chip) => chip.selected).map((chip) => chip.value);
async function press(group: LyraChipGroup, value: string): Promise<CustomEvent | undefined> {
  const chip = chips(group).find((candidate) => candidate.value === value)!;
  const button = chip.shadowRoot!.querySelector<HTMLButtonElement>('[part="toggle-button"]')!;
  let detail: CustomEvent | undefined;
  group.addEventListener('lr-change', (event) => { detail = event as CustomEvent; }, { once: true });
  button.click();
  await group.updateComplete;
  await Promise.all(chips(group).map((candidate) => candidate.updateComplete));
  return detail;
}
const template = (attrs = '') => html`<lr-chip-group aria-label="Filter" selection=${attrs.includes('multiple') ? 'multiple' : attrs.includes('single') ? 'single' : 'none'}
  all-value=${attrs.includes('all') ? 'all' : ''}>
  <lr-chip value="all">All</lr-chip><lr-chip value="a">A</lr-chip><lr-chip value="b">B</lr-chip><lr-chip value="c">C</lr-chip>
</lr-chip-group>`;

describe('lr-chip-group selection', () => {
  it('leaves chips untouched while selection is unset', async () => {
    const group = await fixture<LyraChipGroup>(html`<lr-chip-group><lr-chip value="a">A</lr-chip><lr-chip value="b" toggleable selected>B</lr-chip></lr-chip-group>`);
    expect(group.selection).to.equal('none');
    expect(group.hasAttribute('selection')).to.be.false;
    expect(chips(group).map((chip) => chip.toggleable)).to.deep.equal([false, true]);
    expect(pressed(group)).to.deep.equal(['b']);
  });

  it('single: presses the valued chip, swaps on press, releases on re-press, and emits lr-change', async () => {
    const group = await fixture<LyraChipGroup>(html`<lr-chip-group selection="single" value="a"><lr-chip value="a">A</lr-chip><lr-chip value="b">B</lr-chip><lr-chip>no value</lr-chip></lr-chip-group>`);
    await Promise.all(chips(group).map((chip) => chip.updateComplete));
    expect(chips(group).map((chip) => chip.toggleable)).to.deep.equal([true, true, false]);
    expect(pressed(group)).to.deep.equal(['a']);
    expect(group.value).to.equal('a');
    const swapped = await press(group, 'b');
    expect(swapped!.detail).to.deep.equal({ value: 'b' });
    expect(pressed(group)).to.deep.equal(['b']);
    const released = await press(group, 'b');
    expect(released!.detail).to.deep.equal({ value: '' });
    expect(pressed(group)).to.deep.equal([]);
  });

  it('multiple: accumulates, the attribute is comma separated, and the value is an array', async () => {
    const group = await fixture<LyraChipGroup>(html`<lr-chip-group value="a,b" selection="multiple"><lr-chip value="a">A</lr-chip><lr-chip value="b">B</lr-chip><lr-chip value="c">C</lr-chip></lr-chip-group>`);
    await Promise.all(chips(group).map((chip) => chip.updateComplete));
    expect(group.value).to.deep.equal(['a', 'b']);
    expect(pressed(group)).to.deep.equal(['a', 'b']);
    const added = await press(group, 'c');
    expect(added!.detail).to.deep.equal({ value: ['a', 'b', 'c'] });
    const removed = await press(group, 'a');
    expect(removed!.detail).to.deep.equal({ value: ['b', 'c'] });
  });

  it('assigning value is silent and re-presses chips; null clears', async () => {
    const group = await fixture<LyraChipGroup>(html`<lr-chip-group selection="multiple"><lr-chip value="a">A</lr-chip><lr-chip value="b">B</lr-chip></lr-chip-group>`);
    let fired = 0;
    group.addEventListener('lr-change', () => { fired += 1; });
    group.value = ['b'];
    await group.updateComplete;
    await Promise.all(chips(group).map((chip) => chip.updateComplete));
    expect(pressed(group)).to.deep.equal(['b']);
    group.value = null as never;
    await group.updateComplete;
    await Promise.all(chips(group).map((chip) => chip.updateComplete));
    expect(pressed(group)).to.deep.equal([]);
    expect(fired).to.equal(0);
  });

  it('the all chip is pressed while empty, clears the selection, and cannot be un-pressed', async () => {
    const group = await fixture<LyraChipGroup>(template('multiple all'));
    await Promise.all(chips(group).map((chip) => chip.updateComplete));
    expect(pressed(group), 'empty selection presses all').to.deep.equal(['all']);
    await press(group, 'a');
    await press(group, 'b');
    expect(pressed(group)).to.deep.equal(['a', 'b']);
    const cleared = await press(group, 'all');
    expect(cleared!.detail).to.deep.equal({ value: [] });
    expect(pressed(group)).to.deep.equal(['all']);
    const again = await press(group, 'all');
    expect(again, 'pressing the pressed all chip is a no-op').to.be.undefined;
    expect(pressed(group)).to.deep.equal(['all']);
    await press(group, 'a');
    const back = await press(group, 'a');
    expect(back!.detail, 'releasing the last chip returns to all').to.deep.equal({ value: [] });
    expect(pressed(group)).to.deep.equal(['all']);
    expect(group.value, 'all is never part of value').to.deep.equal([]);
  });

  it('a late-added chip joins the model', async () => {
    const group = await fixture<LyraChipGroup>(html`<lr-chip-group selection="single" value="z"><lr-chip value="a">A</lr-chip></lr-chip-group>`);
    const late = document.createElement('lr-chip') as LyraChip;
    late.value = 'z';
    group.append(late);
    await oneEvent(group.shadowRoot!.querySelector('slot')!, 'slotchange');
    await group.updateComplete;
    await late.updateComplete;
    expect(late.selected).to.be.true;
    expect(late.toggleable).to.be.true;
  });
});

describe('lr-chip-group selection with chip values assigned late', () => {
  const settle = async (group: LyraChipGroup): Promise<void> => {
    await group.updateComplete;
    await new Promise((resolve) => setTimeout(resolve, 0));
    await Promise.all(chips(group).map((chip) => chip.updateComplete));
  };

  it('presses a chip whose value arrives after the group value', async () => {
    const group = await fixture<LyraChipGroup>(html`<lr-chip-group selection="multiple"><lr-chip>A</lr-chip><lr-chip>B</lr-chip></lr-chip-group>`);
    group.value = ['b'];
    await settle(group);
    const [first, second] = chips(group);
    first!.value = 'a';
    second!.value = 'b';
    await settle(group);
    expect(pressed(group)).to.deep.equal(['b']);
    expect(second!.toggleable).to.equal(true);
  });

  it('releases a chip whose value changes away from the selection', async () => {
    const group = await fixture<LyraChipGroup>(html`<lr-chip-group selection="single" value="a"><lr-chip value="a">A</lr-chip><lr-chip value="b">B</lr-chip></lr-chip-group>`);
    await settle(group);
    expect(pressed(group)).to.deep.equal(['a']);
    chips(group)[0]!.value = 'z';
    await settle(group);
    expect(pressed(group)).to.deep.equal([]);
    expect(group.value).to.equal('a');
  });
});

it('names no "all" chip with an all-value of spaces', async () => {
  const group = await fixture<LyraChipGroup>(html`<lr-chip-group selection="single" all-value="  "><lr-chip value="  ">All</lr-chip><lr-chip value="a">A</lr-chip></lr-chip-group>`);
  await Promise.all(chips(group).map((chip) => chip.updateComplete));
  expect(pressed(group)).to.deep.equal([]);
});

it('takes no blank value into a multiple selection', async () => {
  const group = await fixture<LyraChipGroup>(html`<lr-chip-group selection="multiple"><lr-chip value="">Blank</lr-chip><lr-chip value="a">A</lr-chip></lr-chip-group>`);
  await Promise.all(chips(group).map((chip) => chip.updateComplete));
  const changes: unknown[] = [];
  group.addEventListener('lr-change', (event) => changes.push((event as CustomEvent<{ value: unknown }>).detail.value));
  for (const chip of chips(group)) {
    (chip.shadowRoot!.querySelector<HTMLElement>('button') ?? chip).click();
    await chip.updateComplete;
  }
  expect([changes, group.value, pressed(group)]).to.deep.equal([[['a']], ['a'], ['a']]);
});

it('leaves the empty selection to the "all" chip when the value of another chip becomes blank', async () => {
  const group = await fixture<LyraChipGroup>(html`<lr-chip-group selection="single" all-value="all" value="a"><lr-chip value="all">All</lr-chip><lr-chip value="a">A</lr-chip></lr-chip-group>`);
  await Promise.all(chips(group).map((chip) => chip.updateComplete));
  chips(group)[1]!.value = '';
  await chips(group)[1]!.updateComplete;
  group.value = '';
  await group.updateComplete;
  expect(pressed(group)).to.deep.equal(['all']);
  const changes: unknown[] = [];
  group.addEventListener('lr-change', (event) => changes.push((event as CustomEvent<{ value: unknown }>).detail.value));
  const blank = chips(group)[1]!;
  (blank.shadowRoot!.querySelector<HTMLElement>('button') ?? blank).click();
  await blank.updateComplete;
  group.value = group.value;
  await group.updateComplete;
  expect([changes, group.value, pressed(group)]).to.deep.equal([[], '', ['all']]);
});

it('hands a pressed blank chip over to an "all" chip that is named later', async () => {
  const group = await fixture<LyraChipGroup>(html`<lr-chip-group selection="single"><lr-chip value="all">All</lr-chip><lr-chip value="">Any</lr-chip></lr-chip-group>`);
  await Promise.all(chips(group).map((chip) => chip.updateComplete));
  await press(group, '');
  expect(pressed(group)).to.deep.equal(['']);
  group.allValue = 'all';
  await group.updateComplete;
  expect([group.value, pressed(group)]).to.deep.equal(['', ['all']]);
});

it('releases only its own chip of a multiple selection when a value becomes blank', async () => {
  const group = await fixture<LyraChipGroup>(html`<lr-chip-group selection="multiple" value="a,b"><lr-chip value="a">A</lr-chip><lr-chip value="b">B</lr-chip><lr-chip toggleable selected>Mine</lr-chip></lr-chip-group>`);
  await Promise.all(chips(group).map((chip) => chip.updateComplete));
  const [first, , mine] = chips(group);
  first!.value = '';
  mine!.value = '';
  await Promise.all(chips(group).map((chip) => chip.updateComplete));
  await group.updateComplete;
  expect([first!.selected, first!.toggleable, mine!.selected, mine!.toggleable]).to.deep.equal([false, false, true, true]);
  first!.value = 'a';
  await first!.updateComplete;
  await group.updateComplete;
  expect([first!.selected, first!.toggleable]).to.deep.equal([true, true]);
});

describe('lr-chip-group gives a chip its own state back when it lets it go', () => {
  const settle = async (...groups: LyraChipGroup[]): Promise<void> => {
    await new Promise((resolve) => setTimeout(resolve, 0));
    for (const group of groups) await group.updateComplete;
  };
  const state = (chip: LyraChip) => [chip.selected, chip.toggleable];
  const mount = async () => {
    const group = await fixture<LyraChipGroup>(html`<lr-chip-group selection="multiple" value="a"><lr-chip value="a">A</lr-chip><lr-chip value="b" toggleable selected>B</lr-chip></lr-chip-group>`);
    await settle(group);
    const [a, b] = chips(group) as [LyraChip, LyraChip];
    expect([state(a), state(b)]).to.deep.equal([[true, true], [false, true]]);
    return { group, a, b };
  };

  it('when the selection mode is turned off and on again', async () => {
    const { group, a, b } = await mount();
    group.selection = 'none';
    await settle(group);
    expect([state(a), state(b)]).to.deep.equal([[false, false], [true, true]]);
    group.selection = 'multiple';
    await settle(group);
    expect([state(a), state(b)]).to.deep.equal([[true, true], [false, true]]);
    a.value = '';
    await settle(group);
    expect(state(a)).to.deep.equal([false, false]);
  });

  it('when it is removed, and keeps it through a move to another group', async () => {
    const { group, a } = await mount();
    const other = await fixture<LyraChipGroup>(html`<lr-chip-group selection="single" value="a"></lr-chip-group>`);
    other.append(a);
    await settle(group, other);
    expect(state(a)).to.deep.equal([true, true]);
    a.remove();
    await settle(other);
    expect(state(a)).to.deep.equal([false, false]);
  });

  it('when the group itself is taken away, but not while its chips stay in it', async () => {
    const { group, a, b } = await mount();
    const parent = group.parentElement!;
    group.remove();
    expect(state(a), 'still in the group').to.deep.equal([true, true]);
    parent.append(group);
    expect(state(a)).to.deep.equal([true, true]);
    group.replaceWith(a);
    expect(state(a)).to.deep.equal([false, false]);
    parent.append(b);
    await settle();
    expect(state(b), 'taken out of a group that is no longer in the document').to.deep.equal([true, true]);
  });

  it('when the value of a forwarded chip becomes blank', async () => {
    const host = await fixture<HTMLElement>(html`<div><lr-chip value="a">A</lr-chip></div>`);
    host.attachShadow({ mode: 'open' }).innerHTML = '<lr-chip-group selection="multiple" value="a"><slot></slot></lr-chip-group>';
    const group = host.shadowRoot!.querySelector('lr-chip-group')!;
    const chip = host.querySelector('lr-chip')!;
    await settle(group);
    await settle(group);
    expect(state(chip)).to.deep.equal([true, true]);
    chip.value = '';
    await settle(group);
    expect(state(chip)).to.deep.equal([false, false]);
  });
});

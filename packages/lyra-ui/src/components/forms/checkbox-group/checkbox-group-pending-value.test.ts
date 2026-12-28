// A group value assigned while its checkboxes do not yet carry matching values is applied once they do.
import { expect, fixture, html } from '@open-wc/testing';
import '../../lr-checkbox.js';
import '../../lr-checkbox-group.js';
import type { LyraCheckbox } from '../../lr-checkbox.js';
import type { LyraCheckboxGroup } from '../../lr-checkbox-group.js';

const settle = async (group: LyraCheckboxGroup): Promise<void> => {
  await group.updateComplete;
  await new Promise((resolve) => setTimeout(resolve, 0));
  await group.updateComplete;
};

const checkedValues = (group: LyraCheckboxGroup): string[] =>
  ([...group.querySelectorAll('lr-checkbox')] as LyraCheckbox[])
    .filter((box) => box.checked)
    .map((box) => box.value);

async function valuelessGroup() {
  const form = await fixture<HTMLFormElement>(html`<form><lr-checkbox-group name="picks"></lr-checkbox-group></form>`);
  const group = form.querySelector('lr-checkbox-group') as LyraCheckboxGroup;
  // Placeholder values stand in for "not loaded yet" without tripping the duplicate-value warning
  // three default `'on'` children would raise.
  const boxes = Array.from({ length: 3 }, (_, index) => {
    const box = document.createElement('lr-checkbox') as LyraCheckbox;
    box.value = `loading-${index}`;
    return box;
  });
  group.append(...boxes);
  await settle(group);
  return { form, group, boxes };
}

const giveValues = (boxes: LyraCheckbox[]): void => {
  ['a', 'b', 'c'].forEach((value, index) => { boxes[index]!.value = value; });
};

describe('lr-checkbox-group value assigned before its checkboxes have matching values', () => {
  it('clears the last removed option immediately and applies the assignment to arriving options', async () => {
    for (const requested of [[], ['b']]) {
      const form = await fixture<HTMLFormElement>(html`<form><lr-checkbox-group name="picks" required>
        <lr-checkbox value="a">A</lr-checkbox>
      </lr-checkbox-group></form>`);
      const group = form.querySelector<LyraCheckboxGroup>('lr-checkbox-group')!;
      const first = group.querySelector<LyraCheckbox>('lr-checkbox')!;
      group.value = ['a'];
      expect(new FormData(form).getAll('picks')).to.deep.equal(['a']);
      first.remove();
      group.value = requested;
      expect(new FormData(form).getAll('picks')).to.deep.equal([]);
      expect(group.value).to.deep.equal([]);
      expect(group.validity.valueMissing).to.equal(true);

      const second = document.createElement('lr-checkbox') as LyraCheckbox;
      second.value = 'b';
      group.append(first, second);
      await settle(group);
      expect(checkedValues(group)).to.deep.equal(requested);
      expect(new FormData(form).getAll('picks')).to.deep.equal(requested);
    }
  });

  it('checks the matching boxes once their values arrive after the group value', async () => {
    const { form, group, boxes } = await valuelessGroup();
    group.value = ['b', 'c'];
    giveValues(boxes);
    await settle(group);
    expect(checkedValues(group)).to.deep.equal(['b', 'c']);
    expect([...group.value]).to.deep.equal(['b', 'c']);
    expect(new FormData(form).getAll('picks')).to.deep.equal(['b', 'c']);
  });

  it('applies a value naming one box that is appended without a value and then given one', async () => {
    const form = await fixture<HTMLFormElement>(html`<form><lr-checkbox-group name="picks">
      <lr-checkbox value="a">A</lr-checkbox>
    </lr-checkbox-group></form>`);
    const group = form.querySelector('lr-checkbox-group') as LyraCheckboxGroup;
    group.value = ['b'];
    const late = document.createElement('lr-checkbox') as LyraCheckbox;
    group.append(late);
    await settle(group);
    expect(late.checked).to.equal(false);
    late.value = 'b';
    await settle(group);
    expect(late.checked).to.equal(true);
    expect([...group.value]).to.deep.equal(['b']);
  });

  it('lets a user toggle made while the value is pending win over the late match', async () => {
    const { group, boxes } = await valuelessGroup();
    group.value = ['b'];
    boxes[0]!.click();
    await settle(group);
    giveValues(boxes);
    await settle(group);
    expect(checkedValues(group)).to.deep.equal(['a']);
  });

  it('lets a checked write to an option that has just arrived win over the pending value', async () => {
    const option = (value: string): LyraCheckbox => {
      const box = document.createElement('lr-checkbox') as LyraCheckbox;
      box.value = value;
      return box;
    };
    const group = await fixture<LyraCheckboxGroup>(html`<lr-checkbox-group></lr-checkbox-group>`);
    group.value = ['b'];
    const first = option('a');
    group.append(first);
    first.checked = true;
    expect(checkedValues(group)).to.deep.equal(['a']);
    await settle(group);
    group.append(option('b'));
    await settle(group);
    expect(checkedValues(group)).to.deep.equal(['a']);
    expect([...group.value]).to.deep.equal(['a']);
  });

  it('lets a checked write win over the pending value before the group is in the document', async () => {
    const form = await fixture<HTMLFormElement>(html`<form></form>`);
    const group = document.createElement('lr-checkbox-group') as LyraCheckboxGroup;
    group.name = 'picks';
    group.value = ['b'];
    group.innerHTML = '<lr-checkbox value="a">A</lr-checkbox><lr-checkbox value="b">B</lr-checkbox>';
    customElements.upgrade(group);
    group.querySelector<LyraCheckbox>('lr-checkbox')!.checked = true;
    form.append(group);
    await settle(group);
    expect(checkedValues(group)).to.deep.equal(['a']);
    expect(new FormData(form).getAll('picks')).to.deep.equal(['a']);
  });

  it('lets a write of the unchecked state an arriving option already has win as well', async () => {
    const group = await fixture<LyraCheckboxGroup>(html`<lr-checkbox-group></lr-checkbox-group>`);
    group.value = ['b'];
    const box = document.createElement('lr-checkbox') as LyraCheckbox;
    box.value = 'b';
    group.append(box);
    box.checked = false;
    await settle(group);
    expect([box.checked, group.value.length]).to.deep.equal([false, 0]);
    // The same for an option that comes back, with a state the group once gave it.
    group.value = [];
    box.remove();
    await settle(group);
    group.value = ['b'];
    group.append(box);
    box.checked = false;
    await settle(group);
    expect([box.checked, group.value.length], 'returned').to.deep.equal([false, 0]);
  });

  it('keeps the pending value over the defaults of arriving options', async () => {
    const group = await fixture<LyraCheckboxGroup>(html`<lr-checkbox-group></lr-checkbox-group>`);
    group.value = ['b'];
    group.innerHTML = '<lr-checkbox value="a" checked>A</lr-checkbox><lr-checkbox value="b">B</lr-checkbox>';
    await settle(group);
    expect(checkedValues(group)).to.deep.equal(['b']);
  });

  it('lets a newer assignment replace the pending one', async () => {
    const { group, boxes } = await valuelessGroup();
    group.value = ['b'];
    group.value = ['c'];
    giveValues(boxes);
    await settle(group);
    expect(checkedValues(group)).to.deep.equal(['c']);
  });

  it('drops a pending value on form reset', async () => {
    const { form, group, boxes } = await valuelessGroup();
    group.value = ['b'];
    form.reset();
    giveValues(boxes);
    await settle(group);
    expect(checkedValues(group)).to.deep.equal([]);
    expect([...group.value]).to.deep.equal([]);
  });

  it('leaves an already matched assignment alone when a box value later changes (unset regression)', async () => {
    const group = await fixture<LyraCheckboxGroup>(html`<lr-checkbox-group>
      <lr-checkbox value="a">A</lr-checkbox><lr-checkbox value="b">B</lr-checkbox>
    </lr-checkbox-group>`);
    group.value = ['a'];
    await settle(group);
    const [, second] = [...group.querySelectorAll('lr-checkbox')] as LyraCheckbox[];
    second!.value = 'c';
    await settle(group);
    expect(checkedValues(group)).to.deep.equal(['a']);
    expect([...group.value]).to.deep.equal(['a']);
  });
});

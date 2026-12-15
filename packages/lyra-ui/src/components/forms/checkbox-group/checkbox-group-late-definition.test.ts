// Late definition needs a page where `lr-checkbox` has never been registered, and the tag prefix is
// a constant, so this case cannot share a page with any file that imports the checkbox eagerly.
// Only the group's own registration entry is imported statically; it must not register the option.
import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import '../../lr-checkbox-group.js';
import type { LyraCheckboxGroup } from './checkbox-group.class.js';
import type { LyraCheckbox } from '../checkbox/checkbox.class.js';

describe('<lr-checkbox-group> with a late lr-checkbox definition', () => {
  it('adopts options that upgrade after the group', async () => {
    expect(customElements.get('lr-checkbox') === undefined, 'lr-checkbox must not be registered yet').to.equal(true);
    const group = await fixture<LyraCheckboxGroup>(html`<lr-checkbox-group label="Topics" disabled size="l">
      <lr-checkbox value="a" size="s">A</lr-checkbox>
      <lr-checkbox value="b">B</lr-checkbox>
    </lr-checkbox-group>`);
    expect(() => group.formResetCallback(), 'a reset before the options upgrade').not.to.throw();
    group.value = ['b'];
    const boxes = [...group.querySelectorAll('lr-checkbox')] as LyraCheckbox[];

    await import('../../lr-checkbox.js');
    await customElements.whenDefined('lr-checkbox');
    await waitUntil(() => boxes.every((box) => box.shadowRoot !== null), 'the options never rendered');
    await group.updateComplete;

    expect(boxes.map((box) => box.matches(':state(disabled)')), 'group disablement reaches each option').to.deep.equal([true, true]);
    expect(boxes.map((box) => box.checked)).to.deep.equal([false, true]);
    expect([...group.value]).to.deep.equal(['b']);
    expect(boxes.map((box) => box.size)).to.deep.equal(['l', 'l']);

    group.removeAttribute('size');
    group.size = undefined;
    await group.updateComplete;
    expect(boxes.map((box) => box.size), 'authored sizes return').to.deep.equal(['s', 'm']);

    group.disabled = false;
    boxes[0]!.click();
    await group.updateComplete;
    expect([...group.value], 'an upgraded option still reports to its group').to.deep.equal(['a', 'b']);
  });
});

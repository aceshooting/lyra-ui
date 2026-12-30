import { expect, fixture, html } from '@open-wc/testing';
import '../../lr-checkbox.js';
import '../../lr-checkbox-group.js';
import '../../lr-radio.js';
import '../../lr-radio-group.js';
import '../../lr-toggle.js';
import '../../lr-toggle-group.js';

const SHAPES = [
  ['lr-checkbox-group', 'lr-checkbox', 'checked'],
  ['lr-radio-group', 'lr-radio', 'checked'],
  ['lr-toggle-group', 'lr-toggle', 'pressed'],
] as const;

for (const [group, option, on] of SHAPES) {
  it(`${group} counts no option whose wrapper just moved out of the options`, async () => {
    const form = await fixture<HTMLFormElement>(html`<form></form>`);
    form.innerHTML = `<${group} label="Pick"${group === 'lr-toggle-group' ? '' : ' name="pick"'}>
      <div id="out" slot="hint"></div>
      <div><span><${option} value="a">A</${option}></span></div>
      <${option} value="b">B</${option}>
    </${group}>`;
    const [first, second] = [...form.querySelectorAll(option)] as unknown as (HTMLElement & Record<string, unknown> & { updateComplete: Promise<unknown> })[];
    const owner = form.querySelector(group) as HTMLElement & { updateComplete: Promise<unknown>; readonly value: unknown };
    const chosen = (): unknown[] => group === 'lr-toggle-group' ? [...owner.value as string[]] : new FormData(form).getAll('pick');
    await Promise.all([owner.updateComplete, first!.updateComplete, second!.updateComplete]);
    first![on] = true;
    await Promise.all([owner.updateComplete, first!.updateComplete]);
    expect(chosen()).to.deep.equal(['a']);
    form.querySelector('#out')!.append(first!.parentElement!);
    second![on] = true;
    expect(chosen()).to.deep.equal(['b']);
  });
}

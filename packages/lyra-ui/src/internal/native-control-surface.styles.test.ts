import { expect, fixture, html } from '@open-wc/testing';
import { nativeControlSurface, nativeSelectOption } from './native-control-surface.styles.js';

it('paints the option list of a native select with the surface and text tokens', async () => {
  const root = await fixture<HTMLDivElement>(html`<div data-lr-theme-scope style="--lr-border-width-thin: 1px; --lr-color-border: rgb(9, 9, 9); --lr-color-surface: rgb(20, 20, 20); --lr-color-text: rgb(240, 240, 240)">
    <style>.field { ${nativeControlSurface.cssText} } ${nativeSelectOption('.field, .other').cssText}</style>
    <select class="field"><optgroup label="Group"><option>One</option></optgroup></select>
    <select class="plain"><option>Two</option></select>
  </div>`);
  for (const node of root.querySelectorAll('.field, .field optgroup, .field option')) {
    const style = getComputedStyle(node);
    expect([style.backgroundColor, style.color], node.localName).to.deep.equal(['rgb(20, 20, 20)', 'rgb(240, 240, 240)']);
  }
  expect(getComputedStyle(root.querySelector('.plain option')!).color).to.not.equal('rgb(240, 240, 240)');
});

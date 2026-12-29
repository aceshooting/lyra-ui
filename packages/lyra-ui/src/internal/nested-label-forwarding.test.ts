import { expect, fixture } from '@open-wc/testing';
import { twoFrames } from '../../test/frames.js';
import '../components/lr-checkbox.js';
import '../components/lr-menu-item.js';
import '../components/lr-option.js';
import '../components/lr-radio.js';
import '../components/lr-radio-button.js';
import '../components/lr-toggle.js';
import '../components/lr-switch.js';
import '../components/lr-tree-item.js';

/** Whether the label part takes space. */
const labelShown = (host: Element): string => {
  const part = host.shadowRoot!.querySelector<HTMLElement>('[part~="label"]');
  return part && part.checkVisibility() ? 'shown' : '';
};

const cases: [string, (host: any) => string, string[]][] = [
  ['lr-option', (host) => host.label, ['One', 'Two', '', 'Three']],
  ['lr-menu-item', (host) => host.getTextLabel(), ['One', 'Two', '', 'Three']],
  ['lr-tree-item', (host) => host.nodeLabel, ['One', 'Two', '', 'Three']],
  ['lr-checkbox', labelShown, ['shown', 'shown', '', 'shown']],
  ['lr-radio', labelShown, ['shown', 'shown', '', 'shown']],
  ['lr-switch', labelShown, ['shown', 'shown', '', 'shown']],
];

for (const [name, read, expected] of cases) {
  it(`${name} follows a label that two nested wrappers forward`, async () => {
    const outer = await fixture<HTMLElement>('<div>One</div>');
    outer.attachShadow({ mode: 'open' }).innerHTML = '<div><slot></slot></div>';
    const inner = outer.shadowRoot!.firstElementChild!;
    inner.attachShadow({ mode: 'open' }).innerHTML = `<${name}${name === 'lr-option' ? ' value="v"' : ''}><slot></slot></${name}>`;
    const host = inner.shadowRoot!.firstElementChild!;
    const seen: string[] = [];
    for (const text of ['One', 'Two', '', 'Three']) {
      outer.replaceChildren(text);
      await twoFrames();
      await twoFrames();
      seen.push(read(host));
    }
    expect(seen).to.deep.equal(expected);
  });
}

for (const [name, read, expected] of cases) {
  it(`${name} finds a label that arrives behind two empty wrappers`, async () => {
    const outer = await fixture<HTMLElement>('<div></div>');
    outer.attachShadow({ mode: 'open' }).innerHTML = '<div><slot></slot></div>';
    const inner = outer.shadowRoot!.firstElementChild!;
    inner.attachShadow({ mode: 'open' }).innerHTML = `<${name}${name === 'lr-option' ? ' value="v"' : ''}><slot></slot></${name}>`;
    const host = inner.shadowRoot!.firstElementChild!;
    const seen: string[] = [];
    for (const text of ['', 'One', '', 'Two']) {
      if (text) {
        const label = document.createElement('span');
        label.textContent = text;
        outer.replaceChildren(label);
      } else outer.replaceChildren();
      await twoFrames();
      await twoFrames();
      seen.push(read(host));
    }
    expect(seen).to.deep.equal(['', expected[0], '', expected[1]]);
  });
}

for (const name of ['lr-checkbox', 'lr-switch', 'lr-radio', 'lr-radio-button', 'lr-toggle'] as const) {
  it(`${name} ignores a canceled click and accepts the next activation`, async () => {
    const wrap = await fixture<HTMLElement>(`<div><label for="choice">Choice</label><${name} id="choice">Choose</${name}></div>`);
    const host = wrap.querySelector(name)!;
    const active = () => 'checked' in host ? host.checked : host.pressed;
    let requests = 0;
    wrap.addEventListener('lr-change-request', () => { requests++; });
    wrap.addEventListener('click', event => event.preventDefault(), { capture: true, once: true });
    host.click();
    expect([active(), requests]).to.deep.equal([false, 0]);
    if (name === 'lr-toggle') host.click();
    else wrap.querySelector('label')!.click();
    await twoFrames();
    expect([active(), requests]).to.deep.equal([true, 1]);
  });
}

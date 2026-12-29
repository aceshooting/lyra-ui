import { expect, fixture, waitUntil } from '@open-wc/testing';
import '../../lr-dropdown.js';
import '../../lr-popover.js';
import '../../lr-tooltip.js';
import type { LyraPopover } from '../../lr-popover.js';

for (const [name, attribute] of [['popover', 'aria-expanded'], ['dropdown', 'aria-expanded'], ['tooltip', 'aria-describedby']] as const) {
  it(`lr-${name} hands its relationship to a new \`for\` control beside an anchor`, async () => {
    const box = await fixture<HTMLElement>(`<div><button id="control">One</button><button id="place">Place</button>
      <lr-${name} for="control">Content</lr-${name}></div>`);
    const overlay = box.querySelector<LyraPopover>(`lr-${name}`)!;
    const control = box.querySelector('#control')!;
    overlay.anchor = box.querySelector('#place');
    overlay.open = true;
    await overlay.updateComplete;
    await waitUntil(() => control.hasAttribute(attribute), 'the first control');
    const fresh = Object.assign(document.createElement('button'), { id: 'control', textContent: 'Two' });
    control.replaceWith(fresh);
    await waitUntil(() => fresh.hasAttribute(attribute), 'a replaced control');
    const sibling = Object.assign(document.createElement('button'), { textContent: 'Three' });
    box.prepend(sibling);
    fresh.id = '';
    sibling.id = 'control';
    await waitUntil(() => sibling.hasAttribute(attribute), 'a moved id');
    expect([control, fresh].map((old) => old.hasAttribute(attribute))).to.deep.equal([false, false]);
  });
}

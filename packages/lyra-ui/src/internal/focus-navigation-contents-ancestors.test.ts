import { expect, fixture, html } from '@open-wc/testing';
import { isComposedSubtreeAvailable } from './focus-navigation.js';
import { firstComposedFocusTarget } from './focus-traversal.js';

describe('availability of elements without a box of their own', () => {
  it('follows nested display: contents ancestors to the first rendered box', async () => {
    const root = await fixture<HTMLElement>(html`
      <div><div style="display: contents"><div style="display: contents">
        <span id="deep" style="display: contents">Deep</span>
      </div></div></div>
    `);
    const target = root.querySelector('#deep')!;
    expect(isComposedSubtreeAvailable(target)).to.equal(true);
    root.style.visibility = 'hidden';
    expect(isComposedSubtreeAvailable(target)).to.equal(false);
  });

  it('stops at the depth limit while looking for a rendered ancestor', async () => {
    const root = await fixture<HTMLElement>(html`
      <div><div style="display: contents"><div style="display: contents"><div style="display: contents">
        <span id="deep" style="display: contents">Deep</span>
      </div></div></div></div>
    `);
    const target = root.querySelector('#deep')!;
    expect(isComposedSubtreeAvailable(target, { maxDepth: 2 })).to.equal(false);
    expect(isComposedSubtreeAvailable(target, { maxDepth: 50 })).to.equal(true);
  });

  it('skips a delegating host in favour of the control inside it', async () => {
    const root = await fixture<HTMLElement>(html`<div><div id="host" tabindex="0"></div></div>`);
    root.querySelector('#host')!.attachShadow({ mode: 'open', delegatesFocus: true }).innerHTML = '<button id="inner">Go</button>';
    expect(firstComposedFocusTarget(root)?.id).to.equal('inner');
  });
});

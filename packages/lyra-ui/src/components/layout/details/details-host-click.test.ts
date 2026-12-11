import { expect, fixture, html } from '@open-wc/testing';
import '../../lr-details.js';
import type { LyraDetails } from '../../lr-details.js';

describe('lr-details host click before render', () => {
  it('keeps the native click of a details host that has not rendered yet, then toggles once rendered', async () => {
    const el = document.createElement('lr-details') as LyraDetails;
    el.summary = 'Settings';
    let clicks = 0;
    el.addEventListener('click', () => { clicks += 1; });
    el.click();
    expect([clicks, el.open]).to.deep.equal([1, false]);

    const wrapper = await fixture<HTMLElement>(html`<div></div>`);
    wrapper.append(el);
    await el.updateComplete;
    el.click();
    expect(el.open).to.equal(true);
  });
});

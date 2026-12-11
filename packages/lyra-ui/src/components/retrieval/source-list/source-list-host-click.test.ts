import { expect, fixture, html } from '@open-wc/testing';
import '../../lr-source-list.js';
import type { LyraSourceList } from './source-list.class.js';

describe('lr-source-list host click', () => {
  it('keeps the native click before the first render, then expands the list once rendered', async () => {
    const el = document.createElement('lr-source-list') as LyraSourceList;
    const events: string[] = [];
    el.addEventListener('click', () => events.push('click'));
    el.addEventListener('lr-toggle', () => events.push('toggle'));
    el.click();
    expect(events).to.deep.equal(['click']);

    const wrapper = await fixture<HTMLElement>(html`<div></div>`);
    wrapper.append(el);
    await el.updateComplete;
    events.length = 0;
    el.click();
    expect([events.includes('toggle'), el.expanded]).to.deep.equal([true, true]);
  });
});

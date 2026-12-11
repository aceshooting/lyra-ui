import { expect, fixture, html } from '@open-wc/testing';
import '../../lr-thinking-panel.js';
import type { LyraThinkingPanel } from './thinking-panel.class.js';

describe('lr-thinking-panel host click', () => {
  it('keeps the native click before the first render, then expands the panel once rendered', async () => {
    const el = document.createElement('lr-thinking-panel') as LyraThinkingPanel;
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

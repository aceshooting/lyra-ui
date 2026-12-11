import { expect, fixture, html } from '@open-wc/testing';
import '../../lr-citation-badge.js';
import type { LyraCitationBadge } from './citation-badge.class.js';

describe('lr-citation-badge host click', () => {
  it('keeps the native click before the first render, then activates the citation once rendered', async () => {
    const el = document.createElement('lr-citation-badge') as LyraCitationBadge;
    el.sourceId = 'src-1';
    const events: string[] = [];
    el.addEventListener('click', () => events.push('click'));
    el.addEventListener('lr-citation-activate', () => events.push('activate'));
    el.click();
    expect(events).to.deep.equal(['click']);

    const wrapper = await fixture<HTMLElement>(html`<div></div>`);
    wrapper.append(el);
    await el.updateComplete;
    events.length = 0;
    el.click();
    expect(events).to.include('activate');
  });
});

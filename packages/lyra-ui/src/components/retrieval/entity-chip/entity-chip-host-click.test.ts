import { expect, fixture, html } from '@open-wc/testing';
import '../../lr-entity-chip.js';
import type { LyraEntityChip } from './entity-chip.class.js';

describe('lr-entity-chip host click', () => {
  it('keeps the native click before the first render, then selects the entity once rendered', async () => {
    const el = document.createElement('lr-entity-chip') as LyraEntityChip;
    el.entityId = 'ent-1';
    el.text = 'Ada Lovelace';
    const events: string[] = [];
    el.addEventListener('click', () => events.push('click'));
    el.addEventListener('lr-entity-select', () => events.push('select'));
    el.click();
    expect(events).to.deep.equal(['click']);

    const wrapper = await fixture<HTMLElement>(html`<div></div>`);
    wrapper.append(el);
    await el.updateComplete;
    events.length = 0;
    el.click();
    expect(events).to.include('select');
  });
});

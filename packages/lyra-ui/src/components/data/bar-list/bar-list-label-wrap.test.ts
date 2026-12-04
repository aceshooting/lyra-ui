import { expect, fixture, html } from '@open-wc/testing';
import '../../lr-bar-list.js';
import type { LyraBarList } from './bar-list.class.js';

const items = [{ label: 'A very long page label that cannot possibly fit in a narrow row of the list', value: 10 }];

describe('lr-bar-list label-wrap', () => {
  it('truncates by default and wraps with label-wrap', async () => {
    const el = await fixture<LyraBarList>(html`<div style="inline-size: 20rem"><lr-bar-list label="Pages" .items=${items}></lr-bar-list></div>`).then(d => d.querySelector<LyraBarList>('lr-bar-list')!);
    await el.updateComplete;
    const label = el.shadowRoot!.querySelector<HTMLElement>('[part~="label"]')!;
    expect(getComputedStyle(label).whiteSpace).to.equal('nowrap');
    el.labelWrap = true;
    await el.updateComplete;
    expect(el.hasAttribute('label-wrap')).to.equal(true);
    expect(getComputedStyle(label).whiteSpace).to.equal('normal');
    expect(getComputedStyle(label).overflowWrap).to.equal('anywhere');
  });
});

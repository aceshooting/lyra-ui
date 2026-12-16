import { aTimeout, expect, fixture, html } from '@open-wc/testing';
import '../../lr-source-list.js';
import type { LyraSourceList } from '../../lr-source-list.js';

describe('lr-source-list while detached', () => {
  it('writes no item roles onto children changed while the list is disconnected', async () => {
    const wrapper = await fixture<HTMLElement>(html`<div><lr-source-list expanded><div>One</div></lr-source-list></div>`);
    const list = wrapper.querySelector<LyraSourceList>('lr-source-list')!;
    expect(list.querySelector('div')!.getAttribute('role'), 'precondition: connected items are list items').to.equal('listitem');
    list.remove();
    const added = document.createElement('div');
    added.textContent = 'Two';
    list.append(added);
    await aTimeout(0);
    await aTimeout(0);
    expect(added.getAttribute('role')).to.equal(null);
    added.setAttribute('role', 'note');
    wrapper.append(list);
    await list.updateComplete;
    await aTimeout(0);
    expect(added.getAttribute('role'), 'an author role set while detached survives reconnection').to.equal('note');
  });
});

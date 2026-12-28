import { fixture, expect, html } from '@open-wc/testing';
import '../../lr-tool-timeline.js';
import type { LyraToolTimeline } from '../../lr-tool-timeline.js';

describe('lr-tool-timeline approval dialog registration', () => {
  it('registers lr-tool-approval-dialog only once an entry waits for approval', async () => {
    const plain = (await fixture(html`<lr-tool-timeline .entries=${[
      { id: 'a', name: 'search', args: {}, status: 'success' },
      { id: 'settled', name: 'delete', args: {}, status: 'success', needsApproval: true, approved: true },
    ]}></lr-tool-timeline>`)) as LyraToolTimeline;
    await plain.updateComplete;
    expect(customElements.get('lr-tool-approval-dialog') === undefined).to.equal(true);
    plain.entries = [{ id: 'b', name: 'delete', status: 'pending', needsApproval: true, args: {} }];
    await plain.updateComplete;
    expect(customElements.get('lr-tool-approval-dialog') !== undefined, 'updateComplete covers the registration').to.equal(true);
    expect((plain.shadowRoot!.querySelector('lr-tool-approval-dialog') as unknown as { hasUpdated: boolean }).hasUpdated,
      'and the dialog render').to.equal(true);
  });
});

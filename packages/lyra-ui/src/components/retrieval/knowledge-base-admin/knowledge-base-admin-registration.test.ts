import { expect, fixture, html } from '@open-wc/testing';
import '../../lr-knowledge-base-admin.js';
import type { LyraKnowledgeBaseAdmin } from './knowledge-base-admin.class.js';
import { registrationsDuring } from '../../../../test/registrations-during.js';

it('has what a populated Sources tab shows, and registers the ingestion queue only when its tab first opens', async () => {
  let admin!: LyraKnowledgeBaseAdmin;
  expect(await registrationsDuring(async () => {
    admin = await fixture<LyraKnowledgeBaseAdmin>(html`<lr-knowledge-base-admin
      .sources=${[{ id: 's1', name: 'Wiki', syncStatus: 'synced', permission: 'viewer' }]}></lr-knowledge-base-admin>`);
    await admin.updateComplete;
  }), 'a populated view').to.deep.equal([]);
  expect(admin.shadowRoot!.querySelector('lr-knowledge-base')?.matches(':defined')).to.equal(true);
  expect(Boolean(customElements.get('lr-ingestion-queue'))).to.equal(false);
  admin.activeTab = 'ingestion';
  await admin.updateComplete;
  const queue = admin.shadowRoot!.querySelector('lr-ingestion-queue');
  const Queue = customElements.get('lr-ingestion-queue');
  expect(Boolean(Queue && queue instanceof Queue)).to.equal(true);
});

import { expect, fixture, html } from '@open-wc/testing';
import '../../lr-knowledge-base-admin.js';
import type { LyraKnowledgeBaseAdmin } from './knowledge-base-admin.class.js';

describe('lr-knowledge-base-admin lazy sources tab', () => {
  it('registers lr-knowledge-base only when the sources tab opens', async () => {
    const admin = await fixture<LyraKnowledgeBaseAdmin>(
      html`<lr-knowledge-base-admin active-tab="ingestion"></lr-knowledge-base-admin>`,
    );
    expect(customElements.get('lr-knowledge-base')).to.equal(undefined);
    expect(customElements.get('lr-ingestion-queue')).to.not.equal(undefined);

    admin.activeTab = 'sources';
    await admin.updateComplete;
    const kb = admin.shadowRoot!.querySelector('lr-knowledge-base');
    const KbCtor = customElements.get('lr-knowledge-base');
    expect(Boolean(KbCtor && kb instanceof KbCtor)).to.equal(true);
  });
});

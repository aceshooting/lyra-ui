import { expect, waitUntil } from '@open-wc/testing';
import '../../lr-attachment-trigger.js';
import type { LyraAttachmentTrigger } from './attachment-trigger.class.js';
import { oncePerPage } from '../../../../test/once-per-page.js';

// Its own file: the menu elements must not be registered before the first use.
it('opens the capability menu in another document, whose first use registers the menu elements', async function () {
  oncePerPage(this);
  const frame = document.createElement('iframe');
  document.body.append(frame);
  try {
    const el = document.createElement('lr-attachment-trigger') as LyraAttachmentTrigger;
    el.capabilities = ['files', 'camera'];
    frame.contentDocument!.body.append(el);
    await el.updateComplete;
    el.shadowRoot!.querySelector<HTMLElement>('[part="menu-trigger"]')!.click();
    await waitUntil(
      () => el.shadowRoot!.querySelector<HTMLElement & { open: boolean }>('lr-dropdown')?.open === true,
      'the menu opens', { timeout: 5000 },
    );
    expect(el.shadowRoot!.querySelectorAll('lr-menu-item:defined').length).to.equal(2);
    await el.updateComplete;
  } finally {
    frame.remove();
  }
});

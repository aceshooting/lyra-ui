import { expect, fixture, html } from '@open-wc/testing';
import '../../lr-alert.js';
import '../../lr-toast-item.js';
import { TOAST_REGION_EVICT, TOAST_REGION_SET_ACTIVE, type ToastRegionController, type ToastRegionEntry } from '../../../internal/toast-region-protocol.js';

describe('toast entries addressed by a region that does not own them', () => {
  for (const tag of ['lr-toast-item', 'lr-alert'] as const) {
    it(`keeps ${tag} visible and in place`, async () => {
      const wrapper = await fixture<HTMLElement>(tag === 'lr-alert'
        ? html`<div><lr-alert open duration="Infinity">Saved</lr-alert></div>`
        : html`<div><lr-toast-item duration="0">Saved</lr-toast-item></div>`);
      const entry = wrapper.firstElementChild as ToastRegionEntry & { updateComplete: Promise<boolean> };
      await entry.updateComplete;
      const stranger = document.createElement('div') as unknown as ToastRegionController;
      entry[TOAST_REGION_SET_ACTIVE](stranger, false);
      expect(entry.hasAttribute('data-toast-queued'), 'not queued by a stranger').to.equal(false);
      entry[TOAST_REGION_EVICT](stranger, 'overflow');
      await entry.updateComplete;
      expect(entry.parentElement === wrapper, 'not evicted by a stranger').to.equal(true);
    });
  }
});

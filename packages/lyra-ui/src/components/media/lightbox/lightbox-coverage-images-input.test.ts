import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import '../../lr-lightbox.js';
import '../../lr-lightbox-item.js';
import type { LyraLightbox } from '../../lr-lightbox.js';

const PIXEL = 'data:image/gif;base64,R0lGODlhAQABAAAAACw=';

describe('lr-lightbox images input', () => {
  it('treats a non-array images value as an empty gallery, then accepts a real list', async () => {
    const element = await fixture<LyraLightbox>(html`<lr-lightbox .images=${[{ src: PIXEL }]}></lr-lightbox>`);
    expect(element.images.length).to.equal(1);
    Reflect.set(element, 'images', PIXEL);
    await element.updateComplete;
    expect(element.images).to.deep.equal([]);
    element.images = [{ src: PIXEL, alt: 'Pixel' }];
    await element.updateComplete;
    expect(element.images.map((image) => image.alt)).to.deep.equal(['Pixel']);
  });

  it('projects host aria-describedby in ordinary panel and native modal carrier modes', async () => {
    type Described = HTMLElement & { ariaDescribedByElements?: readonly Element[] | null };
    // Ordinary panel mode (no covering native modal): hostDescription targets [part~="panel"][role="dialog"].
    const panelWrap = await fixture<HTMLDivElement>(html`<div>
      <span id="lb-panel-desc">Panel description.</span>
      <lr-lightbox aria-describedby="lb-panel-desc" .images=${[{ src: PIXEL, alt: 'Pixel' }]}></lr-lightbox>
    </div>`);
    const panelEl = panelWrap.querySelector<LyraLightbox>('lr-lightbox')!;
    await panelEl.show();
    await panelEl.updateComplete;
    const panel = panelEl.shadowRoot!.querySelector<Described>('[part~="panel"][role="dialog"]');
    expect(panel !== null).to.equal(true);
    if (panel && Reflect.has(panel, 'ariaDescribedByElements')) {
      await waitUntil(() => (panel.ariaDescribedByElements ?? []).some((node) => node.id === 'lb-panel-desc'));
      expect((panel.ariaDescribedByElements ?? []).map((node) => node.id)).to.deep.equal(['lb-panel-desc']);
    }
    await panelEl.close();

    // Native modal carrier mode (opened while an external native <dialog> is active): targets dialog[data-native-modal-carrier].
    const outerWrap = await fixture<HTMLDivElement>(html`<div>
      <dialog id="outer-native-modal">Outer</dialog>
      <span id="lb-carrier-desc">Carrier description.</span>
      <lr-lightbox aria-describedby="lb-carrier-desc" .images=${[{ src: PIXEL, alt: 'Pixel' }]}></lr-lightbox>
    </div>`);
    const outerDialog = outerWrap.querySelector<HTMLDialogElement>('#outer-native-modal')!;
    const carrierEl = outerWrap.querySelector<LyraLightbox>('lr-lightbox')!;
    outerDialog.showModal();
    try {
      await carrierEl.show();
      await carrierEl.updateComplete;
      const carrier = carrierEl.shadowRoot!.querySelector<Described>('dialog[data-native-modal-carrier]');
      expect(carrier !== null).to.equal(true);
      if (carrier && Reflect.has(carrier, 'ariaDescribedByElements')) {
        await waitUntil(() => (carrier.ariaDescribedByElements ?? []).some((node) => node.id === 'lb-carrier-desc'));
        expect((carrier.ariaDescribedByElements ?? []).map((node) => node.id)).to.deep.equal(['lb-carrier-desc']);
      }
      await carrierEl.close();
    } finally {
      outerDialog.close();
    }
  });

  it('ignores clicks on slotted items without usable media that are absent from itemRecords', async () => {
    const element = await fixture<LyraLightbox>(html`
      <lr-lightbox>
        <lr-lightbox-item src=${PIXEL} alt="First"></lr-lightbox-item>
        <lr-lightbox-item id="unindexed"></lr-lightbox-item>
      </lr-lightbox>
    `);
    await element.updateComplete;
    const unindexed = element.querySelector<HTMLElement>('#unindexed')!;
    unindexed.dispatchEvent(new MouseEvent('click', { bubbles: true, composed: true, cancelable: true, button: 0 }));
    expect(element.open).to.equal(false);
  });

  it('sanitizes unsafe video item URLs to empty and resolves label fallbacks', async () => {
    const element = await fixture<LyraLightbox>(html`
      <lr-lightbox label="Photos">
        <lr-lightbox-item type="video" src="https://example.test/clip.mp4" alt="Blocked video"></lr-lightbox-item>
      </lr-lightbox>
    `);
    const item = element.querySelector('lr-lightbox-item')!;
    Object.defineProperty(item, 'mediaSrc', { configurable: true, get: () => 'javascript:alert(1)' });
    element.itemChanged();
    await element.show();
    await element.updateComplete;
    const video = element.shadowRoot!.querySelector<HTMLVideoElement>('video');
    expect(video !== null).to.equal(true);
    expect(video!.getAttribute('src')).to.equal('');
    const dialogLabel = () =>
      element.shadowRoot!.querySelector('dialog[data-native-modal-carrier]')?.getAttribute('aria-label')
      ?? element.shadowRoot!.querySelector('[part~="panel"][role="dialog"]')?.getAttribute('aria-label');
    expect(dialogLabel()).to.equal('Photos');

    element.label = '';
    await element.updateComplete;
    expect(dialogLabel()).to.equal('Image viewer');

    Reflect.set(element, 'label', undefined);
    element.requestUpdate();
    await element.updateComplete;
    expect(dialogLabel()).to.equal('Image viewer');
    await element.close();
  });
});

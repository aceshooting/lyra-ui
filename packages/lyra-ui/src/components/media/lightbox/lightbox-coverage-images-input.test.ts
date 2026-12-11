import { expect, fixture, html } from '@open-wc/testing';
import '../../lr-lightbox.js';
import type { LyraLightbox } from '../../lr-lightbox.js';

describe('lr-lightbox images input', () => {
  it('treats a non-array images value as an empty gallery, then accepts a real list', async () => {
    const element = await fixture<LyraLightbox>(html`<lr-lightbox .images=${[{ src: 'data:image/gif;base64,R0lGODlhAQABAAAAACw=' }]}></lr-lightbox>`);
    expect(element.images.length).to.equal(1);
    Reflect.set(element, 'images', 'data:image/gif;base64,R0lGODlhAQABAAAAACw=');
    await element.updateComplete;
    expect(element.images).to.deep.equal([]);
    element.images = [{ src: 'data:image/gif;base64,R0lGODlhAQABAAAAACw=', alt: 'Pixel' }];
    await element.updateComplete;
    expect(element.images.map((image) => image.alt)).to.deep.equal(['Pixel']);
  });
});

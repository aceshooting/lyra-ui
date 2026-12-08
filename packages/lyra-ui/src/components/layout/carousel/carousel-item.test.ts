import { expect, fixture, html } from '@open-wc/testing';
import '../../lr-carousel-item.js';
import '../../lr-carousel.js';
import type { LyraCarouselItem } from './carousel-item.class.js';

describe('<lr-carousel-item>', () => {
  it('renders slotted content', async () => {
    const el = await fixture<LyraCarouselItem>(html`<lr-carousel-item>Slide content</lr-carousel-item>`);
    expect(el.shadowRoot!.querySelector('[part="base"]')).to.exist;
    expect(el.textContent).to.contain('Slide content');
  });

  it('inherits and applies the mapped --aspect-ratio property', async () => {
    const el = await fixture<LyraCarouselItem>(html`
      <lr-carousel-item style="inline-size: 300px; --aspect-ratio: 3 / 2">
        Slide content
      </lr-carousel-item>
    `);
    const base = el.shadowRoot!.querySelector('[part="base"]') as HTMLElement;
    expect(getComputedStyle(base).aspectRatio).to.equal('3 / 2');
  });

  it('is accessible', async () => {
    const el = await fixture<LyraCarouselItem>(html`<lr-carousel-item>Slide content</lr-carousel-item>`);
    await expect(el).to.be.accessible();
  });
});

describe('<lr-carousel-item> inside a carousel', () => {
  it('keeps an inherited --aspect-ratio for horizontal slides and drops it for vertical ones', async () => {
    const wrapper = await fixture<HTMLElement>(html`<div style="--aspect-ratio: 3 / 2">
      <lr-carousel style="inline-size: 300px"><lr-carousel-item>One</lr-carousel-item><lr-carousel-item>Two</lr-carousel-item></lr-carousel>
      <lr-carousel orientation="vertical" style="inline-size: 300px; block-size: 120px"><lr-carousel-item>One</lr-carousel-item><lr-carousel-item>Two</lr-carousel-item></lr-carousel>
    </div>`);
    const [horizontal, vertical] = [...wrapper.querySelectorAll('lr-carousel')];
    await Promise.all([horizontal!.updateComplete, vertical!.updateComplete]);
    const base = (carousel: Element): HTMLElement =>
      carousel.querySelector<LyraCarouselItem>('lr-carousel-item')!.shadowRoot!.querySelector<HTMLElement>('[part="base"]')!;
    expect(getComputedStyle(base(horizontal!)).aspectRatio).to.equal('3 / 2');
    expect(getComputedStyle(base(vertical!)).aspectRatio).to.equal('auto');
    expect(base(vertical!).getBoundingClientRect().height).to.be.at.most(vertical!.querySelector('lr-carousel-item')!.getBoundingClientRect().height + 1);
  });
});

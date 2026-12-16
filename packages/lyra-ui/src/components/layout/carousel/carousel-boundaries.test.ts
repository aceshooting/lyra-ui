import { expect, fixture, html } from '@open-wc/testing';
import type { LyraCarousel } from '../../lr-carousel.js';
import '../../lr-carousel.js';

const slides = () => html`<div style="block-size: 200px">One</div><div style="block-size: 200px">Two</div><div style="block-size: 200px">Three</div>`;
const viewport = (el: LyraCarousel) => el.shadowRoot!.querySelector<HTMLElement>('[part~="scroll-container"]')!;
const frame = () => new Promise<void>(resolve => requestAnimationFrame(() => resolve()));

async function mount(template: ReturnType<typeof html>): Promise<LyraCarousel> {
  const el = await fixture<LyraCarousel>(template);
  await el.updateComplete;
  await frame();
  return el;
}

it('adopts the slide a vertical carousel comes to rest on after an interrupted jump', async () => {
  const el = await mount(html`<lr-carousel orientation="vertical" style="block-size: 200px; inline-size: 300px">${slides()}</lr-carousel>`);
  const container = viewport(el);
  expect(container.scrollHeight).to.be.greaterThan(container.clientHeight);
  el.goToSlide(2, 'instant');
  await el.updateComplete;
  expect(container.scrollTop).to.be.greaterThan(300);
  container.scrollTo({ top: 0, behavior: 'instant' });
  container.dispatchEvent(new Event('scrollend'));
  container.dispatchEvent(new Event('scrollend'));
  await el.updateComplete;
  expect(el.currentSlide).to.equal(0);
});

import { expect, fixture, html, oneEvent } from '@open-wc/testing';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import type { LyraSlider } from '../../lr-slider.js';
import '../../lr-slider.js';

const thumbs = (slider: LyraSlider) => [...slider.shadowRoot!.querySelectorAll<HTMLElement>('[part~="thumb"]')];

async function mount(): Promise<LyraSlider> {
  const slider = await fixture<LyraSlider>(html`<lr-slider label="Volume" value="20"></lr-slider>`);
  await slider.updateComplete;
  return slider;
}

it('restores the default step when a null step is assigned', async () => {
  const slider = await mount();
  slider.step = 10;
  slider.step = null as unknown as number;
  await slider.updateComplete;
  expect(slider.step).to.equal(1);
  await focusByKeyboard(thumbs(slider)[0]!);
  thumbs(slider)[0]!.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true, composed: true, cancelable: true }));
  expect(slider.value).to.equal(21);
});

it('leaves keys it does not own to the page', async () => {
  const slider = await mount();
  const thumb = thumbs(slider)[0]!;
  await focusByKeyboard(thumb);
  const event = new KeyboardEvent('keydown', { key: 'a', bubbles: true, composed: true, cancelable: true });
  thumb.dispatchEvent(event);
  expect(event.defaultPrevented).to.equal(false);
  expect(slider.value).to.equal(20);
});

it('renders its marks in a document without a window and measures them once shown', async () => {
  const home = await fixture<HTMLDivElement>(html`<div style="inline-size: 400px"></div>`);
  const windowless = document.implementation.createHTMLDocument('Windowless');
  const slider = windowless.adoptNode(document.createElement('lr-slider')) as LyraSlider;
  slider.autofocus = true;
  slider.marks = [{ value: 0, label: 'Quiet' }, { value: 100, label: 'Loud' }];
  windowless.body.append(slider);
  await slider.updateComplete;
  expect(slider.ownerDocument.defaultView).to.equal(null);
  expect(slider.shadowRoot!.querySelectorAll('[part~="mark"]')).to.have.length(2);
  home.append(document.adoptNode(slider));
  await slider.updateComplete;
  expect(thumbs(slider)[0]!.getBoundingClientRect().width).to.be.greaterThan(0);
  const input = oneEvent(slider, 'lr-input');
  await focusByKeyboard(thumbs(slider)[0]!);
  thumbs(slider)[0]!.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true, composed: true, cancelable: true }));
  await input;
  expect(slider.value).to.equal(1);
});

import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import '../../lr-flow-canvas.js';
import '../../lr-flow-controls.js';

it('leaves the viewport alone when the canvas lock can no longer be read', async () => {
  const canvas = await fixture<HTMLElementTagNameMap['lr-flow-canvas']>(html`<lr-flow-canvas style="inline-size: 400px; block-size: 300px">
    <lr-flow-controls slot="bottom-start"></lr-flow-controls></lr-flow-canvas>`);
  const controls = canvas.querySelector('lr-flow-controls')!;
  const zoomIn = () => controls.shadowRoot!.querySelector<HTMLElement>('[part="zoom-in"]')!;
  await waitUntil(() => !(zoomIn() as HTMLButtonElement).disabled);
  let zooms = 0;
  Object.defineProperty(canvas, 'zoomIn', { configurable: true, value: () => { zooms += 1; } });
  zoomIn().click();
  expect(zooms).to.equal(1);
  Object.defineProperty(canvas, 'readonly', { configurable: true, get() { throw new Error('unreadable'); } });
  zoomIn().click();
  expect(zooms).to.equal(1);
  delete (canvas as { readonly?: unknown }).readonly;
});

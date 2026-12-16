import { expect, fixture, html } from '@open-wc/testing';
import '../../lr-signature-pad.js';
import type { LyraSignaturePad } from '../../lr-signature-pad.js';

const surface = (el: LyraSignaturePad): Element =>
  el.shadowRoot!.querySelector('[part~="surface"]') ?? el.shadowRoot!.querySelector('[part~="canvas"]') ?? el.shadowRoot!.querySelector('svg')!;
function pointer(el: LyraSignaturePad, type: string, x: number, init: PointerEventInit = {}): void {
  const box = surface(el).getBoundingClientRect();
  surface(el).dispatchEvent(new PointerEvent(type, {
    bubbles: true, composed: true, cancelable: true, isPrimary: true, button: 0, buttons: 1, pointerId: 4, clientX: box.left + x, clientY: box.top + 10, ...init,
  }));
}

it('draws nothing for a secondary pointer, another button or a pad without layout', async () => {
  const el = await fixture<LyraSignaturePad>(html`<lr-signature-pad></lr-signature-pad>`);
  let changes = 0;
  el.addEventListener('lr-change', () => { changes += 1; });
  for (const init of [{ isPrimary: false }, { button: 2, buttons: 2 }]) {
    pointer(el, 'pointerdown', 10, init);
    pointer(el, 'pointermove', 60, init);
    pointer(el, 'pointerup', 60, { ...init, buttons: 0 });
  }
  el.style.display = 'none';
  pointer(el, 'pointerdown', 10);
  pointer(el, 'pointerup', 60, { buttons: 0 });
  expect([changes, el.strokes.length]).to.deep.equal([0, 0]);
  el.style.display = '';
  pointer(el, 'pointerdown', 10);
  pointer(el, 'pointermove', 60);
  pointer(el, 'pointerup', 60, { buttons: 0 });
  expect([changes, el.strokes.length]).to.deep.equal([1, 1]);
});

it('keeps the strokes but exports no image where a 2D canvas is unavailable', async () => {
  const native = HTMLCanvasElement.prototype.getContext;
  HTMLCanvasElement.prototype.getContext = (() => null) as typeof native;
  try {
    const el = await fixture<LyraSignaturePad>(html`<lr-signature-pad></lr-signature-pad>`);
    el.strokes = [[[0.1, 0.5], [0.9, 0.5]]];
    await el.updateComplete;
    expect([el.value, el.strokes.length]).to.deep.equal(['', 1]);
  } finally {
    HTMLCanvasElement.prototype.getContext = native;
  }
});

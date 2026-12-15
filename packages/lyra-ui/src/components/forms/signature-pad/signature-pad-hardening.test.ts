import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import { sendKeys } from '@web/test-runner-commands';
import { resetMouse, sendMouse } from '../../../../test/wtr-mouse.js';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import type { LyraSignaturePad, SignatureStroke } from './signature-pad.class.js';
import '../../lr-signature-pad.js';

const LINE: SignatureStroke[] = [[[0.1, 0.5], [0.9, 0.5]]];
const surface = (el: LyraSignaturePad): HTMLElement => el.shadowRoot!.querySelector<HTMLElement>('[part="surface"]')!;

function at(el: LyraSignaturePad, x: number, y: number): [number, number] {
  const rect = surface(el).getBoundingClientRect();
  return [Math.round(rect.left + rect.width * x), Math.round(rect.top + rect.height * y)];
}

describe('lr-signature-pad live disablement and validity', () => {
  afterEach(async () => {
    await resetMouse();
  });

  it('refuses focus and keyboard drawing in the same task an ancestor fieldset disables it', async () => {
    const fieldset = await fixture<HTMLFieldSetElement>(html`<fieldset><lr-signature-pad></lr-signature-pad></fieldset>`);
    const el = fieldset.querySelector('lr-signature-pad')!;
    await el.updateComplete;
    await focusByKeyboard(surface(el));
    surface(el).blur();
    fieldset.disabled = true;
    el.focus();
    expect(el.shadowRoot!.activeElement === null).to.equal(true);
    surface(el).dispatchEvent(new KeyboardEvent('keydown', { key: ' ', bubbles: true, cancelable: true }));
    surface(el).dispatchEvent(new KeyboardEvent('keydown', { key: ' ', bubbles: true, cancelable: true }));
    expect(el.strokes).to.deep.equal([]);
  });

  it('does not count reportValidity() on a barred pad as interaction', async () => {
    const el = await fixture<LyraSignaturePad>(html`<lr-signature-pad required disabled></lr-signature-pad>`);
    el.reportValidity();
    el.disabled = false;
    await el.updateComplete;
    expect(el.matches(':state(invalid)')).to.equal(true);
    expect(el.matches(':state(user-invalid)')).to.equal(false);
    expect(surface(el).getAttribute('aria-invalid')).to.equal('false');
  });

  it('exposes the standard form-associated surface', async () => {
    const form = await fixture<HTMLFormElement>(html`<div><form id="signature-owner"></form>
      <label for="signed">Signature</label><lr-signature-pad id="signed" name="sig"></lr-signature-pad></div>`);
    const el = form.querySelector('lr-signature-pad')!;
    await el.updateComplete;
    expect(el.willValidate).to.equal(true);
    expect(el.labels.length).to.equal(1);
    expect(el.effectiveDisabled).to.equal(false);
    el.setCustomValidity('Signature does not match');
    expect(el.customError).to.equal('Signature does not match');
    expect(el.getAttribute('custom-error')).to.equal('Signature does not match');
    el.customError = null;
    expect(el.validity.customError).to.equal(false);
    el.form = 'signature-owner';
    expect(el.getAttribute('form')).to.equal('signature-owner');
    expect(el.form?.id).to.equal('signature-owner');
    expect(el.getForm()?.id).to.equal('signature-owner');
  });
});

describe('lr-signature-pad gesture and export resources', () => {
  afterEach(async () => {
    await resetMouse();
  });

  it('releases pointer capture when a stroke in progress is cancelled', async () => {
    const el = await fixture<LyraSignaturePad>(html`<lr-signature-pad></lr-signature-pad>`);
    await el.updateComplete;
    let pointerId: number | undefined;
    surface(el).addEventListener('pointerdown', (event) => { pointerId = event.pointerId; }, { once: true });
    await sendMouse({ type: 'move', position: at(el, 0.2, 0.5) });
    await sendMouse({ type: 'down' });
    await waitUntil(() => pointerId !== undefined && surface(el).hasPointerCapture(pointerId), 'the stroke never captured the pointer');
    el.disabled = true;
    expect(surface(el).hasPointerCapture(pointerId!)).to.equal(false);
    await sendMouse({ type: 'up' });
    expect(el.strokes).to.deep.equal([]);
  });

  it('releases the offscreen export canvas backing store after exporting', async () => {
    const el = await fixture<LyraSignaturePad>(html`<lr-signature-pad></lr-signature-pad>`);
    const canvases: HTMLCanvasElement[] = [];
    const doc = el.ownerDocument;
    const createElement = doc.createElement;
    doc.createElement = function (this: Document, name: string, options?: ElementCreationOptions) {
      const created = createElement.call(this, name, options);
      if (name === 'canvas') canvases.push(created as HTMLCanvasElement);
      return created;
    } as typeof doc.createElement;
    try {
      el.strokes = LINE;
      expect(el.value.startsWith('data:image/png')).to.equal(true);
    } finally {
      doc.createElement = createElement;
    }
    expect(canvases.length).to.equal(1);
    expect([canvases[0]!.width, canvases[0]!.height]).to.deep.equal([0, 0]);
  });
});

describe('lr-signature-pad keyboard guard', () => {
  it('keeps keyboard drawing working while enabled', async () => {
    const el = await fixture<LyraSignaturePad>(html`<lr-signature-pad></lr-signature-pad>`);
    await focusByKeyboard(surface(el));
    await sendKeys({ press: 'Space' });
    await sendKeys({ press: 'ArrowRight' });
    await sendKeys({ press: 'Space' });
    expect(el.strokes.length).to.equal(1);
  });
});

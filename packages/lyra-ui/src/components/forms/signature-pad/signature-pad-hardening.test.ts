import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import { sendKeys } from '@web/test-runner-commands';
import { hoverUntilMatched, resetMouse, sendMouse } from '../../../../test/wtr-mouse.js';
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

describe('lr-signature-pad strokes under a same-task disabled fieldset', () => {
  afterEach(async () => {
    await resetMouse();
  });

  const pointer = (el: LyraSignaturePad, type: string, x: number, buttons = 1): void => {
    const [clientX, clientY] = at(el, x, 0.5);
    surface(el).dispatchEvent(new PointerEvent(type, {
      bubbles: true, composed: true, isPrimary: true, pointerId: 71, button: type === 'pointermove' ? -1 : 0, buttons, clientX, clientY,
    }));
  };
  const setup = async (): Promise<{ fieldset: HTMLFieldSetElement; el: LyraSignaturePad; events: string[] }> => {
    const fieldset = await fixture<HTMLFieldSetElement>(html`<fieldset><lr-signature-pad></lr-signature-pad></fieldset>`);
    const el = fieldset.querySelector('lr-signature-pad')!;
    await el.updateComplete;
    const events: string[] = [];
    for (const name of ['change', 'lr-change']) el.addEventListener(name, () => events.push(name));
    return { fieldset, el, events };
  };

  const endings: Record<string, (el: LyraSignaturePad) => void> = {
    'a release': (el) => pointer(el, 'pointerup', 0.8, 0),
    'a cancelled pointer': (el) => pointer(el, 'pointercancel', 0.8, 0),
    'a hover after a lost release': (el) => pointer(el, 'pointermove', 0.8, 0),
    'the next press': (el) => pointer(el, 'pointerdown', 0.8),
  };
  for (const [name, end] of Object.entries(endings)) {
    it(`discards a pointer stroke ended by ${name}`, async () => {
      const { fieldset, el, events } = await setup();
      // A synthetic pointer is never captured, so the stroke is the uncaptured kind.
      pointer(el, 'pointerdown', 0.2);
      pointer(el, 'pointermove', 0.5);
      fieldset.disabled = true;
      end(el);
      expect([el.strokes.length, events]).to.deep.equal([0, []]);
      fieldset.disabled = false;
      await el.updateComplete;
      pointer(el, 'pointerup', 0.8, 0);
      expect([el.strokes.length, events], 'after re-enabling').to.deep.equal([0, []]);
    });
  }

  it('discards a keyboard stroke ended by blur', async () => {
    const { fieldset, el, events } = await setup();
    await focusByKeyboard(surface(el));
    for (const key of [' ', 'ArrowRight']) surface(el).dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }));
    fieldset.disabled = true;
    surface(el).blur();
    expect([el.strokes.length, events]).to.deep.equal([0, []]);
  });

  it('drops the hover edge in the task that disables the fieldset', async () => {
    const { fieldset, el } = await setup();
    el.style.setProperty('--lr-transition-interactive', 'none');
    el.style.setProperty('--lr-signature-pad-hover-border-color', 'rgb(1, 2, 3)');
    const edge = (): string => getComputedStyle(surface(el)).borderTopColor;
    const resting = edge();
    await hoverUntilMatched(surface(el), 'the surface was never hovered');
    await waitUntil(() => edge() === 'rgb(1, 2, 3)', 'the hover edge never applied');
    fieldset.disabled = true;
    expect(edge()).to.equal(resting);
  });
});

describe('lr-signature-pad invalid edge', () => {
  it('yields while the surface holds focus and returns on blur', async () => {
    const el = await fixture<LyraSignaturePad>(html`<lr-signature-pad required
      style="--lr-transition-interactive: none; --lr-signature-pad-invalid-border-color: rgb(200, 0, 0)"></lr-signature-pad>`);
    await el.updateComplete;
    const edge = (): string => getComputedStyle(surface(el)).borderTopColor;
    const resting = edge();
    surface(el).focus();
    surface(el).blur();
    await el.updateComplete;
    expect(edge(), 'blurred').to.equal('rgb(200, 0, 0)');
    surface(el).focus();
    expect(edge(), 'focused').to.equal(resting);
  });
});

describe('lr-signature-pad reflected form attributes', () => {
  it('reads every attribute present when the element is upgraded', async () => {
    const el = await fixture<LyraSignaturePad>(html`<lr-signature-pad name="sig" required readonly disabled></lr-signature-pad>`);
    expect([el.name, el.required, el.readonly, el.disabled]).to.deep.equal(['sig', true, true, true]);
  });

  it('keeps cleared attributes absent after the render that follows', async () => {
    const el = await fixture<LyraSignaturePad>(html`<lr-signature-pad name="sig" required readonly disabled></lr-signature-pad>`);
    await el.updateComplete;
    el.name = '';
    el.required = el.readonly = el.disabled = false;
    await el.updateComplete;
    expect(['name', 'required', 'readonly', 'disabled'].filter(name => el.hasAttribute(name))).to.deep.equal([]);
  });

  for (const [name, set, clear] of [
    ['name', 'sig', ''],
    ['required', true, false],
    ['readonly', true, false],
    ['disabled', true, false],
  ] as const) {
    it(`writes ${name} to its attribute once and revalidates at most once per assignment`, async () => {
      const el = await fixture<LyraSignaturePad>(html`<lr-signature-pad></lr-signature-pad>`);
      await el.updateComplete;
      const internals = el as unknown as { updateValidity(): void } & Record<string, unknown>;
      const original = internals.updateValidity.bind(el);
      let validations = 0;
      internals.updateValidity = () => { validations++; original(); };
      const observer = new MutationObserver(() => {});
      observer.observe(el, { attributes: true, attributeFilter: [name] });
      try {
        for (const value of [set, clear]) {
          validations = 0;
          internals[name] = value;
          expect(el.hasAttribute(name), 'reflected synchronously').to.equal(Boolean(value));
          expect(validations, 'validations').to.equal(name === 'name' ? 0 : 1);
          let records = observer.takeRecords().length;
          await el.updateComplete;
          records += observer.takeRecords().length;
          expect(records, `attribute writes for ${String(value)}`).to.equal(1);
        }
      } finally {
        observer.disconnect();
      }
    });
  }
});

describe('lr-signature-pad reflected closed-set attributes', () => {
  it('restores defaults on attribute removal and normalizes invalid reflected values', async () => {
    const el = await fixture<LyraSignaturePad>(
      html`<lr-signature-pad label="Sign" label-display="hidden" label-placement="start" appearance="filled"></lr-signature-pad>`,
    );
    await el.updateComplete;
    el.removeAttribute('label-display');
    el.removeAttribute('label-placement');
    el.removeAttribute('appearance');
    await el.updateComplete;
    expect(el.labelDisplay).to.equal('visible');
    expect(el.labelPlacement).to.equal('top');
    expect(el.appearance).to.equal('outlined');

    const invalid = await fixture<LyraSignaturePad>(
      html`<lr-signature-pad label="Sign" label-display="bogus" label-placement="bogus" appearance="bogus"></lr-signature-pad>`,
    );
    await invalid.updateComplete;
    expect(invalid.labelDisplay).to.equal('visible');
    expect(invalid.getAttribute('label-display')).to.equal('visible');
    expect(invalid.labelPlacement).to.equal('top');
    expect(invalid.getAttribute('label-placement')).to.equal('top');
    expect(invalid.appearance).to.equal('outlined');
    expect(invalid.getAttribute('appearance')).to.equal('outlined');
  });
});

describe('lr-signature-pad focus relay and SSR export guard', () => {
  it('relays host focus and blur on boundary crossings while suppressing internal surface-to-clear moves', async () => {
    const wrap = await fixture<HTMLDivElement>(html`
      <div>
        <lr-signature-pad
          label="Sign"
          .strokes=${[[[0.1, 0.1], [0.4, 0.2]]]}
        ></lr-signature-pad>
        <button id="outside" type="button">Outside</button>
      </div>
    `);
    const el = wrap.querySelector<LyraSignaturePad>('lr-signature-pad')!;
    const outside = wrap.querySelector<HTMLButtonElement>('#outside')!;
    await el.updateComplete;

    let hostFocus = 0;
    let hostBlur = 0;
    el.addEventListener('focus', () => { hostFocus += 1; });
    el.addEventListener('blur', () => { hostBlur += 1; });

    const surface = el.shadowRoot!.querySelector<HTMLElement>('[part="surface"]')!;
    const clearBtn = el.shadowRoot!.querySelector<HTMLButtonElement>('[part="clear-button"]')!;

    surface.focus();
    expect(hostFocus).to.equal(1);
    expect(hostBlur).to.equal(0);

    clearBtn.focus();
    surface.focus();
    expect(hostFocus).to.equal(1);
    expect(hostBlur).to.equal(0);

    outside.focus();
    expect(hostBlur).to.equal(1);

    // Disabled signature pad suppresses focus relay.
    el.disabled = true;
    await el.updateComplete;
    surface.dispatchEvent(new FocusEvent('focus', { relatedTarget: outside }));
    expect(hostFocus).to.equal(1);
  });

  it('guards exportPng when ownerDocument is absent during SSR', async () => {
    const el = await fixture<LyraSignaturePad>(html`
      <lr-signature-pad .strokes=${[[[0.1, 0.1], [0.5, 0.5]]]}></lr-signature-pad>
    `);
    Object.defineProperty(el, 'ownerDocument', { configurable: true, get: () => undefined });
    try {
      expect((el as unknown as { exportPng(): string }).exportPng()).to.equal('');
    } finally {
      Reflect.deleteProperty(el, 'ownerDocument');
    }
  });
});

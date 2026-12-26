import { expect, fixture, html, nextFrame, waitUntil } from '@open-wc/testing';
import { sendKeys } from '@web/test-runner-commands';
import { resetMouse, sendMouse } from '../../../../test/wtr-mouse.js';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import { setReducedMotion } from '../../../../test/wtr-media.js';
import {
  SIGNATURE_PAD_MAX_POINTS,
  SIGNATURE_PAD_MAX_STROKES,
  type LyraSignaturePad,
  type SignatureStroke,
} from './signature-pad.class.js';
import '../../lr-signature-pad.js';

const LINE: SignatureStroke[] = [[[0.1, 0.5], [0.9, 0.5]]];
const INSTRUCTIONS =
  'Draw with a pointer, or press Space to lower or lift the pen and the arrow keys to move it.';

const part = (el: LyraSignaturePad, name: string): HTMLElement =>
  el.shadowRoot!.querySelector<HTMLElement>(`[part~="${name}"]`)!;

/** Viewport point at fractions of the surface box. */
function at(el: LyraSignaturePad, x: number, y: number): [number, number] {
  const rect = part(el, 'surface').getBoundingClientRect();
  return [Math.round(rect.left + rect.width * x), Math.round(rect.top + rect.height * y)];
}

function countEvents(el: LyraSignaturePad): { change: number; lrChange: number } {
  const counts = { change: 0, lrChange: 0 };
  el.addEventListener('change', () => counts.change++);
  el.addEventListener('lr-change', () => counts.lrChange++);
  return counts;
}

const announced = (): string =>
  document.querySelector('[data-lr-live-region="polite"]')?.textContent ?? '';

async function pngSize(dataUrl: string): Promise<[number, number]> {
  const image = new Image();
  image.src = dataUrl;
  await image.decode();
  return [image.naturalWidth, image.naturalHeight];
}

describe('<lr-signature-pad>', () => {
  afterEach(() => resetMouse());

  it('focuses its drawing surface on host activation and leaves external focus alone when disabled', async () => {
    const wrapper = await fixture<HTMLElement>(html`<div><button>Continue</button>
      <lr-signature-pad label="Signature"></lr-signature-pad></div>`);
    const el = wrapper.querySelector<LyraSignaturePad>('lr-signature-pad')!;
    const outside = wrapper.querySelector('button')!;
    await focusByKeyboard(outside);
    const events = countEvents(el);
    el.click();
    expect(el.shadowRoot!.activeElement === part(el, 'surface')).to.equal(true);
    expect(events).to.deep.equal({ change: 0, lrChange: 0 });
    el.disabled = true;
    await el.updateComplete;
    await focusByKeyboard(outside);
    el.click();
    expect(document.activeElement === outside).to.equal(true);
  });

  it('draws a stroke with a mouse and commits one change pair', async () => {
    const el = await fixture<LyraSignaturePad>(
      html`<lr-signature-pad style="inline-size: 300px"></lr-signature-pad>`,
    );
    const counts = countEvents(el);
    const lrChangeValues: string[] = [];
    el.addEventListener('lr-change', (event) => lrChangeValues.push(event.detail.value));
    await sendMouse({ type: 'move', position: at(el, 0.2, 0.5) });
    await sendMouse({ type: 'down' });
    await sendMouse({ type: 'move', position: at(el, 0.5, 0.3) });
    await sendMouse({ type: 'move', position: at(el, 0.8, 0.6) });
    await sendMouse({ type: 'up' });
    await waitUntil(() => el.strokes.length === 1);
    const stroke = el.strokes[0]!;
    const [first, last] = [stroke[0]!, stroke[stroke.length - 1]!];
    expect(stroke.length).to.be.at.least(2);
    expect(first[0]).to.be.closeTo(0.2, 0.03);
    expect(first[1]).to.be.closeTo(0.5, 0.05);
    expect(last[0]).to.be.closeTo(0.8, 0.03);
    expect(counts).to.deep.equal({ change: 1, lrChange: 1 });
    expect(el.value).to.match(/^data:image\/png;base64,/);
    expect(lrChangeValues).to.deep.equal([el.value]);
    await el.updateComplete;
    expect(el.shadowRoot!.querySelectorAll('svg path:not(.active)').length).to.equal(1);
  });

  it('draws with touch without scrolling and commits the drawn part on pointercancel', async () => {
    const el = await fixture<LyraSignaturePad>(
      html`<lr-signature-pad style="inline-size: 300px"></lr-signature-pad>`,
    );
    const surface = part(el, 'surface');
    expect(getComputedStyle(surface).touchAction).to.equal('none');
    const counts = countEvents(el);
    const touch = (type: string, [clientX, clientY]: [number, number]): boolean =>
      surface.dispatchEvent(
        new PointerEvent(type, {
          bubbles: true,
          composed: true,
          pointerId: 7,
          buttons: type === 'pointercancel' ? 0 : 1,
          pointerType: 'touch',
          isPrimary: true,
          button: 0,
          clientX,
          clientY,
        }),
      );
    touch('pointerdown', at(el, 0.1, 0.1));
    touch('pointermove', at(el, 0.4, 0.9));
    touch('pointercancel', at(el, 0.4, 0.9));
    expect(el.strokes.length).to.equal(1);
    expect(el.strokes[0]?.length).to.equal(2);
    expect(counts).to.deep.equal({ change: 1, lrChange: 1 });
  });

  it('draws with the keyboard and announces the pen state', async () => {
    const el = await fixture<LyraSignaturePad>(html`<lr-signature-pad label="Signature"></lr-signature-pad>`);
    const counts = countEvents(el);
    await focusByKeyboard(part(el, 'surface'));
    expect(getComputedStyle(part(el, 'cursor')).display).not.to.equal('none');
    await sendKeys({ press: 'Space' });
    await waitUntil(() => announced().includes('Pen down'));
    await sendKeys({ press: 'ArrowRight' });
    await sendKeys({ press: 'ArrowRight' });
    await sendKeys({ press: 'Shift+ArrowDown' });
    expect(counts.change).to.equal(0);
    await sendKeys({ press: 'Enter' });
    expect(el.strokes).to.deep.equal([[[0.5, 0.5], [0.51, 0.5], [0.52, 0.5], [0.52, 0.6]]]);
    expect(counts).to.deep.equal({ change: 1, lrChange: 1 });
    await waitUntil(() => announced().includes('Pen up'));
    await sendKeys({ press: 'Space' });
    await sendKeys({ press: 'ArrowLeft' });
    await sendKeys({ press: 'Escape' });
    expect(el.strokes.length).to.equal(2);
    expect(counts).to.deep.equal({ change: 2, lrChange: 2 });
  });

  it('keeps physical arrow directions in a right-to-left document', async () => {
    const wrapper = await fixture<HTMLDivElement>(
      html`<div dir="rtl"><lr-signature-pad></lr-signature-pad></div>`,
    );
    const el = wrapper.querySelector('lr-signature-pad')!;
    await focusByKeyboard(part(el, 'surface'));
    await sendKeys({ press: 'Space' });
    await sendKeys({ press: 'ArrowRight' });
    await sendKeys({ press: 'Space' });
    expect(el.strokes).to.deep.equal([[[0.5, 0.5], [0.51, 0.5]]]);
  });

  it('clears on request with one change pair and moves focus to the surface', async () => {
    const el = await fixture<LyraSignaturePad>(html`<lr-signature-pad></lr-signature-pad>`);
    const counts = countEvents(el);
    const lrChangeValues: string[] = [];
    el.addEventListener('lr-change', (event) => lrChangeValues.push(event.detail.value));
    el.strokes = LINE;
    await el.updateComplete;
    const clear = part(el, 'clear-button') as HTMLButtonElement;
    expect(clear.disabled).to.be.false;
    expect(counts).to.deep.equal({ change: 0, lrChange: 0 });
    const rect = clear.getBoundingClientRect();
    await sendMouse({
      type: 'click',
      position: [Math.round(rect.left + rect.width / 2), Math.round(rect.top + rect.height / 2)],
    });
    await el.updateComplete;
    expect(el.strokes.length).to.equal(0);
    expect(el.value).to.equal('');
    expect(counts).to.deep.equal({ change: 1, lrChange: 1 });
    expect(lrChangeValues).to.deep.equal(['']);
    expect(clear.disabled).to.be.true;
    expect(el.shadowRoot!.activeElement?.getAttribute('part')).to.equal('surface');
    el.strokes = LINE;
    el.clear();
    expect(el.strokes.length).to.equal(0);
    expect(counts).to.deep.equal({ change: 1, lrChange: 1 });
  });

  it('blocks drawing, focus and clearing while disabled directly or by a fieldset', async () => {
    const form = await fixture<HTMLFormElement>(
      html`<form><fieldset><lr-signature-pad style="inline-size: 300px"></lr-signature-pad></fieldset></form>`,
    );
    const el = form.querySelector('lr-signature-pad')!;
    el.strokes = LINE;
    el.disabled = true;
    await el.updateComplete;
    const surface = part(el, 'surface');
    expect(el.matches(':disabled')).to.be.true;
    expect(surface.hasAttribute('tabindex')).to.be.false;
    expect(surface.getAttribute('aria-disabled')).to.equal('true');
    expect((part(el, 'clear-button') as HTMLButtonElement).disabled).to.be.true;
    await sendMouse({ type: 'move', position: at(el, 0.2, 0.2) });
    await sendMouse({ type: 'down' });
    await sendMouse({ type: 'move', position: at(el, 0.6, 0.6) });
    await sendMouse({ type: 'up' });
    expect(el.strokes.length).to.equal(1);

    el.disabled = false;
    await el.updateComplete;
    expect(surface.getAttribute('tabindex')).to.equal('0');
    form.querySelector('fieldset')!.disabled = true;
    await el.updateComplete;
    expect(surface.hasAttribute('tabindex')).to.be.false;
    expect((part(el, 'clear-button') as HTMLButtonElement).disabled).to.be.true;
  });

  it('reports valueMissing while a required pad is empty', async () => {
    const el = await fixture<LyraSignaturePad>(html`<lr-signature-pad required></lr-signature-pad>`);
    expect(el.checkValidity()).to.be.false;
    expect(el.validity.valueMissing).to.be.true;
    expect(el.validationMessage).to.equal('This field is required.');
    expect(el.matches(':state(invalid)')).to.be.true;
    expect(el.matches(':state(user-invalid)')).to.be.false;
    el.strokes = LINE;
    expect(el.checkValidity()).to.be.true;
    el.setCustomValidity('Signature rejected');
    expect(el.validity.customError).to.be.true;
    el.setCustomValidity('');
    expect(el.checkValidity()).to.be.true;
  });

  it('submits no entry while empty and the PNG data URL once signed', async () => {
    const form = await fixture<HTMLFormElement>(
      html`<form><lr-signature-pad name="signature"></lr-signature-pad></form>`,
    );
    const el = form.querySelector('lr-signature-pad')!;
    expect(new FormData(form).has('signature')).to.be.false;
    el.strokes = LINE;
    expect(el.value).to.match(/^data:image\/png;base64,/);
    expect(new FormData(form).get('signature') === el.value).to.be.true;
  });

  it('uses an external form owner supplied by the form attribute', async () => {
    const wrapper = await fixture<HTMLDivElement>(html`
      <div>
        <form id="signature-owner"></form>
        <lr-signature-pad form="signature-owner" name="signature"></lr-signature-pad>
      </div>
    `);
    const form = wrapper.querySelector('form')!;
    const el = wrapper.querySelector<LyraSignaturePad>('lr-signature-pad')!;

    expect(el.form === form).to.be.true;
    el.strokes = LINE;
    const value = el.value;
    expect(value).to.match(/^data:image\/png;base64,/);
    expect(value.length).to.be.greaterThan('data:image/png;base64,'.length);
    expect(new FormData(form).get('signature') === value).to.be.true;
  });

  it('resets to empty and restores validated strokes from saved form state', async () => {
    const form = await fixture<HTMLFormElement>(
      html`<form><lr-signature-pad name="signature" required></lr-signature-pad></form>`,
    );
    const el = form.querySelector('lr-signature-pad')!;
    const counts = countEvents(el);
    el.reportValidity();
    expect(el.matches(':state(user-invalid)')).to.be.true;
    el.strokes = LINE;
    form.reset();
    expect(el.strokes.length).to.equal(0);
    expect(new FormData(form).has('signature')).to.be.false;
    expect(el.matches(':state(user-invalid)')).to.be.false;
    el.formStateRestoreCallback(JSON.stringify([[[0.25, 0.5], [2, -1], ['x', 0.1]]]));
    expect(el.strokes).to.deep.equal([[[0.25, 0.5], [1, 0]]]);
    el.formStateRestoreCallback('not json');
    expect(el.strokes.length).to.equal(0);
    expect(counts).to.deep.equal({ change: 0, lrChange: 0 });
  });

  it('copies, sanitizes and caps assigned strokes and ignores a same-reference assignment', async () => {
    const el = await fixture<LyraSignaturePad>(html`<lr-signature-pad></lr-signature-pad>`);
    const input = [
      [[0.1, 0.2], [Number.NaN, 0.5], [Infinity, 0], ['0.3', 0.3], [1.5, -2], null, [0.4]],
      [],
      'nope',
      [[0.6, 0.7]],
    ] as unknown as SignatureStroke[];
    el.strokes = input;
    expect(el.strokes).to.deep.equal([[[0.1, 0.2], [1, 0]], [[0.6, 0.7]]]);
    (input[0] as unknown as unknown[]).length = 0;
    expect(el.strokes[0]?.length).to.equal(2);
    const current = el.strokes;
    el.strokes = current;
    expect(el.strokes === current).to.be.true;

    el.strokes = Array.from({ length: SIGNATURE_PAD_MAX_STROKES + 1 }, () => [[0.5, 0.5]]);
    expect(el.strokes.length).to.equal(SIGNATURE_PAD_MAX_STROKES);
    el.strokes = [Array.from({ length: SIGNATURE_PAD_MAX_POINTS + 1 }, (_, i): [number, number] => [i / 4096, 0.5])];
    expect(el.strokes[0]?.length).to.equal(SIGNATURE_PAD_MAX_POINTS);
  });

  it('bounds inspected stroke and point positions before malformed entries can extend the scan', async () => {
    const el = await fixture<LyraSignaturePad>(html`<lr-signature-pad></lr-signature-pad>`);
    let reads = 0;
    const strokes: unknown[] = Array.from({ length: SIGNATURE_PAD_MAX_STROKES }, () => []);
    Object.defineProperty(strokes, SIGNATURE_PAD_MAX_STROKES, {
      get() { reads += 1; return [[0.5, 0.5]]; },
    });
    el.strokes = strokes as unknown as SignatureStroke[];
    expect(reads).to.equal(0);
    expect(el.strokes.length).to.equal(0);

    const points: unknown[] = Array.from({ length: SIGNATURE_PAD_MAX_POINTS }, () => null);
    Object.defineProperty(points, SIGNATURE_PAD_MAX_POINTS, {
      get() { reads += 1; return [0.5, 0.5]; },
    });
    el.strokes = [points] as SignatureStroke[];
    expect(reads).to.equal(0);
    expect(el.strokes.length).to.equal(0);
  });

  it('owns stroke data without invoking iterators or accessors and rejects revoked arrays', async () => {
    const el = await fixture<LyraSignaturePad>(html`<lr-signature-pad></lr-signature-pad>`);
    let reads = 0;
    const unsafePoint = Object.defineProperty([0, 0.5], '0', {
      get() { reads += 1; return 0.5; },
    });
    const points = [unsafePoint, [2, -1]];
    const strokes = [points];
    Object.defineProperty(strokes, Symbol.iterator, {
      get() { reads += 1; throw new Error('iterator denied'); },
    });
    el.strokes = strokes as unknown as SignatureStroke[];
    expect(reads).to.equal(0);
    expect(el.strokes).to.deep.equal([[[1, 0]]]);
    expect(points[1]).to.deep.equal([2, -1]);
    expect(Object.isFrozen(el.strokes)).to.equal(true);
    expect(Object.isFrozen(el.strokes[0])).to.equal(true);
    expect(Object.isFrozen(el.strokes[0]?.[0])).to.equal(true);

    const revoked = Proxy.revocable([], {});
    revoked.revoke();
    el.strokes = revoked.proxy as SignatureStroke[];
    expect(el.strokes.length).to.equal(0);
  });

  it('exports a bounded PNG that does not depend on the rendered size', async () => {
    const wrapper = await fixture<HTMLDivElement>(
      html`<div style="inline-size: 600px"><lr-signature-pad></lr-signature-pad></div>`,
    );
    const el = wrapper.querySelector('lr-signature-pad')!;
    el.strokes = LINE;
    const before = el.value;
    expect(await pngSize(before)).to.deep.equal([1024, 341]);
    wrapper.style.inlineSize = '250px';
    el.strokes = JSON.parse(JSON.stringify(LINE)) as SignatureStroke[];
    expect(el.value === before).to.be.true;
    el.style.setProperty('--lr-signature-pad-aspect-ratio', '1 / 2');
    el.strokes = [[[0.5, 0.1], [0.5, 0.9]]];
    expect(await pngSize(el.value)).to.deep.equal([512, 1024]);
  });

  it('names the surface from the label, lets a host aria-label win and describes its state', async () => {
    const el = await fixture<LyraSignaturePad>(
      html`<lr-signature-pad label="Signature" hint="Sign inside the box"></lr-signature-pad>`,
    );
    const surface = part(el, 'surface');
    const text = (id: string): string | undefined => el.shadowRoot!.getElementById(id)?.textContent?.trim();
    const described = (): (string | undefined)[] => surface.getAttribute('aria-describedby')!.split(' ').map(text);
    expect(surface.getAttribute('role')).to.equal('application');
    expect(surface.getAttribute('aria-roledescription')).to.equal('signature pad');
    expect(text(surface.getAttribute('aria-labelledby')!)).to.equal('Signature');
    expect(described()).to.deep.equal(['Sign inside the box', INSTRUCTIONS, 'No signature']);
    el.strokes = LINE;
    await el.updateComplete;
    expect(described().at(-1)).to.equal('Signed, 1 stroke');
    el.setAttribute('aria-label', 'Customer signature');
    await el.updateComplete;
    expect(surface.getAttribute('aria-label')).to.equal('Customer signature');
    expect(surface.hasAttribute('aria-labelledby')).to.be.false;
  });

  it('renders English without a registered locale and lets .strings reach the DOM', async () => {
    const el = await fixture<LyraSignaturePad>(html`<lr-signature-pad></lr-signature-pad>`);
    const surface = part(el, 'surface');
    const status = (): string | undefined => el.shadowRoot!.getElementById('status')?.textContent?.trim();
    expect(part(el, 'clear-button').textContent?.trim()).to.equal('Clear');
    expect(surface.getAttribute('aria-roledescription')).to.equal('signature pad');
    expect(surface.getAttribute('aria-label')).to.equal('Signature');
    expect(status()).to.equal('No signature');
    el.strings = {
      signaturePad: 'zone de signature',
      signaturePadLabel: 'Signature manuscrite',
      clear: 'Effacer',
      signaturePadEmpty: 'Aucune signature',
    };
    await el.updateComplete;
    expect(part(el, 'clear-button').textContent?.trim()).to.equal('Effacer');
    expect(surface.getAttribute('aria-roledescription')).to.equal('zone de signature');
    expect(surface.getAttribute('aria-label')).to.equal('Signature manuscrite');
    expect(status()).to.equal('Aucune signature');
  });

  it('fits a 320px allocation', async () => {
    const wrapper = await fixture<HTMLDivElement>(html`
      <div style="inline-size: 320px">
        <lr-signature-pad
          label="Signature of the account holder or an authorised representative"
          hint="Sign with a finger, a stylus, a mouse or the keyboard"
        ></lr-signature-pad>
      </div>
    `);
    const el = wrapper.querySelector('lr-signature-pad')!;
    const host = el.getBoundingClientRect();
    const surface = part(el, 'surface').getBoundingClientRect();
    expect(host.width).to.equal(320);
    expect(surface.width).to.be.closeTo(320, 1);
    expect(surface.height).to.be.closeTo(320 / 3, 1);
    expect(part(el, 'clear-button').getBoundingClientRect().right).to.be.at.most(host.right + 0.5);
    expect(el.scrollWidth).to.be.at.most(320);
  });

  it('is accessible in its empty, populated, disabled and invalid states', async () => {
    const el = await fixture<LyraSignaturePad>(
      html`<lr-signature-pad label="Signature" hint="Sign inside the box" required></lr-signature-pad>`,
    );
    await expect(el).to.be.accessible();
    el.strokes = LINE;
    await el.updateComplete;
    expect(el.shadowRoot!.querySelectorAll('svg path:not(.active)').length).to.equal(1);
    await expect(el).to.be.accessible();
    el.disabled = true;
    await el.updateComplete;
    expect(part(el, 'surface').getAttribute('aria-disabled')).to.equal('true');
    await expect(el).to.be.accessible();
    el.disabled = false;
    el.clear();
    el.errorText = 'Please sign before continuing.';
    el.reportValidity();
    await el.updateComplete;
    expect(part(el, 'surface').getAttribute('aria-invalid')).to.equal('true');
    expect(part(el, 'error').hidden).to.be.false;
    await expect(el).to.be.accessible();
  });
});

it('settles the drawn stroke once when capture transfers and accepts the next stroke', async () => {
  const wrapper = await fixture<HTMLElement>(html`
    <div><lr-signature-pad style="inline-size: 300px"></lr-signature-pad><button>Other target</button></div>
  `);
  const el = wrapper.querySelector('lr-signature-pad')!;
  const surface = part(el, 'surface');
  const counts = countEvents(el);
  let pointerId = -1;
  surface.addEventListener('pointerdown', event => { pointerId = event.pointerId; }, { once: true });
  await sendMouse({ type: 'move', position: at(el, 0.2, 0.2) });
  await sendMouse({ type: 'down' });
  try {
    await sendMouse({ type: 'move', position: at(el, 0.4, 0.5) });
    surface.dispatchEvent(new PointerEvent('lostpointercapture', { pointerId: pointerId + 1 }));
    surface.querySelector('svg')!.dispatchEvent(
      new PointerEvent('lostpointercapture', { pointerId, bubbles: true }),
    );
    expect(counts.change).to.equal(0);
    wrapper.querySelector('button')!.setPointerCapture(pointerId);
    await sendMouse({ type: 'move', position: at(el, 0.7, 0.8) });
  } finally {
    await sendMouse({ type: 'up' });
    await resetMouse();
  }
  expect(el.strokes.length).to.equal(1);
  expect(el.strokes[0]!.length).to.be.at.least(2);
  surface.dispatchEvent(new PointerEvent('pointerup', { pointerId }));
  expect(counts).to.deep.equal({ change: 1, lrChange: 1 });
  await sendMouse({ type: 'click', position: at(el, 0.6, 0.6) });
  expect(el.strokes.length).to.equal(2);
  expect(counts).to.deep.equal({ change: 2, lrChange: 2 });
  await resetMouse();
});

it('keeps host descriptions on the focus owner alongside its changing local descriptions', async () => {
  const wrapper = await fixture<HTMLElement>(html`
    <div>
      <p id="signature-help">Sign using your full name.</p>
      <p id="signature-policy">Use your legal name.</p>
      <lr-signature-pad aria-describedby="signature-help" hint="Sign here."></lr-signature-pad>
    </div>
  `);
  const el = wrapper.querySelector('lr-signature-pad')!;
  const surface = part(el, 'surface');
  await focusByKeyboard(surface);
  expect(el.shadowRoot!.activeElement?.id).to.equal('surface');
  const ids = () => Reflect.has(surface, 'ariaDescribedByElements')
    ? Array.from(surface.ariaDescribedByElements ?? [], element => element.id)
    : (surface.getAttribute('aria-describedby') ?? '').split(/\s+/);
  await waitUntil(() => ids().includes('signature-help'));
  const hint = part(el, 'hint').id;
  const error = part(el, 'error').id;
  expect(ids()).to.deep.equal(['signature-help', hint, 'instructions', 'status']);
  el.setAttribute('aria-describedby', 'signature-policy');
  el.errorText = 'Signature required.';
  await el.updateComplete;
  await waitUntil(() => ids().includes('signature-policy'));
  expect(ids()).to.deep.equal(['signature-policy', error, hint, 'instructions', 'status']);
  el.removeAttribute('aria-describedby');
  await waitUntil(() => !ids().includes('signature-policy'));
  expect(ids()).to.deep.equal([error, hint, 'instructions', 'status']);
});

describe('signature drawing limits', () => {
  it('announces when a new stroke cannot start', async () => {
    const strokes = Array.from({ length: SIGNATURE_PAD_MAX_STROKES }, () => LINE[0]!);
    const el = await fixture<LyraSignaturePad>(html`<lr-signature-pad .strokes=${strokes}></lr-signature-pad>`);
    const surface = part(el, 'surface');
    const counts = countEvents(el);
    surface.dispatchEvent(new PointerEvent('pointerdown', { isPrimary: true, pointerId: 8, button: 0 }));
    await waitUntil(() => announced().includes('Drawing limit reached'));
    expect(el.strokes.length).to.equal(SIGNATURE_PAD_MAX_STROKES);
    expect(counts).to.deep.equal({ change: 0, lrChange: 0 });
  });

  it('announces once when a stroke exceeds the point limit and commits the retained points', async () => {
    const el = await fixture<LyraSignaturePad>(html`<lr-signature-pad></lr-signature-pad>`);
    const surface = part(el, 'surface');
    await focusByKeyboard(surface);
    await sendKeys({ press: 'Space' });
    for (let i = 0; i <= SIGNATURE_PAD_MAX_POINTS; i++) {
      surface.dispatchEvent(new KeyboardEvent('keydown', {
        key: i % 2 === 0 ? 'ArrowRight' : 'ArrowLeft', bubbles: true, cancelable: true,
      }));
    }
    await waitUntil(() => announced().includes('Drawing limit reached'));
    await sendKeys({ press: 'Enter' });
    expect(el.strokes[0]?.length).to.equal(SIGNATURE_PAD_MAX_POINTS);
  });
});

describe('signature pad readonly and clear', () => {
  it('cancels an in-progress stroke when readonly, keeps the saved signature focusable, and blocks edits', async () => {
    const el = await fixture<LyraSignaturePad>(html`<lr-signature-pad .strokes=${LINE}></lr-signature-pad>`);
    const surface = part(el, 'surface');
    const clear = part(el, 'clear-button') as HTMLButtonElement;
    const before = el.value;
    const counts = countEvents(el);
    await focusByKeyboard(surface);
    await sendKeys({ press: 'Space' });
    el.setAttribute('readonly', '');
    await el.updateComplete;
    expect(el.shadowRoot!.activeElement === surface).to.equal(true);
    expect(clear.disabled).to.equal(true);
    surface.dispatchEvent(new PointerEvent('pointerdown', { isPrimary: true, pointerId: 8, button: 0 }));
    surface.dispatchEvent(new PointerEvent('pointerup', { isPrimary: true, pointerId: 8, button: 0 }));
    clear.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    await sendKeys({ press: 'ArrowRight' });
    await sendKeys({ press: 'Space' });
    expect(el.value === before, 'the saved PNG is preserved').to.equal(true);
    expect(counts).to.deep.equal({ change: 0, lrChange: 0 });
    el.removeAttribute('readonly');
    await el.updateComplete;
    await sendKeys({ press: 'Space' });
    await sendKeys({ press: 'Enter' });
    expect(counts).to.deep.equal({ change: 1, lrChange: 1 });
  });

  it('emits lr-clear after the change pair from the clear button', async () => {
    const el = await fixture<LyraSignaturePad>(html`<lr-signature-pad .strokes=${LINE}></lr-signature-pad>`);
    const events: string[] = [];
    for (const type of ['change', 'lr-change', 'lr-clear']) el.addEventListener(type, () => events.push(type));
    const clear = part(el, 'clear-button');
    clear.click();
    clear.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    expect(el.value).to.equal('');
    expect(events).to.deep.equal(['change', 'lr-change', 'lr-clear']);
  });
});

it('keeps the live and committed SVG stroke geometry through supporting text updates', async () => {
  const el = await fixture<LyraSignaturePad>(html`<lr-signature-pad></lr-signature-pad>`);
  const surface = part(el, 'surface');
  const active = el.shadowRoot!.querySelector<SVGPathElement>('path.active')!;
  await focusByKeyboard(surface);
  await sendKeys({ press: 'Space' });
  expect(active.getAttribute('d')).to.equal('M0.5 0.5L0.5 0.5');
  await sendKeys({ press: 'ArrowRight' });
  expect(active.getAttribute('d')).to.equal('M0.5 0.5L0.51 0.5L0.51 0.5');
  el.hint = 'Sign here';
  await el.updateComplete;
  expect(active.getAttribute('d')).to.equal('M0.5 0.5L0.51 0.5L0.51 0.5');
  await sendKeys({ press: 'Enter' });
  await el.updateComplete;
  expect(active.getAttribute('d')).to.equal(null);
  const saved = el.shadowRoot!.querySelector<SVGPathElement>('path:not(.active)')!;
  const geometry = 'M0.5 0.5L0.51 0.5L0.51 0.5';
  expect(saved.getAttribute('d')).to.equal(geometry);
  el.errorText = 'Review this signature';
  await el.updateComplete;
  expect(saved.getAttribute('d')).to.equal(geometry);
});

describe('signature pad cascade, export and focus edges', () => {
  it('follows a fieldset that was disabled while its own disabled was set', async () => {
    const form = await fixture<HTMLFormElement>(
      html`<form><fieldset><lr-signature-pad disabled required></lr-signature-pad></fieldset></form>`,
    );
    const fieldset = form.querySelector('fieldset')!;
    const el = form.querySelector('lr-signature-pad')!;
    fieldset.disabled = true;
    el.disabled = false;
    await el.updateComplete;
    expect(part(el, 'surface').hasAttribute('tabindex')).to.equal(false);
    expect(el.validity.valueMissing).to.equal(false);
    fieldset.disabled = false;
    await el.updateComplete;
    expect(part(el, 'surface').getAttribute('tabindex')).to.equal('0');
    expect(el.validity.valueMissing).to.equal(true);
    el.setAttribute('disabled', '');
    el.disabled = false;
    await el.updateComplete;
    expect(part(el, 'surface').getAttribute('tabindex')).to.equal('0');
  });

  it('exports at least one pixel on each side at an extreme aspect ratio', async () => {
    const el = await fixture<LyraSignaturePad>(
      html`<lr-signature-pad style="inline-size: 16px; --lr-signature-pad-aspect-ratio: 1 / 4096"></lr-signature-pad>`,
    );
    el.strokes = LINE;
    expect(el.value.startsWith('data:image/png')).to.equal(true);
    expect(await pngSize(el.value)).to.deep.equal([1, 1024]);
  });

  it('does not focus the surface when a clear listener disables the pad', async () => {
    const el = await fixture<LyraSignaturePad>(html`<lr-signature-pad .strokes=${LINE}></lr-signature-pad>`);
    const clear = part(el, 'clear-button');
    await focusByKeyboard(clear);
    let focusedWhileDisabled = false;
    part(el, 'surface').addEventListener('focus', () => { focusedWhileDisabled ||= el.disabled; });
    el.addEventListener('lr-clear', () => { el.disabled = true; });
    clear.click();
    await el.updateComplete;
    expect(el.strokes.length).to.equal(0);
    expect(focusedWhileDisabled).to.equal(false);
  });
});

describe('signature pad motion and reset validity', () => {
  /** Longest declared transition duration in milliseconds. */
  const longestTransition = (element: Element): number =>
    Math.max(...getComputedStyle(element).transitionDuration.split(',').map((entry) => {
      const text = entry.trim();
      return text.endsWith('ms') ? parseFloat(text) : parseFloat(text) * 1000;
    }));

  it('animates its surface and clear button feedback only without a reduced-motion preference', async () => {
    const el = await fixture<LyraSignaturePad>(html`<lr-signature-pad label="Signature" .strokes=${LINE}></lr-signature-pad>`);
    const surface = part(el, 'surface');
    const clear = part(el, 'clear-button');
    try {
      await setReducedMotion('no-preference');
      await waitUntil(() => !matchMedia('(prefers-reduced-motion: reduce)').matches, 'motion preference is unset');
      await nextFrame();
      expect(longestTransition(surface)).to.be.greaterThan(10);
      expect(longestTransition(clear)).to.be.greaterThan(10);
      await setReducedMotion('reduce');
      await waitUntil(() => matchMedia('(prefers-reduced-motion: reduce)').matches, 'reduced motion is emulated');
      await nextFrame();
      expect(longestTransition(surface)).to.be.lessThan(1);
      expect(longestTransition(clear)).to.be.lessThan(1);
    } finally {
      await setReducedMotion('no-preference');
    }
  });

  it('keeps a setCustomValidity() error through form reset while clearing strokes and interaction', async () => {
    const form = await fixture<HTMLFormElement>(html`<form><lr-signature-pad name="signature"></lr-signature-pad></form>`);
    const el = form.querySelector('lr-signature-pad')!;
    el.strokes = LINE;
    el.setCustomValidity('Signature rejected by the server');
    expect(el.reportValidity()).to.equal(false);
    expect(el.matches(':state(user-invalid)')).to.equal(true);
    form.reset();
    expect(el.strokes.length).to.equal(0);
    expect(el.validity.customError).to.equal(true);
    expect(el.validationMessage).to.equal('Signature rejected by the server');
    expect(el.matches(':state(invalid)')).to.equal(true);
    expect(el.matches(':state(user-invalid)')).to.equal(false);
    el.setCustomValidity('');
    expect(el.checkValidity()).to.equal(true);
  });
});

describe('signature pad uncaptured gestures and focus continuity', () => {
  const pointer = (target: EventTarget, type: string, pointerId: number, [clientX, clientY]: [number, number]): void => {
    target.dispatchEvent(new PointerEvent(type, {
      bubbles: true, composed: true, pointerId, pointerType: 'touch', isPrimary: true, button: 0, clientX, clientY,
      buttons: type === 'pointerup' || type === 'pointercancel' ? 0 : 1,
    }));
  };

  it('commits a stroke whose pointer could not be captured when it ends outside the surface', async () => {
    const el = await fixture<LyraSignaturePad>(html`<lr-signature-pad style="inline-size: 300px"></lr-signature-pad>`);
    const surface = part(el, 'surface');
    const counts = countEvents(el);
    // A synthetic pointer id is not active, so setPointerCapture() fails and nothing is captured.
    pointer(surface, 'pointerdown', 41, at(el, 0.1, 0.5));
    expect(surface.hasPointerCapture(41)).to.equal(false);
    pointer(document.body, 'pointermove', 41, at(el, 0.6, 0.5));
    pointer(document.body, 'pointerup', 41, at(el, 0.6, 0.5));
    expect(el.strokes.length).to.equal(1);
    expect(el.strokes[0]!.length).to.equal(2);
    expect(counts).to.deep.equal({ change: 1, lrChange: 1 });
    pointer(document.body, 'pointermove', 41, at(el, 0.9, 0.9));
    pointer(surface, 'pointerdown', 42, at(el, 0.2, 0.2));
    pointer(surface, 'pointerup', 42, at(el, 0.2, 0.2));
    expect(el.strokes.length).to.equal(2);
    expect(el.strokes[0]!.length).to.equal(2);
    expect(counts).to.deep.equal({ change: 2, lrChange: 2 });
  });

  it('stops following an uncaptured gesture once the pad disconnects', async () => {
    const el = await fixture<LyraSignaturePad>(html`<lr-signature-pad style="inline-size: 300px"></lr-signature-pad>`);
    const surface = part(el, 'surface');
    const counts = countEvents(el);
    const gestureTypes = new Set(['pointermove', 'pointerup', 'pointercancel', 'lostpointercapture']);
    const live = new Map<string, number>();
    const { addEventListener: add, removeEventListener: remove } = window;
    window.addEventListener = function (this: Window, type: string, ...rest: unknown[]) {
      if (gestureTypes.has(type)) live.set(type, (live.get(type) ?? 0) + 1);
      return (add as (...args: unknown[]) => void).call(this, type, ...rest);
    } as typeof window.addEventListener;
    window.removeEventListener = function (this: Window, type: string, ...rest: unknown[]) {
      if (gestureTypes.has(type)) live.set(type, (live.get(type) ?? 0) - 1);
      return (remove as (...args: unknown[]) => void).call(this, type, ...rest);
    } as typeof window.removeEventListener;
    try {
      pointer(surface, 'pointerdown', 43, at(el, 0.1, 0.5));
      expect([...gestureTypes].map((type) => live.get(type) ?? 0)).to.deep.equal([1, 1, 1, 1]);
      const parent = el.parentNode!;
      el.remove();
      expect([...gestureTypes].map((type) => live.get(type) ?? 0)).to.deep.equal([0, 0, 0, 0]);
      pointer(document.body, 'pointerup', 43, [0, 0]);
      parent.appendChild(el);
      expect(el.strokes.length).to.equal(0);
      expect(counts).to.deep.equal({ change: 0, lrChange: 0 });
    } finally {
      window.addEventListener = add;
      window.removeEventListener = remove;
    }
  });

  it('measures each surface move of an uncaptured gesture once', async () => {
    const el = await fixture<LyraSignaturePad>(html`<lr-signature-pad style="inline-size: 300px"></lr-signature-pad>`);
    const surface = part(el, 'surface');
    pointer(surface, 'pointerdown', 45, at(el, 0.1, 0.5));
    const target = at(el, 0.5, 0.5);
    const { getBoundingClientRect: measure } = HTMLElement.prototype;
    let reads = 0;
    HTMLElement.prototype.getBoundingClientRect = function (this: HTMLElement) {
      if (this === surface) reads++;
      return measure.call(this);
    };
    try {
      pointer(surface, 'pointermove', 45, target);
    } finally {
      HTMLElement.prototype.getBoundingClientRect = measure;
    }
    expect(reads).to.equal(1);
    pointer(surface, 'pointerup', 45, at(el, 0.5, 0.5));
    expect(el.strokes.length).to.equal(1);
  });

  it('ends an uncaptured gesture released where no pointerup reaches the page', async () => {
    const el = await fixture<LyraSignaturePad>(html`<lr-signature-pad style="inline-size: 300px"></lr-signature-pad>`);
    const surface = part(el, 'surface');
    const counts = countEvents(el);
    // The button came up outside the window: the next hover move reports no pressed buttons.
    pointer(surface, 'pointerdown', 46, at(el, 0.1, 0.5));
    pointer(document.body, 'pointermove', 46, at(el, 0.5, 0.5));
    document.body.dispatchEvent(new PointerEvent('pointermove', {
      bubbles: true, composed: true, pointerId: 46, isPrimary: true, buttons: 0,
      clientX: at(el, 0.9, 0.9)[0], clientY: at(el, 0.9, 0.9)[1],
    }));
    expect(el.strokes.length).to.equal(1);
    expect(el.strokes[0]!.length).to.equal(2);
    // A touch lifted over a frame never reports again; the next primary pointerdown settles it.
    pointer(surface, 'pointerdown', 47, at(el, 0.1, 0.2));
    pointer(surface, 'pointerdown', 48, at(el, 0.3, 0.3));
    pointer(surface, 'pointerup', 48, at(el, 0.3, 0.3));
    expect(el.strokes.length).to.equal(3);
    expect(counts).to.deep.equal({ change: 3, lrChange: 3 });
  });

  it('ends a missed release when a hovering pointer returns directly to the surface', async () => {
    const el = await fixture<LyraSignaturePad>(html`<lr-signature-pad style="inline-size: 300px"></lr-signature-pad>`);
    const surface = part(el, 'surface');
    pointer(surface, 'pointerdown', 49, at(el, 0.1, 0.2));
    surface.dispatchEvent(new PointerEvent('pointermove', {
      bubbles: true, composed: true, pointerId: 49, buttons: 0,
    }));
    expect(el.strokes.map(stroke => stroke.length)).to.deep.equal([1]);
  });

  it('starts a new stroke when a pointer ID is reused after a missed release', async () => {
    const el = await fixture<LyraSignaturePad>(html`<lr-signature-pad style="inline-size: 300px"></lr-signature-pad>`);
    const surface = part(el, 'surface');
    pointer(surface, 'pointerdown', 50, at(el, 0.1, 0.2));
    pointer(surface, 'pointerdown', 50, at(el, 0.6, 0.7));
    pointer(surface, 'pointerup', 50, at(el, 0.6, 0.7));
    expect(el.strokes.map(stroke => stroke.length)).to.deep.equal([1, 1]);
  });

  it('maps a pointer against the surface position after the page scrolls mid-stroke', async () => {
    const wrapper = await fixture<HTMLDivElement>(html`<div style="block-size: 300vh; padding-block-start: 40px">
      <lr-signature-pad style="inline-size: 300px"></lr-signature-pad></div>`);
    const el = wrapper.querySelector('lr-signature-pad')!;
    const surface = part(el, 'surface');
    const scrolling = document.scrollingElement!;
    const before = scrolling.scrollTop;
    try {
      pointer(surface, 'pointerdown', 44, at(el, 0.2, 0.2));
      scrolling.scrollTop = before + 20;
      await waitUntil(() => scrolling.scrollTop === before + 20, 'the document scrolls');
      pointer(surface, 'pointermove', 44, at(el, 0.6, 0.8));
      pointer(surface, 'pointerup', 44, at(el, 0.6, 0.8));
      const [, end] = el.strokes[0]!;
      expect(end![0]).to.be.closeTo(0.6, 0.01);
      expect(end![1]).to.be.closeTo(0.8, 0.01);
    } finally {
      scrolling.scrollTop = before;
    }
  });

  it('moves focus from the clear button to the surface when clearing or readonly disables it', async () => {
    for (const disable of ['clear', 'reset', 'readonly'] as const) {
      const form = await fixture<HTMLFormElement>(html`<form><lr-signature-pad .strokes=${LINE}></lr-signature-pad></form>`);
      const el = form.querySelector('lr-signature-pad')!;
      const clear = part(el, 'clear-button') as HTMLButtonElement;
      await focusByKeyboard(clear);
      expect(el.shadowRoot!.activeElement === clear).to.equal(true);
      if (disable === 'clear') el.clear();
      else if (disable === 'reset') form.reset();
      else el.readonly = true;
      await el.updateComplete;
      await nextFrame();
      expect(clear.disabled, disable).to.equal(true);
      expect(el.shadowRoot!.activeElement === part(el, 'surface'), disable).to.equal(true);
    }
  });
});

import { expect, fixture, html, oneEvent, waitUntil } from '@open-wc/testing';
import '../../lr-pdf-viewer.js';
import type { LyraPdfViewer } from '../../lr-pdf-viewer.js';
import { deepActiveElementIn } from '../../../internal/active-element.js';
import { hoverUntilMatched, resetMouse } from '../../../../test/wtr-mouse.js';

const HOSTILE = '<img src=x onerror="window.__pdfFieldInjected=1">';

function widgets(): unknown[] {
  const base = { annotationType: 20 };
  return [
    { ...base, fieldType: 'Tx', fieldName: HOSTILE, fieldValue: 'Ada', rect: [10, 260, 110, 280], maxLen: 20 },
    { ...base, fieldType: 'Btn', checkBox: true, fieldName: 'agree', alternativeText: 'I agree', exportValue: 'Yes', fieldValue: 'Off', rect: [10, 230, 24, 244] },
    { ...base, fieldType: 'Btn', radioButton: true, fieldName: 'size', buttonValue: 'S', fieldValue: 'M', rect: [10, 200, 24, 214] },
    { ...base, fieldType: 'Btn', radioButton: true, fieldName: 'size', buttonValue: 'M', fieldValue: 'M', rect: [40, 200, 54, 214] },
    { ...base, fieldType: 'Ch', combo: true, fieldName: 'country', fieldValue: ['fr'], rect: [10, 170, 110, 186],
      options: [{ exportValue: 'de', displayValue: 'Germany' }, { exportValue: 'fr', displayValue: HOSTILE }] },
    { ...base, fieldType: 'Sig', fieldName: 'signer', rect: [10, 100, 190, 140] },
    { ...base, fieldType: 'Tx', fieldName: 'hidden', hidden: true, rect: [0, 0, 10, 10] },
    { ...base, fieldType: 'Btn', pushButton: true, fieldName: 'submit', rect: [0, 0, 10, 10] },
    { annotationType: 9, rect: [0, 0, 10, 10] },
  ];
}

function fakeDocument(getAnnotations: () => Promise<unknown>, renders: Record<string, unknown>[] = []) {
  const page = {
    getViewport: ({ scale = 1 }: { scale?: number } = {}) => ({ width: 200 * scale, height: 300 * scale, scale, transform: [scale, 0, 0, -scale, 0, 300 * scale] }),
    render: (options: Record<string, unknown>) => {
      renders.push(options);
      return { promise: Promise.resolve(), cancel: () => {} };
    },
    getTextContent: () => Promise.resolve({ items: [] }),
    getAnnotations,
  };
  return { numPages: 1, getPage: () => Promise.resolve(page) };
}

let restoreFetch: (() => void) | undefined;
async function open(el: LyraPdfViewer, doc: unknown, src = 'https://example.test/form.pdf'): Promise<void> {
  (el as unknown as { loadLibrary: () => Promise<unknown> }).loadLibrary = () => Promise.resolve({
    getDocument: () => ({ promise: Promise.resolve(doc) }),
    GlobalWorkerOptions: { workerSrc: '' },
  });
  if (!restoreFetch) {
    const original = window.fetch;
    window.fetch = (() => Promise.resolve({
      ok: true, status: 200, statusText: 'OK', arrayBuffer: () => Promise.resolve(new ArrayBuffer(8)),
    } as Response)) as typeof window.fetch;
    restoreFetch = () => { window.fetch = original; };
  }
  el.src = src;
}

function rows(el: LyraPdfViewer): ShadowRoot | null | undefined {
  return el.shadowRoot!.querySelector('lr-virtual-list')?.shadowRoot;
}

async function fields(el: LyraPdfViewer): Promise<HTMLElement[]> {
  await waitUntil(() => rows(el)?.querySelector('[part~="form-field"]'), 'form fields');
  return [...rows(el)!.querySelectorAll<HTMLElement>('[part~="form-field"]')];
}

describe('lr-pdf-viewer forms', () => {
  afterEach(() => {
    restoreFetch?.();
    restoreFetch = undefined;
  });

  it('renders fillable widgets as native controls, with untrusted names and options as text only', async () => {
    const renders: Record<string, unknown>[] = [];
    const el = await fixture<LyraPdfViewer>(html`<lr-pdf-viewer forms></lr-pdf-viewer>`);
    await open(el, fakeDocument(() => Promise.resolve(widgets()), renders));
    const controls = await fields(el);
    expect(controls.map((control) => control.getAttribute('part'))).to.deep.equal([
      'form-field form-field-text', 'form-field form-field-checkbox', 'form-field form-field-radio',
      'form-field form-field-radio', 'form-field form-field-choice', 'form-field form-field-signature',
    ]);
    const [text, checkbox, small, medium, choice, sign] = controls as [HTMLInputElement, HTMLInputElement, HTMLInputElement, HTMLInputElement, HTMLSelectElement, HTMLButtonElement];
    expect(text.getAttribute('aria-label')).to.equal(HOSTILE);
    expect(text.value).to.equal('Ada');
    expect(text.maxLength).to.equal(20);
    expect(checkbox.getAttribute('aria-label')).to.equal('I agree');
    expect(checkbox.checked).to.equal(false);
    expect([small.checked, medium.checked]).to.deep.equal([false, true]);
    expect(small.name).to.equal(medium.name);
    expect(small.name).to.not.include('size');
    expect(choice.value).to.equal('fr');
    expect(choice.options[1]!.textContent).to.equal(HOSTILE);
    expect(sign.textContent).to.equal('Sign: signer');
    expect(rows(el)!.querySelector('img') === null).to.equal(true);
    expect((window as unknown as { __pdfFieldInjected?: number }).__pdfFieldInjected).to.equal(undefined);
    expect(renders.some((options) => options['annotationMode'] === 2)).to.equal(true);
    expect(rows(el)!.querySelector('[part="form-layer"]')!.getAttribute('aria-label')).to.equal('Form fields on page 1');
    await expect(el).to.be.accessible();
  });

  it('retries failed fields and links once when both are re-enabled on a mounted page', async () => {
    const el = await fixture<LyraPdfViewer>(html`<lr-pdf-viewer forms></lr-pdf-viewer>`);
    await waitUntil(() => (el as unknown as { annotationRuntimeState: string }).annotationRuntimeState === 'ready');
    let reads = 0;
    await open(el, fakeDocument(async () => {
      if (++reads === 1) throw new Error('read failed');
      return [...widgets(), { subtype: 'Link', url: 'https://example.test/', rect: [10, 10, 20, 20] }];
    }));
    await waitUntil(() => rows(el)?.querySelector('[part="form-limit"]'));
    el.links = 'off';
    el.forms = false;
    await el.updateComplete;
    expect(reads).to.equal(1);
    el.links = 'event';
    el.forms = true;
    await fields(el);
    await waitUntil(() => rows(el)?.querySelector('[part="pdf-link"]'));
    expect(reads).to.equal(2);
  });

  it('paints the options of a drop-down field with the colours of its area', async () => {
    const area = await fixture<HTMLElement>(html`<div data-lr-theme-scope style="--lr-color-surface: rgb(10, 11, 12); --lr-color-text: rgb(240, 241, 242)">
      <lr-pdf-viewer forms></lr-pdf-viewer></div>`);
    const el = area.querySelector('lr-pdf-viewer')!;
    const list = { annotationType: 20, fieldType: 'Ch', fieldName: 'list', fieldValue: ['a'], rect: [10, 60, 110, 90],
      options: [{ exportValue: 'a', displayValue: 'A' }, { exportValue: 'b', displayValue: 'B' }] };
    await open(el, fakeDocument(() => Promise.resolve([...widgets(), list])));
    const [combo, box] = (await fields(el)).filter((field) => field.localName === 'select') as HTMLSelectElement[];
    for (const option of combo!.options) {
      const { backgroundColor, color } = getComputedStyle(option);
      expect([backgroundColor, color]).to.deep.equal(['rgb(10, 11, 12)', 'rgb(240, 241, 242)']);
    }
    // A list box shows its rows on the field itself, and the engine marks the selected one.
    expect(getComputedStyle(box!.options[1]!).backgroundColor).to.not.equal('rgb(10, 11, 12)');
  });

  it('reports edits as input and change events and reflects assigned formValues', async () => {
    const el = await fixture<LyraPdfViewer>(html`<lr-pdf-viewer forms></lr-pdf-viewer>`);
    await open(el, fakeDocument(() => Promise.resolve(widgets())));
    const [text, checkbox, small] = await fields(el) as HTMLInputElement[];
    const input = oneEvent(el, 'lr-form-field-input');
    text!.value = 'Grace';
    text!.dispatchEvent(new Event('input', { bubbles: true }));
    expect((await input).detail.value).to.equal('Grace');
    const change = oneEvent(el, 'lr-form-field-change');
    checkbox!.click();
    const detail = (await change).detail;
    expect([detail.name, detail.value]).to.deep.equal(['agree', true]);
    expect(detail.values[HOSTILE]).to.equal('Grace');
    expect(Object.getPrototypeOf(el.formValues)).to.equal(null);
    expect(Object.isFrozen(el.formValues)).to.equal(true);
    const radio = oneEvent(el, 'lr-form-field-change');
    small!.click();
    expect((await radio).detail.values['size']).to.equal('S');

    el.formValues = { agree: false, size: 'M', __proto__: 'x' } as unknown as typeof el.formValues;
    await el.updateComplete;
    await waitUntil(() => !(rows(el)!.querySelectorAll<HTMLInputElement>('[part~="form-field-checkbox"]')[0]!.checked));
    const radios = rows(el)!.querySelectorAll<HTMLInputElement>('[part~="form-field-radio"]');
    expect([radios[0]!.checked, radios[1]!.checked]).to.deep.equal([false, true]);
    expect(Object.hasOwn(el.formValues, '__proto__')).to.equal(false);
  });

  it('ignores annotation data that resolves after the document was replaced', async () => {
    let resolveFirst!: (value: unknown) => void;
    const first = new Promise((resolve) => { resolveFirst = resolve; });
    const el = await fixture<LyraPdfViewer>(html`<lr-pdf-viewer forms></lr-pdf-viewer>`);
    await open(el, fakeDocument(() => first));
    await waitUntil(() => rows(el)?.querySelector('[part="page-canvas"]'));
    await open(el, fakeDocument(() => Promise.resolve([])), 'https://example.test/second.pdf');
    await waitUntil(() => el.pageViewerSnapshot.status === 'ready' && rows(el)?.querySelector('[part="page-canvas"]'));
    resolveFirst(widgets());
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(rows(el)!.querySelector('[part~="form-field"]') === null).to.equal(true);
  });

  it('tints an editable signature field under the pointer and leaves a read-only one inert', async () => {
    const signatureWidgets = () => [
      { annotationType: 20, fieldType: 'Sig', fieldName: 'signer', rect: [10, 200, 190, 240] },
      { annotationType: 20, fieldType: 'Sig', fieldName: 'witness', readOnly: true, rect: [10, 100, 190, 140] },
    ];
    const el = await fixture<LyraPdfViewer>(html`<lr-pdf-viewer forms></lr-pdf-viewer>`);
    await open(el, fakeDocument(() => Promise.resolve(signatureWidgets())));
    const controls = await fields(el);
    expect(controls.length).to.equal(2);
    const editable = controls.find((control) => !control.matches(':disabled'));
    const readOnly = controls.find((control) => control.matches(':disabled'));
    expect(!!editable && !!readOnly).to.equal(true);
    try {
      const restingReadOnly = getComputedStyle(readOnly!).backgroundColor;
      await hoverUntilMatched(readOnly!, 'hover the read-only signature field');
      await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
      expect(getComputedStyle(readOnly!).backgroundColor).to.equal(restingReadOnly);
      expect(getComputedStyle(readOnly!).cursor).to.equal('default');

      const resting = getComputedStyle(editable!).backgroundColor;
      expect(getComputedStyle(editable!).cursor).to.equal('pointer');
      await hoverUntilMatched(editable!, 'hover the signature field');
      await waitUntil(() => getComputedStyle(editable!).backgroundColor !== resting, 'signature hover tint');
    } finally {
      await resetMouse();
    }
  });

  it('signs a signature field through a lazily registered dialog and returns focus', async () => {
    const el = await fixture<LyraPdfViewer>(html`<lr-pdf-viewer forms></lr-pdf-viewer>`);
    await open(el, fakeDocument(() => Promise.resolve(widgets())));
    const sign = (await fields(el)).find((control) => control.getAttribute('part')!.includes('signature'))!;
    sign.focus();
    sign.click();
    await waitUntil(() => customElements.get('lr-signature-pad') && el.shadowRoot!.querySelector('lr-signature-pad'), 'signature pad', { timeout: 5000 });
    const dialog = el.shadowRoot!.querySelector('lr-dialog')! as HTMLElement & { open: boolean; updateComplete: Promise<unknown> };
    await waitUntil(() => dialog.open);
    await dialog.updateComplete;
    await expect(el).to.be.accessible();
    const place = el.shadowRoot!.querySelector<HTMLButtonElement>('[data-action="place-signature"]')!;
    expect(place.getAttribute('aria-disabled')).to.equal('true');
    let early = 0;
    el.addEventListener('lr-annotation-create-request', () => early++, { once: true });
    place.click();
    expect(early).to.equal(0);
    const pad = el.shadowRoot!.querySelector('lr-signature-pad') as HTMLElement & { strokes: unknown };
    pad.strokes = [[[0.1, 0.5], [0.9, 0.5]]];
    pad.dispatchEvent(new CustomEvent('lr-change', { bubbles: true, composed: true }));
    await el.updateComplete;
    expect(place.getAttribute('aria-disabled')).to.equal('false');
    const created = oneEvent(el, 'lr-annotation-create-request');
    place.click();
    const detail = (await created).detail;
    expect([detail.annotation.kind, detail.annotation.field, detail.annotation.rect]).to.deep.equal(['signature', 'signer', [10, 100, 190, 140]]);
    expect(detail.annotation.strokes).to.deep.equal([[[0.1, 0.5], [0.9, 0.5]]]);
    expect(detail.image?.startsWith('data:image/png;base64,')).to.equal(true);
    await waitUntil(() => !el.shadowRoot!.querySelector('lr-dialog'), 'dialog closes');
    try {
      await waitUntil(() => deepActiveElementIn(document) === sign, 'focus returns to the field');
    } catch {
      const active = deepActiveElementIn(document);
      throw new Error(`focus is on ${active?.localName}[part=${active?.getAttribute('part')}] connected=${sign.isConnected}`);
    }
    await waitUntil(() => rows(el)!.querySelector('[part~="annotation-signature"]'), 'signature paints');
  });

  it('renders the single-select list as a list box', async () => {
    const el = await fixture<LyraPdfViewer>(html`<lr-pdf-viewer forms></lr-pdf-viewer>`);
    const field = {
      annotationType: 20, fieldType: 'Ch', combo: false, fieldName: 'size', rect: [0, 0, 100, 100],
      options: ['small', 'medium', 'large'].map((value) => ({ exportValue: value, displayValue: value })),
    };
    await open(el, fakeDocument(async () => [field]));
    const [select] = await fields(el) as HTMLSelectElement[];
    expect(select!.size).to.be.greaterThan(1);
  });

  it('preserves an unnamed checkbox edit across a repaint', async () => {
    const el = await fixture<LyraPdfViewer>(html`<lr-pdf-viewer forms></lr-pdf-viewer>`);
    await open(el, fakeDocument(async () => [{ annotationType: 20, fieldType: 'Btn', checkBox: true, rect: [0, 10, 10, 20] }]));
    const [box] = await fields(el) as HTMLInputElement[];
    box!.click();
    await el.updateComplete;
    await new Promise<void>((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve())));
    expect(el.formValues['p1-f0']).to.equal(true);
    expect(box!.checked).to.equal(true);
  });

  it('applies host choice changes after a user selection', async () => {
    const el = await fixture<LyraPdfViewer>(html`<lr-pdf-viewer forms></lr-pdf-viewer>`);
    await open(el, fakeDocument(async () => widgets()));
    const select = (await fields(el)).find((field) => field.localName === 'select') as HTMLSelectElement;
    select.value = 'de';
    select.dispatchEvent(new Event('change', { bubbles: true }));
    await el.updateComplete;
    el.formValues = { country: 'fr' };
    await el.updateComplete;
    await new Promise<void>((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve())));
    expect(select.value).to.equal('fr');
  });

  it('exposes an unavailable-field notice when the peer rejects the read', async () => {
    const el = await fixture<LyraPdfViewer>(html`<lr-pdf-viewer forms></lr-pdf-viewer>`);
    await open(el, fakeDocument(() => Promise.reject(new Error('Bad widgets'))));
    await waitUntil(() => rows(el)?.querySelector('[part="form-limit"]'));
    expect(rows(el)?.querySelector('[part="form-limit"]')?.textContent).to.equal('Annotation and form tools could not be loaded.');
  });

  it('limits text shown in an AcroForm field after a host write', async () => {
    const el = await fixture<LyraPdfViewer>(html`<lr-pdf-viewer forms></lr-pdf-viewer>`);
    el.formValues = { memo: 'm'.repeat(5000) };
    await open(el, fakeDocument(async () => [{ annotationType: 20, fieldType: 'Tx', fieldName: 'memo', rect: [0, 0, 100, 20] }]));
    const [memo] = await fields(el) as HTMLInputElement[];
    expect(memo!.value.length).to.be.at.most(1024);
  });

  it('ignores a field change in flight when an input listener replaces the document', async () => {
    const el = await fixture<LyraPdfViewer>(html`<lr-pdf-viewer forms></lr-pdf-viewer>`);
    await open(el, fakeDocument(async () => widgets()));
    const [memo] = await fields(el) as HTMLInputElement[];
    const changed: string[] = [];
    el.addEventListener('lr-form-field-change', (event) => { changed.push(event.detail.name); });
    memo!.addEventListener('change', () => { el.src = 'https://example.test/next.pdf'; }, { capture: true });
    memo!.value = 'Late';
    memo!.dispatchEvent(new Event('change', { bubbles: true }));
    expect(changed).to.deep.equal([]);
    expect(el.formValues[HOSTILE]).to.equal(undefined);
  });

  it('keeps form fallback visible when native-control runtime fails in forms-only mode', async () => {
    const el = await fixture<LyraPdfViewer>(html`<lr-pdf-viewer></lr-pdf-viewer>`);
    (el as unknown as { loadAnnotationRuntime: () => Promise<unknown> }).loadAnnotationRuntime = async () => { throw new Error('module unavailable'); };
    el.forms = true;
    const renders: Record<string, unknown>[] = [];
    await open(el, fakeDocument(async () => widgets(), renders));
    await waitUntil(() => renders.length > 0);
    expect(el.shadowRoot!.querySelectorAll('[part="annotation-error"]').length).to.equal(1);
    expect(renders.at(-1)?.['annotationMode']).not.to.equal(2);
  });
  for (const change of ['disable', 'replace'] as const) {
    it(`discards a prepared field signature when ${change} retires its dialog`, async () => {
      const el = await fixture<LyraPdfViewer>(html`<lr-pdf-viewer forms></lr-pdf-viewer>`);
      await open(el, fakeDocument(() => Promise.resolve(widgets())));
      const sign = (await fields(el)).find((field) => field.matches('[part~="form-field-signature"]'))!;
      sign.click();
      await waitUntil(() => customElements.get('lr-signature-pad') && el.shadowRoot!.querySelector('lr-signature-pad'), undefined, { timeout: 5000 });
      const pad = el.shadowRoot!.querySelector('lr-signature-pad') as HTMLElement & { strokes: unknown };
      pad.strokes = [[[0.1, 0.5], [0.9, 0.5]]];
      pad.dispatchEvent(new CustomEvent('lr-change', { bubbles: true, composed: true }));
      await el.updateComplete;
      const place = el.shadowRoot!.querySelector<HTMLButtonElement>('[data-action="place-signature"]')!;
      if (change === 'disable') {
        el.forms = false;
        await el.updateComplete;
      } else {
        place.addEventListener('click', () => { el.src = 'https://example.test/next.pdf'; }, { capture: true });
      }
      place.click();
      expect(el.annotations.length).to.equal(0);
    });
  }

});

it('drops the signature prompt opened from a field when forms are unavailable', async () => {
  const el = await fixture<LyraPdfViewer>(html`<lr-pdf-viewer forms></lr-pdf-viewer>`);
  try {
    await open(el, fakeDocument(() => Promise.resolve(widgets())));
    const controls = await fields(el);
    const sign = controls.at(-1) as HTMLButtonElement;
    sign.click();
    await waitUntil(() => el.shadowRoot!.querySelector('lr-signature-pad'), 'signature pad');
    const pad = el.shadowRoot!.querySelector('lr-signature-pad')!;
    pad.dispatchEvent(new CustomEvent('lr-change', { bubbles: true, composed: true }));
    el.forms = false;
    await el.updateComplete;
    expect(el.formValues === undefined).to.equal(false);
  } finally {
    restoreFetch?.();
    restoreFetch = undefined;
  }
});

import { expect, fixture, html, oneEvent, waitUntil } from '@open-wc/testing';
import { getDocument, GlobalWorkerOptions } from 'pdfjs-dist';
import { annotatedExample, formExample } from '../../../../test/fixtures/pdf-viewer-examples.js';
import { sendKeys } from '@web/test-runner-commands';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import type { LyraPdfViewer } from './pdf-viewer.class.js';
import '../../lr-pdf-viewer.js';

describe('PDF viewer examples', () => {
  let worker: string;
  beforeEach(() => {
    worker = GlobalWorkerOptions.workerSrc;
    GlobalWorkerOptions.workerSrc = new URL('../../../../node_modules/pdfjs-dist/build/pdf.worker.min.mjs', import.meta.url).href;
  });
  afterEach(() => { GlobalWorkerOptions.workerSrc = worker; });

  const directory = new URL('./fixtures/', import.meta.url).href;
  const row = (viewer: LyraPdfViewer) => viewer.shadowRoot!.querySelector('lr-virtual-list')?.shadowRoot;

  it('lets the reader edit the named text field and open the signature control', async () => {
    const viewer = await fixture<LyraPdfViewer>(formExample(directory));
    await waitUntil(() => row(viewer)?.querySelector('[part~="form-field-text"]'), 'the text widget is rendered');
    const text = row(viewer)!.querySelector<HTMLInputElement>('[part~="form-field-text"]')!;
    const changed = oneEvent(viewer, 'lr-form-field-change');
    text.value = 'Ada';
    text.dispatchEvent(new Event('change', { bubbles: true }));
    const detail = (await changed).detail;
    expect([detail.name, detail.value, viewer.formValues['Name']]).to.deep.equal(['Name', 'Ada', 'Ada']);
    const sign = row(viewer)!.querySelector<HTMLButtonElement>('[part~="form-field-signature"]')!;
    expect(sign.textContent).to.include('Signature');
    sign.click();
    await waitUntil(() => viewer.shadowRoot!.querySelector('lr-signature-pad'), 'signature pad opened');
  });

  it('reopens a saved text field and restores a reader annotation on a fresh viewer', async () => {
    const viewer = await fixture<LyraPdfViewer>(formExample(directory));
    const textSelector = '[part~="form-field-text"]';
    await waitUntil(() => row(viewer)?.querySelector(textSelector), 'text widget available');
    const text = row(viewer)!.querySelector<HTMLInputElement>(textSelector)!;
    const fieldChange = oneEvent(viewer, 'lr-form-field-change');
    text.value = 'Ada Lovelace';
    text.dispatchEvent(new Event('change', { bubbles: true }));
    const { name, value } = (await fieldChange).detail;
    expect([name, value]).to.deep.equal(['Name', 'Ada Lovelace']);

    viewer.annotationTool = 'rect';
    const surfaceSelector = '[part~="annotation-surface"]';
    await waitUntil(() => row(viewer)?.querySelector(surfaceSelector), 'rectangle drawing available');
    await focusByKeyboard(row(viewer)!.querySelector<HTMLElement>(surfaceSelector)!);
    const annotationChange = oneEvent(viewer, 'lr-annotation-change');
    await sendKeys({ press: 'Enter' });
    await sendKeys({ press: 'Shift+ArrowRight' });
    await sendKeys({ press: 'Shift+ArrowDown' });
    await sendKeys({ press: 'Enter' });
    const recorded = (await annotationChange).detail.annotations;
    const overlay = JSON.stringify(recorded);
    expect(recorded).to.have.length(1);
    expect(recorded[0].kind).to.equal('rect');

    const loading = getDocument({ url: viewer.src });
    let saved: Uint8Array<ArrayBuffer>;
    try {
      const pdf = await loading.promise;
      const page = await pdf.getPage(1);
      const widgets = await page.getAnnotations();
      const widget = widgets.find(entry => entry.fieldName === name && entry.fieldType === 'Tx');
      expect(typeof widget?.id).to.equal('string');
      pdf.annotationStorage.setValue(widget.id, { value });
      saved = await pdf.saveDocument();
    } finally { await loading.destroy(); }
    viewer.remove();

    const documentFile = new Blob([saved], { type: 'application/pdf' });
    const reopened = await fixture<LyraPdfViewer>(html`<lr-pdf-viewer annotate forms
      .data=${documentFile} .annotations=${JSON.parse(overlay)}></lr-pdf-viewer>`);
    await waitUntil(() => row(reopened)?.querySelector(textSelector)
      && row(reopened)?.querySelector('[part~="annotation-rect"]'), 'saved field and overlay appeared');
    expect(row(reopened)!.querySelector<HTMLInputElement>(textSelector)!.value).to.equal('Ada Lovelace');
    expect(reopened.annotations).to.deep.equal(recorded);
    expect(reopened.undo()).to.equal(false);
  });

  it('paints every example annotation entirely inside its rendered page', async () => {
    const viewer = await fixture<LyraPdfViewer>(annotatedExample(false, directory));
    await waitUntil(() => row(viewer)?.querySelector('[part~="annotation-highlight"]'), 'the PDF overlays are painted');
    const page = row(viewer)!.querySelector('[part~="page-canvas"]')!.getBoundingClientRect();
    for (const kind of ['highlight', 'rect', 'note']) {
      const mark = row(viewer)!.querySelector(`[part~="annotation-${kind}"]`)!.getBoundingClientRect();
      expect(mark.width, kind).to.be.greaterThan(0);
      expect(mark.height, kind).to.be.greaterThan(0);
      expect(mark.left, kind).to.be.at.least(page.left - 1);
      expect(mark.top, kind).to.be.at.least(page.top - 1);
      expect(mark.right, kind).to.be.at.most(page.right + 1);
      expect(mark.bottom, kind).to.be.at.most(page.bottom + 1);
    }
  });
});

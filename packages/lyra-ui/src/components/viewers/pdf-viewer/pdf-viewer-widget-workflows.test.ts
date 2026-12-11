import { expect, fixture, html, oneEvent, waitUntil } from '@open-wc/testing';
import { sendKeys } from '@web/test-runner-commands';
import { GlobalWorkerOptions } from 'pdfjs-dist';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import '../../lr-pdf-viewer.js';
import type { LyraPdfViewer } from '../../lr-pdf-viewer.js';

function formPdf(fields: readonly string[]): Blob {
  const refs = fields.map((_, index) => `${index + 5} 0 R`).join(' ');
  const objects = [
    `<< /Type /Catalog /Pages 2 0 R /AcroForm << /Fields [${refs}] /DR << /Font << /Helv 4 0 R >> >> /DA (/Helv 10 Tf 0 g) >> >>`,
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 300 320] /Annots [${refs}] >>`,
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
    ...fields.map((field) => `<< /Type /Annot /Subtype /Widget /P 3 0 R /F 4 ${field} >>`),
  ];
  let pdf = '%PDF-1.7\n';
  const offsets = objects.map((object, index) => {
    const offset = pdf.length;
    pdf += `${index + 1} 0 obj\n${object}\nendobj\n`;
    return offset.toString().padStart(10, '0');
  });
  const start = pdf.length;
  pdf += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  pdf += offsets.map((offset) => `${offset} 00000 n \n`).join('');
  pdf += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${start}\n%%EOF\n`;
  return new Blob([pdf], { type: 'application/pdf' });
}

describe('PDF viewer native widget workflows', () => {
  let worker: string;
  let url: string | undefined;
  beforeEach(() => {
    worker = GlobalWorkerOptions.workerSrc;
    GlobalWorkerOptions.workerSrc = new URL('../../../../node_modules/pdfjs-dist/build/pdf.worker.min.mjs', import.meta.url).href;
  });
  afterEach(() => {
    GlobalWorkerOptions.workerSrc = worker;
    if (url) URL.revokeObjectURL(url);
    url = undefined;
  });

  async function mount(fields: readonly string[]): Promise<{ viewer: LyraPdfViewer; root: ShadowRoot }> {
    url = URL.createObjectURL(formPdf(fields));
    const viewer = await fixture<LyraPdfViewer>(html`
      <lr-pdf-viewer forms .src=${url} .strings=${{
        pdfViewerFormFieldLimit: 'Only {count} fields can be filled on page {page}',
      }}></lr-pdf-viewer>
    `);
    const pageRoot = () => viewer.shadowRoot?.querySelector('lr-virtual-list')?.shadowRoot;
    await waitUntil(() => pageRoot()?.querySelector('[part="form-layer"]'), 'render native controls from the PDF widgets');
    return { viewer, root: pageRoot()! };
  }

  it('fills a multiline field and publishes a multiple-choice selection as an immutable array', async () => {
    const { viewer, root } = await mount([
      '/FT /Tx /T (notes) /TU (Trip description) /Rect [20 230 220 290] /Ff 4098 /MaxLen 100 /V (One)',
      '/FT /Tx /T (pin) /TU (Access code) /Rect [20 190 220 220] /Ff 8193 /V (1234)',
      '/FT /Ch /T (stops) /Rect [20 80 220 170] /Ff 2097152 /Opt [(Alpha) (Beta) (Gamma)] /V [(Alpha) (Gamma)] /I [0 2]',
    ]);
    const notes = root.querySelector<HTMLTextAreaElement>('textarea[aria-label="Trip description"]')!;
    const pin = root.querySelector<HTMLInputElement>('input[aria-label="Access code"]')!;
    const stops = root.querySelector<HTMLSelectElement>('select[aria-label="stops"]')!;
    const selected = () => Array.from(stops.selectedOptions, (option) => option.value);
    expect([notes.value, notes.required, notes.maxLength]).to.deep.equal(['One', true, 100]);
    expect([pin.type, pin.readOnly, pin.value]).to.deep.equal(['password', true, '1234']);
    expect(stops.multiple).to.equal(true);
    expect(selected()).to.deep.equal(['Alpha', 'Gamma']);

    await focusByKeyboard(notes);
    await sendKeys({ press: 'End' });
    await sendKeys({ press: 'Enter' });
    await sendKeys({ type: 'Two' });
    expect(viewer.formValues['notes']).to.equal('One\nTwo');

    const change = oneEvent(viewer, 'lr-form-field-change');
    stops.options[0]!.selected = false;
    stops.options[1]!.selected = true;
    stops.dispatchEvent(new Event('change', { bubbles: true }));
    const { detail } = await change;
    expect(detail.name).to.equal('stops');
    expect(detail.value).to.deep.equal(['Beta', 'Gamma']);
    expect(Object.isFrozen(detail.value)).to.equal(true);
    expect(viewer.formValues['notes']).to.equal('One\nTwo');
    viewer.formValues = { ...viewer.formValues, stops: ['Alpha'] };
    await waitUntil(() => selected().join() === 'Alpha', 'reflect the assigned choice selection');
  });

  it('keeps bounded fields fillable and describes omitted widgets in the page', async () => {
    const { root } = await mount(Array.from({ length: 501 }, (_, index) =>
      `/FT /Tx /T (field-${index + 1}) /Rect [20 260 100 284]`));
    const control = (name: string) => root.querySelector<HTMLInputElement>(`[part~="form-field"][aria-label="${name}"]`);
    expect(root.querySelectorAll('[part~="form-field"]').length).to.equal(500);
    expect(control('field-500')?.disabled).to.equal(false);
    expect(control('field-501') === null).to.equal(true);
    expect(root.querySelector('[part="form-limit"]')?.textContent?.trim()).to.equal('Only 500 fields can be filled on page 1');
  });
});

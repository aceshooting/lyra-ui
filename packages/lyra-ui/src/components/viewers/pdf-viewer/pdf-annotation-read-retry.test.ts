import { expect } from '@open-wc/testing';
import { PdfFormsController, type PdfFormsHooks, type PdfFormsHost } from './pdf-forms-controller.js';

it('reads the annotations of a page again after a read failed', async () => {
  const doc = {};
  let reads = 0;
  const page = { getAnnotations: () => {
    reads += 1;
    return reads === 1 ? Promise.reject(new Error('range request failed')) : Promise.resolve([]);
  } };
  let runtime: unknown;
  const parsed: unknown[] = [];
  const host = { forms: true, links: 'native', isConnected: true, addController() {}, requestUpdate() {} } as unknown as PdfFormsHost;
  const hooks = {
    currentDocument: () => ({ doc }), annotationRuntime: () => runtime, refreshPageRows() {}, rerenderPage() {},
    announcePolite() {}, localize: (key: string) => key,
  } as unknown as PdfFormsHooks;
  const controller = new PdfFormsController(host, hooks);
  const viewport = { width: 10, height: 10, transform: [1, 0, 0, 1, 0, 0] };
  const prepare = (): void => { controller.prepareAnnotations(1, page as never, doc as never, viewport as never); };
  prepare();
  await new Promise(resolve => setTimeout(resolve, 0));
  expect(reads).to.equal(1);
  // The form code arrives after the links of the page could not be read.
  runtime = { readPdfFormFields: (raw: unknown) => { parsed.push(raw); return { fields: [], omitted: 0 }; } };
  prepare();
  await new Promise(resolve => setTimeout(resolve, 0));
  expect(reads).to.equal(2);
  expect(parsed.length).to.equal(1);
});

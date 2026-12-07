import { expect, fixture, fixtureCleanup, html, waitUntil } from '@open-wc/testing';
import type { LyraDocumentViewer } from '../../lr-document-viewer.js';
import type { LyraPdfViewer } from '../../lr-pdf-viewer.js';
import '../../lr-document-viewer.js';
import './pdf-viewer-register.js';

const PDF_URL = 'https://example.test/document.pdf';
const WORKER_URL = '/assets/pdf.worker.mjs';
const MISSING_WORKER_MESSAGE = 'No "GlobalWorkerOptions.workerSrc" specified.';

describe('PDF worker configuration', () => {
  const originalFetch = window.fetch;
  afterEach(() => {
    fixtureCleanup();
    window.fetch = originalFetch;
  });

  it('forwards worker-src from the document viewer with both scalar and explicit payload inputs', async () => {
    window.fetch = () => new Promise<Response>(() => {});
    const viewer = await fixture<LyraDocumentViewer>(html`<lr-document-viewer
      open name="document.pdf" mime-type="application/pdf" src=${PDF_URL}
      worker-src=${WORKER_URL}
    ></lr-document-viewer>`);
    const pdf = () => viewer.shadowRoot?.querySelector<LyraPdfViewer>('lr-pdf-viewer');
    await waitUntil(() => pdf()?.workerSrc === WORKER_URL, 'the scalar input reaches the PDF renderer');

    viewer.payload = {
      kind: 'document',
      file: { name: 'document.pdf', mimeType: 'application/pdf', src: PDF_URL },
    };
    await viewer.updateComplete;
    viewer.workerSrc = '/assets/replacement.worker.mjs';
    await waitUntil(() => pdf()?.workerSrc === viewer.workerSrc, 'the worker reaches the explicit PDF payload');
  });

  it('passes a worker URL in the explicit file through the registration installed by the PDF entry', async () => {
    await import('../../lr-pdf-viewer.js');
    window.fetch = () => new Promise<Response>(() => {});
    const viewer = await fixture<LyraDocumentViewer>(html`<lr-document-viewer open .payload=${{
      kind: 'document',
      file: { name: 'document.pdf', mimeType: 'application/pdf', src: PDF_URL, workerSrc: WORKER_URL },
    }}></lr-document-viewer>`);
    await waitUntil(
      () => viewer.shadowRoot?.querySelector<LyraPdfViewer>('lr-pdf-viewer')?.workerSrc === WORKER_URL,
      'the explicit file worker reaches the PDF renderer',
    );
  });

  const workerFailures = [
    { path: 'throw', synchronous: true, message: MISSING_WORKER_MESSAGE, missingWorker: true },
    { path: 'rejection', synchronous: false, message: MISSING_WORKER_MESSAGE, missingWorker: true },
    {
      path: 'fake worker startup',
      synchronous: false,
      message: `Setting up fake worker failed: "${MISSING_WORKER_MESSAGE}".`,
      missingWorker: true,
    },
    {
      path: 'unrelated fake worker startup',
      synchronous: false,
      message: 'Setting up fake worker failed: "Failed to fetch dynamically imported module".',
      missingWorker: false,
    },
  ];

  for (const { path, synchronous, message, missingWorker } of workerFailures) {
    it(`classifies the PDF.js error during ${path} and retries on a later workerSrc assignment`, async () => {
      window.fetch = async () => new Response(new Uint8Array([1]));
      const viewer = await fixture<LyraPdfViewer>(html`<lr-pdf-viewer
        .strings=${{ documentPreviewFailedToLoad: 'Cannot open this document' }}
      ></lr-pdf-viewer>`);
      const failure = new Error(message);
      const workerSources: (string | null | undefined)[] = [];
      (viewer as unknown as { loadLibrary: (worker?: string | null) => Promise<unknown> }).loadLibrary = async worker => {
        workerSources.push(worker);
        return {
          GlobalWorkerOptions: { workerSrc: '' },
          getDocument() {
            if (worker) return { promise: new Promise(() => {}) };
            if (synchronous) throw failure;
            return { promise: Promise.reject(failure) };
          },
        };
      };
      const diagnostics: unknown[] = [];
      const errors: unknown[] = [];
      viewer.addEventListener('lr-viewer-diagnostic', event => {
        diagnostics.push(event.detail.diagnostic);
      });
      viewer.addEventListener('lr-render-error', event => { errors.push(event.detail.error); });

      viewer.src = PDF_URL;
      await waitUntil(() => viewer.shadowRoot?.querySelector('[part~="error"]') !== null);
      const expectedDiagnostics = missingWorker ? [{
        code: 'pdf-worker-unconfigured', source: 'pdfjs-dist', fatal: true, severity: 'error', cause: failure,
      }] : [];
      expect(diagnostics).to.deep.equal(expectedDiagnostics);
      expect(errors).to.deep.equal([failure]);
      expect(viewer.shadowRoot?.querySelector('[part~="error"]')?.textContent).to.equal('Cannot open this document');
      expect(viewer.shadowRoot?.textContent).not.to.include(message);

      viewer.workerSrc = WORKER_URL;
      await waitUntil(() => workerSources.includes(WORKER_URL), 'the existing source is retried');
      expect(viewer.pageViewerSnapshot.status).to.equal('loading');
      expect(diagnostics).to.deep.equal(expectedDiagnostics);
    });
  }
});

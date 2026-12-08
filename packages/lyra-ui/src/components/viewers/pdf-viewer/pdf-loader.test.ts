import { assertOptionalPeerSilent } from '../../../../test/contracts/optional-peer-loader.js';
import { expect } from '@open-wc/testing';
import {
  clearPdfJsCache,
  loadPdfJs,
  loadPdfJsDeps,
  PdfWorkerConfigurationError,
  pdfWorkerConfigurationFailure,
} from './pdf-loader.js';
import { expectDevWarning } from '../../../../test/expected-dev-warnings.js';

// Tests below deliberately make the optional peer unavailable or malformed; the loader's one-time diagnostic is expected.
expectDevWarning('lyra-pdf-viewer-pdfjs-unavailable');

afterEach(() => clearPdfJsCache());

function fakePdfJsModule(): { getDocument: () => unknown; GlobalWorkerOptions: { workerSrc: string } } {
  return { getDocument: () => ({ promise: Promise.resolve({ numPages: 1 }) }), GlobalWorkerOptions: { workerSrc: '' } };
}

describe('loadPdfJsDeps()', () => {
  it('resolves the injected module and configures its worker from the peer module resolver', async () => {
    const fake = fakePdfJsModule();
    expect(await loadPdfJsDeps(
      () => Promise.resolve(fake),
      () => 'https://cdn.example.test/pdf.worker.min.mjs',
    )).to.equal(fake);
    expect(fake.GlobalWorkerOptions.workerSrc).to.equal('https://cdn.example.test/pdf.worker.min.mjs');
  });

  it('does not overwrite a consumer-configured PDF.js worker', async () => {
    const fake = fakePdfJsModule();
    fake.GlobalWorkerOptions.workerSrc = 'https://app.example.test/pdf.worker.mjs';
    let resolverCalls = 0;
    await loadPdfJsDeps(
      () => Promise.resolve(fake),
      () => { resolverCalls++; return 'https://cdn.example.test/pdf.worker.min.mjs'; },
    );
    expect(fake.GlobalWorkerOptions.workerSrc).to.equal('https://app.example.test/pdf.worker.mjs');
    expect(resolverCalls).to.equal(0);
  });

  it('fails closed instead of assigning an unresolved or active-content worker URL', async () => {
    for (const candidate of ['pdfjs-dist/build/pdf.worker.min.mjs', 'javascript:alert(1)', 'data:text/javascript,postMessage(1)']) {
      const fake = fakePdfJsModule();
      await loadPdfJsDeps(() => Promise.resolve(fake), () => candidate);
      expect(fake.GlobalWorkerOptions.workerSrc, candidate).to.equal('');
    }
  });

  it('configures the worker from a consumer-supplied URL when the peer module resolver has none', async () => {
    const fake = fakePdfJsModule();
    await loadPdfJsDeps(
      () => Promise.resolve(fake),
      () => null,
      'https://app.example.test/bundled-pdf.worker.mjs',
    );
    expect(fake.GlobalWorkerOptions.workerSrc).to.equal('https://app.example.test/bundled-pdf.worker.mjs');
  });

  it('prefers the consumer-supplied worker URL over the resolved peer module', async () => {
    const fake = fakePdfJsModule();
    await loadPdfJsDeps(
      () => Promise.resolve(fake),
      () => 'https://cdn.example.test/pdf.worker.min.mjs',
      'https://app.example.test/bundled-pdf.worker.mjs',
    );
    expect(fake.GlobalWorkerOptions.workerSrc).to.equal('https://app.example.test/bundled-pdf.worker.mjs');
  });

  // A bundler emits a document-relative worker chunk (Vite's `?worker&url` yields
  // `/assets/pdf.worker-<hash>.mjs`), which the bare-specifier resolver path deliberately refuses.
  it('resolves a document-relative consumer worker URL against the document base', async () => {
    const fake = fakePdfJsModule();
    await loadPdfJsDeps(() => Promise.resolve(fake), () => null, '/assets/pdf.worker-abc123.mjs');
    expect(fake.GlobalWorkerOptions.workerSrc)
      .to.equal(new URL('/assets/pdf.worker-abc123.mjs', document.baseURI).href);
  });

  it('fails closed on an active-content consumer worker URL', async () => {
    for (const candidate of ['javascript:alert(1)', 'data:text/javascript,postMessage(1)']) {
      const fake = fakePdfJsModule();
      await loadPdfJsDeps(() => Promise.resolve(fake), () => null, candidate);
      expect(fake.GlobalWorkerOptions.workerSrc, candidate).to.equal('');
    }
  });

  it('admits a custom-scheme worker URL only on the document\'s own origin', async () => {
    // The test document is served over http(s), so any `app://` worker names another origin.
    for (const candidate of ['app://host/assets/pdf.worker.mjs', 'app://user@host/pdf.worker.mjs']) {
      const authored = fakePdfJsModule();
      await loadPdfJsDeps(() => Promise.resolve(authored), () => null, candidate);
      expect(authored.GlobalWorkerOptions.workerSrc, candidate).to.equal('');
      const resolved = fakePdfJsModule();
      await loadPdfJsDeps(() => Promise.resolve(resolved), () => candidate);
      expect(resolved.GlobalWorkerOptions.workerSrc, candidate).to.equal('');
    }
    const own = fakePdfJsModule();
    await loadPdfJsDeps(() => Promise.resolve(own), () => null, `${location.origin}/assets/pdf.worker.mjs`);
    expect(own.GlobalWorkerOptions.workerSrc).to.equal(`${location.origin}/assets/pdf.worker.mjs`);
  });

  it('fails closed on a malformed consumer worker URL', async () => {
    const fake = fakePdfJsModule();
    await loadPdfJsDeps(() => Promise.resolve(fake), () => null, 'http://[::1');
    expect(fake.GlobalWorkerOptions.workerSrc).to.equal('');
  });

  it('accepts a callable PDF.js namespace with the required capabilities', async () => {
    const callable = Object.assign(() => undefined, fakePdfJsModule());

    expect(await loadPdfJsDeps(
      () => Promise.resolve(callable),
      () => 'https://cdn.example.test/pdf.worker.min.mjs',
    )).to.equal(callable);
    expect(callable.GlobalWorkerOptions.workerSrc)
      .to.equal('https://cdn.example.test/pdf.worker.min.mjs');
  });

  it('rejects a module whose namespace and default export lack the PDF.js capability', async () => {
    expect(await loadPdfJsDeps(
      () => Promise.resolve({ default: { getDocument: () => undefined } }),
      () => 'https://cdn.example.test/pdf.worker.min.mjs',
    )).to.equal(null);
  });

  it('never lets a consumer-supplied URL overwrite an already-configured worker', async () => {
    const fake = fakePdfJsModule();
    fake.GlobalWorkerOptions.workerSrc = 'https://app.example.test/pdf.worker.mjs';
    await loadPdfJsDeps(
      () => Promise.resolve(fake),
      () => null,
      'https://other.example.test/late-pdf.worker.mjs',
    );
    expect(fake.GlobalWorkerOptions.workerSrc).to.equal('https://app.example.test/pdf.worker.mjs');
  });

  it('applies a worker URL supplied after the module promise was already memoized', async () => {
    const first = await loadPdfJs();
    expect(first === null, 'pdfjs-dist must be installed for this test to mean anything').to.be.false;
    const globalWorkerOptions = first!.GlobalWorkerOptions;
    const originalWorkerSrc = globalWorkerOptions.workerSrc;
    try {
      globalWorkerOptions.workerSrc = '';
      const second = await loadPdfJs('https://app.example.test/late-pdf.worker.mjs');
      expect(second === first, 'memoized module identity').to.be.true;
      expect(globalWorkerOptions.workerSrc).to.equal('https://app.example.test/late-pdf.worker.mjs');
    } finally {
      globalWorkerOptions.workerSrc = originalWorkerSrc;
    }
  });

  it('returns null with one fixed dev diagnostic that never includes importer failures', async () => {
    const importError = new Error('pdfjs-dist boom; pdf-secret');
    const originalWarn = console.warn;
    const runtime = globalThis as typeof globalThis & { litIssuedWarnings?: Set<string> };
    const originalIssuedWarnings = runtime.litIssuedWarnings;
    const calls: unknown[][] = [];
    console.warn = (...args: unknown[]) => calls.push(args);
    runtime.litIssuedWarnings = new Set();
    try {
      expect(await loadPdfJsDeps(() => Promise.reject(importError))).to.equal(null);
      expect(await loadPdfJsDeps(() => Promise.reject(new Error('second failure')))).to.equal(null);
      expect(calls).to.have.length(1);
      const message = calls.flat().map(String).join(' ');
      expect(message).to.equal('<lr-pdf-viewer> could not load its optional pdfjs-dist peer.');
      expect(message).to.not.contain(importError.message);
      expect(message).to.not.contain('second failure');
    } finally {
      console.warn = originalWarn;
      if (originalIssuedWarnings === undefined) delete runtime.litIssuedWarnings;
      else runtime.litIssuedWarnings = originalIssuedWarnings;
    }
  });

  it('stays silent when Lit development diagnostics are unavailable', async () => {
    await assertOptionalPeerSilent(() => loadPdfJsDeps(() => Promise.reject(new Error('production secret'))));
  });

  it('caches the real optional module result', async () => {
    const first = await loadPdfJs();
    const second = await loadPdfJs();
    expect(second).to.equal(first);
  });

  it('recognizes cross-realm worker configuration errors and resolves worker URLs against owner context', async () => {
    const frame = document.createElement('iframe');
    document.body.append(frame);
    try {
      const childWin = frame.contentWindow as Window & typeof globalThis;
      const missingWorker = new childWin.Error('No "GlobalWorkerOptions.workerSrc" specified.');
      const wrapped = pdfWorkerConfigurationFailure(missingWorker);
      expect(wrapped).to.be.instanceOf(PdfWorkerConfigurationError);
      expect((wrapped as PdfWorkerConfigurationError).cause).to.equal(missingWorker);
      expect(pdfWorkerConfigurationFailure('plain string')).to.equal('plain string');
      expect(pdfWorkerConfigurationFailure(null)).to.equal(null);

      const fake = fakePdfJsModule();
      await loadPdfJsDeps(() => Promise.resolve(fake), () => null, 'pdf.worker.mjs', {
        baseURI: 'app://host/sub/index.html',
        documentLocation: { protocol: 'app:', host: 'host', origin: 'app://host' },
        URL: childWin.URL,
      });
      expect(fake.GlobalWorkerOptions.workerSrc).to.equal('app://host/sub/pdf.worker.mjs');
    } finally {
      frame.remove();
    }
  });
});

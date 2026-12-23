import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import { render } from 'lit';
import { twoFrames } from '../../../../test/frames.js';
import { fakeDocument, installFakeLoader, listShadowRoot, stubFetch, waitFor } from '../../../../test/pdf-viewer-fixtures.js';
import '../../lr-document-viewer.js';
import type { LyraDocumentViewer } from '../../lr-document-viewer.js';
import '../pdf-viewer/pdf-viewer-register.js';
import { PDF_VIEWER_TAG } from '../pdf-viewer/pdf-viewer-register.js';
import type { LyraPdfViewer } from '../../lr-pdf-viewer.js';
import {
  clearDocumentRenderers,
  createDocumentRendererAdapter,
  createDocumentRendererRegistry,
  findDocumentRenderer,
  loadDocumentRenderer,
  snapshotLyraDocumentRendererPayload,
  type LyraDocumentFile,
  type LyraDocumentRendererPayloadInput,
} from './registry.js';

const BASE_PDF: LyraDocumentFile = {
  name: 'report.pdf',
  mimeType: 'application/pdf',
  src: 'https://example.test/report.pdf',
};

describe('PDF layout options on LyraDocumentFile and lr-document-viewer', () => {
  it('snapshots, validates, freezes, and reads fit, toolbar, and fill getters once', () => {
    const bare = snapshotLyraDocumentRendererPayload({ kind: 'document', file: BASE_PDF });
    expect('fit' in bare.file).to.equal(false);
    expect('toolbar' in bare.file).to.equal(false);
    expect('fill' in bare.file).to.equal(false);

    for (const fit of ['none', 'width', 'page'] as const) {
      for (const toolbar of ['standard', 'compact'] as const) {
        for (const fill of [false, true] as const) {
          const snapshot = snapshotLyraDocumentRendererPayload({
            kind: 'document',
            file: { ...BASE_PDF, fit, toolbar, fill },
          });
          expect(Object.isFrozen(snapshot.file)).to.equal(true);
          expect(snapshot.file.fit).to.equal(fit);
          expect(snapshot.file.toolbar).to.equal(toolbar);
          expect(snapshot.file.fill).to.equal(fill);
        }
      }
    }

    const bytePayload: LyraDocumentRendererPayloadInput = {
      kind: 'document',
      file: {
        name: 'local.pdf',
        mimeType: 'application/pdf',
        data: new Uint8Array([37, 80, 68, 70]).buffer,
        fit: 'width',
        toolbar: 'compact',
        fill: true,
      },
    };
    const byteSnapshot = snapshotLyraDocumentRendererPayload(bytePayload);
    expect(byteSnapshot.file.fit).to.equal('width');
    expect(byteSnapshot.file.toolbar).to.equal('compact');
    expect(byteSnapshot.file.fill).to.equal(true);

    for (const invalidFit of ['auto', '', 1, null, {}]) {
      expect(() => snapshotLyraDocumentRendererPayload({
        kind: 'document',
        file: { ...BASE_PDF, fit: invalidFit as never },
      })).to.throw(TypeError);
    }
    for (const invalidToolbar of ['mini', '', true, null, {}]) {
      expect(() => snapshotLyraDocumentRendererPayload({
        kind: 'document',
        file: { ...BASE_PDF, toolbar: invalidToolbar as never },
      })).to.throw(TypeError);
    }
    for (const invalidFill of ['true', 'false', 1, 0, null, {}]) {
      expect(() => snapshotLyraDocumentRendererPayload({
        kind: 'document',
        file: { ...BASE_PDF, fill: invalidFill as never },
      })).to.throw(TypeError);
    }

    // Two-faced getters must be read exactly once so validation cannot be bypassed.
    const reads = { fit: 0, toolbar: 0, fill: 0 };
    const hostile = {
      ...BASE_PDF,
      get fit() { return ++reads.fit === 1 ? 'width' : 'bogus'; },
      get toolbar() { return ++reads.toolbar === 1 ? 'compact' : 'bogus'; },
      get fill() { return ++reads.fill === 1 ? true : 'yes'; },
    };
    const snapped = snapshotLyraDocumentRendererPayload({ kind: 'document', file: hostile as never });
    expect(reads).to.deep.equal({ fit: 1, toolbar: 1, fill: 1 });
    expect(snapped.file.fit).to.equal('width');
    expect(snapped.file.toolbar).to.equal('compact');
    expect(snapped.file.fill).to.equal(true);
  });

  it('forwards fit, toolbar, and fill through pdf-viewer-register with safe defaults', async () => {
    const registered = findDocumentRenderer(BASE_PDF);
    expect(registered).to.exist;
    const loaded = await loadDocumentRenderer(registered!);

    const defaultHost = document.createElement('div');
    render(loaded.render!(BASE_PDF) as never, defaultHost);
    const defaultViewer = defaultHost.querySelector(PDF_VIEWER_TAG) as LyraPdfViewer;
    expect(defaultViewer).to.exist;
    expect(defaultViewer.fit).to.equal('none');
    expect(defaultViewer.toolbar).to.equal('standard');
    expect(defaultViewer.fill).to.equal(false);

    const configuredHost = document.createElement('div');
    render(loaded.render!({ ...BASE_PDF, fit: 'width', toolbar: 'compact', fill: true }) as never, configuredHost);
    const configuredViewer = configuredHost.querySelector(PDF_VIEWER_TAG) as LyraPdfViewer;
    expect(configuredViewer.fit).to.equal('width');
    expect(configuredViewer.toolbar).to.equal('compact');
    expect(configuredViewer.fill).to.equal(true);
  });

  it('normalizes, reflects, and forwards scalar fit, toolbar, and fill on lr-document-viewer', async () => {
    const seen: LyraDocumentFile[] = [];
    const registry = createDocumentRendererRegistry([
      ['application/pdf', {
        render: (file) => {
          seen.push(file);
          return html`<lr-pdf-viewer name=${file.name}></lr-pdf-viewer>`;
        },
      }],
    ]);

    const viewer = await fixture<LyraDocumentViewer>(html`
      <lr-document-viewer
        inline
        name="report.pdf"
        mime-type="application/pdf"
        fit="bogus"
        toolbar="mini"
        .registry=${registry}
      ></lr-document-viewer>
    `);
    await viewer.updateComplete;
    expect(viewer.fit).to.equal(undefined);
    expect(viewer.toolbar).to.equal(undefined);
    expect(viewer.fill).to.equal(false);
    expect(viewer.hasAttribute('fit')).to.equal(false);
    expect(viewer.hasAttribute('toolbar')).to.equal(false);
    expect(viewer.hasAttribute('fill')).to.equal(false);

    const pdf = viewer.shadowRoot!.querySelector<LyraPdfViewer>(PDF_VIEWER_TAG)!;
    expect(pdf.fit).to.equal('none');
    expect(pdf.toolbar).to.equal('standard');
    expect(pdf.fill).to.equal(false);

    // Setting valid options updates the mounted <lr-pdf-viewer> in place even when the renderer
    // template itself does not bind fit/toolbar/fill.
    viewer.fit = 'width';
    viewer.toolbar = 'compact';
    viewer.fill = true;
    await viewer.updateComplete;
    expect(viewer.getAttribute('fit')).to.equal('width');
    expect(viewer.getAttribute('toolbar')).to.equal('compact');
    expect(viewer.hasAttribute('fill')).to.equal(true);
    expect(viewer.shadowRoot!.querySelector(PDF_VIEWER_TAG) === pdf).to.equal(true);
    expect(pdf.fit).to.equal('width');
    expect(pdf.toolbar).to.equal('compact');
    expect(pdf.fill).to.equal(true);
    expect(seen.at(-1)?.fit).to.equal('width');
    expect(seen.at(-1)?.toolbar).to.equal('compact');
    expect(seen.at(-1)?.fill).to.equal(true);

    // Re-assigning the same value and invalid JS writes normalize cleanly.
    const countBeforeNoop = seen.length;
    viewer.fit = 'width';
    await viewer.updateComplete;
    expect(seen.length).to.equal(countBeforeNoop);

    // Manual zoom inside <lr-pdf-viewer> clears fit; unrelated shell updates must not clobber it.
    pdf.fit = 'none';
    viewer.strings = { download: 'Save copy' };
    await viewer.updateComplete;
    expect(pdf.fit).to.equal('none');

    // Explicit fit change re-applies fit; invalid writes clear the option and restore defaults.
    viewer.fit = 'page';
    await viewer.updateComplete;
    expect(pdf.fit).to.equal('page');

    viewer.fit = 'invalid' as never;
    viewer.toolbar = 'invalid' as never;
    viewer.fill = false;
    await viewer.updateComplete;
    expect(viewer.fit).to.equal(undefined);
    expect(viewer.toolbar).to.equal(undefined);
    expect(viewer.hasAttribute('fit')).to.equal(false);
    expect(viewer.hasAttribute('toolbar')).to.equal(false);
    expect(pdf.fit).to.equal('none');
    expect(pdf.toolbar).to.equal('standard');
    expect(pdf.fill).to.equal(false);
  });

  it('forwards payload.file layout options, applies shell precedence, and resets cleanly across switches', async () => {
    const adapterSeen: LyraDocumentFile[] = [];
    const registry = createDocumentRendererRegistry([
      ['application/pdf', {
        render: (file) => html`<lr-pdf-viewer name=${file.name}></lr-pdf-viewer>`,
      }],
      ['application/x-adapted', {
        adapter: createDocumentRendererAdapter({
          kind: 'document',
          adapt: (file, supplied) => supplied?.kind === 'document' ? supplied : { kind: 'document', file },
          capabilities: () => undefined,
          render: (payload) => {
            adapterSeen.push(payload.file);
            return html`<p id="adapted">${payload.file.fit ?? 'unset'}:${payload.file.toolbar ?? 'unset'}:${String(payload.file.fill ?? 'unset')}</p>`;
          },
        }),
      }],
    ]);

    const viewer = await fixture<LyraDocumentViewer>(html`
      <lr-document-viewer
        inline
        .registry=${registry}
        .payload=${{
          kind: 'document',
          file: {
            name: 'mobile.pdf',
            mimeType: 'application/pdf',
            src: '',
            fit: 'width',
            toolbar: 'compact',
            fill: true,
          },
        }}
      ></lr-document-viewer>
    `);
    await viewer.updateComplete;

    const pdf = viewer.shadowRoot!.querySelector<LyraPdfViewer>(PDF_VIEWER_TAG)!;
    expect(pdf.fit).to.equal('width');
    expect(pdf.toolbar).to.equal('compact');
    expect(pdf.fill).to.equal(true);

    // Shell properties override payload.file values, including explicit fit="none" and toolbar="standard".
    viewer.fit = 'none';
    viewer.toolbar = 'standard';
    await viewer.updateComplete;
    expect(pdf.fit).to.equal('none');
    expect(pdf.toolbar).to.equal('standard');
    expect(pdf.fill).to.equal(true);

    // Clearing shell overrides restores payload.file values.
    viewer.fit = undefined;
    viewer.toolbar = undefined;
    await viewer.updateComplete;
    expect(pdf.fit).to.equal('width');
    expect(pdf.toolbar).to.equal('compact');

    // Switching payload to a bare PDF resets all synced options back to defaults.
    viewer.payload = {
      kind: 'document',
      file: { name: 'plain.pdf', mimeType: 'application/pdf', src: '' },
    };
    await viewer.updateComplete;
    expect(pdf.fit).to.equal('none');
    expect(pdf.toolbar).to.equal('standard');
    expect(pdf.fill).to.equal(false);

    // Shell fill overrides payload.file.fill: false, and adapted renderers receive the merged file.
    viewer.fit = 'page';
    viewer.toolbar = 'compact';
    viewer.fill = true;
    viewer.payload = {
      kind: 'document',
      file: { name: 'custom.doc', mimeType: 'application/x-adapted', src: '', fill: false },
    };
    await viewer.updateComplete;
    expect(viewer.shadowRoot!.querySelector('#adapted')?.textContent).to.equal('page:compact:true');
    expect(adapterSeen.at(-1)?.fill).to.equal(true);

    // Switching back from a non-PDF renderer to a PDF applies the active shell options cleanly.
    viewer.payload = {
      kind: 'document',
      file: { name: 'return.pdf', mimeType: 'application/pdf', src: '' },
    };
    await viewer.updateComplete;
    const returnedPdf = viewer.shadowRoot!.querySelector<LyraPdfViewer>(PDF_VIEWER_TAG)!;
    expect(returnedPdf.fit).to.equal('page');
    expect(returnedPdf.toolbar).to.equal('compact');
    expect(returnedPdf.fill).to.equal(true);

    // Closing resets rendered element state cleanly.
    viewer.inline = false;
    await viewer.updateComplete;
    expect(viewer.shadowRoot!.querySelectorAll(PDF_VIEWER_TAG).length).to.equal(0);
  });

  it('fills a definite phone container, fits page width, and renders compact controls end-to-end', async () => {
    const restore = stubFetch();
    const doc = fakeDocument(8);
    const registry = createDocumentRendererRegistry([
      ['application/pdf', {
        capabilities: { anchors: ['page', 'text-quote', 'region'], textSelect: true, search: true },
        render: (file) => html`<lr-pdf-viewer
          src=${file.src}
          name=${file.name}
          fit=${file.fit ?? 'none'}
          toolbar=${file.toolbar ?? 'standard'}
          ?fill=${Boolean(file.fill)}
        ></lr-pdf-viewer>`,
      }],
    ]);
    try {
      const container = await fixture<HTMLDivElement>(html`
        <div style="inline-size: 340px; block-size: 460px;">
          <lr-document-viewer
            inline
            fill
            fit="width"
            toolbar="compact"
            suppress-download
            name="phone.pdf"
            mime-type="application/pdf"
            .registry=${registry}
          ></lr-document-viewer>
        </div>
      `);
      const viewer = container.querySelector<LyraDocumentViewer>('lr-document-viewer')!;
      await viewer.updateComplete;
      const pdf = viewer.shadowRoot!.querySelector<LyraPdfViewer>(PDF_VIEWER_TAG)!;
      installFakeLoader(pdf, doc);
      viewer.src = 'https://example.test/phone.pdf';

      await waitFor(pdf, '[part="toolbar"]');
      await waitUntil(() => !!listShadowRoot(pdf).querySelector<HTMLCanvasElement>('canvas')?.style.width);
      await twoFrames();

      // Compact single-row toolbar with icon buttons.
      const toolbarButtons = [...pdf.shadowRoot!.querySelectorAll<HTMLButtonElement>('[part="toolbar"] button')];
      expect(toolbarButtons.length).to.be.greaterThan(0);
      for (const button of toolbarButtons) {
        expect(button.offsetTop).to.equal(toolbarButtons[0]!.offsetTop);
        expect(button.querySelector('[aria-hidden="true"] svg')).to.not.equal(null);
      }

      // Fit-to-width scales the page canvas to the scroll viewport width.
      const viewport = listShadowRoot(pdf).querySelector<HTMLElement>('[part="base"]')!;
      const canvas = listShadowRoot(pdf).querySelector<HTMLCanvasElement>('canvas')!;
      await waitUntil(() => Math.abs(parseFloat(canvas.style.width) - viewport.clientWidth) <= 1, 'canvas did not fit viewport width');

      // Fill keeps the host at 460px and makes the PDF page list the single scroller.
      const body = viewer.shadowRoot!.querySelector<HTMLElement>('[part="body"]')!;
      expect(Math.round(viewer.getBoundingClientRect().height)).to.equal(460);
      expect(body.scrollHeight).to.be.at.most(body.clientHeight + 1);
      expect(viewport.scrollHeight).to.be.greaterThan(viewport.clientHeight);

      // Showing the download link inside inline fill keeps it shrink-wrapped and avoids overflow.
      viewer.suppressDownload = false;
      await viewer.updateComplete;
      await twoFrames();
      const link = viewer.shadowRoot!.querySelector<HTMLAnchorElement>('[part="download-link"]')!;
      expect(link).to.exist;
      expect(link.getBoundingClientRect().width).to.be.lessThan(viewer.getBoundingClientRect().width - 20);
      expect(Math.round(viewer.getBoundingClientRect().height)).to.equal(460);
    } finally {
      restore();
      clearDocumentRenderers();
    }
  });
});

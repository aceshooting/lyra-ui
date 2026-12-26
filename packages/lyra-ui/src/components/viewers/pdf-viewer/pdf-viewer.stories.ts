import type { Meta, StoryObj } from '@storybook/web-components-vite';
import { html } from 'lit';
import { annotatedExample, formExample } from '../../../../test/fixtures/pdf-viewer-examples.js';
import type { LyraPdfAnnotationRequestDetail, LyraPdfViewer } from '../../lr-pdf-viewer.js';
import '../../lr-pdf-viewer.js';
import '../../../../../../.storybook/pdfjs-worker.js';

const meta: Meta = {
  title: 'DocumentViewer/PdfViewer',
  component: 'lr-pdf-viewer',
  tags: ['autodocs'],
  parameters: { docs: { description: { component: 'Renders PDF pages with optional pdfjs-dist, pagination, zoom, a selectable text layer, and virtualized canvases.' } } },
};
export default meta;
type Story = StoryObj;

const SAMPLE_PDF_URL = 'fixtures/sample.pdf';

export const Default: Story = { render: () => html`<lr-pdf-viewer src=${SAMPLE_PDF_URL} name="sample.pdf"></lr-pdf-viewer>` };
export const NoSrc: Story = { render: () => html`<lr-pdf-viewer></lr-pdf-viewer>` };
/** `fill` takes the sized parent's height; the page list, not the parent, scrolls. */
export const FillSizedParent: Story = {
  render: () => html`<div style="block-size: 28rem; display: flex; flex-direction: column">
    <lr-pdf-viewer fill src=${SAMPLE_PDF_URL} name="sample.pdf"></lr-pdf-viewer>
  </div>`,
};
export const ZoomedIn: Story = { render: () => html`<lr-pdf-viewer src=${SAMPLE_PDF_URL} name="sample.pdf" zoom="2"></lr-pdf-viewer>` };

// PDF.js opens nothing until GlobalWorkerOptions.workerSrc is set, and a bare `pdfjs-dist/build/...`
// specifier cannot be resolved from inside this library at runtime -- so a bundled app points
// `worker-src` at the worker chunk its own bundler emitted. The import above already configured that
// process-wide singleton the other way, by setting GlobalWorkerOptions directly at startup; because
// an already-configured worker is never overwritten, that one keeps winning here and this story
// renders exactly like Default. Both routes are supported, and this precedence is the documented
// behaviour rather than an artifact of the story.
export const CustomWorkerSrc: Story = {
  render: () => html`<lr-pdf-viewer src=${SAMPLE_PDF_URL} name="sample.pdf" worker-src="/pdf.worker.min.mjs"></lr-pdf-viewer>`,
};

// `--lr-pdf-viewer-toolbar-bg` retints the toolbar independent of the shared brand-quiet token;
// `--lr-pdf-viewer-text-selection-bg` retints a native text selection over an extracted-text span
// (select some page text to see it) independent of that same shared token.
export const ThemedToolbarAndSelection: Story = {
  name: 'Themed toolbar and text selection (cssprops)',
  render: () => html`<lr-pdf-viewer
    src=${SAMPLE_PDF_URL}
    name="sample.pdf"
    style="
      --lr-pdf-viewer-toolbar-bg: var(--lr-color-success-quiet);
      --lr-viewer-pager-button-hover-bg: var(--lr-color-warning-quiet);
      --lr-pdf-viewer-text-selection-bg: var(--lr-color-success-quiet);
    "
  ></lr-pdf-viewer>`,
};

// The toolbar (previous/next page, page-indicator text, zoom-out/zoom-in, zoom-indicator text --
// six items in a `flex-wrap: wrap` row) has no coverage at a narrow allocation otherwise.
export const Narrow320: Story = {
  render: () => html`<div style="max-inline-size:320px"><lr-pdf-viewer src=${SAMPLE_PDF_URL} name="sample.pdf"></lr-pdf-viewer></div>`,
};

export const FitPage: Story = {
  render: () => html`<lr-pdf-viewer src=${SAMPLE_PDF_URL} name="sample.pdf" fit="page" toolbar="compact"></lr-pdf-viewer>`,
};

/** Annotation tools over a host-owned array. Pick a tool, then draw, select text, or place a note. */
export const Annotate: Story = {
  render: () => annotatedExample(),
};

/** The host saves each new annotation before displaying it on the originating document. */
export const HostOwnedAnnotations: Story = {
  render: () => html`<lr-pdf-viewer
    annotate
    annotation-tool="rect"
    src=${SAMPLE_PDF_URL}
    name="sample.pdf"
    @lr-annotation-create-request=${(event: CustomEvent<LyraPdfAnnotationRequestDetail>) => {
      event.preventDefault();
      const viewer = event.currentTarget as LyraPdfViewer;
      const source = viewer.data ?? viewer.src;
      const { annotation } = event.detail;
      setTimeout(() => {
        if (viewer.isConnected && (viewer.data ?? viewer.src) === source) {
          viewer.annotations = [...viewer.annotations, annotation];
        }
      }, 300);
    }}
  ></lr-pdf-viewer>`,
};

/** AcroForm fields render as native controls; signature fields open a signature pad. */
export const Forms: Story = {
  render: () => formExample(),
};

export const AnnotateNarrow320: Story = {
  render: () => html`<div style="max-inline-size:320px">${annotatedExample(true)}</div>`,
};

export const LocalFile: Story = {
  render: () => html`<label>Select a PDF file
    <input type="file" accept=".pdf" @change=${(event: Event) => {
      const input = event.currentTarget as HTMLInputElement;
      const viewer = input.closest('label')?.nextElementSibling as LyraPdfViewer;
      const file = input.files?.[0];
      viewer.name = file?.name ?? '';
      viewer.data = file ?? null;
    }}>
  </label><lr-pdf-viewer></lr-pdf-viewer>`,
};

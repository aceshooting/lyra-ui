import { html } from 'lit';
import type { Meta, StoryObj } from '@storybook/web-components-vite';
import '../../lr-page-rail.js';
import '../../lr-pdf-viewer.js';
import '../../lr-pptx-viewer.js';
import '../../lr-multi-split.js';
import '../../../../../../.storybook/pdfjs-worker.js';
import type { LyraHighlight } from '../../../internal/document-anchors.js';
import { storyColor } from '../../../../../../.storybook/theme-contract.js';

const meta: Meta = {
  title: 'DocumentViewer/PageRail',
  component: 'lr-page-rail',
  tags: ['autodocs'],
  parameters: {
    docs: { description: { component: 'A virtualized vertical thumbnail rail for page-addressed documents. Highlight IDs are trimmed, nonempty, and first-wins before per-page heat markers are counted.' } },
  },
};
export default meta;
type Story = StoryObj;

const SAMPLE_PDF_URL = 'fixtures/sample.pdf';
const SAMPLE_PPTX_URL = new URL('../pptx-viewer/fixtures/table-stale-frame.pptx', import.meta.url).href;
const HIGHLIGHTS: LyraHighlight[] = [{ id: 'cite-1', anchor: { kind: 'page', page: 1 }, tone: 'accent' }];

export const Mediated: Story = {
  render: () => html`<lr-page-rail page-count="8" page="3" style="width:96px;"></lr-page-rail>`,
};

export const WiredToPdfViewer: Story = {
  render: () => html`
    <lr-multi-split style="height:320px;">
      <lr-page-rail for="rail-doc" .highlights=${HIGHLIGHTS} style="width:96px;"></lr-page-rail>
      <lr-pdf-viewer id="rail-doc" src=${SAMPLE_PDF_URL} name="sample.pdf" .highlights=${HIGHLIGHTS}></lr-pdf-viewer>
    </lr-multi-split>
  `,
};

export const WiredToPptxViewer: Story = {
  render: () => html`
    <lr-multi-split style="height:320px;">
      <lr-page-rail for="rail-deck" style="width:96px;"></lr-page-rail>
      <lr-pptx-viewer id="rail-deck" src=${SAMPLE_PPTX_URL} name="Table fixture"></lr-pptx-viewer>
    </lr-multi-split>
  `,
};

export const Narrow320: Story = {
  render: () => html`<lr-page-rail style="max-width: 320px;" page-count="6" page="1"></lr-page-rail>`,
};

export const ThemedCurrentPage: Story = {
  name: 'Themed current page (cssprop)',
  parameters: {
    docs: {
      description: {
        story:
          '`--lr-page-rail-current-bg` recolors the thumbnail button for the current `page` without hijacking library-wide `--lr-color-brand-quiet`. Set it on the element or any ancestor — it is not declared on `:host`, so an ancestor value is never shadowed.',
      },
    },
  },
  render: () => html`
    <lr-page-rail
      style="max-width: 320px; --lr-page-rail-current-bg: ${storyColor('warningQuiet')};"
      page-count="6"
      page="2"
    ></lr-page-rail>
  `,
};

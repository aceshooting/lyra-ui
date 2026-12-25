import type { Meta, StoryObj } from '@storybook/web-components-vite';
import { html } from 'lit';
import type { LyraDocxViewer } from '../../lr-docx-viewer.js';
import '../../lr-docx-viewer.js';
import { docExample } from '../../../../test/fixtures/legacy-office-examples.js';
import { MINIMAL_DOCX_BASE64 } from './fixtures/minimal-docx-fixture.js';
import type { LyraHighlight } from '../../../internal/document-anchors.js';

const meta: Meta = {
  title: 'DocxViewer',
  component: 'lr-docx-viewer',
  tags: ['autodocs'],
  parameters: { docs: { description: { component: 'A nonempty host `aria-label` is the sole named semantic owner. With an absent or explicitly empty host label, the loaded shadow document owns the `name`/localized fallback or empty name.' } } },
};

export default meta;
type Story = StoryObj;

const source = `data:application/vnd.openxmlformats-officedocument.wordprocessingml.document;base64,${MINIMAL_DOCX_BASE64}`;
const resolvedHighlights: LyraHighlight[] = [{
  id: 'fixture-purpose',
  label: 'Fixture purpose',
  anchor: { kind: 'text-quote', quote: 'tiny fixture document' },
}];

export const Default: Story = {
  render: () => html`<lr-docx-viewer
    style="max-inline-size: 32rem;"
    src=${source}
    name="fixture.docx"
    @lr-viewer-diagnostic=${(event: CustomEvent) => console.warn('DOCX diagnostic', event.detail)}
  ></lr-docx-viewer>`,
};

export const ResolvedHighlightAction: Story = {
  parameters: {
    docs: {
      description: {
        story: 'DOCX quote painting retains at most 100 resolved entries from a 1,000-entry candidate window. `activeHighlightId` is retained from anywhere in the bounded host snapshot and resolved first, so the active quote remains painted inside both ceilings.',
      },
    },
  },
  render: () => html`
    <lr-docx-viewer
      style="max-inline-size: 32rem;"
      src=${source}
      name="fixture.docx"
      .highlights=${resolvedHighlights}
    ></lr-docx-viewer>
  `,
};

export const NoSourceSet: Story = {
  name: 'src unset — empty state',
  render: () => html`<lr-docx-viewer style="max-inline-size: 32rem;"></lr-docx-viewer>`,
};

export const MaxHeight: Story = {
  render: () => html`<lr-docx-viewer style="max-inline-size: 32rem;" max-height="8rem" src=${source} name="fixture.docx"></lr-docx-viewer>`,
};

export const FailedFetch: Story = {
  render: () => html`<lr-docx-viewer style="max-inline-size: 32rem;" src="https://example.invalid/missing.docx" name="missing.docx"></lr-docx-viewer>`,
};

/** Baseline narrow-allocation coverage with a long document name. */
export const Narrow320: Story = {
  render: () => html`<div style="max-width:320px"><lr-docx-viewer src=${source} name="International quarterly analytical-engine research report.docx"></lr-docx-viewer></div>`,
};

/** `--lr-docx-viewer-table-header-bg` retints a rendered document table's header row
 *  (`th`), independent of the highlight backgrounds. The fixture document loaded elsewhere in this
 *  file has no table, so this story sets the token descriptively; it applies whenever the loaded
 *  document contains a table. */
export const RetintedTableHeaderBackground: Story = {
  render: () => html`<lr-docx-viewer
    style="max-inline-size: 32rem; --lr-docx-viewer-table-header-bg: var(--lr-color-success-quiet);"
    src=${source}
    name="fixture.docx"
  ></lr-docx-viewer>`,
};

export const LocalFile: Story = {
  render: () => html`<label>Select a DOCX file
    <input type="file" accept=".docx" @change=${(event: Event) => {
      const input = event.currentTarget as HTMLInputElement;
      const viewer = input.closest('label')?.nextElementSibling as LyraDocxViewer;
      const file = input.files?.[0];
      viewer.name = file?.name ?? '';
      viewer.data = file ?? null;
    }}>
  </label><lr-docx-viewer></lr-docx-viewer>`,
};

export const BinaryDocument: Story = {
  name: 'Word 97 to 2003 file',
  parameters: { docs: { description: { story: 'A `.doc` file opens in a built-in reader that needs no peer, here with formatted text, a list and an EMF picture.' } } },
  render: () => html`<lr-docx-viewer style="max-inline-size: 32rem;" .data=${docExample()} name="notes.doc"></lr-docx-viewer>`,
};

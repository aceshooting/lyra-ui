import { html } from 'lit';
import '../src/xlsx/editor.js';
import { editorWorkbook, largeWorkbook } from './xlsx-editor-fixtures.js';

export const storyMeta = {
  title: 'Companions/XLSX editor',
  tags: ['!autodocs'],
  parameters: {
    layout: 'fullscreen',
    docs: { description: { component: 'Experimental spreadsheet editing in the browser. Only edited cells change in the file. Formulas are kept and written, never calculated. Saved bytes go to the application; this demonstration does not store them.' } },
  },
};

const container = 'padding:var(--lr-space-l);display:grid;gap:var(--lr-space-m);min-inline-size:0';
const load = workbook => async ({ canvasElement }) => {
  await customElements.whenDefined('lr-xlsx-editor');
  const result = await canvasElement.querySelector('lr-xlsx-editor').open(workbook(), { name: 'example.xlsx' });
  if (!result.ok) throw new Error(`Editor story refused: ${result.code}`);
};
const render = (description, { narrow = false, readOnly = false } = {}) => html`
  <div style=${container}>
    <p>${description}</p>
    <div style=${narrow ? 'inline-size:20rem;max-inline-size:100%;min-inline-size:0' : 'min-inline-size:0'}>
      <lr-xlsx-editor file-actions="open save download" ?read-only=${readOnly}></lr-xlsx-editor>
    </div>
  </div>`;

export const stories = {
  EditCells: {
    render: () => render('Type into a cell, or press Enter or F2 to edit it. Cells of a merged area and of a protected sheet explain why they cannot be edited.'),
    play: load(editorWorkbook),
  },
  LargeSheet: {
    render: () => render('3,000 rows of 60 columns. Only the visible cells are read and rendered.'),
    play: load(largeWorkbook),
  },
  ReadOnly: {
    render: () => render('Cells can be selected and copied, not changed.', { readOnly: true }),
    play: load(editorWorkbook),
  },
  Narrow: {
    render: () => render('In 20rem the frozen column scrolls with the others.', { narrow: true }),
    play: load(editorWorkbook),
  },
  Empty: { render: () => render('Use Open workbook to choose a local file.') },
};

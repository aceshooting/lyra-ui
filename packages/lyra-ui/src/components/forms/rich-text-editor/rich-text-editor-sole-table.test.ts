import { expect, fixture, html } from '@open-wc/testing';
import { sendKeys } from '@web/test-runner-commands';
import type { LyraRichTextEditor } from './rich-text-editor.class.js';
import '../../lr-rich-text-editor.js';

const CELL = '<table><tbody><tr><td><p>Only</p></td></tr></tbody></table>';
const content = (el: LyraRichTextEditor): HTMLElement => el.shadowRoot!.querySelector<HTMLElement>('[part="content"]')!;

async function mounted(value: string): Promise<LyraRichTextEditor> {
  const el = await fixture<LyraRichTextEditor>(html`<lr-rich-text-editor label="Notes" table .value=${value}></lr-rich-text-editor>`);
  expect(await el.editorReady).to.equal(true);
  await el.updateComplete;
  el.focus();
  return el;
}

describe('lr-rich-text-editor whose only block is a table', () => {
  for (const operation of ['delete-table', 'delete-row', 'delete-column'] as const) {
    it(`leaves an editable paragraph after ${operation}`, async () => {
      const el = await mounted(CELL);
      expect(el.applyFormat('table', { operation })).to.equal(true);
      await el.updateComplete;
      expect(content(el).querySelector('table') === null).to.equal(true);
      expect(content(el).querySelectorAll('p').length).to.equal(1);
      expect(el.getText()).to.equal('');
      expect(el.insertContent('Next')).to.equal(true);
      expect(el.getText()).to.equal('Next');
    });
  }

  for (const [header, left] of [['<th colspan="2">Span</th>', 'SpanRight'], ['<th>Short</th>', 'Right']] as const) {
    it(`keeps the other body column when deleting from ${header}`, async () => {
      const el = await mounted(`<table><tbody><tr>${header}</tr><tr><td>Left</td><td>Right</td></tr></tbody></table>`);
      expect(el.applyFormat('table', { operation: 'delete-column' })).to.equal(true);
      expect(content(el).querySelector('table')?.textContent).to.equal(left);
      expect(el.value).to.include('<td><p>Right</p></td>');
    });
  }

  const GROUP = '<th colspan="2">Group</th><th>Third</th>|<td>A</td><td>B</td><td>C</td>';
  const TALL = '<td rowspan="2">Tall</td><td>B</td>|<td>C</td>|<td>D</td><td>E</td>';
  // `|` separates rows; `tabs` moves the caret from the first cell; `*` marks the caret afterwards.
  for (const [operation, tabs, before, after] of [
    ['delete-column', 1, GROUP, '<th colspan="2">*Group</th>|<td>A</td><td>B</td>'],
    ['delete-column', 0, GROUP, '<th>*Group</th><th>Third</th>|<td>B</td><td>C</td>'],
    ['delete-column', 3, GROUP, '<th>Group</th><th>Third</th>|<td>A</td><td>*C</td>'],
    ['add-column-before', 1, GROUP, '<th colspan="2">Group</th><th>*</th><th>Third</th>|<td>A</td><td>B</td><td></td><td>C</td>'],
    ['add-column-after', 2, GROUP, '<th colspan="3">Group</th><th>Third</th>|<td>A</td><td>*</td><td>B</td><td>C</td>'],
    ['add-row-after', 0, GROUP, '<th colspan="2">Group</th><th>Third</th>|<td>*</td><td></td><td></td>|<td>A</td><td>B</td><td>C</td>'],
    ['delete-column', 2, TALL, '<td>Tall</td>|<td>*D</td>'],
    ['delete-column', 0, TALL, '<td>*B</td>|<td>C</td>|<td>E</td>'],
    ['add-column-after', 2, TALL, '<td rowspan="2">Tall</td><td>B</td><td></td>|<td>C</td><td>*</td>|<td>D</td><td>E</td><td></td>'],
    ['delete-row', 0, TALL, '<td>*Tall</td><td>C</td>|<td>D</td><td>E</td>'],
    ['delete-row', 2, TALL, '<td>Tall</td><td>B</td>|<td>D</td><td>*E</td>'],
    ['add-row-after', 1, TALL, '<td rowspan="3">Tall</td><td>B</td>|<td>*</td>|<td>C</td>|<td>D</td><td>E</td>'],
    ['add-row-after', 0, TALL, '<td rowspan="2">Tall</td><td>B</td>|<td>C</td>|<td>*</td><td></td>|<td>D</td><td>E</td>'],
    ['toggle-header-row', 1, TALL, '<th rowspan="2">Tall</th><th>*B</th>|<td>C</td>|<td>D</td><td>E</td>'],
  ] as const) {
    it(`${operation} keeps merged cells aligned: ${before}, cell ${tabs + 1}`, async () => {
      const table = (rows: string): string =>
        `<table><tbody>${rows.split('|').map((row) => `<tr>${row}</tr>`).join('')}</tbody></table>`;
      const el = await mounted(table(before));
      for (let step = 0; step < tabs; step++) await sendKeys({ press: 'Tab' });
      expect(el.applyFormat('table', { operation })).to.equal(true);
      const expected = table(after).replace(/(<t[dh][^>]*>)(.*?)(<\/t[dh]>)/g, '$1<p>$2</p>$3');
      expect(el.value).to.equal(expected.replace('*', ''));
      expect(el.insertContent('*')).to.equal(true);
      expect(content(el).textContent).to.equal(expected.replace(/<[^>]*>/g, ''));
    });
  }

  it('adds a column after the last one and refuses table operations outside a table', async () => {
    const el = await mounted(CELL);
    expect(el.applyFormat('table', { operation: 'add-column-after' })).to.equal(true);
    expect(content(el).querySelectorAll('td').length).to.equal(2);
    el.value = '<p>Plain</p>';
    await el.updateComplete;
    expect(el.applyFormat('table', { operation: 'delete-row' })).to.equal(false);
    expect(el.getText()).to.equal('Plain');
  });

  it('toggles the heading of the first block when everything is selected', async () => {
    const el = await mounted('<p>One</p><p>Two</p>');
    await sendKeys({ press: 'ControlOrMeta+a' });
    expect(el.textBeforeCaret(5), 'a selection has no caret text').to.equal('');
    expect(el.textAfterCaret(5)).to.equal('');
    expect(el.applyFormat('heading', { level: 2 })).to.equal(true);
    expect(content(el).querySelectorAll('h2').length).to.equal(2);
    expect(el.applyFormat('heading', { level: 2 })).to.equal(true);
    expect(content(el).querySelectorAll('h2').length).to.equal(0);
  });
});

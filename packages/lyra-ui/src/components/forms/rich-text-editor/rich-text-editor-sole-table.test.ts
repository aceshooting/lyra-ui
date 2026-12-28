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

  for (const header of ['<th colspan="2">Span</th>', '<th>Short</th>']) {
    it(`keeps the other body column when deleting from ${header}`, async () => {
      const el = await mounted(`<table><tbody><tr>${header}</tr><tr><td>Left</td><td>Right</td></tr></tbody></table>`);
      expect(el.applyFormat('table', { operation: 'delete-column' })).to.equal(true);
      expect(content(el).querySelector('table')?.textContent).to.equal('Right');
      expect(el.value).to.include('<td><p>Right</p></td>');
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

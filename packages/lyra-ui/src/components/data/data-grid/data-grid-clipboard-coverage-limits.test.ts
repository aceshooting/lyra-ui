import { expect } from '@open-wc/testing';
import { DATA_GRID_PASTE_CELL_LIMIT, parseHtmlTable, parseTsv, setPathValue } from './data-grid-clipboard.js';

describe('data-grid clipboard parsing limits and quoting', () => {
  it('keeps text after a closing quote in the same field, as spreadsheets read it', () => {
    expect(parseTsv('"Ada" Lovelace\tmathematician\n"x"y"z"\tq')).to.deep.equal([
      ['Ada Lovelace', 'mathematician'],
      ['xy"z"', 'q'],
    ]);
  });

  it('ignores pasted text past the character limit', () => {
    const text = `${'a'.repeat(999_998)}\tbcdef`;
    const parsed = parseTsv(text);
    expect(parsed).to.have.length(1);
    expect(parsed[0]!.map((field) => field.length)).to.deep.equal([999_998, 1]);
  });

  it('reads nothing from HTML pasted into a document without a window', () => {
    const detached = document.implementation.createHTMLDocument('detached');
    expect(parseHtmlTable('<table><tr><td>a</td></tr></table>', detached)).to.deep.equal([]);
  });

  it('truncates oversized HTML and stops at the pasted cell cap', () => {
    const cells = '<td>1'.repeat(DATA_GRID_PASTE_CELL_LIMIT + 3);
    const html = `<table><tr>${cells}</tr><tr><td>after</td></tr></table>`;
    const parsed = parseHtmlTable(html, document);
    expect(parsed).to.have.length(1);
    expect(parsed[0]!.length).to.equal(DATA_GRID_PASTE_CELL_LIMIT);

    const late = `${' '.repeat(1_000_000)}<table><tr><td>past the limit</td></tr></table>`;
    expect(parseHtmlTable(late, document)).to.deep.equal([]);
  });

  it('copies an array on the edited path instead of mutating it', () => {
    const row = { name: 'Ada', tags: ['math', 'poetry'] };
    const next = setPathValue(row, 'tags.1', 'engines');
    expect(next).to.deep.equal({ name: 'Ada', tags: ['math', 'engines'] });
    expect(Array.isArray(next?.tags)).to.equal(true);
    expect(row.tags).to.deep.equal(['math', 'poetry']);
  });
});

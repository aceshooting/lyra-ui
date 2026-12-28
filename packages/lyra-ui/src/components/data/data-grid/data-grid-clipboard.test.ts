import { expect, fixture, html as template } from '@open-wc/testing';
import { withClipboard } from '../../../../test/clipboard.js';
import '../../lr-data-grid.js';
import type { LyraDataGrid } from '../../lr-data-grid.js';
import {
  DATA_GRID_PASTE_CELL_LIMIT,
  parseHtmlTable,
  parseTsv,
  serializeHtmlTable,
  serializeTsv,
  setPathValue,
} from './data-grid-clipboard.js';

describe('data-grid clipboard helpers', () => {
  it('parses spreadsheet TSV with quoting, CRLF and a trailing terminator', () => {
    expect(parseTsv('a\tb\r\nc\td\r\n')).to.deep.equal([['a', 'b'], ['c', 'd']]);
    expect(parseTsv('"x\ty"\t"line\nbreak"\t"say ""hi"""\n')).to.deep.equal([['x\ty', 'line\nbreak', 'say "hi"']]);
    expect(parseTsv('a\t\tc')).to.deep.equal([['a', '', 'c']]);
    expect(parseTsv('one')).to.deep.equal([['one']]);
    expect(parseTsv('')).to.deep.equal([]);
    expect(parseTsv('a\n\nb')).to.deep.equal([['a'], [''], ['b']]);
  });

  it('stops reading at the pasted cell cap', () => {
    const text = Array.from({ length: DATA_GRID_PASTE_CELL_LIMIT + 5 }, () => 'x').join('\t');
    const parsed = parseTsv(text);
    expect(parsed.length).to.equal(1);
    expect(parsed[0]!.length).to.equal(DATA_GRID_PASTE_CELL_LIMIT);
  });

  it('serializes TSV and an escaped HTML table', () => {
    expect(serializeTsv([['a', 'b\tc'], ['"q"', '']])).to.equal('a\t"b\tc"\r\n"""q"""\t');
    expect(serializeHtmlTable([['<b>&"\'', 'x\ny']])).to.equal(
      '<table><tbody><tr><td>&lt;b&gt;&amp;&quot;&#39;</td><td>x<br>y</td></tr></tbody></table>',
    );
  });

  it('reads the first table of pasted HTML as text only', () => {
    const html = '<meta charset="utf-8"><table><tr><th>H</th><td><b>bold</b><br>next</td></tr>' +
      '<tr><td><img src="x" onerror="window.__pwned = true">v</td><td><table><tr><td>inner</td></tr></table></td></tr></table>';
    expect(parseHtmlTable(html, document)).to.deep.equal([['H', 'bold\nnext'], ['v', 'inner']]);
    expect((window as unknown as { __pwned?: boolean }).__pwned).to.equal(undefined);
    expect(parseHtmlTable('<p>no table</p>', document)).to.deep.equal([]);
  });

  it('writes a dot path immutably, keeping prototypes, and refuses prototype segments', () => {
    class Person { constructor(public name: string, public address: { city: string }) {} }
    const source = new Person('Ada', { city: 'London' });
    const next = setPathValue(source, 'address.city', 'Paris')!;
    expect(next).to.be.instanceOf(Person);
    expect(next.address.city).to.equal('Paris');
    expect(source.address.city).to.equal('London');
    expect(next.name).to.equal('Ada');
    const created = setPathValue({ a: 1 } as Record<string, unknown>, 'b.c', 2)!;
    expect(created).to.deep.equal({ a: 1, b: { c: 2 } });
    expect(setPathValue({}, '__proto__.polluted', 1)).to.equal(undefined);
    expect(setPathValue({}, 'a.constructor', 1)).to.equal(undefined);
    expect(setPathValue({}, '', 1)).to.equal(undefined);
    expect(({} as Record<string, unknown>)['polluted']).to.equal(undefined);
  });
});

it('copies nothing while the whole selection is on other server pages', async () => {
  const written: string[] = [];
  const grid = await fixture<LyraDataGrid<{ id: number }>>(template`<lr-data-grid label="Pages" server row-key="id" selectable
    .columns=${[{ field: 'id' }]} .data=${[{ id: 1 }, { id: 2 }]} .selectedKeys=${[77]}></lr-data-grid>`);
  await withClipboard({ writeText: async (text: string) => { written.push(text); } }, async () => {
    expect(grid.copySelectedRows()).to.equal(0);
    expect(written).to.deep.equal([]);
    grid.selectedKeys = [77, 2];
    expect(grid.copySelectedRows({ includeHeaders: false })).to.equal(1);
    grid.selectedKeys = [];
    expect(grid.copySelectedRows({ includeHeaders: false })).to.equal(2);
  });
});

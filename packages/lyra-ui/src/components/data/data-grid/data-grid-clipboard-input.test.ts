import { expect } from '@open-wc/testing';
import { parseHtmlTable, setPathValue } from './data-grid-clipboard.js';

it('reads only the cells of a pasted table row', () => {
  expect(parseHtmlTable('<table><tr><script></script><th>A</th><td>1<br>2</td></tr><tr><td>B</td></tr></table>', document))
    .to.deep.equal([['A', '1\n2'], ['B']]);
});

it('pastes nothing when the document cannot parse markup', () => {
  const parser = class { parseFromString(): never { throw new Error('parsing is disabled'); } };
  expect(parseHtmlTable('<table><tr><td>A</td></tr></table>', { defaultView: { DOMParser: parser } } as unknown as Document)).to.deep.equal([]);
});

it('writes a path only into rows that are objects', () => {
  expect([null, 'row', 3].map(row => setPathValue<unknown>(row, 'a.b', 1))).to.deep.equal([undefined, undefined, undefined]);
  expect(setPathValue({ a: { c: 2 } }, 'a.b', 1)).to.deep.equal({ a: { b: 1, c: 2 } });
});

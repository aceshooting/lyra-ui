import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import { twoFrames } from '../../../../test/frames.js';
import '../../lr-virtual-list.js';
import type { LyraVirtualList, LyraVirtualListIndexedSource } from './virtual-list.class.js';

type Row = { id: string };
type List = LyraVirtualList<Row>;

const rowsOf = (names: string): Row[] => [...names].map((id) => ({ id }));
/** The same objects each time, so that the list sees rows added at the end. */
const same = rowsOf('ABCD');
const indexed = (rows: Row[]): LyraVirtualListIndexedSource<Row> => ({
  count: rows.length,
  itemAt: (index) => rows[index]!,
  keyAt: (index) => rows[index]!.id,
  indexOfKey: (key) => rows.findIndex(({ id }) => id === key),
});
const answers = (list: List): number[] => [
  ...Array.from({ length: 9 }, (_, index) => list.offsetForIndex(index)),
  ...[0, 90, 170, 300, Infinity].map((px) => list.indexAtOffset(px)),
];

/** Rows of 80 pixels, which is not the estimate, in a list 400 pixels wide. */
const make = async (props: Partial<List>): Promise<List> => {
  const list = await fixture<List>(html`<lr-virtual-list aria-label="Rows"
    style="inline-size:400px;--lr-virtual-list-height:600px"></lr-virtual-list>`);
  Object.assign(list, {
    keyFunction: (row: Row) => row.id,
    renderItem: (row: Row) => html`<input aria-label=${row.id} style="display:block;block-size:80px;box-sizing:border-box;margin:0">`,
    items: same.slice(0, 3),
    ...props,
  });
  await list.updateComplete;
  if ((props.rowHeight ?? 'auto') === 'auto' && !props.columns) {
    await waitUntil(() => list.offsetForIndex(3) >= 240, 'the rows are measured');
  }
  await twoFrames();
  await list.updateComplete;
  return list;
};
const gallery: Partial<List> = { columns: 2, items: rowsOf('ABCDEF') };
const fixed: Partial<List> = { rowHeight: 40 };
const group = (startIndex: number) => [{ key: 'next', startIndex }];

describe('virtual list: offsets before the render', () => {
  const inPlace = rowsOf('ABC');
  const source = { ...indexed(inPlace), get count() { return inPlace.length; } };
  for (const [name, props, change] of [
    ['more rows', {}, { items: rowsOf('ABCDEF') }],
    ['more rows of a fixed height', fixed, { items: rowsOf('ABCDEF') }],
    ['rows in front', {}, { items: rowsOf('XYABC') }],
    ['no rows', {}, { items: [] }],
    ['other keys', {}, { keyFunction: (row: Row) => `new ${row.id}` }],
    ['a fixed height', {}, { rowHeight: 40 }],
    ['groups', fixed, { groups: group(1) }],
    ['groups of measured rows', {}, { groups: group(1) }],
    ['another indexed source', { source: indexed(rowsOf('ABC')) }, { source: indexed(rowsOf('XABC')) }],
    ['columns', {}, { columns: 2 }],
    ['a cell ratio', gallery, { items: rowsOf('ABCDEFGH'), cellAspectRatio: 2 }],
    ['a gap', gallery, { cellGap: 20 }],
    ['a cell width', { ...gallery, columns: 'auto' }, { minCellWidth: 90 }],
    ['table rows', gallery, { itemRole: 'row' }],
  ] as [string, Partial<List>, Partial<List>][]) {
    it(`answers for ${name}`, async () => {
      const list = await make(props);
      const former = answers(list);
      Object.assign(list, change);
      const early = answers(list);
      expect(early).to.not.deep.equal(former);
      await list.updateComplete;
      expect(early).to.deep.equal(answers(list));
    });
  }

  it('answers for a source that has changed in place', async () => {
    const list = await make({ source });
    inPlace.push({ id: 'D' });
    list.requestUpdate();
    expect(list.offsetForIndex(4)).to.equal(288);
    await list.updateComplete;
    expect(list.offsetForIndex(4)).to.equal(288);
  });

  it('answers before the first render', () => {
    const list = document.createElement('lr-virtual-list') as List;
    Object.assign(list, { rowHeight: 40, items: rowsOf('ABC') });
    expect([list.offsetForIndex(3), list.indexAtOffset(50)]).to.deep.equal([120, 1]);
  });

  for (const [name, props, first, second] of [
    ['rows that come back', {}, { items: same.slice(0, 1) }, { items: same.slice(0, 3) }],
    ['groups that get their row later', fixed, { groups: group(2), items: same.slice(0, 2) }, { items: same }],
    ['columns that go again', {}, { columns: 2 }, { items: same, columns: 1 }],
  ] as [string, Partial<List>, Partial<List>, Partial<List>][]) {
    it(`renders the same after a question between two assignments: ${name}`, async () => {
      const results: unknown[] = [];
      for (const ask of [false, true]) {
        const list = await make(props);
        const input = list.shadowRoot!.querySelector('input')!;
        input.value = 'typed';
        Object.assign(list, first);
        if (ask) answers(list);
        Object.assign(list, second);
        await list.updateComplete;
        const rendered = answers(list);
        await twoFrames();
        await list.updateComplete;
        results.push([rendered, answers(list), list.shadowRoot!.querySelector('input')!.value]);
      }
      expect(results[1]).to.deep.equal(results[0]);
    });
  }

  it('reads the keys once for many questions, and not at all without new data', async () => {
    let calls = 0;
    const list = await make({ keyFunction: (row) => { calls += 1; return row.id; } });
    calls = 0;
    answers(list);
    expect(calls).to.equal(0);
    list.items = rowsOf('ABCDEFGH');
    answers(list);
    answers(list);
    expect(calls).to.equal(8);
  });
});

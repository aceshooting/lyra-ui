import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import { twoFrames } from '../../../../test/frames.js';
import { setReducedMotion } from '../../../../test/wtr-media.js';
import '../../lr-virtual-list.js';
import type { LyraVirtualList, LyraVirtualListIndexedSource } from './virtual-list.class.js';

interface Row { id: string; height: number }
type List = LyraVirtualList<Row>;
type Change = (rows: Row[]) => Row[];

const HEIGHTS = [30, 70, 45];
const rowsOf = (prefix: string, count: number): Row[] =>
  Array.from({ length: count }, (_, index) => ({ id: `${prefix}${index}`, height: HEIGHTS[index % 3]! }));
const indexed = (rows: Row[]): LyraVirtualListIndexedSource<Row> => ({
  count: rows.length,
  itemAt: index => rows[index]!,
  keyAt: index => rows[index]!.id,
  indexOfKey: key => rows.findIndex(({ id }) => id === key),
});
const show = (list: List, rows: Row[], source: string): void => {
  if (source === 'indexed') list.source = indexed(rows);
  else list.items = rows;
};
const settle = async (list: List): Promise<void> => {
  for (let i = 0; i < 4; i++) {
    await list.updateComplete;
    await twoFrames();
  }
};
const make = async (rows: Row[], source: string, height: string, options: { keep?: boolean; keyed?: boolean } = {}): Promise<List> => {
  const { keep = true, keyed = true } = options;
  const list = await fixture<List>(html`<lr-virtual-list aria-label="Rows" ?keep-position=${keep}
    row-height=${height} style="--lr-virtual-list-height:200px"
    .keyFunction=${keyed && source !== 'indexed' ? (row: unknown) => (row as Row).id : undefined}
    .renderItem=${(row: unknown) => html`<div data-id=${(row as Row).id}
      style="block-size:${height === 'auto' ? (row as Row).height : 40}px">${(row as Row).id}</div>`}></lr-virtual-list>`);
  show(list, rows, source);
  await settle(list);
  return list;
};
/** The rows in view with their distance from the top of the view. */
const inView = (list: List): Map<string, number> => {
  const view = list.scrollContainer!.getBoundingClientRect();
  return new Map([...list.shadowRoot!.querySelectorAll<HTMLElement>('[data-id]')]
    .map(row => [row.dataset['id']!, row.getBoundingClientRect()] as const)
    .filter(([, box]) => box.bottom > view.top + 1 && box.top < view.bottom - 1)
    .sort(([, a], [, b]) => a.top - b.top)
    .map(([id, box]) => [id, box.top - view.top]));
};
const scrollTo = async (list: List, top: number): Promise<void> => {
  list.scrollContainer!.scrollTop = top;
  await settle(list);
};

const CHANGES: [string, Change][] = [
  ['rows in front', rows => [...rowsOf('new', 7), ...rows]],
  ['rows removed in front', rows => rows.slice(3)],
  ['rows in front and at the end', rows => [...rowsOf('new', 2), ...rows, ...rowsOf('end', 9)]],
];

describe('virtual list: keep-position', () => {
  for (const source of ['items', 'indexed']) {
    for (const height of ['40', 'auto']) {
      it(`keeps the rows in view, ${source} ${height}`, async function () {
        this.timeout(20_000);
        for (const [name, change] of CHANGES) {
          for (const place of ['start', 'middle', 'end']) {
            if (place === 'start' && name === 'rows removed in front') continue;
            const rows = rowsOf('r', 60);
            const list = await make(rows, source, height);
            await scrollTo(list, place === 'start' ? 0 : place === 'middle' ? 905 : 100_000);
            const [first, top] = [...inView(list)][0]!;
            show(list, change(rows), source);
            await settle(list);
            expect(inView(list).get(first), `${name}, ${place}: ${first}`).to.be.closeTo(top, 1.5);
            list.remove();
          }
        }
      });
    }

    it(`keeps a tall row whose start is far above the view, ${source}`, async () => {
      for (const [name, change] of [
        ['rows in front', rows => [...rowsOf('new', 5), ...rows]], ['rows removed in front', rows => rows.slice(3)],
      ] as [string, Change][]) {
        for (const tall of [5, 19]) {
          const rows = rowsOf('r', 20).map((row, index) => index === tall ? { ...row, height: 900 } : row);
          const list = await make(rows, source, 'auto');
          // The first time ends at the estimated heights.
          for (let i = 0; i < 3; i++) await scrollTo(list, 100_000);
          if (tall === 5) await scrollTo(list, list.offsetForIndex(5) + 400);
          const [first, top] = [...inView(list)][0]!;
          expect([first, top < -48]).to.deep.equal([`r${tall}`, true]);
          show(list, change(rows), source);
          await settle(list);
          expect(inView(list).get(first), `${name}, r${tall}`).to.be.closeTo(top, 1);
          list.remove();
        }
      }
    });

    it(`keeps the next row when the first one in view is replaced, ${source}`, async () => {
      const rows = rowsOf('r', 60);
      const list = await make(rows, source, '40');
      await scrollTo(list, 810);
      const [[first], [second, top]] = [...inView(list)] as [[string, number], [string, number]];
      show(list, [...rowsOf('new', 4), ...rows.map(row => row.id === first ? { ...row, id: 'other' } : row)], source);
      await settle(list);
      expect(inView(list).get(second)).to.be.closeTo(top, 1.5);
    });

    it(`takes several changes, in one task and one after the other, ${source}`, async () => {
      let rows = rowsOf('r', 60);
      const list = await make(rows, source, 'auto');
      await scrollTo(list, 700);
      const [first, top] = [...inView(list)][0]!;
      for (const [index, wait] of [false, false, true, true].entries()) {
        rows = [...rowsOf(`n${index}-`, 3), ...rows];
        show(list, rows, source);
        if (wait) await list.updateComplete;
      }
      await settle(list);
      expect(inView(list).get(first)).to.be.closeTo(top, 1.5);
    });

    it(`lets a running jump go on to its own row, ${source}`, async () => {
      const rows = rowsOf('r', 200);
      for (const [behavior, height] of [['smooth', 'auto'], ['instant', 'auto'], ['smooth', '40'], ['instant', '40']] as const) {
        const list = await make(rows, source, height);
        list.scrollToIndex(120, { align: 'start', behavior });
        show(list, [...rowsOf('new', 5), ...rows], source);
        await settle(list);
        expect(inView(list).get('r120'), `${behavior} ${height}`).to.be.closeTo(0, 1.5);
        list.remove();
      }
    });
  }

  for (const source of ['items', 'indexed']) {
    it(`keeps the row of an instant jump that is not drawn yet, unless the reader scrolls on, ${source}`, async () => {
      const rows = rowsOf('r', 200);
      try {
        for (const [motion, behavior, by, expected] of [
          ['no-preference', 'instant', 0, 'r120'], ['reduce', 'smooth', 0, 'r120'], ['no-preference', 'instant', 80, 'r122'],
        ] as const) {
          await setReducedMotion(motion);
          const list = await make(rows, source, '40');
          list.scrollToIndex(120, { align: 'start', behavior });
          list.scrollContainer!.scrollTop += by;
          show(list, [...rowsOf('new', 5), ...rows], source);
          await settle(list);
          expect(inView(list).get(expected), `${motion} ${by}`).to.be.closeTo(0, 1.5);
          list.remove();
        }
      } finally {
        await setReducedMotion('no-preference');
      }
    });
  }

  it('keeps the rows in view below what stands before the list in an outer scroller', async () => {
    const rows = rowsOf('r', 60);
    for (const [anchoring, start, change, kept, scrolled] of [
      ['none', 100, (all: Row[]) => all.slice(1), 'r1', 60],
      ['none', 0, (all: Row[]) => [...rowsOf('new', 2), ...all], 'r0', 80],
      ['auto', 0, (all: Row[]) => [...rowsOf('new', 2), ...all], 'r0', 80],
    ] as const) {
      const outer = await fixture<HTMLElement>(html`<div style="block-size:240px;overflow:auto;overflow-anchor:${anchoring}">
        <div style="block-size:100px"></div></div>`);
      const list = await make(rows, 'items', '40');
      list.scrollElement = outer;
      outer.append(list);
      await settle(list);
      outer.scrollTop = start;
      await settle(list);
      const place = (): number => list.shadowRoot!.querySelector(`[data-id="${kept}"]`)!.getBoundingClientRect().top;
      const before = place();
      show(list, change(rows), 'items');
      await settle(list);
      expect(place(), `${anchoring}, from ${start}`).to.be.closeTo(before, 1.5);
      expect(outer.scrollTop, `${anchoring}, from ${start}`).to.be.closeTo(scrolled, 1.5);
      outer.remove();
    }
  });

  it('does not hold on to a row of which only the gap after it is in view', async () => {
    const rows = rowsOf('r', 60);
    const list = await make(rows, 'items', '40');
    Object.assign(list, { columns: 2, cellGap: 20, overscan: 4 });
    await settle(list);
    await scrollTo(list, 45);
    const [first, top] = [...inView(list)][0]!;
    expect(first).to.equal('r2');
    show(list, [...rows.slice(0, 2), ...rowsOf('new', 2), ...rows.slice(2)], 'items');
    await settle(list);
    expect(inView(list).get('r2')).to.be.closeTo(top, 1.5);
  });

  it('keeps a grid row that stood right behind the new end of the list', async () => {
    const rows = rowsOf('r', 60);
    const list = await make(rows, 'items', '40');
    Object.assign(list, { columns: 2, cellGap: 20 });
    await settle(list);
    await scrollTo(list, 1565);
    const [first, top] = [...inView(list)][0]!;
    expect(first).to.equal('r52');
    show(list, rows.slice(8), 'items');
    await settle(list);
    expect(inView(list).get(first)).to.be.closeTo(top, 1);
  });

  for (const [height, before] of [['auto', false], ['40', false], ['40', true]] as const) {
    it(`lets a smooth jump go on when its indexed source changes in place, ${height}${before ? ', after another jump' : ''}`, async () => {
      const rows = rowsOf('r', 200);
      const source = { ...indexed(rows), get count() { return rows.length; } };
      const list = await make([], 'indexed', height);
      list.source = source;
      await settle(list);
      if (before) list.scrollToIndex(60, { align: 'start', behavior: 'smooth' });
      list.scrollToIndex(120, { align: 'start', behavior: 'smooth' });
      rows.unshift(...rowsOf('new', 5));
      list.requestUpdate();
      // wait-reason: the smooth scroll of the browser has to end
      await waitUntil(() => Math.abs(inView(list).get('r120') ?? 99) <= 1.5, 'r120 is at the top', { timeout: 4000 });
      await settle(list);
      expect(inView(list).get('r120')).to.be.closeTo(0, 1.5);
    });
  }

  it('changes nothing when it is unset, or without keys', async () => {
    for (const options of [{ keep: false }, { keyed: false }]) {
      const rows = rowsOf('r', 60);
      const list = await make(rows, 'items', '40', options);
      await scrollTo(list, 800);
      list.items = [...rowsOf('new', 2), ...rows];
      await settle(list);
      expect(list.scrollContainer!.scrollTop, JSON.stringify(options)).to.equal(800);
      expect([...inView(list).keys()][0]).to.equal('r18');
    }
    expect(document.createElement('lr-virtual-list').keepPosition).to.equal(false);
  });

  it('has no accessibility violations after a change', async () => {
    const rows = rowsOf('r', 60);
    const list = await make(rows, 'items', '40');
    list.items = [...rowsOf('new', 2), ...rows];
    await settle(list);
    await expect(list).to.be.accessible();
  });
});

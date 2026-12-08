import { fixture, expect, html, waitUntil } from '@open-wc/testing';
import '../../lr-table.js';
import type { LyraTable, TableColumn } from '../../lr-table.js';
import { setForcedColors } from '../../../../test/wtr-media.js';
import { installTableTestHooks } from '../../../../test/table.js';
installTableTestHooks();

interface R { id: string; name: string; n: number | null | undefined }
const data: R[] = [
  { id: 'a', name: 'sonnet', n: 1355 },
  { id: 'b', name: 'opus', n: 476 },
  { id: 'c', name: 'haiku', n: 37 },
  { id: 'd', name: 'fable', n: 30 },
  { id: 'e', name: 'tiny', n: 1 },
];
const cols = (extra: Partial<TableColumn<R>> = {}): TableColumn<R>[] => [
  { key: 'name', label: 'Model', cell: (r) => r.name },
  { key: 'n', label: 'Requests', align: 'end', barValue: (r) => r.n, cell: (r) => `${r.n}`, ...extra },
];
const make = async (rows: R[] = data, columns = cols(), dir?: string) => {
  const el = await fixture<LyraTable<R>>(html`<lr-table dir=${dir ?? 'ltr'} style="inline-size: 30rem" aria-label="Models" .columns=${columns} .rows=${rows} .rowKey=${(r: R) => r.id}></lr-table>`);
  await el.updateComplete;
  return el;
};
const tracks = (el: LyraTable<R>) => [...el.shadowRoot!.querySelectorAll<HTMLElement>('[part="bar"]')];
const fills = (el: LyraTable<R>) => [...el.shadowRoot!.querySelectorAll<HTMLElement>('[part="bar-fill"]')];

describe('lr-table barValue column', () => {
  it('sizes each bar by its share of the column maximum', async () => {
    const el = await make();
    const t = tracks(el);
    const f = fills(el);
    expect(f.length).to.equal(5);
    const ratios = f.map((x, i) => x.getBoundingClientRect().width / t[i]!.getBoundingClientRect().width);
    expect(ratios[0]).to.be.closeTo(1, 0.03);
    expect(ratios[1]).to.be.closeTo(476 / 1355, 0.03);
    expect(ratios[4]).to.be.closeTo(1 / 1355, 0.03);
  });

  it('keeps the number as the cell text and hides the bar from assistive technology', async () => {
    const el = await make();
    const cell = el.shadowRoot!.querySelector<HTMLElement>('td[data-col-key="n"]')!;
    expect(cell.textContent!.trim()).to.equal('1355');
    expect(el.shadowRoot!.querySelector('[part="bar"]')!.getAttribute('aria-hidden')).to.equal('true');
    await expect(el).to.be.accessible();
  });

  it('renders no bar for a null or undefined value', async () => {
    const el = await make([{ id: 'a', name: 'x', n: 5 }, { id: 'b', name: 'y', n: null }, { id: 'c', name: 'z', n: undefined }]);
    expect(tracks(el).length).to.equal(1);
  });

  it('puts the number first in the reading direction and mirrors under rtl', async () => {
    const ltr = await make();
    const lf = fills(ltr)[1]!.getBoundingClientRect();
    const lt = tracks(ltr)[1]!.getBoundingClientRect();
    expect(lf.left).to.be.closeTo(lt.left, 1);
    const rtl = await make(data, cols(), 'rtl');
    const rf = fills(rtl)[1]!.getBoundingClientRect();
    const rt = tracks(rtl)[1]!.getBoundingClientRect();
    expect(rf.right).to.be.closeTo(rt.right, 1);
  });

  it('honours the colour, thickness and radius tokens', async () => {
    const el = await make();
    el.style.setProperty('--lr-table-bar-color', 'rgb(1, 2, 3)');
    el.style.setProperty('--lr-table-bar-track-color', 'rgb(4, 5, 6)');
    el.style.setProperty('--lr-table-bar-thickness', '10px');
    el.style.setProperty('--lr-table-bar-radius', '2px');
    const fill = getComputedStyle(fills(el)[0]!);
    const track = getComputedStyle(tracks(el)[0]!);
    expect([fill.backgroundColor, track.backgroundColor, track.height, track.borderTopLeftRadius]).to.deep.equal(
      ['rgb(1, 2, 3)', 'rgb(4, 5, 6)', '10px', '2px']);
  });

  it('updates when the rows change and keeps sorting by the column value', async () => {
    const el = await make();
    el.rows = [{ id: 'a', name: 'sonnet', n: 100 }, { id: 'b', name: 'opus', n: 50 }];
    await el.updateComplete;
    const ratio = (i: number) => fills(el)[i]!.getBoundingClientRect().width / tracks(el)[i]!.getBoundingClientRect().width;
    await waitUntil(() => fills(el).length === 2);
    expect(ratio(0)).to.be.closeTo(1, 0.03);
    expect(ratio(1)).to.be.closeTo(0.5, 0.03);
  });

  it('leaves the heatValue tint on the same cell', async () => {
    const el = await make(data, cols({ heatValue: (r) => r.n }));
    const cell = el.shadowRoot!.querySelector<HTMLElement>('td[data-col-key="n"]')!;
    expect(cell.hasAttribute('data-heat')).to.equal(true);
    expect(cell.querySelector('[part="bar"]')).to.not.equal(null);
  });

  it('drops only the bar of a row whose barValue accessor throws, still scaling the others', async () => {
    const el = await make(data, cols({
      barValue: (r) => {
        if (r.id === 'b') throw new Error('bad row');
        return r.n;
      },
    }));
    const cells = [...el.shadowRoot!.querySelectorAll<HTMLElement>('td[data-col-key="n"]')];
    expect(cells.map((cell) => cell.querySelector('[part="bar"]') !== null)).to.deep.equal([true, false, true, true, true]);
    expect(cells[1]!.textContent!.trim(), 'the throwing row still renders its cell').to.equal('476');
    const t = tracks(el);
    expect(fills(el)[0]!.getBoundingClientRect().width / t[0]!.getBoundingClientRect().width).to.be.closeTo(1, 0.03);
  });

  it('renders empty bars for a column with no positive value instead of dividing by zero', async () => {
    const el = await make([{ id: 'a', name: 'x', n: 0 }, { id: 'b', name: 'y', n: -5 }]);
    expect(tracks(el)).to.have.lengthOf(2);
    expect(fills(el).map((fill) => fill.style.getPropertyValue('--_lr-table-bar-share'))).to.deep.equal(['0.00%', '0.00%']);
    expect(fills(el).map((fill) => fill.getBoundingClientRect().width)).to.deep.equal([0, 0]);
  });

  it('stays visible under forced colors', async () => {
    await setForcedColors('active');
    try {
      const el = await make();
      if (!matchMedia('(forced-colors: active)').matches) return;
      const fill = getComputedStyle(fills(el)[0]!);
      expect(fill.borderTopWidth).to.not.equal('0px');
      expect(fill.backgroundColor).to.not.equal('rgba(0, 0, 0, 0)');
      // A zero or negative value keeps an empty track: no forced edge paints a stub fill.
      const empty = await make([{ id: 'a', name: 'x', n: 0 }, { id: 'b', name: 'y', n: -5 }, { id: 'c', name: 'z', n: 4 }]);
      expect(fills(empty).map((node) => Math.round(node.getBoundingClientRect().width) > 0)).to.deep.equal([false, false, true]);
    } finally {
      await setForcedColors('none');
    }
  });
});

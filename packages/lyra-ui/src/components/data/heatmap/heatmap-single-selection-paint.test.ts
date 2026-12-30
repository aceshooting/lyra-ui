import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import { twoFrames } from '../../../../test/frames.js';
import { LATE_FAMILY, SWAP_LETTERS, addLateFont, fontListenersLeft, swapFonts } from '../../../../test/late-font.js';
import type { HeatmapSelectedCell, LyraHeatmap } from '../../lr-heatmap.js';
import '../../../translations/fr.js';
import '../../lr-heatmap.js';

const SIZE = 24;
const matrix = (offset = 0): LyraHeatmap['data'] => ({
  kind: 'matrix',
  rowLabels: Array.from({ length: SIZE }, (_, row) => `Row ${row}`),
  colLabels: Array.from({ length: SIZE }, (_, col) => `C${col}`),
  values: Array.from({ length: SIZE }, (_, row) => Array.from({ length: SIZE }, (_, col) => (row * 7 + col * 3 + offset) % 11)),
});
const date = (day: number) => new Date(Date.UTC(2026, 0, 1 + day)).toISOString().slice(0, 10);
const calendar: LyraHeatmap['data'] = {
  kind: 'calendar', days: Array.from({ length: 200 }, (_, day) => ({ date: date(day), value: day % 9 })),
};
const at = (row: number, col: number): HeatmapSelectedCell => ({ row, col });
const on = (day: number): HeatmapSelectedCell => ({ date: date(day) });

async function mount(properties: Partial<LyraHeatmap> = {}) {
  const el = await fixture<LyraHeatmap>(html`<lr-heatmap style="inline-size: 700px" cell-size="18" .data=${properties.data ?? matrix()}></lr-heatmap>`);
  Object.assign(el, properties);
  await el.updateComplete;
  await waitUntil(() => (el.matrixGeometry ?? el.calendarGeometry) !== undefined, 'the heatmap is painted');
  await twoFrames();
  await twoFrames();
  const canvas = el.shadowRoot!.querySelector<HTMLCanvasElement>('[part="canvas"]')!;
  const painter = el['painter'] as unknown as Record<'paintMatrixCell' | 'paintCalendarCell', (...args: unknown[]) => void>;
  let cells = 0;
  for (const name of ['paintMatrixCell', 'paintCalendarCell'] as const) {
    const paint = painter[name].bind(painter);
    painter[name] = (...args) => { cells += 1; paint(...args); };
  }
  const pixels = () => canvas.getContext('2d')!.getImageData(0, 0, canvas.width, canvas.height).data;
  return {
    el, canvas,
    cells: () => { const count = cells; cells = 0; return count; },
    differs() {
      const before = pixels();
      el['draw']();
      const after = pixels();
      expect(before.length).to.equal(after.length);
      let count = 0;
      for (let i = 0; i < before.length; i += 4) {
        if (before[i] !== after[i] || before[i + 1] !== after[i + 1] || before[i + 2] !== after[i + 2] || before[i + 3] !== after[i + 3]) count += 1;
      }
      return count;
    },
  };
}

const steps = [at(4, 4), at(4, 5), at(0, 0), at(SIZE - 1, SIZE - 1), at(99, 0), at(6, 6), null, at(4, 5)];
const layouts: readonly [string, Partial<LyraHeatmap>, readonly (HeatmapSelectedCell | null)[]][] = [
  ['matrix', {}, steps],
  ['small cells', { cellSize: 6 }, steps],
  ['low rows', { rowHeight: 10 }, steps],
  ['frozen labels and marks', { stickyLabels: 'both', annotations: [{ row: 4, col: 5, label: 'Peak' }] }, steps],
  ['calendar', { data: calendar }, [on(20), on(21), on(0), on(199), on(999), on(27), null, on(20)]],
];
for (const [name, properties, selections] of layouts) {
  it(`paints only around the old and the new single selection (${name})`, async () => {
    const { el, cells, differs } = await mount(properties);
    for (const selected of selections) {
      cells();
      el.selectedCell = selected;
      await el.updateComplete;
      const label = JSON.stringify(selected);
      expect(cells(), `cells for ${label}`).to.be.lessThan(130);
      expect(differs(), `pixels for ${label}`).to.equal(0);
    }
  });
}

it('finds the painted selection again after its object was changed in place', async () => {
  const { el, differs } = await mount();
  const selected = { row: 4, col: 4 };
  el.selectedCell = selected;
  await el.updateComplete;
  selected.col = 12;
  el.requestUpdate();
  await el.updateComplete;
  el.selectedCell = { row: 8, col: 8 };
  await el.updateComplete;
  expect(differs()).to.equal(0);
});

const changes: readonly [string, (el: LyraHeatmap) => void][] = [
  ['theme', el => { el.style.setProperty('--lr-heatmap-selected-color', 'rgb(200, 10, 30)'); }],
  ['theme, not reported to it', el => { el['painter'].paintedTheme = 'other'; }],
  ['size', el => { el.cellSize = 14; }],
  ['data', el => { el.data = matrix(4); }],
  ['language', el => { el.locale = 'fr'; }],
  ['kind of selection', el => { el.multiple = true; }],
  // The colours come from the caller, who may colour the row of the selection.
  ['caller colours', el => { el.cellColor = pos => 'row' in pos && pos.row === el.selectedCell?.row ? 'rgb(1, 90, 200)' : undefined; }],
];
for (const [name, change] of changes) {
  it(`paints every cell when the selection comes with a change of the ${name}`, async () => {
    const { el, cells, differs } = await mount({ selectedCell: at(4, 4) });
    cells();
    change(el);
    el.selectedCell = at(9, 9);
    await el.updateComplete;
    // A theme change draws in the next frame.
    if (name === 'theme') await twoFrames();
    expect(cells()).to.be.at.least(SIZE * SIZE);
    expect(differs()).to.equal(0);
    if (name !== 'caller colours') return;
    cells();
    el.selectedCell = at(2, 2);
    await el.updateComplete;
    expect(cells()).to.be.at.least(SIZE * SIZE);
  });
}

for (const silent of [false, true]) {
  it(`paints every cell and label with a font that arrives late (${silent ? 'loaded before it is added' : 'loaded afterwards'})`, async () => {
    const data = { ...matrix(), rowLabels: Array.from({ length: SIZE }, () => 'ب'.repeat(14)) } as LyraHeatmap['data'];
    const { el, canvas, cells, differs } = await mount({ data, selectedCell: at(4, 4) });
    el.style.setProperty('--lr-heatmap-label-font', `12px '${LATE_FAMILY}', sans-serif`);
    await twoFrames();
    await twoFrames();
    const before = canvas.toDataURL();
    cells();
    const removeFont = await addLateFont(silent);
    try {
      if (!silent) {
        await twoFrames();
        await twoFrames();
        expect(cells(), 'painted without a selection').to.be.at.least(SIZE * SIZE);
        expect(canvas.toDataURL() === before, 'the font shows').to.equal(false);
      }
      el.selectedCell = at(9, 9);
      await el.updateComplete;
      if (silent) expect(cells()).to.be.at.least(SIZE * SIZE);
      expect(differs()).to.equal(0);
      cells();
      el.selectedCell = at(2, 2);
      await el.updateComplete;
      expect(cells()).to.be.lessThan(130);
      expect(differs()).to.equal(0);
    } finally {
      removeFont();
    }
  });
}

for (const selected of [false, true]) {
  it(`paints everything on a restored canvas context${selected ? ', also together with a selection' : ''}`, async () => {
    const { el, canvas, cells, differs } = await mount({ selectedCell: at(4, 4), stickyLabels: 'both' });
    cells();
    for (const each of el.shadowRoot!.querySelectorAll('canvas')) {
      each.getContext('2d')!.clearRect(0, 0, each.width, each.height);
      each.dispatchEvent(new Event('contextrestored'));
    }
    if (selected) {
      el.selectedCell = at(9, 9);
      await el.updateComplete;
    } else await twoFrames();
    expect(cells()).to.be.at.least(SIZE * SIZE);
    expect(canvas.getContext('2d')!.getImageData(0, 0, canvas.width, canvas.height).data.some(value => value > 0)).to.equal(true);
    expect(differs()).to.equal(0);
  });
}

for (const keepLast of [false, true]) {
  it(`paints every cell and label after two loaded fonts are exchanged${keepLast ? ' before a later font' : ''}`, async () => {
    const { swap, remove } = await swapFonts();
    try {
      const data = { ...matrix(), rowLabels: Array.from({ length: SIZE }, () => SWAP_LETTERS) } as LyraHeatmap['data'];
      const { el, canvas, cells, differs } = await mount({ data, selectedCell: at(4, 4) });
      el.style.setProperty('--lr-heatmap-label-font', `12px '${LATE_FAMILY}', sans-serif`);
      await twoFrames();
      await twoFrames();
      const before = canvas.toDataURL();
      cells();
      swap(keepLast);
      el.selectedCell = at(9, 9);
      await el.updateComplete;
      expect(cells()).to.be.at.least(SIZE * SIZE);
      expect(differs()).to.equal(0);
      cells();
      el.selectedCell = at(4, 4);
      await el.updateComplete;
      expect(cells()).to.be.lessThan(130);
      expect(canvas.toDataURL() === before, 'the new font shows').to.equal(false);
    } finally {
      remove();
    }
  });
}

it('listens for fonts only while it is connected, in the document that it is in', async () => {
  const el = document.createElement('lr-heatmap');
  const frame = await fixture<HTMLIFrameElement>(html`<iframe></iframe>`);
  const other = frame.contentDocument!;
  expect(await fontListenersLeft(document, () => { document.body.append(el); }), 'connected').to.equal(1);
  el.remove();
  expect(await fontListenersLeft(document, () => { document.body.append(el); el.remove(); }), 'removed').to.equal(0);
  expect(await fontListenersLeft(document, async () => {
    document.body.append(el);
    expect(await fontListenersLeft(other, () => { other.body.append(el); }), 'adopted').to.equal(1);
  }), 'left').to.equal(0);
  el.remove();
});

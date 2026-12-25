import { expect, waitUntil } from '@open-wc/testing';
import type { ReactiveController, ReactiveControllerHost } from 'lit';
import { HeatmapMatrixSourceController } from './heatmap-matrix-source-controller.js';
import type { LyraHeatmapMatrixSource } from './heatmap-matrix-source.js';

function setup(getCell: LyraHeatmapMatrixSource['getCell']) {
  const controllers = new Set<ReactiveController>();
  const host = Object.assign(document.createElement('div'), {
    addController: (value: ReactiveController) => controllers.add(value), removeController: (value: ReactiveController) => controllers.delete(value),
    requestUpdate: () => {}, updateComplete: Promise.resolve(true),
  }) satisfies HTMLElement & ReactiveControllerHost;
  document.body.append(host);
  const source: LyraHeatmapMatrixSource = { revision: 1, rowCount: 10, columnCount: 10, domain: { min: 0, max: 1 },
    query: request => [{ rowStart: request.rowStart, rowEnd: request.rowEnd, columnStart: request.columnStart, columnEnd: request.columnEnd,
      count: 100, validCount: 100, min: 1, max: 1, sum: 100 }],
    getCell };
  const control = new HeatmapMatrixSourceController(host, () => {}, () => 'en');
  control.configure(source, null, false, 1);
  return { control, dispose: () => { control.detach(); host.remove(); controllers.forEach(value => value.hostDisconnected?.()); } };
}
const cell = (row: number, col: number) => ({ value: 1, rowLabel: `Row ${row}`, columnLabel: `Column ${col}` });

it('serves the selected record without a new read after the recent reads moved on', async () => {
  const reads: string[] = [];
  const test = setup((row, col) => { reads.push(`${row}:${col}`); return cell(row, col); });
  try {
    await waitUntil(() => !test.control.loading, 'tiles', { timeout: 5_000 });
    const selected = await test.control.exact(0, 0);
    test.control.selected = selected;
    for (let index = 1; index <= 70; index += 1) await test.control.exact(Math.floor(index / 10), index % 10);
    const before = reads.length;
    expect(await test.control.exact(0, 0)).to.equal(selected);
    expect(reads.length).to.equal(before);
    test.control.selected = null;
    expect((await test.control.exact(0, 0))?.rowLabel).to.equal('Row 0');
    expect(reads.length).to.equal(before + 1);
  } finally { test.dispose(); }
});

it('does not call a reader whose lookup cancelled the read', async () => {
  let calls = 0;
  const test = setup(cell);
  try {
    await waitUntil(() => !test.control.loading, 'tiles', { timeout: 5_000 });
    const source = test.control.source!;
    Object.defineProperty(source, 'getCell', { configurable: true, get() {
      test.control.cancelExact();
      return () => { calls += 1; return cell(0, 0); };
    } });
    expect(await test.control.exact(3, 3)).to.equal(null);
    expect(calls).to.equal(0);
    expect(test.control.error).to.equal(false);
  } finally { test.dispose(); }
});

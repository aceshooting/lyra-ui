import { expect } from '@open-wc/testing';
import { LogRowGeometry } from './log-viewer-geometry.js';
import { normalizeLogEntry, type NormalizedLogRecord } from './log-viewer-model.js';

const records = (count: number, from = 0): NormalizedLogRecord[] =>
  Array.from({ length: count }, (_, i) => normalizeLogEntry({ message: `Line ${from + i}` }, from + i + 1)!);

describe('log row geometry', () => {
  it('keeps offsets, window and anchor right while rows are measured, appended and evicted', () => {
    const rows = records(100);
    const geometry = new LogRowGeometry();
    geometry.sync(rows, 0);
    expect(geometry.total).to.equal(3_600);
    expect(geometry.measure(rows[2]!, 136)).to.equal(true);
    expect(geometry.measure(rows[2]!, 136.04)).to.equal(false);
    expect(geometry.measure(rows[2]!, 0)).to.equal(false);
    expect(geometry.offsetOf(3)).to.equal(208);

    const anchor = geometry.anchorAt(210)!;
    expect([anchor.record === rows[3], anchor.delta]).to.deep.equal([true, 2]);
    rows.push(...records(5, 100));
    geometry.sync(rows, 3);
    expect([geometry.count, geometry.total, geometry.topOf(anchor)]).to.deep.equal([102, 3_672, 2]);
    geometry.sync(rows, 4);
    expect(geometry.topOf(anchor), 'an evicted anchor leaves the top').to.equal(0);
    expect(geometry.window(0, 100, 2, 50)).to.deep.equal({ start: 0, endExclusive: 5, pinned: 50 });
    expect(geometry.window(1e9, 100, 0)).to.deep.equal({ start: 98, endExclusive: 101 });
  });

  it('shows a row by the nearest edge, and a row taller than the viewport from its start', () => {
    const rows = records(20);
    const geometry = new LogRowGeometry();
    geometry.sync(rows, 0);
    geometry.measure(rows[10]!, 500);
    expect(geometry.revealTop(2, 200, 100)).to.equal(72);
    expect(geometry.revealTop(5, 0, 100)).to.equal(116);
    expect(geometry.revealTop(10, 0, 100)).to.equal(360);
    expect(geometry.pageFrom(9, 1, 100)).to.equal(10);
    expect(geometry.pageFrom(10, 1, 100)).to.equal(11);
    expect(geometry.pageFrom(9, -1, 100)).to.equal(7);
    expect(geometry.pageFrom(1, -1, 100)).to.equal(0);
    expect(geometry.pageFrom(19, 1, 100)).to.equal(19);
  });

  it('carries heights and the anchor to a grown, shifted or extended copy, not to other entries', () => {
    const carry = (next: NormalizedLogRecord[], changed = false) => {
      const previous = records(20);
      const geometry = new LogRowGeometry();
      geometry.sync(previous, 0);
      geometry.measure(previous[12]!, 90);
      const anchor = geometry.carryHeights(previous, 0, next, { record: previous[12]!, delta: 4 }, () => changed);
      geometry.sync(next, 0);
      return anchor ? [geometry.positionOf(anchor.record), geometry.heightAt(geometry.positionOf(anchor.record))] : undefined;
    };
    const copy = (from: number, to: number) =>
      records(to - from, from).map((record, i) => normalizeLogEntry({ message: record.message }, 1_000 + i)!);
    expect(carry(copy(0, 25))).to.deep.equal([12, 90]);
    expect(carry(copy(5, 25))).to.deep.equal([7, 90]);
    expect(carry(copy(-3, 25))).to.deep.equal([15, 90]);
    expect(carry(copy(0, 25), true), 'a row that changes height').to.deep.equal([12, 36]);
    expect(carry(copy(500, 520))).to.equal(undefined);
    expect(carry([])).to.equal(undefined);
  });

  it('handles 100,000 rows without re-indexing them for each measured, appended or evicted row', () => {
    const rows = records(100_000);
    const extra = records(20_000, 100_000);
    const geometry = new LogRowGeometry();
    geometry.sync(rows, 0);
    const started = performance.now();
    extra.forEach((record, i) => {
      rows.push(record);
      geometry.sync(rows, i + 1);
      geometry.measure(record, 50);
      geometry.window(i * 100, 400, 8, 5);
    });
    // Linear work per step would take minutes here; the bound only separates the two.
    expect(performance.now() - started).to.be.lessThan(5_000);
    expect(geometry.total).to.equal(80_000 * 36 + 20_000 * 50);
  });
});

import { expect } from '@open-wc/testing';
import { arrayHasKey, formatSafeText, safeText, serializableFilterValue, snapshotCellRange, snapshotColumns } from './data-grid-support.js';
import type { DataGridColumn } from './data-grid-types.js';

const throwing = (): never => { throw new Error('unreadable'); };
const accessor = (value: object, key: PropertyKey): object => Object.defineProperty(value, key, { enumerable: true, configurable: true, get: throwing });
const unreadableLength = (entries: unknown[]): unknown[] => new Proxy(entries, {
  getOwnPropertyDescriptor: (target, key) => key === 'length' ? throwing() : Reflect.getOwnPropertyDescriptor(target, key),
});

describe('data-grid values from untrusted records', () => {
  it('keeps the readable select options before an unreadable one and skips incomplete records', () => {
    const good = { value: 's', label: 'Small' };
    const options = (editorOptions: unknown): unknown =>
      snapshotColumns([{ field: 'size', editor: 'select', editorOptions } as unknown as DataGridColumn<object>], () => 'x')[0]!.editorOptions;
    const complete = [good, { value: 'm', label: 'Medium' }];
    expect(options([good, { value: 'm' }, { label: 'L' }, null, complete[1]])).to.deep.equal(complete);
    expect(options([good, accessor({ value: 'm' }, 'label'), complete[1]])).to.deep.equal([good]);
    expect(options([good, accessor({ label: 'M' }, 'value'), complete[1]])).to.deep.equal([good]);
    expect(options(accessor([good, 0, complete[1]], 1))).to.deep.equal([good]);
    expect(options(unreadableLength([good]))).to.deep.equal([]);
  });

  it('formats nested, missing and unreadable values as text without throwing', () => {
    const unprintable = Object.assign(() => undefined, { toString: throwing });
    expect(formatSafeText(unprintable, ', ')).to.equal('');
    expect(safeText(['a', null, undefined, unprintable, 2n, ['b', true]])).to.equal('a, , , , 2, b, true');
    expect(safeText(['a', unreadableLength(['hidden']), 'b'])).to.equal('a, , b');
    expect(safeText(null)).to.equal('');
  });

  it('reads a filter value that cannot be serialized as no value', () => {
    const cyclic: Record<string, unknown> = {};
    cyclic['self'] = cyclic;
    expect(serializableFilterValue(cyclic)).to.equal(null);
    expect(serializableFilterValue(() => undefined)).to.equal(null);
    expect(serializableFilterValue(new Set([1, 2n, Number.NaN]))).to.deep.equal([1, '2', null]);
  });

  it('finds keys by type in both a live and a frozen list', () => {
    for (const keys of [[1, 'b'], Object.freeze([1, 'b'])]) {
      expect([arrayHasKey(keys, 1), arrayHasKey(keys, 'b'), arrayHasKey(keys, '1')]).to.deep.equal([true, true, false]);
    }
    const live = [1];
    expect(arrayHasKey(live, 2)).to.equal(false);
    live.push(2);
    expect(arrayHasKey(live, 2), 'a live list is never cached').to.equal(true);
  });

  it('rejects a cell range with a malformed end', () => {
    const start = { rowKey: 1, columnId: 'name' };
    const bad = [null, {}, { rowKey: Number.NaN, columnId: 'name' }, { rowKey: {}, columnId: 'name' }, { rowKey: 'a', columnId: '' }, accessor({ columnId: 'name' }, 'rowKey')];
    for (const focus of bad) expect(snapshotCellRange({ anchor: start, focus })).to.equal(null);
    expect(snapshotCellRange(accessor({ focus: start }, 'anchor'))).to.equal(null);
    expect(snapshotCellRange({ anchor: start, focus: { rowKey: 'b', columnId: 'team' } })).to.deep.equal({ anchor: start, focus: { rowKey: 'b', columnId: 'team' } });
  });
});

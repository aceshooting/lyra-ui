import { expect } from '@open-wc/testing';
import { snapshotPublicCollection } from './collection-snapshot.js';

type Result = { invalid: boolean; truncated: boolean };
function snapshot(value: unknown, nodes: number): { copy: unknown; result: Result } {
  let result: Result = { invalid: false, truncated: false };
  const copy = snapshotPublicCollection(value, window, {
    limits: { nodes }, onResult: (entry) => { result = entry; },
  } as Parameters<typeof snapshotPublicCollection>[2]);
  return { copy, result };
}

describe('collection snapshot shapes once the budget is spent', () => {
  it('keeps every prefix of nested arrays valid and marks each cut', () => {
    const source = [[[1]], [[2]], [[3]], [[4]]];
    const lengths: number[] = [];
    for (let nodes = 1; nodes < 8; nodes++) {
      const { copy, result } = snapshot(source, nodes);
      lengths.push((copy as unknown[]).length);
      expect(result.truncated, `${nodes} nodes`).to.equal(true);
    }
    expect(lengths).to.deep.equal([...lengths].sort((a, b) => a - b));
    expect(snapshot(source, 100)).to.deep.equal({ copy: source, result: { invalid: false, truncated: false } });
  });

  it('omits a rectangle whose native getters are unavailable', () => {
    const original = Object.getOwnPropertyDescriptor(DOMRectReadOnly.prototype, 'width')!;
    const rect = (value: unknown): unknown => (value as Array<{ rect?: unknown } | undefined>)[0]?.rect;
    expect((rect(snapshot([{ rect: new DOMRect(1, 2, 3, 4) }], 100).copy) as DOMRect).width).to.equal(3);
    try {
      Object.defineProperty(DOMRectReadOnly.prototype, 'width', { configurable: true, value: 3 });
      expect(rect(snapshot([{ rect: new DOMRect(1, 2, 3, 4) }], 100).copy)).to.equal(undefined);
    } finally {
      Object.defineProperty(DOMRectReadOnly.prototype, 'width', original);
    }
  });
});

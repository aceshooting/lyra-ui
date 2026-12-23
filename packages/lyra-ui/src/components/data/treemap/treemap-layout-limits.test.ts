import { expect } from '@open-wc/testing';
import { layoutTreemap, type LyraTreemapNode, type TreemapOmission } from './treemap-layout.js';

describe('treemap layout limits', () => {
  it('stops descending past the depth ceiling and reports the input omission', () => {
    let node: LyraTreemapNode = { id: 'leaf', label: 'leaf', value: 1 };
    for (let depth = 0; depth < 70; depth++) node = { id: 'n' + depth, label: 'n', children: [node] } as LyraTreemapNode;
    const reasons: TreemapOmission[] = [];
    const rects = layoutTreemap([node], 100, 100, reason => reasons.push(reason));
    expect(reasons).to.include('input');
    expect(rects.length).to.equal(0);
  });

  it('keeps zero-size entries for tiles too small to draw', () => {
    const nodes: LyraTreemapNode[] = [
      { id: 'big', label: 'big', value: 1e12 },
      { id: 'tiny', label: 'tiny', value: 1 },
      { id: 'group', label: 'group', children: [{ id: 'g1', label: 'g1', value: 1 }] } as LyraTreemapNode,
    ];
    const reasons: TreemapOmission[] = [];
    const rects = layoutTreemap(nodes, 1e-320, 1e-320, reason => reasons.push(reason));
    expect(rects.map(rect => rect.id).sort()).to.deep.equal(['big', 'g1', 'group', 'tiny']);
    expect(reasons).to.include('size');
    expect(rects.filter(rect => rect.width === 0).length).to.be.greaterThan(0);
  });

  it('admits the scanned prefix and reports the node budget once', () => {
    const nodes = Array.from({ length: 10_001 }, (_, index) => ({ id: String(index), label: 'Region', value: 1 }));
    const reasons: TreemapOmission[] = [];
    const rects = layoutTreemap(nodes, 600, 400, reason => reasons.push(reason));
    expect(rects.length).to.equal(10_000);
    expect(rects.some(rect => rect.id === '9999')).to.equal(true);
    expect(rects.some(rect => rect.id === '10000')).to.equal(false);
    expect(reasons).to.deep.equal(['input']);
  });

  it('preserves the data and hierarchy of a branch below coordinate precision', () => {
    const large = [5, 4, 3, 2, 1].map((value, index) => ({ id: String(index), label: String(value), value }));
    const tiny = { id: 'group', label: 'Small group', children: [{ id: 'child', label: 'Detail', value: 1e-16 }] };
    const reasons: TreemapOmission[] = [];
    const rects = layoutTreemap([...large, tiny], 120, 100, reason => reasons.push(reason));
    const visible = rects.filter(rect => rect.width > 0 && rect.height > 0);
    expect(visible.map(rect => rect.id)).to.deep.equal(large.map(node => node.id));
    expect(visible.reduce((area, rect) => area + rect.width * rect.height, 0)).to.be.closeTo(12_000, 1e-8);
    expect(rects.slice(-2).map(rect => [rect.id, rect.parentId, rect.depth, rect.value, rect.width, rect.height])).to.deep.equal([
      ['group', null, 0, 1e-16, 0, 0],
      ['child', 'group', 1, 1e-16, 0, 0],
    ]);
    expect(reasons).to.deep.equal(['size']);
  });

  it('reports rejected IDs and leaf values as an invalid omission, but not a zero leaf', () => {
    const reasons: TreemapOmission[] = [];
    layoutTreemap([{ id: 'a', label: 'a', value: 1 }, { id: 'z', label: 'z', value: 0 }], 10, 10, reason => reasons.push(reason));
    expect(reasons).to.deep.equal([]);
    const rects = layoutTreemap([
      { id: 'a', label: 'a', value: 1 },
      { id: 'a', label: 'dup', value: 2 },
      { id: 'n', label: 'n', value: Number.POSITIVE_INFINITY },
      null as unknown as LyraTreemapNode,
    ], 10, 10, reason => reasons.push(reason));
    expect(rects.map(rect => rect.id)).to.deep.equal(['a']);
    expect(reasons).to.deep.equal(['invalid']);
  });

  it('returns nothing for an invalid frame or a non-array input', () => {
    expect(layoutTreemap([{ id: 'a', label: 'a', value: 1 }], 0, 10)).to.deep.equal([]);
    expect(layoutTreemap('x' as unknown as LyraTreemapNode[], 10, 10)).to.deep.equal([]);
  });

  it('treats a list whose length cannot be read as empty', () => {
    const hostile = new Proxy<LyraTreemapNode[]>([], { getOwnPropertyDescriptor() { throw new Error('unreadable'); } });
    expect(layoutTreemap(hostile, 10, 10)).to.deep.equal([]);
  });
});

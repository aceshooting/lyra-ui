import { expect } from '@open-wc/testing';
import { rebalancePanelSizes, reconcileIdentitySizes, redistributePanelSizes, resolveDefaultPanelSizes } from './multi-split-panel-layout.js';

const total = (sizes: readonly number[]): number => sizes.reduce((sum, size) => sum + size, 0);

describe('multi-split panel share arithmetic', () => {
  it('refuses to reconcile when identities and values do not line up', () => {
    expect(reconcileIdentitySizes(['a', 'b'], [100], ['a'])).to.equal(null);
    expect(reconcileIdentitySizes(['a'], [100], [])).to.equal(null);
    expect(reconcileIdentitySizes(['a'], [0], ['a', 'b'])).to.deep.equal([50, 50]);
  });

  it('folds and reopens a panel without resolved bounds, giving back its remembered share', () => {
    const ids = ['a', 'b', 'c'];
    const sizes = [20, 30, 50];
    const remembered = new Map<string, number>();
    redistributePanelSizes(ids, sizes, new Set(), new Set([0]), remembered, [], 10);
    expect(sizes[0]).to.equal(0);
    expect(total(sizes)).to.be.closeTo(100, 1e-6);
    expect(remembered.get('a')).to.equal(20);
    redistributePanelSizes(ids, sizes, new Set([0]), new Set(), remembered, [], 10);
    expect(sizes[0]).to.be.closeTo(20, 1e-6);
    expect(total(sizes)).to.be.closeTo(100, 1e-6);
    expect(remembered.has('a')).to.equal(false);
  });

  it('leaves a reopening panel empty when no open panel has room above its minimum', () => {
    const sizes = [0, 50, 50];
    redistributePanelSizes(['a', 'b', 'c'], sizes, new Set([0]), new Set(), new Map(), [], 50);
    expect(sizes).to.deep.equal([0, 50, 50]);
  });

  it('fills capped panels first and hands them the rest only when nobody else has room', () => {
    const bounds = [{ min: 0, max: 100 }, { min: 0, max: 40 }, { min: 0, max: 100 }];
    const roomy = [40, 30, 30];
    redistributePanelSizes(['a', 'b', 'c'], roomy, new Set(), new Set([0]), new Map(), bounds, 0);
    expect(roomy.map(Math.round)).to.deep.equal([0, 40, 60]);
    const tight = [40, 30, 30];
    redistributePanelSizes(['a', 'b', 'c'], tight, new Set(), new Set([0]), new Map(), bounds.map(() => ({ min: 0, max: 40 })), 0);
    expect(tight.map(Math.round)).to.deep.equal([0, 50, 50]);
  });

  it('shares the freed space equally between open panels that have no size yet', () => {
    const sizes = [100, 0, 0];
    redistributePanelSizes(['a', 'b', 'c'], sizes, new Set(), new Set([0]), new Map(), [], 0);
    expect(sizes).to.deep.equal([0, 50, 50]);
  });

  it('shares the space equally when the remaining panels were all empty', () => {
    expect(rebalancePanelSizes([0, 0, 100], 2)).to.deep.equal([50, 50]);
    expect(rebalancePanelSizes([], 4)).to.deep.equal([25, 25, 25, 25]);
    expect(rebalancePanelSizes([50, 50], 0)).to.deep.equal([]);
  });

  it('resolves absolute default sizes in a document without a window', () => {
    const detached = document.implementation.createHTMLDocument('').createElement('div');
    expect(resolveDefaultPanelSizes(detached, ['100px', '300px'], () => 400, () => true)).to.deep.equal([25, 75]);
    expect(resolveDefaultPanelSizes(detached, ['100px', 50], () => 0, () => true)).to.equal(null);
    expect(resolveDefaultPanelSizes(detached, ['0px', 0], () => 400, () => true)).to.equal(null);
  });
});

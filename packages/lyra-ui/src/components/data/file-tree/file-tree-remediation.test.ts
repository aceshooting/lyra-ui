import { expect, fixture, html } from '@open-wc/testing';
import '../../lr-file-tree.js';
import type { FileTreeNode, LyraFileTree } from '../../lr-file-tree.js';
import type { LyraTree } from '../../lr-tree.js';
import type { LyraTreeItem } from '../../lr-tree-item.js';

for (const field of ['name', 'kind', 'mimeType', 'gitStatus', 'additions', 'deletions', 'hasChildren', 'children']) {
  it(`admits the next valid same-path node after a rejected ${field} getter`, async () => {
    const malformed = Object.defineProperty({ path: 'same.txt' }, field, {
      enumerable: true,
      get() { throw new TypeError('Unavailable file metadata'); },
    }) as FileTreeNode;
    const el = await fixture<LyraFileTree>(html`<lr-file-tree></lr-file-tree>`);
    el.nodes = [
      malformed,
      { path: 'same.txt', name: 'First valid file', kind: 'file' },
      { path: 'same.txt', name: 'Duplicate file' },
      { path: 'neighbor.txt', name: 'Neighbor' },
    ];
    await el.updateComplete;
    expect(el.nodes.map((node) => node.path)).to.deep.equal(['same.txt', 'neighbor.txt']);
    expect(el.nodes[0]!.name).to.equal('First valid file');
    expect(Object.isFrozen(el.nodes[0])).to.equal(true);
    const tree = el.shadowRoot!.querySelector('lr-tree')!;
    await tree.updateComplete;
    expect(tree.data.map((node) => node.label)).to.deep.equal(['First valid file', 'Neighbor']);
    expect(tree.querySelector('lr-tree-item')!.shadowRoot!.querySelector('[part="label"]')!.textContent).to.equal('First valid file');
  });
}

it('keeps first-valid path ownership across nested file collections', async () => {
  const malformed = Object.defineProperty({ path: 'shared.txt' }, 'name', {
    get() { throw new TypeError('Unavailable file name'); },
  }) as FileTreeNode;
  const el = await fixture<LyraFileTree>(html`<lr-file-tree></lr-file-tree>`);
  el.nodes = [
    { path: 'folder', children: [malformed] },
    { path: 'shared.txt', name: 'Valid root' },
    { path: 'later', children: [{ path: 'shared.txt', name: 'Later duplicate' }] },
  ];
  await el.updateComplete;
  expect(el.nodes.map((node) => node.path)).to.deep.equal(['folder', 'shared.txt', 'later']);
  expect(el.nodes[0]!.children!.length).to.equal(0);
  expect(el.nodes[2]!.children!.length).to.equal(0);
});

it('preserves both sibling loads completed before the next render', async () => {
  const el = await fixture<LyraFileTree>(html`<lr-file-tree .nodes=${[
    { path: 'root', children: [{ path: 'root/a', children: [] }, { path: 'root/b', children: [] }] },
  ]}></lr-file-tree>`);
  el.setChildren('root/a', [{ path: 'root/a/one' }]);
  el.setChildren('root/b', [{ path: 'root/b/two' }]);
  await el.updateComplete;
  expect(el.nodes[0]!.children!.map(node => node.children!.map(child => child.path))).to.deep.equal([
    ['root/a/one'], ['root/b/two'],
  ]);
});

it('does not leak the inner tree\'s bulk-toggle event', async () => {
  const el = await fixture<LyraFileTree>(html`<lr-file-tree></lr-file-tree>`);
  el.nodes = [{ path: 'src', name: 'src', kind: 'directory', children: [{ path: 'src/a.ts', name: 'a.ts', kind: 'file' }] }] as FileTreeNode[];
  await el.updateComplete;
  const seen: string[] = [];
  el.addEventListener('lr-bulk-toggle', () => seen.push('bulk'));
  await el.expandAll();
  await el.updateComplete;
  expect(seen).to.deep.equal([]);
});

it('forwards size to the composed tree', async () => {
  const el = await fixture<LyraFileTree>(html`<lr-file-tree size="s"></lr-file-tree>`);
  expect(el.shadowRoot!.querySelector('lr-tree')!.size).to.equal('s');
  el.size = 'l';
  await el.updateComplete;
  expect(el.shadowRoot!.querySelector('lr-tree')!.size).to.equal('l');
  expect(el.getAttribute('size')).to.equal('l');
});

it('reports entries setChildren() omits and keeps earlier omissions reported', async () => {
  const el = await fixture<LyraFileTree>(html`<lr-file-tree .nodes=${[
    { path: 'a', kind: 'directory', hasChildren: true },
    { path: 'b', kind: 'directory', hasChildren: true },
  ]}></lr-file-tree>`);
  expect(el.dataTruncated).to.equal(false);
  el.setChildren('a', [{ path: 'a/x' }, { path: 'a/x' }, { path: ' ' }]);
  await el.updateComplete;
  expect(el.nodes[0]!.children!.map(node => node.path)).to.deep.equal(['a/x']);
  expect(el.dataTruncated).to.equal(true);
  el.setChildren('b', [{ path: 'b/y' }]);
  await el.updateComplete;
  expect(el.nodes[1]!.children!.map(node => node.path)).to.deep.equal(['b/y']);
  expect(el.dataTruncated, 'the omitted duplicate and blank entries are still omitted').to.equal(true);
});

describe('over-budget expansion state', () => {
  const listing = (): FileTreeNode[] => [
    { path: 'src', kind: 'directory', children: [{ path: 'src/app.ts' }] },
    { path: 'vendor', kind: 'directory', children: Array.from({ length: 1_001 }, (_, index) => ({ path: `vendor/${index}.ts` })) },
  ];
  const settle = async (el: LyraFileTree): Promise<LyraTree> => {
    await el.updateComplete;
    const tree = el.shadowRoot!.querySelector<LyraTree>('lr-tree')!;
    await tree.updateComplete;
    return tree;
  };

  it('collapseAll() wins over an expandAll() that has not rendered yet', async () => {
    const el = await fixture<LyraFileTree>(html`<lr-file-tree .nodes=${listing()}></lr-file-tree>`);
    const pending = el.expandAll();
    el.collapseAll();
    await pending;
    const tree = await settle(el);
    expect([...tree.querySelectorAll<LyraTreeItem>('lr-tree-item')].map(item => item.expanded)).to.deep.equal([false, false]);
    expect(tree.data.map(item => item.children === undefined)).to.deep.equal([true, true]);
    expect(el.dataTruncated).to.equal(false);
  });

  it('forgets the expansion of a directory the listing dropped', async () => {
    const el = await fixture<LyraFileTree>(html`<lr-file-tree .nodes=${listing()}></lr-file-tree>`);
    await el.expandAll();
    expect(el.dataTruncated).to.equal(true);
    el.nodes = [listing()[0]!];
    await settle(el);
    el.nodes = listing();
    const tree = await settle(el);
    expect(tree.data.find(item => item.id === 'vendor')?.children).to.equal(undefined);
    expect(el.dataTruncated).to.equal(false);
  });
});

it('lets the host shrink inside flex and grid parents', async () => {
  const el = await fixture<LyraFileTree>(html`<lr-file-tree></lr-file-tree>`);
  const style = getComputedStyle(el);
  expect([style.minInlineSize, style.maxInlineSize]).to.deep.equal(['0px', '100%']);
});

it('lets a listing assigned while setChildren() reads its argument win', async () => {
  const el = await fixture<LyraFileTree>(html`<lr-file-tree label="Files"></lr-file-tree>`);
  el.nodes = [{ path: 'dir', kind: 'directory', hasChildren: true }, { path: 'dir' }];
  await el.updateComplete;
  expect(el.dataTruncated).to.equal(true);
  let reassigned = false;
  const children = new Proxy([{ path: 'dir/stale.ts' }], {
    getOwnPropertyDescriptor(target, property) {
      if (property === 'length' && !reassigned) {
        reassigned = true;
        el.nodes = [{ path: 'dir', kind: 'directory', children: [{ path: 'dir/new.ts' }] }, { path: 'other.ts' }];
      }
      return Reflect.getOwnPropertyDescriptor(target, property);
    },
  });
  el.setChildren('dir', children);
  await el.updateComplete;
  expect(reassigned).to.equal(true);
  expect(el.nodes.map((node) => node.path)).to.deep.equal(['dir', 'other.ts']);
  expect(el.nodes[0]!.children?.map((node) => node.path)).to.deep.equal(['dir/new.ts']);
  expect(el.dataTruncated, 'the replaced listing reported its own omission').to.equal(false);
});

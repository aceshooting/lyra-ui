import { expectLocaleFallback } from '../../../../test/expected-locale-fallbacks.js';
import { fixture, expect, html, oneEvent, waitUntil } from '@open-wc/testing';
import { render } from 'lit';
import '../../lr-file-tree.js';
import type { LyraFileTree, FileTreeNode } from '../../lr-file-tree.js';
import type { LyraHierarchyQuery, LyraHierarchySource } from '../../../data-sources.js';
import type { LyraTree } from '../../lr-tree.js';
import type { LyraTreeItem } from '../../lr-tree-item.js';
import { expectDevWarning } from '../../../../test/expected-dev-warnings.js';
import { renderedTemplateWhitespace } from '../../../../test/rendered-whitespace.js';
import { registerLyraLocale } from '../../../internal/localization.js';
import { deepActiveElementIn } from '../../../internal/active-element.js';

expectDevWarning('lyra-tree-missing-accessible-name');

const nodes: FileTreeNode[] = [
  {
    path: 'src',
    kind: 'directory',
    children: [
      { path: 'src/app.ts', gitStatus: 'modified', additions: 4, deletions: 1 },
      { path: 'src/util.ts', gitStatus: 'added' },
    ],
  },
  { path: 'README.md' },
];

function required<T>(value: T | undefined, context: string): T {
  if (value === undefined) throw new Error(`Missing ${context}`);
  return value;
}

expectLocaleFallback('ar', ['fileTreeDiffSummary', 'fileTreeLabel', 'fileTypeFile', 'noData']);

describe('lr-file-tree', () => {
  for (const connection of ['constructed', 'connected before rendering'] as const) {
    for (const method of ['expandAll', 'collapseAll'] as const) {
      it(`${method} tolerates a ${connection} tree and remains usable after rendering`, async () => {
        const stage = await fixture<HTMLDivElement>(html`<div></div>`);
        const el = document.createElement('lr-file-tree') as LyraFileTree;
        el.nodes = nodes;
        if (connection === 'connected before rendering') stage.append(el);

        await el[method]();
        stage.append(el);
        await el.updateComplete;
        const tree = el.shadowRoot!.querySelector<LyraTree>('lr-tree')!;
        await tree.updateComplete;
        await el.expandAll();
        await tree.updateComplete;
        const directory = tree.querySelector<LyraTreeItem>('lr-tree-item')!;
        expect(directory.item?.id).to.equal('src');
        expect(directory.expanded).to.equal(true);

        el.collapseAll();
        await tree.updateComplete;
        expect(directory.expanded).to.equal(false);
      });
    }
  }

  it('renders a row per file/directory, deepest-first order preserved', async () => {
    const el = (await fixture(html`<lr-file-tree></lr-file-tree>`)) as LyraFileTree;
    el.nodes = nodes;
    await el.updateComplete;
    const tree = el.shadowRoot!.querySelector('lr-tree')!;
    expect(tree.data.map((i: { id: string }) => i.id)).to.deep.equal(['src', 'README.md']);
  });

  it('renders a git-status badge and diffstat for a file with gitStatus', async () => {
    const el = (await fixture(html`<lr-file-tree></lr-file-tree>`)) as LyraFileTree;
    el.nodes = nodes;
    await el.updateComplete;
    const tree = el.shadowRoot!.querySelector('lr-tree')!;
    const appItem = required(
      required(tree.data[0], 'root file-tree row').children?.find(
        (i: { id: string }) => i.id === 'src/app.ts',
      ),
      'src/app.ts row',
    );
    expect(required(appItem.badges?.[0], 'git-status badge').text).to.equal('M');
    expect(required(appItem.badges?.[0], 'git-status badge').tone).to.equal('brand');
    expect(appItem.description).to.include('+4');
    expect(appItem.description).to.include('-1');
  });

  it('formats visible diff counts with the effective locale', async () => {
    const el = (await fixture(html`<lr-file-tree lang="ar"></lr-file-tree>`)) as LyraFileTree;
    el.nodes = [{ path: 'changed.ts', additions: 1234, deletions: 56 }];
    await el.updateComplete;
    const tree = el.shadowRoot!.querySelector('lr-tree')!;
    const description = required(tree.data[0], 'localized file row').description as string;

    expect(description).to.include(new Intl.NumberFormat('ar').format(1234));
    expect(description).to.include(new Intl.NumberFormat('ar').format(56));
  });

  it('normalizes diff metadata once to finite nonnegative integers', async () => {
    const el = await fixture<LyraFileTree>(html`<lr-file-tree></lr-file-tree>`);
    el.nodes = [{ path: 'changed.ts', additions: Number.NaN, deletions: Number.POSITIVE_INFINITY }];
    await el.updateComplete;
    const description = required(
      el.shadowRoot!.querySelector('lr-tree')!.data[0],
      'normalized file row',
    ).description as string;

    expect(description).to.include('+0');
    expect(description).to.include('-0');
    expect(description).to.not.include('NaN');
    expect(description).to.not.include('∞');
  });

  it('clone-owns a frozen, duplicate-safe, cycle/depth-bounded node snapshot', async () => {
    const duplicate = { path: 'root', name: 'ignored duplicate' };
    const root: Record<string, unknown> = { path: 'root', name: 'Root', kind: 'directory' };
    root['children'] = [root];
    const deepRoot: Record<string, unknown> = { path: 'deep-0', kind: 'directory' };
    let cursor = deepRoot;
    for (let depth = 1; depth < 200; depth++) {
      const child: Record<string, unknown> = { path: `deep-${depth}`, kind: 'directory' };
      cursor['children'] = [child];
      cursor = child;
    }
    const el = await fixture<LyraFileTree>(html`<lr-file-tree></lr-file-tree>`);
    el.nodes = [{ path: '' }, { path: '   ' }, root, duplicate, deepRoot] as never;
    root['name'] = 'Mutated';
    await el.updateComplete;

    expect(el.nodes.map((node) => node.path)).to.deep.equal(['root', 'deep-0']);
    expect(el.nodes[0]!.name).to.equal('Root');
    expect(el.nodes[0]!.children).to.deep.equal([]);
    expect(Object.isFrozen(el.nodes)).to.be.true;
    expect(Object.isFrozen(el.nodes[0]!)).to.be.true;
    let depth = 0;
    let node: FileTreeNode | undefined = el.nodes[1];
    while (node) {
      depth++;
      node = node.children?.[0];
    }
    expect(depth).to.be.at.most(65);
  });

  it('inspects only the first 10,000 source positions even when sparse entries are invalid', async () => {
    const sparse = new Array<FileTreeNode>(10_001);
    sparse[9_999] = { path: 'inside.ts' };
    sparse[10_000] = { path: 'outside.ts' };
    const el = await fixture<LyraFileTree>(html`<lr-file-tree></lr-file-tree>`);

    el.nodes = sparse;

    expect(el.nodes.map((node) => node.path)).to.deep.equal(['inside.ts']);
    expect(Object.isFrozen(el.nodes)).to.equal(true);
  });

  it('forwards a live host aria-label to the internal tree with author precedence', async () => {
    const el = (await fixture(
      html`<lr-file-tree label="Files" aria-label="Workspace files"></lr-file-tree>`,
    )) as LyraFileTree;
    const tree = el.shadowRoot!.querySelector('lr-tree')!;
    expect(tree.label).to.equal('Workspace files');

    el.setAttribute('aria-label', 'Changed files');
    await el.updateComplete;
    expect(tree.label).to.equal('Changed files');

    el.setAttribute('aria-label', '');
    await el.updateComplete;
    expect(tree.label).to.equal('');

    el.removeAttribute('aria-label');
    await el.updateComplete;
    expect(tree.label).to.equal('Files');
  });

  it('treats an explicitly empty label as a real override, distinct from an omitted one', async () => {
    const explicit = (await fixture(html`<lr-file-tree label=""></lr-file-tree>`)) as LyraFileTree;
    const explicitTree = explicit.shadowRoot!.querySelector('lr-tree')!;
    expect(explicitTree.label).to.equal('');

    const omitted = (await fixture(html`<lr-file-tree></lr-file-tree>`)) as LyraFileTree;
    const omittedTree = omitted.shadowRoot!.querySelector('lr-tree')!;
    expect(omittedTree.label).to.equal('Files');
  });

  it('renders a per-instance .strings override in the internal tree accessible name', async () => {
    const el = (await fixture(
      html`<lr-file-tree .strings=${{ fileTreeLabel: 'Localized file tree' }}></lr-file-tree>`,
    )) as LyraFileTree;
    const tree = el.shadowRoot!.querySelector('lr-tree')!;
    await tree.updateComplete;

    expect(
      tree.shadowRoot!.querySelectorAll(
        '[part~="base"][role="tree"][aria-label="Localized file tree"]',
      ).length,
    ).to.equal(1);
  });

  it('marks the selected path in the derived tree data', async () => {
    const el = (await fixture(html`<lr-file-tree selected-path="README.md"></lr-file-tree>`)) as LyraFileTree;
    el.nodes = nodes;
    await el.updateComplete;
    const tree = el.shadowRoot!.querySelector('lr-tree')!;

    expect(required(tree.data[0], 'first file-tree row').selected).to.be.false;
    expect(required(tree.data[1], 'second file-tree row').selected).to.be.true;
  });

  it('projects an unloaded directory through the tree lazy lifecycle instead of a placeholder row', async () => {
    const el = (await fixture(html`<lr-file-tree></lr-file-tree>`)) as LyraFileTree;
    el.nodes = [{ path: 'lazy-dir', kind: 'directory', hasChildren: true }];
    await el.updateComplete;
    const tree = el.shadowRoot!.querySelector('lr-tree')!;
    const row = required(tree.data[0], 'lazy directory row');

    expect(row.lazy).to.equal(true);
    expect(row.children).to.equal(undefined);
  });

  it('emits lr-file-select when a file row is activated', async () => {
    const el = (await fixture(html`<lr-file-tree></lr-file-tree>`)) as LyraFileTree;
    el.nodes = nodes;
    await el.updateComplete;
    const listener = oneEvent(el, 'lr-file-select');
    el.shadowRoot!.querySelector('lr-tree')!.dispatchEvent(
      new CustomEvent('lr-node-select', { detail: { nodeId: 'README.md' }, bubbles: true, composed: true }),
    );
    const event = (await listener) as CustomEvent<{ filePath: string }>;
    expect(event.detail.filePath).to.equal('README.md');
  });

  it('selects a legitimate file whose id contains the text " loading"', async () => {
    const el = (await fixture(html`<lr-file-tree></lr-file-tree>`)) as LyraFileTree;
    el.nodes = [{ path: 'src/file loading states.ts' }];
    await el.updateComplete;
    let selectedPath: string | undefined;
    el.addEventListener('lr-file-select', (event) => {
      selectedPath = event.detail.filePath;
    });

    el.shadowRoot!.querySelector('lr-tree')!.dispatchEvent(
      new CustomEvent('lr-node-select', {
        detail: { nodeId: 'src/file loading states.ts' },
        bubbles: true,
        composed: true,
      }),
    );

    expect(selectedPath).to.equal('src/file loading states.ts');
  });

  it('consumes the internal tree selection event before emitting the wrapper event', async () => {
    const wrapper = await fixture(html`<div><lr-file-tree></lr-file-tree></div>`);
    const el = wrapper.querySelector('lr-file-tree') as LyraFileTree;
    el.nodes = nodes;
    await el.updateComplete;
    let internalEvents = 0;
    let wrapperEvents = 0;
    wrapper.addEventListener('lr-node-select', () => internalEvents++);
    wrapper.addEventListener('lr-file-select', () => wrapperEvents++);

    el.shadowRoot!.querySelector('lr-tree')!.dispatchEvent(
      new CustomEvent('lr-node-select', {
        detail: { nodeId: 'README.md' },
        bubbles: true,
        composed: true,
      }),
    );

    expect(internalEvents).to.equal(0);
    expect(wrapperEvents).to.equal(1);
  });

  it('emits lr-file-open on a second select of an already-selected file (keyboard-open parity)', async () => {
    const el = (await fixture(html`<lr-file-tree></lr-file-tree>`)) as LyraFileTree;
    el.nodes = nodes;
    el.selectedPath = 'README.md';
    await el.updateComplete;
    const listener = oneEvent(el, 'lr-file-open');
    el.shadowRoot!.querySelector('lr-tree')!.dispatchEvent(
      new CustomEvent('lr-node-select', { detail: { nodeId: 'README.md' }, bubbles: true, composed: true }),
    );
    const event = (await listener) as CustomEvent<{ filePath: string }>;
    expect(event.detail.filePath).to.equal('README.md');
  });

  it('emits lr-load-children exactly once when a lazy (hasChildren, no children) directory expands', async () => {
    const el = (await fixture(html`<lr-file-tree></lr-file-tree>`)) as LyraFileTree;
    el.nodes = [{ path: 'lazy-dir', kind: 'directory', hasChildren: true }];
    await el.updateComplete;
    const tree = el.shadowRoot!.querySelector<LyraTree>('lr-tree')!;
    const row = tree.querySelector<LyraTreeItem>('lr-tree-item')!;
    const requests: string[] = [];
    el.addEventListener('lr-load-children', (event) => requests.push(event.detail.filePath));

    row.expand();
    row.expand();
    await row.updateComplete;
    expect(requests).to.deep.equal(['lazy-dir']);
    expect(row.loading).to.equal(true);
    expect(row.getAttribute('aria-busy')).to.equal('true');

    el.setChildren('lazy-dir', [{ path: 'lazy-dir/file.ts' }]);
    await el.updateComplete;
    await tree.updateComplete;
    expect(row.loading).to.equal(false);
    expect(row.expanded).to.equal(true);
    expect(row.childItems().map((child) => child.nodeId)).to.deep.equal(['lazy-dir/file.ts']);
    expect(requests).to.deep.equal(['lazy-dir']);
  });

  it('keeps every top-level entry of an eagerly loaded listing larger than the tree row budget', async () => {
    const listing: FileTreeNode[] = [
      {
        path: 'node_modules',
        kind: 'directory',
        children: Array.from({ length: 1_500 }, (_, index) => ({ path: `node_modules/p${index}` })),
      },
      { path: 'src', kind: 'directory', children: [{ path: 'src/app.ts' }] },
      { path: 'README.md' },
    ];
    const el = await fixture<LyraFileTree>(html`<lr-file-tree .nodes=${listing}></lr-file-tree>`);
    const tree = el.shadowRoot!.querySelector<LyraTree>('lr-tree')!;
    await tree.updateComplete;

    expect(tree.data.map((item) => item.id)).to.deep.equal(['node_modules', 'src', 'README.md']);
    expect(el.dataTruncated).to.equal(false);

    const [modules, src] = [...tree.querySelectorAll<LyraTreeItem>(':scope > lr-tree-item')];
    src!.expand();
    await el.updateComplete;
    await tree.updateComplete;
    expect(src!.expanded).to.equal(true);
    expect(src!.childItems().map((child) => child.nodeId)).to.deep.equal(['src/app.ts']);
    expect(el.dataTruncated).to.equal(false);

    modules!.expand();
    await el.updateComplete;
    await tree.updateComplete;
    expect(modules!.expanded).to.equal(true);
    expect(modules!.childItems().length).to.be.greaterThan(900);
    expect(el.dataTruncated, 'the expanded content exceeds the tree row budget').to.equal(true);

    modules!.collapse();
    await el.updateComplete;
    await tree.updateComplete;
    expect(tree.data.map((item) => item.id)).to.deep.equal(['node_modules', 'src', 'README.md']);
    expect(el.dataTruncated).to.equal(false);
  });

  it('reports omitted source entries through dataTruncated', async () => {
    const el = await fixture<LyraFileTree>(html`<lr-file-tree .nodes=${nodes}></lr-file-tree>`);
    expect(el.dataTruncated).to.equal(false);
    el.nodes = [{ path: 'a' }, { path: 'a' }];
    await el.updateComplete;
    expect(el.dataTruncated).to.equal(true);
    expect(el.shadowRoot!.querySelector('[part="limit"]') === null).to.equal(true);
  });

  it('shows a localized notice when the source listing exceeds its snapshot', async function () {
    // Renders the full 10,000-row snapshot twice (default and overridden notice text), which WebKit
    // needs well over the 6 s default for when the host is loaded.
    this.timeout(30_000);
    const el = await fixture<LyraFileTree>(html`<lr-file-tree></lr-file-tree>`);
    el.nodes = Array.from({ length: 10_001 }, (_, index) => ({ path: `file-${index}` }));
    await el.updateComplete;
    expect(el.dataTruncated).to.equal(true);
    expect(el.shadowRoot!.querySelector('[part="limit"]')?.textContent?.trim()).to.equal(
      'Only the first 10,000 items are shown.',
    );
    expect(getComputedStyle(el.shadowRoot!.querySelector('[part="limit"]')!).overflowWrap).to.equal('break-word');
    el.strings = { treeLimit: 'Showing {count} items only.' };
    await el.updateComplete;
    expect(el.shadowRoot!.querySelector('[part="limit"]')?.textContent?.trim()).to.equal(
      'Showing 10,000 items only.',
    );
    el.nodes = nodes;
    await el.updateComplete;
    expect(el.shadowRoot!.querySelector('[part="limit"]') === null).to.equal(true);
    expect(el.dataTruncated).to.equal(false);
  });

  it('reports the inspected-position ceiling even when sparse child entries are omitted', async () => {
    const children: FileTreeNode[] = [];
    children.length = 10_001;
    children[0] = { path: 'folder/retained.ts' };
    children[10_000] = { path: 'folder/omitted.ts' };
    const el = await fixture<LyraFileTree>(html`<lr-file-tree
      .nodes=${[{ path: 'folder', kind: 'directory', children }]}
    ></lr-file-tree>`);
    expect(el.nodes[0]!.children!.map((node) => node.path)).to.deep.equal(['folder/retained.ts']);
    expect(el.dataTruncated).to.equal(true);
    expect(el.shadowRoot!.querySelector('[part="limit"]')?.textContent?.trim()).to.equal(
      'Only the first 10,000 items are shown.',
    );
  });

  it('keeps the inner tree events inside the component', async () => {
    const wrapper = await fixture(html`<div><lr-file-tree .nodes=${nodes}></lr-file-tree></div>`);
    const el = wrapper.querySelector('lr-file-tree') as LyraFileTree;
    await el.updateComplete;
    const leaked: string[] = [];
    for (const name of [
      'lr-expand',
      'lr-after-expand',
      'lr-collapse',
      'lr-after-collapse',
      'lr-selection-change',
      'lr-lazy-load',
      'lr-lazy-change',
    ]) {
      wrapper.addEventListener(name, () => leaked.push(name));
    }
    const tree = el.shadowRoot!.querySelector<LyraTree>('lr-tree')!;
    const src = tree.querySelector<LyraTreeItem>('lr-tree-item')!;
    const afterExpand = oneEvent(src, 'lr-after-expand');
    src.expand();
    await afterExpand;
    src.select();
    const afterCollapse = oneEvent(src, 'lr-after-collapse');
    src.collapse();
    await afterCollapse;
    expect(leaked).to.deep.equal([]);
  });

  it('moves the roving tab stop to the row revealPath() focuses', async () => {
    const el = await fixture<LyraFileTree>(html`<lr-file-tree .nodes=${nodes}></lr-file-tree>`);
    expect(await el.revealPath('src/app.ts')).to.equal(true);
    const tree = el.shadowRoot!.querySelector<LyraTree>('lr-tree')!;
    await tree.updateComplete;
    const src = tree.querySelector<LyraTreeItem>('lr-tree-item')!;
    const [app] = src.childItems();
    expect(app!.tabIndex).to.equal(0);
    expect(src.tabIndex).to.equal(-1);
  });


  it('setChildren() fulfills a lazy directory in place without a nodes reassignment from the host', async () => {
    const el = (await fixture(html`<lr-file-tree></lr-file-tree>`)) as LyraFileTree;
    el.nodes = [{ path: 'lazy-dir', kind: 'directory', hasChildren: true }];
    await el.updateComplete;
    el.setChildren('lazy-dir', [{ path: 'lazy-dir/file.ts' }]);
    await el.updateComplete;
    const tree = el.shadowRoot!.querySelector('lr-tree')!;
    const dirItem = tree.data.find((i: { id: string }) => i.id === 'lazy-dir')!;
    expect(dirItem.children!.map((c: { id: string }) => c.id)).to.deep.equal(['lazy-dir/file.ts']);
  });

  it('revealPath() expands ancestors and resolves true for a real nested path', async () => {
    const el = (await fixture(html`<lr-file-tree></lr-file-tree>`)) as LyraFileTree;
    el.nodes = nodes;
    await el.updateComplete;
    const found = await el.revealPath('src/app.ts');
    expect(found).to.be.true;
  });

  it('revealPath() resolves false for an absent path', async () => {
    const el = (await fixture(html`<lr-file-tree></lr-file-tree>`)) as LyraFileTree;
    el.nodes = nodes;
    await el.updateComplete;
    expect(await el.revealPath('does/not/exist')).to.be.false;
  });

  it('fulfills a deeply nested lazy directory while retaining its ancestor siblings', async () => {
    const el = await fixture<LyraFileTree>(html`<lr-file-tree .nodes=${[
      { path: 'src', kind: 'directory', children: [
        { path: 'src/lib', kind: 'directory', children: [
          { path: 'src/lib/lazy', kind: 'directory', hasChildren: true },
          { path: 'src/lib/keep.ts' },
        ] },
        { path: 'src/app.ts' },
      ] },
      { path: 'README.md' },
    ]}></lr-file-tree>`);

    expect(await el.revealPath('src/lib/lazy')).to.equal(true);
    el.setChildren('src/lib/lazy', [{ path: 'src/lib/lazy/loaded.ts' }]);
    await el.updateComplete;
    const tree = el.shadowRoot!.querySelector<LyraTree>('lr-tree')!;
    await tree.updateComplete;

    expect(el.nodes.map((node) => node.path)).to.deep.equal(['src', 'README.md']);
    const src = required(el.nodes[0], 'src snapshot');
    expect(src.children?.map((node) => node.path)).to.deep.equal(['src/lib', 'src/app.ts']);
    const lib = required(src.children?.[0], 'lib snapshot');
    expect(lib.children?.map((node) => node.path)).to.deep.equal(['src/lib/lazy', 'src/lib/keep.ts']);
    expect(await el.revealPath('src/lib/lazy/loaded.ts')).to.equal(true);
    await tree.updateComplete;
    const srcRow = tree.querySelector<LyraTreeItem>('lr-tree-item')!;
    const loaded = srcRow.childItems()[0]!.childItems()[0]!.childItems()[0]!;
    expect(loaded.nodeId).to.equal('src/lib/lazy/loaded.ts');
    expect(deepActiveElementIn(document) === loaded, 'the newly revealed file receives focus').to.equal(true);
    expect(loaded.tabIndex).to.equal(0);
  });

  it('reveals over-budget descendants and forgets their projection when their ancestor collapses', async () => {
    const listing: FileTreeNode[] = [
      { path: 'src', kind: 'directory', children: [
        { path: 'src/lib', kind: 'directory', children: [{ path: 'src/lib/app.ts' }] },
      ] },
      { path: 'docs', kind: 'directory', children: [{ path: 'docs/index.md' }] },
      { path: 'vendor', kind: 'directory', children: Array.from({ length: 1_001 }, (_, index) => ({ path: `vendor/${index}.ts` })) },
    ];
    const el = await fixture<LyraFileTree>(html`<lr-file-tree .nodes=${listing}></lr-file-tree>`);
    expect(await el.revealPath('docs/index.md')).to.equal(true);
    expect(await el.revealPath('src/lib/app.ts')).to.equal(true);
    const tree = el.shadowRoot!.querySelector<LyraTree>('lr-tree')!;
    await tree.updateComplete;
    const src = tree.querySelector<LyraTreeItem>('lr-tree-item')!;
    expect(src.childItems()[0]!.childItems()[0]!.tabIndex).to.equal(0);

    src.collapse();
    await el.updateComplete;
    await tree.updateComplete;
    expect(tree.data[0]!.children).to.equal(undefined);
    expect(tree.data[1]!.children?.map((node) => node.id)).to.deep.equal(['docs/index.md']);

    src.expand();
    await el.updateComplete;
    await tree.updateComplete;
    const lib = src.childItems()[0]!;
    expect(lib.nodeId).to.equal('src/lib');
    expect(lib.expanded).to.equal(false);
    expect(lib.lazy).to.equal(true);
    expect(lib.childItems().length).to.equal(0);
    expect(el.dataTruncated).to.equal(false);
  });

  it('expandAll() projects loaded over-budget branches and reports the omitted rows', async () => {
    const listing: FileTreeNode[] = [
      { path: 'src', kind: 'directory', children: [
        { path: 'src/lib', kind: 'directory', children: [{ path: 'src/lib/app.ts' }] },
      ] },
      { path: 'vendor', kind: 'directory', children: Array.from({ length: 1_001 }, (_, index) => ({ path: `vendor/${index}.ts` })) },
    ];
    const el = await fixture<LyraFileTree>(html`<lr-file-tree .nodes=${listing}></lr-file-tree>`);
    expect(el.dataTruncated).to.equal(false);

    await el.expandAll();
    const tree = el.shadowRoot!.querySelector<LyraTree>('lr-tree')!;
    await tree.updateComplete;
    const src = tree.querySelector<LyraTreeItem>('lr-tree-item')!;
    expect(src.expanded).to.equal(true);
    expect(src.childItems()[0]!.expanded).to.equal(true);
    expect(src.childItems()[0]!.childItems()[0]!.nodeId).to.equal('src/lib/app.ts');
    expect(el.dataTruncated).to.equal(true);
    expect(tree.data.map((node) => node.id)).to.deep.equal(['src', 'vendor']);
  });

  it('is accessible with a nested, git-status-decorated tree', async () => {
    const el = (await fixture(html`<lr-file-tree></lr-file-tree>`)) as LyraFileTree;
    el.nodes = nodes;
    await el.updateComplete;
    await expect(el).to.be.accessible();
  });
});

// -- expandAll/collapseAll delegation to the embedded tree ------------------

it('delegates expandAll() and collapseAll() to the embedded lr-tree', async () => {
  const el = (await fixture(html`<lr-file-tree .nodes=${nodes}></lr-file-tree>`)) as LyraFileTree;
  await el.updateComplete;
  await el.expandAll();
  await el.updateComplete;
  const expanded = [...el.shadowRoot!.querySelectorAll('[aria-expanded]')].filter(
    (n) => n.getAttribute('aria-expanded') === 'true',
  );
  expect(expanded.length, 'expandAll opens every expandable row').to.be.greaterThan(0);

  el.collapseAll();
  await el.updateComplete;
  const stillOpen = [...el.shadowRoot!.querySelectorAll('[aria-expanded]')].filter(
    (n) => n.getAttribute('aria-expanded') === 'true',
  );
  expect(stillOpen.length).to.equal(0);
});

it('fails hostile array descriptors and record getters closed while retaining later valid siblings', async () => {
  const el = await fixture<LyraFileTree>(html`<lr-file-tree></lr-file-tree>`);
  const hostileLength = new Proxy([] as FileTreeNode[], {
    getOwnPropertyDescriptor(target, property) {
      if (property === 'length') throw new Error('hostile length descriptor');
      return Reflect.getOwnPropertyDescriptor(target, property);
    },
  });
  el.nodes = hostileLength;
  expect(el.nodes).to.deep.equal([]);

  const hostileRecord = new Proxy({ path: 'unreadable.ts' }, {
    get(target, property, receiver) {
      if (property === 'path') throw new Error('hostile path getter');
      return Reflect.get(target, property, receiver);
    },
  });
  const hostileEntryDescriptor = new Proxy(
    [{ path: 'skipped.ts' }, hostileRecord, { path: 'retained.ts' }],
    {
      getOwnPropertyDescriptor(target, property) {
        if (property === '0') throw new Error('hostile entry descriptor');
        return Reflect.getOwnPropertyDescriptor(target, property);
      },
    },
  );
  el.nodes = hostileEntryDescriptor;
  await el.updateComplete;

  expect(el.nodes.map((node) => node.path)).to.deep.equal(['retained.ts']);
  expect(el.shadowRoot!.querySelector('lr-tree')!.data.map((node: { id: string }) => node.id))
    .to.deep.equal(['retained.ts']);
});

it('ignores a parent re-render that rebinds the same nodes array', async () => {
  const container = document.createElement('div');
  document.body.append(container);
  const template = () => html`<lr-file-tree .nodes=${nodes}></lr-file-tree>`;
  render(template(), container);
  const el = container.querySelector('lr-file-tree') as LyraFileTree;
  await el.updateComplete;
  render(template(), container);
  expect(el.isUpdatePending).to.equal(false);
  container.remove();
});

it('keeps unchanged rows on their existing item objects when the selection moves', async () => {
  const listing: FileTreeNode[] = [
    { path: 'src', kind: 'directory', children: Array.from({ length: 20 }, (_, index) => ({ path: `src/f${index}.ts`, additions: index })) },
    { path: 'README.md' },
  ];
  const el = await fixture<LyraFileTree>(html`<lr-file-tree .nodes=${listing}></lr-file-tree>`);
  const tree = el.shadowRoot!.querySelector<LyraTree>('lr-tree')!;
  const src = tree.querySelector<LyraTreeItem>('lr-tree-item')!;
  src.expand();
  await el.updateComplete;
  await tree.updateComplete;
  const before = new Map(src.childItems().map((item) => [item.nodeId, item.item]));
  el.selectedPath = 'src/f3.ts';
  await el.updateComplete;
  await tree.updateComplete;
  const changed = src.childItems().filter((item) => before.get(item.nodeId) !== item.item).map((item) => item.nodeId);
  expect(changed).to.deep.equal(['src/f3.ts']);
});

describe('lr-file-tree bulk and reveal boundaries', () => {
  it('expandAll() opens every loaded directory and collapseAll() closes them again', async () => {
    const el = await fixture<LyraFileTree>(html`<lr-file-tree .nodes=${nodes}></lr-file-tree>`);
    const tree = el.shadowRoot!.querySelector<LyraTree>('lr-tree')!;
    const directory = () => tree.querySelector<LyraTreeItem>('lr-tree-item')!;
    expect(directory().expanded).to.equal(false);
    await el.expandAll();
    await tree.updateComplete;
    expect(directory().expanded).to.equal(true);
    el.collapseAll();
    await tree.updateComplete;
    expect(directory().expanded).to.equal(false);
  });

  it('setChildren() ignores a path that is not in the listing', async () => {
    const el = await fixture<LyraFileTree>(html`<lr-file-tree .nodes=${nodes}></lr-file-tree>`);
    const before = el.nodes;
    el.setChildren('missing/directory', [{ path: 'missing/directory/file.ts' }]);
    await el.updateComplete;
    expect(el.nodes === before).to.equal(true);
  });

  for (const timing of ['before the first render', 'with new nodes'] as const) {
    /** Runs `call` in the same task that assigns `nodes`; the wrapper keeps its promise unawaited. */
    const start = async <T>(call: (el: LyraFileTree) => T): Promise<{ el: LyraFileTree; result: T }> => {
      const stage = await fixture<HTMLDivElement>(html`<div></div>`);
      const el = document.createElement('lr-file-tree') as LyraFileTree;
      stage.append(el);
      if (timing === 'with new nodes') await el.updateComplete;
      el.nodes = nodes;
      return { el, result: call(el) };
    };
    const expanded = async (el: LyraFileTree) => {
      await el.updateComplete;
      const tree = el.shadowRoot!.querySelector<LyraTree>('lr-tree')!;
      await tree.updateComplete;
      return tree.querySelector<LyraTreeItem>('lr-tree-item')?.expanded ?? false;
    };

    it(`revealPath() and expandAll() called ${timing} wait for the render`, async () => {
      expect(await (await start(el => el.revealPath('src/app.ts'))).result).to.equal(true);
      const { el, result } = await start(tree => tree.expandAll());
      await result;
      expect(await expanded(el)).to.equal(true);
    });

    it(`drops calls made ${timing} when newer nodes, a collapse or a removal follow`, async () => {
      const replaced = await start(el => {
        const calls = [el.revealPath('src/app.ts'), el.expandAll()];
        el.nodes = [{ path: 'lib', kind: 'directory', children: [{ path: 'lib/a.ts' }] }];
        return Promise.all(calls);
      });
      expect((await replaced.result)[0]).to.equal(false);
      expect(await expanded(replaced.el)).to.equal(false);

      const collapsed = await start(el => {
        const pending = el.expandAll();
        el.collapseAll();
        return pending;
      });
      await collapsed.result;
      expect(await expanded(collapsed.el)).to.equal(false);

      const removed = await start(el => {
        const reveal = el.revealPath('src/app.ts');
        el.remove();
        return reveal;
      });
      expect(await removed.result).to.equal(false);
    });
  }
});

describe('.strings overrides (every localize() key)', () => {
  // `<lr-file-tree>` localizes 18 keys; each marker must reach the rendered DOM. treeLimit needs a
  // 10,001-node listing and is proven by the localized-notice test above.
  const statuses = ['added', 'modified', 'deleted', 'renamed', 'untracked', 'conflicted', 'ignored'] as const;
  const statusKey = (status: string) => `gitStatus${status[0]!.toUpperCase()}${status.slice(1)}`;
  const markers: Record<string, string> = {
    fileTreeLabel: 'FT-NAME',
    fileTreeDiffSummary: 'FT-DIFF +{additions}/-{deletions}',
    treeSourceError: 'FT-SOURCE-ERROR',
    retry: 'FT-RETRY',
    loading: 'FT-LOADING',
    noData: 'FT-EMPTY',
    treeSourceSummary: 'FT-SUMMARY {visible}/{total}',
    expand: 'FT-EXPAND',
    collapse: 'FT-COLLAPSE',
    ...Object.fromEntries(statuses.map((status) => [statusKey(status), `FT-${status.toUpperCase()}`])),
  };
  const text = (el: LyraFileTree, selector: string) =>
    Array.from(el.shadowRoot!.querySelectorAll(selector), (node) => node.textContent!.trim());

  function listing(values: readonly FileTreeNode[]): LyraHierarchySource<FileTreeNode, LyraHierarchyQuery> {
    let expanded = false;
    return { revision: 1, async project(request) {
      if (request.action.type === 'toggle') expanded = request.action.expanded;
      const item = (index: number) => {
        const value = values[index]!;
        const childCount = value.kind === 'directory' ? 1 : 0;
        return { key: value.path, value, parentKey: null, level: 1, position: index + 1, setSize: values.length,
          childCount, expanded: childCount > 0 && expanded, selected: false };
      };
      return { state: 'files', total: values.length, rows: { count: values.length, keyAt: (index: number) => values[index]!.path,
        indexOfKey: (key: string | number) => values.findIndex((value) => value.path === key), itemAt: item } };
    } };
  }

  it('routes the tree name, diff summary and every git status into source rows', async () => {
    const files: FileTreeNode[] = [
      { path: 'dir', kind: 'directory' },
      ...statuses.map((gitStatus, index) => ({ path: `f${index}.ts`, gitStatus, additions: index, deletions: 1 })),
    ];
    const el = await fixture<LyraFileTree>(html`<lr-file-tree .strings=${markers} .treeSource=${listing(files)}></lr-file-tree>`);
    const rowName = (key: string) =>
      el.shadowRoot!.querySelector(`[part~="source-row"][data-source-key="${key}"]`)?.getAttribute('aria-label') ?? '';
    await waitUntil(() => rowName('f6.ts') !== '', 'source rows never rendered');
    expect(el.shadowRoot!.querySelector('[role="tree"]')!.getAttribute('aria-label')).to.equal('FT-NAME');
    expect(text(el, '[part="source-status"]')).to.include('FT-SUMMARY 8/8');
    statuses.forEach((status, index) => {
      expect(rowName(`f${index}.ts`), status).to.contain(`FT-DIFF +${index}/-1`).and.contain(`FT-${status.toUpperCase()}`);
    });
    const toggle = () => el.shadowRoot!.querySelector<HTMLButtonElement>('[data-source-key="dir"] [part="source-toggle"]')!;
    expect(toggle().getAttribute('aria-label')).to.equal('FT-EXPAND');
    toggle().click();
    await waitUntil(() => toggle().getAttribute('aria-label') === 'FT-COLLAPSE', 'collapse name never rendered');
  });

  it('routes noData, loading, treeSourceError and retry into the matching source states', async () => {
    const empty = await fixture<LyraFileTree>(html`<lr-file-tree .strings=${markers} .treeSource=${listing([])}></lr-file-tree>`);
    await waitUntil(() => text(empty, '[part="source-status"]').includes('FT-EMPTY'), 'empty text never rendered');
    const pending: LyraHierarchySource<FileTreeNode, LyraHierarchyQuery> = { revision: 1, project: () => new Promise(() => undefined) };
    const loading = await fixture<LyraFileTree>(html`<lr-file-tree .strings=${markers} .treeSource=${pending}></lr-file-tree>`);
    await waitUntil(() => text(loading, '[part="source-status"]').includes('FT-LOADING'), 'loading text never rendered');
    const failed = await fixture<LyraFileTree>(html`<lr-file-tree .strings=${markers}></lr-file-tree>`);
    failed.treeSource = {} as unknown as NonNullable<LyraFileTree['treeSource']>;
    await failed.updateComplete;
    const error = failed.shadowRoot!.querySelector('[part~="source-error"]')!;
    const retry = error.querySelector('button')!.textContent!;
    expect(retry.trim()).to.equal('FT-RETRY');
    expect(error.textContent!.replace(retry, '').trim()).to.equal('FT-SOURCE-ERROR');
  });

  it('routes fileTreeLabel and noData into the object-data mode', async () => {
    // The object-data mode renders an inner <lr-tree>, so its empty state proves the overrides are forwarded.
    const el = await fixture<LyraFileTree>(html`<lr-file-tree .strings=${markers}></lr-file-tree>`);
    const tree = el.shadowRoot!.querySelector('lr-tree')!;
    await tree.updateComplete;
    expect(tree.shadowRoot!.querySelector('[part~="tree"]')!.getAttribute('aria-label')).to.equal('FT-NAME');
    expect(tree.shadowRoot!.querySelector('[part="empty"]')!.getAttribute('heading')).to.equal('FT-EMPTY');
  });
});

it('renders dotfile and directory names in a bidi-isolated label under RTL', async () => {
  const el = (await fixture(html`<lr-file-tree dir="rtl"></lr-file-tree>`)) as LyraFileTree;
  el.nodes = [{ path: '.gitignore' }];
  await el.updateComplete;
  const tree = el.shadowRoot!.querySelector('lr-tree')!;
  await tree.updateComplete;
  const row = tree.querySelector<LyraTreeItem>('lr-tree-item')!;
  await row.updateComplete;
  const label = row.shadowRoot!.querySelector<HTMLElement>('[part="label"]')!;
  expect(label.textContent).to.equal('.gitignore');
  expect(getComputedStyle(label).unicodeBidi).to.equal('plaintext');
});

describe('file-tree catalog invalidation, bulk toggle guards, reentrancy, setChildren truncation, and whitespace', () => {
  it('refreshes memoized treeItems when a locale catalog is registered after mount', async () => {
    expectLocaleFallback('x-test-ft', [
      'fileTreeDiffSummary',
      'fileTreeLabel',
      'fileTypeCode',
      'fileTypeFile',
      'gitStatusModified',
      'noData',
    ]);
    const el = await fixture<LyraFileTree>(
      html`<lr-file-tree
        lang="x-test-ft"
        .nodes=${[{ path: 'changed.ts', gitStatus: 'modified', additions: 4, deletions: 1 }]}
      ></lr-file-tree>`,
    );
    const tree = el.shadowRoot!.querySelector<LyraTree>('lr-tree')!;
    await tree.updateComplete;
    expect(tree.data[0]?.description).to.equal('+4 -1');
    expect(tree.data[0]?.badges?.[0]?.label).to.equal('Modified');

    registerLyraLocale('x-test-ft', {
      fileTreeDiffSummary: 'FT +{additions}/-{deletions}',
      gitStatusModified: 'FT-MODIFIED',
    });
    await waitUntil(
      () => tree.data[0]?.description === 'FT +4/-1',
      'memoized treeItems did not refresh after locale registration',
    );
    await tree.updateComplete;
    expect(tree.data[0]?.badges?.[0]?.label).to.equal('FT-MODIFIED');
  });

  it('invalidates an over-budget expandAll() on nodes replacement, treeSource switch, disconnect, and adoption', async () => {
    const overBudget = (): FileTreeNode[] => [
      { path: 'dir', kind: 'directory', children: [{ path: 'dir/a.ts' }, { path: 'dir/b.ts' }] },
    ];
    const settleTree = async (el: LyraFileTree): Promise<LyraTree> => {
      await el.updateComplete;
      const tree = el.shadowRoot!.querySelector<LyraTree>('lr-tree')!;
      await tree.updateComplete;
      return tree;
    };

    const replaced = await fixture<LyraFileTree>(
      html`<lr-file-tree max-nodes="2" .nodes=${overBudget()}></lr-file-tree>`,
    );
    const pendingReplace = replaced.expandAll();
    replaced.nodes = [{ path: 'next', kind: 'directory', children: [{ path: 'next/c.ts' }] }];
    await pendingReplace;
    const replacedTree = await settleTree(replaced);
    expect(replacedTree.querySelector<LyraTreeItem>('lr-tree-item')!.expanded).to.equal(false);

    const switched = await fixture<LyraFileTree>(
      html`<lr-file-tree max-nodes="2" .nodes=${overBudget()}></lr-file-tree>`,
    );
    const pendingSwitch = switched.expandAll();
    switched.treeSource = { revision: 1, project: () => new Promise(() => undefined) };
    switched.treeSource = undefined;
    await pendingSwitch;
    const switchedTree = await settleTree(switched);
    expect(switchedTree.querySelector<LyraTreeItem>('lr-tree-item')!.expanded).to.equal(false);

    const detached = await fixture<LyraFileTree>(
      html`<lr-file-tree max-nodes="2" .nodes=${overBudget()}></lr-file-tree>`,
    );
    const hostParent = detached.parentElement!;
    const pendingDetach = detached.expandAll();
    detached.remove();
    hostParent.append(detached);
    await pendingDetach;
    const detachedTree = await settleTree(detached);
    expect(detachedTree.querySelector<LyraTreeItem>('lr-tree-item')!.expanded).to.equal(false);

    const adopted = await fixture<LyraFileTree>(
      html`<lr-file-tree max-nodes="2" .nodes=${overBudget()}></lr-file-tree>`,
    );
    const iframe = document.createElement('iframe');
    document.body.append(iframe);
    try {
      const pendingAdopt = adopted.expandAll();
      iframe.contentDocument!.body.append(iframe.contentDocument!.adoptNode(adopted));
      await pendingAdopt;
      const adoptedTree = await settleTree(adopted);
      expect(adoptedTree.querySelector<LyraTreeItem>('lr-tree-item')!.expanded).to.equal(false);
    } finally {
      adopted.remove();
      iframe.remove();
    }
  });

  it('lets a newer reentrant nodes assignment win and preserves malformed truncation in setChildren()', async () => {
    const el = await fixture<LyraFileTree>(html`<lr-file-tree></lr-file-tree>`);
    const reentrant = new Proxy([{ path: 'old.ts' }], {
      getOwnPropertyDescriptor(target, property) {
        if (property === '0') el.nodes = [{ path: 'new.ts' }];
        return Reflect.getOwnPropertyDescriptor(target, property);
      },
    });
    el.nodes = reentrant;
    expect(el.nodes.map((node) => node.path)).to.deep.equal(['new.ts']);

    el.nodes = [{ path: 'dir', kind: 'directory', hasChildren: true }];
    await el.updateComplete;
    el.setChildren('dir', []);
    await el.updateComplete;
    expect(el.dataTruncated).to.equal(false);

    el.setChildren('dir', null as unknown as FileTreeNode[]);
    await el.updateComplete;
    expect(el.nodes[0]!.children).to.deep.equal([]);
    expect(el.dataTruncated).to.equal(true);

    el.nodes = [{ path: 'dir', kind: 'directory', hasChildren: true }];
    await el.updateComplete;
    expect(el.dataTruncated).to.equal(false);
    const hostileLength = new Proxy([] as FileTreeNode[], {
      getOwnPropertyDescriptor(target, property) {
        if (property === 'length') throw new Error('hostile children length');
        return Reflect.getOwnPropertyDescriptor(target, property);
      },
    });
    el.setChildren('dir', hostileLength);
    await el.updateComplete;
    expect(el.nodes[0]!.children).to.deep.equal([]);
    expect(el.dataTruncated).to.equal(true);
  });

  it('renders no template whitespace inside file-tree base under white-space: pre', async () => {
    const wrapper = await fixture<HTMLDivElement>(
      html`<div><lr-file-tree .nodes=${nodes}></lr-file-tree></div>`,
    );
    wrapper.style.whiteSpace = 'pre';
    const el = wrapper.querySelector<LyraFileTree>('lr-file-tree')!;
    await el.updateComplete;
    expect(
      renderedTemplateWhitespace(el.shadowRoot!, { allow: (text) => text.getRootNode() !== el.shadowRoot }),
    ).to.deep.equal([]);
  });
});

it('keeps the readable files when a directory hands over children that can no longer be read', async () => {
  const revoked = Proxy.revocable<FileTreeNode[]>([], {});
  revoked.revoke();
  const el = await fixture<LyraFileTree>(html`<lr-file-tree aria-label="Files"
    .nodes=${[{ path: 'broken', kind: 'directory', children: revoked.proxy }, { path: 'README.md' }]}></lr-file-tree>`);
  await el.updateComplete;
  const ids = (): string[] => [...el.shadowRoot!.querySelectorAll<LyraTreeItem>('lr-tree-item')].map((item) => item.item?.id ?? '');
  await waitUntil(() => ids().length > 0);
  expect(ids()).to.include('README.md');
  el.nodes = revoked.proxy;
  await el.updateComplete;
  expect(ids()).to.deep.equal([]);
});

describe('legacy onNodeSelect reentrancy guard', () => {
  it('suppresses stale lr-file-open when an lr-file-select listener mutates nodes, changes selectedPath, or disconnects', async () => {
    const runCase = async (mutate: (el: LyraFileTree) => void): Promise<number> => {
      const el = await fixture<LyraFileTree>(html`
        <lr-file-tree selected-path="README.md" .nodes=${nodes}></lr-file-tree>
      `);
      let opens = 0;
      el.addEventListener('lr-file-select', () => mutate(el), { once: true });
      el.addEventListener('lr-file-open', () => { opens += 1; });
      const tree = el.shadowRoot!.querySelector('lr-tree')!;
      tree.dispatchEvent(new CustomEvent('lr-node-select', { detail: { nodeId: 'README.md' }, bubbles: true, composed: true }));
      return opens;
    };

    expect(await runCase((el) => { el.nodes = []; })).to.equal(0);
    expect(await runCase((el) => { el.selectedPath = null; })).to.equal(0);
    expect(await runCase((el) => { el.remove(); })).to.equal(0);
    expect(await runCase((el) => {
      el.treeSource = { project: () => new Promise(() => { /* still loading */ }) } as unknown as NonNullable<LyraFileTree['treeSource']>;
    })).to.equal(0);
    expect(await runCase(() => {})).to.equal(1);
  });
});

describe('lr-file-tree stale ids', () => {
  it('ignores events and reveals for unknown paths and abandons a reveal on disconnect', async () => {
    const el = await fixture<LyraFileTree>(html`<lr-file-tree aria-label="Files" .nodes=${[
      { path: 'src', kind: 'directory', children: [{ path: 'src/a.ts' }] },
    ] as FileTreeNode[]}></lr-file-tree>`);
    const seen: string[] = [];
    for (const name of ['lr-file-select', 'lr-load-children']) el.addEventListener(name, () => seen.push(name));
    const tree = el.shadowRoot!.querySelector<LyraTree>('lr-tree')!;
    tree.dispatchEvent(new CustomEvent('lr-node-select', { detail: { nodeId: 'gone' }, bubbles: true }));
    tree.dispatchEvent(new CustomEvent('lr-node-toggle', { detail: { nodeId: 'gone', expanded: true }, bubbles: true }));
    tree.dispatchEvent(new CustomEvent('lr-lazy-load', { detail: { item: { nodeId: 'gone' } }, bubbles: true }));
    expect(seen).to.deep.equal([]);
    expect(await el.revealPath('src/missing.ts')).to.equal(false);
    expect(await el.revealPath('src/a.ts')).to.equal(true);
    const pending = el.revealPath('src/a.ts');
    el.remove();
    expect(await pending).to.equal(false);
  });
});

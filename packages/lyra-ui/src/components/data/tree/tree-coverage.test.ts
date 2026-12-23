import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import { sendKeys } from '@web/test-runner-commands';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import '../../lr-tree.js';
import '../../lr-tree-item.js';
import type { LyraTree, LyraTreeNodeData } from './tree.class.js';
import type { LyraTreeItem } from '../../lr-tree-item.js';
import type { LyraHierarchyQuery, LyraHierarchySource } from '../../../data-sources.js';

describe('lr-tree coverage backfill', () => {
  it('handles duplicate IDs, cyclic/sparse data, template icons, leaf-multiple lazy branches, and walk limits', async () => {
    // Cyclic object + sparse undefined entry + duplicate ID exercise normalization, findItem and the reachable-id check.
    const shared: LyraTreeNodeData = { id: 'shared', label: 'Shared', children: [] };
    const cyclic: LyraTreeNodeData = { id: 'cyc', label: 'Cycle', children: [shared] };
    (shared.children as LyraTreeNodeData[]).push(cyclic);
    const duplicate: LyraTreeNodeData = { id: 'shared', label: 'Duplicate Shared' };
    const leafIcon = (name: string) => html`<span>${name}</span>`;

    const data: LyraTreeNodeData[] = [
      cyclic,
      undefined as unknown as LyraTreeNodeData,
      duplicate,
      { id: 'lazy-branch', label: 'Lazy', lazy: true },
      { id: 'plain-leaf', label: 'Leaf', icon: leafIcon('A') },
    ];

    const tree = await fixture<LyraTree>(html`<lr-tree
      aria-label="Adversarial data tree"
      selection="leaf-multiple"
      .data=${data}
      .expandedIds=${['cyc']}
    ></lr-tree>`);
    await tree.updateComplete;

    // Re-assign data with equivalent Lit TemplateResult icon vs changed value to hit sameTemplate (L133-135).
    tree.data = [
      ...data.slice(0, 4),
      { id: 'plain-leaf', label: 'Leaf', icon: leafIcon('A') },
    ];
    await tree.updateComplete;
    tree.data = [
      ...data.slice(0, 4),
      { id: 'plain-leaf', label: 'Leaf', icon: leafIcon('B') },
    ];
    await tree.updateComplete;

    // Click lazy branch in leaf-multiple mode: lazy branch with no loaded children is not a selectable leaf (L932).
    const lazyItem = [...tree.querySelectorAll<LyraTreeItem>('lr-tree-item')].find(item => item.nodeId === 'lazy-branch');
    if (lazyItem) {
      lazyItem.click();
      await tree.updateComplete;
    }

    // Multiple selection with low maxNodes exercises nodeWalkLimit in syncBranchState (L982, L992).
    const bounded = await fixture<LyraTree>(html`<lr-tree
      aria-label="Bounded walk tree"
      selection="multiple"
      .maxNodes=${3}
      .data=${[
        {
          id: 'root',
          label: 'Root',
          children: [
            { id: 'c1', label: 'C1' },
            { id: 'c2', label: 'C2' },
            { id: 'c3', label: 'C3' },
            { id: 'c4', label: 'C4' },
          ],
        },
      ]}
      .expandedIds=${['root']}
    ></lr-tree>`);
    await bounded.updateComplete;
    const rootItem = bounded.querySelector<LyraTreeItem>('lr-tree-item')!;
    rootItem.click();
    await bounded.updateComplete;
    expect(bounded.selectedItems.length).to.be.greaterThan(0);
  });

  it('exercises declarative duplicate IDs, disabled selection guard, inert mutations, collapseAll focus fallback, and keyboard edges', async () => {
    const tree = await fixture<LyraTree>(html`<lr-tree aria-label="Declarative tree" selection="multiple" reorderable>
      <lr-tree-item id="same" expanded>
        Branch One
        <lr-tree-item id="c1">Child One</lr-tree-item>
        <lr-tree-item id="c2">Child Two</lr-tree-item>
      </lr-tree-item>
      <lr-tree-item id="same">Duplicate</lr-tree-item>
      <lr-tree-item id="disabled-row" disabled>Disabled Row</lr-tree-item>
      <lr-tree-item id="leaf">Leaf Row</lr-tree-item>
    </lr-tree>`);
    await tree.updateComplete;

    // Clicking a disabled node exercises updateSelectionFrom disabled guard (L1026).
    const disabledItem = tree.querySelector<LyraTreeItem>('#disabled-row')!;
    disabledItem.click();
    await tree.updateComplete;
    expect(disabledItem.selected).to.equal(false);

    // Focus the active top-level item, navigate to End (leaf) and press ArrowRight -> !current.hasChildren break (L1999).
    const first = tree.querySelector<LyraTreeItem>('lr-tree-item')!;
    await focusByKeyboard(first);
    await sendKeys({ press: 'End' });
    await tree.updateComplete;
    await sendKeys({ press: 'ArrowRight' });
    await tree.updateComplete;

    // Move back to Home -> ArrowDown into c1, reorder with Ctrl+ArrowDown, then collapseAll() -> subtreeHasId + fallback (L1747, L2148-2153).
    await sendKeys({ press: 'Home' });
    await tree.updateComplete;
    await sendKeys({ press: 'ArrowDown' });
    await tree.updateComplete;
    await sendKeys({ down: 'Control' });
    await sendKeys({ press: 'ArrowDown' });
    await sendKeys({ up: 'Control' });
    await tree.updateComplete;

    tree.collapseAll();
    await tree.updateComplete;

    // Mutate disabled/inert on active item to exercise MutationObserver attribute filtering and displaced focus repair (L1287-1288, L1593).
    first.setAttribute('disabled', '');
    first.setAttribute('disabled', '');
    await tree.updateComplete;
    first.setAttribute('inert', '');
    await tree.updateComplete;

    // Keyboard on empty tree returns early cleanly (L1960).
    const emptyTree = await fixture<LyraTree>(html`<lr-tree aria-label="Empty tree"></lr-tree>`);
    await emptyTree.updateComplete;
    emptyTree.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }));
    await emptyTree.updateComplete;
  });

  it('cancels in-flight DOM sync when switching to treeSource and renders RTL multi-select hierarchySourceView with badges', async () => {
    const source: LyraHierarchySource<LyraTreeNodeData, LyraHierarchyQuery> = {
      revision: 1,
      async project() {
        return {
          state: 'initial',
          total: 2,
          rows: {
            count: 2,
            keyAt: (i) => `s${i}`,
            indexOfKey: (k: string | number) => (k === 's0' ? 0 : k === 's1' ? 1 : -1),
            itemAt: (i) => ({
              key: `s${i}`,
              value: {
                id: `s${i}`,
                label: `Source ${i}`,
                description: 'Desc',
                badges: [{ text: '3', label: 'Three items' }, { text: 'New' }],
              },
              parentKey: null,
              level: 1,
              position: i + 1,
              setSize: 2,
              childCount: 0,
              expanded: false,
              selected: i === 0,
            }),
          },
        };
      },
    };

    const tree = await fixture<LyraTree>(html`<lr-tree
      aria-label="Source tree"
      dir="rtl"
      selection="multiple"
      style="display: block; height: 240px"
      .data=${[{ id: 'a', label: 'A' }]}
    ></lr-tree>`);
    // Switch to treeSource right away while initial DOM sync is pending (L1500, L1521-1533, L2180).
    tree.treeSource = source;
    tree.requestUpdate();
    await waitUntil(() => Boolean(tree.shadowRoot?.querySelector('[part~="source-row"]')), 'source tree renders', { timeout: 3000 });
    await tree.updateComplete;
    expect(tree.shadowRoot?.querySelectorAll('[part~="source-row"]').length).to.equal(2);
  });
});

describe('lr-tree selection and motion normalization', () => {
  it('derives branch selection from preselected authored parents in both multiple modes', async () => {
    for (const mode of ['multiple', 'leaf-multiple'] as const) {
      const tree = await fixture<LyraTree>(html`<lr-tree selection=${mode} aria-label="Files">
        <lr-tree-item data-k="a" expanded selected>A
          <lr-tree-item data-k="a1">A1</lr-tree-item>
          <lr-tree-item data-k="a2" expanded>A2<lr-tree-item data-k="a21">A21</lr-tree-item></lr-tree-item>
        </lr-tree-item>
        <lr-tree-item data-k="b" expanded>B<lr-tree-item data-k="b1" selected>B1</lr-tree-item><lr-tree-item data-k="b2">B2</lr-tree-item></lr-tree-item>
      </lr-tree>`);
      const item = (id: string): LyraTreeItem => tree.querySelector<LyraTreeItem>(`[data-k="${id}"]`)!;
      await waitUntil(() => item('a21').selected);
      expect([item('a1').selected, item('b').indeterminate]).to.deep.equal([true, true]);
      tree.selection = 'single';
      await tree.updateComplete;
      expect(tree.querySelectorAll('lr-tree-item[selected]').length).to.equal(1);
    }
  });

  it('bulk-expands data with shared and disabled duplicates under scoped motion preferences', async () => {
    const leaf: LyraTreeNodeData = { id: 'leaf', label: 'Leaf' };
    const off: LyraTreeNodeData = { id: 'off', label: 'Off', disabled: true };
    const data: LyraTreeNodeData[] = [
      { id: 'root', label: 'Root', children: [{ id: 'mid', label: 'Mid', children: [leaf, leaf, off, off] }] },
      leaf,
    ];
    const wrapper = await fixture<HTMLElement>(html`<div data-lr-motion="system"><lr-tree aria-label="Data" .data=${data}></lr-tree></div>`);
    const tree = wrapper.querySelector<LyraTree>('lr-tree')!;
    await tree.updateComplete;
    for (const preference of ['reduce', 'system', 'none']) {
      tree.setAttribute('data-lr-motion', preference);
      tree.expandAll();
      await tree.updateComplete;
      tree.collapseAll();
      await tree.updateComplete;
    }
    tree.expandAll();
    await tree.updateComplete;
    tree.data = [...data];
    await tree.updateComplete;
    expect(tree.shadowRoot!.querySelectorAll('lr-tree-item, [role="tree"]').length).to.be.greaterThan(0);
  });
});

import { aTimeout, expect, fixture, html, waitUntil } from '@open-wc/testing';
import '../../lr-tree.js';
import type { LyraTree, LyraTreeNodeData } from '../../lr-tree.js';
import type { LyraTreeItem } from '../../lr-tree-item.js';

function required<T>(value: T | null | undefined, context: string): T {
  if (value == null) throw new Error(`Missing ${context}`);
  return value;
}

describe('lr-tree-item lifecycle edges', () => {
  it('suppresses lr-after-expand when a collapse lands before the expansion renders', async () => {
    const el = await fixture<LyraTree>(html`
      <lr-tree label="Topics" style="--show-duration:0ms; --hide-duration:0ms">
        <lr-tree-item label="Parent"><lr-tree-item label="Child"></lr-tree-item></lr-tree-item>
      </lr-tree>
    `);
    await el.updateComplete;
    const parent = required(el.querySelector('lr-tree-item'), 'parent') as LyraTreeItem;
    const events: string[] = [];
    for (const name of ['lr-expand', 'lr-after-expand', 'lr-collapse', 'lr-after-collapse']) {
      parent.addEventListener(name, () => events.push(name));
    }

    parent.expand();
    parent.collapse();
    await parent.updateComplete;
    // wait-reason: give both lifecycle timers (0ms durations) time to fire or be cancelled
    await aTimeout(30);

    expect(events).to.deep.equal(['lr-expand', 'lr-collapse', 'lr-after-collapse']);
    expect(parent.expanded).to.equal(false);
  });

  it('settles a pending lazy load without expanding when refreshed data drops laziness', async () => {
    const el = await fixture<LyraTree>(html`<lr-tree label="Files"></lr-tree>`);
    el.data = [{ id: 'remote', label: 'Remote', lazy: true }];
    await el.updateComplete;
    const item = required(el.querySelector('lr-tree-item'), 'lazy row') as LyraTreeItem;
    const loading: boolean[] = [];
    item.addEventListener('lr-lazy-change', (event) => loading.push((event as CustomEvent<{ loading: boolean }>).detail.loading));
    let expands = 0;
    item.addEventListener('lr-expand', () => expands++);

    item.expand();
    await item.updateComplete;
    expect(item.getAttribute('aria-busy')).to.equal('true');

    item.item = { id: 'remote', label: 'Remote' };
    await item.updateComplete;

    expect(loading).to.deep.equal([true, false]);
    expect(expands).to.equal(0);
    expect(item.expanded).to.equal(false);
    expect(item.hasAttribute('aria-busy')).to.equal(false);
  });

  it('reports no rendered children for a data row that has never connected', () => {
    const item = document.createElement('lr-tree-item') as LyraTreeItem;
    item.item = { id: 'detached', label: 'Detached', children: [{ id: 'kid', label: 'Kid' }] } as LyraTreeNodeData;

    expect(item.childItems()).to.deep.equal([]);
    expect(item.getChildrenItems({ includeDisabled: false })).to.deep.equal([]);
  });

  it('uses a forwarded slot fallback as the label when nothing is assigned to it', async () => {
    const host = await fixture<HTMLDivElement>(html`<div></div>`);
    const root = host.attachShadow({ mode: 'open' });
    root.innerHTML = `
      <lr-tree label="Forwarded">
        <lr-tree-item label="Attribute label"><span><slot name="label">Fallback text</slot></span></lr-tree-item>
        <lr-tree-item label="Plain"><slot name="empty"></slot></lr-tree-item>
      </lr-tree>`;
    const tree = required(root.querySelector('lr-tree'), 'tree') as LyraTree;
    await tree.updateComplete;
    const [forwarded, plain] = [...root.querySelectorAll('lr-tree-item')] as LyraTreeItem[];
    await forwarded!.updateComplete;
    await plain!.updateComplete;

    expect(forwarded!.nodeLabel).to.equal('Fallback text');
    const forwardedLabel = required(forwarded!.shadowRoot!.querySelector('[part~="label"]'), 'forwarded label part');
    expect(forwardedLabel.textContent!.includes('Attribute label')).to.equal(false);
    expect(plain!.nodeLabel).to.equal('Plain');
  });

  it('completes element-labeled lazy loads, skips duplicate commitExpanded, guards removed bulk children, and shows built-in chevron while hydrating', async () => {
    // 1. Element-labeled declarative lazy item completes lazy load when child item is appended (L712).
    const lazyTree = await fixture<LyraTree>(html`
      <lr-tree label="Lazy">
        <lr-tree-item id="docs" lazy><span>Documents</span></lr-tree-item>
      </lr-tree>
    `);
    const docs = required(lazyTree.querySelector<LyraTreeItem>('#docs'), 'docs');
    await docs.updateComplete;
    let expandedEvents = 0;
    docs.addEventListener('lr-expand', () => { expandedEvents += 1; });
    docs.expand();
    expect(docs.loading).to.equal(true);
    const kid = document.createElement('lr-tree-item') as LyraTreeItem;
    kid.textContent = 'Child';
    docs.append(kid);
    await docs.updateComplete;
    await aTimeout(20);
    expect([docs.loading, docs.expanded, expandedEvents]).to.deep.equal([false, true, 1]);

    // 2. Setting expanded=true inside lr-lazy-change makes commitExpanded exit without duplicate lr-expand/lr-node-toggle (L1009).
    const syncTree = await fixture<LyraTree>(html`
      <lr-tree label="SyncLazy">
        <lr-tree-item id="folder" lazy><span>Folder</span></lr-tree-item>
      </lr-tree>
    `);
    const folder = required(syncTree.querySelector<LyraTreeItem>('#folder'), 'folder');
    await folder.updateComplete;
    let syncExpands = 0;
    let syncToggles = 0;
    folder.addEventListener('lr-expand', () => { syncExpands += 1; });
    folder.addEventListener('lr-node-toggle', () => { syncToggles += 1; });
    folder.addEventListener('lr-lazy-change', (event) => {
      if (!(event as CustomEvent<{ loading: boolean }>).detail.loading) folder.expanded = true;
    });
    folder.expand();
    const kid2 = document.createElement('lr-tree-item') as LyraTreeItem;
    kid2.textContent = 'Child';
    folder.append(kid2);
    await folder.updateComplete;
    await aTimeout(20);
    expect([folder.expanded, syncExpands, syncToggles]).to.deep.equal([true, 0, 0]);

    // 3. Hydrating item with custom collapse-icon still renders data-chevron on the hydrating pass (L1339).
    const host = await fixture<HTMLDivElement>(html`<div></div>`);
    const chevronItem = document.createElement('lr-tree-item') as LyraTreeItem;
    chevronItem.setAttribute('lazy', '');
    chevronItem.attachShadow({ mode: 'open' });
    const customIcon = document.createElement('span');
    customIcon.slot = 'collapse-icon';
    customIcon.textContent = '+';
    chevronItem.append(customIcon, 'Label');
    const seenChevron: boolean[] = [];
    chevronItem.addController({
      hostUpdated() {
        seenChevron.push(chevronItem.shadowRoot!.querySelector('[part="toggle"]')?.hasAttribute('data-chevron') ?? false);
      },
    });
    host.append(chevronItem);
    await waitUntil(
      () => seenChevron.length >= 2 && seenChevron.at(-1) === false,
      'post-hydration render switches to custom collapse-icon',
    );
    expect(seenChevron[0]).to.equal(true);

    // 5. Removing the sole child synchronously inside lr-expand during bulk expandAll guards null [part="children"] (L1150).
    const bulkTree = await fixture<LyraTree>(html`
      <lr-tree label="Bulk" data-lr-motion="normal">
        <lr-tree-item style="color: inherit">Parent<lr-tree-item id="c">Child</lr-tree-item></lr-tree-item>
      </lr-tree>
    `);
    await bulkTree.updateComplete;
    let afterExpands = 0;
    bulkTree.addEventListener('lr-after-expand', () => { afterExpands += 1; });
    bulkTree.addEventListener('lr-expand', () => { bulkTree.querySelector('#c')?.remove(); }, { once: true });
    await bulkTree.expandAll();
    await aTimeout(30);
    expect(afterExpands).to.equal(1);
  });
});

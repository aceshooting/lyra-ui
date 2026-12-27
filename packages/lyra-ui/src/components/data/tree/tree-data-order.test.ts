import { expect, fixture, html } from '@open-wc/testing';
import { twoFrames } from '../../../../test/frames.js';
import '../../lr-tree.js';
import type { LyraTreeItem } from '../../lr-tree-item.js';
import type { LyraTree, LyraTreeNodeData } from './tree.class.js';

/** New data, a bulk call, a listener and a kept item in one task, in each form of the tree. */
const forms = { 'a small tree': [5, 'first'], 'the visible rows of a windowed tree': [550, 'first'], 'the unmounted rows of a windowed tree': [550, 'last'] } as const;
const leaf = (id: string): LyraTreeNodeData => ({ id, label: `Leaf ${id}` });
const branch = (extra: Partial<LyraTreeNodeData> = {}): LyraTreeNodeData =>
  ({ id: 'folder', label: 'Folder', children: [{ id: 'inner', label: 'Inner', children: [leaf('deep')] }], ...extra });

async function settled(tree: LyraTree): Promise<void> {
  await tree.updateComplete; await twoFrames(); await tree.updateComplete;
}
const items = (root: ParentNode): LyraTreeItem[] => [...root.querySelectorAll<LyraTreeItem>('lr-tree-item')]
  .flatMap((item) => [item, ...(item.shadowRoot ? items(item.shadowRoot) : [])]);
const row = (tree: LyraTree, id = 'folder'): LyraTreeItem | undefined => items(tree).find((item) => item.nodeId === id);
/** The shown row, scrolled in when it is outside the window. */
async function shown(tree: LyraTree, id = 'folder'): Promise<LyraTreeItem> {
  const port = tree.parentElement!;
  for (const top of [0, port.scrollHeight]) {
    if (row(tree, id)) break;
    port.scrollTop = top;
    await twoFrames(); await settled(tree);
  }
  return row(tree, id)!;
}

for (const [form, [count, place]] of Object.entries(forms)) {
  const leaves = Array.from({ length: count }, (_, index) => leaf(`n${index}`));
  const data = (...nodes: LyraTreeNodeData[]): LyraTreeNodeData[] => (place === 'first' ? [...nodes, ...leaves] : [...leaves, ...nodes]);
  const mount = async (node: LyraTreeNodeData): Promise<{ tree: LyraTree; log: string[] }> => {
    const port = await fixture<HTMLElement>(html`<div style="height: 300px; overflow: auto">
      <lr-tree label="Rows" data-lr-motion="reduce"></lr-tree></div>`);
    const tree = port.querySelector<LyraTree>('lr-tree')!;
    tree.data = data(node);
    await settled(tree);
    const log: string[] = [];
    for (const type of ['lr-expand', 'lr-collapse', 'lr-after-expand', 'lr-after-collapse'] as const)
      tree.addEventListener(type, () => log.push(type));
    tree.addEventListener('lr-node-toggle', (event) => log.push(`toggle ${event.detail.nodeId} ${event.detail.expanded}`));
    tree.addEventListener('lr-bulk-toggle', (event) => log.push(`bulk ${event.detail.expanded} ${[...event.detail.nodeIds].sort().join()}`));
    return { tree, log };
  };
  const state = async (tree: LyraTree): Promise<boolean[]> => {
    const folder = await shown(tree);
    return [folder.expanded, folder.getAttribute('aria-expanded') === 'true', Boolean(row(tree, 'inner')?.expanded)];
  };

  describe(`the order of new data and actions in ${form}`, () => {
    const changes: Record<string, () => LyraTreeNodeData> = {
      'the same state': () => branch({ label: 'Fresh' }),
      'a closed branch': () => branch({ expanded: false }),
      'an open branch': () => branch({ expanded: true }),
      'open branches on both levels': () => branch({ expanded: true, children: [{ id: 'inner', label: 'Inner', expanded: true, children: [leaf('deep')] }] }),
      'another branch below it': () => branch({ children: [{ id: 'other', label: 'Other', children: [leaf('deep')] }] }),
      'no children': () => ({ id: 'folder', label: 'Folder' }),
    };
    for (const start of [undefined, false, true]) {
      for (const [name, change] of Object.entries(changes)) {
        for (const act of ['expandAll', 'collapseAll'] as const) {
          it(`${act}() right after data with ${name} does what it does later (first ${start})`, async () => {
            const run = async (wait: boolean): Promise<unknown[]> => {
              const { tree, log } = await mount(branch(start === undefined ? {} : { expanded: start }));
              tree.data = data(change());
              if (wait) await settled(tree);
              await tree[act]();
              await settled(tree);
              const states = await state(tree);
              if (change().children) expect(states[0]).to.equal(act === 'expandAll');
              return [states, log];
            };
            // Side by side: both mostly wait for the same frames.
            const [atOnce, later] = await Promise.all([run(false), run(true)]);
            expect(atOnce).to.deep.equal(later);
          });
        }
      }
    }

    it('follows two bulk calls and two changes in one task', async () => {
      const { tree } = await mount(branch());
      const calls = [tree.expandAll()];
      tree.data = data(branch({ expanded: false }));
      calls.push(tree.expandAll(), tree.collapseAll());
      tree.data = data(branch({ expanded: true }));
      calls.push(tree.collapseAll());
      await Promise.all(calls); await settled(tree);
      expect((await state(tree))[0]).to.equal(false);
      tree.data = data(branch({ expanded: false }));
      await tree.expandAll(); await settled(tree);
      expect(await state(tree)).to.deep.equal([true, true, true]);
    });

    for (const [write, wanted] of [['expanded = true', true], ['expanded = false', false], ['expand()', true], ['collapse()', false]] as const) {
      const apply = (item: LyraTreeItem): void => {
        if (write === 'expand()') item.expand();
        else if (write === 'collapse()') item.collapse();
        else item.expanded = wanted;
      };
      for (const from of [false, true]) {
        for (const to of [undefined, false, true]) {
          const next = (): LyraTreeNodeData[] => data(branch({ label: 'Fresh', ...(to === undefined ? {} : { expanded: to }) }));
          it(`keeps ${write} on an item right after its data went from ${from} to ${to}`, async () => {
            const { tree } = await mount(branch({ expanded: from }));
            const item = await shown(tree);
            tree.data = next();
            apply(item);
            await settled(tree);
            expect([(await shown(tree)) === item, item.item!.label, ...(await state(tree)).slice(0, 2)]).to.deep.equal([true, 'Fresh', wanted, wanted]);
          });
          it(`keeps ${write} on the item of a bulk event after its data went to ${to} (first ${from})`, async () => {
            const { tree } = await mount(branch());
            if (from) { await tree.expandAll(); await settled(tree); }
            let item: LyraTreeItem | undefined;
            const listen = (event: CustomEvent<{ item: LyraTreeItem }>): void => {
              if (item || event.detail.item.nodeId !== 'folder') return;
              item = event.detail.item;
              tree.data = next();
              apply(item);
            };
            tree.addEventListener(from ? 'lr-collapse' : 'lr-expand', listen as EventListener);
            await tree[from ? 'collapseAll' : 'expandAll']();
            await settled(tree);
            expect([(await shown(tree)) === item, item!.item!.label, ...(await state(tree)).slice(0, 2)]).to.deep.equal([true, 'Fresh', wanted, wanted]);
          });
        }
      }
    }

    for (const act of ['expandAll', 'collapseAll'] as const) {
      it(`${act}() in a listener after new data acts on that data`, async () => {
        const { tree } = await mount(branch());
        if (act === 'expandAll') { await tree.expandAll(); await settled(tree); }
        let done = false;
        const calls: Promise<void>[] = [];
        tree.addEventListener(act === 'expandAll' ? 'lr-collapse' : 'lr-expand', () => {
          if (done) return;
          done = true;
          tree.data = data(branch({ expanded: act !== 'expandAll' }));
          calls.push(tree[act]());
        });
        (await shown(tree))[act === 'expandAll' ? 'collapse' : 'expand']();
        await Promise.all(calls); await settled(tree);
        expect((await state(tree))[0]).to.equal(act === 'expandAll');
      });
    }

    for (const read of ['at the event', 'afterwards']) {
      for (const between of ['in one task', 'with a render between']) {
        it(`separates an item read ${read} from a branch that takes over its id ${between}`, async () => {
          const { tree, log } = await mount(branch());
          let detail: { readonly item: LyraTreeItem } | undefined;
          let kept: LyraTreeItem | undefined;
          tree.addEventListener('lr-expand', (event) => {
            if (detail) return;
            detail = event.detail;
            if (read === 'at the event') kept = detail.item;
          });
          await tree.expandAll(); await settled(tree);
          tree.data = [];
          if (between !== 'in one task') await settled(tree);
          const other: LyraTreeNodeData = { id: 'folder', label: 'Other', expanded: true, children: [leaf('b')] };
          tree.data = [other, ...leaves];
          await settled(tree);
          kept ??= detail!.item;
          expect([kept.item!.label, kept.isConnected, row(tree)!.item!.label, row(tree)!.expanded]).to.deep.equal(['Folder', false, 'Other', true]);
          log.length = 0;
          kept.collapse(); kept.expanded = true; kept.expanded = false;
          await settled(tree);
          expect([row(tree)!.expanded, log.length]).to.deep.equal([true, 0]);
        });
      }
    }

    it('separates a kept inner item from a branch that takes over its id in one task', async () => {
      const { tree } = await mount(branch({ expanded: true }));
      const kept = await shown(tree, 'inner');
      tree.data = data(branch({ expanded: true, children: [leaf('b')] }));
      tree.data = data(branch({ expanded: true, children: [{ id: 'inner', label: 'Other', expanded: true, children: [leaf('b')] }] }));
      await settled(tree);
      kept.collapse(); kept.expanded = false;
      await settled(tree);
      const inner = await shown(tree, 'inner');
      expect([inner === kept, inner.item!.label, inner.expanded]).to.deep.equal([false, 'Other', true]);
    });
  });
}

/** Branches with one leaf each: nested rows for the small count, a window for the large one. */
const many = (count: number, extra: Partial<LyraTreeNodeData> = {}, prefix = 'b'): LyraTreeNodeData[] => Array.from({ length: count }, (_, index) =>
  ({ id: `${prefix}${index}`, label: `Branch ${index}`, ...extra, children: [leaf(`${prefix}${index}-0`)] }));
const names = (count: number, prefix = 'b'): string[] => many(count, {}, prefix).map((node) => node.id).sort();

for (const [form, count] of [['small', 10], ['windowed', 300]] as const) {
  describe(`a bulk call and a listener of a ${form} tree`, () => {
    const mount = async (data: LyraTreeNodeData[]): Promise<{ tree: LyraTree; toggled: string[] }> => {
      const port = await fixture<HTMLElement>(html`<div style="height: 300px; overflow: auto">
        <lr-tree label="Rows" data-lr-motion="reduce"></lr-tree></div>`);
      const tree = port.querySelector<LyraTree>('lr-tree')!;
      tree.data = data;
      await settled(tree);
      const toggled: string[] = [];
      tree.addEventListener('lr-node-toggle', (event) => toggled.push(event.detail.nodeId));
      return { tree, toggled };
    };
    // wait-reason: only work that never ends reaches this limit.
    const inTime = (work: Promise<unknown>): Promise<string> => Promise.race([
      work.then(() => 'settled'), new Promise<string>((resolve) => { setTimeout(() => resolve('pending'), 2000); }),
    ]);

    for (const act of ['expandAll', 'collapseAll'] as const) {
      for (const at of [1, count - 1]) {
        it(`${act}() ends without further events when the tree is removed at event ${at}`, async () => {
          const { tree, toggled } = await mount(many(count, { expanded: act === 'collapseAll' }));
          const port = tree.parentElement!;
          const [begin, after] = act === 'expandAll' ? ['lr-expand', 'lr-after-expand'] as const : ['lr-collapse', 'lr-after-collapse'] as const;
          let begun = 0;
          let late = 0;
          tree.addEventListener(begin, () => { if (++begun === at) tree.remove(); });
          tree.addEventListener(after, () => { if (!tree.isConnected) late += 1; });
          expect(await inTime(tree[act]())).to.equal('settled');
          expect(await inTime(tree.updateComplete)).to.equal('settled');
          expect([begun, toggled.length, late]).to.deep.equal([at, at, 0]);
          port.append(tree);
          expect(await inTime(settled(tree))).to.equal('settled');
          toggled.length = 0;
          await tree[act === 'expandAll' ? 'collapseAll' : 'expandAll'](); await settled(tree);
          // An interrupted opening keeps what it opened; closing had already closed the data.
          expect(toggled.length).to.equal(act === 'expandAll' ? at : count);
        });
      }
    }

    it('settles after a removed tree got rows that never were in the document', async () => {
      const { tree } = await mount(many(count));
      const port = tree.parentElement!;
      tree.remove();
      tree.data = many(count, { expanded: true }, 'n');
      expect(await inTime(tree.updateComplete)).to.equal('settled');
      port.append(tree);
      await settled(tree);
      expect(row(tree, 'n0')!.expanded && row(tree, 'n0-0') !== undefined).to.equal(true);
    });

    it('opens the data of a tree that has not rendered yet', async () => {
      const port = await fixture<HTMLElement>(html`<div style="height: 300px; overflow: auto"></div>`);
      const tree = document.createElement('lr-tree') as LyraTree;
      tree.label = 'Rows';
      port.append(tree);
      tree.data = many(count);
      let opened: string[] = [];
      tree.addEventListener('lr-bulk-toggle', (event) => { opened = [...event.detail.nodeIds].sort(); });
      await tree.expandAll(); await settled(tree);
      expect(opened).to.deep.equal(names(count));
      expect(row(tree, 'b0')!.expanded).to.equal(true);
    });

    for (const other of [10, 300]) {
      it(`opens the branches of ${other} new nodes assigned in the same task`, async () => {
        const { tree, toggled } = await mount(many(count));
        tree.data = many(other, {}, 'n');
        await tree.expandAll(); await settled(tree);
        expect(toggled.sort()).to.deep.equal(names(other, 'n'));
      });

      it(`goes on with ${other} new nodes that a listener assigns`, async () => {
        const { tree, toggled } = await mount(many(count));
        tree.addEventListener('lr-node-toggle', () => { tree.data = [...many(5), ...many(other, {}, 'n')]; }, { once: true });
        await tree.expandAll(); await settled(tree);
        expect(toggled.sort()).to.deep.equal([...names(5), ...names(other, 'n')].sort());
        expect(row(tree, 'b0')!.expanded).to.equal(true);
      });
    }

    it('goes on after a listener loaded a lazy branch at once', async () => {
      const { tree, toggled } = await mount(many(count).map((node, index) => (index === 5 ? { id: 'b5', label: 'Lazy', lazy: true } : node)));
      tree.addEventListener('lr-lazy-load', () => { tree.data = many(count); });
      await tree.expandAll(); await settled(tree);
      expect(toggled.sort()).to.deep.equal(names(count));
    });

    it('does not open a branch again that a listener closed with new data', async () => {
      const { tree, toggled } = await mount(many(count));
      tree.addEventListener('lr-expand', (event) => {
        if (event.detail.item.nodeId !== 'b2') return;
        tree.data = tree.data.map((node) => (node.id === 'b2' ? { ...node, expanded: false } : node));
      });
      await tree.expandAll(); await settled(tree);
      expect(row(tree, 'b2')!.expanded).to.equal(false);
      expect(toggled.filter((id) => id === 'b2').length).to.equal(1);
      expect(toggled.sort()).to.deep.equal(names(count));
    });

    it('ends when every event brings a new branch', async () => {
      const { tree, toggled } = await mount(many(count));
      let next = 0;
      tree.maxNodes = 1000;
      tree.addEventListener('lr-expand', () => { if (next < 40) tree.data = [...tree.data, ...many(1, {}, `n${next++}-`)]; });
      expect(await inTime(tree.expandAll())).to.equal('settled');
      expect(toggled.length).to.equal(count + 40);
    });

    it('names a lazy branch in lr-bulk-toggle that a listener filled at once', async () => {
      const sub: LyraTreeNodeData = { id: 'sub', label: 'Sub', children: [leaf('sub-0')] };
      const { tree } = await mount(many(count).map((node, index) => (index === 5 ? { id: 'b5', label: 'Lazy', lazy: true } : node)));
      tree.addEventListener('lr-lazy-load', () => { tree.data = many(count).map((node, index) => (index === 5 ? { ...node, children: [sub] } : node)); });
      let opened: string[] = [];
      tree.addEventListener('lr-bulk-toggle', (event) => { opened = [...event.detail.nodeIds].sort(); });
      await tree.expandAll(); await settled(tree);
      expect(opened).to.deep.equal([...names(count), 'sub'].sort());
    });

    for (const at of [1, 3]) {
      it(`collapseAll() reports no row that new data removed at event ${at}`, async () => {
        const { tree, toggled } = await mount(many(count, { expanded: true }));
        const begun: string[] = [];
        const ended: string[] = [];
        tree.addEventListener('lr-collapse', (event) => { if (begun.push(event.detail.item.nodeId) === at) tree.data = []; });
        tree.addEventListener('lr-after-collapse', (event) => ended.push(event.detail.item.nodeId));
        await tree.collapseAll(); await settled(tree);
        expect([begun.length, toggled.length]).to.deep.equal([at, at]);
        expect(ended.length).to.be.at.most(at);
        expect(items(tree).length).to.equal(0);
      });
    }

    for (const other of [10, 300]) {
      it(`collapseAll() goes on with ${other} new open nodes and the kept ones`, async () => {
        const { tree, toggled } = await mount(many(count, { expanded: true }));
        let closed: string[] = [];
        tree.addEventListener('lr-bulk-toggle', (event) => { closed = [...event.detail.nodeIds].sort(); });
        tree.addEventListener('lr-collapse', () => {
          tree.data = [...many(5, { expanded: true }), ...many(other, { expanded: true }, 'n')];
        }, { once: true });
        await tree.collapseAll(); await settled(tree);
        const first = `b${count - 1}`;
        const expected = [first, ...names(5), ...names(other, 'n')].sort();
        expect(toggled.sort()).to.deep.equal(expected);
        expect(closed).to.deep.equal(expected);
        expect(items(tree).filter((item) => item.expanded).length).to.equal(0);
        toggled.length = 0;
        await tree.collapseAll(); await settled(tree);
        expect(toggled.length).to.equal(0);
      });
    }

    it('collapseAll() closes a branch that a listener removed and brought back open', async () => {
      const { tree, toggled } = await mount(many(count, { expanded: true }));
      tree.addEventListener('lr-collapse', () => { tree.data = []; tree.data = many(3, { expanded: true }); }, { once: true });
      await tree.collapseAll(); await settled(tree);
      expect(toggled.sort()).to.deep.equal([`b${count - 1}`, ...names(3)].sort());
      expect(items(tree).filter((item) => item.expanded).length).to.equal(0);
    });

    it('collapseAll() keeps a branch open that a listener opened again with new data', async () => {
      const { tree, toggled } = await mount(many(count, { expanded: true }));
      const last = `b${count - 1}`;
      tree.addEventListener('lr-node-toggle', () => {
        tree.data = tree.data.map((node) => (node.id === last ? { ...node, expanded: false } : node));
        tree.data = tree.data.map((node) => (node.id === last ? { ...node, expanded: true } : node));
      }, { once: true });
      await tree.collapseAll(); await settled(tree);
      expect(toggled.sort()).to.deep.equal(names(count));
      await tree.collapseAll(); await settled(tree);
      expect(toggled.length).to.equal(count + 1);
    });

    it('collapseAll() ends when every event brings a new open branch', async () => {
      const { tree } = await mount(many(count, { expanded: true }));
      let next = 0;
      // Room for 20 more branches: every event assigns all nodes again.
      tree.maxNodes = count * 2 + 40;
      tree.addEventListener('lr-collapse', () => { tree.data = [...tree.data, ...many(1, { expanded: true }, `n${next++}-`)]; });
      expect(await inTime(tree.collapseAll())).to.equal('settled');
      expect(next).to.be.greaterThan(count);
    });

    it('reports an open branch that is hidden when everything closes', async () => {
      const { tree, toggled } = await mount(many(count, { expanded: true }));
      const hidden = row(tree, 'b0')!;
      hidden.hidden = true;
      await settled(tree);
      const others: string[] = [];
      let bulk: string[] = [];
      for (const type of ['lr-collapse', 'lr-after-collapse'] as const)
        tree.addEventListener(type, (event) => { if (event.detail.item.nodeId === 'b0') others.push(type); });
      tree.addEventListener('lr-bulk-toggle', (event) => { bulk = [...event.detail.nodeIds].sort(); });
      await tree.collapseAll(); await settled(tree);
      expect(others).to.deep.equal(['lr-collapse', 'lr-after-collapse']);
      expect(toggled.sort()).to.deep.equal(names(count));
      expect(bulk).to.deep.equal(names(count));
      expect(hidden.expanded).to.equal(false);
    });
  });
}

import { expect, fixture, html } from '@open-wc/testing';
import '../../lr-tree.js';
import type { LyraTree, LyraTreeNodeData } from '../../lr-tree.js';
import type { LyraTreeItem } from '../../lr-tree-item.js';

it('works on one live view per helper however often an update asks for it', async () => {
  const data = (label: string): LyraTreeNodeData[] => Array.from({ length: 60 }, (_, i) => ({ id: `n${i}`, label: `${label} ${i}` }));
  const tree = await fixture<LyraTree>(html`<lr-tree label="Files" selection="multiple" .data=${data('First')}></lr-tree>`);
  await tree.updateComplete;
  const seam = tree as unknown as Record<string, () => object>;
  const calls: Record<string, object[]> = {};
  for (const name of ['syncHost', 'selectionHost', 'bulkHost']) {
    const original = seam[name]!;
    const seen: object[] = (calls[name] = []);
    seam[name] = function (this: LyraTree) {
      const view = original.call(this);
      seen.push(view);
      return view;
    };
  }
  tree.data = data('Second');
  await tree.updateComplete;
  tree.expandAll();
  await tree.updateComplete;
  expect(calls['syncHost']!.length, 'the update asks for the view more than once').to.be.greaterThan(1);
  for (const [name, views] of Object.entries(calls)) expect(new Set(views).size, `${name} of ${views.length} calls`).to.equal(1);
  const items = [...tree.querySelectorAll<LyraTreeItem>('lr-tree-item')];
  expect(items.length).to.equal(60);
  await items[59]!.updateComplete;
  expect(items[59]!.shadowRoot!.querySelector('[part="label"]')!.textContent).to.contain('Second 59');
});

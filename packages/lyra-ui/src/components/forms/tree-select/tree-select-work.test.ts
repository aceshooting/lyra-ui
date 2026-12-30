import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import type { LyraTreeSelect } from './tree-select.class.js';
import '../../lr-tree-select.js';

const nodes = (prefix: string) =>
  Array.from({ length: 30 }, (_, group) => ({
    id: `g${group}`,
    label: `${prefix} Équipe ${group}`,
    children: Array.from({ length: 10 }, (_, index) => ({ id: `g${group}-${index}`, label: `Élodie ${group}-${index}` })),
  }));

it('searches the tree again only when its nodes, its query or its open branches change', async () => {
  const el = await fixture<LyraTreeSelect>(html`<lr-tree-select label="Team" searchable multiple cascade="both"
    .nodes=${nodes('A')}></lr-tree-select>`);
  await el.show();
  const search = el.shadowRoot!.querySelector<HTMLInputElement>('[part="search-input"]')!;
  const rows = () => [...el.shadowRoot!.querySelectorAll<HTMLElement>('[role="treeitem"]')];
  search.value = 'elodie';
  search.dispatchEvent(new Event('input', { bubbles: true }));
  await el.updateComplete;
  expect(rows().length).to.equal(330);

  const native = String.prototype.normalize;
  let folds = 0;
  String.prototype.normalize = function (form?: string) {
    folds++;
    return native.call(this, form);
  };
  try {
    for (let press = 0; press < 3; press++) {
      search.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true, cancelable: true }));
      await el.updateComplete;
    }
  } finally {
    String.prototype.normalize = native;
  }
  expect(rows().findIndex((row) => row.hasAttribute('data-active'))).to.equal(3);
  expect(folds, 'three arrow keys').to.be.below(10);

  rows()[1]!.click();
  await el.updateComplete;
  expect(rows()[1]!.getAttribute('aria-checked')).to.equal('true');
  expect(rows()[0]!.getAttribute('aria-checked'), 'its branch').to.equal('mixed');
  el.nodes = nodes('B');
  await el.updateComplete;
  expect(rows()[0]!.textContent).to.contain('B Équipe 0');
});

it('shows a branch that loads, fails and loads again', async () => {
  const el = await fixture<LyraTreeSelect>(html`<lr-tree-select label="Team"
    .nodes=${[{ id: 'lazy', label: 'Lazy', hasChildren: true }]}></lr-tree-select>`);
  let settle: { resolve(children: { id: string; label: string }[]): void; reject(error: Error): void };
  el.loadChildren = () => new Promise((resolve, reject) => { settle = { resolve, reject }; });
  await el.show();
  const row = () => el.shadowRoot!.querySelector<HTMLElement>('[role="treeitem"]')!;
  row().querySelector<HTMLElement>('[part="toggle"]')!.click();
  await el.updateComplete;
  expect(row().getAttribute('aria-busy')).to.equal('true');
  settle!.reject(new Error('offline'));
  await waitUntil(() => row().hasAttribute('data-load-error'), 'the failed branch');
  expect(row().hasAttribute('aria-busy')).to.equal(false);
  el.shadowRoot!.querySelector<HTMLElement>('[part="retry-button"]')!.click();
  await el.updateComplete;
  expect(row().getAttribute('aria-busy')).to.equal('true');
  settle!.resolve([{ id: 'child', label: 'Child' }]);
  await waitUntil(() => el.shadowRoot!.querySelectorAll('[role="treeitem"]').length === 2, 'the loaded branch');
});

it('shows a retry that starts and another load that fails in one render', async () => {
  const el = await fixture<LyraTreeSelect>(html`<lr-tree-select label="Team"
    .nodes=${['a', 'b'].map((id) => ({ id, label: id, hasChildren: true }))}></lr-tree-select>`);
  const fail = new Map<string, () => void>();
  el.loadChildren = (node) => new Promise((_resolve, reject) => { fail.set(node.id, () => reject(new Error('offline'))); });
  await el.show();
  const marks = (): boolean[][] => [...el.shadowRoot!.querySelectorAll('[role="treeitem"]')]
    .map((row) => [row.hasAttribute('aria-busy'), row.hasAttribute('data-load-error')]);
  const toggle = (index: number): void => el.shadowRoot!.querySelectorAll<HTMLElement>('[part="toggle"]')[index]!.click();
  toggle(0);
  fail.get('a')!();
  await waitUntil(() => marks()[0]![1], 'the first branch failed');
  toggle(1);
  await el.updateComplete;
  expect(marks()).to.deep.equal([[false, true], [true, false]]);

  const held = el as unknown as { scheduleUpdate(): unknown };
  const { scheduleUpdate } = held;
  let open!: () => void;
  const gate = new Promise<void>((resolve) => { open = resolve; });
  held.scheduleUpdate = async function (this: unknown) {
    await gate;
    return scheduleUpdate.call(this);
  };
  el.shadowRoot!.querySelector<HTMLElement>('[part="retry-button"]')!.click();
  fail.get('b')!();
  await new Promise((resolve) => setTimeout(resolve));
  expect(marks(), 'nothing rendered yet').to.deep.equal([[false, true], [true, false]]);
  held.scheduleUpdate = scheduleUpdate;
  open();
  await el.updateComplete;
  expect(marks()).to.deep.equal([[true, false], [false, true]]);
});

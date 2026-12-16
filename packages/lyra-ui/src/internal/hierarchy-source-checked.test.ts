import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import type { LyraHierarchyRow } from '../data-sources.js';
import '../components/lr-tree.js';

type Host = HTMLElement & { updateComplete: Promise<unknown>; treeSource: unknown };

function provider(states: readonly (LyraHierarchyRow<unknown>['selectionState'])[]): unknown {
  const rows = states.map((selectionState, index): LyraHierarchyRow<unknown> => ({
    key: `k${index}`, value: { id: `k${index}`, label: `Row ${index}` }, parentKey: null, level: 1,
    position: index + 1, setSize: states.length, childCount: 0, expanded: false, selected: false,
    ...(selectionState === undefined ? {} : { selectionState }),
  }));
  return {
    revision: 1,
    async project() {
      return { state: 'one', total: rows.length, rows: { count: rows.length, keyAt: (i: number) => rows[i]!.key, itemAt: (i: number) => rows[i]!, indexOfKey: (key: string) => rows.findIndex((row) => row.key === key) } };
    },
  };
}

describe('provider rows with a selection state', () => {
  it('state aria-checked as true, false or mixed on every such row', async () => {
    const el = await fixture<Host>(html`<lr-tree label="Rows"></lr-tree>`);
    el.treeSource = provider(['all', 'none', 'partial']);
    await waitUntil(() => el.shadowRoot!.querySelectorAll('[part~="source-row"]').length === 3, 'rows render');
    const checked = [...el.shadowRoot!.querySelectorAll('[part~="source-row"]')].map((row) => row.getAttribute('aria-checked'));
    expect(checked).to.deep.equal(['true', 'false', 'mixed']);
  });

  it('leave aria-checked off a row without one', async () => {
    const el = await fixture<Host>(html`<lr-tree label="Rows"></lr-tree>`);
    el.treeSource = provider([undefined, undefined]);
    await waitUntil(() => el.shadowRoot!.querySelectorAll('[part~="source-row"]').length === 2, 'rows render');
    const checked = [...el.shadowRoot!.querySelectorAll('[part~="source-row"]')].map((row) => row.getAttribute('aria-checked'));
    expect(checked).to.deep.equal([null, null]);
  });
});

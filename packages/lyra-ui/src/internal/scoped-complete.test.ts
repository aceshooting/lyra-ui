import { expect, waitUntil } from '@open-wc/testing';
import { loadScopedRegistry } from '../utilities/scoped-registry-loader.js';
import { supportsScopedRegistries } from '../utilities/scoped-registry.js';
import { setFlagUrlResolver } from '../components/media/flag/flag-url-resolver.js';
import { LyraTree } from '../components/data/tree/tree.class.js';
import { LyraTreeItem } from '../components/data/tree/tree-item.class.js';

type Host = HTMLElement & { updateComplete: Promise<unknown> };
interface Case { tag: string; parts: readonly string[]; props: object; act?: (el: Host) => void }

const nodes = ['a', 'b'].map((id) => ({ id, label: `Row ${id}` }));
const cases: readonly Case[] = [
  { tag: 'lr-knowledge-graph-explorer', parts: ['lr-path-strip', 'lr-entity-card', 'lr-neighbor-list'],
    props: { nodes, edges: [{ source: 'a', target: 'b' }], path: ['a', 'b'], selectedNodeId: 'a' } },
  { tag: 'lr-tool-timeline', parts: ['lr-tool-approval-dialog'],
    props: { entries: [{ id: 'a', name: 'search', args: { a: 1 }, status: 'pending', needsApproval: true }] } },
  { tag: 'lr-phone-input', parts: ['lr-flag'],
    props: { label: 'Phone', flags: true, defaultCountry: 'LU', countries: [{ code: 'LU', callingCode: '352' }] } },
  { tag: 'lr-eval-run', parts: ['lr-markdown', 'lr-code-block'],
    props: { examples: [{ id: 'a', input: { text: 'Hello' }, output: { text: 'a = 1', format: 'code' }, status: { kind: 'complete' } }] },
    act: (el) => { Reflect.set(el.shadowRoot!.querySelector('lr-details')!, 'open', true); } },
];

describe('a complete scoped registry', () => {
  before(function () { if (!supportsScopedRegistries()) this.skip(); });

  for (const { tag, parts, props, act } of cases) {
    it(`gives ${tag} its parts and registers nothing for the page`, async () => {
      setFlagUrlResolver(async () => 'data:image/svg+xml,%3Csvg xmlns="http://www.w3.org/2000/svg"/%3E');
      const scope = await loadScopedRegistry([tag]);
      const el = scope.createElement(tag) as unknown as Host;
      Object.assign(el, props);
      document.body.append(el);
      try {
        await el.updateComplete;
        act?.(el);
        for (const part of parts) {
          await waitUntil(() => el.shadowRoot!.querySelector(part) instanceof scope.registry.get(part)!, `${part} of the scope`);
        }
        await el.updateComplete;
        // wait-reason: a load for the page would end in a later task.
        await Promise.all([import('../utilities/defined.js'), new Promise((resolve) => { setTimeout(resolve, 300); })]);
        expect([tag, ...parts].filter((name) => customElements.get(name)), 'registered for the page').to.deep.equal([]);
      } finally { el.remove(); }
    });
  }

  const row = { key: 'b', value: { id: 'b', label: 'b' }, parentKey: null, level: 1, position: 1, setSize: 1, childCount: 0, expanded: false, selected: false };
  const rows = { count: 1, keyAt: () => 'b', indexOfKey: (key: string) => (key === 'b' ? 0 : -1), itemAt: () => row };

  it('reveals a row for a call made before the element is connected, and settles without a connection', async () => {
    const scope = await loadScopedRegistry(['lr-tree']);
    const create = (): LyraTree => {
      const el = scope.createElement('lr-tree') as unknown as LyraTree;
      Object.assign(el, { label: 'Files', treeSource: {
        revision: 1,
        project: async (request: { action: { type: string } }) => ({ state: 'one', total: 1, rows, ...(request.action.type === 'reveal' ? { focusIndex: 0 } : {}) }),
      } });
      return el;
    };
    const el = create();
    const revealed = el.revealSourceKey('b');
    document.body.append(el);
    try {
      expect(await revealed, 'connected in the same task').to.equal(true);
      expect(await create().revealSourceKey('b'), 'never connected').to.equal(false);
    } finally { el.remove(); }
  });

  for (const connectedFirst of [false, true]) {
    it(`is not assumed for ${connectedFirst ? 'a connected' : 'a new'} element of a plain registry, whose own content is global`, async () => {
      const registry = new CustomElementRegistry();
      registry.define('lr-tree', class extends LyraTree {});
      registry.define('lr-tree-item', class extends LyraTreeItem {});
      const root = document.createElement('div').attachShadow({ mode: 'open', customElementRegistry: registry } as ShadowRootInit);
      root.innerHTML = '<lr-tree label="Files"></lr-tree>';
      const el = root.firstElementChild as Host;
      if (connectedFirst) document.body.append(root.host);
      Object.assign(el, { treeSource: {
        revision: 1,
        project: async () => ({ state: 'one', total: 1, rows }),
      } });
      document.body.append(root.host);
      try {
        await waitUntil(() => customElements.get('lr-virtual-list'), 'the page gets the list that the global content needs');
        await el.updateComplete;
        await waitUntil(() => el.shadowRoot!.querySelector('[part~="source-row"]')?.textContent?.includes('b'), 'the source row renders');
        expect(el.shadowRoot!.querySelector('[part="source-error"]') === null, 'no error').to.equal(true);
      } finally { root.host.remove(); }
    });
  }
});

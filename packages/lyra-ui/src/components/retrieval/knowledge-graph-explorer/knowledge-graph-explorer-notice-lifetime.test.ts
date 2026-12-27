import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import '../../lr-knowledge-graph-explorer.js';
import type { LyraKnowledgeGraphExplorer } from '../../lr-knowledge-graph-explorer.js';
import type { GraphSource, LyraGraph } from '../graph/graph.class.js';
import type { LyraPopover } from '../../overlays/overlay/popover.class.js';
import { defineLazyChildren } from '../../../internal/lazy-children.js';
import { sinkTexts } from '../../../../test/announcements.js';
import { captureConsoleWarnings } from '../../../../test/expected-dev-warnings.js';
import { resetMouse, sendMouse } from '../../../../test/wtr-mouse.js';
import { oncePerPage } from '../../../../test/once-per-page.js';

const row = (key: string) => ({ key, order: Number(key.slice(5)), value: { kind: 'node' as const, value: { id: key.slice(5), type: 'person', label: `Node ${key.slice(5)}` } } });
const createSource = (revision: number): GraphSource => ({
  revision,
  records: {
    revision,
    query: async () => ({ rows: ['node:0', 'node:1'].map(row), total: 2, summary: { nodes: 2, edges: 0 } }),
    lookup: async (keys: readonly string[]) => keys.map(row),
    locate: async (key: string) => Number(key.slice(5)),
  },
  scene: async ({ includeKeys }: { includeKeys: readonly string[] }) => ({
    nodes: includeKeys.map((key) => ({ key, value: { ...row(key).value.value, position: { x: 0, y: 0, z: 0 } } })),
    edges: [], total: { nodes: 2, edges: 0 }, coverage: 'neighborhood', worldBounds: null,
  }),
}) as unknown as GraphSource;

const MESSAGE = 'This component could not be loaded.';
const notice = (el: Element): Element | null => el.shadowRoot!.querySelector('[part="load-error"]');
const spoken = (): number => sinkTexts('assertive').filter((text) => text === MESSAGE).length;
const pause = (ms = 200): Promise<void> => new Promise((resolve) => { setTimeout(resolve, ms); });

// Its own file: the popover registers once per page, and here it must be missing until the last case.
describe('the notice about details that cannot open', () => {
  it('goes when the activation it belongs to ends, also before the failure', async function () {
    this.timeout(20_000);
    let hold: Promise<void> | undefined;
    defineLazyChildren('knowledge-graph-explorer-popover', { popover: () => (hold ?? Promise.resolve()).then(() => { throw new Error('offline'); }) });
    await captureConsoleWarnings(async () => {
      const el = await fixture<LyraKnowledgeGraphExplorer>(html`<lr-knowledge-graph-explorer view="list"
        .nodeTypes=${[{ id: 'person', label: 'Person' }]} .graphSource=${createSource(1)}></lr-knowledge-graph-explorer>`);
      const record = () => el.shadowRoot!.querySelector('[part="graph"]')?.shadowRoot!.querySelector<HTMLButtonElement>('[data-source-key="node:1"]') ?? null;
      const parent = el.parentElement!;
      const ends: [string, () => void, (() => void)?][] = [
        ['a hidden type', () => { el.hiddenTypes = ['person']; }, () => { el.hiddenTypes = []; }],
        ['another selection', () => { el.selectedNodeId = '0'; }],
        ['another source', () => { el.graphSource = createSource(2); }],
        ['a reconnect', () => { el.remove(); parent.append(el); }],
      ];
      for (const [name, end, restore] of ends) {
        await waitUntil(() => record() !== null, `the records before ${name}`, { timeout: 5000 });
        record()!.click();
        await waitUntil(() => notice(el) !== null, `the notice before ${name}`);
        end();
        await waitUntil(() => notice(el) === null, `the notice goes with ${name}`);
        restore?.();
      }
      for (const [name, end, restore] of ends) {
        await waitUntil(() => record() !== null, `the records before ${name}`, { timeout: 5000 });
        await pause();
        let release!: () => void;
        hold = new Promise((resolve) => { release = resolve; });
        const before = spoken();
        record()!.click();
        await waitUntil(() => el.selectedNodeId === '1', 'the selection');
        await pause();
        end();
        // `updateComplete` waits for the held load as well.
        await pause(50);
        release();
        await pause();
        expect(notice(el) === null, `a failure after ${name} says nothing`).to.equal(true);
        expect(spoken()).to.equal(before);
        restore?.();
      }
    });
  });

  it('shows after a click on a canvas node, and each further click asks again', async () => {
    const rejects: (() => void)[] = [];
    defineLazyChildren('knowledge-graph-explorer-popover', {
      popover: () => new Promise((_resolve, reject) => { rejects.push(() => { reject(new Error('offline')); }); }),
    });
    await captureConsoleWarnings(async () => {
      const el = await fixture<LyraKnowledgeGraphExplorer>(html`<lr-knowledge-graph-explorer renderer="canvas"
        .nodes=${[{ id: 'a', label: 'Alpha' }, { id: 'b', label: 'Beta' }]}
        .edges=${[{ id: 'e1', source: 'a', target: 'b' }]}></lr-knowledge-graph-explorer>`);
      const graph = el.shadowRoot!.querySelector<LyraGraph>('[part="graph"]')!;
      // The notice makes the graph lower, so the upper node is the one that stays in it.
      const place = (id: string): number => graph.getNodeScreenPosition(id)!.y;
      const upper = (): string => (place('a') < place('b') ? 'a' : 'b');
      const click = async (id: string): Promise<void> => {
        const point = graph.getNodeScreenPosition(id)!, bounds = graph.getBoundingClientRect();
        await sendMouse({ type: 'click', position: [Math.round(bounds.left + point.x), Math.round(bounds.top + point.y)] });
      };
      try {
        await waitUntil(() => graph.getNodeScreenPosition('b') !== undefined, 'the node', { timeout: 5000 });
        await pause();
        const id = upper();
        for (const attempt of [1, 2, 3]) {
          await click(id);
          await waitUntil(() => rejects.length === attempt, `request ${attempt}`);
          expect(el.selectedNodeId).to.equal(id);
          rejects[attempt - 1]!();
          await waitUntil(() => notice(el) !== null, `the notice after click ${attempt}`);
          await pause();
          expect(rejects.length, 'one request for each click').to.equal(attempt);
        }
      } finally { await resetMouse(); }
    });
  });

  it('asks and announces once per activation in memory, and stays through other updates', async function () {
    oncePerPage(this);
    let calls = 0;
    let offline = true;
    defineLazyChildren('knowledge-graph-explorer-popover', {
      popover: () => { calls += 1; return offline ? Promise.reject(new Error('offline')) : import('../../lr-popover.js'); },
    });
    await captureConsoleWarnings(async () => {
      const el = await fixture<LyraKnowledgeGraphExplorer>(html`<lr-knowledge-graph-explorer
        .nodes=${[{ id: 'a', label: 'Alpha' }, { id: 'b', label: 'Beta' }]}
        .edges=${[{ id: 'e1', source: 'a', target: 'b' }]}></lr-knowledge-graph-explorer>`);
      const before = spoken();
      const activate = (nodeId: string): void => {
        el.shadowRoot!.querySelector('[part="graph"]')!.dispatchEvent(
          new CustomEvent('lr-node-activate', { detail: { nodeId, x: 10, y: 10 }, bubbles: true, composed: true }));
      };
      // Only a node that is drawn and at rest can be activated.
      await waitUntil(() => el.shadowRoot!.querySelector('[part="graph"]')!.shadowRoot!.querySelectorAll('[part="node"]').length === 2, 'the nodes', { timeout: 5000 });
      await pause();
      activate('b');
      await waitUntil(() => notice(el) !== null, 'the notice');
      await pause();
      expect(calls, 'one request').to.equal(1);
      expect(spoken() - before, 'one announcement').to.equal(1);

      el.selectedNodeId = 'a';
      await waitUntil(() => calls === 2, 'a selection from outside asks as well');
      await pause();
      expect(calls, 'one request for the selection').to.equal(2);

      offline = false;
      el.query = 'Alpha';
      await el.updateComplete;
      await pause();
      expect(notice(el) !== null, 'the notice stays while the details are closed').to.equal(true);
      expect(calls).to.equal(2);

      activate('a');
      await waitUntil(() => el.shadowRoot!.querySelector<LyraPopover>('[part="detail-popover"]')!.open === true, 'the details', { timeout: 5000 });
      await waitUntil(() => notice(el) === null, 'the notice goes');
    });
  });
});

import { sendKeys } from '@web/test-runner-commands';
import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import '../../lr-knowledge-graph-explorer.js';
import type { LyraKnowledgeGraphExplorer } from '../../lr-knowledge-graph-explorer.js';
import type { GraphSource } from '../graph/graph.class.js';
import type { LyraPopover } from '../../overlays/overlay/popover.class.js';
import { defineLazyChildren } from '../../../internal/lazy-children.js';
import { sinkTexts } from '../../../../test/announcements.js';
import { captureConsoleWarnings } from '../../../../test/expected-dev-warnings.js';
import { oncePerPage } from '../../../../test/once-per-page.js';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';

const row = (key: string) => ({ key, order: Number(key.slice(5)), value: { kind: 'node' as const, value: { id: key.slice(5), label: `Node ${key.slice(5)}` } } });
const source = {
  revision: 1,
  records: {
    revision: 1,
    query: async () => ({ rows: ['node:0', 'node:1'].map(row), total: 2, summary: { nodes: 2, edges: 0 } }),
    lookup: async (keys: readonly string[]) => keys.map(row),
    locate: async (key: string) => Number(key.slice(5)),
  },
  scene: async ({ includeKeys }: { includeKeys: readonly string[] }) => ({
    nodes: includeKeys.map((key) => ({ key, value: { ...row(key).value.value, position: { x: 0, y: 0, z: 0 } } })),
    edges: [], total: { nodes: 2, edges: 0 }, coverage: 'neighborhood', worldBounds: null,
  }),
} as unknown as GraphSource;

// Its own file: the popover registers once per page, and here it must be missing at first.
it('says that the details cannot open, says it again after the next try, and opens them once the code arrives', async function () {
  oncePerPage(this);
  const requests: { resolve(): void; reject(error: Error): void }[] = [];
  defineLazyChildren('knowledge-graph-explorer-popover', {
    popover: () => new Promise<void>((resolve, reject) => { requests.push({ resolve, reject }); }).then(() => import('../../lr-popover.js')),
  });
  const el = await fixture<LyraKnowledgeGraphExplorer>(html`<lr-knowledge-graph-explorer view="list" .graphSource=${source}></lr-knowledge-graph-explorer>`);
  expect(customElements.get('lr-popover') === undefined, 'the popover is not registered yet').to.equal(true);
  const record = (index: number) => el.shadowRoot!.querySelector('[part="graph"]')!.shadowRoot!
    .querySelector<HTMLButtonElement>(`[data-source-key="node:${index}"]`);
  const notice = (): string | undefined => el.shadowRoot!.querySelector('[part="load-error"]')?.textContent ?? undefined;
  const activate = async (index: number): Promise<void> => {
    await focusByKeyboard(record(index)!);
    await sendKeys({ press: 'Enter' });
  };
  await waitUntil(() => record(1) !== null, 'the records', { timeout: 5000 });

  await captureConsoleWarnings(async () => {
    await activate(1);
    await waitUntil(() => requests.length === 1, 'the popover code is requested');
    expect(el.selectedNodeId).to.equal('1');
    expect(notice(), 'nothing is missing while it loads').to.equal(undefined);
    requests[0]!.reject(new Error('offline'));
    await waitUntil(() => notice() !== undefined, 'the notice');
    expect(notice()).to.equal('This component could not be loaded.');
    await waitUntil(() => sinkTexts('assertive').filter((text) => text === notice()).length === 1, 'the announcement');
    await expect(el).to.be.accessible();

    await activate(1);
    await waitUntil(() => requests.length === 2, 'the next activation asks again');
    requests[1]!.reject(new Error('offline'));
    await waitUntil(() => sinkTexts('assertive').filter((text) => text === notice()).length === 2, 'the second announcement');
  });

  await activate(1);
  await waitUntil(() => requests.length === 3, 'the third attempt');
  requests[2]!.resolve();
  await waitUntil(() => el.shadowRoot!.querySelector<LyraPopover>('[part="detail-popover"]')!.open === true, 'the details', { timeout: 5000 });
  await waitUntil(() => notice() === undefined, 'the notice goes');
});

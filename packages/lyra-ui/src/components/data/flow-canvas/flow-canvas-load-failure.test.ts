import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import '../../lr-flow-canvas.js';
import type { LyraGraphSource } from '../../../data-sources.js';
import type { FlowEdge, FlowNode, LyraFlowCanvas } from '../../lr-flow-canvas.js';
import { setFlowAutoLayoutLoaderForTest } from './flow-layout-coordinator.js';
import { setFlowLazyBridgeLoadersForTest } from './flow-lazy-bridges.js';

const status = (el: LyraFlowCanvas): HTMLElement | null => el.shadowRoot!.querySelector('[part="source-status"]');
const failing = (count: { attempts: number }) => (): Promise<never> => {
  count.attempts += 1;
  return Promise.reject(new Error('chunk unavailable'));
};
const announced = (text: string): number =>
  [...document.querySelectorAll('[aria-live="polite"]')].filter((region) => region.textContent!.includes(text)).length;

describe('flow canvas code that cannot be loaded', () => {
  afterEach(() => {
    setFlowAutoLayoutLoaderForTest();
    setFlowLazyBridgeLoadersForTest();
  });

  it('frames the placed nodes, says that the view could not be loaded and retries', async () => {
    const count = { attempts: 0 };
    setFlowAutoLayoutLoaderForTest(failing(count));
    const nodes: FlowNode[] = [{ id: 'a', position: { x: 900, y: 700 } }, { id: 'b' }];
    const el = await fixture<LyraFlowCanvas>(html`<lr-flow-canvas style="width:600px;height:300px" .nodes=${nodes}></lr-flow-canvas>`);
    await waitUntil(() => status(el) !== null);
    await el.updateComplete;
    expect(status(el)!.textContent).to.contain('The graph view could not be loaded.');
    expect(el.viewport.x !== 0 || el.viewport.zoom !== 1, 'framed').to.equal(true);
    await waitUntil(() => announced('The graph view could not be loaded.') === 1);
    expect(count.attempts).to.be.within(1, 3);

    setFlowAutoLayoutLoaderForTest();
    status(el)!.querySelector('button')!.click();
    await waitUntil(() => status(el) === null);
    expect(el.shadowRoot!.activeElement?.getAttribute('part')).to.equal('viewport');
  });

  it('says that a source could not be loaded instead of staying empty', async () => {
    const count = { attempts: 0 };
    setFlowLazyBridgeLoadersForTest({ source: failing(count) });
    const page = { rows: [], total: 0, summary: { nodes: 0, edges: 0 } };
    const source: LyraGraphSource<FlowNode, FlowEdge> = {
      revision: 1,
      records: { revision: 1, query: async () => page, lookup: async () => [], locate: async () => null },
      scene: async () => ({
        nodes: [], edges: [], coverage: 'complete', total: { nodes: 0, edges: 0 },
        worldBounds: { x: 0, y: 0, width: 10, height: 10 },
      }),
    };
    const el = await fixture<LyraFlowCanvas>(html`<lr-flow-canvas .graphSource=${source}></lr-flow-canvas>`);
    await waitUntil(() => status(el) !== null);
    await el.updateComplete;
    expect(count.attempts).to.be.within(1, 3);
    setFlowLazyBridgeLoadersForTest();
    status(el)!.querySelector('button')!.click();
    await waitUntil(() => el.shadowRoot!.querySelector('[part="source-navigator"]') !== null);
    await waitUntil(() => !el.shadowRoot!.textContent!.includes('could not be loaded'));
  });
});

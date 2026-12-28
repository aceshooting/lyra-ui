import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import '../../lr-flow-canvas.js';
import { nodes, makeDropEvent } from '../../../../test/flow-canvas-fixtures.js';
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

  it('keeps the editable viewport hidden while the list loads and recovers after failure', async () => {
    let reject!: () => void;
    let attempts = 0;
    setFlowLazyBridgeLoadersForTest({
      list: () => {
        attempts++;
        return new Promise((_, fail) => { reject = () => fail(new Error('unavailable')); });
      },
    });
    const el = await fixture<LyraFlowCanvas>(html`<lr-flow-canvas connectable .nodes=${nodes}></lr-flow-canvas>`);
    el.strings = { graphSourceSceneError: 'List unavailable' };
    el.presentation = 'list';
    const viewport = el.shadowRoot!.querySelector<HTMLElement>('[part="viewport"]')!;
    await waitUntil(() => attempts === 1);
    const hiddenWhilePending = viewport.hidden;
    reject();
    await waitUntil(() => status(el) !== null);
    expect(hiddenWhilePending).to.equal(true);
    expect(viewport.hidden).to.equal(true);
    expect(status(el)!.textContent).to.contain('List unavailable');
    await waitUntil(() => announced('List unavailable') === 1);
    el.requestUpdate();
    await el.updateComplete;
    expect(attempts).to.equal(1);

    setFlowLazyBridgeLoadersForTest();
    status(el)!.querySelector('button')!.click();
    await el.updateComplete;
    expect(el.shadowRoot!.querySelectorAll('[part="list"] [part="node-control"]').length).to.equal(2);
    expect(status(el) === null).to.equal(true);
  });

  it('reports an editing load failure once and restores palette drops on retry', async () => {
    const count = { attempts: 0 };
    setFlowLazyBridgeLoadersForTest({ editing: failing(count) });
    const el = await fixture<LyraFlowCanvas>(html`
      <lr-flow-canvas droppable nodes-draggable .nodes=${nodes}
        .strings=${{ graphSourceSceneError: 'Editing unavailable' }}></lr-flow-canvas>
    `);
    await waitUntil(() => status(el) !== null);
    expect(status(el)!.textContent).to.contain('Editing unavailable');
    await waitUntil(() => announced('Editing unavailable') === 1);
    el.shadowRoot!.querySelector('[part="node"]')!.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }));
    el.requestUpdate();
    await el.updateComplete;
    expect(count.attempts).to.equal(1);

    setFlowLazyBridgeLoadersForTest();
    status(el)!.querySelector('button')!.click();
    await el.updateComplete;
    expect(status(el) === null).to.equal(true);
    let added = 0;
    el.addEventListener('lr-node-add', () => added++);
    el.shadowRoot!.querySelector('[part="viewport"]')!.dispatchEvent(makeDropEvent('task', 10, 10));
    expect(added).to.equal(1);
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

import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import type { LyraHierarchyQuery, LyraHierarchyRow, LyraHierarchySource, LyraInspectionNode } from '../data-sources.js';
import type { LyraJsonViewer } from './utility/json-viewer/json-viewer.class.js';
import type { LyraLiteChart, LyraLiteChartZoomDetail } from './charts/chart/lite-chart.class.js';
import './lr-json-viewer.js';
import './lr-lite-chart.js';

const labels = Array.from({ length: 12 }, (_, index) => `L${index}`);
const datasets = [{ label: 'A', data: labels.map((_, index) => index) }];

describe('keyboard guards', () => {
  it('lr-lite-chart overview handles ignore a composing key', async () => {
    const chart = await fixture<LyraLiteChart>(html`<lr-lite-chart zoomable with-overview type="line" style="width:420px"
      .labels=${labels} .datasets=${datasets} .xRange=${{ startIndex: 2, endIndex: 8 }}></lr-lite-chart>`);
    await waitUntil(() => chart.shadowRoot!.querySelector('[part~="overview-handle-start"]') !== null);
    const events: LyraLiteChartZoomDetail[] = [];
    chart.addEventListener('lr-zoom', (event) => events.push(event.detail));
    const handle = chart.shadowRoot!.querySelector<HTMLElement>('[part~="overview-handle-start"]')!;
    handle.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', isComposing: true, bubbles: true, cancelable: true }));
    handle.dispatchEvent(new KeyboardEvent('keydown', { key: 'Process', keyCode: 229, bubbles: true, cancelable: true }));
    await chart.updateComplete;
    expect(events.length).to.equal(0);
    expect(chart.xRange).to.deep.equal({ startIndex: 2, endIndex: 8 });
    handle.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true, cancelable: true }));
    await chart.updateComplete;
    expect(events.length, 'a plain arrow still moves the handle').to.be.greaterThan(0);
  });

  it('lr-json-viewer leaves an F2 that another handler took to that handler', async () => {
    const row: LyraHierarchyRow<LyraInspectionNode> = {
      key: 'k0', value: { name: 'Key 0', path: 'k0', kind: 'scalar', value: 'Value 0' }, parentKey: null,
      level: 1, position: 1, setSize: 1, childCount: 0, expanded: false, selected: false,
    };
    const source: LyraHierarchySource<LyraInspectionNode, LyraHierarchyQuery> = {
      revision: 1,
      async project() {
        return { state: 'one', total: 1, rows: { count: 1, keyAt: () => 'k0', indexOfKey: () => 0, itemAt: () => row } };
      },
      copy: async () => ({ text: 'x', truncated: false }),
    } as unknown as LyraHierarchySource<LyraInspectionNode, LyraHierarchyQuery>;
    const el = await fixture<LyraJsonViewer>(html`<lr-json-viewer copyable .treeSource=${source}></lr-json-viewer>`);
    await waitUntil(() => el.shadowRoot!.querySelector('[part~="source-row"] [part="copy-button"]') !== null, 'row copy mounts');
    const target = el.shadowRoot!.querySelector<HTMLElement>('[part~="source-row"]')!;
    const button = target.querySelector<HTMLButtonElement>('[part="copy-button"]')!;
    target.focus();
    const claim = (event: Event) => event.preventDefault();
    el.shadowRoot!.addEventListener('keydown', claim, true);
    target.dispatchEvent(new KeyboardEvent('keydown', { key: 'F2', bubbles: true, composed: true, cancelable: true }));
    el.shadowRoot!.removeEventListener('keydown', claim, true);
    expect(el.shadowRoot!.activeElement === button, 'a claimed F2 moved focus').to.equal(false);
    target.dispatchEvent(new KeyboardEvent('keydown', { key: 'F2', bubbles: true, composed: true, cancelable: true }));
    expect(el.shadowRoot!.activeElement === button, 'an unclaimed F2 moves focus').to.equal(true);
  });
});

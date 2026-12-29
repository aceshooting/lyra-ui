/** The files the export menu writes: what is in them, and that nothing is written when there is nothing to export. */
import { elementUpdated, expect, fixture, html, oneEvent, waitUntil } from '@open-wc/testing';
import { liveDashboardCatalog } from '@aceshooting/lyra-gen/catalog.js';
import type { LiveWireEvent } from '@aceshooting/lyra-live/types.js';
import type { LyraLiveChatElement } from '@aceshooting/lyra-live/live-chat.js';
import '@aceshooting/lyra-live/live-chat.js';
import { exportCanvas } from '@aceshooting/lyra-live/live-chat-export.js';
import { tableFromResult } from '@aceshooting/lyra-live/live-chat-turns.js';
import { doneEvent, fakeTransport, loadDeferredParts, sendAndWait, serverConfig, settle, waitFor } from './fake-transport.js';

const PIXEL = 'data:image/png;base64,iVBORw0KGgo=';
const table = { title: 'Days', columns: ['day', 'note'], rows: [['Mon', '=1+1'], ['Tue', null]] };
const board: LiveWireEvent = { type: 'dashboard', title: 'Sales', view: {
  version: '1', catalog: { id: liveDashboardCatalog.id, version: liveDashboardCatalog.version }, surfaceId: 'live', revision: 1,
  root: { id: 'board', type: 'board', children: [{ id: 'kpis', type: 'metric-row', children: [{ id: 's1', type: 'stat', props: { label: 'North', value: 7 } }, { id: 's2', type: 'stat', props: { label: 'South', value: 4 } }] }] },
} } as unknown as LiveWireEvent;

/** Collect the files written while `run` runs. */
async function downloads(run: () => Promise<unknown>): Promise<{ type: string; text: string; size: number }[]> {
  const blobs: Blob[] = [];
  const original = URL.createObjectURL;
  URL.createObjectURL = (blob: Blob | MediaSource) => { blobs.push(blob as Blob); return 'blob:test'; };
  try {
    await run();
  } finally {
    URL.createObjectURL = original;
  }
  return Promise.all(blobs.map(async blob => ({ type: blob.type, text: await blob.text(), size: blob.size })));
}

describe('lr-live-chat export', () => {
  before(loadDeferredParts);

  it('writes the tables of the dashboard and the data table as one CSV, with formulas made harmless', async () => {
    const transport = fakeTransport({ config: serverConfig([{ id: 'model-a', label: 'Model A' }]), turns: [[board, { type: 'tool', id: 't1', name: 'days', state: 'done', input: {}, summary: '', result: { columns: table.columns, rows: table.rows } } as LiveWireEvent, doneEvent('Q', 'A')]] });
    const element = await fixture<LyraLiveChatElement>(html`<lr-live-chat mode="server" .catalog=${liveDashboardCatalog} .transport=${transport} .exportFormats=${['csv']}></lr-live-chat>`);
    await elementUpdated(element);
    await sendAndWait(element, 'Q');
    await waitFor(element, '[data-live-view]');
    await waitUntil(() => (element.liveView as unknown as { acceptedView?: unknown } | null)?.acceptedView != null, 'view accepted', { timeout: 5000 });
    await (element.liveView as unknown as { whenSettled(): Promise<unknown> }).whenSettled();
    const [file, ...more] = await downloads(async () => {
      const asked = oneEvent(element, 'lr-live-export');
      element.shadowRoot!.querySelector('lr-export-button')!.dispatchEvent(new CustomEvent('lr-export-request', { detail: { format: 'csv' }, bubbles: true, composed: true, cancelable: true }));
      await asked;
      await settle(20);
    });
    expect(more.length).to.equal(0);
    expect(file?.type).to.equal('text/csv;charset=utf-8');
    for (const text of ['North', 'South', 'days', 'Mon']) expect(file?.text).to.include(text);
    expect(file?.text).not.to.match(/(?:^|,)"?=1\+1/mu);
  });

  it('writes all of a result of which the canvas shows the first rows', async () => {
    const rows = Array.from({ length: 230 }, (_, index) => ({ id: `row-${index}`, text: 'x'.repeat(600) }));
    const shown = tableFromResult(rows, 'Rows')!;
    expect(shown.rows.length).to.equal(200);
    const files = await downloads(async () => {
      expect(await exportCanvas('csv', null, shown, 'en', document)).to.equal(true);
      expect(await exportCanvas('json', null, shown, 'en', document)).to.equal(true);
    });
    expect(files[0]!.text).to.include('row-229');
    const [exported] = JSON.parse(files[1]!.text) as { rows: string[][] }[];
    expect([exported!.rows.length, exported!.rows[229]![1]!.length]).to.deep.equal([230, 600]);
  });

  it('says so when a result is too large to be written in full, instead of writing a part', async () => {
    const sparse = tableFromResult(Array.from({ length: 2300 }, (_, index) => ({ [`f${index}`]: index })), 'Sparse')!;
    const files = await downloads(async () => {
      const refused = await exportCanvas('json', null, sparse, 'en', document).then(() => false, () => true);
      expect(refused).to.equal(true);
    });
    expect(files.length).to.equal(0);
  });

  it('writes the first chart as PNG, also one inside another element', async () => {
    const host = await fixture<HTMLElement>(html`<div><p></p><section></section></div>`);
    const chart = document.createElement('i');
    Object.assign(chart, { snapshotPng: async () => PIXEL });
    host.querySelector('p')!.attachShadow({ mode: 'open' }).append(document.createElement('b'));
    host.querySelector('section')!.attachShadow({ mode: 'open' }).append(chart);
    const files = await downloads(async () => { expect(await exportCanvas('png', host as never, undefined, 'en', document)).to.equal(true); });
    expect(files.map(({ type, size }) => [type, size])).to.deep.equal([['image/png', 8]]);
  });

  it('writes nothing without a chart, a table or a dashboard, or for a language no number format knows', async () => {
    const empty = await fixture<HTMLElement>(html`<div><p></p></div>`);
    const files = await downloads(async () => {
      expect([
        await exportCanvas('png', null, table, 'en', document), await exportCanvas('png', empty as never, table, 'en', document),
        await exportCanvas('csv', null, undefined, 'en', document), await exportCanvas('json', empty as never, undefined, 'en', document),
        await exportCanvas('csv', null, table, 'not a locale', document),
      ]).to.deep.equal([false, false, false, false, false]);
    });
    expect(files.length).to.equal(0);
  });

  it('writes no picture that is ready only after the conversation ended', async () => {
    let current = true;
    const host = await fixture<HTMLElement>(html`<div><i></i></div>`);
    Object.assign(host.querySelector('i')!, { snapshotPng: async () => { current = false; return PIXEL; } });
    const files = await downloads(async () => { expect(await exportCanvas('png', host as never, undefined, 'en', document, () => current)).to.equal(false); });
    expect(files.length).to.equal(0);
  });
});

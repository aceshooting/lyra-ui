import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import '../lr-heatmap.js';
import '../lr-sequence-strip.js';

type Host = HTMLElement & { updateComplete: Promise<boolean>; requestUpdate(name?: string, old?: unknown): void };
const matrix = () => ({ revision: 1, rowCount: 2, columnCount: 2, domain: { min: 0, max: 4 },
  query: (request: object) => [{ ...request, count: 1, validCount: 1, min: 0, max: 4, sum: 1 }],
  getCell: () => ({ value: 1, rowLabel: 'R', columnLabel: 'C' }) });
const sequence = () => ({ revision: 1, length: 4, getItem: (index: number) => ({ id: `id-${index}`, categoryId: 'a', label: `${index}` }),
  findIndex: (id: string) => Number(id.split('-')[1]),
  summarize: () => [{ startIndex: 0, endIndex: 4, categoryCounts: { a: 4 }, markerCount: 0, enabledCount: 4 }] });

/** Replaces the host's private module loader with one that fails until `online`. */
function loader(host: Host, method: string): { attempts: number; online: boolean } {
  const state = { attempts: 0, online: false };
  const target = host as unknown as Record<string, () => Promise<unknown>>;
  const original = target[method]!.bind(host);
  target[method] = () => { state.attempts += 1; return state.online ? original() : Promise.reject(new Error('chunk unavailable')); };
  return state;
}

it('lr-heatmap asks once for source code that cannot be loaded, and again for a reveal', async () => {
  const host = await fixture<Host & { matrixSource: unknown; revealSourceCell(row: number, col: number): Promise<boolean> }>(html`<lr-heatmap style="width:320px"></lr-heatmap>`);
  const load = loader(host, 'loadSourceView');
  host.matrixSource = matrix();
  await waitUntil(() => host.shadowRoot!.querySelector('[part="source-error"]') !== null, 'the error');
  for (let pass = 0; pass < 3; pass += 1) { host.requestUpdate('label', null); await host.updateComplete; }
  expect(load.attempts, 'unrelated updates do not wait for another attempt').to.equal(1);
  load.online = true;
  void host.revealSourceCell(0, 0);
  await waitUntil(() => host.shadowRoot!.querySelector('canvas') !== null, 'the source renders');
  expect(load.attempts).to.equal(2);
});

it('lr-sequence-strip asks once for source code that cannot be loaded, and again on Retry', async () => {
  const host = await fixture<Host & { source: unknown }>(html`<lr-sequence-strip></lr-sequence-strip>`);
  const load = loader(host, 'loadSourceController');
  host.source = sequence();
  const retry = (): HTMLButtonElement | null => host.shadowRoot!.querySelector('[part="source-retry"]');
  await waitUntil(() => retry() !== null, 'the error');
  for (let pass = 0; pass < 3; pass += 1) { host.requestUpdate('label', null); await host.updateComplete; }
  expect(load.attempts, 'unrelated updates do not wait for another attempt').to.equal(1);
  load.online = true;
  retry()!.click();
  await waitUntil(() => host.shadowRoot!.querySelector('[data-range-start]') !== null, 'the source renders');
  expect(load.attempts).to.equal(2);
});

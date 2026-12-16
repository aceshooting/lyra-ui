import { expect, fixture, html, oneEvent, waitUntil } from '@open-wc/testing';
import type { EvalDatasetSource, EvalExample, LyraEvalDataset } from './eval-dataset.class.js';
import type { LyraTable } from '../../data/table/table.class.js';
import '../../lr-eval-dataset.js';

const table = (el: LyraEvalDataset) => el.shadowRoot!.querySelector<LyraTable<EvalExample>>('lr-table')!;
const firstColumn = (el: LyraEvalDataset) =>
  [...table(el).shadowRoot!.querySelectorAll('tbody tr[part="row"]')].map(row => (row.querySelector('td')?.textContent ?? '').trim());

it('shows number, boolean and bigint inputs and skips entries that are not records', async () => {
  const rows: unknown[] = [
    { id: 'count', input: 42 }, { id: 'flag', input: true, expectedOutput: false }, { id: 'big', input: 9_007_199_254_740_993n },
    null, 'loose text', 7,
  ];
  rows.length = 8;
  const el = await fixture<LyraEvalDataset>(html`<lr-eval-dataset .examples=${rows as EvalExample[]}></lr-eval-dataset>`);
  await table(el).updateComplete;
  expect(firstColumn(el)).to.deep.equal(['42', 'true', '9007199254740993']);
});

it('clears the selected example when refreshing the provider fails', async () => {
  let failing = false;
  const example: EvalExample = { id: 'e0', input: 'Question', expectedOutput: 'Answer', tags: ['topic'] };
  const provider: EvalDatasetSource = {
    get revision() { if (failing) throw new Error('Private provider detail'); return 1; },
    query: async () => ({ total: 1, rows: [{ key: 'e0', order: 0, value: example }], tags: { total: 1, values: [{ key: 'topic', label: 'Topic' }], unavailableSelected: [] } }),
    lookup: async () => [], locate: async () => null,
  };
  const el = await fixture<LyraEvalDataset>(html`<lr-eval-dataset .dataSource=${provider}></lr-eval-dataset>`);
  await waitUntil(() => table(el).rows.length === 1);
  await table(el).updateComplete;
  const selected = oneEvent(el, 'lr-example-select');
  table(el).shadowRoot!.querySelector<HTMLElement>('tbody tr[part="row"]')!.click();
  expect((await selected as CustomEvent<{ exampleId: string }>).detail.exampleId).to.equal('e0');
  failing = true;
  el.dataSource = provider;
  await waitUntil(() => table(el).error);
  expect(table(el).shadowRoot!.querySelectorAll('tbody tr[part="row"]')).to.have.length(0);
  expect(el.shadowRoot!.textContent).to.not.contain('Private provider detail');
  failing = false;
  el.dataSource = provider;
  await waitUntil(() => table(el).rows.length === 1 && !table(el).error);
});

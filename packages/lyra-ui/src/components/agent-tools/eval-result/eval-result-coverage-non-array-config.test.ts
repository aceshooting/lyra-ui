import { expect, fixture, html } from '@open-wc/testing';
import '../../lr-eval-result.js';
import type { EvalRunResult, LyraEvalResult } from '../../lr-eval-result.js';
import type { LyraTable, TableColumn } from '../../data/table/table.class.js';
import type { RubricKey } from '../../forms/rubric-form/rubric-form.class.js';

const runs: EvalRunResult[] = [{ id: 'run-a', label: 'Baseline', model: 'gpt', promptVersion: 'v1', output: 'Paris' }];
const columns: TableColumn<EvalRunResult>[] = [{ key: 'label', label: 'Run', cell: (run) => run.label }];
const rubricKeys: RubricKey[] = [{ key: 'notes', type: 'comment', label: 'Notes' }];

const tableColumns = (el: LyraEvalResult): number => (el.shadowRoot!.querySelector<LyraTable<EvalRunResult>>('lr-table')?.columns ?? []).length;
const reviewKeys = (el: LyraEvalResult): number =>
  ((el.shadowRoot!.querySelector('[part="review"]') as (HTMLElement & { keys?: readonly RubricKey[] }) | null)?.keys ?? []).length;

describe('<lr-eval-result> non-array columns and rubric keys', () => {
  it('treats non-array columns and rubric keys as empty until arrays are assigned', async () => {
    const el = await fixture<LyraEvalResult>(html`<lr-eval-result .runs=${runs}
      .columns=${{ key: 'label' }} .rubricKeys=${{ key: 'notes' }}></lr-eval-result>`);
    expect(tableColumns(el)).to.equal(0);
    expect(reviewKeys(el)).to.equal(0);

    el.columns = columns;
    el.rubricKeys = rubricKeys;
    await el.updateComplete;
    expect(tableColumns(el)).to.equal(1);
    expect(reviewKeys(el)).to.equal(1);
  });
});

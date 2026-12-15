import { fixture, expect, html, oneEvent } from '@open-wc/testing';
import '../../lr-eval-result.js';
import type { LyraEvalResult, EvalRunResult } from '../../lr-eval-result.js';
import type { LyraTable, TableColumn } from '../../data/table/table.class.js';
import type { LyraRubricForm, RubricKey } from '../../forms/rubric-form/rubric-form.class.js';

const RUBRIC_KEYS: RubricKey[] = [
  { key: 'accuracy', type: 'score', label: 'Accuracy', min: 0, max: 5, step: 1 },
  { key: 'notes', type: 'comment', label: 'Notes' },
];

const COLUMNS: TableColumn<EvalRunResult>[] = [
  { key: 'label', label: 'Run', cell: (r) => r.label },
  { key: 'accuracy', label: 'Accuracy', cell: (r) => r.review?.['accuracy'] ?? r.scores?.['accuracy'] },
];

const RUNS: EvalRunResult[] = [
  { id: 'run-a', label: 'GPT baseline', model: 'gpt', promptVersion: 'v1', output: 'line one\nline two', scores: { accuracy: 3 } },
  { id: 'run-b', label: 'Claude candidate', model: 'claude', promptVersion: 'v2', output: 'line one\nline THREE', scores: { accuracy: 4 }, review: { accuracy: 5, notes: 'Great' } },
];

describe('lr-eval-result', () => {
  it('contains the nested table sort-request event', async () => {
    const el = await fixture<LyraEvalResult>(html`
      <lr-eval-result .runs=${RUNS} .columns=${COLUMNS}></lr-eval-result>
    `);
    let proposals = 0;
    el.addEventListener('lr-sort-request', () => proposals++);
    el.shadowRoot!.querySelector('lr-table')!.dispatchEvent(new CustomEvent('lr-sort-request', {
      bubbles: true,
      composed: true,
      cancelable: true,
      detail: { phase: 'request', sortKey: 'label', sortDir: 'asc' },
    }));
    expect(proposals).to.equal(0);
  });

  it('renders a still-running result whose output has not arrived yet', async () => {
    const el = await fixture<LyraEvalResult>(html`
      <lr-eval-result
        .runs=${[{ id: 'run-a', label: 'GPT-4o' }] as unknown as EvalRunResult[]}
        .columns=${COLUMNS}
      ></lr-eval-result>
    `);
    const diff = el.shadowRoot!.querySelector('lr-diff-view') as HTMLElement & { oldText: string; newText: string };
    expect(diff.oldText).to.equal('');
    expect(diff.newText).to.equal('');
  });

  it('lets each instance give its independently interactive comparison grid a distinct name', async () => {
    const wrapper = await fixture(html`
      <div>
        <lr-eval-result label="Baseline answer" .runs=${RUNS} .columns=${COLUMNS}></lr-eval-result>
        <lr-eval-result label="Candidate answer" .runs=${RUNS} .columns=${COLUMNS}></lr-eval-result>
      </div>
    `);
    const names = [...wrapper.querySelectorAll<LyraEvalResult>('lr-eval-result')].map(
      (element) => element.shadowRoot!.querySelector('lr-table')!.getAttribute('aria-label'),
    );
    expect(names).to.deep.equal(['Baseline answer', 'Candidate answer']);
  });

  it('renders a purpose-named comparison grid without cloning the host aria-label', async () => {
    const el = (await fixture(
      html`<lr-eval-result aria-label="Run comparison" .runs=${RUNS} .columns=${COLUMNS}></lr-eval-result>`,
    )) as LyraEvalResult;
    await el.updateComplete;
    const grid = el.shadowRoot!.querySelector('[part="grid"]')!;
    expect(el.getAttribute('aria-label')).to.equal('Run comparison');
    expect(grid.getAttribute('aria-label')).to.equal('Evaluation runs');
    expect(grid.shadowRoot!.querySelectorAll('[role="gridcell"]')).to.have.length(4);
    expect((grid as HTMLElement & { selectionMode: string }).selectionMode).to.equal('single');
    expect(grid.shadowRoot!.querySelector('tbody tr')!.getAttribute('aria-selected')).to.equal('true');

    el.setAttribute('aria-label', '');
    await el.updateComplete;
    expect(grid.getAttribute('aria-label')).to.equal('Evaluation runs');
  });

  it('gives the populated comparison grid a localized name by default', async () => {
    const el = (await fixture(
      html`<lr-eval-result
        .runs=${RUNS}
        .columns=${COLUMNS}
        .strings=${{ evaluationDashboardRunsLabel: 'Compared evaluation runs' }}
      ></lr-eval-result>`,
    )) as LyraEvalResult;
    await el.updateComplete;
    expect(el.shadowRoot!.querySelector('lr-table')!.getAttribute('aria-label')).to.equal(
      'Compared evaluation runs',
    );
  });

  it('shows the empty-state message when runs has no entries', async () => {
    const el = (await fixture(html`<lr-eval-result></lr-eval-result>`)) as LyraEvalResult;
    await el.updateComplete;
    expect(el.shadowRoot!.querySelector('[part="empty"]')!.textContent).to.equal('No data');
    expect((el.shadowRoot!.querySelector('[part="grid"]')) == null).to.be.true;
  });

  it('resolves the empty-state message through a .strings override, proving the localize() wiring reaches the DOM', async () => {
    const el = (await fixture(
      html`<lr-eval-result .strings=${{ noData: 'Aucune donnée' }}></lr-eval-result>`,
    )) as LyraEvalResult;
    await el.updateComplete;
    expect(el.shadowRoot!.querySelector('[part="empty"]')!.textContent).to.equal('Aucune donnée');
  });

  it('emits lr-run-activate with stable id and run context when a comparison row is activated', async () => {
    const el = (await fixture(
      html`<lr-eval-result .runs=${RUNS} .columns=${COLUMNS}></lr-eval-result>`,
    )) as LyraEvalResult;
    await el.updateComplete;
    const grid = el.shadowRoot!.querySelector('[part="grid"]')!;
    const rows = grid.shadowRoot!.querySelectorAll('tbody tr');
    const listener = oneEvent(el, 'lr-run-activate');
    (rows[1] as HTMLElement).click();
    const ev = await listener;
    expect(ev.detail).to.deep.equal({ runId: 'run-b', run: RUNS[1] });
  });

  it('defaults the review form to the first run when selected-run-id is unset', async () => {
    const el = (await fixture(
      html`<lr-eval-result .runs=${RUNS} .columns=${COLUMNS} .rubricKeys=${RUBRIC_KEYS}></lr-eval-result>`,
    )) as LyraEvalResult;
    await el.updateComplete;
    const review = el.shadowRoot!.querySelector('[part="review"]') as HTMLElement & { itemId: string; value: unknown };
    expect(review.itemId).to.equal('run-a');
    expect(review.value).to.deep.equal({});
  });

  it('omits empty run identities and falls back to the first valid run', async () => {
    const emptyIdRun: EvalRunResult = {
      id: '',
      label: 'Root run',
      model: 'root',
      promptVersion: 'v0',
      output: 'root output',
    };
    const el = await fixture<LyraEvalResult>(html`
      <lr-eval-result
        .runs=${[RUNS[0]!, emptyIdRun, { ...emptyIdRun, id: '   ', label: 'Blank run' }]}
        .columns=${COLUMNS}
        .rubricKeys=${RUBRIC_KEYS}
      ></lr-eval-result>
    `);
    const review = el.shadowRoot!.querySelector('[part="review"]') as HTMLElement & { itemId: string };
    const table = el.shadowRoot!.querySelector<LyraTable<EvalRunResult>>('lr-table');
    if (!table) throw new Error('Expected the normalized run table to render.');
    expect(el.selectedRunId).to.equal(null);
    expect(el.baselineRunId).to.equal(null);
    expect(review.itemId).to.equal('run-a');
    expect(table.rows).to.have.length(1);
  });

  it('binds the review form to the run named by selected-run-id, including its existing review value', async () => {
    const el = (await fixture(
      html`<lr-eval-result
        .runs=${RUNS}
        .columns=${COLUMNS}
        .rubricKeys=${RUBRIC_KEYS}
        selected-run-id="run-b"
      ></lr-eval-result>`,
    )) as LyraEvalResult;
    await el.updateComplete;
    const review = el.shadowRoot!.querySelector('[part="review"]') as HTMLElement & { itemId: string; value: unknown };
    expect(review.itemId).to.equal('run-b');
    expect(review.value).to.deep.equal({ accuracy: 5, notes: 'Great' });
  });

  it('re-emits the rubric form lifecycle events with the selected run id', async () => {
    const el = (await fixture(
      html`<lr-eval-result
        .runs=${RUNS}
        .columns=${COLUMNS}
        .rubricKeys=${RUBRIC_KEYS}
        selected-run-id="run-b"
        review-skippable
      ></lr-eval-result>`,
    )) as LyraEvalResult;
    await el.updateComplete;
    const review = el.shadowRoot!.querySelector('[part="review"]')!;

    const inputListener = oneEvent(el, 'lr-review-input');
    review.dispatchEvent(new CustomEvent('lr-input', { detail: { value: { accuracy: 2 } } }));
    const inputEvent = await inputListener;
    expect(inputEvent.detail).to.deep.equal({ runId: 'run-b', value: { accuracy: 2 } });

    const validityListener = oneEvent(el, 'lr-review-validity-change');
    review.dispatchEvent(new CustomEvent('lr-validity-change', { detail: { valid: true, errors: {} } }));
    const validityEvent = await validityListener;
    expect(validityEvent.detail).to.deep.equal({ runId: 'run-b', valid: true, errors: {} });

    const submitListener = oneEvent(el, 'lr-review-submit');
    review.dispatchEvent(new CustomEvent('lr-submit', { detail: { value: { accuracy: 5 }, itemId: 'run-b' } }));
    const submitEvent = await submitListener;
    expect(submitEvent.detail).to.deep.equal({ runId: 'run-b', value: { accuracy: 5 } });

    const skipListener = oneEvent(el, 'lr-review-skip');
    review.dispatchEvent(new CustomEvent('lr-skip', { detail: { itemId: 'run-b' } }));
    const skipEvent = await skipListener;
    expect(skipEvent.detail).to.deep.equal({ runId: 'run-b' });
  });

  it('forwards disabled and review-skippable onto the rubric form', async () => {
    const el = (await fixture(
      html`<lr-eval-result .runs=${RUNS} .columns=${COLUMNS} .rubricKeys=${RUBRIC_KEYS} disabled></lr-eval-result>`,
    )) as LyraEvalResult;
    await el.updateComplete;
    const review = el.shadowRoot!.querySelector('[part="review"]') as HTMLElement & { disabled: boolean; skippable: boolean };
    expect(review.disabled).to.be.true;
    expect(review.skippable).to.be.false;
  });

  it('renders a split diff between the baseline run and a distinct selected run, with data-only captions', async () => {
    const el = (await fixture(
      html`<lr-eval-result .runs=${RUNS} .columns=${COLUMNS} selected-run-id="run-b"></lr-eval-result>`,
    )) as LyraEvalResult;
    await el.updateComplete;
    const diffView = el.shadowRoot!.querySelector('[part="diff-view"]') as HTMLElement & { oldText: string; newText: string; layout: string };
    expect(diffView.layout).to.equal('split');
    expect(diffView.oldText).to.equal('line one\nline two');
    expect(diffView.newText).to.equal('line one\nline THREE');
    const labels = el.shadowRoot!.querySelector('[part="diff-labels"]')!;
    expect(labels.querySelector('[part="diff-label-old"]')!.textContent).to.equal('GPT baseline');
    expect(labels.querySelector('[part="diff-label-new"]')!.textContent).to.equal('Claude candidate');
  });

  it('falls back to a unified single-run diff (no caption) when only one run exists', async () => {
    const el = (await fixture(
      html`<lr-eval-result .runs=${[RUNS[0]]} .columns=${COLUMNS}></lr-eval-result>`,
    )) as LyraEvalResult;
    await el.updateComplete;
    const diffView = el.shadowRoot!.querySelector('[part="diff-view"]') as HTMLElement & { oldText: string; newText: string; layout: string };
    expect(diffView.layout).to.equal('unified');
    expect(diffView.oldText).to.equal(diffView.newText);
    expect((el.shadowRoot!.querySelector('[part="diff-labels"]')) == null).to.be.true;
  });

  it('degrades gracefully when selected-run-id or baseline-run-id references a run that does not exist', async () => {
    const el = (await fixture(
      html`<lr-eval-result
        .runs=${RUNS}
        .columns=${COLUMNS}
        .rubricKeys=${RUBRIC_KEYS}
        selected-run-id="does-not-exist"
        baseline-run-id="also-missing"
      ></lr-eval-result>`,
    )) as LyraEvalResult;
    await el.updateComplete;
    expect(el.shadowRoot!.querySelector('[part="grid"]')).to.exist;
    expect((el.shadowRoot!.querySelector('[part="review"]')) == null).to.be.true;
    expect((el.shadowRoot!.querySelector('[part="diff-view"]')) == null).to.be.true;
  });

  it('renders correctly under dir="rtl"', async () => {
    const el = (await fixture(
      html`<lr-eval-result dir="rtl" .runs=${RUNS} .columns=${COLUMNS} .rubricKeys=${RUBRIC_KEYS} selected-run-id="run-b"></lr-eval-result>`,
    )) as LyraEvalResult;
    await el.updateComplete;
    expect(el.shadowRoot!.querySelector('[part="grid"]')).to.exist;
    expect(el.shadowRoot!.querySelector('[part="review"]')).to.exist;
    expect(el.shadowRoot!.querySelector('[part="diff-view"]')).to.exist;
  });

  it('stays within a 320px allocation', async () => {
    const container = document.createElement('div');
    container.style.inlineSize = '320px';
    const el = (await fixture(
      html`<lr-eval-result .runs=${RUNS} .columns=${COLUMNS} .rubricKeys=${RUBRIC_KEYS} selected-run-id="run-b"></lr-eval-result>`,
      { parentNode: container },
    )) as LyraEvalResult;
    await el.updateComplete;
    expect((el as HTMLElement).getBoundingClientRect().width).to.be.at.most(320);
  });

  it('is accessible with an empty runs list', async () => {
    const el = await fixture(html`<lr-eval-result></lr-eval-result>`);
    await expect(el).to.be.accessible();
  });

  it('is accessible with a populated comparison grid, review form, and split diff', async () => {
    const el = (await fixture(
      html`<lr-eval-result
        aria-label="Run comparison"
        .runs=${RUNS}
        .columns=${COLUMNS}
        .rubricKeys=${RUBRIC_KEYS}
        selected-run-id="run-b"
      ></lr-eval-result>`,
    )) as LyraEvalResult;
    await el.updateComplete;
    expect(el.shadowRoot!.querySelector('[part="grid"]')).to.exist;
    expect(el.shadowRoot!.querySelector('[part="review"]')).to.exist;
    expect(el.shadowRoot!.querySelector('[part="diff-view"]')).to.exist;
    await expect(el).to.be.accessible();
  });

  it('suppresses raw rubric and table events after translating them', async () => {
    const el = (await fixture(html`
      <lr-eval-result .runs=${RUNS} .columns=${COLUMNS} .rubricKeys=${RUBRIC_KEYS}></lr-eval-result>
    `)) as LyraEvalResult;
    let rawInputs = 0;
    let reviewInputs = 0;
    const rawRows: string[] = [];
    const activatedRunIds: string[] = [];
    el.addEventListener('lr-input', () => rawInputs++);
    el.addEventListener('lr-review-input', () => reviewInputs++);
    el.addEventListener('lr-row-activate', () => rawRows.push('lr-row-activate'));
    el.addEventListener('lr-row-click', () => rawRows.push('lr-row-click'));
    el.addEventListener('lr-run-activate', (e) => activatedRunIds.push((e as CustomEvent<{ runId: string }>).detail.runId));
    el.shadowRoot!.querySelector('lr-rubric-form')!.dispatchEvent(new CustomEvent('lr-input', {
      bubbles: true,
      composed: true,
      detail: { value: { accuracy: 4 } },
    }));
    // A real row activation: the table fires the canonical lr-row-activate and then its
    // deprecated lr-row-click alias, and the wrapper must translate once and contain both.
    const table = el.shadowRoot!.querySelector('lr-table') as LyraTable<EvalRunResult>;
    const rows = table.shadowRoot!.querySelectorAll<HTMLElement>('[part="row"]');
    rows[1]!.click();
    expect([rawInputs, reviewInputs]).to.deep.equal([0, 1]);
    expect(rawRows).to.deep.equal([]);
    expect(activatedRunIds).to.deep.equal(['run-b']);
  });

  it('contains auxiliary table, rubric, and diff events not declared by the wrapper', async () => {
    const el = await fixture<LyraEvalResult>(html`
      <lr-eval-result .runs=${RUNS} .columns=${COLUMNS} .rubricKeys=${RUBRIC_KEYS}></lr-eval-result>
    `);
    const leaked: string[] = [];
    for (const type of ['lr-selection-change', 'lr-page-change', 'lr-invalid', 'lr-copy', 'lr-copy-error', 'lr-row-click']) {
      el.addEventListener(type, () => leaked.push(type));
    }
    // The deprecated row alias is contained even when it arrives on its own.
    el.shadowRoot!.querySelector('lr-table')!.dispatchEvent(new CustomEvent('lr-row-click', {
      bubbles: true,
      composed: true,
      detail: { row: RUNS[1] },
    }));
    el.shadowRoot!.querySelector('lr-table')!.dispatchEvent(new CustomEvent('lr-selection-change', {
      bubbles: true,
      composed: true,
      detail: { rowKeys: ['run-a'] },
    }));
    el.shadowRoot!.querySelector('lr-table')!.dispatchEvent(new CustomEvent('lr-page-change', {
      bubbles: true,
      composed: true,
      detail: { page: 2 },
    }));
    el.shadowRoot!.querySelector('lr-rubric-form')!.dispatchEvent(new CustomEvent('lr-invalid', {
      bubbles: true,
      composed: true,
    }));
    const diff = el.shadowRoot!.querySelector('lr-diff-view')!;
    diff.dispatchEvent(new CustomEvent('lr-copy', { bubbles: true, composed: true, detail: { text: 'diff' } }));
    diff.dispatchEvent(new CustomEvent('lr-copy-error', {
      bubbles: true,
      composed: true,
      detail: { text: 'diff', reason: 'failed', error: 'denied' },
    }));
    expect(leaked).to.deep.equal([]);
  });
});

it('keeps an in-progress review across a runs refresh and re-seeds it when another run is selected', async () => {
  const el = await fixture<LyraEvalResult>(html`
    <lr-eval-result .runs=${RUNS} .columns=${COLUMNS} .rubricKeys=${RUBRIC_KEYS} selected-run-id="run-b"></lr-eval-result>
  `);
  const form = el.shadowRoot!.querySelector<LyraRubricForm>('lr-rubric-form')!;
  form.shadowRoot!.querySelector('[data-key="notes"] lr-textarea')!.dispatchEvent(
    new CustomEvent('lr-input', { detail: { value: 'Draft' }, bubbles: true, composed: true }),
  );
  el.runs = RUNS.map((run) => ({ ...run, review: run.review && { ...run.review } }));
  el.disabled = true;
  await el.updateComplete;
  expect(form.value).to.deep.equal({ accuracy: 5, notes: 'Draft' });
  el.selectedRunId = 'run-a';
  await el.updateComplete;
  expect(form.value).to.deep.equal({});
});

it('normalizes duplicate run, column, and rubric identities first-wins before composition', async () => {
  const el = await fixture<LyraEvalResult>(html`
    <lr-eval-result
      .runs=${[
        { id: 'same', label: 'First run', output: 'first' },
        { id: 'same', label: 'Later run', output: 'later' },
      ]}
      .columns=${[
        { key: null, label: 'Malformed null column', cell: (run: EvalRunResult) => run.label },
        { key: false, label: 'Malformed boolean column', cell: (run: EvalRunResult) => run.label },
        { key: 'same', label: 'First column', cell: (run: EvalRunResult) => run.label },
        { key: 'same', label: 'Later column', cell: (run: EvalRunResult) => run.output },
        { key: 0, label: 'Malformed numeric column', cell: (run: EvalRunResult) => run.model },
      ] as unknown as TableColumn<EvalRunResult>[]}
      .rubricKeys=${[
        { key: 'same', type: 'comment', label: 'First rubric' },
        { key: 'same', type: 'comment', label: 'Later rubric' },
      ]}
    ></lr-eval-result>
  `);
  const table = el.shadowRoot!.querySelector<LyraTable<EvalRunResult>>('lr-table');
  const rubric = el.shadowRoot!.querySelector<LyraRubricForm>('lr-rubric-form');
  if (!table || !rubric) throw new Error('Expected the normalized table and rubric form to render.');
  expect(table.rows).to.have.length(1);
  expect(table.rows[0]!.label).to.equal('First run');
  expect(table.columns).to.have.length(1);
  expect(table.columns[0]!.label).to.equal('First column');
  expect(rubric.keys).to.have.length(1);
  expect(rubric.keys[0]!.label).to.equal('First rubric');
});

it('handles a non-serializable review object without throwing during render', async () => {
  const circular: Record<string, unknown> = { notes: 'ok' };
  circular['self'] = circular;
  const el = await fixture<LyraEvalResult>(html`
    <lr-eval-result
      .runs=${[{ id: 'r1', label: 'Run 1', output: 'out', review: circular } as unknown as EvalRunResult]}
      .rubricKeys=${[{ key: 'notes', type: 'comment', label: 'Notes' }]}
    ></lr-eval-result>
  `);
  expect(el.shadowRoot!.querySelector('lr-rubric-form') !== null).to.equal(true);
});

it('synchronously gates all legacy review events when disabled flips before the rubric form re-renders', async () => {
  const el = await fixture<LyraEvalResult>(html`
    <lr-eval-result
      .runs=${RUNS}
      .columns=${COLUMNS}
      .rubricKeys=${RUBRIC_KEYS}
      selected-run-id="run-b"
      review-skippable
    ></lr-eval-result>
  `);
  const form = el.shadowRoot!.querySelector<LyraRubricForm>('[part="review"]')!;
  const events: string[] = [];
  for (const type of ['lr-review-input', 'lr-review-validity-change', 'lr-review-submit', 'lr-review-skip']) {
    el.addEventListener(type, () => events.push(type));
  }
  const dispatchAll = (): void => {
    form.dispatchEvent(new CustomEvent('lr-input', { bubbles: true, composed: true, detail: { value: { accuracy: 3 } } }));
    form.dispatchEvent(new CustomEvent('lr-validity-change', { bubbles: true, composed: true, detail: { valid: true, errors: {} } }));
    form.dispatchEvent(new CustomEvent('lr-submit', { bubbles: true, composed: true, detail: { itemId: 'run-b', value: { accuracy: 3 } } }));
    form.dispatchEvent(new CustomEvent('lr-skip', { bubbles: true, composed: true, detail: { itemId: 'run-b' } }));
  };

  el.disabled = true;
  expect(form.disabled).to.equal(false);
  dispatchAll();
  expect(events).to.deep.equal([]);

  await el.updateComplete;
  expect(form.disabled).to.equal(true);

  el.disabled = false;
  await el.updateComplete;
  dispatchAll();
  expect(events).to.deep.equal([
    'lr-review-input',
    'lr-review-validity-change',
    'lr-review-submit',
    'lr-review-skip',
  ]);
});

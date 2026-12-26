import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import '../../lr-rag-eval-dashboard.js';
import type {
  LyraRagEvalDashboard,
  LyraRagEvaluationMetric,
  LyraRagEvaluationRun,
} from '../../lr-rag-eval-dashboard.js';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import { expectLimitNoteStyle } from '../../../../test/limit-note.js';

const metrics: LyraRagEvaluationMetric[] = [
  { id: 'mrr', label: 'MRR', category: 'retrieval', format: 'number' },
  { id: 'groundedness', label: 'Groundedness', category: 'generation', format: 'percent' },
];
const runs: LyraRagEvaluationRun[] = [
  { id: 'run-1', label: 'Baseline', slice: 'all', metrics: { mrr: 0.62, groundedness: 0.8 } },
  { id: 'run-2', label: 'Reranker', slice: 'all', metrics: { mrr: 0.74 } },
  { id: 'run-3', label: 'Legal', slice: 'legal', metrics: { mrr: 0.7, groundedness: 0.88 } },
];

const mount = () => fixture<LyraRagEvalDashboard>(html`<lr-rag-eval-dashboard
  .metrics=${metrics}
  .runs=${runs}
></lr-rag-eval-dashboard>`);

describe('lr-rag-eval-dashboard hardening', () => {
  it('restores the 220px chart height when the chart-height attribute is removed', async () => {
    const el = await mount();
    el.setAttribute('chart-height', '300px');
    await el.updateComplete;
    expect(el.chartHeight).to.equal('300px');
    el.removeAttribute('chart-height');
    await el.updateComplete;
    expect(el.chartHeight).to.equal('220px');
    const chart = el.shadowRoot!.querySelector('lr-lite-chart') as HTMLElement & { height: unknown };
    expect(chart.height).to.equal('220px');
  });

  it('keeps the composed chart activation events inside', async () => {
    const el = await mount();
    const chart = el.shadowRoot!.querySelector('lr-lite-chart') as HTMLElement & { updateComplete: Promise<boolean> };
    await chart.updateComplete;
    const seen: string[] = [];
    let reachedChart = 0;
    for (const name of ['lr-datum-activate', 'lr-category-activate']) {
      el.addEventListener(name, () => seen.push(name));
      chart.addEventListener(name, () => (reachedChart += 1));
    }
    await waitUntil(() => chart.shadowRoot!.querySelector('svg [role="button"]') !== null, 'the trend renders activatable points');
    const point = chart.shadowRoot!.querySelector<SVGElement>('svg [role="button"]')!;
    point.dispatchEvent(new MouseEvent('click', { bubbles: true, composed: true }));
    expect(reachedChart, 'precondition: the chart activated a point').to.be.greaterThan(0);
    expect(seen).to.deep.equal([]);
  });

  it('caps metric controls at 500 with a localized notice, reserving the active metric', async () => {
    const many: LyraRagEvaluationMetric[] = Array.from({ length: 501 }, (_, index) => ({
      id: `m${index}`, label: `Metric ${index}`, category: 'retrieval',
    }));
    const el = await fixture<LyraRagEvalDashboard>(html`<lr-rag-eval-dashboard
      without-chart
      metric-id="m500"
      .metrics=${many}
      .runs=${[{ id: 'r', label: 'Run', metrics: { m500: 1 } }]}
    ></lr-rag-eval-dashboard>`);
    const buttons = [...el.shadowRoot!.querySelectorAll('[part~="metric"]')];
    expect(buttons.length).to.equal(500);
    expect(buttons.at(-1)?.getAttribute('data-metric-id')).to.equal('m500');
    expect(buttons.at(-1)?.getAttribute('aria-pressed')).to.equal('true');
    expect(el.shadowRoot!.querySelector('[part="metrics-limit"]')?.textContent).to.equal('Only the first 500 metrics are shown.');
    expectLimitNoteStyle(el.shadowRoot!.querySelector('[part="metrics-limit"]')!);
  });

  it('moves focus to the base region when the focused run leaves an empty dashboard', async () => {
    const el = await mount();
    const run = el.shadowRoot!.querySelector<HTMLButtonElement>('[part="run"]')!;
    await focusByKeyboard(run);
    expect(el.shadowRoot!.activeElement === run, 'precondition').to.equal(true);
    el.runs = [];
    await el.updateComplete;
    await waitUntil(() => el.shadowRoot!.activeElement !== null, 'focus stays inside the dashboard');
    expect(el.shadowRoot!.activeElement?.getAttribute('part')).to.equal('base');
  });

  it('forwards strings overrides to its composed children', async () => {
    const el = await mount();
    el.strings = { noData: 'Keine Daten' };
    await el.updateComplete;
    const stat = el.shadowRoot!.querySelector('lr-stat') as HTMLElement & { strings: Record<string, unknown> };
    const chart = el.shadowRoot!.querySelector('lr-lite-chart') as HTMLElement & { strings: Record<string, unknown> };
    expect(stat.strings['noData']).to.equal('Keine Daten');
    expect(chart.strings['noData']).to.equal('Keine Daten');
  });

  const focusedPart = (el: LyraRagEvalDashboard): string | null => el.shadowRoot!.activeElement?.getAttribute('part') ?? null;

  it('keeps focus in an unavailable slice that has no controls, and through emptying and refilling', async () => {
    const unsliced = runs.map(({ slice: _slice, ...run }) => run);
    const el = await fixture<LyraRagEvalDashboard>(html`<lr-rag-eval-dashboard without-chart .metrics=${metrics} .runs=${unsliced}></lr-rag-eval-dashboard>`);
    await focusByKeyboard(el.shadowRoot!.querySelector<HTMLButtonElement>('[part="run"]')!);
    el.slice = 'ghost'; await el.updateComplete;
    expect(focusedPart(el), 'unavailable slice').to.equal('base');
    el.slice = ''; await el.updateComplete;
    expect(focusedPart(el), 'available again').to.equal('base');
    el.runs = []; await el.updateComplete;
    expect(focusedPart(el), 'empty').to.equal('base');
    el.runs = unsliced; await el.updateComplete;
    expect(el.shadowRoot!.querySelectorAll('[part="run"]').length).to.equal(3);
    expect(focusedPart(el), 'refilled').to.equal('base');
  });

  it('keeps focus on the same slice button when an unavailable slice is replaced by a valid one', async () => {
    const el = await mount();
    el.slice = 'ghost'; await el.updateComplete;
    expect(el.shadowRoot!.querySelectorAll('[part="run"]').length).to.equal(0);
    await focusByKeyboard(el.shadowRoot!.querySelector<HTMLButtonElement>('[data-slice="legal"]')!);
    el.slice = 'legal'; await el.updateComplete;
    expect(el.shadowRoot!.querySelectorAll('[part="run"]').length).to.equal(1);
    expect(el.shadowRoot!.activeElement?.getAttribute('data-slice')).to.equal('legal');
  });

  it('moves focus from a removed trend chart to the run that holds the Tab stop', async () => {
    const el = await mount();
    const chart = el.shadowRoot!.querySelector('lr-lite-chart') as HTMLElement & { updateComplete: Promise<boolean> };
    await waitUntil(() => chart.shadowRoot!.querySelector('svg [role="button"]') !== null, 'the trend renders activatable points');
    await focusByKeyboard(chart.shadowRoot!.querySelector<SVGElement>('svg [role="button"][tabindex="0"]') ?? chart.shadowRoot!.querySelector<SVGElement>('svg [role="button"]')!);
    expect(el.shadowRoot!.activeElement === chart, 'precondition').to.equal(true);
    el.withoutChart = true; await el.updateComplete;
    expect(el.shadowRoot!.querySelectorAll('lr-lite-chart').length).to.equal(0);
    expect(focusedPart(el)).to.equal('run');
    expect(el.shadowRoot!.activeElement?.getAttribute('tabindex')).to.equal('0');
  });

  it('takes each latest metric value from the newest run with a finite one', async () => {
    const el = await fixture<LyraRagEvalDashboard>(html`<lr-rag-eval-dashboard without-chart
      .metrics=${[{ id: 'a', label: 'A', category: 'system' }, { id: 'b', label: 'B', category: 'system' }, { id: 'c', label: 'C', category: 'system' }]}
      .runs=${[
        { id: 'old', label: 'Old', metrics: { a: 1, b: 2 } },
        { id: 'mid', label: 'Mid', metrics: { a: Number.NaN, b: 3 } },
        { id: 'new', label: 'New', metrics: { b: Number.POSITIVE_INFINITY, c: Number.NaN } },
      ]}></lr-rag-eval-dashboard>`);
    const values = [...el.shadowRoot!.querySelectorAll('lr-stat')].map((stat) => (stat as HTMLElement & { value: string }).value);
    expect(values).to.deep.equal(['1', '3', 'No data']);
  });

  it('contains composed child chart zoom, legend, and source-selection events inside the dashboard', async () => {
    const el = await mount();
    const chart = el.shadowRoot!.querySelector('lr-lite-chart')!;
    const names = [
      'lr-zoom-request',
      'lr-zoom',
      'lr-legend-visibility-change-request',
      'lr-legend-visibility-change',
      'lr-source-point-select',
      'lr-source-category-select',
    ];
    const leaked: string[] = [];
    for (const name of names) el.addEventListener(name, () => leaked.push(name));
    for (const name of names) {
      chart.dispatchEvent(new CustomEvent(name, { detail: {}, bubbles: true, composed: true }));
    }
    expect(leaked).to.deep.equal([]);
  });
});

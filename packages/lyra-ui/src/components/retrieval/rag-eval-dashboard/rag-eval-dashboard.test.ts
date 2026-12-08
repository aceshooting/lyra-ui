import { aTimeout, expect, fixture, html, oneEvent, waitUntil } from '@open-wc/testing';
import { sinkTexts } from '../../../../test/announcements.js';
import { expectDevWarning } from '../../../../test/expected-dev-warnings.js';
import { collectionTruncationWarningKey } from '../../../internal/collection-snapshot.js';
import '../../lr-rag-eval-dashboard.js';
import type {
  LyraRagEvalDashboard,
  LyraRagEvaluationMetric,
  LyraRagEvaluationRun,
} from '../../lr-rag-eval-dashboard.js';
import type { LyraStat } from '../../data/stat/stat.class.js';
import { setForcedColors } from '../../../../test/wtr-media.js';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';

const metrics: LyraRagEvaluationMetric[] = [
  { id: 'mrr', label: 'MRR', category: 'retrieval', format: 'number' },
  {
    id: 'groundedness',
    label: 'Groundedness',
    category: 'generation',
    format: 'percent',
  },
];
const runs: LyraRagEvaluationRun[] = [
  {
    id: 'run-1',
    label: 'Baseline',
    slice: 'all',
    metrics: { mrr: 0.62, groundedness: 0.8 },
  },
  {
    id: 'run-2',
    label: 'Reranker',
    slice: 'all',
    metrics: { mrr: 0.74, groundedness: 0.91 },
  },
  {
    id: 'run-3',
    label: 'Legal',
    slice: 'legal',
    metrics: { mrr: 0.7, groundedness: 0.88 },
  },
];

it('renders latest metric cards, a selected trend, and filters runs by slice', async () => {
  const el = (await fixture(
    html`<lr-rag-eval-dashboard
      .metrics=${metrics}
      .runs=${runs}
      metric-id="groundedness"
      slice="all"
    ></lr-rag-eval-dashboard>`
  )) as LyraRagEvalDashboard;
  const stats = [...el.shadowRoot!.querySelectorAll('lr-stat')] as LyraStat[];
  expect(stats.length).to.equal(2);
  for (const stat of stats) {
    await stat.updateComplete;
    const chrome = getComputedStyle(
      stat.shadowRoot!.querySelector('[part="base"]') as HTMLElement
    );
    expect(stat.frame).to.equal('plain');
    expect(chrome.borderTopWidth).to.equal('0px');
    expect(chrome.backgroundColor).to.equal('rgba(0, 0, 0, 0)');
    expect(chrome.paddingTop).to.equal('0px');
  }
  expect(el.shadowRoot!.querySelectorAll('[part="run"]').length).to.equal(2);
  const chart = el.shadowRoot!.querySelector('lr-lite-chart')!;
  expect(chart.datasets).to.deep.equal([
    { label: 'Groundedness', data: [0.8, 0.91] },
  ]);
});

it('distinguishes missing measurements from recorded numeric or percent zero', async () => {
  const el = await fixture<LyraRagEvalDashboard>(html`
    <lr-rag-eval-dashboard
      locale="en-US"
      metric-id="groundedness"
      .metrics=${[...metrics, { id: 'coverage', label: 'Coverage', category: 'generation', format: 'percent' }]}
      .runs=${[{ id: 'run', label: 'Partial run', metrics: { mrr: 0, coverage: 0 } }]}
    ></lr-rag-eval-dashboard>
  `);
  const stats = () => [...el.shadowRoot!.querySelectorAll('lr-stat')].map((stat) => stat.value);
  expect(stats()).to.deep.equal(['0', 'No data', '0%']);
  const chart = el.shadowRoot!.querySelector('lr-lite-chart')!;
  expect(chart.datasets).to.deep.equal([{ label: 'Groundedness', data: [null] }]);
  expect(el.shadowRoot!.querySelector('[part="run"]')?.textContent?.trim()).to.equal('Partial run');

  el.strings = { noData: 'Unmeasured' };
  await el.updateComplete;
  expect(stats()).to.deep.equal(['0', 'Unmeasured', '0%']);
});

it('renders each required metric category as visible card metadata', async () => {
  const el = await fixture<LyraRagEvalDashboard>(html`
    <lr-rag-eval-dashboard
      .metrics=${metrics}
      .runs=${runs}
    ></lr-rag-eval-dashboard>
  `);
  expect(
    [...el.shadowRoot!.querySelectorAll('[part="metric-category"]')].map(
      (category) => category.textContent?.trim()
    )
  ).to.deep.equal(['retrieval', 'generation']);
});

it('exposes the selected slice and metric border through a component-scoped token', async () => {
  const el = await fixture<LyraRagEvalDashboard>(html`
    <lr-rag-eval-dashboard
      metric-id="mrr"
      slice="all"
      style="--lr-rag-eval-dashboard-selected-border-color: rgb(12, 34, 56)"
      .metrics=${metrics}
      .runs=${runs}
    ></lr-rag-eval-dashboard>
  `);
  for (const selected of el.shadowRoot!.querySelectorAll<HTMLElement>(
    '[part~="slice-selected"], [part~="metric-selected"]'
  )) {
    expect(getComputedStyle(selected).borderTopColor).to.equal(
      'rgb(12, 34, 56)'
    );
  }
});

it('omits valid-id runs whose metrics record is malformed', async () => {
  const el = (await fixture(
    html`<lr-rag-eval-dashboard
      .metrics=${metrics}
      .runs=${[{ id: 'bad', label: 'Malformed' }, runs[0]]}
    ></lr-rag-eval-dashboard>`
  )) as LyraRagEvalDashboard;

  expect(el.shadowRoot!.querySelectorAll('[part="run"]')).to.have.length(1);
  expect(el.shadowRoot!.textContent).to.contain('Baseline');
  expect(el.shadowRoot!.textContent).to.not.contain('Malformed');
});

it('emits controlled metric, slice, and run selection events', async () => {
  const el = (await fixture(
    html`<lr-rag-eval-dashboard
      .metrics=${metrics}
      .runs=${runs}
      metric-id="mrr"
    ></lr-rag-eval-dashboard>`
  )) as LyraRagEvalDashboard;

  const metricPending = oneEvent(el, 'lr-metric-change-request');
  (
    el.shadowRoot!.querySelector(
      '[data-metric-id="groundedness"]'
    ) as HTMLButtonElement
  ).click();
  expect((await metricPending).detail).to.deep.equal({
    metricId: 'groundedness',
  });

  const slicePending = oneEvent(el, 'lr-slice-change-request');
  (
    el.shadowRoot!.querySelector('[data-slice="legal"]') as HTMLButtonElement
  ).click();
  expect((await slicePending).detail).to.deep.equal({ slice: 'legal' });

  const runPending = oneEvent(el, 'lr-run-activate');
  (el.shadowRoot!.querySelector('[part="run"]') as HTMLButtonElement).click();
  expect((await runPending).detail).to.deep.equal({ runId: runs[0]!.id, run: runs[0] });
});

it('has a localized empty state and one populated overall owner', async () => {
  const empty = (await fixture(
    html`<lr-rag-eval-dashboard
      .strings=${{ ragEvalDashboardEmpty: 'Aucune évaluation disponible' }}
    ></lr-rag-eval-dashboard>`
  )) as LyraRagEvalDashboard;
  expect(
    empty.shadowRoot!.querySelector('lr-empty')?.getAttribute('heading')
  ).to.equal('Aucune évaluation disponible');
  empty.setAttribute('aria-label', 'Empty RAG quality');
  await empty.updateComplete;
  expect(
    empty.shadowRoot!.querySelector('[part="base"]')!.getAttribute('aria-label')
  ).to.equal(null);
  expect(
    empty.shadowRoot!.querySelector('[part="base"]')!.getAttribute('role')
  ).to.equal(null);
  const populated = (await fixture(
    html`<lr-rag-eval-dashboard
      aria-label="RAG quality"
      .metrics=${metrics}
      .runs=${runs}
    ></lr-rag-eval-dashboard>`
  )) as LyraRagEvalDashboard;
  expect(populated.getAttribute('aria-label')).to.equal('RAG quality');
  expect(
    populated
      .shadowRoot!.querySelector('[part="base"]')!
      .getAttribute('aria-label')
  ).to.equal(null);
  expect(
    populated.shadowRoot!.querySelector('[part="base"]')!.getAttribute('role')
  ).to.equal(null);
  populated.setAttribute('aria-label', '');
  await populated.updateComplete;
  expect(populated.getAttribute('aria-label')).to.equal('');
  expect(
    populated
      .shadowRoot!.querySelector('[part="base"]')!
      .getAttribute('aria-label')
  ).to.equal('');
  expect(
    populated.shadowRoot!.querySelector('[part="base"]')!.getAttribute('role')
  ).to.equal('region');
  populated.setAttribute('aria-label', 'Revised RAG quality');
  await populated.updateComplete;
  expect(populated.getAttribute('aria-label')).to.equal('Revised RAG quality');
  expect(
    populated
      .shadowRoot!.querySelector('[part="base"]')!
      .getAttribute('aria-label')
  ).to.equal(null);
  expect(
    populated.shadowRoot!.querySelector('[part="base"]')!.getAttribute('role')
  ).to.equal(null);
  await expect(populated).to.be.accessible();
});

it('applies per-instance strings to the evaluation region label', async () => {
  const el = (await fixture(html`<lr-rag-eval-dashboard
    .strings=${{ ragEvalDashboardLabel: 'Localized RAG evaluation' }}
  ></lr-rag-eval-dashboard>`)) as LyraRagEvalDashboard;
  expect(
    el.shadowRoot!.querySelector('[part="base"]')!.getAttribute('aria-label')
  ).to.equal('Localized RAG evaluation');
});

it('honors an explicitly empty label as genuinely empty, distinct from omitting it', async () => {
  const el = (await fixture(
    html`<lr-rag-eval-dashboard
      .metrics=${metrics}
      .runs=${runs}
    ></lr-rag-eval-dashboard>`
  )) as LyraRagEvalDashboard;
  expect(el.label).to.equal(undefined);
  expect(
    el.shadowRoot!.querySelector('[part="heading"]')!.textContent
  ).to.equal('RAG evaluation dashboard');
  expect(
    el.shadowRoot!.querySelector('[part="base"]')!.getAttribute('aria-label')
  ).to.equal('RAG evaluation dashboard');

  el.label = '';
  await el.updateComplete;
  expect(
    el.shadowRoot!.querySelector('[part="heading"]')!.textContent
  ).to.equal('');
  expect(
    el.shadowRoot!.querySelector('[part="base"]')!.getAttribute('aria-label')
  ).to.equal('');
});

it('preserves an unavailable controlled slice and renders a localized unavailable-filter state', async () => {
  const el = (await fixture(html`
    <lr-rag-eval-dashboard
      aria-label="Unavailable RAG slice"
      slice="missing"
      .metrics=${metrics}
      .runs=${runs}
      .strings=${{
        ragEvalDashboardSliceUnavailable: 'Aucune exécution pour {slice}.',
      }}
    ></lr-rag-eval-dashboard>
  `)) as LyraRagEvalDashboard;

  expect(el.slice).to.equal('missing');
  expect(
    el.shadowRoot!.querySelectorAll('[part~="slice"][aria-pressed="true"]')
      .length
  ).to.equal(0);
  expect(
    el.shadowRoot!.querySelector('[part="empty"]')?.getAttribute('heading')
  ).to.equal('Aucune exécution pour missing.');
  expect(el.shadowRoot!.querySelectorAll('[part="run"]').length).to.equal(0);
  expect(el.shadowRoot!.querySelectorAll('lr-stat').length).to.equal(0);
  expect(el.shadowRoot!.querySelector('lr-lite-chart') === null).to.equal(true);
  expect(
    el.shadowRoot!.querySelector('[part="base"]')!.getAttribute('aria-label')
  ).to.equal(null);
  expect(
    el.shadowRoot!.querySelector('[part="base"]')!.getAttribute('role')
  ).to.equal(null);
});

it('omits the trend chart when without-chart is set', async () => {
  const el = (await fixture(
    html`<lr-rag-eval-dashboard
      .metrics=${metrics}
      .runs=${runs}
      metric-id="groundedness"
      slice="all"
    ></lr-rag-eval-dashboard>`
  )) as LyraRagEvalDashboard;
  expect(el.shadowRoot!.querySelector('[part="chart"]') === null).to.equal(
    false
  );

  el.withoutChart = true;
  await el.updateComplete;

  expect(el.shadowRoot!.querySelector('[part="chart"]') === null).to.equal(
    true
  );
  expect(el.shadowRoot!.querySelector('lr-lite-chart') === null).to.equal(true);
});


it('omits blank and later duplicate metric and run ids before fallback, filters, rendering, and actions', async () => {
  const firstMetric: LyraRagEvaluationMetric = {
    id: 'metric-1',
    label: 'First metric',
    category: 'retrieval',
  };
  const firstRun: LyraRagEvaluationRun = {
    id: 'run-1',
    label: 'First run',
    slice: 'first-slice',
    metrics: { 'metric-1': 0.5 },
  };
  const el = (await fixture(html`
    <lr-rag-eval-dashboard
      .metrics=${[
        { ...firstMetric, id: '' },
        firstMetric,
        { ...firstMetric, label: 'Later metric' },
      ]}
      .runs=${[
        { ...firstRun, id: ' ' },
        firstRun,
        { ...firstRun, label: 'Later run', slice: 'later-slice' },
      ]}
    ></lr-rag-eval-dashboard>
  `)) as LyraRagEvalDashboard;

  expect(el.shadowRoot!.querySelectorAll('[part~="metric"]').length).to.equal(
    1
  );
  expect(el.shadowRoot!.querySelectorAll('[part="run"]').length).to.equal(1);
  expect((el.shadowRoot!.querySelector('lr-stat') as LyraStat).label).to.equal(
    firstMetric.label
  );
  expect(el.shadowRoot!.querySelector('[data-slice="later-slice"]') === null).to
    .be.true;

  const metricSelected = oneEvent(el, 'lr-metric-change-request');
  el.shadowRoot!.querySelector<HTMLButtonElement>('[part~="metric"]')!.click();
  expect((await metricSelected).detail).to.deep.equal({
    metricId: firstMetric.id,
  });

  const runSelected = oneEvent(el, 'lr-run-activate');
  el.shadowRoot!.querySelector<HTMLButtonElement>('[part="run"]')!.click();
  expect((await runSelected).detail).to.deep.equal({ runId: firstRun.id, run: firstRun });
});

it('renders runs without metric definitions or slices as bounded history only', async () => {
  const el = (await fixture(html`
    <lr-rag-eval-dashboard
      .metrics=${[]}
      .runs=${[{ id: 'run-only', label: 'Unscored run', metrics: {} }]}
    ></lr-rag-eval-dashboard>
  `)) as LyraRagEvalDashboard;

  expect(el.shadowRoot!.querySelector('[part="slices"]') === null).to.equal(
    true
  );
  expect(el.shadowRoot!.querySelector('[part="chart"]') === null).to.equal(
    true
  );
  expect(el.shadowRoot!.querySelectorAll('[part="metric"]').length).to.equal(0);
  expect(
    el.shadowRoot!.querySelector('[part="run"]')!.textContent!.trim()
  ).to.equal('Unscored run');
});

it('keeps run history to one tab stop and moves focus with Arrow, Home and End', async () => {
  const el = (await fixture(html`<lr-rag-eval-dashboard .runs=${[
    { id: 'one', label: 'One', metrics: {} },
    { id: 'two', label: 'Two', metrics: {} },
    { id: 'three', label: 'Three', metrics: {} },
  ]}></lr-rag-eval-dashboard>`)) as LyraRagEvalDashboard;
  const buttons = [...el.shadowRoot!.querySelectorAll<HTMLButtonElement>('[part="run"]')];
  expect(buttons.map((button) => button.tabIndex)).to.deep.equal([0, -1, -1]);
  await focusByKeyboard(buttons[0]!);
  buttons[0]!.dispatchEvent(new KeyboardEvent('keydown', { key: 'End', bubbles: true }));
  expect(el.shadowRoot!.activeElement === buttons[2]).to.equal(true);
  await el.updateComplete;
  expect(buttons.map((button) => button.tabIndex)).to.deep.equal([-1, -1, 0]);
  buttons[2]!.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }));
  expect(el.shadowRoot!.activeElement === buttons[0]).to.equal(true);
});

it('leaves modified and unrelated keys in run history to the browser', async () => {
  const el = (await fixture(html`<lr-rag-eval-dashboard .runs=${[
    { id: 'one', label: 'One', metrics: {} },
    { id: 'two', label: 'Two', metrics: {} },
  ]}></lr-rag-eval-dashboard>`)) as LyraRagEvalDashboard;
  const buttons = [...el.shadowRoot!.querySelectorAll<HTMLButtonElement>('[part="run"]')];
  await focusByKeyboard(buttons[0]!);
  for (const init of [{ key: 'End', ctrlKey: true }, { key: 'ArrowRight' }]) {
    const event = new KeyboardEvent('keydown', { ...init, bubbles: true, cancelable: true });
    buttons[0]!.dispatchEvent(event);
    expect(event.defaultPrevented, init.key).to.equal(false);
    expect(el.shadowRoot!.activeElement === buttons[0], init.key).to.equal(true);
  }
});

it('normalizes non-array collections and non-finite metric values', async () => {
  const el = (await fixture(html`
    <lr-rag-eval-dashboard
      .metrics=${[{ id: 'score', label: 'Score', category: 'retrieval' }]}
      .runs=${[
        {
          id: 'bad',
          label: 'Unavailable score',
          metrics: { score: Number.NaN },
        },
      ]}
    ></lr-rag-eval-dashboard>
  `)) as LyraRagEvalDashboard;
  const stat = el.shadowRoot!.querySelector('lr-stat') as LyraStat;
  expect(stat.value).to.equal('No data');
  expect(
    el.shadowRoot!.querySelector('[part="run"]')!.querySelectorAll('span')
      .length
  ).to.equal(1);
  expect(
    el.shadowRoot!.querySelector('lr-lite-chart')!.datasets
  ).to.deep.equal([{ label: 'Score', data: [null] }]);

  el.metrics = null as unknown as readonly LyraRagEvaluationMetric[];
  el.runs = null as unknown as readonly LyraRagEvaluationRun[];
  await el.updateComplete;
  expect(el.shadowRoot!.querySelector('[part="empty"]')).to.exist;
});

it('never falsely marks metrics[0] selected for an unmatched controlled metricId (regression)', async () => {
  const el = (await fixture(html`
    <lr-rag-eval-dashboard
      .metrics=${metrics}
      .runs=${runs}
      metric-id="does-not-exist"
    ></lr-rag-eval-dashboard>
  `)) as LyraRagEvalDashboard;
  // The host's own readback must still report exactly what was authored -- this is never in
  // question, but stated for contrast with the rendered state below.
  expect(el.metricId).to.equal('does-not-exist');
  // No metric may render as selected: silently substituting metrics[0] as "selected" while the
  // host reads back a different, unmatched metricId is the defect (contrast with the sibling
  // `slice` property, which renders its own explicit unavailable state for the identical shape).
  const selected = el.shadowRoot!.querySelectorAll('[part~="metric-selected"]');
  expect(selected.length).to.equal(0);
  for (const button of el.shadowRoot!.querySelectorAll('[part~="metric"]')) {
    expect(button.getAttribute('aria-pressed')).to.equal('false');
  }
  // No chart is fabricated from the wrong metric's data either.
  expect(el.shadowRoot!.querySelector('lr-lite-chart') === null).to.be.true;
});

describe('lr-rag-eval-dashboard render cap', () => {
  it('caps rendered run rows at 500 and shows a localized truncation notice', async () => {
    const manyRuns: LyraRagEvaluationRun[] = Array.from(
      { length: 520 },
      (_unused, index) => ({
        id: `run-${index}`,
        label: `Run ${index}`,
        metrics: { mrr: 0.5 },
      })
    );
    const el = (await fixture(html`
      <lr-rag-eval-dashboard .metrics=${metrics} .runs=${manyRuns}></lr-rag-eval-dashboard>
    `)) as LyraRagEvalDashboard;
    expect(
      el.shadowRoot!.querySelectorAll('[part="run"]').length,
      'the run-history projection stays capped'
    ).to.equal(500);
    const limit = el.shadowRoot!.querySelector('[part="limit"]');
    expect(limit, 'a localized truncation notice is shown').to.exist;
    expect(limit!.textContent).to.contain('500');
    expect(limit!.textContent).to.include('most recent');
  });

  it('renders no truncation notice at or under the render cap', async () => {
    const el = (await fixture(html`
      <lr-rag-eval-dashboard .metrics=${metrics} .runs=${runs}></lr-rag-eval-dashboard>
    `)) as LyraRagEvalDashboard;
    expect(el.shadowRoot!.querySelector('[part="limit"]') === null).to.equal(true);
  });
});

describe('lr-rag-eval-dashboard retired show-chart alias', () => {
  const observe = (el: LyraRagEvalDashboard): string => String(el.shadowRoot!.querySelector('[part="chart"]') !== null);
  const mount = (markup: ReturnType<typeof html>) => fixture<LyraRagEvalDashboard>(markup);

  it('applies without-chart with canonical defaults', async () => {
    let canonical = '';
    let plain = '';
    canonical = observe(await mount(html`<lr-rag-eval-dashboard .metrics=${metrics} .runs=${runs} metric-id="groundedness" slice="all" without-chart></lr-rag-eval-dashboard>`));
    plain = observe(await mount(html`<lr-rag-eval-dashboard .metrics=${metrics} .runs=${runs} metric-id="groundedness" slice="all"></lr-rag-eval-dashboard>`));
    expect(canonical).to.not.equal(plain);
  });
});

describe('lr-rag-eval-dashboard review fixes', () => {
  const series = (count: number): LyraRagEvaluationRun[] =>
    Array.from({ length: count }, (_unused, index) => ({ id: `run-${index}`, label: `Run ${index}`, metrics: { mrr: index / 1000 } }));

  it('keeps the most recent runs in the chart and history, ending where the metric cards do', async () => {
    const el = await fixture<LyraRagEvalDashboard>(html`<lr-rag-eval-dashboard .metrics=${metrics} .runs=${series(600)}></lr-rag-eval-dashboard>`);
    const labels = [...el.shadowRoot!.querySelectorAll('[part="run"] > span:first-child')].map((node) => node.textContent);
    expect(labels[0]).to.equal('Run 100');
    expect(labels.at(-1)).to.equal('Run 599');
    const chart = el.shadowRoot!.querySelector('lr-lite-chart') as unknown as { labels: string[] };
    expect(chart.labels[0]).to.equal('Run 100');
    expect(chart.labels.at(-1)).to.equal('Run 599');
    expect((el.shadowRoot!.querySelector('lr-stat') as LyraStat).value).to.equal('0.599');
  });

  it('hands the chart the same inputs across an unrelated update', async () => {
    const el = await fixture<LyraRagEvalDashboard>(html`<lr-rag-eval-dashboard .metrics=${metrics} .runs=${runs}></lr-rag-eval-dashboard>`);
    const chart = el.shadowRoot!.querySelector('lr-lite-chart') as HTMLElement & { labels: unknown; datasets: unknown };
    const before = [chart.labels, chart.datasets];
    el.label = 'Evaluation';
    await el.updateComplete;
    expect(chart.labels === before[0] && chart.datasets === before[1]).to.equal(true);
  });

  it('reports a metric, slice or run pick as a request event, and never the removed change events', async () => {
    const el = await fixture<LyraRagEvalDashboard>(html`<lr-rag-eval-dashboard .metrics=${metrics} .runs=${runs} metric-id="mrr"></lr-rag-eval-dashboard>`);
    const seen: string[] = [];
    let activatedDetail: unknown;
    for (const name of ['lr-metric-change-request', 'lr-metric-change', 'lr-slice-change-request', 'lr-slice-change', 'lr-run-activate', 'lr-run-change'])
      el.addEventListener(name, (event) => {
        const detail = (event as CustomEvent).detail;
        if (name === 'lr-run-activate') activatedDetail = detail;
        seen.push(`${name}:${JSON.stringify(detail)}`);
      });
    el.shadowRoot!.querySelector<HTMLElement>('[data-metric-id="groundedness"]')!.click();
    el.shadowRoot!.querySelector<HTMLElement>('[data-slice="legal"]')!.click();
    el.shadowRoot!.querySelector<HTMLElement>('[part="run"]')!.click();
    expect(seen).to.deep.equal([
      'lr-metric-change-request:{"metricId":"groundedness"}',
      'lr-slice-change-request:{"slice":"legal"}',
      `lr-run-activate:${JSON.stringify({ runId: runs[0]!.id, run: runs[0] })}`,
    ]);
    expect(Object.isFrozen(activatedDetail)).to.equal(true);
    expect(Object.isFrozen((activatedDetail as { run: unknown }).run)).to.equal(true);
  });

  it('marks the selected slice and metric with an outline under forced colors', async () => {
    const el = await fixture<LyraRagEvalDashboard>(html`<lr-rag-eval-dashboard .metrics=${metrics} .runs=${runs} metric-id="mrr" slice="all"></lr-rag-eval-dashboard>`);
    const selected = ['slice-selected', 'metric-selected'].map((part) => el.shadowRoot!.querySelector(`[part~="${part}"]`)!);
    expect(selected.map((node) => getComputedStyle(node).outlineStyle)).to.deep.equal(['none', 'none']);
    try {
      await setForcedColors('active');
      expect(selected.map((node) => getComputedStyle(node).outlineStyle)).to.deep.equal(['solid', 'solid']);
    } finally {
      await setForcedColors('none');
    }
  });
});

describe('lr-rag-eval-dashboard heading level', () => {
  it('keeps level 2 with the run history one level below, takes heading-level, and drops semantics for none', async () => {
    const el = await fixture<LyraRagEvalDashboard>(html`<lr-rag-eval-dashboard .metrics=${metrics} .runs=${runs}></lr-rag-eval-dashboard>`);
    const levels = (): (string | null)[] => ['heading', 'runs-heading'].map((part) => el.shadowRoot!.querySelector(`[part="${part}"]`)!.getAttribute('aria-level'));
    expect(levels()).to.deep.equal(['2', '3']);
    el.setAttribute('heading-level', '4');
    await el.updateComplete;
    expect(levels()).to.deep.equal(['4', '5']);
    el.setAttribute('heading-level', 'none');
    await el.updateComplete;
    expect(levels()).to.deep.equal([null, null]);
  });
});


describe('blank label', () => {
  it('falls back to the localized default heading for a whitespace-only label and drops the heading role for an empty one', async () => {
    const base = (await fixture(html`<lr-rag-eval-dashboard  .runs=${runs}></lr-rag-eval-dashboard>`)) as HTMLElement;
    const spaced = (await fixture(html`<lr-rag-eval-dashboard label="   " heading-level="2"  .runs=${runs}></lr-rag-eval-dashboard>`)) as HTMLElement;
    const part = (el: HTMLElement) => el.shadowRoot!.querySelector('[part="heading"]') as HTMLElement;
    expect(part(spaced).textContent!.trim()).to.not.equal('');
    expect(part(spaced).textContent!.trim()).to.equal(part(base).textContent!.trim());
    expect(part(spaced).getAttribute('role')).to.equal('heading');
    const empty = await fixture<LyraRagEvalDashboard>(html`<lr-rag-eval-dashboard label="" heading-level="2" .runs=${runs}></lr-rag-eval-dashboard>`);
    expect(part(empty).hasAttribute('role')).to.equal(false);
    expect(part(empty).hasAttribute('aria-level')).to.equal(false);
    empty.slice = 'missing';
    await empty.updateComplete;
    expect(part(empty).hasAttribute('role')).to.equal(false);
    expect(part(empty).hasAttribute('aria-level')).to.equal(false);
  });
});

it('never rounds a small nonzero percent metric to 0%', async () => {
  const el = await fixture<LyraRagEvalDashboard>(html`
    <lr-rag-eval-dashboard
      locale="en-US"
      metric-id="coverage"
      .metrics=${[{ id: 'coverage', label: 'Coverage', category: 'generation', format: 'percent' }]}
      .runs=${[{ id: 'run', label: 'Run', metrics: { coverage: 0.0004 } }]}
    ></lr-rag-eval-dashboard>
  `);
  const values = [...el.shadowRoot!.querySelectorAll('lr-stat')].map((stat) => stat.value);
  expect(values).to.deep.equal(['<0.1%']);
});

it('shows out-of-range percent values as-is so cards match the plotted value', async () => {
  const el = await fixture<LyraRagEvalDashboard>(html`
    <lr-rag-eval-dashboard
      locale="en-US"
      .metrics=${[
        { id: 'over', label: 'Over', category: 'generation', format: 'percent' },
        { id: 'under', label: 'Under', category: 'generation', format: 'percent' },
      ]}
      .runs=${[{ id: 'run', label: 'Run', metrics: { over: 1.5, under: -0.2 } }]}
    ></lr-rag-eval-dashboard>
  `);
  const values = [...el.shadowRoot!.querySelectorAll('lr-stat')].map((stat) => stat.value);
  expect(values).to.deep.equal(['150%', '-20%']);
});

it('shows a localized unavailable state for an unmatched controlled metricId and clears it on match', async () => {
  const el = await fixture<LyraRagEvalDashboard>(html`
    <lr-rag-eval-dashboard .metrics=${metrics} .runs=${runs} metric-id="missing"></lr-rag-eval-dashboard>
  `);
  const notice = () => el.shadowRoot!.querySelector('[part="metric-unavailable"]') as (HTMLElement & { heading: string }) | null;
  expect(notice()?.heading).to.equal('No evaluation metric is available for missing.');
  el.strings = { ragEvalDashboardMetricUnavailable: 'Metric {metric} absent.' };
  await el.updateComplete;
  expect(notice()?.heading).to.equal('Metric missing absent.');
  el.metricId = metrics[0]!.id;
  await el.updateComplete;
  expect(notice() === null).to.equal(true);
  el.metricId = '';
  await el.updateComplete;
  expect(notice() === null).to.equal(true);
});

it('does not name the run-history section as a second landmark beside its heading', async () => {
  const el = await fixture<LyraRagEvalDashboard>(html`
    <lr-rag-eval-dashboard .metrics=${metrics} .runs=${runs}></lr-rag-eval-dashboard>
  `);
  const section = el.shadowRoot!.querySelector('[part="runs"]')!;
  expect(section.hasAttribute('aria-label')).to.equal(false);
  expect(section.querySelector('[part="runs-heading"]')?.textContent?.trim()).to.equal('Evaluation runs');
});

it('keeps the selected slice hit area without a duplicate rule', async () => {
  const el = await fixture<LyraRagEvalDashboard>(html`
    <lr-rag-eval-dashboard .metrics=${metrics} .runs=${runs} slice="legal"></lr-rag-eval-dashboard>
  `);
  const selected = el.shadowRoot!.querySelector('[part~="slice-selected"]') as HTMLElement;
  expect(getComputedStyle(selected).minBlockSize).to.equal('36px');
  expect(getComputedStyle(selected).minInlineSize).to.equal('36px');
});

it('wraps a long unbroken run label inside the run button', async () => {
  const wrapper = await fixture<HTMLDivElement>(html`<div style="inline-size: 240px"><lr-rag-eval-dashboard .metrics=${metrics} .runs=${[{ id: 'r', label: 'r'.repeat(200), metrics: { mrr: 0.5 } }]}></lr-rag-eval-dashboard></div>`);
  const el = wrapper.querySelector('lr-rag-eval-dashboard') as LyraRagEvalDashboard;
  await el.updateComplete;
  const run = el.shadowRoot!.querySelector<HTMLElement>('[part="run"]')!;
  const label = run.querySelector('span')!;
  expect(run.scrollWidth <= run.clientWidth + 1).to.equal(true);
  expect(label.getBoundingClientRect().width <= run.getBoundingClientRect().width).to.equal(true);
});

it('keeps a tiny non-zero number metric from reading as zero', async () => {
  const el = await fixture<LyraRagEvalDashboard>(html`
    <lr-rag-eval-dashboard
      locale="en-US"
      .metrics=${[{ id: 'mrr', label: 'MRR', category: 'retrieval', format: 'number' }]}
      .runs=${[{ id: 'run', label: 'Run', metrics: { mrr: 0.00004 } }]}
    ></lr-rag-eval-dashboard>
  `);
  expect([...el.shadowRoot!.querySelectorAll('lr-stat')].map((stat) => stat.value)).to.deep.equal(['0.00004']);
});

describe('malformed rows, keyboard, focus repair and limit notices', () => {
  const sliceRuns = (sliceCount: number, length = sliceCount): LyraRagEvaluationRun[] =>
    Array.from({ length }, (_, i) => ({ id: `r${i}`, label: `Run ${i}`, slice: `S${i % sliceCount}`, metrics: {} }));

  it('lets a later valid metric win over an earlier malformed row with the same id', async () => {
    const el = await fixture<LyraRagEvalDashboard>(html`<lr-rag-eval-dashboard
      .metrics=${[{ id: 'mrr' }, { id: 'mrr', label: 'MRR', category: 'retrieval' }] as never}
      .runs=${runs}
    ></lr-rag-eval-dashboard>`);
    expect([...el.shadowRoot!.querySelectorAll<LyraStat>('lr-stat')].map((stat) => stat.label)).to.deep.equal(['MRR']);
  });

  it('adds no slice control for a blank or non-string run slice', async () => {
    const el = await fixture<LyraRagEvalDashboard>(html`<lr-rag-eval-dashboard .runs=${[
      { id: 'a', label: 'A', slice: '   ', metrics: {} },
      { id: 'b', label: 'B', slice: 7, metrics: {} },
      { id: 'c', label: 'C', slice: 'eval', metrics: {} },
    ] as never}></lr-rag-eval-dashboard>`);
    expect([...el.shadowRoot!.querySelectorAll('[data-slice]')].map((button) => button.getAttribute('data-slice'))).to.deep.equal(['', 'eval']);
  });

  it('leaves focus on a run when an earlier listener cancels the navigation key', async () => {
    const el = await fixture<LyraRagEvalDashboard>(html`<lr-rag-eval-dashboard .metrics=${metrics} .runs=${runs}></lr-rag-eval-dashboard>`);
    const buttons = el.shadowRoot!.querySelectorAll<HTMLButtonElement>('[part="run"]');
    await focusByKeyboard(buttons[0]!);
    const event = new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true, cancelable: true });
    event.preventDefault();
    buttons[0]!.dispatchEvent(event);
    expect(el.shadowRoot!.activeElement === buttons[0]).to.equal(true);
  });

  it('moves focus to the remaining Tab stop when the focused run is removed', async () => {
    const el = await fixture<LyraRagEvalDashboard>(html`<lr-rag-eval-dashboard .metrics=${metrics} .runs=${runs}></lr-rag-eval-dashboard>`);
    await focusByKeyboard(el.shadowRoot!.querySelectorAll<HTMLButtonElement>('[part="run"]')[1]!);
    el.runs = [runs[0]!, runs[2]!];
    await el.updateComplete;
    const active = el.shadowRoot!.activeElement;
    expect(active?.getAttribute('part')).to.equal('run');
    expect(active?.getAttribute('tabindex')).to.equal('0');
  });

  it('announces a changed slices notice on its own, without repeating an unchanged input notice', async () => {
    expectDevWarning(collectionTruncationWarningKey('lr-rag-eval-dashboard', 'runs'));
    const el = await fixture<LyraRagEvalDashboard>(html`<lr-rag-eval-dashboard without-chart .runs=${sliceRuns(600, 10_001)}></lr-rag-eval-dashboard>`);
    el.runs = sliceRuns(700, 10_001);
    await el.updateComplete;
    const slicesNotice = el.shadowRoot!.querySelector('[part="slices-limit"]')!.textContent!.trim();
    const inputNotice = el.shadowRoot!.querySelector('[part="input-limit"]')!.textContent!.trim();
    await waitUntil(() => sinkTexts().includes(slicesNotice), 'the changed slices notice is announced');
    expect(sinkTexts().filter((text) => text.includes(inputNotice)).length).to.equal(0);
  });

  it('stays quiet about notices that changed while the dashboard was detached', async () => {
    const el = await fixture<LyraRagEvalDashboard>(html`<lr-rag-eval-dashboard without-chart .runs=${sliceRuns(600)}></lr-rag-eval-dashboard>`);
    const parent = el.parentNode!;
    el.remove();
    el.runs = sliceRuns(650);
    await el.updateComplete;
    el.runs = sliceRuns(700);
    parent.appendChild(el);
    await el.updateComplete;
    const notice = el.shadowRoot!.querySelector('[part="slices-limit"]')!.textContent!.trim();
    await aTimeout(50);
    expect(sinkTexts().includes(notice)).to.equal(false);
  });

  it('wraps long unbroken slice names and headings inside a narrow dashboard', async () => {
    const long = 'S'.repeat(200);
    const wrapper = await fixture<HTMLDivElement>(html`<div style="inline-size: 320px"><lr-rag-eval-dashboard
      without-chart
      label=${'H'.repeat(200)}
      .metrics=${metrics}
      .runs=${[{ id: 'a', label: 'A', slice: long, metrics: {} }]}
    ></lr-rag-eval-dashboard></div>`);
    const el = wrapper.querySelector<LyraRagEvalDashboard>('lr-rag-eval-dashboard')!;
    const slice = el.shadowRoot!.querySelector<HTMLElement>(`[data-slice="${long}"]`)!;
    const heading = el.shadowRoot!.querySelector<HTMLElement>('[part="heading"]')!;
    expect(slice.scrollWidth).to.be.at.most(slice.clientWidth + 1);
    expect(heading.scrollWidth).to.be.at.most(heading.clientWidth + 1);
  });
});

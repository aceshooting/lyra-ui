import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import { sendKeys } from '@web/test-runner-commands';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import { hoverUntilMatched, resetMouse, sendMouse } from '../../../../test/wtr-mouse.js';
import '../../lr-agent-eval-dashboard.js';
import type { LyraAgentEvalDashboard } from './agent-eval-dashboard.class.js';

const stat = (el: LyraAgentEvalDashboard, id: string) =>
  el.shadowRoot!.querySelector(`[part="metric"][data-metric-id="${id}"]`)!.getAttribute('aria-label') ?? '';

describe('lr-agent-eval-dashboard remediation', () => {
  it('moves the run history tab stop with the keyboard and rehomes it when runs are removed', async () => {
    const runs = ['a', 'b', 'c'].map(id => ({ id, label: id, status: 'done' as const }));
    const el = await fixture<LyraAgentEvalDashboard>(html`<lr-agent-eval-dashboard without-chart
      .runs=${runs}></lr-agent-eval-dashboard>`);
    const root = el.shadowRoot!;
    const buttons = () => [...root.querySelectorAll<HTMLButtonElement>('[part="run"]')];
    const tabOrder = () => buttons().map(button => button.tabIndex);
    expect(tabOrder()).to.deep.equal([0, -1, -1]);

    await focusByKeyboard(buttons()[0]!);
    await sendKeys({ press: 'End' });
    expect(root.activeElement === buttons()[2]).to.equal(true);
    expect(tabOrder()).to.deep.equal([-1, -1, 0]);

    el.runs = runs.slice(0, 2);
    await el.updateComplete;
    expect(tabOrder()).to.deep.equal([-1, 0]);
    expect(customElements.get('lr-lite-chart') === undefined, 'without-chart does not eagerly register lr-lite-chart').to.equal(true);
  });

  it('ignores a run click when the target falls outside the history cap during capture', async () => {
    const runs = ['first', 'second'].map(id => ({ id, label: id, status: 'done' as const }));
    const el = await fixture<LyraAgentEvalDashboard>(html`<lr-agent-eval-dashboard without-chart
      .runs=${runs}></lr-agent-eval-dashboard>`);
    const second = () => el.shadowRoot!.querySelectorAll<HTMLButtonElement>('[part="run"]')[1];
    const activated: string[] = [];
    el.addEventListener('lr-run-activate', event => activated.push(event.detail.runId));

    el.addEventListener('click', () => { el.maxRenderedRuns = 1; }, { capture: true, once: true });
    second()!.click();
    expect(activated).to.deep.equal([]);
    await el.updateComplete;
    expect(Boolean(second())).to.equal(false);

    el.maxRenderedRuns = 2;
    await el.updateComplete;
    second()!.click();
    expect(activated).to.deep.equal(['second']);
  });

  it('ignores a metric click when its card is removed during capture', async () => {
    const metric = { id: 'score', label: 'Score', value: 1 };
    const el = await fixture<LyraAgentEvalDashboard>(html`<lr-agent-eval-dashboard without-chart
      .metrics=${[metric]}></lr-agent-eval-dashboard>`);
    const card = () => el.shadowRoot!.querySelector<HTMLButtonElement>('[part="metric"]');
    const requested: string[] = [];
    el.addEventListener('lr-metric-change-request', event => requested.push(event.detail.metricId));

    el.addEventListener('click', () => { el.metrics = []; }, { capture: true, once: true });
    card()!.click();
    expect(requested).to.deep.equal([]);
    await el.updateComplete;
    expect(Boolean(card())).to.equal(false);

    el.metrics = [metric];
    await el.updateComplete;
    card()!.click();
    expect(requested).to.deep.equal(['score']);
  });

  it('paints a distinct press step on an unselected metric', async () => {
    const el = await fixture<LyraAgentEvalDashboard>(html`<lr-agent-eval-dashboard data-lr-theme-scope
      style="--lr-transition-fast: 0s"
      .metrics=${[{ id: 'first', label: 'First', value: 1 }, { id: 'second', label: 'Second', value: 2 }]}
      ></lr-agent-eval-dashboard>`);
    const metric = el.shadowRoot!.querySelector<HTMLButtonElement>('[data-metric-id="second"]')!;
    expect(metric.getAttribute('aria-pressed')).to.equal('false');
    const background = () => getComputedStyle(metric).backgroundColor;
    const resting = background();
    try {
      await hoverUntilMatched(metric, 'unselected metric did not receive hover');
      await waitUntil(() => background() !== resting, 'unselected metric hover did not paint');
      const hovered = background();
      await sendMouse({ type: 'down' });
      await waitUntil(() => background() !== hovered, 'unselected metric press did not paint');
      expect(background()).not.to.equal(resting);
    } finally {
      await resetMouse();
    }
  });

  it('falls back to the first metric and notes a stale controlled id until it is cleared or matched', async () => {
    const metrics = [{ id: 'score', label: 'Score', value: 1 }];
    const runs = [{ id: 'run', label: 'Run', status: 'done', metrics: { score: 2 } }];
    const el = await fixture<LyraAgentEvalDashboard>(html`<lr-agent-eval-dashboard metric-id="deleted"
      .metrics=${metrics} .runs=${runs}></lr-agent-eval-dashboard>`);
    const selected = () => el.shadowRoot!.querySelectorAll('[part="metric"][aria-pressed="true"]').length;
    const chart = () => el.shadowRoot!.querySelectorAll('[part="chart"]').length;
    const notice = () => el.shadowRoot!.querySelector('[part="metric-unavailable"]')?.textContent;

    expect(el.metricId).to.equal('deleted');
    expect(selected()).to.equal(1);
    expect(chart()).to.equal(1);
    expect(notice()).to.equal('No evaluation metric is available for deleted.');
    el.strings = { evaluationDashboardMetricUnavailable: 'Missing metric {metric}.' };
    await el.updateComplete;
    expect(notice()).to.equal('Missing metric deleted.');

    el.metricId = 'score';
    await el.updateComplete;
    expect(selected()).to.equal(1);
    expect(chart()).to.equal(1);
    expect(notice()).to.equal(undefined);

    el.removeAttribute('metric-id');
    await el.updateComplete;
    expect(selected()).to.equal(1);
    expect(chart()).to.equal(1);
  });

  it('never rounds a small nonzero metric to zero', async () => {
    const el = await fixture<LyraAgentEvalDashboard>(html`<lr-agent-eval-dashboard .metrics=${[
      { id: 'share', label: 'Share', value: 0.0004, format: 'percent' },
      { id: 'pct', label: 'Pct', value: 0.875, format: 'percent' },
      { id: 'cost', label: 'Cost', value: 0.0012, format: 'currency' },
      { id: 'bad-cost', label: 'Bad', value: 0.0012, format: 'currency' },
      { id: 'plain', label: 'Plain', value: 0.00042 },
      { id: 'zero', label: 'Zero', value: 0 },
    ]}></lr-agent-eval-dashboard>`);
    expect(stat(el, 'share')).to.include('<0.1%');
    expect(stat(el, 'pct')).to.include('87.5%');
    expect(stat(el, 'cost')).to.include('$0.0012');
    expect(stat(el, 'plain')).to.include('0.00042');
    expect(stat(el, 'zero')).to.include('0');
    el.currency = 'not-a-code';
    await el.updateComplete;
    expect(stat(el, 'bad-cost')).to.include('$0.0012');
  });

  it("reads only a run's own finite metric values", async () => {
    const metrics = [{ id: 'constructor', label: 'Constructor', value: 1 }, { id: 'score', label: 'Score', value: 1 }];
    const runs = [
      { id: 'a', label: 'Run A', status: 'done', metrics: { score: 2 } },
      { id: 'b', label: 'Run B', status: 'done', metrics: { score: Number.NaN } },
    ];
    const el = await fixture<LyraAgentEvalDashboard>(html`<lr-agent-eval-dashboard without-chart metric-id="constructor" .metrics=${metrics} .runs=${runs}></lr-agent-eval-dashboard>`);
    const meta = () => [...el.shadowRoot!.querySelectorAll('[part="run-meta"]')].map((node) => node.querySelectorAll(':scope > span:not([part])').length);
    expect(meta()).to.deep.equal([0, 0]);
    el.metricId = 'score';
    await el.updateComplete;
    expect(meta()).to.deep.equal([1, 0]);
  });

  it('uses a neutral badge for a status kind matching an inherited name', async () => {
    const runs = [{ id: 'run', label: 'Run', status: { kind: 'constructor' } }];
    const el = await fixture<LyraAgentEvalDashboard>(html`<lr-agent-eval-dashboard
      .runs=${runs}></lr-agent-eval-dashboard>`);
    expect(el.shadowRoot!.querySelector('lr-badge')?.variant).to.equal('neutral');
  });

  it('contains long status messages and unavailable/limit notices within a 320px compact container', async () => {
    const token = 'longunbrokentoken'.repeat(20);
    const wrap = await fixture<HTMLElement>(html`
      <div style="inline-size: 320px">
        <lr-agent-eval-dashboard
          without-chart
          metric-id=${token}
          .metrics=${[{ id: 'm1', label: 'Metric', value: 1 }]}
          .runs=${[{ id: 'r1', label: 'Run 1', status: { kind: 'running', message: token }, metrics: { m1: 1 } }]}
        ></lr-agent-eval-dashboard>
      </div>
    `);
    const el = wrap.querySelector<LyraAgentEvalDashboard>('lr-agent-eval-dashboard')!;
    await el.updateComplete;
    for (const part of ['run-meta', 'run-status-message', 'metric-unavailable']) {
      const node = el.shadowRoot!.querySelector<HTMLElement>(`[part="${part}"]`)!;
      expect(node.scrollWidth, part).to.be.at.most(Math.ceil(node.getBoundingClientRect().width) + 1);
    }
  });

  it('normalizes negative zero across all metric formats', async () => {
    const el = await fixture<LyraAgentEvalDashboard>(html`<lr-agent-eval-dashboard
      without-chart
      locale="en-US"
      .metrics=${[
        { id: 'num', label: 'Num', value: -0 },
        { id: 'pct', label: 'Pct', value: -0, format: 'percent' },
        { id: 'cur', label: 'Cur', value: -0, format: 'currency' },
        { id: 'ms', label: 'Ms', value: -0, format: 'milliseconds' },
      ]}
    ></lr-agent-eval-dashboard>`);
    const formatted = (id: string): string =>
      (el.shadowRoot!.querySelector(`[part="metric"][data-metric-id="${id}"] lr-stat`) as HTMLElement & { value: string }).value;
    expect(formatted('num')).to.equal('0');
    expect(formatted('pct')).to.equal('0%');
    expect(formatted('cur')).to.equal('$0.00');
    expect(formatted('ms')).to.equal('0ms');
  });

  it('contains composed child chart events so they do not escape onto the dashboard host', async () => {
    const el = await fixture<LyraAgentEvalDashboard>(html`<lr-agent-eval-dashboard
      .metrics=${[{ id: 'score', label: 'Score', value: 0.8 }]}
      .runs=${[
        { id: 'r1', label: 'Run 1', status: 'done', metrics: { score: 0.6 } },
        { id: 'r2', label: 'Run 2', status: 'done', metrics: { score: 0.8 } },
      ]}
    ></lr-agent-eval-dashboard>`);
    await waitUntil(() => el.shadowRoot!.querySelector('lr-lite-chart') !== null);
    const chart = el.shadowRoot!.querySelector('lr-lite-chart')!;
    const names = [
      'lr-datum-activate',
      'lr-category-activate',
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

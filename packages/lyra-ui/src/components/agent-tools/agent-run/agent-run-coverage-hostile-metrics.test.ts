import { expect, fixture, html } from '@open-wc/testing';
import '../../lr-agent-run.js';
import type { LyraAgentRun } from '../../lr-agent-run.js';
import type { AgentRun } from '../../../ai/types.js';

const run: AgentRun = { id: 'run-1', status: { kind: 'running' }, startedAt: Date.now() - 1000, steps: [] };
const metricLabels = (el: LyraAgentRun): string[] =>
  [...el.shadowRoot!.querySelectorAll('[part="metric-label"]')].map((label) => label.textContent?.trim() ?? '');

describe('<lr-agent-run> non-array metrics', () => {
  it('renders no metrics for a non-array value and recovers when an array returns', async () => {
    const el = await fixture<LyraAgentRun>(html`<lr-agent-run .run=${run}
      .metrics=${[{ id: 'tokens', label: 'Tokens', value: 12 }]}></lr-agent-run>`);
    expect(metricLabels(el)).to.deep.equal(['Tokens']);

    el.metrics = { id: 'tokens', label: 'Tokens', value: 12 } as unknown as LyraAgentRun['metrics'];
    await el.updateComplete;
    expect(metricLabels(el)).to.deep.equal([]);

    el.metrics = [{ id: 'cost', label: 'Cost', value: 3 }];
    await el.updateComplete;
    expect(metricLabels(el)).to.deep.equal(['Cost']);
  });
});

it('lists a step whose id and label are not text instead of failing', async () => {
  const steps = [{ id: 7, label: null, status: { kind: 'running' } }, { id: 'b', label: 'Search', status: { kind: 'done' } }];
  const el = await fixture<LyraAgentRun>(html`<lr-agent-run .run=${{ ...run, steps } as unknown as AgentRun}></lr-agent-run>`);
  const list = el.shadowRoot!.querySelector<HTMLElement & { items: { label: string }[] }>('lr-task-list')!;
  expect(list.items.map(item => item.label)).to.deep.equal(['', 'Search']);
});

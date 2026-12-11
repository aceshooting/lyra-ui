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

import { expect, fixture, html } from '@open-wc/testing';
import '../../lr-subagent-panel.js';
import type { LyraSubagentPanel, SubagentNavigationRun } from '../../lr-subagent-panel.js';

describe('subagent panel navigation row metadata', () => {
  it('renders the task and model of a navigation run and names a blank-labelled run by its id', async () => {
    const navigationRuns = [
      { id: 'planner', label: 'Planner', task: 'Outline the report', model: 'model-large', status: 'running' },
      { id: 'fetcher-7', parentId: 'planner', label: '   ', href: '#fetcher' },
      { id: 'idle', label: 'Idle helper' },
    ] satisfies readonly SubagentNavigationRun[];
    const el = await fixture<LyraSubagentPanel>(html`
      <lr-subagent-panel .navigationRuns=${navigationRuns}></lr-subagent-panel>
    `);
    const root = el.shadowRoot!;
    const planner = root.querySelector<HTMLElement>('[data-run-id="planner"] [part="run-row"]');
    expect(planner?.querySelector('[part="task"]')?.textContent).to.equal('Outline the report');
    expect(planner?.querySelector('[part="model"]')?.textContent).to.equal('model-large');
    const idle = root.querySelector<HTMLElement>('[data-run-id="idle"] [part="run-row"]');
    expect(idle?.querySelectorAll('[part="task"], [part="model"]')).to.have.length(0);
    const fetcher = root.querySelector<HTMLAnchorElement>('a[href="#fetcher"]');
    expect(fetcher?.textContent?.trim()).to.equal('fetcher-7');
    expect(fetcher?.closest('[data-run-id]')?.getAttribute('data-depth')).to.equal('1');
    await expect(el).shadowDom.to.be.accessible();
  });
});

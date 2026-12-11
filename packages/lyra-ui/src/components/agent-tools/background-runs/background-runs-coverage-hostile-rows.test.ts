import { expect, fixture, html } from '@open-wc/testing';
import '../../lr-background-runs.js';
import type { BackgroundRun, LyraBackgroundRuns } from './background-runs.class.js';

const runIds = (el: LyraBackgroundRuns): (string | null)[] =>
  [...el.shadowRoot!.querySelectorAll('[part="run"]')].map((row) => row.getAttribute('data-run-id'));

describe('<lr-background-runs> malformed rows', () => {
  it('skips null rows and renders nothing for a non-array value', async () => {
    const runs = [
      null,
      { id: 'index', label: 'Index the project', status: 'running' },
    ] as unknown as BackgroundRun[];
    const el = await fixture<LyraBackgroundRuns>(html`<lr-background-runs .runs=${runs}></lr-background-runs>`);
    expect(runIds(el)).to.deep.equal(['index']);
    await expect(el).shadowDom.to.be.accessible();

    el.runs = { id: 'index', label: 'Index the project', status: 'running' } as unknown as BackgroundRun[];
    await el.updateComplete;
    expect(runIds(el)).to.deep.equal([]);
  });
});

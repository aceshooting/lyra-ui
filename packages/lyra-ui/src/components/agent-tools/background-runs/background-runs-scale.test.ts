import { expect, fixture, html } from '@open-wc/testing';
import '../../lr-background-runs.js';
import type { BackgroundRun, LyraBackgroundRuns } from './background-runs.class.js';
import { recordScaleMeasurement } from '../../../../test/scale-budgets.js';

it('mounts at most 100 of 1,000 runs and keeps one row of actions in the tab sequence', async () => {
  const runs: BackgroundRun[] = Array.from({ length: 1000 }, (_, index) => ({ id: `run-${index}`, label: `Run ${index}`, status: 'running' }));
  const el = await fixture<LyraBackgroundRuns>(html`<lr-background-runs .runs=${runs}></lr-background-runs>`);
  const mountedRows = el.shadowRoot!.querySelectorAll('[part="run"]').length;
  const tabStops = el.shadowRoot!.querySelectorAll('button:not([tabindex="-1"])').length;
  expect(mountedRows).to.equal(100);
  expect(tabStops).to.equal(2);
  recordScaleMeasurement('lr-background-runs', 'n=1000 runs', { mountedRows, tabStops });
});

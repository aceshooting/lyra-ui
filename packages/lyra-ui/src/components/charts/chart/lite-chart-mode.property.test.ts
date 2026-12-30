import { expect, fixture, html } from '@open-wc/testing';
import * as fc from 'fast-check';
import { expectDevWarning } from '../../../../test/expected-dev-warnings.js';
import { propertyRuns } from '../../../../test/property-options.js';
import { collectionTruncationWarningKey } from '../../../internal/collection-snapshot.js';
import '../../lr-lite-chart.js';
import type { LyraLiteChart } from './lite-chart.class.js';
import { loadLiteChartStreamBuffer, type LiteChartInputs } from './lite-chart-inputs.js';

expectDevWarning(collectionTruncationWarningKey('lr-lite-chart', 'labels'));
expectDevWarning('lr-chart-series-cap');

const steps = ['switch end', 'append', 'replace labels', 'replace datasets', 'lose labels', 'lose datasets'] as const;
type Step = typeof steps[number];
const examples: [number, boolean, Step[]][] = [
  [10_000, false, ['switch end', 'append', 'lose labels']],
  [9_999, true, ['replace datasets', 'append', 'lose datasets', 'replace labels', 'append']],
  [9_998, false, ['append', 'lose labels', 'replace datasets']],
];

const notice = (chart: LyraLiteChart) => chart.shadowRoot!.querySelector('[part="limit"]')?.textContent?.trim();

it('matches a fresh short history after changes to the longer window and its sources', async () => {
  const host = await fixture<HTMLDivElement>(html`<div hidden></div>`);
  await loadLiteChartStreamBuffer();
  await fc.assert(fc.asyncProperty(
    fc.integer({ min: 9_998, max: 10_000 }),
    fc.boolean(),
    fc.array(fc.constantFrom(...steps), { minLength: 3, maxLength: 6 }),
    async (size, newest, operations) => {
      let labels = Array.from({ length: size }, (_, i) => `C${i}`);
      let datasets = [{ label: 'S', data: Float32Array.from({ length: size }, (_, i) => i) }];
      const mount = (loading: boolean, followLatest: boolean) => {
        const chart = document.createElement('lr-lite-chart') as LyraLiteChart;
        chart.type = 'line';
        chart.renderer = 'svg';
        chart.maxRecords = 5;
        chart.loading = loading;
        chart.followLatest = followLatest;
        chart.labels = labels;
        chart.datasets = datasets;
        host.append(chart);
        return chart;
      };

      // Only the final contraction can discard entries. A fresh chart cannot reconstruct an
      // earlier omission from a partial snapshot whose original source is already gone.
      try {
        const chart = mount(true, false);
        await chart.updateComplete;
        chart.zoomable = true;
        await chart.updateComplete;
        const inputs = (chart as unknown as { inputs: LiteChartInputs }).inputs;
        for (const step of operations) {
          const data = datasets[0]!.data;
          if (step === 'switch end') chart.followLatest = !chart.followLatest;
          else if (step === 'append') {
            const next = labels.length;
            chart.appendData(`P${next}`, [next], 10_010);
            labels = [...labels, `P${next}`];
            datasets = [{ label: 'S', data: Float32Array.from([...data, next]) }];
          } else if (step === 'replace labels') {
            labels = labels.map(label => `R${label}`);
            chart.labels = labels;
          } else if (step === 'replace datasets') {
            datasets = [{ label: 'S', data: data.map(value => value + 1) }];
            chart.datasets = datasets;
          } else {
            inputs.windows[step === 'lose labels' ? 'labels' : 'datasets'].source = undefined;
          }
          await chart.updateComplete;
        }

        chart.zoomable = false;
        chart.followLatest = newest;
        chart.loading = false;
        const fresh = mount(false, newest);
        await Promise.all([chart.updateComplete, fresh.updateComplete]);
        const length = Math.min(labels.length, 10_000);
        expect(chart.labels.length).to.equal(length);
        expect(chart.datasets[0]!.data.length).to.equal(length);
        const referenceLabels = fresh.labels;
        const reference = fresh.datasets[0]!.data;
        expect(referenceLabels.length).to.equal(length);
        expect(reference.length).to.equal(length);
        expect(chart.labels.every((label, i) => label === referenceLabels[i])).to.equal(true);
        expect([...chart.datasets[0]!.data].every((value, i) => value === reference[i])).to.equal(true);
        expect(notice(chart)).to.equal(notice(fresh));
      } finally {
        host.replaceChildren();
      }
    },
  ), { ...propertyRuns(10), examples });
});

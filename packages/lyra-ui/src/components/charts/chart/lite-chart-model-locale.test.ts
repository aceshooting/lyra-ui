import { expect, fixture, html } from '@open-wc/testing';
import '../../../translations/fr.js';
import '../../lr-lite-chart.js';
import { prepareLyraSeriesData } from '../../../utilities/data-preparation.js';
import type { LyraLiteChart } from './lite-chart.class.js';
import type { LiteChartModel } from './lite-chart-model.js';

function internalModel(el: LyraLiteChart): LiteChartModel {
  return (el as unknown as { model: LiteChartModel }).model;
}

describe('LiteChartModel prepared datumLabel localization', () => {
  it('formats prepared datum labels via chartValueLabel instead of hardcoded colon concatenation', async () => {
    const prepared = await prepareLyraSeriesData([
      {
        id: 's1',
        label: 'Series 1',
        input: {
          revision: 'r1',
          count: 20,
          read(start, count) {
            return Array.from({ length: count }, (_, offset) => {
              const i = start + offset;
              return { x: i, y: i * 2 };
            });
          },
        },
      },
    ], { maxPointsPerSeries: 40 });
    const el = await fixture<LyraLiteChart>(html`<lr-lite-chart lang="fr" type="line" .preparedData=${prepared}></lr-lite-chart>`);
    await el.updateComplete;
    const model = internalModel(el);
    const series = model.prepared?.kind === 'series' ? model.prepared.series[0] : undefined;
    expect(series !== undefined && series.samples.length > 0).to.equal(true);
    const lastIndex = series!.samples.length - 1;
    const sample = series!.samples[lastIndex]!;
    expect(model.datumLabel(0, lastIndex)).to.equal(`${sample.sourceIndex} : x : ${sample.x}, y : ${sample.y}`);

    el.strings = { chartValueLabel: '{label}：{value}' };
    await el.updateComplete;
    expect(model.datumLabel(0, lastIndex)).to.equal(`${sample.sourceIndex}：x : ${sample.x}, y : ${sample.y}`);
  });
});

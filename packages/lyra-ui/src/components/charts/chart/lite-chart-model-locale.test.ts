import { expect, fixture, html } from '@open-wc/testing';
import { LYRA_DEFAULT_STRINGS } from '../../../internal/localization.js';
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

  it('formats large prepared sourceIndex values via effectiveLocale in datumLabel', async () => {
    const deFmt = new Intl.NumberFormat('de-DE');
    const arFmt = new Intl.NumberFormat('ar-EG');
    const prepared = {
      kind: 'series' as const,
      revision: 'r-large',
      counts: { sourceCount: 1_235, validCount: 1_235, invalidCount: 0 },
      series: [{
        id: 's1',
        label: 'Load',
        counts: { sourceCount: 1_235, validCount: 1_235, invalidCount: 0 },
        xDomain: { min: 0, max: 1_234 },
        yDomain: { min: 0, max: 2_468 },
        samples: [
          { x: 0, y: 0, sourceIndex: 0, breakBefore: true },
          { x: 1_234, y: 2_468, sourceIndex: 1_234, breakBefore: false },
        ],
      }],
      getPoint: (ref: { sourceIndex: number }) => ({ x: ref.sourceIndex, y: ref.sourceIndex * 2 }),
    };

    const deChart = await fixture<LyraLiteChart>(html`
      <lr-lite-chart lang="de-DE" type="line" .preparedData=${prepared} .strings=${LYRA_DEFAULT_STRINGS}></lr-lite-chart>
    `);
    await deChart.updateComplete;
    expect(internalModel(deChart).datumLabel(0, 1)).to.include(`${deFmt.format(1_234)}: `);

    const arChart = await fixture<LyraLiteChart>(html`
      <lr-lite-chart lang="ar-EG" type="line" .preparedData=${prepared} .strings=${LYRA_DEFAULT_STRINGS}></lr-lite-chart>
    `);
    await arChart.updateComplete;
    expect(internalModel(arChart).datumLabel(0, 1)).to.include(`${arFmt.format(1_234)}: `);
  });
});

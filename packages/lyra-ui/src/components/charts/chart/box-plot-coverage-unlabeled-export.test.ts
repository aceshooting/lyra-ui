import { expect, fixture, html } from '@open-wc/testing';
import '../../lr-box-plot.js';
import type { LyraBoxPlot } from './box-plot.class.js';

const point = { min: 1, q1: 2, median: 3, q3: 4, max: 5 };

describe('lr-box-plot CSV export of unlabeled series', () => {
  it('names an unlabeled or blank-labeled series with the localized series word', async () => {
    const element = await fixture<LyraBoxPlot>(html`<lr-box-plot .labels=${['West']}
      .datasets=${[{ label: 'Measured', data: [point] }, { data: [point] }, { label: '   ', data: [point] }]}></lr-box-plot>`);
    const rows = element.exportData('csv').split('\r\n');
    expect(rows.slice(1)).to.deep.equal(['West,Measured,1,2,3,4,5', 'West,Series,1,2,3,4,5', 'West,Series,1,2,3,4,5']);

    element.strings = { chartSeriesLabel: 'Reihe' };
    await element.updateComplete;
    expect(element.exportData('csv').split('\r\n').slice(1, 3)).to.deep.equal(['West,Measured,1,2,3,4,5', 'West,Reihe,1,2,3,4,5']);
  });

  for (const labels of [undefined, null]) {
    it(`exports rows without a category while labels is ${labels}`, async () => {
      const element = await fixture<LyraBoxPlot>(html`<lr-box-plot .datasets=${[{ label: 'Measured', data: [point] }]}></lr-box-plot>`);
      element.labels = labels as never;
      await element.updateComplete;
      expect(element.exportData('csv').split('\r\n').slice(1)).to.deep.equal([',Measured,1,2,3,4,5']);
    });
  }
});

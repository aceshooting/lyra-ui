import { expect } from '@open-wc/testing';
import '../../lr-chart.js';
import type { LyraChart } from '../../lr-chart.js';

it('keeps per-point styling aligned with its data point when maxPoints trims the window', () => {
  const el = document.createElement('lr-chart') as LyraChart;
  el.labels = ['A', 'B', 'C'];
  el.datasets = [{
    label: 'Load',
    data: [1, 2, 3],
    pointColors: ['red', 'green', 'blue'],
    color: ['#100', '#200', '#300'],
    segmentColors: ['s1', 's2', 's3'],
    pointRadius: [1, 2, 3],
  }];

  el.appendData('D', [4], 3);
  let series = el.datasets[0]!;
  expect(series.data).to.deep.equal([2, 3, 4]);
  // Each retained point keeps its own entry; the appended one continues the authored cycle.
  expect(series.pointColors).to.deep.equal(['green', 'blue', 'red']);
  expect(series.color).to.deep.equal(['#200', '#300', '#100']);
  expect(series.segmentColors).to.deep.equal(['s2', 's3', 's1']);
  expect(series.pointRadius).to.deep.equal([2, 3, 1]);

  el.appendData('E', [5], 2);
  series = el.datasets[0]!;
  expect(series.data).to.deep.equal([4, 5]);
  expect(series.pointColors).to.deep.equal(['red', 'green', 'blue']);
  expect(series.pointRadius).to.deep.equal([1, 2, 3]);
});

it('leaves scalar styling and untrimmed windows untouched', () => {
  const el = document.createElement('lr-chart') as LyraChart;
  el.labels = ['A'];
  el.datasets = [{ label: 'Load', data: [1], color: 'red', pointRadius: 4, pointColors: ['a', 'b'] }];

  el.appendData('B', [2]);
  const series = el.datasets[0]!;
  expect(series.data).to.deep.equal([1, 2]);
  expect(series.color).to.equal('red');
  expect(series.pointRadius).to.equal(4);
  expect(series.pointColors).to.deep.equal(['a', 'b']);
});

it('windows every series type to the newest maxPoints categories in one append', () => {
  const el = document.createElement('lr-chart') as LyraChart;
  const points = [{ x: 1, y: 1 }, { x: 2, y: 2 }, { x: 3, y: 3 }];
  el.labels = ['A', 'B', 'C'];
  el.datasets = [
    { label: 'Line', data: [1, 2, 3] },
    { label: 'Bar', type: 'bar', data: [10, 20] },
    { label: 'Range', type: 'band', lower: [0, 1, 2], upper: [5, 6, 7] },
    { label: 'Scatter', points },
  ];

  el.appendData('D', [4, 40, 9, 99], 2);

  expect(el.labels).to.deep.equal(['C', 'D']);
  const [line, bar, band, scatter] = el.datasets;
  expect(line!.data).to.deep.equal([3, 4]);
  // A short series is padded to the shared domain before trimming.
  expect(bar!.data).to.deep.equal([null, 40]);
  // One streamed number cannot express a range, so the appended band row is a gap in both bounds.
  expect(band!.lower).to.deep.equal([2, null]);
  expect(band!.upper).to.deep.equal([7, null]);
  expect(scatter!.points).to.equal(points);
});

import { expect } from '@open-wc/testing';
import { prepareLyraSeriesData } from '../../../utilities/data-preparation.js';
import { LyraLiteChart } from '../../lr-lite-chart.js';
import { LyraBoxPlot } from '../../lr-box-plot.js';

describe('chart CSV model replacement during formatting', () => {
  it('finishes the current lite chart export with its original rows and formatter', () => {
    const chart = new LyraLiteChart();
    chart.labels = ['A', 'B'];
    chart.datasets = [{ label: 'Before', data: [1, 2] }];
    chart.formatter = ({ value, label }) => {
      chart.labels = ['C'];
      chart.datasets = [{ label: 'After', data: [9] }];
      chart.formatter = () => 'new';
      return `${label}${value}`;
    };
    expect(chart.exportData('csv')).to.equal('label,Before\r\nA,A1\r\nB,B2');
    expect(chart.exportData('csv')).to.equal('label,After\r\nC,new');
  });

  it('finishes a scatter export with the points and labels it started with', () => {
    const chart = new LyraLiteChart();
    chart.type = 'scatter';
    chart.formatter = ({ value }) => {
      chart.labels = ['8', '9'];
      chart.datasets = [{ label: 'B', data: [], points: [{ x: 3, y: 30 }, { x: 4, y: 40 }] }];
      return String(value);
    };
    chart.datasets = [{ label: 'A', data: [], points: [{ x: 1, y: 10 }, { x: 2, y: 20 }] }];
    expect(chart.exportData('csv')).to.equal('series,label,x,y\r\nA,,1,10\r\nA,,2,20');
    chart.labels = ['5', '6'];
    chart.datasets = [{ label: 'C', data: [50, 60] }];
    expect(chart.exportData('csv')).to.equal('series,label,x,y\r\nC,,5,50\r\nC,,6,60');
  });

  it('retains the prepared sample labels and column layout across a nested export', async () => {
    const chart = new LyraLiteChart();
    chart.type = 'line';
    const samples = [{ x: 10, y: 1 }, { x: 20, y: 2 }];
    chart.preparedData = await prepareLyraSeriesData([{ id: 'samples', label: 'Samples', input: {
      count: samples.length, revision: 'r', read: (start, count) => samples.slice(start, start + count),
    } }]);
    const original = chart.exportData('csv');
    expect(original.split('\r\n')).to.have.length(3);
    expect(original).to.contain('Samples');
    let nested = '';
    chart.formatter = ({ value }) => {
      chart.preparedData = null;
      chart.labels = ['Later'];
      chart.datasets = [{ label: 'Next', data: [9] }, { label: 'Other', data: [8] }];
      chart.formatter = undefined;
      nested = chart.exportData('csv');
      return String(value);
    };
    expect(chart.exportData('csv')).to.equal(original);
    expect(nested).to.equal('label,Next,Other\r\nLater,9,8');
  });

  it('finishes every box statistic and category with the initial formatters and labels', () => {
    const chart = new LyraBoxPlot();
    const point = { min: 1, q1: 2, median: 3, q3: 4, max: 5 };
    chart.labels = ['A', 'B'];
    chart.datasets = [{ label: 'Before', data: [point, point] }];
    chart.valueFormatter = value => String(value);
    chart.formatter = () => {
      chart.labels = ['C'];
      chart.datasets = [{ label: 'After', data: [point] }];
      chart.formatter = () => 'new';
      chart.valueFormatter = () => 'changed';
      throw new Error('Use legacy formatter');
    };
    expect(chart.exportData('csv')).to.equal('category,series,min,q1,median,q3,max\r\nA,Before,1,2,3,4,5\r\nB,Before,1,2,3,4,5');
    expect(chart.exportData('csv')).to.contain('C,After,new,new,new,new,new');
  });
});

import { expect } from '@open-wc/testing';
import { projectChartDatum, projectChartPoint } from './chart-input-projection.js';

it('copies a point of the caller once, and never one it made itself', () => {
  const source = Object.freeze({ x: 1, y: 2, r: 3, id: 'a', label: 'A', colorValue: 4 });
  const point = projectChartPoint(source);
  expect(point === source, 'a frozen object of the caller is copied').to.equal(false);
  expect(point).to.deep.equal(source);
  expect(projectChartPoint(point) === point && projectChartDatum(point) === point).to.equal(true);
  expect(projectChartPoint({ x: 1, y: Number.NaN })).to.equal(null);
});
